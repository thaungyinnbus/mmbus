import { Pool } from 'pg';
import { getDatabaseSslOptions } from './db-ssl.mjs';

declare global {
  var postgresPool: Pool | undefined;
}

export const isDatabaseConfigured = () => Boolean(process.env.DATABASE_URL?.trim());

export const pool = globalThis.postgresPool ?? new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  ssl: getDatabaseSslOptions(),
});

if (process.env.NODE_ENV !== 'production') globalThis.postgresPool = pool;
