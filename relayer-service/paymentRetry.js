'use strict';

const { createHash } = require('crypto');

function paymentIntent(transaction) {
  // A fresh signature, sequence and time window can represent the same payment.
  return createHash('sha256').update(JSON.stringify([
    transaction.source, transaction.operations,
    transaction.memo.toXDRObject().toXDR('base64'),
  ])).digest('hex');
}

async function reconcile(server, pending) {
  try {
    // Check the ingested ledger before the hash so a lagging index cannot imply expiry.
    const latest = await server.ledgers().order('desc').limit(1).call();
    const closed = Date.parse(latest.records[0].closed_at);
    try {
      const tx = await server.transactions().transaction(pending.hash).call();
      if (tx.successful === false) return null;
      if (tx.successful === true) return { hash: pending.hash, ledger: tx.ledger, status: 'success' };
    } catch (error) {
      if (error.response?.status === 404 && closed > pending.maxTime * 1000) return null;
    }
  } catch {
    // Transport failures are never evidence that a payment failed.
  }
  return pending;
}

async function submitOnce({ server, envelope, pending, save }) {
  let result;
  try {
    result = await server.submitTransaction(envelope);
  } catch {
    return pending;
  }
  const response = { hash: result.hash, ledger: result.ledger, status: 'success' };
  try { await save(response); }
  catch (error) { console.warn('Payment response persistence failed:', error.message); }
  return response;
}

module.exports = { paymentIntent, reconcile, submitOnce };
