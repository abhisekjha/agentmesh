import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./test",
  testMatch: "ui.spec.mjs",
  use: {
    baseURL: "http://127.0.0.1:3107",
    launchOptions: process.env.CI
      ? {}
      : { executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] },
  },
  webServer: {
    command: "node dist/server.js",
    url: "http://127.0.0.1:3107/health",
    env: {
      OWNER_TOKEN: "ui-test-owner-token-000000000000000000000",
      PORT: "3107",
      DB_PATH: ":memory:",
    },
    reuseExistingServer: false,
  },
});
