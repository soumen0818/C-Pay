import { findElementByType, getScreenText } from '../utils/screenTestHelpers';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PINInput } from '../../components/PINInput';
import { WALLET_AUTH_USER_ID_KEY } from '../../services/auth';
import { supabase } from '../../__mocks__/supabase';
import { registerWalletAndSaveProfile, registerWalletBinding } from '../../services/profile';
import { ConfirmPINScreen } from '../../screens/ConfirmPINScreen';

jest.mock('../../services/wallet', () => ({
  createWallet: jest.fn().mockResolvedValue('GNEW'),
  cachePinForSession: jest.fn(),
}));
jest.mock('../../services/profile', () => ({
  registerWalletAndSaveProfile: jest.fn(),
  registerWalletBinding: jest.fn(),
}));

describe('C-045: ConfirmPINScreen', () => {
  const navigation = {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
  };

  test('asks the user to confirm the new PIN', () => {
    const route = { params: { pin: '123456' } };
    const screen = ConfirmPINScreen({ navigation, route });
    expect(getScreenText(screen)).toContain('Confirm Your PIN');
  });

  test.each([false, true])('matching PIN saves the authenticated wallet (replacement: %s)', async (walletReplacement) => {
    jest.clearAllMocks();
    const pin = '839264';
    supabase.auth.getUser.mockResolvedValueOnce({ data: { user: { id: 'user-1' } } });
    await AsyncStorage.setItem('cpay_id', 'previous-id');
    const previousFrame = global.requestAnimationFrame;
    global.requestAnimationFrame = callback => { callback(0); return 1; };
    jest.useFakeTimers();
    try {
      const screen = ConfirmPINScreen({ navigation, route: { params: { pin, walletReplacement } } });
      findElementByType(screen, PINInput)!.props.onChange(pin);
      await jest.runAllTimersAsync();
      expect(await AsyncStorage.getItem('wallet_address')).toBe('GNEW');
      expect(await AsyncStorage.getItem('biometric_enabled')).toBe('false');
      expect(await AsyncStorage.getItem(WALLET_AUTH_USER_ID_KEY)).toBe('user-1');
      expect(await AsyncStorage.getItem('cpay_id')).toBeNull();
      if (walletReplacement) {
        expect(registerWalletBinding).toHaveBeenCalledWith('GNEW', 'replace');
      } else {
        expect(registerWalletBinding).not.toHaveBeenCalled();
      }
      expect(registerWalletAndSaveProfile).toHaveBeenCalledWith('GNEW', { biometricEnabled: false });
      expect(navigation.replace).toHaveBeenCalledWith('ProfileSetup', { walletAddress: 'GNEW' });
    } finally {
      jest.useRealTimers();
      global.requestAnimationFrame = previousFrame;
    }
  });
});
