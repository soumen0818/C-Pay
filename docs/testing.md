# Testing C-Pay

Start in the repository root with a full checkout. Use Node.js 20 and npm to
match [CI](../.github/workflows/ci.yml). Each package has its own lockfile.
Run its install command once and again after lockfile changes. The Jest suites
use local fixtures and fakes. Leave production credentials and local `.env`
files out of the test checkout. No running relayer, funded wallet, mobile
simulator or Supabase project is needed for Jest.

## Mobile app

```sh
npm --prefix App ci
npm --prefix App test -- --runInBand --ci
```

[App tests](../App/src/__tests__) cover onboarding and recovery screens,
payment and recipient hooks, PIN handling, wallet storage, relayer retries,
transaction monitoring and formatting. Jest uses the mocks and transforms in
[App/package.json](../App/package.json). To rerun one file or check types:

```sh
npm --prefix App test -- --runInBand --runTestsByPath src/__tests__/services/wallet.test.ts
npm --prefix App run typecheck
```

## Relayer

```sh
npm --prefix relayer-service ci
npm --prefix relayer-service test -- --runInBand
```

[Relayer tests](../relayer-service/__tests__) cover wallet ownership, account
sponsorship, payment validation and limits, idempotency, quotes, ledger ingest
and Supabase error handling. [Configuration tests](../relayer-service/config.test.js)
check startup validation. Keep `App/src` beside the relayer because
`clientRoutes.test.js` compares client calls against registered routes. Allow
loopback HTTP listeners for the route tests.

### Write a route test with injected fakes

Save this example as `relayer-service/__tests__/txLookup.test.js`. Create
a fresh app per test with [createApp](../relayer-service/app.js). Calling
`start()` would also run startup checks and background tasks. This test
models a missing transaction by making the fake Horizon client reject with
404. It checks both the lookup and the HTTP 200 response the mobile app sees.

```js
const { once } = require('node:events');
const createApp = require('../app');

test('a missing Horizon transaction returns not_found', async () => {
  const hash = 'a'.repeat(64);
  const call = jest.fn().mockRejectedValue({ response: { status: 404 } });
  const transaction = jest.fn(() => ({ call }));
  const app = createApp({
    config: {
      authRequired: false,
      rateLimitWindowMs: 60000,
      rateLimitMaxRequests: 100,
      txRateLimitWindowMs: 60000,
      txRateLimitMaxRequests: 30,
    },
    horizon: { transactions: () => ({ transaction }) },
  });

  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${base}/tx/${hash}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ hash, status: 'not_found' });
    expect(transaction).toHaveBeenCalledWith(hash);
    expect(call).toHaveBeenCalledTimes(1);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
```

```sh
npm --prefix relayer-service test -- --runInBand --runTestsByPath __tests__/txLookup.test.js
```

Port 0 lets the OS choose a free port. The injected config skips user auth
only for this lookup test. For ownership tests, use the bearer token and
auth fixtures in [server.test.js](../relayer-service/__tests__/server.test.js)
and inject `supabase.request` for the expected database calls. Assert that a denied
request never reaches Horizon. See [stateless.test.js](../relayer-service/__tests__/stateless.test.js)
for a shared database fake. Inject `ingestWorker.getHealth` to test operator
health without starting a stream.

## Blockchain

```sh
npm --prefix Blockchain ci
npm --prefix Blockchain test -- --runInBand
```

[stellarRail.test.js](../Blockchain/test/stellarRail.test.js) checks Stellar
public keys and secrets, rejects invalid or non-positive amounts and builds
a fee bump around a signed payment envelope (XDR). It generates temporary
keys locally and never submits a transaction.

For each Jest run, check the final suite and test counts and the exit status.
Use `--runTestsByPath` with paths relative to the selected package. For a
failure, rerun the same command on the base commit to distinguish an existing
failure from a regression.

## Database (Supabase and pgTAP)

Start Docker Desktop or a local Docker Engine. Check that `docker info`
shows a running server. From the repository root, use the CLI version pinned
in CI. The first start downloads container images and applies
[schema migrations](../supabase/migrations) to a fresh local database.

```sh
npx --yes supabase@2.84.2 start
npx --yes supabase@2.84.2 test db
npx --yes supabase@2.84.2 stop
```

With that CLI installed on your PATH, the equivalent commands are
`supabase start`, `supabase test db` and `supabase stop`. Run the stop
command even after a failure. No hosted project, login or project link is
needed. Keep the local connection details printed by `start` private.

