import {
  STELLAR_NETWORK, NETWORK_PASSPHRASE, HORIZON_URL, USDC_ASSET_CODE, USDC_ASSET_ISSUER, USDC_ISSUERS,
} from '../constants/network';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StellarSdk from '@stellar/stellar-base';
import { Buffer } from 'buffer';
import { StellarWallet } from './wallet';
import { supabase } from './supabase';
import { generateIdempotencyKey } from '../hooks/usePaymentIntent';

const getExpoDevHost = (): string => {
  const constants = Constants as any;
  const hostUri =
    Constants.expoConfig?.hostUri ||
    constants.manifest2?.extra?.expoGo?.debuggerHost ||
    constants.manifest?.debuggerHost ||
    '';

  return String(hostUri).split(':')[0] || '';
};

const isDevelopmentRuntime = (): boolean => typeof __DEV__ !== 'undefined' && __DEV__;

const resolveRelayerUrl = (): string => {
  const configuredUrl = process.env.EXPO_PUBLIC_STELLAR_RELAYER_URL || '';

  if (configuredUrl) {
    return configuredUrl.replace(/\/+$/, '');
  }

  if (!isDevelopmentRuntime()) {
    return '';
  }

  const expoHost = getExpoDevHost();
  if (expoHost) {
    return `http://${expoHost}:3000`;
  }

  return 'http://localhost:3000';
};

const RELAYER_URL = resolveRelayerUrl();
const BASE_FEE = process.env.EXPO_PUBLIC_STELLAR_BASE_FEE || StellarSdk.BASE_FEE;
const RELAYER_TIMEOUT_MS = 60000;
const ACCOUNT_READY_TIMEOUT_MS = 15000;
const ACCOUNT_READY_POLL_MS = 1500;
const ACCOUNT_READY_CACHE_PREFIX = 'account_ready_v1';
const PAYMENT_TX_TIMEOUT_SECONDS = 300;
const WARMUP_COOLDOWN_MS = 30000;
const IDEMPOTENT_POST_PATHS = new Set(['/accounts/prepare', '/accounts/submit']);

const readyAccountsCache = new Set<string>();

let inFlightWarmUp: Promise<boolean> | null = null;
let lastWarmUpSuccessAt = 0;

export function resetRelayerWarmUpState(): void {
  inFlightWarmUp = null;
  lastWarmUpSuccessAt = 0;
}

/**
 * Fires an unauthenticated GET /health probe so a sleeping free-tier relayer
 * begins waking up before the user confirms a payment.
 * Deduplicates concurrent calls and throttles repeated foreground transitions.
 */
export async function warmUpRelayer(force: boolean = false): Promise<boolean> {
  if (!RELAYER_URL) {
    return false;
  }

  if (!force && lastWarmUpSuccessAt > 0 && Date.now() - lastWarmUpSuccessAt < WARMUP_COOLDOWN_MS) {
    return true;
  }

  if (inFlightWarmUp) {
    return inFlightWarmUp;
  }

  inFlightWarmUp = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), RELAYER_TIMEOUT_MS);

    try {
      const response = await fetch(`${RELAYER_URL}/health`, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
        },
      });
      if (response.ok) {
        lastWarmUpSuccessAt = Date.now();
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
      inFlightWarmUp = null;
    }
  })();

  return inFlightWarmUp;
}

function getAccountReadyCacheKey(accountId: string): string {
  return `${ACCOUNT_READY_CACHE_PREFIX}:${STELLAR_NETWORK}:${accountId}`;
}

async function isAccountReadyCached(accountId: string): Promise<boolean> {
  const cacheKey = getAccountReadyCacheKey(accountId);
  if (readyAccountsCache.has(cacheKey)) {
    return true;
  }

  try {
    const stored = await AsyncStorage.getItem(cacheKey);
    if (stored === 'true') {
      readyAccountsCache.add(cacheKey);
      return true;
    }
  } catch {
    // Storage failures should not block wallet preparation or payments.
  }

  return false;
}

async function markAccountReadyCached(accountId: string): Promise<void> {
  const cacheKey = getAccountReadyCacheKey(accountId);
  readyAccountsCache.add(cacheKey);
  try {
    await AsyncStorage.setItem(cacheKey, 'true');
  } catch {
    // Storage failures should not block wallet preparation or payments.
  }
}

