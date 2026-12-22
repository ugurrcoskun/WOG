import { defineConfig, devices } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = 3199;
const existingURL = process.env.WOG_TEST_URL;
const baseURL = existingURL || "http://127.0.0.1:" + port;
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  workers: 2,
  timeout: 60_000,
  use: {baseURL, trace:"retain-on-failure"},
  projects: [{ name:"chromium", use:{...devices["Desktop Chrome"]} }],
  webServer: existingURL ? undefined : {
    command:"npm run dev -- --hostname 127.0.0.1 --port " + port,
    url:baseURL+"/api/health",
    reuseExistingServer:false,
    timeout:120_000,
    env:{WOG_DEMO_ENABLED:"1",WOG_DEMO_DB:join(mkdtempSync(join(tmpdir(),"wog-e2e-")),"demo.sqlite"),NEXT_TELEMETRY_DISABLED:"1"},
  },
});
