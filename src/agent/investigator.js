import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { config } from "../config.js";
import {
  createInvestigation,
  createInvestigationId,
} from "../db/repositories/investigations.js";
import { runInvestigationJob } from "../services/investigation-runner.js";
import { closeDatabase } from "../db/database.js";

export async function runInvestigation({
  query = "",
  location = "",
  maxListings = config.maxListings,
  maxItems = maxListings,
  targetPlatform = "facebook_marketplace",
  targetUrl = null,
  headless = config.headless,
} = {}) {
  const investigationId = createInvestigationId();
  createInvestigation({
    investigationId,
    query,
    location,
    maxItems: maxItems ?? maxListings,
    targetPlatform,
    targetUrl,
    status: "queued",
  });

  console.log(`Investigation ID: ${investigationId}`);
  const result = await runInvestigationJob({
    investigationId,
    query,
    location,
    maxItems: maxItems ?? maxListings,
    targetPlatform,
    targetUrl,
    headless,
  });

  console.log(`Complete — saved: ${result.saved}, skipped: ${result.skipped}`);
  closeDatabase();
  return result;
}

export async function runLoginFlow() {
  const { BrowserController } = await import("../browser/controller.js");
  const browser = new BrowserController({ headless: false });
  await browser.launch();
  try {
    const info = await browser.waitForLogin();
    console.log(info.message);
    const rl = readline.createInterface({ input, output });
    await rl.question("Press Enter when logged in…");
    rl.close();
  } finally {
    await browser.close();
  }
}
