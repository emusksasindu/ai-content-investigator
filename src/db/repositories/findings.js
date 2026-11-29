import { createHash } from "node:crypto";
import { getDatabase } from "../database.js";
import { investigationDisplayLabel } from "../../domain/investigation-label.js";
import { validateLocationMatch } from "../../services/location-intelligence.js";
import { deleteFindingImages } from "../../services/media-cleanup.js";

export function externalKeyFromUrl(url, fallbackId) {
  const marketplace = String(url).match(/\/marketplace\/item\/(\d+)/);
  if (marketplace) return `fb_mp_${marketplace[1]}`;
  const post = String(url).match(/\/(posts|permalink|photo)\/([^/?]+)/);
  if (post) return `fb_post_${post[2]}`;
  if (fallbackId) return `fb_${fallbackId}`;
  return `url_${createHash("sha256").update(url).digest("hex").slice(0, 16)}`;
}

function parseAttributes(data) {
  const baseline = { ...data };
  const known = new Set([
    "title", "headline", "price", "price_text", "price_numeric", "currency",
    "location", "description", "category", "condition", "posted_at",
    "publisher_name", "publisher_url", "contact_method", "contact_detail",
    "image_url", "content_type", "external_key", "source_url", "source_platform",
    "item_id", "listing_id", "attributes", "extra_attributes",
    "search_query", "search_location", "platform", "target_platform",
    "investigation_id", "location_validation",
  ]);

  const attributes = { ...(data.attributes ?? {}), ...(data.extra_attributes ?? {}) };
  for (const [key, value] of Object.entries(data)) {
    if (!known.has(key) && value != null && value !== "") {
      attributes[key] = value;
    }
  }
  return attributes;
}

function displayHeadline(data, externalKey) {
  const candidate =
    data.headline ||
    data.title ||
    attributesString(data, "headline") ||
    attributesString(data, "title");
  if (candidate && !/^listing\s+\d+$/i.test(candidate) && !/^\d{10,}$/.test(candidate)) {
    return candidate;
  }
  const category = data.category || data.content_type || "Item";
  const price = data.price || data.price_text;
  if (price) return `${category} — ${price}`;
  return category;
}

function attributesString(data, key) {
  if (typeof data.attributes?.[key] === "string") return data.attributes[key];
  return null;
}

export function upsertPublisher({ profile_url, display_name }) {
  if (!profile_url) return null;
  const db = getDatabase();
  db.prepare(`
    INSERT INTO publishers (profile_url, display_name)
    VALUES (?, ?)
    ON CONFLICT(profile_url) DO UPDATE SET
      display_name = COALESCE(excluded.display_name, publishers.display_name),
      updated_at = datetime('now')
  `).run(profile_url, display_name ?? null);
  return db.prepare("SELECT id FROM publishers WHERE profile_url = ?").get(profile_url).id;
}

export function upsertContentItem({ external_key, source_platform, source_url, content_type }) {
  const db = getDatabase();
  db.prepare(`
    INSERT INTO content_items (external_key, source_platform, source_url, content_type)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(external_key) DO UPDATE SET
      source_url = excluded.source_url,
      content_type = COALESCE(excluded.content_type, content_items.content_type),
      last_seen_at = datetime('now')
  `).run(external_key, source_platform, source_url, content_type ?? null);
  return db.prepare("SELECT * FROM content_items WHERE external_key = ?").get(external_key);
}

export function findingInInvestigation(investigationId, externalKey) {
  const row = getDatabase().prepare(`
    SELECT f.id FROM investigation_findings f
    JOIN content_items c ON c.id = f.content_item_id
    WHERE f.investigation_id = ? AND c.external_key = ?
  `).get(investigationId, externalKey);
  return Boolean(row);
}

