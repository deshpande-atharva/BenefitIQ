import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

// Next.js reads .env only from its own folder, and refuses to pass on Node's --env-file option.
const shared = new URL('../../.env', import.meta.url);
if (existsSync(shared)) process.loadEnvFile(shared);
spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--hostname', '127.0.0.1'], {
  stdio: 'inherit',
}).on('close', (code) => {
  process.exitCode = code ?? 1;
});
