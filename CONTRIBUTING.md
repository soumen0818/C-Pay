# Contributing to C-Pay

Thanks for helping improve C-Pay. This repo contains a mobile wallet, a Stellar relayer, Stellar USDC rail scripts, and Supabase database migrations, so contributions should be careful about user safety, payment correctness, and clear UX.

## Code of Conduct

This project follows the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md). By participating, you agree to uphold it.

## Project Areas

| Directory | Description |
| --- | --- |
| `App/` | Expo React Native mobile wallet |
| `relayer-service/` | Express relayer for sponsored account setup, fee-bump payments, and Horizon ledger ingestion |
| `Blockchain/` | Stellar Circle USDC helpers, operator scripts, and rail tests |
| `supabase/` | Database migrations, local config, and pgTAP tests |
| `docs/` | Security, USDC migration, money-in, and operating notes |
| `public/` | Screenshots and UI assets |

## Before You Start

1. **Open an issue first** for large changes. Small fixes (typos, obvious bugs) can go straight to a PR.
2. Keep changes scoped to one feature, bug, or refactor.
3. Do not commit real secrets, Stellar secret seeds, service-role keys, production `.env` files, or private user data.
4. Treat wallet, relayer, and transaction changes as security-sensitive.

## Local Setup (Clone to Run)

Follow this sequence—**Supabase → Stellar Keys → Relayer → Mobile App**—to boot the stack and send a testnet USDC payment between two accounts.

### 1. Prerequisites

- **Node.js**: v20+ (CI runs Node 20; Expo SDK 54 and React Native 0.81 require Node ≥ 20)
- **Git**
- **Supabase CLI**: required for local database startup (`supabase start`) and pgTAP tests (`supabase test db`)
- **Expo Go** on your iOS/Android device, or an iOS Simulator / Android Emulator

Clone the repository and install dependencies across all three Node packages:

```bash
git clone https://github.com/soumen0818/C-Pay.git
cd C-Pay

cd App && npm install
cd ../relayer-service && npm install
cd ../Blockchain && npm install
cd ..
```

### 2. Supabase Project Setup

The files in `supabase/migrations/` are the only database schema source. Do not apply a separate schema file or migrations from another directory.

Provision a fresh local database from the repository root:

```bash
supabase start
```

This starts the local Supabase stack and applies the complete migration chain in filename order. Copy the **Project URL** (`API URL`), **anon key** (`Publishable key`), and **service_role key** (`Secret key`) from the command output.

- **Email OTP length**: The mobile app validates an **8-digit** email OTP (`EMAIL_OTP_LENGTH = 8` in `App/src/screens/EmailVerificationScreen.tsx`). When using a hosted Supabase project (or customizing local auth), set the email OTP length to `8` in Supabase Auth settings (Supabase defaults to `6`).

#### Database Migration Guidelines

- **Never edit applied migrations**: Migrations are strictly append-only. Because migrations have already run in pilot and production environments, applied migrations must **never** be edited, renamed, or deleted. Rewriting migration history causes checksum discrepancies and broken schemas across environments.
- **Forward-fix policy**: C-Pay follows a forward-fix (roll-forward) migration policy. Rollback scripts cannot safely restore dropped data, tables, or columns; any necessary schema fix, revert, or drop must be implemented by authoring a new forward-running migration.
- **Idempotency**: All migrations must be idempotent and safely re-runnable against existing databases. Use `CREATE TABLE IF NOT EXISTS`, `DROP TABLE IF EXISTS`, and always precede `CREATE POLICY` statements with `DROP POLICY IF EXISTS`.
- **Built-in UUID generation**: Use PostgreSQL's built-in `gen_random_uuid()` rather than `uuid_generate_v4()` from `uuid-ossp` for primary keys and UUID column defaults.
- **Privilege & RLS Lockdown**: All client-facing tables must enable Row Level Security (RLS). Explicitly revoke privileges from `anon` and `authenticated` roles, granting only least-privilege operations. Verify schema and RLS policies with `supabase test db`.

### 3. Generate and Fund Stellar Testnet Keys

The relayer needs two Stellar accounts: a **sponsor** account (`SPONSOR_SECRET`, which pays account/trustline reserves and fee-bump fees) and a **distribution** account (`DISTRIBUTION_SECRET`).

1. Generate both keypairs from `Blockchain/`:

   ```bash
   cd Blockchain
   npm run create:keypairs
   ```

   Save the printed `SPONSOR_PUBLIC_KEY`, `SPONSOR_SECRET`, `DISTRIBUTION_PUBLIC_KEY`, and `DISTRIBUTION_SECRET`.

2. Fund the **sponsor** account with testnet XLM via Stellar Friendbot:

   ```bash
   curl "https://friendbot.stellar.org/?addr=<SPONSOR_PUBLIC_KEY>"
   ```

3. Configure `Blockchain/.env` with your distribution secret and canonical Circle testnet USDC issuer, then run `setup:usdc` to fund the distribution account via Friendbot and create its USDC trustline:

   ```bash
   cat <<'EOF' > .env
   STELLAR_NETWORK=testnet
   USDC_ASSET_ISSUER=GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
   DISTRIBUTION_PUBLIC_KEY=<DISTRIBUTION_PUBLIC_KEY>
   DISTRIBUTION_SECRET=<DISTRIBUTION_SECRET>
   EOF

   npm run setup:usdc
   cd ..
   ```

### 4. Environment Configuration

Copy the environment templates for the relayer and the app:

```bash
cp relayer-service/.env.example relayer-service/.env
cp App/.env.example App/.env
```

