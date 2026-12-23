# C-Pay relayer

The relayer sponsors Stellar account reserves, submits fee-bump USDC payments,
and ingests Horizon payments into Supabase. New sponsored accounts start with
0 XLM. The distribution account needs a USDC trustline and inventory for the
testnet faucet. The relayer cannot mint USDC.

## Configuration

Include [the shared network configuration](../App/network-config.json) when deploying from the repository root.
From `relayer-service/`, run `npm ci`, set the environment variables below
(or use a local, untracked `.env`), then run `npm start`. Both signing secrets
are required. Production also needs explicit CORS origins and both Supabase
credentials. With authentication enabled, startup checks that `wallet_bindings`
is reachable before opening the listener.

Regenerate this table from [loadConfig](config.js) with
`node scripts/generate-env-docs.js`. Defaults assume production and testnet.
Boolean values accept true/false, yes/no, on/off or 1/0.

<!-- env:start -->
| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `production` | Only development allows disabling user authentication. |
| `PORT` | `3000` | HTTP listener port (0–65535). |
| `CORS_ORIGIN` | `*` | Comma-separated HTTP(S) origins. Production requires explicit origins. |
| `STELLAR_NETWORK` | `testnet` | Select testnet or public. |
| `STELLAR_HORIZON_URL` | `network default` | Horizon endpoint for the selected network. |
| `ALLOW_CUSTOM_HORIZON` | `false` | Allow hosts outside the two built-in Horizon hosts. |
| `ALLOW_HTTP_HORIZON` | `false` | Permit non-HTTPS Horizon URLs. |
| `STELLAR_NETWORK_PASSPHRASE` | `network default` | Stellar network passphrase. |
| `USDC_ASSET_ISSUER` | `network default` | Must match the built-in Circle issuer for this network. |
| `SPONSOR_SECRET` | `required` | Sponsor signing seed for reserves and fees. |
| `DISTRIBUTION_SECRET` | `required` | Distribution signing seed for testnet USDC. |
| `SIGNER_PROVIDER` | `env` | Signing backend. Use env for Stellar seeds. |
| `MAX_SIGNS_PER_MINUTE` | `120` | Signing activity threshold per minute. |
| `STELLAR_BASE_FEE` | `100` | Base fee in stroops. |
| `FEE_BUMP_MULTIPLIER` | `10` | Multiplier on the base fee for fee bumps. |
| `TRANSACTION_TIMEOUT_SECONDS` | `60` | Lifetime of relayer-built transactions in seconds. |
| `TRUSTLINE_LIMIT` | `1000000000` | USDC trustline limit for setup. |
| `MAX_SPONSORED_ACCOUNTS_PER_USER` | `5` | Account sponsorship budget per user. |
| `RELAYER_AUTH_REQUIRED` | `true` | Defaults to false in development. |
| `RELAYER_ADMIN_TOKEN` | `unset` | Required for operator endpoints, even in development. |
| `SUPABASE_URL` | `unset` | Project URL. Required with user authentication. |
| `SUPABASE_SERVICE_ROLE_KEY` | `unset` | Server-only key. Required with user authentication. |
| `SUPABASE_JWT_SECRET` | `unset` | Legacy HS256 verification secret. |
| `SUPABASE_JWT_AUDIENCE` | `authenticated` | Expected token audience. |
| `SUPABASE_JWT_ISSUER` | `SUPABASE_URL/auth/v1` | Expected issuer when the project URL is set. |
| `SUPABASE_JWKS_URL` | `SUPABASE_URL/auth/v1/.well-known/jwks.json` | Signing keys when the project URL is set. |
| `SUPABASE_AUTH_FALLBACK_TO_API` | `false` | Allow Supabase Auth API fallback. |
| `JWT_CACHE_TTL_MS` | `60000` | Token verification cache lifetime in ms. |
| `JWKS_CACHE_TTL_MS` | `600000` | Signing key cache lifetime in ms. |
| `OUTBOUND_FETCH_TIMEOUT_MS` | `5000` | Outbound fetch timeout in ms. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Global request window in ms. |
| `RATE_LIMIT_MAX_REQUESTS` | `100` | Global requests per window per IP. |
| `TX_RATE_LIMIT_WINDOW_MS` | `60000` | Transaction lookup window in ms. |
| `TX_RATE_LIMIT_MAX_REQUESTS` | `30` | Transaction lookups per window per IP. |
| `IDEMPOTENCY_TTL_MS` | `600000` | Client idempotency key lifetime in ms. |
| `MAX_PAYMENT_AMOUNT` | `1000` | USDC per payment. |
| `MAX_PAYMENT_DAILY_AMOUNT` | `5000` | USDC per rolling 24 hours. |
| `MAX_PAYMENT_DAILY_COUNT` | `20` | Payments per rolling 24 hours. |
| `MAX_PAYMENT_VELOCITY_PER_MINUTE` | `10` | Payments per minute. |
| `MAX_PAYMENT_TIMEBOUND_MINUTES` | `15` | Maximum minutes until payment expiry. |
| `CHECK_DESTINATION_TRUSTLINE` | `true` | Check the recipient USDC trustline before submission. |
| `ENABLE_TESTNET_FAUCET` | `false` | Enable Add Money on testnet only. |
| `ADD_MONEY_AMOUNT` | `100` | Default USDC claim. |
| `MAX_ADD_MONEY_AMOUNT` | `1000` | Maximum USDC per claim. |
| `MAX_ADD_MONEY_DAILY_CAP` | `1000` | Daily USDC cap. Takes precedence over ADD_MONEY_DAILY_CAP. |
| `ADD_MONEY_DAILY_CAP` | `1000` | Legacy fallback for the daily cap. |
| `ADD_MONEY_COOLDOWN_MS` | `86400000` | Delay between claims in ms. |
| `ENABLE_QUOTES_API` | `false` | Enable quote creation and validation. |
| `QUOTE_SIGNATURE_SECRET` | `unset` | Signs quotes. Required for validation. |
| `QUOTE_FEE_BPS` | `175` | Fee in basis points (0–10000). |
| `QUOTE_SPREAD_BPS` | `0` | Exchange rate spread in basis points (0–10000). |
| `QUOTE_TTL_SECONDS` | `60` | Quote lifetime in seconds (1–86400). |
| `ALERT_WEBHOOK_URL` | `unset` | Webhook for balance and signing alerts. |
| `LOW_XLM_THRESHOLD` | `5` | Sponsor XLM warning threshold. |
| `LOW_USDC_THRESHOLD` | `100` | Distribution USDC warning threshold. |
| `LOW_BALANCE_CHECK_INTERVAL_MS` | `300000` | Balance check interval in ms. |
| `LOW_BALANCE_ALERT_WINDOW_MS` | `3600000` | Alert deduplication window in ms. |
| `LEDGER_INGEST_ENABLED` | `true` | Start the worker when configured. |
| `INGEST_POLL_INTERVAL_MS` | `5000` | Polling interval in ms. |
| `INGEST_PENDING_TIMEOUT_MS` | `300000` | Pending transaction timeout in ms. |
| `INGEST_WALLET_REFRESH_INTERVAL_MS` | `60000` | Wallet cache refresh interval in ms. |
| `INGEST_START_CURSOR` | `unset` | Initial Horizon cursor. |
<!-- env:end -->

