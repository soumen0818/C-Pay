import fs from 'fs';
import path from 'path';
import { Networks } from '@stellar/stellar-base';
import config from '../../../network-config.json';

const root = path.resolve(__dirname, '../../..');

test('network defaults agree with Stellar and the historical SQL backfill', () => {
  expect(config.NETWORKS.testnet.passphrase).toBe(Networks.TESTNET);
  expect(config.NETWORKS.public.passphrase).toBe(Networks.PUBLIC);
  const migration = fs.readFileSync(path.join(root, '../supabase/migrations/20260928000001_usdc_asset_defaults.sql'), 'utf8');
  expect(migration).toContain(config.USDC_ISSUERS.testnet);
});

test('the env example contains exactly the public settings read by the app', () => {
  const names = new Set<string>();
  const scan = (file: string) => {
    for (const name of fs.readFileSync(file, 'utf8').match(/EXPO_PUBLIC_[A-Z_]+/g) || []) names.add(name);
  };
  const walk = (directory: string) => {
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      if (item.name.startsWith('__')) continue;
      const file = path.join(directory, item.name);
      if (item.isDirectory()) walk(file);
      else if (/\.[jt]sx?$/.test(file)) scan(file);
    }
  };
  walk(path.join(root, 'src'));
  scan(path.join(root, 'app.json'));
  const example = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  expect(example.match(/^EXPO_PUBLIC_[A-Z_]+(?==)/gm)?.sort()).toEqual([...names].sort());
});
