import { readFile } from 'node:fs/promises';
import path from 'node:path';
import nextEnv from '@next/env';
import pg from 'pg';
import { getDatabaseSslOptions } from '../lib/db-ssl.mjs';

const root = process.cwd();
const requiredTables = [
  'roles', 'app_users', 'user_profiles', 'user_sessions', 'cities', 'operators', 'buses',
  'routes', 'trips', 'seats', 'seat_locks', 'agents', 'operator_users', 'agent_users',
  'wallets', 'bookings', 'wallet_transactions', 'payment_gateways', 'commission_rules',
  'commission_payouts', 'refund_requests', 'audit_logs', 'admin_actions', 'cms_pages',
  'cms_settings', 'notification_templates', 'notifications', 'passengers', 'payments',
  'manual_payment_methods', 'payment_proofs', 'payment_review_history',
];

async function readSql(filename) {
  return readFile(path.join(root, 'database', filename), 'utf8');
}

function withoutTransactionWrapper(sql, filename) {
  const trimmed = sql.trim();
  if (!/^BEGIN;\s*/i.test(trimmed) || !/\s*COMMIT;$/i.test(trimmed)) {
    throw new Error(`${filename} must contain a single outer BEGIN/COMMIT wrapper.`);
  }
  return trimmed.replace(/^BEGIN;\s*/i, '').replace(/\s*COMMIT;$/i, '');
}

async function checkDatabase(client) {
  const { rows } = await client.query(
    `SELECT table_name
     FROM unnest($1::text[]) AS required(table_name)
     WHERE to_regclass(format('public.%I', table_name)) IS NULL
     ORDER BY table_name`,
    [requiredTables],
  );
  const missingTables = rows.map((row) => row.table_name);
  const { rows: functions } = await client.query(
    `SELECT to_regprocedure('public.clean_expired_locks()') IS NOT NULL AS has_lock_cleanup,
            to_regprocedure('public.create_guest_booking(uuid,text,text[],text,text,text,text,boolean,text)') IS NOT NULL AS has_guest_booking,
            to_regprocedure('public.expire_pending_manual_payments(uuid)') IS NOT NULL AS has_payment_expiration`,
  );
  const missingFunctions = [];
  if (!functions[0].has_lock_cleanup) missingFunctions.push('clean_expired_locks()');
  if (!functions[0].has_guest_booking) missingFunctions.push('create_guest_booking(...)');
  if (!functions[0].has_payment_expiration) missingFunctions.push('expire_pending_manual_payments(uuid)');

  if (missingTables.length || missingFunctions.length) {
    const missing = [...missingTables, ...missingFunctions];
    throw new Error(`Database schema is incomplete. Missing: ${missing.join(', ')}. Run npm run db:setup.`);
  }
  console.log('Database connection and required schema checks passed.');
}

async function setupDatabase(client, applySupabaseLockdown) {
  await client.query('BEGIN');

  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('mmbusticket:database-setup'))");
    await client.query('CREATE SCHEMA IF NOT EXISTS app_private');
    await client.query('REVOKE ALL ON SCHEMA app_private FROM PUBLIC');
    await client.query(
      `CREATE TABLE IF NOT EXISTS app_private.schema_migrations (
         migration_name text PRIMARY KEY,
         applied_at timestamptz NOT NULL DEFAULT now()
       )`,
    );
    await client.query(await readSql('schema.sql'));
    await client.query(await readSql('seed.sql'));

    const { rows: appliedRows } = await client.query(
      'SELECT migration_name FROM app_private.schema_migrations',
    );
    const applied = new Set(appliedRows.map((row) => row.migration_name));
    const migrations = [
      {
        name: '202606280001_guest_checkout',
        filename: 'migrations/202606280001_guest_checkout.sql',
        enabled: true,
      },
      {
        name: '202612110001_manual_payments',
        filename: 'migrations/202612110001_manual_payments.sql',
        enabled: true,
      },
      {
        name: '202612120001_provider_trip_mapping',
        filename: 'migrations/202612120001_provider_trip_mapping.sql',
        enabled: true,
      },
      {
        name: '202606280002_supabase_api_lockdown',
        filename: 'migrations/202606280002_supabase_api_lockdown.sql',
        enabled: applySupabaseLockdown,
      },
    ];

    for (const migration of migrations) {
      if (!migration.enabled || applied.has(migration.name)) continue;
      const sql = await readFile(path.join(root, 'database', migration.filename), 'utf8');
      await client.query(withoutTransactionWrapper(sql, migration.filename));
      await client.query(
        'INSERT INTO app_private.schema_migrations (migration_name) VALUES ($1)',
        [migration.name],
      );
      console.log(`Applied ${migration.name}.`);
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }

  console.log('Database setup completed successfully.');
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const checkOnly = args.has('--check');
  const applySupabaseLockdown = args.has('--supabase');
  if ([...args].some((arg) => !['--check', '--supabase'].includes(arg)) || (checkOnly && applySupabaseLockdown)) {
    throw new Error('Usage: npm run db:setup [-- --supabase] | npm run db:check');
  }

  const { loadEnvConfig } = nextEnv;
  loadEnvConfig(root);

  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured. Set it in .env.local or the process environment.');
  }

  const pool = new pg.Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 5000,
    ssl: getDatabaseSslOptions(),
  });

  try {
    const client = await pool.connect();
    try {
      if (checkOnly) await checkDatabase(client);
      else await setupDatabase(client, applySupabaseLockdown);
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