export async function invalidateAccountReadyCache(accountId?: string): Promise<void> {
  if (!accountId) {
    readyAccountsCache.clear();
    return;
  }

  const cacheKey = getAccountReadyCacheKey(accountId);
  readyAccountsCache.delete(cacheKey);
  try {
    await AsyncStorage.removeItem(cacheKey);
  } catch {
    // Ignore storage cleanup errors.
  }
}

function isAccountNotReadyError(error: unknown): boolean {
  const err = error as {
    code?: string;
    message?: string;
    details?: {
      code?: string;
      resultCodes?: {
        transaction?: string;
        operations?: string[];
      };
    };
  };

  const code = err?.code || err?.details?.code || '';
  if (['STELLAR_OP_NO_TRUST', 'STELLAR_OP_NO_ACCOUNT', 'ACCOUNT_NOT_READY'].includes(code)) {
    return true;
  }

  const operations = err?.details?.resultCodes?.operations || [];
  if (operations.includes('op_no_trust') || operations.includes('op_no_account')) {
    return true;
  }

  if (err?.details?.resultCodes?.transaction === 'tx_no_account') {
    return true;
  }

  const lowerMessage = (err?.message || '').toLowerCase();
  return (
    lowerMessage.includes('op_no_trust') ||
    lowerMessage.includes('op_no_account') ||
    lowerMessage.includes('resource missing') ||
    lowerMessage.includes('account not found')
  );
}

export type TransactionStatus = 'pending' | 'success' | 'failed' | 'not_found' | 'unknown';

export type PaymentOptions = {
  beforeSign?: () => Promise<void>;
  note?: string;
  idempotencyKey?: string;
};

type HorizonBalance = {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
};

type HorizonAccount = {
  id: string;
  sequence: string;
  balances: HorizonBalance[];
};

type AccountStatus = {
  retryAfterSeconds?: number | string;
  exists: boolean;
  hasTrustline: boolean;
};

type RelayerErrorBody = {
  error?: string;
  code?: string;
  retryAfterSeconds?: number | string;
  [key: string]: unknown;
};

export class RelayerRequestError extends Error {
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
  details?: RelayerErrorBody;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      retryAfterSeconds?: number;
      details?: RelayerErrorBody;
    } = {}
  ) {
    super(message);
    this.name = 'RelayerRequestError';
    this.status = options.status;
    this.code = options.code;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.details = options.details;
  }
}

export function getNetworkConfig() {
  return {
    network: STELLAR_NETWORK,
    horizonUrl: HORIZON_URL,
    networkPassphrase: NETWORK_PASSPHRASE,
    assetCode: USDC_ASSET_CODE,
    assetIssuer: USDC_ASSET_ISSUER,
    relayerUrl: RELAYER_URL,
  };
}

export function getNetworkDisplayName(network?: string): string {
  const target = (network || STELLAR_NETWORK || '').toLowerCase();
  if (target === 'testnet') return 'Stellar Testnet';
  if (target === 'public' || target === 'mainnet') return 'Stellar Mainnet';
  return `Stellar ${network || STELLAR_NETWORK}`;
}

export function isValidAccountId(accountId: string): boolean {
  return StellarSdk.StrKey.isValidEd25519PublicKey(accountId || '');
}

export function getUsdcAsset(): StellarSdk.Asset {
  const expectedIssuer = STELLAR_NETWORK === 'public' ? USDC_ISSUERS.public : USDC_ISSUERS.testnet;
  if (USDC_ASSET_ISSUER !== expectedIssuer) {
    throw new Error(`USDC issuer does not match Circle's ${STELLAR_NETWORK} issuer`);
  }

  return new StellarSdk.Asset(USDC_ASSET_CODE, USDC_ASSET_ISSUER);
}

export async function getDeletionBalance(accountId: string): Promise<string | null> {
  if (!isValidAccountId(accountId)) return null;
  try {
    const account = await loadHorizonAccount(accountId);
    const line = account.balances.find(item =>
      item.asset_code === USDC_ASSET_CODE && item.asset_issuer === USDC_ASSET_ISSUER
    );
    if (!line) return '0';
    return typeof line.balance === 'string' && /^\d+(?:\.\d{1,7})?$/.test(line.balance)
      ? line.balance : null;
  } catch {
    return null;
  }
}

