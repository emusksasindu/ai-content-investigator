export interface Investigation {
  investigation_id: string;
  display_label?: string;
  query: string | null;
  target_platform: string;
  target_url: string | null;
  location: string | null;
  location_radius_km?: number;
  max_items: number;
  status: string;
  progress_message: string | null;
  summary: string | null;
  saved_count: number;
  skipped_count: number;
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
}

export interface Finding {
  finding_id: number;
  investigation_id: string;
  external_key: string;
  display_title: string;
  title: string | null;
  headline: string | null;
  price_text: string | null;
  price_numeric: number | null;
  currency: string | null;
  location: string | null;
  description: string | null;
  attributes: Record<string, unknown>;
  source_url: string;
  source_platform: string;
  content_type: string | null;
  publisher_name: string | null;
  publisher_url: string | null;
  primary_image_path: string | null;
  primary_image_url: string | null;
  captured_at: string;
  was_skipped: boolean;
  target_platform?: string;
  investigation_query?: string | null;
  investigation_display_label?: string;
}

export interface DashboardStats {
  investigations: number;
  findings: number;
  content_items: number;
  publishers: number;
  images: number;
  running: number;
}

export interface PlatformOption {
  id: string;
  label: string;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? `API ${res.status}`);
  }
  return res.json();
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? `API ${res.status}`);
  }
  return res.json();
}

async function del<T>(path: string): Promise<T> {
  const res = await fetch(path, { method: "DELETE" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? `API ${res.status}`);
  }
  return res.json();
}

export const api = {
  stats: () => get<DashboardStats>("/api/stats"),
  platforms: () => get<PlatformOption[]>("/api/meta/platforms"),
  running: () => get<{ running: boolean; active_id: string | null }>("/api/investigations/running"),
  startInvestigation: (body: {
    query?: string;
    location?: string;
    target_platform?: string;
    target_url?: string;
    location_radius_km?: number;
    max_items?: number;
    headless?: boolean;
  }) => post<{ investigation_id: string; status: string }>("/api/investigations", body),
  investigations: (limit = 25) =>
    get<{ total: number; items: Investigation[] }>(`/api/investigations?limit=${limit}`),
  investigation: (id: string) => get<Investigation>(`/api/investigations/${id}`),
  findings: (params?: { limit?: number; investigation?: string }) => {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.investigation) qs.set("investigation", params.investigation);
    return get<{ total: number; items: Finding[] }>(`/api/findings?${qs}`);
  },
  investigationFindings: (id: string) =>
    get<{ total: number; items: Finding[] }>(`/api/investigations/${id}/findings`),
  finding: (externalKey: string) => get<Record<string, unknown>>(`/api/findings/${externalKey}`),
  deleteInvestigation: (id: string) => del<{ ok: boolean }>(`/api/investigations/${id}`),
  deleteFinding: (findingId: number) => del<{ ok: boolean }>(`/api/findings/${findingId}`),
  deleteContentItem: (externalKey: string) =>
    del<{ ok: boolean; findings_removed: number }>(`/api/findings/content/${externalKey}`),
  pruneOutliers: (id: string, radiusKm?: number) =>
    post<{ pruned: number; removed: unknown[] }>(`/api/investigations/${id}/prune-outliers`, { radius_km: radiusKm }),
};

export function imageSrc(finding: Finding): string | null {
  if (finding.primary_image_path) {
    const parts = finding.primary_image_path.replace(/\\/g, "/").split("/images/");
    if (parts[1]) return `/api/images/${parts[1]}`;
  }
  if (finding.investigation_id && finding.external_key) {
    return `/api/images/${finding.investigation_id}/${finding.external_key}/01.jpg`;
  }
  return finding.primary_image_url ?? null;
}

export function attributeEntries(finding: Finding): [string, string][] {
  const skip = new Set([
    "title", "headline", "price", "price_text", "image_url", "source_url",
    "contact_method", "contact_detail", "publisher_name", "publisher_url",
    "content_type", "description", "location", "currency", "extra_attributes",
    "search_query", "search_location", "platform", "target_platform",
    "listing_status", "seller_joined_facebook", "matched_target", "location_validation",
  ]);
  const entries: [string, string][] = [];

  const add = (k: string, v: unknown) => {
    if (v == null || v === "" || skip.has(k)) return;
    if (typeof v === "object") return;
    entries.push([k, String(v)]);
  };

  add("location", finding.location);
  add("price", finding.price_text);
  add("content_type", finding.content_type);
  add("publisher", finding.publisher_name);

  for (const [k, v] of Object.entries(finding.attributes ?? {})) {
    if (k === "validated_distance_km") {
      add("distance_from_target", `${v} km`);
      continue;
    }
    add(k, v);
  }

  return entries;
}
