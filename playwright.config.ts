import { defineConfig } from "@playwright/test";

// Tests de bout en bout : demandent la pile locale (dev/pile-locale.sh start).
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 60_000,
  use: { baseURL: "http://127.0.0.1:3000", locale: "fr-FR", timezoneId: "Europe/Paris" },
  webServer: { command: "npm run dev -- --hostname 127.0.0.1", url: "http://127.0.0.1:3000", reuseExistingServer: true, timeout: 120_000 },
});
