import networkConfig from '../../../network-config.json';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StellarSdk from '@stellar/stellar-base';
import { Buffer } from 'buffer';

const originalRelayerUrl = process.env.EXPO_PUBLIC_STELLAR_RELAYER_URL;
process.env.EXPO_PUBLIC_STELLAR_RELAYER_URL = 'http://localhost:3000';
const {
  getDeletionBalance,
  getBalance,
  getTransactionStatus,
  ensureAccountReady,
  invalidateAccountReadyCache,
  relayerRequest,
  resetRelayerWarmUpState,
  sendPayment,
  warmUpRelayer,
} = require('../../services/blockchain') as typeof import('../../services/blockchain');

// Mock global fetch for relayerRequest
const mockFetch = jest.fn();
(global as any).fetch = mockFetch;

describe('blockchain.ts idempotency key behavior (#33)', () => {
  const mockKeypair = StellarSdk.Keypair.random();
  const mockWallet = {
    publicKey: mockKeypair.publicKey(),
    secretKey: mockKeypair.secret(),
    keypair: mockKeypair,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockFetch.mockReset();
    await AsyncStorage.clear();
    await invalidateAccountReadyCache();
  });

  test('proves possession locally when an account needs a wallet binding', async () => {
    const challengeId = '11111111-2222-4333-8444-555555555555';
    const accountId = mockWallet.publicKey;
    mockFetch
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ code: 'WALLET_PROOF_REQUIRED' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ accountId }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ alreadyReady: true }) });

    await ensureAccountReady(mockWallet as any);

    expect(mockFetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      '/accounts/prepare', '/wallet-bindings/challenge', '/wallet-bindings', '/accounts/prepare',
    ]);
    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({ accountId, mode: 'register' });
    const proof = JSON.parse(mockFetch.mock.calls[2][1].body);
    const message = Buffer.from(`C-Pay wallet binding v1\nregister\n${accountId}\n${challengeId}`, 'utf8');
    expect(proof).toEqual({ accountId, mode: 'register', challengeId, signature: mockKeypair.sign(message).toString('base64') });
  });

  describe('sendPayment', () => {
    test('does not sign or submit when recipient verification fails', async () => {
      const destination = StellarSdk.Keypair.random().publicKey();
      mockFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ alreadyReady: true }) });
      mockFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ sequence: '100' }) });
      const sign = jest.spyOn(mockWallet.keypair, 'sign');
      try {
        await expect(sendPayment(mockWallet as any, destination, '25.00', {
          beforeSign: async () => { throw new Error('Recipient changed'); },
        })).rejects.toThrow('Recipient changed');
        expect(sign).not.toHaveBeenCalled();
        expect(mockFetch).toHaveBeenCalledTimes(2);
      } finally {
        sign.mockRestore();
      }
    });

    test('passes intent idempotencyKey in options to /payments/submit', async () => {
      const destinationKeypair = StellarSdk.Keypair.random();
      const destination = destinationKeypair.publicKey();
      const intentKey = 'abcdef01-2345-4678-89ab-cdef01234567';

      // 1. ensureAccountReady -> account check
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ alreadyReady: true }),
      });
      // 2. loadHorizonAccount
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: mockWallet.publicKey,
          sequence: '100',
          balances: [{ asset_type: 'credit_alphanum4', asset_code: 'USDC', balance: '500.0000000' }],
        }),
      });
      // 3. /payments/submit
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ hash: 'tx-payment-hash-1', status: 'success' }),
      });

      const hash = await sendPayment(mockWallet as any, destination, '25.00', {
        idempotencyKey: intentKey,
        note: 'Lunch payment',
      });

      expect(hash).toBe('tx-payment-hash-1');

      const submitCall = mockFetch.mock.calls.find(call => String(call[0]).includes('/payments/submit'));
      expect(submitCall).toBeDefined();

      const body = JSON.parse(submitCall[1].body);
      expect(body.idempotencyKey).toBe(intentKey);
      expect(body.idempotencyKey).not.toMatch(/\b\d{13}\b/);
    });

    test('reuses exact signedXdr and idempotencyKey on cold-start 503 retry without double-submitting', async () => {
      const timeoutSpy = jest.spyOn(global, 'setTimeout').mockImplementation((cb: any, ms?: number) => {
        if (ms && ms < 10000) {
          return setImmediate(cb) as any;
        }
        return 99999 as any;
      });

      try {
        const destination = StellarSdk.Keypair.random().publicKey();
        const intentKey = '11111111-2222-4333-8444-555555555555';

        mockFetch
          // 1. ensureAccountReady -> /accounts/prepare
          .mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({ alreadyReady: true }),
          })
          // 2. loadHorizonAccount
          .mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({
              id: mockWallet.publicKey,
              sequence: '100',
              balances: [{ asset_type: 'credit_alphanum4', asset_code: 'USDC', balance: '500.0000000' }],
            }),
          })
          // 3. /payments/submit cold-start 503
          .mockResolvedValueOnce({
            ok: false,
            status: 503,
            json: async () => ({ error: 'Service waking up' }),
          })
          // 4. /payments/submit retry succeeds
          .mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({ hash: 'tx-coldstart-ok', status: 'success' }),
          });

        const hash = await sendPayment(mockWallet as any, destination, '15.00', {
          idempotencyKey: intentKey,
        });

        expect(hash).toBe('tx-coldstart-ok');
        const submitCalls = mockFetch.mock.calls.filter(call => String(call[0]).includes('/payments/submit'));
        expect(submitCalls).toHaveLength(2);
        expect(submitCalls[0][1].body).toBe(submitCalls[1][1].body);
        const parsed = JSON.parse(submitCalls[0][1].body);
        expect(parsed.idempotencyKey).toBe(intentKey);

        const tx = StellarSdk.TransactionBuilder.fromXDR(parsed.signedXdr, StellarSdk.Networks.TESTNET);
        if (!('timeBounds' in tx)) throw new Error('Expected a payment transaction');
        const maxTime = Number(tx.timeBounds?.maxTime || 0);
        expect(maxTime).toBeGreaterThanOrEqual(Math.floor(Date.now() / 1000) + 290);
      } finally {
        timeoutSpy.mockRestore();
      }
    });
  });

  describe('warmUpRelayer (#298)', () => {
    beforeEach(() => {
      resetRelayerWarmUpState();
    });

    test('calls GET /health and deduplicates/throttles repeated foreground warm-ups', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ status: 'ok' }),
      });

      const [first, second] = await Promise.all([warmUpRelayer(), warmUpRelayer()]);
      expect(first).toBe(true);
      expect(second).toBe(true);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:3000/health',
        expect.objectContaining({ method: 'GET' })
      );

      // Within cooldown window, subsequent warm-up skips redundant fetch
      const third = await warmUpRelayer();
      expect(third).toBe(true);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    test('swallows errors silently when relayer is unreachable during warm-up', async () => {
      mockFetch.mockRejectedValueOnce(new TypeError('Network request failed'));

      await expect(warmUpRelayer(true)).resolves.toBe(false);
    });
  });

  test('does not retry non-idempotent POST requests lacking an idempotency key', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({ error: 'Service Unavailable' }),
    });

    await expect(
      relayerRequest('/non-idempotent-post', {
        method: 'POST',
        body: JSON.stringify({ amount: '10' }),
      })
    ).rejects.toThrow('Service Unavailable');

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  test('preserves a not_found status so the monitor can apply its timeout policy', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ status: 'not_found' }),
    });

    await expect(getTransactionStatus('a'.repeat(64))).resolves.toBe('not_found');
  });

  describe('account readiness cache & Horizon-first getBalance (#299)', () => {
    test('second payment from a ready account makes one relayer call (skips /accounts/prepare)', async () => {
      const destination = StellarSdk.Keypair.random().publicKey();

      // First payment: prepares + Horizon + submit (2 relayer calls)
      mockFetch
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ alreadyReady: true }) })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ id: mockWallet.publicKey, sequence: '100', balances: [] }),
        })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ hash: 'tx-1', status: 'success' }) });

      await expect(sendPayment(mockWallet as any, destination, '5.00')).resolves.toBe('tx-1');

      // Second payment: cached in memory -> Horizon + /payments/submit (only 1 relayer call)
      mockFetch.mockClear();
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ id: mockWallet.publicKey, sequence: '101', balances: [] }),
        })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ hash: 'tx-2', status: 'success' }) });

      await expect(sendPayment(mockWallet as any, destination, '6.00')).resolves.toBe('tx-2');

      const relayerCalls = mockFetch.mock.calls.filter(call => String(call[0]).includes('localhost:3000'));
      expect(relayerCalls).toHaveLength(1);
      expect(String(relayerCalls[0][0])).toContain('/payments/submit');

      // Clearing only in-memory cache still hits AsyncStorage cache -> still 1 relayer call
      await invalidateAccountReadyCache();
      mockFetch.mockClear();
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ id: mockWallet.publicKey, sequence: '102', balances: [] }),
        })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ hash: 'tx-3', status: 'success' }) });

      await expect(sendPayment(mockWallet as any, destination, '7.00')).resolves.toBe('tx-3');

      const relayerCallsAfterMemoryClear = mockFetch.mock.calls.filter(call => String(call[0]).includes('localhost:3000'));
      expect(relayerCallsAfterMemoryClear).toHaveLength(1);
      expect(String(relayerCallsAfterMemoryClear[0][0])).toContain('/payments/submit');
    });

    test('invalidates cache and re-prepares when /payments/submit fails with op_no_trust', async () => {
      const destination = StellarSdk.Keypair.random().publicKey();

      // Seed cache via initial payment
      mockFetch
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ alreadyReady: true }) })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ id: mockWallet.publicKey, sequence: '100', balances: [] }),
        })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ hash: 'tx-seed', status: 'success' }) });
      await sendPayment(mockWallet as any, destination, '1.00');

      // Next payment fails with STELLAR_OP_NO_TRUST, then re-prepares and succeeds
      mockFetch.mockClear();
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ id: mockWallet.publicKey, sequence: '101', balances: [] }),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 400,
          json: async () => ({
            error: 'USDC trustline setup is missing or incomplete.',
            code: 'STELLAR_OP_NO_TRUST',
            resultCodes: { operations: ['op_no_trust'] },
          }),
        })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ alreadyReady: true }) })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ id: mockWallet.publicKey, sequence: '101', balances: [] }),
        })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ hash: 'tx-recovered', status: 'success' }) });

      await expect(sendPayment(mockWallet as any, destination, '2.00')).resolves.toBe('tx-recovered');

      const relayerUrls = mockFetch.mock.calls
        .map(call => String(call[0]))
        .filter(url => url.includes('localhost:3000'));
      expect(relayerUrls.some(url => url.includes('/accounts/prepare'))).toBe(true);
      expect(relayerUrls.filter(url => url.includes('/payments/submit'))).toHaveLength(2);
    });

    test('deletion distinguishes a network failure from zero and preserves small balances', async () => {
      mockFetch.mockRejectedValueOnce(new Error('offline'));
      await expect(getDeletionBalance(mockWallet.publicKey)).resolves.toBeNull();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ balances: [{
          asset_code: 'USDC', asset_issuer: networkConfig.USDC_ISSUERS.testnet, balance: '0.0000001',
        }] }),
      });
      await expect(getDeletionBalance(mockWallet.publicKey)).resolves.toBe('0.0000001');
    });

    test('getBalance queries Horizon directly first and falls back to relayer on failure', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: mockWallet.publicKey,
          sequence: '1',
          balances: [
            {
              asset_type: 'credit_alphanum4',
              asset_code: 'USDC',
              asset_issuer: networkConfig.USDC_ISSUERS.testnet,
              balance: '42.5000000',
            },
          ],
        }),
      });

      await expect(getBalance(mockWallet.publicKey)).resolves.toBe('42.5000000');
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(String(mockFetch.mock.calls[0][0])).toContain(networkConfig.NETWORKS.testnet.horizonUrl);

      // Fallback to relayer if Horizon fails
      mockFetch.mockClear();
      mockFetch
        .mockRejectedValueOnce(new Error('Horizon down'))
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ balance: '19.25' }),
        });

      await expect(getBalance(mockWallet.publicKey)).resolves.toBe('19.2500000');
      expect(String(mockFetch.mock.calls[1][0])).toContain(`/account/${mockWallet.publicKey}/balance`);
    });
  });
});
