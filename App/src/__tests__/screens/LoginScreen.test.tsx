import { findPressHandlerWithText, getScreenText } from '../utils/screenTestHelpers';
import { MAX_PIN_ATTEMPTS } from '../../services/wallet';

// LoginScreen takes its own copy of the React hooks when it is loaded, so the
// useState spy has to be installed before the screen module is required.
const mockedReact = jest.requireMock<typeof import('react')>('react');
const passThroughUseState = mockedReact.useState;
const useStateSpy = jest.spyOn(mockedReact, 'useState');
const { LoginScreen } = require('../../screens/LoginScreen') as typeof import('../../screens/LoginScreen');

describe('C-045: LoginScreen', () => {
  const navigation = {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
  };

  afterEach(() => {
    useStateSpy.mockImplementation(passThroughUseState);
  });

  test('shows the login prompt and opens PIN recovery', () => {
    const screen = LoginScreen({ navigation });
    expect(getScreenText(screen)).toContain('Welcome Back');

    const forgotPin = findPressHandlerWithText(screen, 'Forgot PIN?');
    expect(forgotPin).not.toBeNull();
    forgotPin?.();
    expect(navigation.navigate).toHaveBeenCalledWith('ForgotPIN');
  });

  test('shows the remaining attempts after a wrong PIN without crashing', () => {
    // Render as if one wrong PIN has already been recorded. attemptCount is the
    // first LoginScreen state that starts at 0; every other state keeps its
    // initial value.
    let zeroStates = 0;
    useStateSpy.mockImplementation(((initialValue: unknown) => {
      if (initialValue === 0 && zeroStates++ === 0) {
        return [1, jest.fn()];
      }
      return [initialValue, jest.fn()];
    }) as unknown as typeof mockedReact.useState);

    let screen: unknown;
    expect(() => {
      screen = LoginScreen({ navigation });
    }).not.toThrow();

    const remaining = MAX_PIN_ATTEMPTS - 1;
    expect(getScreenText(screen)).toMatch(
      new RegExp(`${remaining}\\s*attempt\\s*s\\s*remaining before lockout`),
    );
  });
});
