import { Logger } from '../utils/logger';
import React, { useState, useEffect } from 'react';

// Home screen: primary account overview for balances and payments.
import {
  View,
  Text,
  TouchableOpacity,
  RefreshControl,
  Animated,
  AppState,
  AppStateStatus,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getBalance, isValidAccountId } from '../services/blockchain';
import { startTransactionPolling, stopTransactionPolling } from '../services/transactionMonitor';
import { getTransactions, Transaction, storageEvents } from '../services/storage';
import { supabase } from '../services/supabase';
import { COLORS, SPACING, FONT_SIZES, BORDER_RADIUS, SHADOWS, createThemedStyles, useTheme } from '../constants/theme';
import {
  MONEY_BALANCE_LABEL,
  MONEY_SYMBOL,
  MONEY_UNIT_LABEL,
  formatMoneyBalance,
} from '../utils/currency';
import { PILOT_NOTICE_TEXT, PILOT_NOTICE_TITLE } from '../utils/pilot';
import { A11Y, HOME as HOME_STRINGS } from '../utils/strings';
import {
  LoadingSpinner,
  TransactionItem,
  TransactionDetailModal,
  Screen,
  Section,
  InfoBanner,
} from '../components';
import type { TransactionDetail } from '../components/TransactionDetailModal';

