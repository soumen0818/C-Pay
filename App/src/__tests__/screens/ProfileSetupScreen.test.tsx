import { findPressHandlerWithText, getScreenText } from '../utils/screenTestHelpers';
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../__mocks__/supabase';
import { relayerRequest } from '../../services/blockchain';
import { AlertManager } from '../../utils/alert';
import { ProfileSetupScreen } from '../../screens/ProfileSetupScreen';

jest.mock('../../services/blockchain', () => ({ relayerRequest: jest.fn().mockResolvedValue({}) }));
jest.mock('../../utils/alert', () => ({ AlertManager: { alert: jest.fn() } }));

describe('C-045: ProfileSetupScreen', () => {
  const navigation = {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
  });

  const submitProfile = async () => {
    const name = jest.spyOn(React, 'useState').mockReturnValueOnce(['  Sam  ', jest.fn()]);
    try {
      const route = { params: { walletAddress: 'GABC123' } };
      const screen = ProfileSetupScreen({ navigation, route });
      await findPressHandlerWithText(screen, 'Complete Setup')!();
    } finally {
      name.mockRestore();
    }
  };

  test('shows the profile details and setup action', () => {
    const route = { params: { walletAddress: 'GABC123' } };
    const screen = ProfileSetupScreen({ navigation, route });
    expect(getScreenText(screen)).toContain('Complete Your Profile');
    expect(findPressHandlerWithText(screen, 'Complete Setup')).not.toBeNull();
  });

  test('binds the wallet and caches the ID returned by the profile RPC', async () => {
    supabase.rpc.mockResolvedValueOnce({
      data: [{ wallet_address: 'GABC123', cpay_id: 'sam@cpay42' }],
      error: null,
    });
    await submitProfile();
    expect(relayerRequest).toHaveBeenCalledWith('/accounts/prepare', {
      method: 'POST',
      body: JSON.stringify({ accountId: 'GABC123' }),
    });
    expect(supabase.rpc).toHaveBeenCalledWith('upsert_own_profile', {
      p_display_name: 'Sam',
      p_profile_photo_url: null,
      p_biometric_enabled: null,
    });
    expect(await AsyncStorage.getItem('cpay_id')).toBe('sam@cpay42');
    expect(await AsyncStorage.getItem('profile_complete')).toBe('true');
    expect(navigation.replace).toHaveBeenCalledWith('CloudBackupSetup');
  });

  test('a failed profile RPC leaves setup incomplete and shows a retry message', async () => {
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { message: 'Profile unavailable' } });
    await submitProfile();
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem('cpay_id')).toBeNull();
    expect(await AsyncStorage.getItem('profile_complete')).toBeNull();
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(AlertManager.alert).toHaveBeenCalledWith(
      'Error', 'Failed to save profile. Please try again.', undefined, { type: 'error' },
    );
  });
});
