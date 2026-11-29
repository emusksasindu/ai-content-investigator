import { randomUUID } from "node:crypto";
import { getDatabase } from "../database.js";
import { config } from "../../config.js";
import { enrichInvestigation } from "../../domain/investigation-label.js";
import { deleteInvestigationImages } from "../../services/media-cleanup.js";
import { cleanupOrphanContentItems } from "./findings.js";

export function createInvestigationId() {
  return `inv_${randomUUID()}`;
}

export function createInvestigation({
  investigationId,
  query,
  targetPlatform = "facebook_marketplace",
  targetUrl = null,
  location = null,
  locationRadiusKm = config.defaultLocationRadiusKm,
  maxItems = 10,
  status = "queued",
}) {
  const db = getDatabase();
  db.prepare(`
    INSERT INTO investigations (
      investigation_id, query, target_platform, target_url, location, location_radius_km, max_items, status
    ) VALUES (
      @investigation_id, @query, @target_platform, @target_url, @location, @location_radius_km, @max_items, @status
    )
  `).run({
    investigation_id: investigationId,
    query: query || null,
    target_platform: targetPlatform,
    target_url: targetUrl,
    location: location || null,
    location_radius_km: locationRadiusKm,
    max_items: maxItems,
    status,
  });
  return investigationId;
}

export function updateInvestigationProgress(investigationId, message) {
  getDatabase().prepare(`
    UPDATE investigations SET progress_message = ?, status = 'running'
    WHERE investigation_id = ?
  `).run(message, investigationId);
}

export function markInvestigationRunning(investigationId) {
  getDatabase().prepare(`
    UPDATE investigations SET status = 'running', started_at = datetime('now')
    WHERE investigation_id = ?
  `).run(investigationId);
}

export function completeInvestigation(investigationId, { summary, savedCount = 0, skippedCount = 0, agentRunId } = {}) {
  getDatabase().prepare(`
    UPDATE investigations SET
      status = 'completed',
      summary = @summary,
      saved_count = @saved_count,
      skipped_count = @skipped_count,
      agent_run_id = COALESCE(@agent_run_id, agent_run_id),
      progress_message = 'Completed',
      completed_at = datetime('now')
    WHERE investigation_id = @investigation_id
  `).run({
    investigation_id: investigationId,
    summary: summary ?? null,
    saved_count: savedCount,
    skipped_count: skippedCount,
    agent_run_id: agentRunId ?? null,
  });
}

export function failInvestigation(investigationId, errorMessage, agentRunId) {
  getDatabase().prepare(`
    UPDATE investigations SET
      status = 'failed',
      error_message = @error_message,
      agent_run_id = COALESCE(@agent_run_id, agent_run_id),
      progress_message = 'Failed',
      completed_at = datetime('now')
    WHERE investigation_id = @investigation_id
  `).run({
    investigation_id: investigationId,
    error_message: errorMessage,
    agent_run_id: agentRunId ?? null,
  });
}

export function incrementInvestigationCounts(investigationId, { saved = 0, skipped = 0 } = {}) {
  getDatabase().prepare(`
    UPDATE investigations SET
      saved_count = saved_count + @saved,
      skipped_count = skipped_count + @skipped
    WHERE investigation_id = @investigation_id
  `).run({ investigation_id: investigationId, saved, skipped });
}

export function listInvestigations({ limit = 25, offset = 0, status } = {}) {
  const db = getDatabase();
  const params = [];
  let where = "";
  if (status) {
    where = "WHERE status = ?";
    params.push(status);
  }
  params.push(limit, offset);

  const items = db.prepare(`
    SELECT * FROM investigations ${where}
    ORDER BY started_at DESC
    LIMIT ? OFFSET ?
  `).all(...params);

  const total = db.prepare(`SELECT COUNT(*) AS count FROM investigations ${where}`)
    .get(...(status ? [status] : [])).count;

  return { total, items: items.map(enrichInvestigation) };
}

export function deleteInvestigation(investigationId) {
  const db = getDatabase();
  const inv = db.prepare("SELECT * FROM investigations WHERE investigation_id = ?").get(investigationId);
  if (!inv) return { deleted: false, reason: "not_found" };
  if (inv.status === "running" || inv.status === "queued") {
    return { deleted: false, reason: "running" };
  }

  const contentIds = db.prepare(`
    SELECT DISTINCT content_item_id FROM investigation_findings WHERE investigation_id = ?
  `).all(investigationId).map((row) => row.content_item_id);

  db.prepare("DELETE FROM investigations WHERE investigation_id = ?").run(investigationId);
  deleteInvestigationImages(investigationId);
  cleanupOrphanContentItems(contentIds);
  return { deleted: true };
}

export function getInvestigation(investigationId) {
  const row = getDatabase()
    .prepare("SELECT * FROM investigations WHERE investigation_id = ?")
    .get(investigationId);
  return enrichInvestigation(row);
}

export function isInvestigationRunning() {
  const row = getDatabase()
    .prepare("SELECT 1 AS found FROM investigations WHERE status = 'running' LIMIT 1")
    .get();
  return Boolean(row);
}
