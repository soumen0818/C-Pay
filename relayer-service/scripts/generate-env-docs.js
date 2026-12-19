'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { loadConfig } = require('../config');

// Track what the loader reads without consulting the operator's environment.
const keys = new Set();
const defaults = loadConfig(new Proxy({
  SPONSOR_SECRET: 'placeholder',
  DISTRIBUTION_SECRET: 'placeholder',
  CORS_ORIGIN: 'https://example.org',
  SUPABASE_URL: 'https://example.org',
  SUPABASE_SERVICE_ROLE_KEY: 'placeholder',
}, {
  get(target, name) {
    keys.add(name);
    return target[name];
  },
}));

const rows = ['| Variable | Default | Purpose |', '| --- | --- | --- |'];
function row(name, value, description) {
  if (!keys.delete(name)) throw new Error('Unknown or duplicate variable: ' + name);
  if (value === undefined) throw new Error('Missing default for ' + name);
  rows.push(`| \`${name}\` | \`${value === '' || value === null ? 'unset' : value}\` | ${description} |`);
}

const d = defaults;
row('NODE_ENV', d.nodeEnv, 'Only development allows disabling user authentication.');
row('PORT', d.port, 'HTTP listener port (0–65535).');
row('CORS_ORIGIN', '*', 'Comma-separated HTTP(S) origins. Production requires explicit origins.');
row('STELLAR_NETWORK', d.networkName, 'Select testnet or public.');
row('STELLAR_HORIZON_URL', 'network default', 'Horizon endpoint for the selected network.');
row('ALLOW_CUSTOM_HORIZON', false, 'Allow hosts outside the two built-in Horizon hosts.');
row('ALLOW_HTTP_HORIZON', false, 'Permit non-HTTPS Horizon URLs.');
row('STELLAR_NETWORK_PASSPHRASE', 'network default', 'Stellar network passphrase.');
row('USDC_ASSET_ISSUER', 'network default', 'Must match the built-in Circle issuer for this network.');
row('SPONSOR_SECRET', 'required', 'Sponsor signing seed for reserves and fees.');
row('DISTRIBUTION_SECRET', 'required', 'Distribution signing seed for testnet USDC.');
row('SIGNER_PROVIDER', d.signerProvider, 'Signing backend. Use env for Stellar seeds.');
row('MAX_SIGNS_PER_MINUTE', d.maxSignsPerMinute, 'Signing activity threshold per minute.');
row('STELLAR_BASE_FEE', d.baseFee, 'Base fee in stroops.');
row('FEE_BUMP_MULTIPLIER', d.feeBumpMultiplier, 'Multiplier on the base fee for fee bumps.');
row('TRANSACTION_TIMEOUT_SECONDS', d.transactionTimeoutSeconds, 'Lifetime of relayer-built transactions in seconds.');
row('TRUSTLINE_LIMIT', d.trustlineLimit, 'USDC trustline limit for setup.');
row('MAX_SPONSORED_ACCOUNTS_PER_USER', d.maxSponsoredAccountsPerUser, 'Account sponsorship budget per user.');
row('RELAYER_AUTH_REQUIRED', d.authRequired, 'Defaults to false in development.');
row('RELAYER_ADMIN_TOKEN', d.adminToken, 'Required for operator endpoints, even in development.');
row('SUPABASE_URL', 'unset', 'Project URL. Required with user authentication.');
row('SUPABASE_SERVICE_ROLE_KEY', 'unset', 'Server-only key. Required with user authentication.');
row('SUPABASE_JWT_SECRET', d.supabaseJwtSecret, 'Legacy HS256 verification secret.');
row('SUPABASE_JWT_AUDIENCE', d.supabaseJwtAudience, 'Expected token audience.');
row('SUPABASE_JWT_ISSUER', 'SUPABASE_URL/auth/v1', 'Expected issuer when the project URL is set.');
row('SUPABASE_JWKS_URL', 'SUPABASE_URL/auth/v1/.well-known/jwks.json', 'Signing keys when the project URL is set.');
row('SUPABASE_AUTH_FALLBACK_TO_API', d.supabaseAuthFallbackToApi, 'Allow Supabase Auth API fallback.');
row('JWT_CACHE_TTL_MS', d.jwtCacheTtlMs, 'Token verification cache lifetime in ms.');
row('JWKS_CACHE_TTL_MS', d.jwksCacheTtlMs, 'Signing key cache lifetime in ms.');
row('OUTBOUND_FETCH_TIMEOUT_MS', d.outboundFetchTimeoutMs, 'Outbound fetch timeout in ms.');
row('RATE_LIMIT_WINDOW_MS', d.rateLimitWindowMs, 'Global request window in ms.');
row('RATE_LIMIT_MAX_REQUESTS', d.rateLimitMaxRequests, 'Global requests per window per IP.');
row('TX_RATE_LIMIT_WINDOW_MS', d.txRateLimitWindowMs, 'Transaction lookup window in ms.');
row('TX_RATE_LIMIT_MAX_REQUESTS', d.txRateLimitMaxRequests, 'Transaction lookups per window per IP.');
row('IDEMPOTENCY_TTL_MS', d.idempotencyTtlMs, 'Client idempotency key lifetime in ms.');
row('MAX_PAYMENT_AMOUNT', d.maxPaymentAmount, 'USDC per payment.');
row('MAX_PAYMENT_DAILY_AMOUNT', d.maxPaymentDailyAmount, 'USDC per rolling 24 hours.');
row('MAX_PAYMENT_DAILY_COUNT', d.maxPaymentDailyCount, 'Payments per rolling 24 hours.');
row('MAX_PAYMENT_VELOCITY_PER_MINUTE', d.maxPaymentVelocityPerMinute, 'Payments per minute.');
row('MAX_PAYMENT_TIMEBOUND_MINUTES', d.maxPaymentTimeboundMinutes, 'Maximum minutes until payment expiry.');
row('CHECK_DESTINATION_TRUSTLINE', d.checkDestinationTrustline, 'Check the recipient USDC trustline before submission.');
row('ENABLE_TESTNET_FAUCET', d.addMoneyEnabled, 'Enable Add Money on testnet only.');
row('ADD_MONEY_AMOUNT', d.addMoneyAmount, 'Default USDC claim.');
row('MAX_ADD_MONEY_AMOUNT', d.maxAddMoneyAmount, 'Maximum USDC per claim.');
row('MAX_ADD_MONEY_DAILY_CAP', d.maxAddMoneyDailyCap, 'Daily USDC cap. Takes precedence over ADD_MONEY_DAILY_CAP.');
row('ADD_MONEY_DAILY_CAP', d.maxAddMoneyDailyCap, 'Legacy fallback for the daily cap.');
row('ADD_MONEY_COOLDOWN_MS', d.addMoneyCooldownMs, 'Delay between claims in ms.');
row('ENABLE_QUOTES_API', d.quotesEnabled, 'Enable quote creation and validation.');
row('QUOTE_SIGNATURE_SECRET', d.quoteSignatureSecret, 'Signs quotes. Required for validation.');
row('QUOTE_FEE_BPS', d.quoteFeeBps, 'Fee in basis points (0–10000).');
row('QUOTE_SPREAD_BPS', d.quoteSpreadBps, 'Exchange rate spread in basis points (0–10000).');
row('QUOTE_TTL_SECONDS', d.quoteTtlSeconds, 'Quote lifetime in seconds (1–86400).');
row('ALERT_WEBHOOK_URL', d.alertWebhookUrl, 'Webhook for balance and signing alerts.');
row('LOW_XLM_THRESHOLD', d.lowXlmThreshold, 'Sponsor XLM warning threshold.');
row('LOW_USDC_THRESHOLD', d.lowAssetThreshold, 'Distribution USDC warning threshold.');
row('LOW_BALANCE_CHECK_INTERVAL_MS', d.lowBalanceCheckIntervalMs, 'Balance check interval in ms.');
row('LOW_BALANCE_ALERT_WINDOW_MS', d.lowBalanceAlertWindowMs, 'Alert deduplication window in ms.');
row('LEDGER_INGEST_ENABLED', d.ledgerIngestEnabled, 'Start the worker when configured.');
row('INGEST_POLL_INTERVAL_MS', d.ingestPollIntervalMs, 'Polling interval in ms.');
row('INGEST_PENDING_TIMEOUT_MS', d.ingestPendingTimeoutMs, 'Pending transaction timeout in ms.');
row('INGEST_WALLET_REFRESH_INTERVAL_MS', d.ingestWalletRefreshIntervalMs, 'Wallet cache refresh interval in ms.');
row('INGEST_START_CURSOR', d.ingestStartCursor, 'Initial Horizon cursor.');

if (keys.size) throw new Error('Undocumented variables: ' + [...keys].join(', '));

const file = path.join(__dirname, '../README.md');
const readme = fs.readFileSync(file, 'utf8');
const section = /<!-- env:start -->[\s\S]*?<!-- env:end -->/;
if (!section.test(readme)) throw new Error('Missing README environment table markers');
fs.writeFileSync(file, readme.replace(section, ['<!-- env:start -->', ...rows, '<!-- env:end -->'].join('\n')));
