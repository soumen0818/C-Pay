import { Logger } from '../utils/logger';
import { getTransactionStatus, isValidTransactionHash } from './blockchain';
import { updateTransactionStatus, getTransactions } from './storage';

/**
 * Background service to poll pending transactions and update their status
 * This runs independently and updates Supabase, which triggers real-time updates
 */

let isPolling = false;
let pollingInterval: NodeJS.Timeout | null = null;

// Give a submitted transaction time to appear on Stellar before expiring a missing hash.
export const TRANSACTION_NOT_FOUND_TIMEOUT_MS = 120_000;
const NOT_FOUND_FAILURE_REASON = 'Transaction was not found on Stellar before confirmation timed out.';

/**
 * Check status of a single transaction and update if confirmed
 * Phase 2: Updated to handle internal_status and user_visible_status
 */
export async function checkTransactionStatus(txHash: string): Promise<string> {
  try {
    if (!isValidTransactionHash(txHash)) {
      Logger.warn('Skipping invalid transaction hash');
      return 'unknown';
    }

    const status = await getTransactionStatus(txHash);
    
    if (status === 'success') {
      await updateTransactionStatus(
        txHash,
        'success',
        'confirmed',
        new Date().toISOString()
      );
    } else if (status === 'failed') {
      await updateTransactionStatus(
        txHash,
        'failed',
        'failed',
        undefined,
        'Transaction failed on blockchain'
      );
    }
    return status;
  } catch (error) {
    Logger.error('Transaction status lookup failed', error);
    return 'unknown';
  }
}

/**
 * Poll all pending transactions and update their status
 */
export async function pollPendingTransactions(): Promise<void> {
  try {
    const transactions = await getTransactions();
    const pendingTxs = transactions.filter(tx =>
      tx.status === 'pending' && isValidTransactionHash(tx.tx_hash)
    );
    
    if (pendingTxs.length === 0) {
      return;
    }
    
    
    // Check each pending transaction
    for (const tx of pendingTxs) {
      const status = await checkTransactionStatus(tx.tx_hash);
      if (status === 'not_found' && hasNotFoundTimedOut(tx)) {
        await updateTransactionStatus(
          tx.tx_hash,
          'failed',
          'failed',
          undefined,
          NOT_FOUND_FAILURE_REASON
        );
      }
    }
  } catch (error) {
    Logger.error('Pending transaction poll failed', error);
  }
}

/**
 * Start automatic polling of pending transactions
 * Polls every 10 seconds by default
 */
export function startTransactionPolling(intervalMs: number = 10000): void {
  if (isPolling) {
    return;
  }
  
  isPolling = true;
  
  // Poll immediately
  pollPendingTransactions();
  
  // Then poll at intervals
  pollingInterval = setInterval(() => {
    pollPendingTransactions();
  }, intervalMs);
}

/**
 * Stop automatic polling
 */
export function stopTransactionPolling(): void {
  if (!isPolling) {
    return;
  }
  
  isPolling = false;
  
  if (pollingInterval) {
    clearInterval(pollingInterval);
    pollingInterval = null;
  }
}

function hasNotFoundTimedOut(tx: { created_at?: string; submitted_at?: string }): boolean {
  const submittedAt = tx.submitted_at || tx.created_at;
  const submittedAtMs = submittedAt ? new Date(submittedAt).getTime() : NaN;
  return Number.isFinite(submittedAtMs)
    && Date.now() - submittedAtMs >= TRANSACTION_NOT_FOUND_TIMEOUT_MS;
}