export function saveFinding(investigationId, data, { wasSkipped = false, skipReason = null, sourcePlatform } = {}) {
  const db = getDatabase();
  const sourceUrl = data.source_url || data.url;
  if (!sourceUrl) throw new Error("source_url is required");

  const externalKey = data.external_key || externalKeyFromUrl(sourceUrl, data.item_id || data.listing_id);
  const attributes = parseAttributes(data);
  const headline = displayHeadline({ ...data, ...attributes }, externalKey);
  const title = data.title || headline;

  const contentItem = upsertContentItem({
    external_key: externalKey,
    source_platform: sourcePlatform || data.source_platform || "facebook",
    source_url: sourceUrl,
    content_type: data.content_type || attributes.content_type || null,
  });

  const publisherId = upsertPublisher({
    profile_url: data.publisher_url || data.seller_profile_url,
    display_name: data.publisher_name || data.seller_name,
  });

  const existing = db.prepare(`
    SELECT id FROM investigation_findings
    WHERE investigation_id = ? AND content_item_id = ?
  `).get(investigationId, contentItem.id);

  if (existing) {
    return { finding_id: existing.id, content_item: contentItem, external_key: externalKey, skipped: true };
  }

  const priceNumeric = data.price_numeric ?? parsePrice(data.price || data.price_text);
  const result = db.prepare(`
    INSERT INTO investigation_findings (
      investigation_id, content_item_id, publisher_id,
      title, headline, price_text, price_numeric, currency, location, description,
      attributes_json, was_skipped, skip_reason
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    investigationId,
    contentItem.id,
    publisherId,
    title,
    headline,
    data.price || data.price_text || attributes.price || null,
    priceNumeric,
    data.currency || attributes.currency || null,
    data.location || attributes.location || null,
    data.description || attributes.description || null,
    JSON.stringify(attributes),
    wasSkipped ? 1 : 0,
    skipReason
  );

  const findingId = result.lastInsertRowid;
  const contactMethod = data.contact_method || attributes.contact_method;
  const contactDetail = data.contact_detail || attributes.contact_detail;
  if (contactMethod) {
    db.prepare(`
      INSERT INTO contacts (finding_id, method, detail, is_primary) VALUES (?, ?, ?, 1)
    `).run(findingId, contactMethod, contactDetail ?? null);
  }

  return {
    finding_id: findingId,
    content_item: contentItem,
    external_key: externalKey,
    headline,
    attributes,
    skipped: wasSkipped,
  };
}

function parsePrice(text) {
  if (!text) return null;
  const n = Number.parseFloat(String(text).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function saveFindingMedia({ contentItemId, investigationId, sourceUrl, localPath, sortOrder = 0 }) {
  const db = getDatabase();
  const existing = db.prepare(`
    SELECT id FROM finding_media
    WHERE content_item_id = ? AND investigation_id = ? AND sort_order = ?
  `).get(contentItemId, investigationId, sortOrder);

  if (existing) {
    db.prepare(`
      UPDATE finding_media SET source_url = ?, local_path = ?, downloaded_at = datetime('now') WHERE id = ?
    `).run(sourceUrl, localPath, existing.id);
    return existing.id;
  }

  return db.prepare(`
    INSERT INTO finding_media (content_item_id, investigation_id, source_url, local_path, sort_order)
    VALUES (?, ?, ?, ?, ?)
  `).run(contentItemId, investigationId, sourceUrl, localPath, sortOrder).lastInsertRowid;
}

const FINDING_SELECT = `
  SELECT
    f.id AS finding_id,
    f.investigation_id,
    f.title,
    f.headline,
    f.price_text,
    f.price_numeric,
    f.currency,
    f.location,
    f.description,
    f.attributes_json,
    f.was_skipped,
    f.skip_reason,
    f.captured_at,
    c.id AS content_item_id,
    c.external_key,
    c.source_platform,
    c.source_url,
    c.content_type,
    p.display_name AS publisher_name,
    p.profile_url AS publisher_url,
    (SELECT local_path FROM finding_media m
     WHERE m.content_item_id = c.id AND m.investigation_id = f.investigation_id
     ORDER BY m.sort_order LIMIT 1) AS primary_image_path,
    (SELECT source_url FROM finding_media m
     WHERE m.content_item_id = c.id AND m.investigation_id = f.investigation_id
     ORDER BY m.sort_order LIMIT 1) AS primary_image_url
`;

function mapFindingRow(row) {
  let attributes = {};
  try {
    attributes = JSON.parse(row.attributes_json || "{}");
  } catch {
    attributes = {};
  }
  const mapped = {
    ...row,
    attributes,
    display_title: row.headline || row.title || "Untitled",
    was_skipped: Boolean(row.was_skipped),
  };
  if (row.target_platform || row.investigation_query !== undefined) {
    mapped.investigation_display_label = investigationDisplayLabel({
      target_platform: row.target_platform,
      query: row.investigation_query,
      location: row.investigation_location,
      started_at: row.investigation_started_at,
    });
  }
  return mapped;
}

export function listInvestigationFindings(investigationId, { includeSkipped = false, limit = 100, offset = 0 } = {}) {
  const db = getDatabase();
  const skipped = includeSkipped ? "" : "AND f.was_skipped = 0";
  const rows = db.prepare(`
    ${FINDING_SELECT}
    FROM investigation_findings f
    JOIN content_items c ON c.id = f.content_item_id
    LEFT JOIN publishers p ON p.id = f.publisher_id
    WHERE f.investigation_id = ? ${skipped}
    ORDER BY f.captured_at DESC
    LIMIT ? OFFSET ?
  `).all(investigationId, limit, offset);

  const total = db.prepare(`
    SELECT COUNT(*) AS count FROM investigation_findings f
    WHERE f.investigation_id = ? ${skipped}
  `).get(investigationId).count;

  return { total, items: rows.map(mapFindingRow) };
}

export function listAllFindings({ limit = 50, offset = 0, investigationId, platform } = {}) {
  const db = getDatabase();
  const params = [];
  const clauses = ["f.was_skipped = 0"];

  if (investigationId) {
    clauses.push("f.investigation_id = ?");
    params.push(investigationId);
  }
  if (platform) {
    clauses.push("c.source_platform = ?");
    params.push(platform);
  }

  const where = `WHERE ${clauses.join(" AND ")}`;
  params.push(limit, offset);

  const rows = db.prepare(`
    ${FINDING_SELECT},
    i.query AS investigation_query,
    i.target_platform,
    i.location AS investigation_location,
    i.started_at AS investigation_started_at
    FROM investigation_findings f
    JOIN content_items c ON c.id = f.content_item_id
    JOIN investigations i ON i.investigation_id = f.investigation_id
    LEFT JOIN publishers p ON p.id = f.publisher_id
    ${where}
    ORDER BY f.captured_at DESC
    LIMIT ? OFFSET ?
  `).all(...params);

  const countParams = params.slice(0, -2);
  const total = db.prepare(`
    SELECT COUNT(*) AS count
    FROM investigation_findings f
    JOIN content_items c ON c.id = f.content_item_id
    ${where}
  `).get(...countParams).count;

  return { total, items: rows.map(mapFindingRow) };
}

export function getFindingDetail(externalKey) {
  const db = getDatabase();
  const content = db.prepare("SELECT * FROM content_items WHERE external_key = ?").get(externalKey);
  if (!content) return null;

  const findings = db.prepare(`
    ${FINDING_SELECT},
    i.query AS investigation_query,
    i.target_platform,
    i.location AS investigation_location,
    i.started_at AS investigation_started_at
    FROM investigation_findings f
    JOIN content_items c ON c.id = f.content_item_id
    JOIN investigations i ON i.investigation_id = f.investigation_id
    LEFT JOIN publishers p ON p.id = f.publisher_id
    WHERE c.external_key = ?
    ORDER BY f.captured_at DESC
  `).all(externalKey).map(mapFindingRow);

  const media = db.prepare(`
    SELECT * FROM finding_media WHERE content_item_id = ? ORDER BY investigation_id, sort_order
  `).all(content.id);

  const contacts = db.prepare(`
    SELECT c.* FROM contacts c
    JOIN investigation_findings f ON f.id = c.finding_id
    WHERE f.content_item_id = ?
    ORDER BY c.is_primary DESC, c.id
  `).all(content.id);

  return { content, findings, media, contacts, latest: findings[0] ?? null };
}

export function getDashboardStats() {
  const db = getDatabase();
  return {
    investigations: db.prepare("SELECT COUNT(*) AS count FROM investigations").get().count,
    findings: db.prepare("SELECT COUNT(*) AS count FROM investigation_findings WHERE was_skipped = 0").get().count,
    content_items: db.prepare(`
      SELECT COUNT(DISTINCT content_item_id) AS count FROM investigation_findings
    `).get().count,
    publishers: db.prepare("SELECT COUNT(*) AS count FROM publishers").get().count,
    images: db.prepare("SELECT COUNT(*) AS count FROM finding_media WHERE local_path IS NOT NULL").get().count,
    running: db.prepare("SELECT COUNT(*) AS count FROM investigations WHERE status = 'running'").get().count,
  };
}

function getFindingRow(findingId) {
  const db = getDatabase();
  return db.prepare(`
    SELECT f.id AS finding_id, f.investigation_id, c.external_key, c.id AS content_item_id
    FROM investigation_findings f
    JOIN content_items c ON c.id = f.content_item_id
    WHERE f.id = ?
  `).get(findingId);
}

function cleanupOrphanContentItem(db, contentItemId) {
  const remaining = db.prepare(
    "SELECT COUNT(*) AS count FROM investigation_findings WHERE content_item_id = ?"
  ).get(contentItemId).count;
  if (remaining > 0) return;

  db.prepare("DELETE FROM finding_media WHERE content_item_id = ?").run(contentItemId);
  db.prepare("DELETE FROM content_items WHERE id = ?").run(contentItemId);
}

export function cleanupOrphanContentItems(contentItemIds = []) {
  const db = getDatabase();
  for (const id of contentItemIds) {
    cleanupOrphanContentItem(db, id);
  }
}

export function pruneOrphanContentItems() {
  const db = getDatabase();
  const orphans = db.prepare(`
    SELECT c.id FROM content_items c
    LEFT JOIN investigation_findings f ON f.content_item_id = c.id
    WHERE f.id IS NULL
  `).all();
  for (const row of orphans) {
    db.prepare("DELETE FROM finding_media WHERE content_item_id = ?").run(row.id);
    db.prepare("DELETE FROM content_items WHERE id = ?").run(row.id);
  }
  return orphans.length;
}

function decrementInvestigationSavedCount(db, investigationId) {
  db.prepare(`
    UPDATE investigations
    SET saved_count = CASE WHEN saved_count > 0 THEN saved_count - 1 ELSE 0 END
    WHERE investigation_id = ?
  `).run(investigationId);
}

export function deleteFinding(findingId) {
  const db = getDatabase();
  const row = getFindingRow(findingId);
  if (!row) return { deleted: false, reason: "not_found" };

  const inv = db.prepare("SELECT status FROM investigations WHERE investigation_id = ?")
    .get(row.investigation_id);
  if (inv?.status === "running") return { deleted: false, reason: "running" };

  db.prepare("DELETE FROM investigation_findings WHERE id = ?").run(findingId);
  db.prepare(`
    DELETE FROM finding_media
    WHERE content_item_id = ? AND investigation_id = ?
  `).run(row.content_item_id, row.investigation_id);

  deleteFindingImages(row.investigation_id, row.external_key);
  cleanupOrphanContentItem(db, row.content_item_id);
  decrementInvestigationSavedCount(db, row.investigation_id);

  return { deleted: true, external_key: row.external_key };
}

export function deleteContentItem(externalKey) {
  const db = getDatabase();
  const content = db.prepare("SELECT id FROM content_items WHERE external_key = ?").get(externalKey);
  if (!content) return { deleted: false, reason: "not_found" };

  const captures = db.prepare(`
    SELECT f.id AS finding_id, f.investigation_id, c.external_key
    FROM investigation_findings f
    JOIN content_items c ON c.id = f.content_item_id
    WHERE c.external_key = ?
  `).all(externalKey);

  for (const cap of captures) {
    const inv = db.prepare("SELECT status FROM investigations WHERE investigation_id = ?")
      .get(cap.investigation_id);
    if (inv?.status === "running") return { deleted: false, reason: "running" };
  }

  for (const cap of captures) {
    db.prepare("DELETE FROM investigation_findings WHERE id = ?").run(cap.finding_id);
    db.prepare(`
      DELETE FROM finding_media
      WHERE content_item_id = ? AND investigation_id = ?
    `).run(content.id, cap.investigation_id);
    deleteFindingImages(cap.investigation_id, cap.external_key);
    decrementInvestigationSavedCount(db, cap.investigation_id);
  }

  db.prepare("DELETE FROM content_items WHERE id = ?").run(content.id);
  return { deleted: true, findings_removed: captures.length };
}

export async function pruneLocationOutliers(investigationId, radiusKm) {
  const db = getDatabase();
  const inv = db.prepare("SELECT location, location_radius_km FROM investigations WHERE investigation_id = ?")
    .get(investigationId);
  if (!inv?.location?.trim()) {
    return { pruned: 0, reason: "no_location_filter" };
  }

  const effectiveRadius = radiusKm ?? inv.location_radius_km ?? 2;
  const rows = db.prepare(`
    SELECT f.id AS finding_id, f.title, f.headline, f.location, f.description, f.investigation_id,
           c.external_key, c.id AS content_item_id
    FROM investigation_findings f
    JOIN content_items c ON c.id = f.content_item_id
    WHERE f.investigation_id = ? AND f.was_skipped = 0
  `).all(investigationId);

  const removed = [];
  for (const row of rows) {
    const validation = await validateLocationMatch({
      listingLocation: row.location,
      targetLocation: inv.location,
      title: row.headline || row.title,
      description: row.description,
      radiusKm: effectiveRadius,
    });
    if (!validation.match) {
      db.prepare("DELETE FROM investigation_findings WHERE id = ?").run(row.finding_id);
      db.prepare(`
        DELETE FROM finding_media WHERE content_item_id = ? AND investigation_id = ?
      `).run(row.content_item_id, investigationId);
      deleteFindingImages(investigationId, row.external_key);
      decrementInvestigationSavedCount(db, investigationId);
      cleanupOrphanContentItem(db, row.content_item_id);
      removed.push({
        finding_id: row.finding_id,
        title: row.headline || row.title,
        distance_km: validation.distance_km,
        reason: validation.reason,
      });
    }
  }

  return { pruned: removed.length, radius_km: effectiveRadius, removed };
}
