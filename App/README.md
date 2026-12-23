# C-Pay mobile app

React Native/Expo self-custody wallet for Stellar USDC.

## Store and preview builds

Keep the existing Expo slug and native IDs for update compatibility. From App,
link the owner's project with `eas init` and retain the real project ID it writes
to app.json before using non-interactive CI. Configure signing and Play submission
credentials with EAS credentials management.

Run `eas env:create --environment production` for each required variable below
and repeat for preview. Use plaintext visibility for these public bundle values.
Never use a service role key. Use matching network settings for the app and relayer.

- EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
- EXPO_PUBLIC_STELLAR_RELAYER_URL (deployed HTTPS endpoint)
- EXPO_PUBLIC_STELLAR_NETWORK (testnet or public)

See .env.example for testnet settings. Keep pilot mode enabled by default.
The issuer and explorer default to the selected network. Remove old dev flags
and credentials from both EAS environments. Check `npx expo config --type public`
and run `eas build --platform all --profile production` for the store AAB and IPA.
For an internal Android APK, run `eas build --platform android --profile preview`
from `App/`. This profile uses the preview environment defined in [eas.json](eas.json).

## Asset configuration

The app accepts Circle-issued USDC only. The app, relayer and setup scripts share [network defaults](network-config.json). Set EXPO_PUBLIC_EMAIL_OTP_LENGTH to the Supabase email code length (default 8).

```env
EXPO_PUBLIC_STELLAR_NETWORK=testnet
# EXPO_PUBLIC_USDC_ASSET_ISSUER can be omitted.
```

Amounts are signed with at most seven fractional digits. The UI displays between two and seven fractional digits and labels balances explicitly as USDC.

See [`../docs/usdc-migration.md`](../docs/usdc-migration.md) for asset and pilot-user migration decisions.

## Running ESLint

After installing the app dependencies, run `npm --prefix App run lint` from the
repository root. This runs the same check as CI on `src/`, `App.tsx` and `index.ts`.

## Secret-key export safeguards

The Security Center's key export (`src/screens/SecurityCenterScreen.tsx`) is
hardened as follows (#162):

- **Fresh authentication every time.** Export calls
  `getFreshlyAuthenticatedWallet()` (`src/utils/biometric.ts`), which always
  shows a biometric or PIN prompt. It never reuses the 15-minute unlock session.
- **Clipboard auto-clear.** A copied key is wiped from the system clipboard
  after 45 seconds, as soon as the app goes to the background, or when the
  user leaves the Security Center (`src/utils/secureClipboard.ts`). The UI
  tells the user this.
- **Screen-capture protection.** While a key is visible,
  `src/utils/screenCapture.ts` uses the `expo-screen-capture` native module to
  block screenshots and recording on Android. On iOS it blocks recording and
  warns after a screenshot. The module is resolved optionally: if it is not
  linked, the modal shows a "protection unavailable" warning instead. To
  enable protection, run `npx expo install expo-screen-capture` and rebuild
  the dev client or EAS build.
- If C-Pay leaves the foreground, the key modal closes.
