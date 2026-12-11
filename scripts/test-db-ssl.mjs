import assert from 'node:assert/strict';
import test from 'node:test';
import { getDatabaseSslOptions } from '../lib/db-ssl.mjs';

test('disables SSL only when DATABASE_SSL is not true', () => {
  assert.equal(getDatabaseSslOptions({ DATABASE_SSL: 'false' }), undefined);
});

test('keeps certificate verification enabled without a custom CA', () => {
  assert.deepEqual(getDatabaseSslOptions({ DATABASE_SSL: 'true' }), { rejectUnauthorized: true });
  assert.deepEqual(
    getDatabaseSslOptions({ DATABASE_SSL: 'true', DATABASE_SSL_CA_BASE64: '[SENSITIVE]' }),
    { rejectUnauthorized: true },
  );
});

test('adds a decoded CA certificate while retaining verification', () => {
  const ca = '-----BEGIN CERTIFICATE-----\nAQID\n-----END CERTIFICATE-----\n';
  assert.deepEqual(
    getDatabaseSslOptions({ DATABASE_SSL: 'true', DATABASE_SSL_CA_BASE64: Buffer.from(ca).toString('base64') }),
    { rejectUnauthorized: true, ca },
  );
});

test('rejects invalid CA configuration explicitly', () => {
  assert.throws(
    () => getDatabaseSslOptions({ DATABASE_SSL: 'true', DATABASE_SSL_CA_BASE64: 'not base64!' }),
    /must be valid base64/,
  );
  assert.throws(
    () => getDatabaseSslOptions({ DATABASE_SSL: 'true', DATABASE_SSL_CA_BASE64: Buffer.from('not a certificate').toString('base64') }),
    /must encode a PEM CA certificate/,
  );
});
