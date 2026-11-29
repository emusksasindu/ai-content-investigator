const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const normalized = value.includes("T") ? value : value.replace(" ", "T") + "Z";
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: TZ,
  }).format(d);
}

export function formatRelative(value: string | null | undefined): string {
  if (!value) return "";
  const normalized = value.includes("T") ? value : value.replace(" ", "T") + "Z";
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return "";
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return formatDateTime(value);
}

export function formatLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const PLATFORM_LABELS: Record<string, string> = {
  facebook_marketplace: "Facebook Marketplace",
  facebook_posts: "Facebook Posts",
  facebook_groups: "Facebook Groups",
  custom_url: "Custom URL",
};

export function investigationDisplayLabel(inv: {
  display_label?: string;
  target_platform: string;
  query?: string | null;
  location?: string | null;
  target_url?: string | null;
  started_at?: string | null;
}): string {
  if (inv.display_label) return inv.display_label;
  const parts = [PLATFORM_LABELS[inv.target_platform] ?? inv.target_platform.replace(/_/g, " ")];
  if (inv.query?.trim()) parts.push(inv.query.trim());
  if (inv.location?.trim()) parts.push(inv.location.trim());
  if (inv.started_at) parts.push(formatDateTime(inv.started_at));
  return parts.join(" · ");
}