export async function getBalance(accountId: string): Promise<string> {
  if (!isValidAccountId(accountId)) {
    return '0';
  }

  try {
    const account = await loadHorizonAccount(accountId);
    const balance = account.balances.find(item =>
      item.asset_code === USDC_ASSET_CODE &&
      item.asset_issuer === USDC_ASSET_ISSUER
    );

    return Number(balance?.balance || '0').toFixed(7);
  } catch {
    try {
      const relayerBalance = await relayerRequest<{
        balance: string;
      }>(`/account/${accountId}/balance`);

      return Number(relayerBalance.balance || '0').toFixed(7);
    } catch {
      return '0.00';
    }
  }
}

export async function proveWalletBinding(
  keypair: StellarSdk.Keypair,
  mode: 'register' | 'replace' | 'restore' = 'register'
): Promise<void> {
  const accountId = keypair.publicKey();
  const { challengeId } = await relayerRequest<{ challengeId: string }>('/wallet-bindings/challenge', {
    method: 'POST',
    body: JSON.stringify({ accountId, mode }),
  });
  if (typeof challengeId !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(challengeId)) {
    throw new Error('The relayer returned an invalid wallet challenge.');
  }

  const message = Buffer.from(`C-Pay wallet binding v1\n${mode}\n${accountId}\n${challengeId}`, 'utf8');
  const signature = keypair.sign(message).toString('base64');
  await relayerRequest('/wallet-bindings', {
    method: 'POST',
    body: JSON.stringify({ accountId, mode, challengeId, signature }),
  });
}

export async function ensureAccountReady(
  wallet: StellarWallet,
  options: { forceRefresh?: boolean } = {}
): Promise<void> {
  if (!options.forceRefresh && (await isAccountReadyCached(wallet.publicKey))) {
    return;
  }

  const prepare = () => relayerRequest<{
    alreadyReady: boolean;
    xdr?: string;
    networkPassphrase?: string;
  }>('/accounts/prepare', {
    method: 'POST',
    body: JSON.stringify({ accountId: wallet.publicKey }),
  });
  const prepared = await prepare().catch(async (error) => {
    if (error?.code !== 'WALLET_PROOF_REQUIRED') throw error;
    await proveWalletBinding(wallet.keypair);
    return prepare();
  });

  if (prepared.alreadyReady) {
    await markAccountReadyCached(wallet.publicKey);
    return;
  }

  if (!prepared.xdr || !prepared.networkPassphrase) {
    throw new Error('Account setup could not be prepared');
  }

  const signedXdr = wallet.signXdr(prepared.xdr, prepared.networkPassphrase);

  await relayerRequest('/accounts/submit', {
    method: 'POST',
    body: JSON.stringify({ signedXdr }),
  });

  await waitForAccountReady(wallet.publicKey);
  await markAccountReadyCached(wallet.publicKey);
}

export async function canAddMoney(accountId: string): Promise<boolean> {
  if (!isValidAccountId(accountId)) {
    return false;
  }

  const status = await getAccountStatus(accountId, 8000);
  return status.exists && status.hasTrustline;
}

export async function getTimeUntilNextAddMoney(accountId: string): Promise<number> {
  if (!isValidAccountId(accountId)) {
    return 0;
  }

  try {
    const status = await getAccountStatus(accountId, 8000);
    return normalizeRetryAfterSeconds(status.retryAfterSeconds);
  } catch {
    return 0;
  }
}

