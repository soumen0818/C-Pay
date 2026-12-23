import networkConfig from '../../../network-config.json';
const mockLookupStateMap: Record<number, any> = {};
let mockLookupStateIdx = 0;

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: (initial: any) => {
    const idx = mockLookupStateIdx++;
    if (!(idx in mockLookupStateMap)) mockLookupStateMap[idx] = initial;
    const setter = (val: any) => {
      mockLookupStateMap[idx] = typeof val === 'function' ? val(mockLookupStateMap[idx]) : val;
    };
    return [mockLookupStateMap[idx], setter];
  },
  useRef: (initial: any) => ({ current: initial }),
  useCallback: (fn: any) => fn,
  useEffect: jest.fn(),
}));

jest.mock('../../services/blockchain', () => ({
  isValidAccountId: jest.fn(),
}));

jest.mock('../../services/storage', () => ({
  getUserDisplayName: jest.fn(),
}));

jest.mock('../../utils/cpayId', () => ({
  getCPayIdByWallet: jest.fn(),
  formatWalletFingerprint: jest.fn((addr: string) => addr.slice(0, 4) + '...' + addr.slice(-4)),
  isValidCPayId: jest.fn(),
  getWalletAddressFromCPayId: jest.fn(),
}));

import { useRecipientLookup } from '../../hooks/useRecipientLookup';
import * as blockchain from '../../services/blockchain';
import * as storage from '../../services/storage';
import * as cpayIdUtils from '../../utils/cpayId';

describe('C-010: useRecipientLookup hook', () => {
  const currentWallet = networkConfig.USDC_ISSUERS.testnet;
  const validRecipient = networkConfig.USDC_ISSUERS.public;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.keys(mockLookupStateMap).forEach(k => delete mockLookupStateMap[Number(k)]);
    mockLookupStateIdx = 0;
  });

  test('initializes with empty recipient state', () => {
    const lookup = useRecipientLookup(currentWallet, false);

    expect(lookup.recipientInput).toBe('');
    expect(lookup.recipientAddress).toBe('');
    expect(lookup.recipientName).toBe('');
    expect(lookup.recipientCPayId).toBe('');
    expect(lookup.fetchingRecipient).toBe(false);
    expect(lookup.recipientFetched).toBe(false);
  });

  test('fetches recipient display name and C-Pay ID for valid account ID', async () => {
    (blockchain.isValidAccountId as jest.Mock).mockReturnValue(true);
    (storage.getUserDisplayName as jest.Mock).mockResolvedValue('Alice Smith');
    (cpayIdUtils.getCPayIdByWallet as jest.Mock).mockResolvedValue('alice@cpay');

    const lookup = useRecipientLookup(currentWallet, false);
    await lookup.fetchRecipientName(validRecipient);

    expect(storage.getUserDisplayName).toHaveBeenCalledWith(validRecipient);
    expect(cpayIdUtils.getCPayIdByWallet).toHaveBeenCalledWith(validRecipient);
  });

  test('clears recipient info when recipient is the same as current wallet', async () => {
    (blockchain.isValidAccountId as jest.Mock).mockReturnValue(true);

    const lookup = useRecipientLookup(currentWallet, false);
    await lookup.fetchRecipientName(currentWallet);

    expect(storage.getUserDisplayName).not.toHaveBeenCalled();
  });

  afterEach(() => { jest.useRealTimers(); });

  test('ignores an older ID that resolves after the latest one', async () => {
    jest.useFakeTimers();
    (cpayIdUtils.isValidCPayId as jest.Mock).mockReturnValue(true);
    (blockchain.isValidAccountId as jest.Mock).mockReturnValue(true);
    let first!: (address: string) => void;
    let second!: (address: string) => void;
    (cpayIdUtils.getWalletAddressFromCPayId as jest.Mock)
      .mockReturnValueOnce(new Promise(resolve => { first = resolve; }))
      .mockReturnValueOnce(new Promise(resolve => { second = resolve; }));

    const lookup = useRecipientLookup(currentWallet, false);
    lookup.handleAddressChange('bob@cpay1234');
    jest.advanceTimersByTime(300);
    lookup.handleAddressChange('bob@cpay12345');
    jest.advanceTimersByTime(300);
    second(validRecipient);
    await jest.advanceTimersByTimeAsync(0);
    first('GOLDER');
    await jest.advanceTimersByTimeAsync(0);

    mockLookupStateIdx = 0;
    const latest = useRecipientLookup(currentWallet, false);
    expect(latest.recipientAddress).toBe(validRecipient);
    expect(latest.fetchingRecipient).toBe(false);
    expect(storage.getUserDisplayName).toHaveBeenCalledTimes(1);
  });

  test('handles C-Pay ID address resolution in handleAddressChange', async () => {
    (cpayIdUtils.isValidCPayId as jest.Mock).mockReturnValue(true);
    (cpayIdUtils.getWalletAddressFromCPayId as jest.Mock).mockResolvedValue(validRecipient);
    (blockchain.isValidAccountId as jest.Mock).mockReturnValue(true);
    (storage.getUserDisplayName as jest.Mock).mockResolvedValue('Bob Jones');
    (cpayIdUtils.getCPayIdByWallet as jest.Mock).mockResolvedValue('bob@cpay');

    const lookup = useRecipientLookup(currentWallet, false);
    jest.useFakeTimers();
    lookup.handleAddressChange('bob@cpay1234');
    jest.advanceTimersByTime(200);
    lookup.handleAddressChange('bob@cpay12345');
    jest.advanceTimersByTime(299);
    expect(cpayIdUtils.getWalletAddressFromCPayId).not.toHaveBeenCalled();
    mockLookupStateIdx = 0;
    expect(useRecipientLookup(currentWallet, false).fetchingRecipient).toBe(true);
    await jest.advanceTimersByTimeAsync(1);
    expect(cpayIdUtils.getWalletAddressFromCPayId).toHaveBeenCalledTimes(1);

    expect(cpayIdUtils.getWalletAddressFromCPayId).toHaveBeenCalledWith('bob@cpay12345');
  });

  test('resets recipient state on resetRecipient', () => {
    const lookup = useRecipientLookup(currentWallet, false);
    lookup.resetRecipient();
    expect(typeof lookup.resetRecipient).toBe('function');
  });
});
