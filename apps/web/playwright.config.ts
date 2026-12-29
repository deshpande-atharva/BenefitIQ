import { testWebUrl } from '@benefitiq/test-support';
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  forbidOnly: true,
  retries: 0,
  // The first tests start cold while the other suites run. Each check keeps its own limit of 5 s.
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL: testWebUrl },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node e2e/stack.ts',
    url: testWebUrl,
    // Includes the start of the identity provider when no other suite has started one.
    timeout: 360_000,
    reuseExistingServer: false,
  },
});
