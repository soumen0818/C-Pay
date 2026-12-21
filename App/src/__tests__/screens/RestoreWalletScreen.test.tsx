import { findPressHandlerWithText, getScreenText } from '../utils/screenTestHelpers';
import React from 'react';
import { RestoreWalletScreen } from '../../screens/RestoreWalletScreen';
import { AlertManager } from '../../utils/alert';

jest.mock('../../utils/alert', () => ({ AlertManager: { alert: jest.fn() } }));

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
});
