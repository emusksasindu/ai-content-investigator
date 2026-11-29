import { Agent, CursorAgentError } from "@cursor/sdk";
import { config } from "../config.js";
import { ensureSdkAuth, buildAgentOptions } from "../agent/auth.js";
import { BrowserController } from "../browser/controller.js";
import { createInvestigatorTools } from "../agent/tools.js";
import { buildInvestigationPrompt } from "../agent/prompt.js";
import { progressMessageForStreamEvent } from "../domain/progress-messages.js";
import {
  markInvestigationRunning,
  completeInvestigation,
  failInvestigation,
  updateInvestigationProgress,
  getInvestigation,
} from "../db/repositories/investigations.js";
import { pruneLocationOutliers } from "../db/repositories/findings.js";

let activeRun = null;

export function getActiveInvestigationId() {
  return activeRun?.investigationId ?? null;
}

export async function runInvestigationJob({
  investigationId,
  query = "",
  location = "",
  locationRadiusKm = config.defaultLocationRadiusKm,
  maxItems = config.maxListings,
  targetPlatform = "facebook_marketplace",
  targetUrl = null,
  headless = config.headless,
}) {
  if (activeRun) {
    throw new Error(`Investigation ${activeRun.investigationId} is already running`);
  }

  await ensureSdkAuth();
  markInvestigationRunning(investigationId);
  updateInvestigationProgress(investigationId, "Launching browser…");

  const ctx = {
    investigationId,
    targetPlatform,
    query,
    location,
    locationRadiusKm,
    maxItems,
    targetUrl,
    counts: { saved: 0, skipped: 0, locationRejected: 0 },
    itemValidations: new Map(),
  };

  const browser = new BrowserController({ headless });
  activeRun = { investigationId, browser };

  try {
    await browser.launch();
    updateInvestigationProgress(investigationId, "Starting agent…");

    await using agent = await Agent.create(
      buildAgentOptions({
        tools: ["mcp"],
        local: {
          cwd: config.rootDir,
          settingSources: [],
          customTools: createInvestigatorTools(browser, ctx),
        },
      })
    );

    const prompt = buildInvestigationPrompt({
      investigationId,
      query,
      location,
      locationRadiusKm,
      maxItems,
      targetPlatform,
      targetUrl,
    });

    const run = await agent.send(prompt);
    updateInvestigationProgress(investigationId, "Agent investigating…");

    for await (const event of run.stream()) {
      if (event.type === "tool_call" && event.status === "running") {
        const message = progressMessageForStreamEvent(event);
        if (message) updateInvestigationProgress(investigationId, message);
      }
    }

    const result = await run.wait();

    if (result.status === "error") {
      const detail = result.error?.message ?? result.result ?? "Agent failed";
      failInvestigation(investigationId, detail, result.id);
      throw new Error(detail);
    }

    if (location?.trim()) {
      const pruned = await pruneLocationOutliers(investigationId, locationRadiusKm);
      if (pruned.pruned > 0) {
        ctx.counts.saved = Math.max(0, ctx.counts.saved - pruned.pruned);
        ctx.counts.locationRejected += pruned.pruned;
        ctx.counts.skipped += pruned.pruned;
      }
    }

    completeInvestigation(investigationId, {
      summary: result.result ?? "Completed",
      savedCount: ctx.counts.saved,
      skippedCount: ctx.counts.skipped,
      agentRunId: result.id,
    });

    return { investigationId, status: "completed", ...ctx.counts };
  } catch (err) {
    if (!(err instanceof CursorAgentError)) {
      failInvestigation(investigationId, err.message);
    } else {
      failInvestigation(investigationId, err.message);
    }
    throw err;
  } finally {
    await browser.close();
    activeRun = null;
  }
}

export function getInvestigationStatus(investigationId) {
  return getInvestigation(investigationId);
}