Three additional settings are read directly outside `loadConfig`:

- [app.js](app.js) reads `QUOTE_FX_RATES_JSON` (default `{}`) for cross-currency quotes, for example `{"USD_INR":"83.50"}`. Same-currency quotes use a rate of 1.
- [ingestWorker.js](ingestWorker.js) reads `INGEST_LEADER_LEASE_TTL_MS` (30000 ms) and `INGEST_WALLET_CACHE_MAX_SIZE` (5000 entries).

## Endpoints

[server.js](server.js) delegates startup to [index.js](index.js) and routing to
[app.js](app.js). GET requests have no body. Send POST bodies as
`Content-Type: application/json` (64 KB maximum). The examples below use
`G…` for a Stellar account public key and `…` for base64 transaction XDR.

### Authentication and shared errors

- **Public** routes need no credentials.
- **Operator** routes require `X-Admin-Token: <RELAYER_ADMIN_TOKEN>`. A missing or incorrect header returns 403 `ADMIN_AUTH_REQUIRED`. An unset server token returns 503 `ADMIN_AUTH_NOT_CONFIGURED`.
- **User** routes require `Authorization: Bearer <Supabase access token>` when authentication is enabled. Missing or invalid credentials return 401 `AUTH_REQUIRED`.
- **Wallet** routes require user authentication and check ownership when enabled. Expect 403 `WALLET_OWNERSHIP_DENIED` for another user's wallet or 503 `WALLET_OWNERSHIP_UNAVAILABLE` if the lookup fails. Both submit routes and Add Money can also return 403 `NO_WALLETS_BOUND`.

