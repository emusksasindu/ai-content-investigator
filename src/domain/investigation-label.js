import { TARGET_PLATFORMS } from "./attributes.js";

export function platformLabel(platformId) {
  return TARGET_PLATFORMS[platformId]?.label ?? String(platformId ?? "").replace(/_/g, " ");
}

export function investigationDisplayLabel(inv) {
  const parts = [platformLabel(inv.target_platform)];

  if (inv.query?.trim()) parts.push(inv.query.trim());
  if (inv.location?.trim()) parts.push(inv.location.trim());
  if (inv.target_url?.trim() && !inv.query?.trim()) {
    try {
      const host = new URL(inv.target_url).pathname;
      parts.push(host.length > 40 ? `${host.slice(0, 37)}…` : host);
    } catch {
      parts.push("Custom URL");
    }
  }

  if (inv.started_at) {
    parts.push(formatLabelTimestamp(inv.started_at));
  }

  return parts.join(" · ");
}

function formatLabelTimestamp(value) {
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function enrichInvestigation(row) {
  if (!row) return row;
  return { ...row, display_label: investigationDisplayLabel(row) };
}
