jest.mock('react', () => ({
  useState: (initialValue: unknown) => [initialValue, jest.fn()],
  useRef: (initialValue: unknown) => ({ current: initialValue }),
}));

jest.mock('../../utils/biometric', () => ({
  getAuthenticatedWallet: jest.fn(),
}));
jest.mock('../../utils/cpayId', () => ({
  isValidCPayId: (input: string) => input.includes('@cpay'),
  getWalletAddressFromCPayId: jest.fn(),
  formatWalletFingerprint: jest.fn(() => 'G...TEST'),
}));
jest.mock('../../services/blockchain', () => ({
  sendPayment: jest.fn(),
}));
jest.mock('../../services/storage', () => ({
  saveTransaction: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../utils/alert', () => ({
  AlertManager: { alert: jest.fn() },
}));
jest.mock('../../utils/paymentFailure', () => ({
  getPaymentFailureCopy: jest.fn(() => ({
    errorMessage: 'Payment failed',
    errorReason: 'Try again',
    errorCode: 'NETWORK_ERROR',
    category: 'retryable',
  })),
}));

import { getWalletAddressFromCPayId } from '../../utils/cpayId';
import { getAuthenticatedWallet } from '../../utils/biometric';
import { sendPayment } from '../../services/blockchain';
import { AlertManager } from '../../utils/alert';
import { usePaymentSubmission } from '../../hooks/usePaymentSubmission';

const mockedGetWallet = getAuthenticatedWallet as jest.Mock;
const mockedSendPayment = sendPayment as jest.Mock;
const mockedAlert = AlertManager.alert as jest.Mock;

const createSubmission = (isRecipientCurrent = () => true) => {
  const navigation = { replace: jest.fn() };
  const getOrCreateIntent = jest.fn(() => 'retryable-intent-key');
  const clearIntent = jest.fn();
  const onReviewClose = jest.fn();
  const submission = usePaymentSubmission({
    navigation,
    amount: '12.50',
    recipientInput: 'alice@cpay1234',
    isRecipientCurrent,
    recipientAddress: 'GRECIPIENT',
    recipientName: 'Recipient',
    recipientCPayId: 'recipient@cpay',
    walletAddress: 'GSENDER',
    note: 'Thanks',
    getOrCreateIntent,
    clearIntent,
  });
  return { ...submission, navigation, getOrCreateIntent, clearIntent, onReviewClose };
};

describe('usePaymentSubmission', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getWalletAddressFromCPayId as jest.Mock).mockResolvedValue('GRECIPIENT');
    mockedGetWallet.mockResolvedValue('unlocked-wallet');
    mockedSendPayment.mockImplementation(async (_wallet, _address, _amount, options) => {
      await options.beforeSign();
      return 'transaction-hash';
    });
  });

  test('blocks confirmation while lookup is pending', async () => {
    const submission = createSubmission(() => false);
    await submission.executePayment(submission.onReviewClose);
    expect(mockedGetWallet).not.toHaveBeenCalled();
    expect(mockedSendPayment).not.toHaveBeenCalled();
  });

  test.each(['GCHANGED', null])('stops when the entered ID now resolves to %s', async address => {
    (getWalletAddressFromCPayId as jest.Mock).mockResolvedValueOnce(address);
    const submission = createSubmission();
    await submission.executePayment(submission.onReviewClose);
    expect(getWalletAddressFromCPayId).toHaveBeenCalledWith('alice@cpay1234');
    expect(mockedAlert).toHaveBeenCalledWith('Recipient verification failed', expect.any(String));
    expect(submission.navigation.replace).not.toHaveBeenCalled();
  });

  test('routes through processing to success and submits with the intent key', async () => {
    const { executePayment, navigation, clearIntent, onReviewClose } = createSubmission();

    await executePayment(onReviewClose);

    expect(onReviewClose).toHaveBeenCalledTimes(1);
    expect(mockedSendPayment).toHaveBeenCalledWith('unlocked-wallet', 'GRECIPIENT', '12.50', {
      note: 'Thanks',
      beforeSign: expect.any(Function),
      idempotencyKey: 'retryable-intent-key',
    });
    expect(navigation.replace.mock.calls.map(([screen]) => screen)).toEqual([
      'PaymentProcessing',
      'PaymentSuccess',
    ]);
    expect(clearIntent).toHaveBeenCalledTimes(1);
  });

  test('cancelled authentication alerts and does not navigate or clear the intent', async () => {
    mockedGetWallet.mockResolvedValueOnce(null);
    const { executePayment, navigation, clearIntent, onReviewClose } = createSubmission();

    await executePayment(onReviewClose);

    expect(onReviewClose).toHaveBeenCalledTimes(1);
    expect(mockedAlert).toHaveBeenCalledWith('Authentication Failed', 'Transaction cancelled');
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(clearIntent).not.toHaveBeenCalled();
    expect(mockedSendPayment).not.toHaveBeenCalled();
  });

  test('routes failures to PaymentFailure with the reusable intent key', async () => {
    mockedSendPayment.mockImplementationOnce(async (_wallet, _address, _amount, options) => {
      await options.beforeSign();
      throw new Error('network unavailable');
    });
    const { executePayment, navigation, clearIntent, onReviewClose } = createSubmission();

    await executePayment(onReviewClose);

    expect(navigation.replace.mock.calls.map(([screen]) => screen)).toEqual([
      'PaymentProcessing',
      'PaymentFailure',
    ]);
    expect(navigation.replace).toHaveBeenLastCalledWith('PaymentFailure', expect.objectContaining({
      category: 'retryable',
      idempotencyKey: 'retryable-intent-key',
    }));
    expect(clearIntent).not.toHaveBeenCalled();
  });
});
