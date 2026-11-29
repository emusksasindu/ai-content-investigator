import { config } from "../config.js";
import { BASELINE_ATTRIBUTES, baselineAttributesPrompt } from "../domain/attributes.js";
import {
  saveFinding,
  listInvestigationFindings,
  findingInInvestigation,
  externalKeyFromUrl,
  pruneLocationOutliers,
} from "../db/repositories/findings.js";
import { incrementInvestigationCounts, updateInvestigationProgress } from "../db/repositories/investigations.js";
import { progressMessageForTool } from "../domain/progress-messages.js";
import { formatGatesStatus } from "../domain/investigation-gates.js";
import {
  geocodeLocation,
  geocodeTargetAreas,
  validateLocationMatch,
} from "../services/location-intelligence.js";
import { imageUrlPath, ensureFindingImage } from "../services/image-downloader.js";

const INVESTIGATION_META_KEYS = new Set([
  "search_query", "search_location", "platform", "target_platform",
  "investigation_id", "investigation_query", "investigation_location",
]);

function sanitizeFinding(finding) {
  const clean = { ...finding };
  if (clean.attributes && typeof clean.attributes === "object") {
    clean.attributes = Object.fromEntries(
      Object.entries(clean.attributes).filter(([k]) => !INVESTIGATION_META_KEYS.has(k))
    );
  }
  if (clean.extra_attributes && typeof clean.extra_attributes === "object") {
    clean.extra_attributes = Object.fromEntries(
      Object.entries(clean.extra_attributes).filter(([k]) => !INVESTIGATION_META_KEYS.has(k))
    );
  }
  for (const k of INVESTIGATION_META_KEYS) delete clean[k];
  return clean;
}

/**
 * @param {import("../browser/controller.js").BrowserController} browser
 * @param {{
 *   investigationId: string;
 *   targetPlatform: string;
 *   query?: string;
 *   location?: string;
 *   locationRadiusKm?: number;
 *   maxItems?: number;
 *   counts: { saved: number; skipped: number; locationRejected: number };
 *   itemValidations: Map<string, object>;
 * }} ctx
 */
