// Runs on EAS workers before bundling. Never print configuration values.
if (['preview', 'production'].includes(process.env.EAS_BUILD_PROFILE)) {
  const required = [
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'STELLAR_RELAYER_URL',
    'STELLAR_NETWORK',
    'STELLAR_HORIZON_URL',
    'STELLAR_NETWORK_PASSPHRASE',
  ];
  for (const name of required) {
    const key = 'EXPO_PUBLIC_' + name;
    const value = process.env[key]?.trim();
    if (!value || /^@.*@$|[<>]|your[-_]/i.test(value)) {
      throw new Error('Missing or placeholder ' + key);
    }
    if (name.endsWith('_URL') && new URL(value).protocol !== 'https:') {
      throw new Error(key + ' must use HTTPS');
    }
  }
  if (!['testnet', 'public'].includes(process.env.EXPO_PUBLIC_STELLAR_NETWORK)) {
    throw new Error('Unsupported Stellar network');
  }
  if (process.env.EXPO_PUBLIC_DEV_MODE === 'true' ||
      process.env.EXPO_PUBLIC_DEV_PHONE || process.env.EXPO_PUBLIC_DEV_OTP) {
    throw new Error('Remove development credentials from the build environment');
  }
}
