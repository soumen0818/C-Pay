const { NETWORKS, USDC_ISSUERS } = require('../../App/network-config.json');
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const { StellarSdk, getAsset, getAssetConfig, getNetworkConfig } = require('../src/config');

const originalEnv = process.env;
const example = dotenv.parse(fs.readFileSync(path.join(__dirname, '../.env.example')));

beforeEach(() => {
  process.env = { ...example, DISTRIBUTION_PUBLIC_KEY: StellarSdk.Keypair.random().publicKey() };
});

afterEach(() => {
  process.env = originalEnv;
});

test('example selects Circle USDC on testnet with Friendbot', () => {
  expect(example).toHaveProperty('DISTRIBUTION_SECRET', '');
  expect(example).toHaveProperty('DISTRIBUTION_PUBLIC_KEY', '');
  expect(getNetworkConfig().passphrase).toBe(StellarSdk.Networks.TESTNET);
  expect(getNetworkConfig().friendbotUrl).toBe(NETWORKS.testnet.friendbotUrl);
  expect(getAsset().issuer).toBe(USDC_ISSUERS.testnet);
});

test('public network disables Friendbot and rejects the testnet issuer', () => {
  process.env.STELLAR_NETWORK = 'public';
  expect(getNetworkConfig().friendbotUrl).toBeNull();
  expect(getAsset().issuer).toBe(USDC_ISSUERS.public);
  process.env.USDC_ASSET_ISSUER = USDC_ISSUERS.testnet;
  expect(() => getAssetConfig()).toThrow(/issuer/);
});

test.each(['', 'mainnet', 'typo', 'constructor', '__proto__'])('rejects network %s', name => {
  process.env.STELLAR_NETWORK = name;
  expect(() => getNetworkConfig()).toThrow(/STELLAR_NETWORK/);
});

test('rejects mismatched network overrides', () => {
  process.env.STELLAR_HORIZON_URL = NETWORKS.public.horizonUrl;
  expect(() => getNetworkConfig()).toThrow(/HORIZON_URL/);
  delete process.env.STELLAR_HORIZON_URL;
  process.env.STELLAR_NETWORK_PASSPHRASE = StellarSdk.Networks.PUBLIC;
  expect(() => getNetworkConfig()).toThrow(/PASSPHRASE/);
});

test.each(['0', '-1', '0.0000000', '1e2', '1.00000001', '922337203685.4775808'])(
  'rejects invalid trustline limit %s', value => {
    process.env.TRUSTLINE_LIMIT = value;
    expect(() => getAssetConfig()).toThrow(/TRUSTLINE_LIMIT/);
  },
);

test.each(['0.0000001', '922337203685.4775807'])('accepts exact limit %s', value => {
  process.env.TRUSTLINE_LIMIT = value;
  expect(getAssetConfig().trustlineLimit).toBe(value);
});
