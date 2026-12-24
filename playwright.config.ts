import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.pw.ts",
  workers: 1,
  retries: 0,
  timeout: 20000,
  use: {
    baseURL: "http://127.0.0.1:5182",
    channel: process.env.WEB_BROWSER || "msedge",
    viewport: { width: 360, height: 740 },
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5182 --strictPort",
    env: { VITE_API_BASE: "https://test.invalid/web/employee" },
    url: "http://127.0.0.1:5182",
  },
});
