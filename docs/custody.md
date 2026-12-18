# Key custody

C-Pay does not issue or custody the USDC asset. Circle controls the USDC issuer; C-Pay must never store an issuer secret or expose minting code (see [usdc-migration.md](usdc-migration.md) and [money-in.md](money-in.md)).

---

## 1. Current State (Testnet Pilot)

In the current testnet pilot deployment, relayer signing relies on **raw environment secrets on a single host** and **single-signer (`1`-of-`1`) Stellar accounts**.

### Threat Model

1. **Host Compromise / Server Breach**: Exfiltration of `.env` or host environment variables exposes `SPONSOR_SECRET` and `DISTRIBUTION_SECRET`, risking loss of sponsor XLM reserves and testnet distribution USDC.
2. **Insider Threat & Operator Mistake**: Accidental logging, commits, or shared operator credentials.
3. **Single Point of Failure (SPOF)**: Rotating compromised keys currently requires updating Stellar account signers, changing environment variables, and restarting the relayer process.

### Key Inventory (Current State)

| Key / Role | Purpose | Current Custody & Signing | Code Reference |
| --- | --- | --- | --- |
| **Relayer Sponsor** (`SPONSOR_SECRET`) | Sponsors new account reserves (`0` XLM starting balance) and fee-bumps user payments (`/accounts/prepare`, `/payments/submit`). | Raw secret seed in env, single-signer Stellar account, loaded via `KeyManager` `env` driver. | [`loadConfig`](../relayer-service/config.js), [`KeyManager`](../relayer-service/keyManager.js) |
| **Relayer Distribution** (`DISTRIBUTION_SECRET`) | Signs legacy testnet-only `/add-money` USDC transfers (disabled by default via `ENABLE_TESTNET_FAUCET=false`; blocked on `public` network). | Raw secret seed in env, single-signer Stellar account, loaded via `KeyManager` `env` driver. | [`loadConfig`](../relayer-service/config.js), [`createApp`](../relayer-service/app.js) |
| **User Wallet** | Signs user-initiated Stellar payments and account sponsorship acceptance. | Created locally on device, encrypted with PIN-derived key in SecureStore + optional encrypted backup in Supabase; never sent to the relayer. | [`EmailVerificationScreen`](../App/src/screens/EmailVerificationScreen.tsx), [`CloudBackupSetupScreen`](../App/src/screens/CloudBackupSetupScreen.tsx) |
| **Ledger Ingest Worker** | Polls/streams Horizon payments and reconciles `transactions` in Supabase. | Read-only Horizon access plus `SUPABASE_SERVICE_ROLE_KEY`; holds no Stellar signing keys. | [`IngestWorker`](../relayer-service/ingestWorker.js) |

### Storage & Signing Implementation

- **Environment-Injected Secrets**: `loadConfig()` requires `SPONSOR_SECRET` and `DISTRIBUTION_SECRET` in the process environment (`requireEnv` in [`relayer-service/config.js`](../relayer-service/config.js)).
- **KeyManager (`env` Driver Only)**: [`relayer-service/keyManager.js`](../relayer-service/keyManager.js) wraps `sponsor` and `distribution` signers using `StellarSdk.Keypair.fromSecret(...)` when `SIGNER_PROVIDER=env` (the default). Passing `SIGNER_PROVIDER=kms` or `vault`, or a `kms://` secret URI, throws an unimplemented error in `createKmsSigner()`.
- **Single-Signer Accounts**: Neither the sponsor account nor the distribution account uses Stellar multi-signature weights or an external co-signer.
- **No Live Runtime Rotation**: Although `KeyManager.rotateKey(role, newSecret)` exists as an in-memory method in [`relayer-service/keyManager.js`](../relayer-service/keyManager.js), no HTTP endpoint, startup watcher, or admin CLI invokes it (`rotateKey` is unused in [`relayer-service/app.js`](../relayer-service/app.js) and [`relayer-service/index.js`](../relayer-service/index.js)).

### Route Authorization & Monitoring

- **Wallet Ownership Scope**: [`relayer-service/app.js`](../relayer-service/app.js) enforces wallet ownership (`requireWalletOwnership`, `requirePathWalletOwnership`, or `requireAccountPreparationOwnership`) on user-wallet routes (`/account/:accountId/status`, `/account/:accountId/balance`, `/accounts/prepare`, `/accounts/submit`, `/payments/submit`, `/add-money`). Other endpoints use different middleware:
  - `GET /health`: unauthenticated minimal liveness probe (`{ "status": "ok" }`).
  - `GET /health/detailed` and `GET /ingest/health`: operator-only via `requireAdminToken` (`X-Admin-Token` matching `RELAYER_ADMIN_TOKEN`).
  - `GET /tx/:hash`, `GET /payments/limits` (and `/limits`), `POST /quotes`, `POST /quotes/validate`: authenticated user via `requireAuthenticatedUser` (with `/quotes/validate` additionally checking `quote.ownerId`).
- **Low-Balance Monitoring**: `checkLowBalanceAlerts()` in [`relayer-service/app.js`](../relayer-service/app.js) runs on `LOW_BALANCE_CHECK_INTERVAL_MS` (default `300000` ms), and `checkSponsorBalanceAlarm()` also runs during `POST /accounts/prepare`. Alerts trigger when:
  - Sponsor XLM balance < `LOW_XLM_THRESHOLD` (default **`5`** XLM).
  - Distribution USDC balance < `LOW_USDC_THRESHOLD` (default **`100`** USDC).
  - Alerts are posted to `ALERT_WEBHOOK_URL` when set and deduplicated across instances via `relayer_idempotency_keys` (`LOW_BALANCE_ALERT_WINDOW_MS`, default `3600000` ms).