Errors include an `error` message and usually a `code`, for example
`{"error":"Authentication required","code":"AUTH_REQUIRED"}`. Some include
`retryable` or `retryAfterSeconds`. All routes can return 429 with only
`error` when rate-limited. Invalid JSON returns 400 and oversized bodies
return 413. Exposed errors default to `REQUEST_FAILED` and may include
Stellar `resultCodes` and a `STELLAR_*` code. Other exceptions return
`INTERNAL_ERROR` with the upstream HTTP status or 500.

### Health

| Route | Auth | Response |
| --- | --- | --- |
| `GET /` | Public | 200 `{"service":"C-Pay Stellar Relayer","health":"/health"}` |
| `GET /health` | Public | 200 `{"status":"ok"}` for liveness only |
| `GET /ingest/health` | Operator | 200 worker snapshot, even when `healthy` is false |
| `GET /health/detailed` | Operator | 200 balance and worker report, or 500 `HEALTH_CHECK_FAILED` |

The worker snapshot contains `status`, `healthy`, `isLeader`, `workerId`,
`lag` (alias of `ledgerLag`), `ledgerLag`, `lastIngestedLedger`,
`latestNetworkLedger`, `lastIngestedAt`, `lastCursor` and `metrics`
(`processedCount`, `reconciledCount`, `errorCount`, `lastError`).

The detailed report includes the snapshot under `ingest`, plus
`status: "healthy"`, `network`, `assetCode`, `assetIssuer`, `sponsorPublicKey`,
`distributionPublicKey`, `sponsorXlmBalance`, `distributionUsdcBalance`,
`lowXlm`, `lowAsset`, `authRequired`, `authApiConfigured`,
`legacyJwtSecretConfigured`, `supabasePersistenceEnabled` and `timestamp`.
Check `ingest.healthy` separately from the top-level status.

### GET /account/:accountId/status

**Wallet.** Pass the public key in the path. A 200 response contains
`accountId`, `exists`, `hasTrustline`, `sequence` (if the account exists),
`addMoneyReady` and `retryAfterSeconds`. Readiness means the account exists
and has a USDC trustline. Check cooldown separately. Invalid keys that reach
validation return 400 `REQUEST_FAILED`. A failed cooldown lookup can return
503 `ADD_MONEY_PERSISTENCE_UNAVAILABLE`.

### GET /account/:accountId/balance

**Wallet.** Pass the public key in the path. A 200 response contains
`accountId`, `assetCode`, `assetIssuer`, `balance` (USDC) and `xlmBalance`
as decimal strings. Missing accounts return zero balances. Invalid keys that
reach validation return 400 `REQUEST_FAILED`.

### POST /wallet-bindings/challenge and POST /wallet-bindings

**User.** Request a challenge with `{"accountId":"G…","mode":"register"}`.
The returned `challengeId` expires after five minutes. Issuing a fresh
challenge supersedes the user's previous one. Sign the UTF-8 message
`C-Pay wallet binding v1\n<mode>\n<accountId>\n<challengeId>` with the
Stellar wallet key, using a newline for each `\n`. Submit `accountId`,
`mode`, `challengeId` and the base64 `signature` to `/wallet-bindings`
as the same authenticated user. A successful response returns `accountId`.

`register` activates a proved wallet subject to the sponsorship limit.
`replace` moves the user's profile and C-Pay ID to a proved wallet.
`restore` does the same for a wallet previously bound to the user.
The database consumes the challenge and applies the binding in one transaction.
It rejects wallets that another user actively holds.

Apply `20261222000001_wallet_binding_proof.sql` and then
`20261222000002_restore_wallet_binding.sql` before rolling out the relayer and
app together. New registrations, replacements and earlier-wallet restores
require the updated app.

### POST /accounts/prepare

