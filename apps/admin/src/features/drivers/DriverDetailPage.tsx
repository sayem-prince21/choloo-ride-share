import type { KycDecisionInput, KycDocumentType, KycOverview } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { formatDateTime } from '../../shared/lib/format'
import { Button } from '../../shared/ui/Button'
import { useCan } from '../auth/useAdmin'
import { DOCUMENT_LABELS, KYC_STATUS_LABELS, KYC_STATUS_STYLES, driversApi } from './api'

export function DriverDetailPage() {
  const { id = '' } = useParams()
  const driver = useQuery({
    queryKey: ['admin', 'driver', id],
    queryFn: () => driversApi.detail(id),
    // Document links expire after 5 minutes; refresh them before that.
    refetchInterval: 4 * 60_000,
  })

  if (driver.isPending) return <p className="text-slate-500">Loading…</p>
  if (driver.isError) return <p className="text-red-600">Could not load: {driver.error.message}</p>
  const kyc = driver.data

  return (
    <section className="space-y-6">
      <Link to="/drivers" className="text-sm text-emerald-700 hover:underline">
        ← All drivers
      </Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">{kyc.name ?? 'No name yet'}</h1>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${KYC_STATUS_STYLES[kyc.status]}`}
        >
          {KYC_STATUS_LABELS[kyc.status]}
        </span>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Driver">
          <Row label="Phone" value={kyc.phone} />
          <Row label="Licence number" value={kyc.licenseNumber} />
          <Row label="Sent for review" value={kyc.submittedAt && formatDateTime(kyc.submittedAt)} />
          <Row label="Last decision" value={kyc.reviewedAt && formatDateTime(kyc.reviewedAt)} />
          {kyc.statusReason && <Row label="Reason given" value={kyc.statusReason} />}
        </Card>
        <Card title="Vehicle">
          <Row label="Type" value={kyc.vehicle?.type.toUpperCase()} />
          <Row label="Plate" value={kyc.vehicle?.plateNumber} />
          <Row label="Model" value={kyc.vehicle?.model} />
          <Row label="Colour" value={kyc.vehicle?.color} />
        </Card>
      </div>

      <Card title="Documents">
        {kyc.missing.length > 0 && (
          <p className="text-sm text-amber-700">
            Missing: {kyc.missing.map((type) => DOCUMENT_LABELS[type]).join(', ')}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {kyc.documents.map((doc) => (
            <figure key={doc.id} className="space-y-2 rounded-lg border border-slate-200 p-2">
              {doc.viewUrl && doc.contentType.startsWith('image/') ? (
                <a href={doc.viewUrl} target="_blank" rel="noreferrer">
                  <img
                    src={doc.viewUrl}
                    alt={DOCUMENT_LABELS[doc.type]}
                    className="h-48 w-full rounded bg-slate-100 object-contain"
                  />
                </a>
              ) : (
                <a
                  href={doc.viewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block py-12 text-center text-emerald-700 underline"
                >
                  Open PDF
                </a>
              )}
              <figcaption className="text-sm">
                <span className="font-medium">{DOCUMENT_LABELS[doc.type]}</span>
                <span className="ml-2 text-xs text-slate-500">{doc.status}</span>
                {doc.rejectionReason && (
                  <p className="text-xs text-red-600">{doc.rejectionReason}</p>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      </Card>

      <Decision kyc={kyc} />
    </section>
  )
}

/** Only the buttons that make sense for the current status, and only for super admins. */
function Decision({ kyc }: { kyc: KycOverview }) {
  const canReview = useCan('drivers.review')
  const queryClient = useQueryClient()
  const [mode, setMode] = useState<'reject' | 'suspend' | null>(null)
  const [reason, setReason] = useState('')
  const [redo, setRedo] = useState<KycDocumentType[]>([])
  const [error, setError] = useState<string>()

  const decide = useMutation({
    mutationFn: (input: KycDecisionInput) => driversApi.decide(kyc.driverId, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin', 'driver', kyc.driverId], updated)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'drivers'] })
      setMode(null)
      setReason('')
      setRedo([])
    },
    onError: (err) => setError(err.message),
  })

  if (!canReview) {
    return (
      <p className="text-sm text-slate-500">Only a super admin can approve or reject drivers.</p>
    )
  }

  function sendWithReason() {
    if (reason.trim().length < 5) {
      setError('Write a reason the driver will understand (at least 5 characters)')
      return
    }
    setError(undefined)
    decide.mutate(
      mode === 'reject'
        ? { decision: 'reject', reason: reason.trim(), documents: redo }
        : { decision: 'suspend', reason: reason.trim() },
    )
  }

  return (
    <Card title="Decision">
      <div className="flex flex-wrap gap-3">
        {kyc.status === 'pending_review' && (
          <>
            <Button
              onClick={() => decide.mutate({ decision: 'approve' })}
              loading={decide.isPending}
              className="sm:w-auto"
            >
              Approve
            </Button>
            <Button variant="secondary" onClick={() => setMode('reject')} className="sm:w-auto">
              Reject…
            </Button>
          </>
        )}
        {kyc.status === 'approved' && (
          <Button variant="secondary" onClick={() => setMode('suspend')} className="sm:w-auto">
            Suspend…
          </Button>
        )}
        {kyc.status === 'suspended' && (
          <Button
            onClick={() => decide.mutate({ decision: 'reinstate' })}
            loading={decide.isPending}
            className="sm:w-auto"
          >
            Reinstate
          </Button>
        )}
        {(kyc.status === 'incomplete' || kyc.status === 'rejected') && (
          <p className="text-sm text-slate-500">Waiting for the driver to send their documents.</p>
        )}
      </div>

      {mode && (
        <div className="mt-4 space-y-3">
          <label className="block space-y-1 text-sm">
            <span className="font-medium text-slate-700">
              Reason (the driver sees this){mode === 'suspend' && ' — they go offline at once'}
            </span>
            <textarea
              value={reason}
              onChange={(event) => {
                setReason(event.target.value)
                setError(undefined)
              }}
              rows={2}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          {mode === 'reject' && (
            <fieldset className="space-y-1 text-sm">
              <legend className="font-medium text-slate-700">Documents to send again</legend>
              {kyc.documents.map((doc) => (
                <label key={doc.type} className="mr-4 inline-flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={redo.includes(doc.type)}
                    onChange={(event) =>
                      setRedo(
                        event.target.checked
                          ? [...redo, doc.type]
                          : redo.filter((t) => t !== doc.type),
                      )
                    }
                  />
                  {DOCUMENT_LABELS[doc.type]}
                </label>
              ))}
            </fieldset>
          )}
          <div className="flex gap-3">
            <Button onClick={sendWithReason} loading={decide.isPending} className="sm:w-auto">
              {mode === 'reject' ? 'Send rejection' : 'Suspend driver'}
            </Button>
            <Button variant="secondary" onClick={() => setMode(null)} className="sm:w-auto">
              Back
            </Button>
          </div>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </Card>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      {children}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex justify-between gap-4 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-right text-slate-900">{value ?? '—'}</span>
    </div>
  )
}
