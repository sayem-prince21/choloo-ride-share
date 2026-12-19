import { useEffect } from 'react'
import { RiderAuthCard } from './RiderAuthCard'
import { useRiderAuthModal } from './session'

export function RiderAuthModal() {
  const open = useRiderAuthModal((s) => s.open)
  const mode = useRiderAuthModal((s) => s.mode)
  const reason = useRiderAuthModal((s) => s.reason)
  const onSuccess = useRiderAuthModal((s) => s.onSuccess)
  const closeModal = useRiderAuthModal((s) => s.closeModal)

  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') closeModal()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, closeModal])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={(event) => {
        if (event.target === event.currentTarget) closeModal()
      }}
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white px-5 pt-3 pb-6 shadow-xl sm:max-w-md sm:rounded-2xl sm:p-6">
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 sm:hidden"
        />
        <RiderAuthCard
          key={mode}
          initialMode={mode}
          reason={reason}
          onClose={closeModal}
          onAuthenticated={(session) => {
            const callback = onSuccess
            closeModal()
            callback?.(session)
          }}
        />
      </div>
    </div>
  )
}