- **Signing Velocity Telemetry**: `KeyManager.recordActivity()` logs `[SIGNING_VELOCITY_ALARM]` and posts to `ALERT_WEBHOOK_URL` when signs per minute for a role exceed `MAX_SIGNS_PER_MINUTE` (default `120`). This is an advisory warning only; it does not block signing.
- **Testnet Faucet Default**: `ENABLE_TESTNET_FAUCET` defaults to `false` and `addMoneyEnabled` is always `false` on `STELLAR_NETWORK=public` ([`relayer-service/config.js`](../relayer-service/config.js)).

---

## 2. Target Design (Mainnet Launch Gates)

The controls below are **not yet implemented** and are tracked as launch gates before any mainnet deployment.

### 2.1 Cloud KMS / HSM Signing (`Not started`)

- Replace raw `SPONSOR_SECRET` / `DISTRIBUTION_SECRET` environment variables with a Cloud KMS / HSM driver (`SIGNER_PROVIDER=kms` or `vault`) in [`relayer-service/keyManager.js`](../relayer-service/keyManager.js).
- Authenticate relayer processes via IAM instance roles / Workload Identity instead of static credentials.
- Sign transaction hashes inside hardware boundaries (`ECC_NIST_ED25519` / equivalent) with CloudTrail/KMS audit logs.

### 2.2 Stellar Multi-Signature Policy (`Not started`)

- Configure Stellar thresholds (`low`, `medium`, `high`) and multiple signers on operational accounts so a single compromised relayer host cannot drain funds unilaterally:
  - **Sponsor account**: capped daily sponsorship budget and multi-signer recovery/rotation authority (`High` threshold requiring cold backup key).
  - **Distribution / settlement account** (if operated): `2`-of-`3` or equivalent quorum combining the relayer KMS signer, an automated risk/policy co-signer, and an offline emergency key.
- C-Pay does not operate a USDC asset-issuer key; Circle owns USDC issuance.

### 2.3 Zero-Downtime Key Rotation Runbook (`Not started`)

Target procedure once KMS signing and multisig are implemented:

1. Provision a new KMS key (`G_NEW_KEY`).
2. Submit a Stellar `setOptions` transaction adding `G_NEW_KEY` as a signer with the required weight.
3. Roll relayer instances (or wire an authenticated rotation reload) to sign with the new KMS key URI.
4. Verify signed transactions on Horizon are authorized by `G_NEW_KEY`.
5. Submit a `setOptions` transaction setting the old key's weight to `0` and confirm rejected transactions with the old key fail with `tx_bad_auth`.

---

## 3. Control Status Matrix

| Control | Current Behavior / Gap | Status | Code Reference |
| --- | --- | --- | --- |
| **Written Custody Documentation** | Documents current testnet pilot reality separately from unbuilt mainnet targets | Done | [docs/custody.md](custody.md) |
| **Relayer Signing Abstraction (`env` driver)** | Routes sponsor and distribution signing through `KeyManager` using env secrets | Done | [`KeyManager`](../relayer-service/keyManager.js), [`createApp`](../relayer-service/app.js) |
| **Wallet-Binding Authorization on Wallet Routes** | Enforces user-to-wallet ownership on `/account/*`, `/accounts/*`, `/payments/submit`, `/add-money` | Done | [`requireWalletOwnership`](../relayer-service/app.js) |
| **Low-Balance Alerts (Sponsor XLM & Distribution USDC)** | Polls balances (`LOW_XLM_THRESHOLD=5`, `LOW_USDC_THRESHOLD=100`) and deduplicates webhook alerts | Done | [`checkLowBalanceAlerts`](../relayer-service/app.js), [`loadConfig`](../relayer-service/config.js) |
| **Signing Velocity Telemetry** | Logs warning / sends optional webhook when role signs exceed `MAX_SIGNS_PER_MINUTE=120` (alert-only) | Done | [`KeyManager.recordActivity`](../relayer-service/keyManager.js) |
| **Testnet Faucet Disabled by Default** | `ENABLE_TESTNET_FAUCET=false` by default; hard-blocked on `public` network | Done | [`loadConfig`](../relayer-service/config.js) |
| **No Raw Secrets in Deployed Environments (KMS / HSM)** | Relayer currently requires raw `SPONSOR_SECRET` and `DISTRIBUTION_SECRET` in env; `kms`/`vault` throw unimplemented | Not started | [`createKmsSigner`](../relayer-service/keyManager.js), [`loadConfig`](../relayer-service/config.js) |
| **Stellar Multi-Signature Policy** | Sponsor and distribution accounts operate as single-signer (`1`-of-`1`) accounts | Not started | — |
| **Automated / Live Key Rotation & Rehearsal** | `KeyManager.rotateKey()` is not wired to any relayer route, CLI, or config reload; no live rehearsal performed | Not started | [`KeyManager.rotateKey`](../relayer-service/keyManager.js) |
| **Hard Circuit Breaker on Signing Velocity** | Velocity check only logs/alerts and does not halt signing on threshold breach | Not started | [`KeyManager.recordActivity`](../relayer-service/keyManager.js) |
