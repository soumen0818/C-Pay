import { NETWORKS, USDC_ISSUERS, assetCode } from '../../network-config.json';

export const STELLAR_NETWORK: string = process.env.EXPO_PUBLIC_STELLAR_NETWORK || 'testnet';
if (STELLAR_NETWORK !== 'testnet' && STELLAR_NETWORK !== 'public') {
  throw new Error('Invalid Stellar network');
}
const preset = NETWORKS[STELLAR_NETWORK];
export const HORIZON_URL = process.env.EXPO_PUBLIC_STELLAR_HORIZON_URL || preset.horizonUrl;
export const NETWORK_PASSPHRASE = process.env.EXPO_PUBLIC_STELLAR_NETWORK_PASSPHRASE || preset.passphrase;
if (NETWORK_PASSPHRASE !== preset.passphrase) throw new Error('Stellar passphrase does not match network');
export const USDC_ASSET_CODE = assetCode;
export const USDC_ASSET_ISSUER = process.env.EXPO_PUBLIC_USDC_ASSET_ISSUER || USDC_ISSUERS[STELLAR_NETWORK];
export { USDC_ISSUERS };
