import { findElementByType, findPressHandlerWithText, getScreenText } from '../utils/screenTestHelpers';
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Keypair } from '@stellar/stellar-base';
import { PINInput } from '../../components/PINInput';
import { RestoreWalletScreen } from '../../screens/RestoreWalletScreen';
import { proveWalletBinding, RelayerRequestError } from '../../services/blockchain';
import { recreateWalletFromSecret } from '../../services/wallet';
import { AlertManager } from '../../utils/alert';

jest.mock('../../utils/alert', () => ({ AlertManager: { alert: jest.fn() } }));
jest.mock('../../services/blockchain', () => ({
  ...jest.requireActual('../../services/blockchain'),
  proveWalletBinding: jest.fn(),
}));
jest.mock('../../services/wallet', () => ({
  cachePinForSession: jest.fn(),
  recreateWalletFromSecret: jest.fn(),
}));

describe('C-045: RestoreWalletScreen', () => {
  const navigation = {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
  };

  const route = { params: { walletAddress: 'GABC123' } };

  test('checks for an existing backup on entry', () => {
    const screen = RestoreWalletScreen({ navigation, route });
    expect(getScreenText(screen)).toContain('Looking for your backup');
  });

  test('Replace Wallet opens CreatePIN only after confirmation, without a client ID', () => {
    jest.mocked(React.useState).mockReturnValueOnce(['missing_backup', jest.fn()]);
    const screen = RestoreWalletScreen({ navigation, route });
    findPressHandlerWithText(screen, 'Create a New Wallet Instead')!();
    expect(navigation.replace).not.toHaveBeenCalled();

    const buttons = jest.mocked(AlertManager.alert).mock.calls[0][2];
    const replace = buttons?.find(button => button.text === 'Replace Wallet');
    replace?.onPress?.();
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace.mock.calls[0]).toStrictEqual(['CreatePIN', { walletReplacement: true }]);
  });

  test.each([true, false])('restoring an earlier key waits for the binding proof (accepted: %s)', async (accepted) => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    const keypair = Keypair.random();
    const pin = '839264';
    jest.mocked(React.useState)
      .mockReturnValueOnce(['confirm', jest.fn()])
      .mockReturnValueOnce([null, jest.fn()])
      .mockReturnValueOnce([false, jest.fn()])
      .mockReturnValueOnce(['', jest.fn()])
      .mockReturnValueOnce([false, jest.fn()])
      .mockReturnValueOnce(['', jest.fn()])
      .mockReturnValueOnce([keypair.secret(), jest.fn()])
      .mockReturnValueOnce([pin, jest.fn()]);
    jest.mocked(recreateWalletFromSecret).mockResolvedValueOnce(keypair.publicKey());
    if (!accepted) {
      jest.mocked(proveWalletBinding).mockRejectedValueOnce(
        new RelayerRequestError('Wallet is already bound to another user', { code: 'WALLET_OWNERSHIP_DENIED' })
      );
    }

    const previousFrame = global.requestAnimationFrame;
    global.requestAnimationFrame = callback => { callback(0); return 1; };
    jest.useFakeTimers();
    try {
      const screen = RestoreWalletScreen({ navigation, route });
      findElementByType(screen, PINInput)!.props.onChange(pin);
      await jest.runAllTimersAsync();
      const [signedWith, mode] = jest.mocked(proveWalletBinding).mock.calls[0];
      expect(signedWith.publicKey()).toBe(keypair.publicKey());
      expect(mode).toBe('restore');
      if (accepted) {
        expect(recreateWalletFromSecret).toHaveBeenCalledWith(keypair.secret(), pin);
        expect(await AsyncStorage.getItem('wallet_address')).toBe(keypair.publicKey());
      } else {
        expect(recreateWalletFromSecret).not.toHaveBeenCalled();
        expect(await AsyncStorage.getItem('wallet_address')).toBeNull();
      }
    } finally {
      jest.useRealTimers();
      global.requestAnimationFrame = previousFrame;
    }
  });
});