**Wallet.** Send `{"accountId":"G…"}`. With authentication enabled, the wallet
must already be bound to the caller. A 200 response includes `accountId`,
`sponsorPublicKey` and `alreadyReady`. If false, it also includes `xdr`,
`networkPassphrase` and `requiresAccountSignature: true`. Sign that envelope
with the account key and submit it to the same instance before expiry.

Errors include 400 for an invalid account ID, 403 `WALLET_PROOF_REQUIRED`
for an unbound wallet, 403 `WALLET_OWNERSHIP_DENIED` for another user's wallet,
and 403 `PUBLIC_NETWORK_AUTH_REQUIRED` if auth is disabled on public.

### POST /accounts/submit

**Wallet.** Send `{"signedXdr":"…"}` with the signed setup envelope.
Success returns 200 `{"hash":"…","ledger":123,"status":"success"}`.
Invalid XDR input returns 400 `REQUEST_FAILED`. Missing, expired or mismatched
preparations return 403 `WALLET_OWNERSHIP_DENIED`. Concurrent submission
returns 409 `ACCOUNT_SETUP_IN_FLIGHT`.

### GET /payments/limits and GET /limits

**User.** Both paths accept `?accountId=G…`. The key is required when auth
is disabled and subject to wallet ownership checks when auth is enabled.
A 200 response reports the configured limits and rolling 24-hour usage:

```json
{
  "maxAmountPerTransaction": 1000,
  "maxDailyAmount": 5000,
  "maxTransactionsPerDay": 20,
  "maxDailyCount": 20,
  "maxRequestsPerMinute": 10,
  "amountToday": 25,
  "transactionsToday": 1,
  "remaining": { "amount": 4975, "transactions": 19 }
}
```

Errors include 400 `INVALID_ACCOUNT_ID` or `ACCOUNT_ID_REQUIRED` and
503 `PAYMENT_LIMITS_UNAVAILABLE`.

### POST /payments/submit

**Wallet.** Send `{"signedXdr":"…","idempotencyKey":"payment-123"}`.
Use a signed inner transaction with one USDC payment from the caller's
wallet to another account, a valid upper time bound and an optional text,
ID or hash memo. Success returns 200
`{"hash":"…","ledger":123,"status":"success"}` for the fee bump.

A 202 response with `PAYMENT_STATUS_UNKNOWN` includes the fee-bump hash.
Keep the original key when retrying, even if signing again. The relayer checks
that hash on Horizon before submitting another transaction. Pending records
remain until reconciliation. A failed ledger transaction or a missing hash
after the ingested ledger has passed the time bound permits replacement.
Changing the payment operation or memo requires a new key.

| HTTP | Error codes |
| --- | --- |
| 400 | `REQUEST_FAILED` (including invalid XDR input, operation or asset), `PAYMENT_AMOUNT_EXCEEDED`, `SELF_PAYMENT_PROHIBITED`, `DESTINATION_ACCOUNT_NOT_FOUND`, `DESTINATION_MISSING_TRUSTLINE` |
| 400 | `MISSING_TIME_BOUNDS`, `TIME_BOUNDS_NOT_YET_VALID`, `TIME_BOUNDS_EXPIRED`, `TIME_BOUNDS_WINDOW_EXCEEDED` |
| 400 | `UNSUPPORTED_MEMO_TYPE`, `INVALID_MEMO_TEXT`, `MEMO_TEXT_TOO_LONG`, `INVALID_MEMO_ID`, `INVALID_MEMO_HASH` |
| 429 | `PAYMENT_VELOCITY_EXCEEDED`, `PAYMENT_DAILY_COUNT_EXCEEDED`, `PAYMENT_DAILY_CAP_EXCEEDED` |
| 503 | `PAYMENT_LIMITS_UNAVAILABLE` |

### POST /add-money

**Wallet.** Send `{"accountId":"G…","amount":"25","idempotencyKey":"claim-123"}`.
With auth enabled, omitting the account selects the first owned wallet.
The optional amount defaults to `ADD_MONEY_AMOUNT` and must be positive with
at most seven decimal places. Only testnet supports this faucet. Supabase
persistence is required even in development to lock the claim and record
the cooldown before submission.

Success returns 200
`{"hash":"…","ledger":123,"status":"success","amount":"25","assetCode":"USDC"}`.