export function formatTimeRemaining(seconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(seconds));
  if (totalSeconds <= 0) return 'Available now';

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const remainingSeconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${remainingSeconds}s`;
  }

  if (minutes > 0) {
    return `${minutes}m ${remainingSeconds}s`;
  }

  return `${remainingSeconds}s`;
}

export async function requestAddMoney(
  wallet: StellarWallet,
  idempotencyKey?: string
): Promise<string> {
  const wasCachedReady = await isAccountReadyCached(wallet.publicKey);
  await ensureAccountReady(wallet);

  const key = idempotencyKey || generateIdempotencyKey();

  try {
    const result = await relayerRequest<{ hash: string }>('/add-money', {
      method: 'POST',
      body: JSON.stringify({
        accountId: wallet.publicKey,
        idempotencyKey: key,
      }),
    });

    return result.hash;
  } catch (error) {
    if (wasCachedReady && isAccountNotReadyError(error)) {
      await invalidateAccountReadyCache(wallet.publicKey);
      await ensureAccountReady(wallet, { forceRefresh: true });
      const retryResult = await relayerRequest<{ hash: string }>('/add-money', {
        method: 'POST',
        body: JSON.stringify({
          accountId: wallet.publicKey,
          idempotencyKey: key,
        }),
      });
      return retryResult.hash;
    }
    throw error;
  }
}

async function submitSignedPayment(
  wallet: StellarWallet,
  destination: string,
  normalizedAmount: string,
  idempotencyKey: string,
  beforeSign: PaymentOptions['beforeSign']
): Promise<string> {
  const horizonAccount = await loadHorizonAccount(wallet.publicKey);
  const sourceAccount = new StellarSdk.Account(wallet.publicKey, horizonAccount.sequence);
  const transaction = new StellarSdk.TransactionBuilder(sourceAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(StellarSdk.Operation.payment({
      destination,
      asset: getUsdcAsset(),
      amount: normalizedAmount,
    }))
    .setTimeout(PAYMENT_TX_TIMEOUT_SECONDS)
    .build();

  if (beforeSign) await beforeSign();
  transaction.sign(wallet.keypair);

  const result = await relayerRequest<{ hash: string }>('/payments/submit', {
    method: 'POST',
    body: JSON.stringify({
      signedXdr: transaction.toXDR(),
      idempotencyKey,
    }),
  });

  return result.hash;
}

export async function sendPayment(
  wallet: StellarWallet,
  destination: string,
  amount: string,
  options: PaymentOptions = {}
): Promise<string> {
  if (!isValidAccountId(destination)) {
    throw new Error('Invalid recipient account');
  }

  const normalizedAmount = normalizeAmount(amount);
  const wasCachedReady = await isAccountReadyCached(wallet.publicKey);
  await ensureAccountReady(wallet);

  const idempotencyKey = options.idempotencyKey || generateIdempotencyKey();

  try {
    return await submitSignedPayment(wallet, destination, normalizedAmount, idempotencyKey, options.beforeSign);
  } catch (error) {
    if (wasCachedReady && isAccountNotReadyError(error)) {
      await invalidateAccountReadyCache(wallet.publicKey);
      await ensureAccountReady(wallet, { forceRefresh: true });
      return await submitSignedPayment(wallet, destination, normalizedAmount, idempotencyKey, options.beforeSign);
    }
    throw error;
  }
}

export async function getTransactionReceipt(txHash: string) {
  const status = await getTransactionStatus(txHash);
  if (status === 'unknown' || status === 'pending' || status === 'not_found') {
    return null;
  }

  return {
    hash: txHash,
    status: status === 'success' ? 1 : 0,
  };
}

export async function getTransactionStatus(txHash: string): Promise<TransactionStatus> {
  try {
    const result = await relayerRequest<{ status: TransactionStatus }>(`/tx/${txHash}`);
    return result.status || 'unknown';
  } catch {
    return 'unknown';
  }
}

export function getExplorerUrl(type: 'account' | 'tx', value: string): string {
  const base = process.env.EXPO_PUBLIC_STELLAR_EXPLORER_URL ||
    (STELLAR_NETWORK === 'public'
      ? 'https://stellar.expert/explorer/public'
      : 'https://stellar.expert/explorer/testnet');

  return `${base}/${type}/${value}`;
}

export function isValidTransactionHash(value?: string | null): value is string {
  return /^[a-fA-F0-9]{64}$/.test(value || '');
}

export function formatTransactionHash(value?: string | null): string {
  if (!value) {
    return 'Pending';
  }

  if (value.length <= 18) {
    return value;
  }

  return `${value.slice(0, 10)}...${value.slice(-8)}`;
}

function normalizeAmount(value: string): string {
  const amount = String(value).trim();
  if (!/^\d+(\.\d{1,7})?$/.test(amount)) {
    throw new Error('Please enter a valid amount');
  }

  const parsed = Number(amount);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error('Please enter a valid amount');
  }

  return amount;
}

async function loadHorizonAccount(accountId: string): Promise<HorizonAccount> {
  return horizonRequest<HorizonAccount>(`/accounts/${accountId}`);
}

async function getAccountStatus(
  accountId: string,
  timeoutMs: number = RELAYER_TIMEOUT_MS
): Promise<AccountStatus> {
  return relayerRequest<AccountStatus>(`/account/${accountId}/status`, {}, timeoutMs);
}

async function waitForAccountReady(accountId: string): Promise<void> {
  const deadline = Date.now() + ACCOUNT_READY_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const status = await getAccountStatus(accountId, 8000);
    if (status.exists && status.hasTrustline) {
      return;
    }

    await delay(ACCOUNT_READY_POLL_MS);
  }

  throw new Error('Wallet setup is still confirming on Stellar. Please try again in a few seconds.');
}

async function horizonRequest<T = any>(path: string): Promise<T> {
  const response = await fetch(`${HORIZON_URL}${path}`, {
    headers: {
      Accept: 'application/json',
    },
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(body.detail || body.title || 'Stellar network unavailable');
  }

  return body as T;
}

export async function relayerRequest<T = any>(
  path: string,
  options: RequestInit = {},
  timeoutMs: number = RELAYER_TIMEOUT_MS
): Promise<T> {
  if (!RELAYER_URL) {
    throw new RelayerRequestError('Payment service URL is not configured for this build.', {
      code: 'RELAYER_URL_MISSING',
    });
  }

  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  const optionHeaders = (options.headers || {}) as Record<string, string>;

  const headers = {
    'Content-Type': 'application/json',
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...optionHeaders,
  };

  let attempt = 0;
  const maxAttempts = isRetryableRelayerRequest(path, options, headers) ? 3 : 1;

  while (attempt < maxAttempts) {
    attempt++;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    let body: any = {};

    try {
      response = await fetch(`${RELAYER_URL}${path}`, {
        ...options,
        signal: controller.signal,
        headers,
      });

      body = await response.json().catch(() => ({})) as RelayerErrorBody;

      if (response.status === 202 && body.code === 'PAYMENT_STATUS_UNKNOWN') {
        throw new RelayerRequestError('Payment status unknown. Check activity before retrying.', {
          status: 202, code: body.code, details: body,
        });
      }
      if (!response.ok) {
        // Retry on cold-start-shaped failures (502, 503, 504)
        if ([502, 503, 504].includes(response.status) && attempt < maxAttempts) {
          await delay(2000 * attempt); // Backoff: 2s, 4s...
          continue;
        }

        throw new RelayerRequestError(body.error || 'Payment service unavailable', {
          status: response.status,
          code: body.code,
          retryAfterSeconds: normalizeRetryAfterSeconds(body.retryAfterSeconds),
          details: body,
        });
      }

      return body as T;
    } catch (error: any) {
      clearTimeout(timeout);

      // If it was already thrown by us, rethrow immediately (do not retry client/server errors)
      if (error instanceof RelayerRequestError) {
        throw error;
      }

      // If it's a timeout or network error, maybe retry if we haven't exhausted attempts
      const isAbort = error?.name === 'AbortError';
      if (attempt < maxAttempts) {
        await delay(2000 * attempt);
        continue;
      }

      if (isAbort) {
        throw new RelayerRequestError('Payment service is taking too long to respond. Please try again.', {
          code: 'RELAYER_TIMEOUT',
        });
      }

      throw new RelayerRequestError(
        `Payment service is not reachable. Check your internet connection and relayer URL (${RELAYER_URL}).`,
        { code: 'RELAYER_UNREACHABLE' }
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new RelayerRequestError('Payment service failed after multiple attempts.');
}

function isRetryableRelayerRequest(
  path: string,
  options: RequestInit,
  headers: Record<string, string>
): boolean {
  const method = String(options.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') {
    return true;
  }

  if (IDEMPOTENT_POST_PATHS.has(path)) {
    return true;
  }

  if (typeof headers['Idempotency-Key'] === 'string' && headers['Idempotency-Key'].trim().length > 0) {
    return true;
  }

  if (typeof options.body === 'string') {
    try {
      const parsed = JSON.parse(options.body);
      if (typeof parsed?.idempotencyKey === 'string' && parsed.idempotencyKey.trim().length > 0) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

function normalizeRetryAfterSeconds(value: unknown): number {
  const seconds = Number(value || 0);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0;
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
