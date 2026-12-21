import { Buffer } from 'buffer';
import { pbkdf2Sync } from 'crypto';
import { Keypair } from '@stellar/stellar-base';
import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import { bytesToHex, bytesToUtf8, hexToBytes, utf8ToBytes } from '@noble/ciphers/utils';
import { supabase } from '../../services/supabase';
import { createCloudWalletBackup, restoreCloudWalletBackup } from '../../services/cloudWalletBackup';
import type { CloudWalletBackupRow } from '../../services/cloudWalletBackup';

const authUserId = 'backup-owner';
const recoveryPassword = 'Recovery!123';
jest.setTimeout(30_000);

const keypair = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 1));
const walletAddress = keypair.publicKey();
const secret = keypair.secret();
const salt = new Uint8Array(16).fill(2);
const nonce = new Uint8Array(24).fill(3);
const legacyKey = pbkdf2Sync(`cpay-cloud-wallet:${recoveryPassword}`, salt, 60_000, 32, 'sha256');
const legacyBackup: CloudWalletBackupRow = {
  auth_user_id: authUserId,
  wallet_address: walletAddress,
  backup_version: 1,
  kdf: 'pbkdf2-sha256',
  kdf_iterations: 60_000,
  cipher: 'xchacha20-poly1305',
  salt: bytesToHex(salt),
  nonce: bytesToHex(nonce),
  ciphertext: bytesToHex(xchacha20poly1305(legacyKey, nonce).encrypt(utf8ToBytes(secret))),
};

const upsert = jest.fn();
const update = jest.fn();
const eq = jest.fn();
const maybeSingle = jest.fn();
const mockFrom = supabase.from as jest.Mock;
const mockGetUser = supabase.auth.getUser as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockGetUser.mockResolvedValue({ data: { user: { id: authUserId } }, error: null });
  mockFrom.mockReturnValue({ upsert, update, select: () => ({ maybeSingle }) });
  upsert.mockResolvedValue({ error: null });
  update.mockReturnValue({ eq });
  eq.mockReturnValue({ eq, error: null });
  maybeSingle.mockResolvedValue({ data: legacyBackup, error: null });
});

it('writes and restores a v2 backup using 600,000 iterations', async () => {
  await createCloudWalletBackup(
    { address: walletAddress, publicKey: walletAddress, secret, keypair, signXdr: jest.fn() },
    recoveryPassword
  );

  expect(upsert).toHaveBeenCalledWith(
    expect.objectContaining({ auth_user_id: authUserId, backup_version: 2, kdf_iterations: 600_000 }),
    { onConflict: 'auth_user_id' }
  );
  const backup: CloudWalletBackupRow = upsert.mock.calls[0][0];
  const key = pbkdf2Sync(
    `cpay-cloud-wallet:${recoveryPassword}`,
    hexToBytes(backup.salt),
    600_000,
    32,
    'sha256'
  );
  const decrypted = xchacha20poly1305(key, hexToBytes(backup.nonce))
    .decrypt(hexToBytes(backup.ciphertext));
  expect(bytesToUtf8(decrypted)).toBe(secret);
  await expect(restoreCloudWalletBackup(recoveryPassword, backup)).resolves.toEqual({
    secret,
    walletAddress,
  });
  expect(update).not.toHaveBeenCalled();
});

it('restores a v1 backup and re-encrypts the original row as v2', async () => {
  await expect(restoreCloudWalletBackup(recoveryPassword)).resolves.toEqual({ secret, walletAddress });

  expect(update).toHaveBeenCalledWith(expect.objectContaining({
    backup_version: 2,
    kdf_iterations: 600_000,
    salt: expect.not.stringMatching(legacyBackup.salt),
    nonce: expect.not.stringMatching(legacyBackup.nonce),
  }));
  expect(eq).toHaveBeenCalledWith('auth_user_id', authUserId);
  expect(eq).toHaveBeenCalledWith('backup_version', 1);
  expect(eq).toHaveBeenCalledWith('ciphertext', legacyBackup.ciphertext);
  const [encrypted] = update.mock.calls[0];
  await expect(restoreCloudWalletBackup(recoveryPassword, { ...legacyBackup, ...encrypted }))
    .resolves.toEqual({ secret, walletAddress });
});

it('keeps restore available when the v1 upgrade cannot be saved', async () => {
  eq.mockReturnValue({ eq, error: { message: 'Unavailable' } });
  await expect(restoreCloudWalletBackup(recoveryPassword)).resolves.toEqual({ secret, walletAddress });
  expect(update).toHaveBeenCalledTimes(1);
});

it('does not upgrade a v1 backup when the password is incorrect', async () => {
  await expect(restoreCloudWalletBackup('WrongPassword!123')).rejects.toThrow('incorrect');
  expect(update).not.toHaveBeenCalled();
});
