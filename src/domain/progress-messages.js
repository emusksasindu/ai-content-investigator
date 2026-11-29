const TOOL_LABELS = {
  navigate_to: "Navigating to page…",
  search_content: "Searching…",
  extract_feed_items: "Scanning results…",
  open_item: "Opening item…",
  extract_item_detail: "Extracting details…",
  save_finding: "Saving finding…",
  list_saved_findings: "Checking saved items…",
  check_finding_saved: "Checking duplicates…",
  get_baseline_attributes: "Loading schema…",
  page_snapshot: "Reading page…",
  page_click: "Interacting with page…",
  page_scroll: "Scrolling…",
  geocode_location: "Looking up on map…",
  geocode_target_areas: "Mapping target areas…",
  validate_location_match: "Validating location…",
  extract_location_details: "Reading location details…",
  get_investigation_gates: "Loading workflow…",
  audit_location_outliers: "Removing location outliers…",
  finish: "Wrapping up…",
};

function normalizeToolName(rawName) {
  if (!rawName) return null;
  let name = String(rawName).trim();
  name = name.replace(/^(mcp|cursor-sdk|local)[-_]/i, "");
  if (name.includes("-")) {
    const parts = name.split("-");
    name = parts[parts.length - 1];
  }
  return name.toLowerCase();
}

export function progressMessageForTool(rawName) {
  const key = normalizeToolName(rawName);
  if (!key) return null;
  return TOOL_LABELS[key] ?? null;
}

export function resolveStreamToolName(event) {
  if (!event || event.type !== "tool_call") return null;
  if (event.name && event.name !== "mcp") {
    return event.name;
  }

  const args = event.args;
  if (args && typeof args === "object") {
    const candidate =
      args.tool ??
      args.toolName ??
      args.name ??
      args.tool_name ??
      args.function?.name;
    if (candidate) return String(candidate);
  }

  if (typeof args === "string") {
    try {
      const parsed = JSON.parse(args);
      const candidate = parsed.tool ?? parsed.toolName ?? parsed.name ?? parsed.tool_name;
      if (candidate) return String(candidate);
    } catch {
      // ignore
    }
  }

  return null;
}

export function progressMessageForStreamEvent(event) {
  return progressMessageForTool(resolveStreamToolName(event));
}
