/**
 * Baseline attributes the agent must try to extract.
 * Additional keys discovered on the page should be added to attributes_json.
 */
export const BASELINE_ATTRIBUTES = {
  title: "Human-readable title or headline (never use raw numeric IDs)",
  headline: "Short display name for cards",
  price: "Price as shown on page",
  currency: "Currency code or symbol",
  location: "Geographic location if shown",
  description: "Full description or post body",
  category: "Product or content category",
  condition: "Item condition when applicable",
  posted_at: "When posted/published if visible",
  publisher_name: "Seller, author, or page name",
  publisher_url: "Profile or page URL",
  contact_method: "message | phone | email | other",
  contact_detail: "Contact information",
  image_url: "Primary image URL",
  content_type: "marketplace_listing | post | product | property | vehicle | other",
};

export const TARGET_PLATFORMS = {
  facebook_marketplace: {
    label: "Facebook Marketplace",
    defaultUrl: "https://www.facebook.com/marketplace/",
    searchPath: (query, location) => {
      const params = new URLSearchParams();
      if (query) params.set("query", query);
      if (location) params.set("location", location);
      const base = "https://www.facebook.com/marketplace/search";
      const qs = params.toString();
      return qs ? `${base}/?${qs}` : "https://www.facebook.com/marketplace/";
    },
  },
  facebook_posts: {
    label: "Facebook Posts",
    defaultUrl: "https://www.facebook.com/",
    searchPath: (query) => {
      if (!query) return "https://www.facebook.com/";
      return `https://www.facebook.com/search/posts/?q=${encodeURIComponent(query)}`;
    },
  },
  facebook_groups: {
    label: "Facebook Groups",
    defaultUrl: "https://www.facebook.com/groups/feed/",
    searchPath: (query) => {
      if (!query) return "https://www.facebook.com/groups/feed/";
      return `https://www.facebook.com/groups/search/?q=${encodeURIComponent(query)}`;
    },
  },
  custom_url: {
    label: "Custom URL",
    defaultUrl: null,
    searchPath: (_query, _location, targetUrl) => targetUrl ?? "https://www.facebook.com/",
  },
};

export function baselineAttributesPrompt() {
  const lines = Object.entries(BASELINE_ATTRIBUTES).map(
    ([key, desc]) => `- ${key}: ${desc}`
  );
  return lines.join("\n");
}
