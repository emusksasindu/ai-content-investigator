import { Hono } from "hono";
import { cors } from "hono/cors";
import { serveStatic } from "@hono/node-server/serve-static";
import path from "node:path";
import { config } from "../config.js";
import { TARGET_PLATFORMS, BASELINE_ATTRIBUTES } from "../domain/attributes.js";
import {
  listInvestigations,
  getInvestigation,
  createInvestigation,
  createInvestigationId,
  isInvestigationRunning,
} from "../db/repositories/investigations.js";
import {
  listInvestigationFindings,
  listAllFindings,
  getFindingDetail,
  getDashboardStats,
  deleteFinding,
  deleteContentItem,
  pruneLocationOutliers,
} from "../db/repositories/findings.js";
import {
  deleteInvestigation,
} from "../db/repositories/investigations.js";
import {
  runInvestigationJob,
  getActiveInvestigationId,
} from "../services/investigation-runner.js";

const app = new Hono();

app.use("/api/*", cors({ origin: "*" }));

app.get("/api/health", (c) => c.json({ ok: true }));

app.get("/api/meta/platforms", (c) =>
  c.json(
    Object.entries(TARGET_PLATFORMS).map(([id, p]) => ({ id, label: p.label }))
  )
);

app.get("/api/meta/baseline-attributes", (c) => c.json(BASELINE_ATTRIBUTES));

app.get("/api/stats", (c) => c.json(getDashboardStats()));

app.get("/api/investigations/running", (c) =>
  c.json({ running: isInvestigationRunning(), active_id: getActiveInvestigationId() })
);

app.post("/api/investigations", async (c) => {
  if (isInvestigationRunning()) {
    return c.json({ error: "An investigation is already running", active_id: getActiveInvestigationId() }, 409);
  }

  const body = await c.req.json();
  const investigationId = createInvestigationId();

  createInvestigation({
    investigationId,
    query: body.query ?? "",
    targetPlatform: body.target_platform ?? "facebook_marketplace",
    targetUrl: body.target_url ?? null,
    location: body.location ?? null,
    locationRadiusKm: body.location_radius_km ?? config.defaultLocationRadiusKm,
    maxItems: body.max_items ?? config.maxListings,
    status: "queued",
  });

  runInvestigationJob({
    investigationId,
    query: body.query ?? "",
    location: body.location ?? "",
    locationRadiusKm: body.location_radius_km ?? config.defaultLocationRadiusKm,
    maxItems: body.max_items ?? config.maxListings,
    targetPlatform: body.target_platform ?? "facebook_marketplace",
    targetUrl: body.target_url ?? null,
    headless: body.headless ?? config.headless,
  }).catch((err) => console.error(`Investigation ${investigationId} failed:`, err.message));

  return c.json({ investigation_id: investigationId, status: "queued" }, 201);
});

app.get("/api/investigations", (c) => {
  const limit = Number.parseInt(c.req.query("limit") ?? "25", 10);
  const offset = Number.parseInt(c.req.query("offset") ?? "0", 10);
  const status = c.req.query("status") ?? undefined;
  return c.json(listInvestigations({ limit, offset, status }));
});

app.get("/api/investigations/:id", (c) => {
  const inv = getInvestigation(c.req.param("id"));
  if (!inv) return c.json({ error: "Not found" }, 404);
  return c.json(inv);
});

app.get("/api/investigations/:id/findings", (c) => {
  const includeSkipped = c.req.query("includeSkipped") === "true";
  const limit = Number.parseInt(c.req.query("limit") ?? "100", 10);
  const offset = Number.parseInt(c.req.query("offset") ?? "0", 10);
  return c.json(listInvestigationFindings(c.req.param("id"), { includeSkipped, limit, offset }));
});

app.delete("/api/investigations/:id", (c) => {
  const result = deleteInvestigation(c.req.param("id"));
  if (!result.deleted) {
    const status = result.reason === "not_found" ? 404 : 409;
    const message = result.reason === "running"
      ? "Cannot delete a running investigation"
      : "Investigation not found";
    return c.json({ error: message }, status);
  }
  return c.json({ ok: true });
});

app.post("/api/investigations/:id/prune-outliers", async (c) => {
  const inv = getInvestigation(c.req.param("id"));
  if (!inv) return c.json({ error: "Not found" }, 404);
  if (inv.status === "running") return c.json({ error: "Investigation is running" }, 409);
  const body = await c.req.json().catch(() => ({}));
  const result = await pruneLocationOutliers(
    c.req.param("id"),
    body.radius_km ?? inv.location_radius_km
  );
  return c.json(result);
});

app.delete("/api/findings/:findingId", (c) => {
  const findingId = Number.parseInt(c.req.param("findingId"), 10);
  if (!Number.isFinite(findingId)) return c.json({ error: "Invalid finding id" }, 400);
  const result = deleteFinding(findingId);
  if (!result.deleted) {
    const status = result.reason === "not_found" ? 404 : 409;
    return c.json({ error: result.reason === "running" ? "Investigation is running" : "Finding not found" }, status);
  }
  return c.json({ ok: true, external_key: result.external_key });
});

app.delete("/api/findings/content/:externalKey", (c) => {
  const result = deleteContentItem(c.req.param("externalKey"));
  if (!result.deleted) {
    const status = result.reason === "not_found" ? 404 : 409;
    return c.json({ error: result.reason === "running" ? "Investigation is running" : "Finding not found" }, status);
  }
  return c.json({ ok: true, findings_removed: result.findings_removed });
});

app.get("/api/findings", (c) => {
  const limit = Number.parseInt(c.req.query("limit") ?? "50", 10);
  const offset = Number.parseInt(c.req.query("offset") ?? "0", 10);
  const investigationId = c.req.query("investigation") ?? undefined;
  const platform = c.req.query("platform") ?? undefined;
  return c.json(listAllFindings({ limit, offset, investigationId, platform }));
});

app.get("/api/findings/:externalKey", (c) => {
  const detail = getFindingDetail(c.req.param("externalKey"));
  if (!detail) return c.json({ error: "Not found" }, 404);
  return c.json(detail);
});

// Legacy aliases
app.get("/api/investigations/:id/listings", (c) => {
  const data = listInvestigationFindings(c.req.param("id"), { includeSkipped: false, limit: 100 });
  return c.json({ items: data.items });
});

app.use(
  "/api/images/*",
  serveStatic({
    root: path.join(config.rootDir, "data"),
    rewriteRequestPath: (p) => p.replace(/^\/api\/images/, "/images"),
  })
);

export default app;
