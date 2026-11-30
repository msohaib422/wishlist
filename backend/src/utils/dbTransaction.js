const mongoose = require('mongoose');

/**
 * Run a write unit inside a MongoDB transaction when the deployment supports
 * one (replica set / Atlas). Standalone development and in-memory test servers
 * do not, so fall back to sequential writes; financial idempotency is still
 * enforced by unique indexes rather than relying on the transaction alone.
 */
function transactionsAvailable() {
  try {
    const topology = mongoose.connection?.client?.topology;
    const description = topology?.description;
    return Boolean(description && description.logicalSessionTimeoutMinutes != null);
  } catch (_err) {
    return false;
  }
}

function isUnsupported(err) {
  if (!err) return false;
  return err.code === 20 || /transaction numbers are only allowed|transactions are not supported/i.test(err.message || '');
}

async function withPurchaseTransaction(fn) {
  if (!transactionsAvailable()) return fn(null);
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => fn(session));
  } catch (err) {
    if (isUnsupported(err)) return fn(null);
    throw err;
  } finally {
    await session.endSession();
  }
}

module.exports = { withPurchaseTransaction, transactionsAvailable };
