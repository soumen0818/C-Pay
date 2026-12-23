import React, { useEffect, useState } from 'react';
import { Alert, Button, ScrollView, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StackScreenProps } from '@react-navigation/stack';
import type { RootStackParamList } from '../navigation';
import { deleteAccount } from '../services/auth';
import { getDeletionBalance } from '../services/blockchain';

export function DeleteAccountScreen({ navigation }: StackScreenProps<RootStackParamList, 'DeleteAccount'>) {
  const [review, setReview] = useState<{ address: string; balance: string | null }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      const address = await AsyncStorage.getItem('wallet_address').catch(() => null);
      const balance = address ? await getDeletionBalance(address) : null;
      if (active) setReview({ address: address || '', balance });
    }
    void load();
    return () => { active = false; };
  }, []);

  async function confirm() {
    if (!review?.address || busy) return;
    setBusy(true);
    try {
      await deleteAccount(review.address);
      navigation.reset({ index: 0, routes: [{ name: 'Splash' }] });
    } catch {
      setBusy(false);
      Alert.alert('Deletion incomplete', 'Check your wallet and confirm with your PIN or biometrics.');
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 24, gap: 20, backgroundColor: 'white', flexGrow: 1 }}>
      <Text accessibilityRole="header" style={{ fontSize: 26, fontWeight: '700', color: '#161616' }}>Delete account</Text>
      <Text style={{ color: '#161616' }}>This permanently erases your device wallet key, cloud backup, profile, C-Pay ID and server data.</Text>
      <Text selectable style={{ color: '#161616' }}>{review?.address}</Text>
      <Text accessibilityLiveRegion="polite" style={{ color: '#991b1b', fontSize: 18 }}>
        {!review ? 'Checking balance?' : review.balance === null
          ? 'Balance unavailable. Your wallet may still hold USDC.'
          : 'Remaining balance is ' + review.balance + ' USDC.'}
        {' '}Without a recovery key, you will lose access to all remaining funds.
      </Text>
      <Button disabled={busy} title="Export recovery key" onPress={() => navigation.replace('SecurityCenter', { exportRecoveryKey: true })} />
      <Button disabled={busy} title="Send funds first" onPress={() => navigation.replace('SendMoney', {})} />
      <Button disabled={busy} title="Cancel" onPress={() => navigation.goBack()} />
      <Button color="#b91c1c" disabled={!review?.address || busy} title="Authenticate and permanently delete" onPress={confirm} />
    </ScrollView>
  );
}
