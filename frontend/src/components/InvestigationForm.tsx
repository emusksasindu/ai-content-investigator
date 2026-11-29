import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api, type PlatformOption } from "../api/client";
import { Dropdown } from "./Dropdown";

const PLATFORM_HINTS: Record<string, string> = {
  facebook_marketplace: "Search listings by query & location",
  facebook_posts: "Search public posts",
  facebook_groups: "Search group content",
  custom_url: "Investigate any Facebook URL",
};

export function InvestigationForm() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const platforms = useQuery({ queryKey: ["platforms"], queryFn: api.platforms });
  const running = useQuery({ queryKey: ["running"], queryFn: api.running, refetchInterval: 3000 });

  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [platform, setPlatform] = useState("facebook_marketplace");
  const [targetUrl, setTargetUrl] = useState("");
  const [maxItems, setMaxItems] = useState("5");
  const [radiusKm, setRadiusKm] = useState(2);
  const [headless, setHeadless] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const start = useMutation({
    mutationFn: () =>
      api.startInvestigation({
        query,
        location: location || undefined,
        location_radius_km: location ? radiusKm : undefined,
        target_platform: platform,
        target_url: platform === "custom_url" ? targetUrl : undefined,
        max_items: Number(maxItems) || 0,
        headless,
      }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["investigations"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["running"] });
      navigate(`/investigations/${data.investigation_id}`);
    },
    onError: (err: Error) => setError(err.message),
  });

  const isRunning = running.data?.running || start.isPending;

  return (
    <div className="panel form-panel">
      <h2>Start investigation</h2>
      <p className="muted">Run the full pipeline from the dashboard — no terminal needed.</p>

      {isRunning && (
        <div className="alert alert-info">
          Investigation in progress{running.data?.active_id ? `: ${running.data.active_id}` : "…"}
        </div>
      )}

      <div className="form-grid">
        <Dropdown
          label="Platform"
          value={platform}
          disabled={isRunning}
          options={(platforms.data ?? []).map((p: PlatformOption) => ({
            value: p.id,
            label: p.label,
            description: PLATFORM_HINTS[p.id],
          }))}
          onChange={setPlatform}
        />

        <label>
          Search query
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. Toyota, iPhone, apartment…"
            disabled={isRunning}
          />
        </label>

        <label>
          Location (optional)
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Makola, Kiribathgoda"
            disabled={isRunning}
          />
        </label>

        {location.trim() && (
          <label>
            Search radius (km)
            <input
              type="number"
              min={0.5}
              max={25}
              step={0.5}
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
              disabled={isRunning}
            />
          </label>
        )}

        <label>
          Max items
          <input
            type="number"
            min={0}
            max={50}
            value={maxItems}
            onChange={(e) => setMaxItems(e.target.value)}
            onBlur={() => {
              if (maxItems.trim() === "") setMaxItems("0");
            }}
            disabled={isRunning}
          />
        </label>

        <div className="form-field">
          <span className="form-field-label">Browser mode</span>
          <div className="view-toggle" role="group" aria-label="Browser mode">
            <button
              type="button"
              className={headless ? "active" : ""}
              onClick={() => setHeadless(true)}
              disabled={isRunning}
              aria-pressed={headless}
            >
              Headless
            </button>
            <button
              type="button"
              className={!headless ? "active" : ""}
              onClick={() => setHeadless(false)}
              disabled={isRunning}
              aria-pressed={!headless}
            >
              Headed
            </button>
          </div>
          <span className="form-field-hint">
            {headless ? "Runs in the background (default)" : "Shows the browser window while investigating"}
          </span>
        </div>

        {platform === "custom_url" && (
          <label className="full-width">
            Target URL
            <input
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://www.facebook.com/…"
              disabled={isRunning}
            />
          </label>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <button
        className="btn-primary"
        disabled={isRunning || (platform === "custom_url" && !targetUrl)}
        onClick={() => { setError(null); start.mutate(); }}
      >
        {start.isPending ? "Starting…" : "Run investigation"}
      </button>
    </div>
  );
}
