import { findPressHandlerWithText, getScreenText } from '../utils/screenTestHelpers';
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../__mocks__/supabase';
import { proveWalletBinding } from '../../services/blockchain';
import { getAuthenticatedWallet } from '../../utils/biometric';
import { AlertManager } from '../../utils/alert';
import { ProfileSetupScreen } from '../../screens/ProfileSetupScreen';

jest.mock('../../services/blockchain', () => ({ proveWalletBinding: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../utils/biometric', () => ({ getAuthenticatedWallet: jest.fn() }));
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
    jest.mocked(getAuthenticatedWallet).mockResolvedValue({ publicKey: 'GABC123', keypair: {} } as any);
  });

  const submitProfile = async () => {
    jest.mocked(React.useState).mockReturnValueOnce(['  Sam  ', jest.fn()]);
    const route = { params: { walletAddress: 'GABC123' } };
    const screen = ProfileSetupScreen({ navigation, route });
    await findPressHandlerWithText(screen, 'Complete Setup')!();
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
    expect(proveWalletBinding).toHaveBeenCalledWith({}, 'register');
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
