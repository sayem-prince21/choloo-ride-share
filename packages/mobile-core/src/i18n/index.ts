import { getLocales } from 'expo-localization'
import i18n from 'i18next'
import type { Resource } from 'i18next'
import { initReactI18next } from 'react-i18next'
import { common } from './common'

export const LANGUAGES = ['bn', 'en'] as const
export type Language = (typeof LANGUAGES)[number]

/**
 * Bangla is the default; English is used when the phone itself is set to English.
 * Each app passes its own strings, merged over the shared ones.
 */
export function initI18n(appResources: Record<Language, Record<string, string>>): void {
  const deviceLanguage = getLocales()[0]?.languageCode
  const language: Language = deviceLanguage === 'en' ? 'en' : 'bn'

  const resources: Resource = {
    bn: { translation: { ...common.bn, ...appResources.bn } },
    en: { translation: { ...common.en, ...appResources.en } },
  }

  void i18n.use(initReactI18next).init({
    resources,
    lng: language,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  })
}