export function createInvestigatorTools(browser, ctx) {
  const report = (toolName, detail) => {
    const base = progressMessageForTool(toolName);
    if (!base) {
      updateInvestigationProgress(ctx.investigationId, detail ? `${detail}…` : "Working…");
      return;
    }
    if (detail) {
      const stem = base.replace(/…$/, "");
      updateInvestigationProgress(ctx.investigationId, `${stem} ${detail}…`);
    } else {
      updateInvestigationProgress(ctx.investigationId, base);
    }
  };

  return {
    get_investigation_gates: {
      description: "Return the gated investigation workflow and current progress. Call this first.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        report("get_investigation_gates");
        return JSON.stringify(formatGatesStatus(ctx), null, 2);
      },
    },

    get_investigation_context: {
      description: "Return investigation query, target location, platform, and save limits.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        return JSON.stringify({
          investigation_id: ctx.investigationId,
          query: ctx.query ?? null,
          target_location: ctx.location ?? null,
          target_platform: ctx.targetPlatform,
          location_radius_km: ctx.locationRadiusKm,
          max_items: ctx.maxItems,
          location_filter_active: Boolean(ctx.location?.trim()),
          saved: ctx.counts.saved,
          skipped: ctx.counts.skipped,
          location_rejected: ctx.counts.locationRejected,
        }, null, 2);
      },
    },

    navigate_to: {
      description: "Navigate browser to any URL.",
      inputSchema: {
        type: "object",
        properties: { url: { type: "string" } },
        required: ["url"],
      },
      annotations: { readOnlyHint: true },
      async execute({ url }) {
        report("navigate_to");
        return JSON.stringify(await browser.navigate(url));
      },
    },

    search_content: {
      description: "Search or open target content (marketplace, posts, groups, or custom URL).",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string" },
          location: { type: "string" },
          platform: { type: "string" },
          target_url: { type: "string" },
        },
      },
      annotations: { readOnlyHint: true },
      async execute({ query = "", location = "", platform, target_url }) {
        report("search_content", query ? `“${query}”` : undefined);
        const result = await browser.searchContent({
          platform: platform || ctx.targetPlatform,
          query,
          location,
          targetUrl: target_url,
        });
        return JSON.stringify({ investigation_id: ctx.investigationId, ...result }, null, 2);
      },
    },

    page_snapshot: {
      description: "Compressed page summary. Use only when stuck.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        return await browser.snapshot();
      },
    },

    page_click: {
      description: "Click element by visible text or CSS selector.",
      inputSchema: {
        type: "object",
        properties: { text: { type: "string" }, selector: { type: "string" } },
      },
      async execute(args) {
        return JSON.stringify(await browser.click(args));
      },
    },

    page_scroll: {
      description: "Scroll feed to load more items.",
      inputSchema: {
        type: "object",
        properties: {
          direction: { type: "string", enum: ["down", "up"] },
          amount: { type: "number" },
        },
      },
      annotations: { readOnlyHint: true },
      async execute({ direction = "down", amount = 800 } = {}) {
        return JSON.stringify(await browser.scroll({ direction, amount }));
      },
    },

    extract_feed_items: {
      description: "Extract items from current feed/search page (listings, posts, products).",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        report("extract_feed_items");
        return JSON.stringify(await browser.extractFeedItems(), null, 2);
      },
    },

    open_item: {
      description: "Open item detail by feed index or direct URL.",
      inputSchema: {
        type: "object",
        properties: { index: { type: "number" }, url: { type: "string" } },
      },
      annotations: { readOnlyHint: true },
      async execute({ index, url }) {
        report("open_item");
        return JSON.stringify(await browser.openItem({ index, url }));
      },
    },

    extract_item_detail: {
      description: "Extract full detail from open page. Returns baseline + extra attributes as JSON.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        report("extract_item_detail");
        const detail = await browser.extractItemDetail();
        return JSON.stringify({
          baseline_fields: Object.keys(BASELINE_ATTRIBUTES),
          ...detail,
        }, null, 2);
      },
    },

    extract_location_details: {
      description: "Extract all location signals from the open Facebook listing (map links, area mentions, primary location). Call after open_item.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        report("extract_location_details");
        return JSON.stringify(await browser.extractLocationDetails(), null, 2);
      },
    },

    geocode_location: {
      description: "Geocode a place name to map coordinates (OpenStreetMap). Use to understand if areas are near the target.",
      inputSchema: {
        type: "object",
        properties: {
          place_name: { type: "string" },
          country: { type: "string" },
        },
        required: ["place_name"],
      },
      annotations: { readOnlyHint: true },
      async execute({ place_name, country = "Sri Lanka" }) {
        report("geocode_location", place_name);
        return JSON.stringify(await geocodeLocation(place_name, { country }), null, 2);
      },
    },

    geocode_target_areas: {
      description: "Geocode all target areas from the investigation location string.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        report("geocode_target_areas");
        return JSON.stringify({
          target_location: ctx.location ?? null,
          areas: await geocodeTargetAreas(ctx.location ?? ""),
        }, null, 2);
      },
    },

    validate_location_match: {
      description: "GATE 4: Verify listing location matches investigation target area. Must pass before save_finding.",
      inputSchema: {
        type: "object",
        properties: {
          listing_location: { type: "string" },
          title: { type: "string" },
          description: { type: "string" },
          source_url: { type: "string" },
          radius_km: { type: "number" },
        },
        required: ["listing_location"],
      },
      annotations: { readOnlyHint: true },
      async execute({ listing_location, title, description, source_url, radius_km }) {
        report("validate_location_match");
        const result = await validateLocationMatch({
          listingLocation: listing_location,
          targetLocation: ctx.location ?? "",
          title,
          description,
          radiusKm: radius_km ?? ctx.locationRadiusKm,
        });
        if (source_url) ctx.itemValidations.set(source_url, result);
        return JSON.stringify({
          investigation_target: ctx.location ?? null,
          ...result,
          next_step: result.match
            ? "Gate 4 passed — you may save_finding."
            : "Gate 4 failed — skip this item and try the next.",
        }, null, 2);
      },
    },

    save_finding: {
      description: "Save extracted item to investigation DB. Pass full object from extract_item_detail plus any LLM-enriched attributes.",
      inputSchema: {
        type: "object",
        properties: {
          finding: { type: "object", description: "Item data with title, headline, attributes, contacts" },
        },
        required: ["finding"],
      },
      annotations: { idempotentHint: true },
      async execute({ finding }) {
        report("save_finding");
        const cleaned = sanitizeFinding(finding);
        const sourceUrl = cleaned.source_url || cleaned.url;
        if (!sourceUrl) {
          return JSON.stringify({ saved: false, error: "source_url is required" });
        }

        const externalKey = cleaned.external_key || externalKeyFromUrl(sourceUrl, cleaned.item_id);

        if (ctx.location?.trim()) {
          const cached = ctx.itemValidations.get(sourceUrl);
          const validation = cached?.match === true
            ? cached
            : await validateLocationMatch({
                listingLocation: cleaned.location || cleaned.resolved_location,
                targetLocation: ctx.location,
                title: cleaned.title || cleaned.headline,
                description: cleaned.description,
                radiusKm: ctx.locationRadiusKm,
              });

          if (!validation.match) {
            ctx.counts.locationRejected += 1;
            ctx.counts.skipped += 1;
            incrementInvestigationCounts(ctx.investigationId, { skipped: 1 });
            return JSON.stringify({
              saved: false,
              skipped: true,
              reason: "location_outlier",
              validation,
              message: `Rejected — outside ${ctx.locationRadiusKm} km radius.`,
            });
          }
          cleaned.attributes = {
            ...(cleaned.attributes ?? {}),
            validated_distance_km: validation.validated_distance_km ?? validation.distance_km,
            matched_target: validation.matched_target ?? validation.nearest_target,
          };
          cleaned.location_validation = validation;
        }

        if (findingInInvestigation(ctx.investigationId, externalKey)) {
          ctx.counts.skipped += 1;
          incrementInvestigationCounts(ctx.investigationId, { skipped: 1 });
          return JSON.stringify({ skipped: true, reason: "already_in_investigation", external_key: externalKey });
        }

        const saved = saveFinding(ctx.investigationId, cleaned, {
          sourcePlatform: ctx.targetPlatform,
        });

        if (saved.skipped) {
          ctx.counts.skipped += 1;
          incrementInvestigationCounts(ctx.investigationId, { skipped: 1 });
          return JSON.stringify({ ...saved, skipped: true });
        }

        const imageResult = await ensureFindingImage({
          browser,
          investigationId: ctx.investigationId,
          contentItemId: saved.content_item.id,
          externalKey: saved.external_key,
          sourceUrl: cleaned.image_url,
        });
        if (imageResult.source_url && !cleaned.image_url) {
          cleaned.image_url = imageResult.source_url;
        }

        ctx.counts.saved += 1;
        incrementInvestigationCounts(ctx.investigationId, { saved: 1 });
        updateInvestigationProgress(
          ctx.investigationId,
          `Saved ${ctx.counts.saved} item${ctx.counts.saved === 1 ? "" : "s"}…`
        );

        return JSON.stringify({
          investigation_id: ctx.investigationId,
          external_key: saved.external_key,
          headline: saved.headline,
          saved: true,
          image_url: imageUrlPath(ctx.investigationId, saved.external_key),
        });
      },
    },

    list_saved_findings: {
      description: "List findings saved in current investigation.",
      inputSchema: { type: "object", properties: { limit: { type: "number" } } },
      annotations: { readOnlyHint: true },
      async execute({ limit = 50 } = {}) {
        const { items, total } = listInvestigationFindings(ctx.investigationId, { limit });
        return JSON.stringify({ investigation_id: ctx.investigationId, total, items }, null, 2);
      },
    },

    check_finding_saved: {
      description: "Check if item already saved in this investigation (by item_id or source_url).",
      inputSchema: {
        type: "object",
        properties: { item_id: { type: "string" }, source_url: { type: "string" } },
      },
      annotations: { readOnlyHint: true },
      async execute({ item_id, source_url }) {
        const key = item_id ? `fb_mp_${item_id}` : externalKeyFromUrl(source_url);
        return JSON.stringify({
          in_current_investigation: findingInInvestigation(ctx.investigationId, key),
        });
      },
    },

    get_baseline_attributes: {
      description: "Return baseline attribute schema the agent should populate plus room for extras.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        return JSON.stringify({
          baseline: BASELINE_ATTRIBUTES,
          instructions:
            "Populate all baseline fields when possible. Add any extra relevant attributes under attributes or extra_attributes. Never use raw numeric IDs as title/headline.",
          schema_text: baselineAttributesPrompt(),
        }, null, 2);
      },
    },

    audit_location_outliers: {
      description: "Re-check all saved findings against the investigation radius and remove outliers.",
      inputSchema: {
        type: "object",
        properties: { radius_km: { type: "number" } },
      },
      annotations: { readOnlyHint: true },
      async execute({ radius_km } = {}) {
        report("audit_location_outliers");
        const result = await pruneLocationOutliers(
          ctx.investigationId,
          radius_km ?? ctx.locationRadiusKm
        );
        if (result.pruned > 0) {
          ctx.counts.saved = Math.max(0, ctx.counts.saved - result.pruned);
          ctx.counts.locationRejected += result.pruned;
        }
        return JSON.stringify(result, null, 2);
      },
    },

    finish: {
      description: "Complete investigation with summary.",
      inputSchema: {
        type: "object",
        properties: {
          summary: { type: "string" },
          saved_count: { type: "number" },
          skipped_count: { type: "number" },
        },
        required: ["summary"],
      },
      annotations: { readOnlyHint: true },
      async execute({ summary, saved_count, skipped_count }) {
        return JSON.stringify({
          investigation_id: ctx.investigationId,
          status: "complete",
          summary,
          saved_count: saved_count ?? ctx.counts.saved,
          skipped_count: skipped_count ?? ctx.counts.skipped,
        });
      },
    },
  };
}
