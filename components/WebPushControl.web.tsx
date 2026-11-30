import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Colors from '@/constants/colors';
import { hasPushSubscription, subscribeToPush, supportsWebPush, unsubscribeFromPush } from '@/lib/push-client';

export default function WebPushControl({ getToken, accountId }: { accountId: string; getToken: () => Promise<string | null> }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const locked = useRef(false);
  const supported = supportsWebPush();

  useEffect(() => {
    if (!supported) return;
    let current = true;
    hasPushSubscription(getToken, accountId).then(value => { if (current) setEnabled(value); })
      .catch(() => { if (current) setMessage('Kunne ikke sjekke nettvarslene. Prøv igjen.'); });
    return () => { current = false; };
  }, [getToken, accountId, supported]);

  async function toggle() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (enabled === null) setEnabled(await hasPushSubscription(getToken, accountId));
      else if (enabled) { await unsubscribeFromPush(getToken, accountId); setEnabled(false); }
      else { await subscribeToPush(getToken, accountId); setEnabled(true); }
    } catch (reason) {
      setMessage(reason instanceof Error && !(reason instanceof DOMException) && !(reason instanceof TypeError)
        ? reason.message : 'Nettleseren kunne ikke endre nettvarslene. Prøv igjen.');
    } finally { locked.current = false; setBusy(false); }
  }

  if (!supported) return <Text style={s.hint}>Nettvarsler krever en nettleser med Web Push. På iPhone må EaseVerse åpnes fra Hjem-skjermen.</Text>;
  const label = enabled === null ? (message ? 'Sjekk nettvarsler på nytt' : 'Sjekker nettvarsler …')
    : enabled ? 'Slå av nettvarsler' : 'Aktiver nettvarsler';
  const disabled = busy || (enabled === null && !message);
  return <View style={s.group}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy, disabled }}
      onPress={() => void toggle()} disabled={disabled} style={s.button}>
      <Ionicons name={enabled ? 'notifications' : 'notifications-outline'} size={17} color={Colors.gradientMid} />
      <Text style={s.label}>{busy ? 'Oppdaterer …' : label}</Text>
    </Pressable>
    {!!message && <Text accessibilityRole="alert" style={s.hint}>{message}</Text>}
  </View>;
}

const s = StyleSheet.create({
  group: { gap: 4, alignItems: 'flex-start' },
  button: { minHeight: 44, paddingHorizontal: 12, flexDirection: 'row', gap: 8, alignItems: 'center',
    borderRadius: 9, borderColor: Colors.borderGlass, borderWidth: 1, backgroundColor: Colors.surface },
  label: { color: Colors.textPrimary, fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  hint: { color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
});
