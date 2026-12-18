# Testing Guide

C-Pay has four automated test suites (three Node/Jest packages and one Supabase pgTAP database suite) plus a manual testnet end-to-end checklist.

## 1. Test Suites Overview

| Component | Command | What It Covers |
| :--- | :--- | :--- |
| **Mobile App (`App/`)** | `cd App && npm ci && npm run typecheck && npm test -- --runInBand --ci` | TypeScript compilation, wallet/crypto helpers, PIN/lockout logic, pilot gating, and UI/service unit tests with mocked Expo/Stellar modules. |
| **Relayer (`relayer-service/`)** | `cd relayer-service && npm ci && node --check server.js && npm test -- --runInBand` | Config validation, JWT verification, fee-bump/sponsored transaction building, quote validation, idempotency, rate-limit/auth routes, and `IngestWorker` ledger polling. |
| **Blockchain (`Blockchain/`)** | `cd Blockchain && npm ci && npm test -- --runInBand` | Stellar network config, USDC asset/trustline helpers, and payment rail utilities. |
| **Database (`supabase/`)** | `supabase start && supabase test db` | PostgreSQL schema integrity, RLS policies, RPC functions, constraints, and triggers via pgTAP tests under `supabase/tests/database/`. |

### CI Lint & Compatibility Checks

CI (`.github/workflows/ci.yml`) also runs:

- **No-console check in `App/src/`** (use `Logger` from `App/src/utils/logger.ts` outside `__tests__` and `__mocks__`).
- **Expo SDK dependency check:** `cd App && npx expo install --check`.
- **JS syntax check:** `node --check` on all `.js` / `.cjs` files in `relayer-service/` and `Blockchain/`.
- **Stop local Supabase when finished:** `supabase stop --no-backup`.

## 2. Writing Relayer Tests with Injected Fakes

Relayer modules accept dependencies (`fetch`, Supabase REST helpers, Stellar/relayer clients, and loggers) via constructor or factory options so unit tests run offline with zero live network or Supabase calls.

Example pattern (matching `relayer-service/__tests__/serverAuthoritative.test.js`):

```js
'use strict';

const { IngestWorker } = require('../ingestWorker');

function makeResponse(ok, status, data) {
  const body = JSON.stringify(data);
  return {
    ok,
    status,
    text: async () => body,
    json: async () => data,
  };
}

describe('My relayer feature', () => {
  it('handles mocked Supabase/Horizon responses without network access', async () => {
    const mockFetch = jest.fn(async (url, options = {}) => {
      if (String(url).includes('/rest/v1/transactions')) {
        return makeResponse(true, 200, [{ id: 'tx-1', status: 'success' }]);
      }
      return makeResponse(true, 200, {});
    });

    const worker = new IngestWorker({
      supabaseUrl: 'https://mock.supabase.co',
      serviceRoleKey: 'mock-service-role-key',
      fetchImpl: mockFetch,
    });

    // Exercise worker methods and assert on mockFetch calls / returned state.
    expect(worker).toBeDefined();
  });
});
```

Guidelines for relayer tests:

- Always inject `fetchImpl` (or mock `supabaseRest` / `relayer` collaborators) rather than hitting live Horizon or Supabase URLs.
- Use `jest.fn()` to assert request URLs, HTTP methods, and headers (such as service-role `apikey` / `Authorization` headers).
- Run `npm test -- --runInBand` inside `relayer-service/` before opening a PR.

## 3. Manual Testnet E2E Checklist

Before cutting a release or pilot build, verify the full flow on **Stellar Testnet** (`EXPO_PUBLIC_STELLAR_NETWORK=testnet`):

1. **Onboard** — Create a new account, verify email/OTP login, set a PIN, and confirm the wallet address is bound and funded/activated via the relayer.
2. **Backup** — Export/record the wallet recovery phrase or encrypted backup from settings and confirm verification succeeds.
3. **Send** — Send a small testnet USDC payment to another testnet recipient (by `@handle` or Stellar address) and confirm it appears in history and on Stellar Expert.
4. **Receive** — Receive a testnet USDC payment from a second account and verify the balance and transaction list update.
5. **Restore on second device** — Sign in on a second device/simulator, restore the wallet from backup, and verify the same address and balance load.
6. **PIN lockout** — Enter an incorrect PIN repeatedly until lockout triggers, confirm transfers are blocked during the lockout window, and verify recovery after the lockout expires or via re-authentication.
