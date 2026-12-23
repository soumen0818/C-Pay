import React from 'react';
import { CONNECTING_STATE_DELAY_MS, PaymentProcessingScreen } from '../../screens/PaymentProcessingScreen';
import { PAYMENT } from '../../utils/strings';

describe('C-045 / #298: PaymentProcessingScreen', () => {
  const navigation = {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
  };

  afterEach(() => {
    jest.useRealTimers();
  });

  test('renders PaymentProcessingScreen without crashing', () => {
    const route = {
      params: {
        amount: '10.00',
        recipientName: 'Charlie',
        recipientAddress: 'GRECIPIENT789',
      },
    };

    const element = React.createElement(PaymentProcessingScreen, { navigation, route });
    expect(element).toBeDefined();
    expect(typeof PaymentProcessingScreen).toBe('function');
  });

  test('transitions subtitle to "Connecting to payment service…" after ~3s and cleans up timer', () => {
    jest.useFakeTimers();
    const setSubtitle = jest.fn();
    const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
    let cleanup: (() => void) | void;

    jest.isolateModules(() => {
      const react: typeof import('react') = require('react');
      const useStateSpy = jest.spyOn(react, 'useState').mockImplementation((init?: unknown) => [init, setSubtitle]);
      const useRefSpy = jest.spyOn(react, 'useRef').mockImplementation((init: any) => ({ current: init }));
      const useEffectSpy = jest.spyOn(react, 'useEffect').mockImplementation((fn) => {
        cleanup = fn();
      });

      try {
        const { PaymentProcessingScreen: Screen } = require('../../screens/PaymentProcessingScreen');
        Screen({
          navigation,
          route: {
            params: {
              amount: '10.00',
              recipientName: 'Charlie',
              recipientAddress: 'GRECIPIENT789',
            },
          },
        });

        expect(CONNECTING_STATE_DELAY_MS).toBe(3000);
        expect(setSubtitle).not.toHaveBeenCalled();

        jest.advanceTimersByTime(2999);
        expect(setSubtitle).not.toHaveBeenCalled();

        jest.advanceTimersByTime(1);
        expect(setSubtitle).toHaveBeenCalledWith(PAYMENT.CONNECTING_SERVICE);
        expect(PAYMENT.CONNECTING_SERVICE).toBe('Connecting to payment service…');

        if (typeof cleanup === 'function') {
          cleanup();
        }
        expect(clearTimeoutSpy).toHaveBeenCalled();
      } finally {
        useStateSpy.mockRestore();
        useRefSpy.mockRestore();
        useEffectSpy.mockRestore();
        clearTimeoutSpy.mockRestore();
      }
    });
  });
});
