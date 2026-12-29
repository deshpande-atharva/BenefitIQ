import { spawn } from 'node:child_process';
import { sharedProviderVariable, startIdentityProvider } from './identity-provider.ts';

// Starting the provider takes about a minute, so the suites of one run share it.
const command = process.argv.slice(2).join(' ');
if (!command) throw new Error('Usage: with-identity-provider.ts <command>');
const provider = await startIdentityProvider();
try {
  process.exitCode = await new Promise<number>((resolve, reject) => {
    // A shell is needed to start pnpm on Windows.
    const child = spawn(command, {
      shell: true,
      stdio: 'inherit',
      env: { ...process.env, [sharedProviderVariable]: provider.url },
    });
    child.on('error', reject);
    child.on('close', (code) => {
      resolve(code ?? 1);
    });
  });
} finally {
  await provider.stop();
}
