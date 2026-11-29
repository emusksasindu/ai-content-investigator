/**
 * Location intelligence via OpenStreetMap Nominatim (no API key).
 * Validates listings against a strict radius from target area centers.
 */

const geocodeCache = new Map();
const NOMINATIM = "https://nominatim.openstreetmap.org/search";

export const DEFAULT_RADIUS_KM = 2;

function cacheKey(place, country) {
  return `${place}|${country}`.toLowerCase();
}

export function parseTargetAreas(locationText) {
  if (!locationText?.trim()) return [];
  return locationText
    .split(/[,;|/]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeToken(text) {
  return String(text)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenSet(text) {
  const stop = new Set(["sri", "lanka", "srilanka", "colombo", "the", "and", "for", "near", "sale", "house", "land"]);
  return new Set(
    normalizeToken(text)
      .split(" ")
      .filter((t) => t.length > 2 && !stop.has(t))
  );
}

function tokenOverlapScore(a, b) {
  const ta = tokenSet(a);
  const tb = tokenSet(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let hits = 0;
  for (const t of ta) {
    if (tb.has(t)) hits += 1;
    else {
      for (const u of tb) {
        if (u.includes(t) || t.includes(u)) hits += 0.5;
      }
    }
  }
  return hits / Math.max(ta.size, tb.size);
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function geocodeLocation(placeName, { country = "Sri Lanka" } = {}) {
  const query = placeName.includes(country) ? placeName : `${placeName}, ${country}`;
  const key = cacheKey(query, country);
  if (geocodeCache.has(key)) return geocodeCache.get(key);

  const url = new URL(NOMINATIM);
  url.searchParams.set("q", query);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "3");
  url.searchParams.set("countrycodes", "lk");

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "ContentInvestigator/2.0 (marketplace-research)",
        Accept: "application/json",
      },
    });
    if (!res.ok) {
      return { found: false, query, error: `Geocoder HTTP ${res.status}` };
    }
    const rows = await res.json();
    if (!rows?.length) {
      const miss = { found: false, query, candidates: [] };
      geocodeCache.set(key, miss);
      return miss;
    }
    const best = rows[0];
    const result = {
      found: true,
      query,
      display_name: best.display_name,
      lat: Number.parseFloat(best.lat),
      lon: Number.parseFloat(best.lon),
      type: best.type,
      importance: best.importance,
      candidates: rows.slice(0, 3).map((r) => ({
        display_name: r.display_name,
        lat: Number.parseFloat(r.lat),
        lon: Number.parseFloat(r.lon),
      })),
    };
    geocodeCache.set(key, result);
    return result;
  } catch (err) {
    return { found: false, query, error: err.message };
  }
}

export async function geocodeTargetAreas(locationText) {
  const areas = parseTargetAreas(locationText);
  const results = [];
  for (const area of areas) {
    results.push({ area, ...(await geocodeLocation(area)) });
  }
  return results;
}

function buildResult(base) {
  return {
    is_outlier: base.match === false && base.distance_km != null,
    ...base,
  };
}

/**
 * Strict radius validation — distance must be within radiusKm unless geocoding fails
 * and text strongly mentions a target area.
 */
export async function validateLocationMatch({
  listingLocation,
  targetLocation,
  title,
  description,
  radiusKm = DEFAULT_RADIUS_KM,
}) {
  const combinedText = [listingLocation, title, description].filter(Boolean).join(" | ");
  const effectiveRadius = Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : DEFAULT_RADIUS_KM;

  if (!targetLocation?.trim()) {
    return buildResult({
      match: true,
      confidence: "high",
      method: "no_target_location",
      reason: "Investigation has no location filter — all locations accepted.",
      listing_location: listingLocation ?? null,
      target_location: null,
      radius_km: effectiveRadius,
    });
  }

  if (!listingLocation?.trim() && !combinedText.trim()) {
    return buildResult({
      match: false,
      confidence: "high",
      method: "missing_listing_location",
      reason: "No location found on listing — cannot verify it is in the target area.",
      listing_location: null,
      target_location: targetLocation,
      radius_km: effectiveRadius,
      recommendation: "Skip this item or call extract_location_details on the open page.",
    });
  }

  const targets = parseTargetAreas(targetLocation);
  const textScores = targets.map((target) => ({
    target,
    text_score: tokenOverlapScore(combinedText, target),
  }));
  const bestText = textScores.reduce(
    (a, b) => (b.text_score > a.text_score ? b : a),
    { target: "", text_score: 0 }
  );

  const geoQuery = listingLocation?.trim() || combinedText.slice(0, 100);
  const listingGeo = await geocodeLocation(geoQuery);
  const targetGeos = await geocodeTargetAreas(targetLocation);

  let closest = { target: null, distance_km: Infinity, geo: null };
  for (const tg of targetGeos) {
    if (!tg.found) continue;
    const d = listingGeo.found
      ? haversineKm(listingGeo.lat, listingGeo.lon, tg.lat, tg.lon)
      : Infinity;
    if (d < closest.distance_km) {
      closest = { target: tg.area, distance_km: d, geo: tg };
    }
  }

  const distanceKm = closest.distance_km < Infinity
    ? Number(closest.distance_km.toFixed(2))
    : null;

  if (listingGeo.found && distanceKm != null) {
    const withinRadius = distanceKm <= effectiveRadius;
    return buildResult({
      match: withinRadius,
      confidence: withinRadius ? (distanceKm <= effectiveRadius / 2 ? "high" : "medium") : "high",
      method: "radius_check",
      reason: withinRadius
        ? `Within ${effectiveRadius} km radius (~${distanceKm} km from "${closest.target}").`
        : `Outlier — ~${distanceKm} km from "${closest.target}" (max allowed ${effectiveRadius} km).`,
      listing_location: listingLocation ?? geoQuery,
      listing_coordinates: { lat: listingGeo.lat, lon: listingGeo.lon, name: listingGeo.display_name },
      target_location: targetLocation,
      matched_target: withinRadius ? closest.target : null,
      nearest_target: closest.target,
      distance_km: distanceKm,
      validated_distance_km: distanceKm,
      radius_km: effectiveRadius,
      text_score: bestText.text_score,
      recommendation: withinRadius ? "OK to save." : "Skip — outside search radius.",
    });
  }

  if (bestText.text_score >= 0.65) {
    return buildResult({
      match: true,
      confidence: "low",
      method: "text_only_fallback",
      reason: `Could not geocode listing, but text strongly mentions "${bestText.target}".`,
      listing_location: listingLocation ?? null,
      target_location: targetLocation,
      matched_target: bestText.target,
      text_score: bestText.text_score,
      radius_km: effectiveRadius,
      geocode_warning: listingGeo.error ?? "Listing not found on map",
    });
  }

  return buildResult({
    match: false,
    confidence: "medium",
    method: "outlier",
    reason: listingGeo.found
      ? `Could not measure distance to target areas.`
      : `Could not verify "${geoQuery}" is within ${effectiveRadius} km of "${targetLocation}".`,
    listing_location: listingLocation ?? null,
    target_location: targetLocation,
    text_score: bestText.text_score,
    radius_km: effectiveRadius,
    recommendation: "Skip — location not verified inside radius.",
  });
}
