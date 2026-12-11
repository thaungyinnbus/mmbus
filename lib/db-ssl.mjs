const base64Pattern = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export function getDatabaseSslOptions(env = process.env) {
  if (env.DATABASE_SSL !== 'true') return undefined;

  const encodedCa = env.DATABASE_SSL_CA_BASE64?.trim();
  if (!encodedCa || encodedCa === '[SENSITIVE]') return { rejectUnauthorized: true };
  if (!base64Pattern.test(encodedCa)) {
    throw new Error('DATABASE_SSL_CA_BASE64 must be valid base64.');
  }

  const ca = Buffer.from(encodedCa, 'base64').toString('utf8');
  if (!ca.includes('-----BEGIN CERTIFICATE-----')) {
    throw new Error('DATABASE_SSL_CA_BASE64 must encode a PEM CA certificate.');
  }

  return { rejectUnauthorized: true, ca };
}