| HTTP | Error codes |
| --- | --- |
| 400 | `REQUEST_FAILED`, `PAYMENT_AMOUNT_EXCEEDED` |
| 403 | `ADD_MONEY_DISABLED` |
| 409 | `ACCOUNT_NOT_READY` |
| 429 | `ADD_MONEY_IN_FLIGHT`, `ADD_MONEY_COOLDOWN`, `ADD_MONEY_DAILY_CAP_EXCEEDED` (includes `dailyCap` and `claimedToday`) |
| 503 | `ADD_MONEY_PERSISTENCE_UNAVAILABLE`, `DISTRIBUTION_LOW_ASSET` (includes `distributionBalance` and `requiredAmount`) |

**Retries for payments and Add Money.** Both routes accept an optional
`idempotencyKey` string. Omit it when auth is disabled, since a key without
an authenticated user returns 401 `REQUEST_FAILED`. Reuse the same key and payload for a retry. A stored
success is replayed with 200. A pending request returns 409
`IDEMPOTENCY_IN_FLIGHT` with `retryAfterSeconds: 5`. Changing the payload
returns 422 `IDEMPOTENCY_KEY_REUSED`.

### GET /tx/:hash

**User.** Supply a 64-character hexadecimal hash. A 200 response contains
`hash`, `status` (`success` or `failed`), `ledger`, `createdAt` and `feeCharged`.
Failures include `result_codes` (possibly null). A Horizon 404 becomes
200 `{"hash":"…","status":"not_found"}`. An invalid hash returns 400
`{"error":"Invalid transaction hash"}`. A separate lookup rate limit can
also return 429.

### POST /quotes

**User.** Both quote routes check `ENABLE_QUOTES_API` before authentication
and return 503 `QUOTES_DISABLED` when off. Send a positive amount with up to
two decimals and uppercase three-letter currencies:

```json
{"sendAmount":"10.00","sendCurrency":"USD","receiveCurrency":"INR"}
```

The 201 response echoes the normalized inputs and includes `amountDebited`,
`fee`, `feeBps`, `fxRate`, `spreadBps`, `recipientAmount`, `expiresAt` (UTC),
`rateMovementPolicy`, `ownerId` when authenticated and `signature` when signing
is configured. Amounts and rates are strings. Invalid requests return
400 `INVALID_QUOTE_REQUEST`. Missing rates or malformed rate JSON return
503 `FX_RATE_UNAVAILABLE`.

### POST /quotes/validate

**User.** Send the complete signed quote returned by `POST /quotes` unchanged
as the body. Success returns 200 with the same quote. Errors include
400 `QUOTE_SIGNATURE_MISMATCH`, 403 `QUOTE_OWNER_MISMATCH`, 410 `QUOTE_EXPIRED`,
503 `QUOTE_SIGNING_NOT_CONFIGURED` and 503 `QUOTES_DISABLED`.

## Multi-Instance Architecture & Coordination

When running multiple instances, route account preparation and submission to the same instance. Prepared envelopes are cached locally.

1. **Distributed Add Money Lock**: Add Money requests are serialized across all instances via Supabase `relayer_idempotency_keys` (`key = add-money-user:${authUserId}`). Concurrent requests for the same user on different instances are rejected with `429 ADD_MONEY_IN_FLIGHT` via PostgreSQL unique constraint violation (`23505`). If an instance crashes while holding a lock, subsequent requests detect expired locks and assume ownership.
2. **Cluster-Wide Alert Deduplication**: Low-balance alerts (`ALERT_WEBHOOK_URL`) use `relayer_idempotency_keys` (`key = alert:low-balance`) with a distributed TTL window (`LOW_BALANCE_ALERT_WINDOW_MS`, default: 1 hour). Alerts fire at most once per window across the entire cluster, survive restarts, and automatically reset when account balances recover above threshold.
3. **Stateless Service**: `server.js` avoids unbounded module-level memory state. All caches are strictly bounded with explicit eviction policies.

## In-Memory Cache Eviction Policies

Every remaining in-memory cache is bounded with an explicit eviction policy:

1. **`walletUserCache` (Ingest Worker)**:
   - **Type**: `BoundedLruMap` (Least Recently Used).
   - **Capacity**: Configurable via `INGEST_WALLET_CACHE_MAX_SIZE` (default: 5,000 entries).
   - **Eviction**: When capacity is reached, the least recently accessed wallet mapping is evicted upon new insertion.
   - **Resolution**: Initial cache pre-warming is capped at capacity limit; cache misses resolve on demand via `users` table queries and populate the LRU cache.
