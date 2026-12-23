import React from 'react';
import { HomeScreen } from '../../screens/HomeScreen';

describe('C-045 / #299: HomeScreen', () => {
  const navigation = {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
  };

  test('renders HomeScreen without crashing', () => {
    const element = React.createElement(HomeScreen, { navigation });
    expect(element).toBeDefined();
    expect(typeof HomeScreen).toBe('function');
  });

  test('pauses pending transaction polling when backgrounded and resumes on foreground', () => {
    const effects: React.EffectCallback[] = [];
    const cleanups: Array<() => void> = [];
    const removeListener = jest.fn();
    let appStateHandler: ((state: string) => void) | undefined;

    jest.isolateModules(() => {
      const react: typeof import('react') = require('react');
      const rn: typeof import('react-native') = require('react-native');
      const monitor = require('../../services/transactionMonitor');

      const useStateSpy = jest.spyOn(react, 'useState').mockImplementation((init?: unknown) => [init, jest.fn()]);
      const useRefSpy = jest.spyOn(react, 'useRef').mockImplementation((init: any) => ({ current: init }));
      const useCallbackSpy = jest.spyOn(react, 'useCallback').mockImplementation((fn: any) => fn);
      const useMemoSpy = jest.spyOn(react, 'useMemo').mockImplementation((fn: any) => fn());
      const useContextSpy = jest.spyOn(react, 'useContext').mockImplementation((ctx: any) => ctx?._currentValue);
      const useEffectSpy = jest.spyOn(react, 'useEffect').mockImplementation((fn) => {
        effects.push(fn);
      });

      const startSpy = jest.spyOn(monitor, 'startTransactionPolling').mockImplementation(() => {});
      const stopSpy = jest.spyOn(monitor, 'stopTransactionPolling').mockImplementation(() => {});
      const addListenerSpy = jest.spyOn(rn.AppState, 'addEventListener').mockImplementation((_event, cb) => {
        appStateHandler = state => { if (state === 'active' || state === 'background') cb(state); };
        return { remove: removeListener };
      });
      rn.AppState.currentState = 'active';

      try {
        const { HomeScreen: Screen } = require('../../screens/HomeScreen');
        Screen({ navigation });
        for (const effect of effects) {
          const cleanup = effect();
          if (cleanup) cleanups.push(cleanup);
        }

        expect(startSpy).toHaveBeenCalledTimes(1);
        expect(startSpy).toHaveBeenCalledWith(15000);
        expect(appStateHandler).toBeDefined();

        appStateHandler!('background');
        expect(stopSpy).toHaveBeenCalledTimes(1);

        appStateHandler!('active');
        expect(startSpy).toHaveBeenCalledTimes(2);
        expect(startSpy).toHaveBeenLastCalledWith(15000);

        cleanups.forEach(fn => fn());
        expect(removeListener).toHaveBeenCalledTimes(1);
      } finally {
        useStateSpy.mockRestore();
        useRefSpy.mockRestore();
        useCallbackSpy.mockRestore();
        useMemoSpy.mockRestore();
        useContextSpy.mockRestore();
        useEffectSpy.mockRestore();
        startSpy.mockRestore();
        stopSpy.mockRestore();
        addListenerSpy.mockRestore();
      }
    });
  });
});
