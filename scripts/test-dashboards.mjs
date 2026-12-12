import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = await mkdtemp(path.join(os.tmpdir(), 'mmbus-dashboard-tests-'));
const compiler = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');

try {
  const compile = spawnSync(process.execPath, [
    compiler,
    '--target', 'ES2022',
    '--module', 'commonjs',
    '--moduleResolution', 'node',
    '--esModuleInterop',
    '--strict',
    '--skipLibCheck',
    '--types', 'node',
    '--outDir', output,
    'lib/dashboard-metrics.ts',
    'lib/dashboard-queries.ts',
    'tests/dashboard-metrics.test.ts',
  ], { cwd: root, encoding: 'utf8' });

  if (compile.stdout) process.stdout.write(compile.stdout);
  if (compile.stderr) process.stderr.write(compile.stderr);
  if (compile.status !== 0) process.exitCode = compile.status ?? 1;
  else {
    const testFile = path.join(output, 'tests', 'dashboard-metrics.test.js');
    const run = spawnSync(process.execPath, ['--test', testFile], { cwd: root, stdio: 'inherit' });
    process.exitCode = run.status ?? 1;
  }
} finally {
  await rm(output, { recursive: true, force: true });
}
