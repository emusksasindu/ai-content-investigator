export const INVESTIGATION_GATES = [
  {
    id: "gate_1",
    name: "Mission setup",
    description: "Understand investigation query, platform, location constraints, and max items.",
    required_tools: ["get_investigation_gates", "get_baseline_attributes"],
    exit_criteria: "You know the target location (if any) and must filter by it.",
  },
  {
    id: "gate_2",
    name: "Search & feed",
    description: "Run search with the investigation query AND location. Extract feed items.",
    required_tools: ["search_content", "extract_feed_items"],
    exit_criteria: "Feed is loaded and items are listed with index, title, price, location.",
  },
  {
    id: "gate_3",
    name: "Open & extract",
    description: "For each candidate: open_item → extract_item_detail → extract_location_details.",
    required_tools: ["open_item", "extract_item_detail", "extract_location_details"],
    exit_criteria: "Full listing data including Facebook location fields is captured.",
  },
  {
    id: "gate_4",
    name: "Location validation",
    description: "Call validate_location_match BEFORE every save. Skip items that fail.",
    required_tools: ["validate_location_match"],
    exit_criteria: "Only items matching the investigation location pass this gate.",
  },
  {
    id: "gate_5",
    name: "Save & dedupe",
    description: "save_finding only for validated items. Use check_finding_saved to avoid duplicates.",
    required_tools: ["check_finding_saved", "save_finding"],
    exit_criteria: `Saved count reaches max items OR no more valid candidates.`,
  },
  {
    id: "gate_6",
    name: "Complete",
    description: "Summarize saved vs skipped (especially location mismatches).",
    required_tools: ["finish"],
    exit_criteria: "Investigation summary includes location filtering notes.",
  },
];

export function gatesPromptBlock({ location, maxItems, locationRadiusKm = 2 }) {
  const lines = INVESTIGATION_GATES.map(
    (g, i) => `${i + 1}. **${g.name}** — ${g.description}\n   Exit: ${g.exit_criteria}`
  );

  const locationRule = location
    ? `\n## CRITICAL: Location radius gate\nTarget area: "${location}"\nMax radius: **${locationRadiusKm} km** from any target center.\n- NEVER save listings outside this radius.\n- ALWAYS call validate_location_match before save_finding.\n- Items at 3+ km with no area mention are outliers — skip them.\n- Call audit_location_outliers before finish to remove any mistakes.\n- Use extract_location_details for Facebook "Home Location" map data.`
    : "\n## Location\nNo target location set — location gate is optional.";

  return `## Gated workflow (complete in order)\n${lines.join("\n")}${locationRule}\n\nMax items to save: ${maxItems}`;
}

export function formatGatesStatus(ctx) {
  return {
    gates: INVESTIGATION_GATES,
    progress: {
      saved: ctx.counts.saved,
      skipped: ctx.counts.skipped,
      location_rejected: ctx.counts.locationRejected ?? 0,
      max_items: ctx.maxItems,
      target_location: ctx.location || null,
      target_query: ctx.query || null,
      location_radius_km: ctx.locationRadiusKm,
    },
    rules: [
      "Complete gates in order — do not save before gate 4 passes.",
      "Do not store investigation metadata (search_query, search_location, platform) on findings.",
      "Use geocode_location when unsure where a place is on the map.",
    ],
  };
}
