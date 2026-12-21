# C-Pay

Inbound remittance infrastructure on Stellar, with UPI/IMPS as the Indian last mile.

> Today, C-Pay is a self-custody Stellar wallet that abstracts away fees, trustlines, and seed phrases, piloted with real users, and being pointed at the India inbound-remittance corridor.

## The product direction

A worker in Dubai sends value through a licensed on-ramp. USDC settles on Stellar. A licensed Indian payout partner converts it and sends INR to the recipient's bank account through UPI or IMPS. The recipient does not need C-Pay, a crypto wallet, or any knowledge of blockchain.

UPI is not the competitor. It is the final domestic delivery rail that C-Pay should plug into after the cross-border transfer and regulated conversion are complete.

India was the world's largest remittance recipient in 2024, with an estimated **$129 billion** in inflows. The World Bank measured the average cost of sending $200 to South Asia at **4.48% in Q4 2024**. Those figures describe the opportunity without claiming that the current prototype already operates a regulated remittance service.

Sources: [World Bank — 2024 remittance flows](https://blogs.worldbank.org/en/peoplemove/in-2024--remittance-flows-to-low--and-middle-income-countries-ar), [World Bank Remittance Prices Worldwide, Q4 2024](https://remittanceprices.worldbank.org/sites/default/files/rpw_main_report_and_annex_q424_13.pdf).

## Target architecture

```mermaid
flowchart LR
    sender["Sender in Gulf / US / EU\nC-Pay sender app"]
    onramp["Licensed on-ramp partner\nKYC + fiat collection"]
    stellar["USDC on Stellar\nfast cross-border settlement"]
    backend["C-Pay backend\nledger + transfer state machine\nreconciliation"]
    payout["Licensed Indian payout partner\nFX + compliance"]
    rails["UPI / IMPS"]
    recipient["Recipient bank account\nno C-Pay app required"]

    sender -->|AED / USD| onramp
    onramp --> stellar
    stellar --> backend
    backend --> payout
    payout --> rails
    rails --> recipient
    backend -.->|delivery status| sender
```

The target ledger service is authoritative: it ingests Horizon activity, owns an idempotent transfer state machine, and reconciles the chain against both partners. Clients display server-confirmed state; they do not declare that money moved.

## What exists today

The repository currently contains a testnet wallet prototype, not a production remittance product.

- Expo/React Native app with Supabase email OTP, PIN and optional biometric unlock.
- Locally created Stellar keypair with an encrypted cloud recovery backup.
- Human-readable C-Pay IDs and transaction history.
- The app currently has no in-app QR scanning or QR-based payment flow.
- Sponsored Stellar account creation, Circle USDC trustline setup, and relayed fee-bump payments.
- Express relayer with Supabase JWT verification (enabled by default outside `NODE_ENV=development`), wallet-binding checks, rate limits, persisted idempotency keys, payment caps, operator-only health endpoints, and Horizon ledger ingestion.
- Supabase schemas and migrations for users, wallet bindings, wallet backups, idempotency/cooldown state, and transaction records.

The current default rail is Circle-issued USDC on Stellar testnet (see [docs/usdc-migration.md](docs/usdc-migration.md)). Legacy CPINR balances are no longer displayed or accepted by C-Pay, and C-Pay does not issue or mint any asset. Deposits and money-in are currently disabled: the mobile app has no faucet action, and the relayer's legacy `/add-money` testnet route is disabled by default (`ENABLE_TESTNET_FAUCET=false`) and hard-blocked on the public network (see [docs/money-in.md](docs/money-in.md)). Real money-in and INR payout require licensed partners.

No claim in this README should be read as saying C-Pay currently provides FX, regulated custody, KYC/AML services, a fiat on-ramp, an INR payout, or a production remittance service. Those capabilities depend on partner contracts, compliance design, and production implementation that do not exist here yet.

## Why Stellar remains useful

Stellar gives the project a low-latency settlement rail, asset trustlines, and transaction finality while the relayer hides network fees and account-reserve details from users. Stellar documents assets and trustlines in its [Stellar assets documentation](https://developers.stellar.org/docs/learn/fundamentals/stellar-data-structures/assets) (see [Blockchain/README.md](Blockchain/README.md) for the canonical testnet and public USDC issuers).

The chain is one component of the corridor. Partner onboarding, fiat collection, FX disclosure, payout, reconciliation, refunds, sanctions screening, transaction monitoring, and customer support remain off-chain responsibilities.

## Repository

```text
C-Pay/
├── App/                 Expo React Native wallet
├── relayer-service/     Express relayer and Horizon ingest worker
├── Blockchain/          Stellar USDC helpers and operator setup scripts
├── supabase/            Database migrations, config, and pgTAP tests
├── docs/                Security, migration, and operating notes
├── public/              Screenshots and UI assets
└── PRODUCT_PLAN.md      Product and architecture analysis
```

## Local development

See the full walkthrough in [CONTRIBUTING.md](CONTRIBUTING.md#local-setup-clone-to-run).

Prerequisites: Node.js v18+, Git, Supabase CLI, and Expo Go (or an iOS/Android emulator).

1. Start local Supabase and apply the migrations in `supabase/migrations/`:

   ```bash
   supabase start
   ```

2. Install dependencies and copy environment templates:

   ```bash
   cd App && npm install && cp .env.example .env
   cd ../relayer-service && npm install && cp .env.example .env
   cd ../Blockchain && npm install
   ```

3. Configure environment variables:
   - **`relayer-service/.env`**: set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SPONSOR_SECRET`, `DISTRIBUTION_SECRET`, and `STELLAR_NETWORK=testnet` (see [Blockchain/README.md](Blockchain/README.md) to generate test keypairs). Authentication (`RELAYER_AUTH_REQUIRED=true`) and Supabase configuration must be set for wallet preparation and setup (`/accounts/prepare`).
   - **`App/.env`**: set `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_STELLAR_RELAYER_URL=http://<YOUR_LOCAL_IP>:3000`.
4. Start the relayer (port `3000`, health check at `http://localhost:3000/health`) and the Expo app (Metro bundler on port `8081`):

   ```bash
   # Terminal 1 (from relayer-service/)
   npm start

   # Terminal 2 (from App/)
   npx expo start
   ```

Never commit Stellar secret seeds, Supabase service-role keys, wallet recovery passwords, or production partner credentials. Testnet assets have no monetary value.

## Product boundary

C-Pay's intended role is software orchestration and a better sender experience across licensed providers. It should not issue an INR-pegged token, hold customer INR, pretend a faucet is an on-ramp, or ask Indian recipients to install a blockchain wallet merely to receive a bank payout.

The immediate engineering direction is to make the existing wallet and relayer honest, secure, and suitable as a pilot vehicle while the regulated on-ramp and payout relationships are designed separately.

## Contributing

Issues and pull requests should distinguish clearly between:

- behavior that works in the current testnet prototype;
- target-architecture work that is not yet available to users; and
- regulated partner capabilities that cannot be implemented by application code alone.

Please do not describe planned functionality as shipped.

## License

See [LICENSE](LICENSE).