2. **`preparedAccountTransactions` (Relayer Service)**:
   - **Type**: Bounded TTL / FIFO Object map.
   - **Capacity**: 10,000 entries (`MAX_PREPARED_ACCOUNT_TRANSACTIONS`).
   - **TTL**: 5 minutes (`PREPARED_ACCOUNT_TRANSACTION_TTL_MS`).
   - **Eviction**: Expired entries are pruned on every access; oldest entries are evicted if capacity exceeds 10,000.
3. **`activeAddMoneyUserLocks` (In-Memory Fallback)**:
   - **Type**: Bounded TTL / FIFO Object map (used only when Supabase persistence is not configured).
   - **Capacity**: 1,000 entries (`MAX_ACTIVE_ADD_MONEY_USER_LOCKS`).
   - **TTL**: Transaction timeout (`TRANSACTION_TIMEOUT_SECONDS * 1000 + 5000`).
   - **Eviction**: Expired entries are pruned on every acquisition; oldest entries are evicted if capacity exceeds 1,000.

## Ledger Ingest Worker Instance Model

The Ingest Worker continuously streams/polls Horizon payment operations:
1. **Active-Standby Leader Election**: Backed by `ingest_state` lease in Supabase (`key = ingest_leader`). Only the elected leader instance actively streams Horizon operations and advances the cursor, preventing split-brain cursor collisions or duplicate ingestion across multiple relayer instances. Standby instances monitor the lease heartbeat and automatically promote to leader if the current leader fails to renew within `INGEST_LEADER_LEASE_TTL_MS` (default: 30 seconds).
2. **Deployment Modes**: In containerized deployments behind a load balancer, set `LEDGER_INGEST_ENABLED=false` on stateless web/API nodes and run a single dedicated background worker with `LEDGER_INGEST_ENABLED=true`. When running multiple instances with `LEDGER_INGEST_ENABLED=true`, the leader lease ensures only one active worker streams at a time.
3. **Resumable Ingestion**: Uses a cursor persisted in Supabase `ingest_state` table to resume without scanning from genesis.
4. **Idempotency**: Upserts into `transactions` with key `(tx_hash, op_index)`. Replaying the same ledger range causes no duplicates.
5. **Reconciliation**: Matches chain records against optimistic pending transactions and marks timed-out pending rows as failed.
6. **Lag Metrics**: Calculates and exposes ledger lag (`latestNetworkLedger - lastIngestedLedger`) via `GET /ingest/health` as `ledgerLag` and `GET /health/detailed` as `ingest.ledgerLag`.

## Production Notes

- **Always-On Hosting for Pilots (No Cold Starts)**: Run the relayer on a paid always-on instance (e.g., Render Starter/Standard or equivalent) or configure an external keep-alive ping against `GET /health` (e.g., every 5–10 minutes). Free-tier instances that spin down after inactivity introduce 30–60 s cold-start delays on the first payment or account-setup request.
- Put the relayer behind HTTPS.
- Restrict `CORS_ORIGIN` to app domains/builds. `*` is rejected when `NODE_ENV=production`.
- Configure Supabase token verification so only authenticated app users can spend sponsored relayer resources. The relayer no longer accepts `EXPO_PUBLIC_SUPABASE_URL` as a server URL.
- `/accounts/prepare` refuses unauthenticated sponsorship on the public network, even when a development configuration disables general user auth.
- Set a strong `RELAYER_ADMIN_TOKEN` and provide it only to trusted monitoring systems; the detailed health endpoints return `403` without it, even when user authentication is disabled.
- Leave `ENABLE_TESTNET_FAUCET=false`. Production money-in requires a licensed on-ramp partner.
- Rotate `SPONSOR_SECRET` and `DISTRIBUTION_SECRET` through infrastructure secrets.
- Keep `ADD_MONEY_AMOUNT`, `MAX_PAYMENT_AMOUNT`, and `ADD_MONEY_COOLDOWN_MS` policy controlled.
- Configure `ALERT_WEBHOOK_URL` for low XLM or low distribution USDC inventory alerts.
