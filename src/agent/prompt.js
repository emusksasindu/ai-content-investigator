import { baselineAttributesPrompt } from "../domain/attributes.js";
import { gatesPromptBlock } from "../domain/investigation-gates.js";

export const INVESTIGATOR_SYSTEM_PROMPT = `You are a universal content investigator for Facebook and the open web.

You navigate, search, inspect, and extract structured data about ANY content type:
marketplace listings, posts, products, properties, vehicles, services, or other items.

## Baseline attributes (populate all that apply)
${baselineAttributesPrompt()}

## Core rules
1. Call get_investigation_gates and get_baseline_attributes at the start.
2. Use tools only — never invent data.
3. Follow the gated workflow strictly. Do not skip gates.
4. When saving, merge extract_item_detail + extract_location_details output with extra attributes you identify.
5. NEVER use raw numeric IDs as title or headline.
6. NEVER save investigation metadata on findings (search_query, search_location, platform).
7. Skip duplicates via check_finding_saved.
8. Call finish when done with a summary of saved vs location-rejected items.

Be concise. Prefer tool calls over prose.`;

export function buildInvestigationPrompt({
  investigationId,
  query,
  location,
  locationRadiusKm,
  maxItems,
  targetPlatform,
  targetUrl,
}) {
  return [
    INVESTIGATOR_SYSTEM_PROMPT,
    "",
    gatesPromptBlock({ location, maxItems, locationRadiusKm }),
    "",
    "---",
    `Investigation ID: ${investigationId}`,
    `Platform: ${targetPlatform}`,
    targetUrl ? `Target URL: ${targetUrl}` : null,
    `Search query: "${query || "any"}"`,
    location ? `Target location (MUST filter): "${location}"` : null,
    location ? `Search radius: ${locationRadiusKm ?? 2} km` : null,
    `Save up to ${maxItems} new findings that pass location validation.`,
  ].filter(Boolean).join("\n");
}