[SQL tests](../supabase/tests/database) check row-level security and grants,
immutable user identity, C-Pay IDs, wallet replacement, transaction access
and realtime publication, profile image storage and account deletion.
Look for `Result: PASS`. For a failure, start with the named SQL file and
its first failing assertion. If startup fails, check Docker, available ports
and the first migration error before running the tests again.

Stopping normally preserves local state. To replay migrations on a **disposable
local database** after switching branches, run
`npx --yes supabase@2.84.2 db reset --local` while the stack is running,
then rerun the tests. Reset deletes local data. CI discards its temporary
stack with `supabase stop --no-backup`.

### If startup fails on the storage migration

With CLI 2.84.2, `20261120000002_profile_images_storage.sql` can fail
with `42501: permission denied for schema storage` while replacing
`storage.foldername`. This happens before pgTAP runs. Report the migration
failure separately.

To run the SQL tests while that issue is open, stop the normal local stack
and run the following from the repository root in Bash or Zsh with a local
Docker daemon. Review the migration SQL first. This starts a disposable
project, applies the original files in order using the container's
`supabase_admin` role only for the affected migration, and discards that
project's database on exit. It does not exercise the CLI's migration
tracking or validate CI's migration replay. Treat failing assertions as
failures even if startup succeeds.

```sh
(
  set -eu
  root="$PWD"
  tmp=$(mktemp -d)
  cd "$tmp"
  mkdir supabase
  cp -R "$root/supabase/tests" supabase/
  project="cpaytests$$"
  printf 'project_id = "%s"\n' "$project" > supabase/config.toml
  npx --yes supabase@2.84.2 start
  trap 'npx --yes supabase@2.84.2 stop --no-backup' EXIT

  for file in "$root"/supabase/migrations/*.sql; do
    role=postgres
    case "$file" in *20261120000002_profile_images_storage.sql) role=supabase_admin ;; esac
    docker exec -i "supabase_db_$project" sh -c '
      PGPASSWORD="$POSTGRES_PASSWORD" psql -X -v ON_ERROR_STOP=1 -U "$1" -d postgres
    ' sh "$role" < "$file"
  done
  npx --yes supabase@2.84.2 test db
)
```

## Manual Stellar testnet checklist

Use two devices (or isolated emulator profiles), a disposable sender account
A and a separate recipient B with a ready USDC trustline. Keep device 2
free of A's local wallet until the restore step. Use a test Supabase project
with migrations applied, an authenticated testnet relayer with ledger ingest
enabled, and a funded XLM sponsor. Both devices must reach the same relayer.

Configure the app with the test project's `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_ANON_KEY`, set `EXPO_PUBLIC_STELLAR_NETWORK=testnet`
and point `EXPO_PUBLIC_STELLAR_RELAYER_URL` at the reachable test URL.
Use the [testnet USDC issuer](../App/README.md) on both sides. Keep signing
seeds and service-role credentials on the server. Use a test build on each
device or run `npm --prefix App start` and connect compatible Expo clients.

- [ ] **Onboard.** On device 1, verify A's test email, set and confirm a
  six-digit PIN, then complete the profile. Check that A has a C-Pay ID and a
  Stellar public address. Record the public address for comparison.
- [ ] **Back up.** Create the encrypted cloud backup with a separate recovery
  password. Authorize the backup and verify completion. Keep the password
  available for device 2. Leave device 1 intact.
- [ ] **Send.** Fund A with testnet USDC from a funded test wallet or the
  enabled testnet Add Money faucet. Record both balances. Look up B by
  C-Pay ID, verify the recipient and send a small amount within limits.
  Approve once. Check for one successful outgoing entry and save its hash.
- [ ] **Receive.** Open B's wallet and refresh history. Check that exactly
  one incoming entry matches the hash and amount. Verify A's debit and B's
  credit against the starting balances and confirm the transaction on
  testnet Horizon at `<NETWORKS.testnet.horizonUrl>/transactions/<hash> (see App/network-config.json)`.
- [ ] **Restore on device 2.** Sign in as A, choose cloud restore, enter
  the recovery password and set a new local PIN. Verify the original public
  address, current balance and outgoing transaction after sync.
- [ ] **Check PIN lockout.** On device 2, return to PIN login and skip
  biometrics. Enter five incorrect PINs. Verify the initial 30-second
  lockout, relaunch during the countdown and check that PIN entry stays
  blocked. Wait for expiry, then unlock with the correct PIN. Check the
  [wallet policy](../App/src/services/wallet.ts) if the timing differs.

Record the commit, device and OS, test step, expected result and actual
result. Redact personal data and never include PINs, recovery passwords,
secret keys or tokens in reports.
