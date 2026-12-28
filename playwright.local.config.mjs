import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./test",
  testMatch: "local-ui.spec.mjs",
  use: {
    baseURL: "http://127.0.0.1:3108",
    launchOptions: process.env.CI
      ? {}
      : { executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] },
  },
  webServer: {
    command: "node dist/server.js --local",
    url: "http://127.0.0.1:3108/health",
    env: { PORT: "3108", DB_PATH: ":memory:" },
    reuseExistingServer: false,
  },
});