Edit **`relayer-service/.env`**:

- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: set to the local (or project) Supabase credentials from step 2. These are required when `RELAYER_AUTH_REQUIRED=true` (the default in `.env.example`) as well as for limits, Add Money, and Horizon ledger ingest.
- `SPONSOR_SECRET` and `DISTRIBUTION_SECRET`: set to the secret seeds generated in step 3.
- `STELLAR_NETWORK=testnet`
- `USDC_ASSET_ISSUER=GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` (Circle's canonical testnet USDC issuer).

Edit **`App/.env`**:

- `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`: set to your Supabase URL and anon key.
- `EXPO_PUBLIC_STELLAR_NETWORK=testnet`
- `EXPO_PUBLIC_STELLAR_RELAYER_URL=http://<YOUR_LOCAL_IP>:3000` (use your machine's LAN IP, e.g., `http://192.168.1.5:3000`, instead of `localhost` when running on a physical phone via Expo Go).

### 5. Running the Relayer and App Locally

Start the backend relayer (default port **3000**):

```bash
cd relayer-service
npm start
```

Confirm it is healthy:

```bash
curl http://localhost:3000/health
# {"status":"ok"}
```

In a second terminal, start the Expo app (Metro bundler on port **8081**):

```bash
cd App
npx expo start
```

Open the app in Expo Go (by scanning the QR code) or launch an emulator/simulator.

### 6. Sending a Testnet Payment Between Two Accounts

1. **Create Account A**: Complete onboarding (email OTP, profile, PIN, and wallet creation) in the app. During wallet setup (`/accounts/prepare`), the relayer sponsors Account A's Stellar account creation and Circle USDC trustline from `SPONSOR_SECRET` (starting XLM balance is `0`; the relayer does **not** use Friendbot for user wallets).
2. **Create Account B**: Repeat onboarding with a second email (on a second device/emulator or after signing out) and note Account B's C-Pay ID or Stellar `G...` public key.
3. **Fund Account A with testnet USDC**: C-Pay's Add Money flow is disabled in the UI (`ENABLE_TESTNET_FAUCET=false` by default). Request testnet USDC for Account A's Stellar `G...` public key from the [Circle Faucet](https://faucet.circle.com/) (select **Stellar** and **USDC**).
4. **Send a payment**: In Account A, enter Account B's C-Pay ID or Stellar address, specify a USDC amount, and confirm with your PIN. The app signs the payment locally and submits it to the relayer for fee-bump sponsorship.

### 7. "You're Set Up Correctly When..."

1. Both Account A and Account B complete onboarding and display their Stellar `G...` addresses and `0.00 USDC` initial balance.
2. Your Supabase `users` and `wallet_bindings` tables contain rows for the created users.
3. After funding Account A via Circle Faucet, sending USDC to Account B updates both balances and records the transaction in the Supabase `transactions` table and the in-app transaction history.

## Running Checks

Run the checks relevant to your change before opening a pull request:

### Lint & Syntax

CI enforces:
- No `console.log`/`debug`/`info`/`warn`/`error` calls in `App/src/` outside `App/src/utils/logger.ts` and test/mock directories (use `Logger`).
- Package `lint` scripts if defined (`npm --prefix <pkg> run lint --if-present`).
- Node syntax checks across `relayer-service` and `Blockchain` `.js`/`.cjs` files (`node --check <file>`).

### Mobile App

```bash
cd App
npx expo install --check
npm run typecheck
npm test -- --runInBand --ci
```

### Database

```bash
supabase start
supabase test db
```

### Relayer

```bash
cd relayer-service
node --check server.js
npm test -- --passWithNoTests --runInBand
```

### Blockchain

```bash
cd Blockchain
npm test -- --runInBand
```

## Mobile UX Guidelines

- Keep screens simple, readable, and safe for payment decisions.
- Prefer reusable components from `App/src/components/` over one-off UI.
- Use the shared theme in `App/src/constants/theme.ts`.
- Make payment, recovery, and export-key actions explicit and hard to misread.
- Support small screens, large text, screen readers, and clear loading/error states.
- Avoid adding "coming soon" buttons unless the issue explicitly asks for a placeholder.

## Security Guidelines

- Never expose Stellar `S...` secret seeds in app code, docs, screenshots, logs, or examples.
- Keep Supabase service-role keys only in backend environments.
- Bind authenticated users to their own wallet records (via `wallet_bindings`) in backend changes.
- Do not trust client-written transaction status for balances or receipts.
- Add tests for payment validation and relayer authorization when changing those paths.

## Pull Request Process

1. Use the [PR template](.github/pull_request_template.md) when opening a pull request.
2. Describe the user problem and the implemented solution.
3. List the main files changed.
4. Include screenshots or short recordings for UI changes.
5. Include test output, or explain why tests were not run.
6. Note any migration, environment, or deployment steps.
7. Confirm no secrets or private user data were added.
8. A maintainer will review your PR. Small fixes may be merged quickly; larger changes require at least one approval.

## Documentation

Update documentation when a change affects setup, environment variables, public API endpoints, user flows, screenshots, or production notes. Keep public docs privacy-safe and avoid publishing real pilot user information.

## Getting Help

- **Issues**: Use GitHub [issues](https://github.com/soumen0818/C-Pay/issues) for bug reports and feature requests.
- **Discussions**: Use GitHub [discussions](https://github.com/soumen0818/C-Pay/discussions) for questions and general conversation.
- **Security**: See [SECURITY.md](SECURITY.md) for reporting vulnerabilities privately.
