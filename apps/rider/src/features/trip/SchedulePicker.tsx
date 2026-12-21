import { SCHEDULE_MAX_DAYS, SCHEDULE_MIN_LEAD_MINUTES } from '@choloo/types'
import { colors, formatNumber, radius, spacing } from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import { useTranslation } from 'react-i18next'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

/** Bangladesh has no daylight saving: Dhaka time is always UTC+6, whatever the phone says. */
const DHAKA_OFFSET_MS = 6 * 3600_000
const SLOT_MINUTES = 15

export interface ScheduleChoice {
  /** 0 = today, 1 = tomorrow… (Dhaka calendar). */
  day: number
  /** Minutes after midnight, Dhaka time. */
  minute: number
}

/** ISO pickup time with the Dhaka offset, e.g. 2026-12-24T08:30:00+06:00. */
export function toDhakaIso(choice: ScheduleChoice): string {
  const dhakaToday = new Date(Date.now() + DHAKA_OFFSET_MS)
  const day = new Date(
    Date.UTC(
      dhakaToday.getUTCFullYear(),
      dhakaToday.getUTCMonth(),
      dhakaToday.getUTCDate() + choice.day,
    ),
  )
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}T${pad(Math.floor(choice.minute / 60))}:${pad(choice.minute % 60)}:00+06:00`
}

/** Slots of a day that are far enough ahead (and not past the 7-day limit). */
function slotsFor(day: number): number[] {
  const earliest = Date.now() + (SCHEDULE_MIN_LEAD_MINUTES + 1) * 60_000
  const latest = Date.now() + SCHEDULE_MAX_DAYS * 86_400_000
  const slots: number[] = []
  for (let minute = 0; minute < 24 * 60; minute += SLOT_MINUTES) {
    const at = Date.parse(toDhakaIso({ day, minute }))
    if (at >= earliest && at <= latest) slots.push(minute)
  }
  return slots
}

/** "Now" or a day and a 15-minute slot, up to 7 days ahead. */
export function SchedulePicker({
  value,
  onChange,
}: {
  value: ScheduleChoice | null
  onChange: (choice: ScheduleChoice | null) => void
}) {
  const { t, i18n } = useTranslation()
  const language = i18n.language as Language
  const days = Array.from({ length: SCHEDULE_MAX_DAYS }, (_, day) => day).filter(
    (day) => slotsFor(day).length > 0,
  )
  const dayLabel = (day: number) => {
    if (day === 0) return t('schedule.today')
    if (day === 1) return t('schedule.tomorrow')
    return new Date(Date.parse(toDhakaIso({ day, minute: 12 * 60 }))).toLocaleDateString(
      language === 'bn' ? 'bn-BD' : 'en-BD',
      { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Dhaka' },
    )
  }
  const timeLabel = (minute: number) => {
    const h = Math.floor(minute / 60)
    const m = minute % 60
    const h12 = h % 12 === 0 ? 12 : h % 12
    const part = t(h < 12 ? 'schedule.am' : 'schedule.pm')
    return `${formatNumber(h12, language)}:${m === 0 ? formatNumber(0, language).repeat(2) : formatNumber(m, language)} ${part}`
  }

  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <Chip label={t('schedule.now')} on={value === null} onPress={() => onChange(null)} />
        <Chip
          label={t('schedule.later')}
          on={value !== null}
          onPress={() => {
            const day = days[0] ?? 0
            onChange(value ?? { day, minute: slotsFor(day)[0] ?? 0 })
          }}
        />
      </View>
      {value && (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
          >
            {days.map((day) => (
              <Chip
                key={day}
                label={dayLabel(day)}
                on={value.day === day}
                onPress={() =>
                  onChange({
                    day,
                    minute: slotsFor(day).includes(value.minute) ? value.minute : slotsFor(day)[0]!,
                  })
                }
              />
            ))}
          </ScrollView>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
          >
            {slotsFor(value.day).map((minute) => (
              <Chip
                key={minute}
                label={timeLabel(minute)}
                on={value.minute === minute}
                onPress={() => onChange({ ...value, minute })}
              />
            ))}
          </ScrollView>
          <Text style={styles.note}>{t('schedule.note')}</Text>
        </>
      )}
    </View>
  )
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.xs },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { color: colors.text },
  chipTextOn: { color: '#ffffff', fontWeight: '600' },
  note: { color: colors.muted, fontSize: 12 },
})
