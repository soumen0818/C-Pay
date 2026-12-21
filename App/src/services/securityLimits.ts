import { Logger } from '../utils/logger';
import { formatMoneyAmount } from '../utils/currency';
import { relayerRequest } from './blockchain';

// Client-side limits helper
// Authoritative limit values and aggregations are strictly enforced by the relayer service.
// The client fetches limits from the authenticated server endpoint for instant UX feedback only.

export interface TransactionLimitsStatus {
  maxAmountPerTransaction: number;
  maxDailyAmount: number;
  maxTransactionsPerDay: number;
  maxDailyCount: number;
  maxRequestsPerMinute: number;
  amountToday: number;
  transactionsToday: number;
  remaining: {
    transactions: number;
    amount: number;
  };
}

/**
 * Fetch current transaction limits and usage status from the relayer.
 * Fails closed by throwing if the endpoint or network is unreachable.
 */
export async function getTransactionLimitsStatus(): Promise<TransactionLimitsStatus> {
  try {
    return await relayerRequest<TransactionLimitsStatus>('/payments/limits');
  } catch (error) {
    Logger.error('Failed to get transaction limits status from relayer:', error);
    throw error;
  }
}

/**
 * Check if the user has exceeded limits for instant UX feedback.
 * Note: Relayer enforces all limits authoritatively server-side on submission.
 * Fails closed: an error during the check returns allowed: false.
 */
export async function checkTransactionLimit(amount: string): Promise<{
  allowed: boolean;
  reason?: string;
}> {
  try {
    const amountNum = parseFloat(amount);
    if (!amount || isNaN(amountNum) || amountNum <= 0) {
      return {
        allowed: false,
        reason: 'Please enter a valid amount',
      };
    }

    const limits = await getTransactionLimitsStatus();

    // Check single transaction amount limit
    if (amountNum > limits.maxAmountPerTransaction) {
      return {
        allowed: false,
        reason: `Maximum amount per transaction is ${formatMoneyAmount(limits.maxAmountPerTransaction)}`,
      };
    }

    // Check daily transaction count limit
    if (limits.remaining.transactions <= 0) {
      return {
        allowed: false,
        reason: `Daily transaction limit reached (${limits.maxTransactionsPerDay} transactions per day)`,
      };
    }

    // Check daily amount limit
    if (amountNum > limits.remaining.amount) {
      return {
        allowed: false,
        reason: `Daily amount limit exceeded. ${formatMoneyAmount(limits.remaining.amount)} remaining of ${formatMoneyAmount(limits.maxDailyAmount)} per day`,
      };
    }

    return { allowed: true };
  } catch (error: any) {
    // Fail closed: a limit-check failure rejects rather than allows
    Logger.error('Error checking transaction limit (failing closed):', error);
    return {
      allowed: false,
      reason: error?.message || 'Transaction limits service is temporarily unavailable. Please try again.',
    };
  }
}
