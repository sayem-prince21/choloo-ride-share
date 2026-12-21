import { ApiError, Button, colors, formatTaka, radius, spacing } from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FlatList, Share, StyleSheet, Text, TextInput, View } from 'react-native'
import { tripApi } from '../../shared/api'

const WALLET_KEY = ['wallet']

/** Ride credit (promo, referral, goodwill) and the rider's invite code. */
export function WalletScreen() {
  const { t, i18n } = useTranslation()
  const language = i18n.language as Language
  const queryClient = useQueryClient()
  const wallet = useQuery({ queryKey: WALLET_KEY, queryFn: tripApi.wallet })
  const [code, setCode] = useState('')
  const [applied, setApplied] = useState(false)
  const apply = useMutation({
    mutationFn: () => tripApi.applyReferral(code),
    onSuccess: () => {
      setApplied(true)
      void queryClient.invalidateQueries({ queryKey: WALLET_KEY })
    },
  })

  const data = wallet.data
  if (!data) return null
  const reward = formatTaka(data.referral.rewardPoisha, language)

  return (
    <FlatList
      contentContainerStyle={styles.container}
      data={data.entries}
      keyExtractor={(entry) => String(entry.id)}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.back} onPress={() => router.back()}>
            {t('common.back')}
          </Text>
          <Text style={styles.title}>{t('wallet.title')}</Text>

          <View style={styles.card}>
            <Text style={styles.label}>{t('wallet.balance')}</Text>
            <Text style={styles.balance}>{formatTaka(data.balancePoisha, language)}</Text>
            <Text style={styles.small}>{t('wallet.balanceNote')}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('wallet.inviteTitle')}</Text>
            <Text style={styles.label}>{t('wallet.inviteBody', { amount: reward })}</Text>
            <Text style={styles.code} selectable>
              {data.referral.code}
            </Text>
            <Button
              label={t('wallet.share')}
              onPress={() =>
                void Share.share({
                  message: t('wallet.shareMessage', { code: data.referral.code, amount: reward }),
                })
              }
            />
            {data.referral.friendsRewarded > 0 && (
              <Text style={styles.small}>
                {t('wallet.friends', { count: data.referral.friendsRewarded })}
              </Text>
            )}
          </View>

          {data.referral.canApplyCode && !applied && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('wallet.haveCode')}</Text>
              <TextInput
                style={styles.input}
                value={code}
                onChangeText={(text) =>
                  setCode(
                    text
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 10),
                  )
                }
                placeholder={t('wallet.codePlaceholder')}
                placeholderTextColor={colors.muted}
                autoCapitalize="characters"
              />
              {apply.error && (
                <Text style={styles.error}>
                  {apply.error instanceof ApiError ? apply.error.message : t('error.generic')}
                </Text>
              )}
              <Button
                label={t('quote.apply')}
                onPress={() => apply.mutate()}
                loading={apply.isPending}
                disabled={code.length < 6}
              />
            </View>
          )}
          {applied && <Text style={styles.good}>{t('wallet.codeApplied')}</Text>}

          <Text style={styles.cardTitle}>{t('wallet.history')}</Text>
          {data.entries.length === 0 && <Text style={styles.small}>{t('wallet.empty')}</Text>}
        </View>
      }
      renderItem={({ item }) => (
        <View style={styles.entry}>
          <View style={styles.flex}>
            <Text style={styles.label}>
              {item.kind === 'other' ? item.memo : t(`wallet.kind.${item.kind}`)}
            </Text>
            <Text style={styles.small}>
              {new Date(item.createdAt).toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-BD')}
            </Text>
          </View>
          <Text style={[styles.amount, item.amountPoisha > 0 && styles.good]}>
            {item.amountPoisha > 0 ? '+' : '−'}
            {formatTaka(Math.abs(item.amountPoisha), language)}
          </Text>
        </View>
      )}
    />
  )
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm, padding: spacing.lg },
  header: { gap: spacing.md, marginBottom: spacing.sm },
  back: { color: colors.brandDark, fontSize: 16, fontWeight: '600' },
  title: { color: colors.text, fontSize: 26, fontWeight: '700' },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  label: { color: colors.text, fontSize: 15 },
  balance: { color: colors.brandDark, fontSize: 34, fontWeight: '700' },
  code: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: 4,
    textAlign: 'center',
  },
  small: { color: colors.muted, fontSize: 13 },
  good: { color: colors.brandDark, fontWeight: '600' },
  error: { color: colors.danger },
  input: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 18,
    letterSpacing: 2,
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  flex: { flex: 1 },
  amount: { color: colors.text, fontSize: 16, fontWeight: '600' },
})