interface HomeScreenProps {
  navigation: any;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ navigation }) => {
  useTheme();
  const [balance, setBalance] = useState<string>('0');
  const [walletAddress, setWalletAddress] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [selectedTransaction, setSelectedTransaction] = useState<TransactionDetail | null>(null);
  const [showTransactionModal, setShowTransactionModal] = useState(false);
  const fadeAnim = useState(new Animated.Value(0))[0];
  const slideAnim = useState(new Animated.Value(50))[0];
  useEffect(() => {
    loadWalletData();
    
    // Entrance animation
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        friction: 8,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start();
    
    // Start background polling for pending transactions only while foregrounded
    let currentAppState: AppStateStatus = AppState.currentState;
    if (currentAppState === 'active') {
      startTransactionPolling(15000); // Poll every 15 seconds
    }

    const appStateSubscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        stopTransactionPolling();
      } else if (currentAppState !== 'active' && nextState === 'active') {
        startTransactionPolling(15000);
      }
      currentAppState = nextState;
    });
    
    // Listen for new transactions (real-time updates within same app)
    const transactionListener = async (_transaction: Transaction) => {
      loadTransactions();
      const currentAddress = await AsyncStorage.getItem('wallet_address');
      if (currentAddress) {
        loadBalance(currentAddress);
      }
    };
    
    storageEvents.on('transactionSaved', transactionListener);
    
    return () => {
      appStateSubscription.remove();
      stopTransactionPolling();
      storageEvents.off('transactionSaved', transactionListener);
    };
  }, []);

  // Setup Supabase real-time subscription for incoming transactions (for receivers)
  // Scoped strictly to the validated recipient address so animations and polling are not restarted
  useEffect(() => {
    if (!walletAddress || !isValidAccountId(walletAddress)) {
      if (walletAddress) Logger.warn('Invalid account for payment subscription');
      return;
    }

    Logger.info('🔔 Setting up Supabase real-time subscription for incoming payments');

    const channel = supabase
      .channel(`transactions_incoming_${walletAddress}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'transactions',
          filter: `to_address=eq.${walletAddress}`,
        },
        () => {
          loadTransactions();
          loadBalance(walletAddress);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      Logger.info('🚫 Unsubscribed from Supabase real-time incoming payments');
    };
  }, [walletAddress]);

  // Refresh transactions when screen comes into focus
  useFocusEffect(
    React.useCallback(() => {
      loadTransactions();
      if (walletAddress) {
        loadBalance(walletAddress);
      }
    }, [walletAddress])
  );

  const loadWalletData = async () => {
    try {
      const address = await AsyncStorage.getItem('wallet_address');
      if (address) {
        setWalletAddress(address);
        await loadBalance(address);
      }
    } catch (error) {
      Logger.error('Error loading wallet:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadBalance = async (address: string) => {
    try {
      const formatted = await getBalance(address);
      setBalance(formatted);
    } catch (error) {
      Logger.error('Error loading balance:', error);
      setBalance('0.00');
    }
  };

  const loadTransactions = async () => {
    try {
      const txs = await getTransactions();
      // Get last 5 transactions
      setTransactions(txs.slice(0, 10));
    } catch (error) {
      Logger.error('Could not load recent transactions', error);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      loadBalance(walletAddress),
      loadTransactions(),
    ]);
    setRefreshing(false);
  };

  const handleSendMoney = () => {
    navigation.navigate('SendMoney');
  };

  if (loading && !walletAddress) {
    return (
      <LoadingSpinner fullScreen text="Loading your wallet..." />
    );
  }

  return (
    <Screen
      topInset={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          colors={[COLORS.primary]}
          tintColor={COLORS.primary}
        />
      }
    >
      {/* Balance Card with Gradient */}
      <Animated.View
        style={{
          opacity: fadeAnim,
          transform: [{ translateY: slideAnim }],
        }}
      >
        <LinearGradient
          colors={[COLORS.primary, COLORS.primaryDark]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.balanceCard}
        >
          <View style={styles.balanceHeader}>
            <View style={styles.balanceLabelContainer}>
              <Ionicons
                name="wallet-outline"
                size={18}
                color={COLORS.textInverse}
                style={styles.balanceIcon}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
              <Text style={styles.balanceLabel}>{MONEY_BALANCE_LABEL}</Text>
            </View>
          </View>

          <View
            style={styles.balanceAmountContainer}
            accessible
            accessibilityLabel={`${MONEY_BALANCE_LABEL}: ${formatMoneyBalance(balance)} ${MONEY_UNIT_LABEL}. Testnet only.`}
          >
            <Text
              style={styles.balanceCurrency}
              importantForAccessibility="no"
              accessibilityElementsHidden
            >
              {MONEY_SYMBOL}
            </Text>
            <Text
              style={styles.balanceAmount}
              importantForAccessibility="no"
              // Cap font scaling so large-text mode doesn't break the card layout
              maxFontSizeMultiplier={1.2}
            >
              {formatMoneyBalance(balance)}
            </Text>
          </View>

          <Text
            style={styles.balanceUsd}
            importantForAccessibility="no"
            accessibilityElementsHidden
          >
            USD Coin on Stellar testnet
          </Text>
        </LinearGradient>
      </Animated.View>

      {/* Quick Actions */}
      <View style={styles.quickActions}>
        <TouchableOpacity
          style={styles.actionCard}
          onPress={handleSendMoney}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={A11Y.SEND_USDC}
          accessibilityHint="Go to send money screen"
        >
          <View
            style={[styles.actionIconContainer, { backgroundColor: COLORS.primary + '20' }]}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            <Ionicons name="send-outline" size={23} color={COLORS.primary} />
          </View>
          <Text style={styles.actionTitle} importantForAccessibility="no-hide-descendants">
            {HOME_STRINGS.SEND_USDC}
          </Text>
        </TouchableOpacity>

        <View
          style={[styles.actionCard, styles.actionCardDisabled]}
          accessibilityRole="text"
          accessibilityLabel={HOME_STRINGS.ADD_MONEY_DISABLED_HINT}
        >
          <View
            style={[styles.actionIconContainer, { backgroundColor: COLORS.success + '20' }]}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            <Ionicons name="add-circle-outline" size={24} color={COLORS.textMuted} />
          </View>
          <Text style={styles.actionTitle} importantForAccessibility="no-hide-descendants">
            Add Money
          </Text>
          <Text style={styles.actionSubtitle}>Licensed partner coming soon</Text>
        </View>

        <TouchableOpacity
          style={styles.actionCard}
          onPress={() => navigation.navigate('TransactionHistory')}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="View transaction history"
        >
          <View
            style={[styles.actionIconContainer, { backgroundColor: COLORS.info + '20' }]}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            <Ionicons name="receipt-outline" size={23} color={COLORS.info} />
          </View>
          <Text style={styles.actionTitle} importantForAccessibility="no-hide-descendants">
            History
          </Text>
        </TouchableOpacity>
      </View>

      {/* Recent Transactions Section */}
      <Section
        title="Recent Transactions"
        actionLabel={transactions.length > 0 ? 'See All' : undefined}
        onActionPress={() => navigation.navigate('TransactionHistory')}
      >
        {transactions.length === 0 ? (
          <View style={styles.emptyTransactions}>
            <Ionicons name="card-outline" size={44} color={COLORS.textTertiary} style={styles.emptyIcon} />
            <Text style={styles.emptyTitle}>No Transactions Yet</Text>
            <Text style={styles.emptyDescription}>
              Your transaction history will appear here
            </Text>
          </View>
        ) : (
          <View style={styles.transactionsList}>
            {transactions.map((transaction, index) => (
              <TransactionItem
                key={transaction.tx_hash || index}
                transaction={{
                  ...transaction,
                  id: transaction.id || transaction.tx_hash,
                  created_at: transaction.created_at || new Date().toISOString(),
                }}
                currentWallet={walletAddress}
                onPress={() => {
                  setSelectedTransaction({
                    ...transaction,
                    id: transaction.id || transaction.tx_hash,
                    created_at: transaction.created_at || new Date().toISOString(),
                  });
                  setShowTransactionModal(true);
                }}
              />
            ))}
          </View>
        )}
      </Section>

      {/* Info Banner */}
      <InfoBanner
        variant="info"
        title={PILOT_NOTICE_TITLE}
        message={PILOT_NOTICE_TEXT}
      />

      {/* Transaction Detail Modal */}
      <TransactionDetailModal
        visible={showTransactionModal}
        transaction={selectedTransaction}
        onClose={() => {
          setShowTransactionModal(false);
          setSelectedTransaction(null);
        }}
        currentWallet={walletAddress}
      />
    </Screen>
  );
};

const styles = createThemedStyles((COLORS) => ({
  balanceCard: {
    borderRadius: BORDER_RADIUS.xl,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
    overflow: 'hidden',
    position: 'relative',
    ...SHADOWS.lg,
  },
  balanceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  balanceLabelContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  balanceIcon: {
    marginRight: SPACING.xs,
  },
  balanceLabel: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textInverse,
    opacity: 0.9,
    fontWeight: '600',
  },
  balanceAmountContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  balanceAmount: {
    marginRight: SPACING.sm,
    fontSize: 48,
    fontWeight: '700',
    color: COLORS.textInverse,
    letterSpacing: -1,
  },
  balanceCurrency: {
    fontSize: FONT_SIZES.lg,
    color: COLORS.textInverse,
    opacity: 0.85,
    fontWeight: '700',
  },
  balanceUsd: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textInverse,
    opacity: 0.7,
    marginTop: SPACING.xs,
  },
  quickActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginHorizontal: -SPACING.xs,
    marginBottom: SPACING.xl,
  },
  actionCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: SPACING.md,
    alignItems: 'center',
    marginHorizontal: SPACING.xs,
    ...SHADOWS.sm,
  },
  actionCardDisabled: {
    opacity: 0.65,
  },
  actionIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  actionTitle: {
    fontSize: FONT_SIZES.xs,
    fontWeight: '600',
    color: COLORS.text,
    textAlign: 'center',
  },
  actionSubtitle: {
    marginTop: 2,
    fontSize: 11,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
  transactionsList: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.lg,
    overflow: 'hidden',
    ...SHADOWS.sm,
  },
  emptyTransactions: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.lg,
    padding: SPACING.xl,
    alignItems: 'center',
    ...SHADOWS.sm,
  },
  emptyIcon: {
    marginBottom: SPACING.md,
  },
  emptyTitle: {
    fontSize: FONT_SIZES.lg,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: SPACING.xs,
  },
  emptyDescription: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
}));
