const { paymentIntent, reconcile, submitOnce } = require('../paymentRetry');

const pending = { hash: 'original', maxTime: 100, code: 'PAYMENT_STATUS_UNKNOWN' };
const success = { hash: pending.hash, ledger: 20, status: 'success' };

function horizon(seconds) {
  const server = {
    submitTransaction: jest.fn().mockRejectedValue(new Error('timeout')),
    transaction: jest.fn().mockReturnThis(),
    transactions: jest.fn().mockReturnThis(),
    call: jest.fn(),
    ledgers: () => ({
      order: () => ({
        limit: () => ({
          call: async () => ({ records: [{ closed_at: new Date(seconds * 1000).toISOString() }] }),
        }),
      }),
    }),
  };
  return server;
}

test('timeout then success returns the original ledger result without resubmitting', async () => {
  const server = horizon(101);
  const state = await submitOnce({ server, pending });
  expect(state).toEqual(pending);
  server.call.mockResolvedValue({ successful: true, ledger: 20 });
  expect(await reconcile(server, state)).toEqual(success);
  expect(server.transaction).toHaveBeenCalledWith(pending.hash);
  expect(server.submitTransaction).toHaveBeenCalledTimes(1);
});

test.each([[100, 404, pending], [101, 404, null], [101, 504, pending]])(
  'timeout with ledger close %i and lookup status %i', async (seconds, status, expected) => {
    const server = horizon(seconds);
    const state = await submitOnce({ server, pending });
    server.call.mockRejectedValue({ response: { status } });
    expect(await reconcile(server, state)).toEqual(expected);
  }
);

test('response storage failure preserves success', async () => {
  const server = horizon(100);
  server.submitTransaction.mockResolvedValue(success);
  const save = jest.fn().mockRejectedValue(new Error('db offline'));
  expect(await submitOnce({ server, pending, save })).toEqual(success);
  expect(save).toHaveBeenCalledWith(success);
});

test('a freshly signed transaction must preserve the exact payment operation and memo', () => {
  const sdk = require('@stellar/stellar-sdk');
  const key = sdk.Keypair.random();
  const destination = sdk.Keypair.random().publicKey();
  function intent(sequence, amount, memo) {
    const tx = new sdk.TransactionBuilder(new sdk.Account(key.publicKey(), sequence), {
      fee: '100', networkPassphrase: sdk.Networks.TESTNET,
    }).addOperation(sdk.Operation.payment({ destination, amount, asset: sdk.Asset.native() }))
      .addMemo(sdk.Memo.text(memo)).setTimeout(60).build();
    tx.sign(key);
    return paymentIntent(tx);
  }
  const first = intent('1', '1', 'Lunch');
  expect(intent('2', '1', 'Lunch')).toBe(first);
  expect(intent('2', '2', 'Lunch')).not.toBe(first);
  expect(intent('2', '1', 'Rent')).not.toBe(first);
});
