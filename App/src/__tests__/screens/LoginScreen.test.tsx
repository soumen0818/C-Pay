import { findElementByType, findPressHandlerWithText, getScreenText } from '../utils/screenTestHelpers';
import React from 'react';
import { PINInput } from '../../components/PINInput';
import { unlockWithPin } from '../../services/wallet';
import { LoginScreen } from '../../screens/LoginScreen';

jest.mock('../../services/wallet', () => ({
  MAX_PIN_ATTEMPTS: 5,
  getPinAttemptState: jest.fn()
    .mockResolvedValueOnce({ status: 'available', state: { attempts: 0, lockedUntil: 0 } })
    .mockResolvedValueOnce({ status: 'available', state: { attempts: 1, lockedUntil: 0 } }),
  isLockedOut: () => false,
  shouldWarnAboutWipe: () => false,
  unlockWithPin: jest.fn().mockResolvedValue({ status: 'INVALID_PIN', attempts: 1, attemptsLeft: 14 }),
}));

describe('C-045: LoginScreen', () => {
  const navigation = {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
  };

  test('shows the login prompt and opens PIN recovery', () => {
    const screen = LoginScreen({ navigation });
    expect(getScreenText(screen)).toContain('Welcome Back');

    const forgotPin = findPressHandlerWithText(screen, 'Forgot PIN?');
    expect(forgotPin).not.toBeNull();
    forgotPin?.();
    expect(navigation.navigate).toHaveBeenCalledWith('ForgotPIN');
  });

  test('a wrong PIN shows four attempts remaining before lockout', async () => {
    // Preserve the screen's state updates across the two manual renders.
    const values: unknown[] = [];
    let index = 0;
    const state = jest.mocked(React.useState);
    const original = state.getMockImplementation()!;
    state.mockImplementation((initial?: unknown) => {
      const slot = index++;
      if (!(slot in values)) values[slot] = initial;
      return [values[slot], (value: unknown) => { values[slot] = value; }];
    });
    try {
      const screen = LoginScreen({ navigation });
      findElementByType(screen, PINInput)!.props.onChange('839264');
      await new Promise<void>(resolve => setImmediate(resolve));
      expect(unlockWithPin).toHaveBeenCalledWith('839264', { blockMigration: false });
      index = 0;
      const updated = LoginScreen({ navigation });
      expect(getScreenText(updated)).toMatch(/4\s+attempt\s*s\s+remaining before lockout/);
      expect(navigation.replace).not.toHaveBeenCalled();
    } finally {
      state.mockImplementation(original);
    }
  });
});
