#!/usr/bin/env node

import { Command } from "commander";
import { config } from "./config.js";
import { runInvestigation, runLoginFlow } from "./agent/investigator.js";
import { runCursorLogin, showCursorAuthStatus } from "./agent/auth.js";
import { listInvestigations, getInvestigation } from "./db/repositories/investigations.js";
import { listInvestigationFindings, listAllFindings } from "./db/repositories/findings.js";
import { closeDatabase, wipeDatabase } from "./db/database.js";

const program = new Command();
program.name("investigator").description("Universal content investigator").version("2.0.0");

program
  .command("investigate")
  .option("-q, --query <text>", "Search query", "")
  .option("-l, --location <text>", "Location", "")
  .option("-m, --max <number>", "Max items", String(config.maxListings))
  .option("-p, --platform <id>", "Target platform", "facebook_marketplace")
  .option("--url <text>", "Custom target URL")
  .option("--headless", "Hide browser")
  .action(async (opts) => {
    try {
      await runInvestigation({
        query: opts.query,
        location: opts.location,
        maxItems: Number.parseInt(opts.max, 10) || config.maxListings,
        targetPlatform: opts.platform,
        targetUrl: opts.url ?? null,
        headless: Boolean(opts.headless),
      });
    } catch (err) {
      console.error(`Error: ${err.message}`);
      process.exit(1);
    }
  });

program.command("investigations").option("--limit <n>", "Limit", "25").action((opts) => {
  try {
    const { items, total } = listInvestigations({ limit: Number.parseInt(opts.limit, 10) });
    console.log(`${items.length}/${total} investigations`);
    for (const inv of items) {
      console.log(`${inv.investigation_id} [${inv.status}] ${inv.query ?? "—"} saved=${inv.saved_count}`);
    }
  } finally { closeDatabase(); }
});

program.command("findings").option("--investigation <id>").action((opts) => {
  try {
    const data = opts.investigation
      ? listInvestigationFindings(opts.investigation)
      : listAllFindings({ limit: 25 });
    for (const f of data.items) {
      console.log(`- ${f.display_title} (${f.external_key})`);
    }
  } finally { closeDatabase(); }
});

program.command("show <id>").action((id) => {
  try {
    console.log(JSON.stringify(getInvestigation(id), null, 2));
    console.log(listInvestigationFindings(id).items.map((f) => f.display_title));
  } finally { closeDatabase(); }
});

program.command("reset-db").description("Wipe all data and recreate fresh schema").action(() => {
  wipeDatabase();
  console.log("Database wiped. Fresh schema v3 ready.");
});

program.command("cursor-login").action(async () => { await runCursorLogin(); });
program.command("cursor-status").action(async () => { await showCursorAuthStatus(); });
program.command("login").action(async () => { await runLoginFlow(); });

program.parse();
