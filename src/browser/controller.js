import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { config } from "../config.js";
import { TARGET_PLATFORMS } from "../domain/attributes.js";
import { buildPageSnapshot } from "../utils/snapshot.js";

export class BrowserController {
  constructor({ headless = config.headless } = {}) {
    this.headless = headless;
    this.context = null;
    this.page = null;
    this.lastItems = [];
  }

  async launch() {
    fs.mkdirSync(config.browserProfileDir, { recursive: true });
    this.context = await chromium.launchPersistentContext(config.browserProfileDir, {
      headless: this.headless,
      viewport: { width: 1366, height: 900 },
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      locale: "en-US",
      args: ["--disable-blink-features=AutomationControlled"],
    });
    this.page = this.context.pages()[0] ?? (await this.context.newPage());
    return this.page;
  }

  async close() {
    if (this.context) {
      await this.context.close();
      this.context = null;
      this.page = null;
    }
  }

  ensurePage() {
    if (!this.page) throw new Error("Browser not launched");
    return this.page;
  }

  async navigate(url) {
    const page = this.ensurePage();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(2000);
    return { url: page.url(), title: await page.title() };
  }

  async snapshot() {
    return buildPageSnapshot(this.ensurePage());
  }

  async click({ text, selector }) {
    const page = this.ensurePage();
    if (selector) await page.click(selector, { timeout: 10000 });
    else if (text) await page.getByText(text, { exact: false }).first().click({ timeout: 10000 });
    else throw new Error("Provide text or selector");
    await page.waitForTimeout(1500);
    return { clicked: text ?? selector, url: page.url() };
  }

  async scroll({ direction = "down", amount = 800 } = {}) {
    const page = this.ensurePage();
    await page.mouse.wheel(0, direction === "up" ? -amount : amount);
    await page.waitForTimeout(1200);
    return { direction, amount, url: page.url() };
  }

  buildSearchUrl({ platform = "facebook_marketplace", query, location, targetUrl }) {
    const def = TARGET_PLATFORMS[platform] ?? TARGET_PLATFORMS.custom_url;
    return def.searchPath(query, location, targetUrl);
  }

  async searchContent({ platform, query, location, targetUrl }) {
    const url = this.buildSearchUrl({ platform, query, location, targetUrl });
    const nav = await this.navigate(url);
    return { ...nav, search_url: url, platform };
  }

  async extractFeedItems() {
    const page = this.ensurePage();
    const items = await page.evaluate(() => {
      const results = [];
      const seen = new Set();

      const add = (anchor, type) => {
        const href = anchor.href?.split("?")[0];
        if (!href || seen.has(href)) return;
        seen.add(href);

        const container = anchor.closest("div") ?? anchor;
        const text = container.innerText?.replace(/\s+/g, " ").trim() ?? "";
        const lines = text.split(" · ").map((s) => s.trim()).filter(Boolean);
        const img = container.querySelector("img");

        let title = null;
        let price = null;
        let location = null;
        for (const line of lines) {
          if (!price && /(\$|Rs\.?|LKR|USD|€|£)\s?[\d,.]+/i.test(line)) price = line;
          else if (!title && line.length > 3 && line.length < 120) title = line;
          else if (!location && /,/.test(line)) location = line;
        }

        const mp = href.match(/\/marketplace\/item\/(\d+)/);
        results.push({
          item_id: mp?.[1] ?? null,
          content_type: type,
          title: title ?? lines[0] ?? null,
          price,
          location,
          source_url: href,
          image_url: img?.src ?? null,
        });
      };

      document.querySelectorAll('a[href*="/marketplace/item/"]').forEach((a) => add(a, "marketplace_listing"));
      document.querySelectorAll('a[href*="/posts/"], a[href*="/permalink/"]').forEach((a) => add(a, "post"));
      document.querySelectorAll('a[role="link"][href*="facebook.com"]').forEach((a) => {
        const h = a.href;
        if (h.includes("/marketplace/") || h.includes("/posts/") || h.includes("/permalink/")) return;
        if (h.includes("/photo") || h.includes("/videos/")) add(a, "post");
      });

      return results;
    });

    this.lastItems = items;
    return {
      count: items.length,
      items: items.slice(0, 40).map((item, index) => ({ index, ...item })),
    };
  }

  async openItem({ index, url }) {
    const page = this.ensurePage();
    let targetUrl = url;
    if (index !== undefined && index !== null) {
      const item = this.lastItems[index];
      if (!item) throw new Error(`No item at index ${index}. Run extract_feed_items first.`);
      targetUrl = item.source_url;
    }
    if (!targetUrl) throw new Error("Provide index or url");
    await this.navigate(targetUrl);
    return { url: page.url() };
  }

  async extractItemDetail() {
    const page = this.ensurePage();
    const url = page.url().split("?")[0];

    const detail = await page.evaluate(() => {
      const pick = (selectors) => {
        for (const s of selectors) {
          const t = document.querySelector(s)?.textContent?.replace(/\s+/g, " ").trim();
          if (t) return t;
        }
        return null;
      };

      const h1 = pick(["h1", "[role='heading']"]);
      const title = h1 && !/^notifications$/i.test(h1) ? h1 : null;
      const spans = [...document.querySelectorAll("span")];
      let price = pick(["[data-testid='marketplace-pdp-price']"]);
      if (!price) {
        for (const s of spans) {
          const t = s.textContent?.replace(/\s+/g, " ").trim();
          if (t && /(\$|Rs\.?|LKR|USD|€|£)\s?[\d,.]+/i.test(t) && t.length < 40) { price = t; break; }
        }
      }

      const description = pick([
        "[data-testid='marketplace-pdp-description']",
        "[data-ad-preview='message']",
        "div[data-ad-comet-preview='message']",
      ]);

      const locationText = pick(["[data-testid='marketplace-pdp-location']"]);
      const pubLink = document.querySelector(
        'a[href*="/marketplace/profile/"], a[href*="/profile.php"], a[href*="/user/"]'
      );
      const image = document.querySelector(
        "img[src*='scontent'], img[src*='fbcdn'], img[data-visualcompletion='media-vc-image']"
      );

      const pageUrl = window.location.href.split("?")[0];
      const mp = pageUrl.match(/\/marketplace\/item\/(\d+)/);
      const content_type = mp ? "marketplace_listing" : (pageUrl.includes("/posts/") ? "post" : "other");

      const extra = {};
      document.querySelectorAll("span, li").forEach((el) => {
        const t = el.textContent?.replace(/\s+/g, " ").trim();
        if (!t || t.length > 80 || t.length < 3) return;
        if (/^(year|mileage|condition|category|brand|model|size|color|fuel|transmission)/i.test(t)) {
          const [k, ...rest] = t.split(/:\s*/);
          if (rest.length) extra[k.toLowerCase().replace(/\s+/g, "_")] = rest.join(": ");
        }
      });

      const body = document.body.innerText ?? "";
      const phone = body.match(/(?:\+?\d[\d\s().-]{7,}\d)/);
      const email = body.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);

      let contact_method = "message";
      let contact_detail = pubLink?.textContent?.trim() ?? null;
      if (phone) { contact_method = "phone"; contact_detail = phone[0].trim(); }
      else if (email) { contact_method = "email"; contact_detail = email[0].trim(); }

      return {
        title,
        price,
        description,
        location: locationText,
        publisher_name: pubLink?.textContent?.replace(/\s+/g, " ").trim() ?? null,
        publisher_url: pubLink?.href ?? null,
        image_url: image?.src ?? null,
        contact_method,
        contact_detail,
        content_type,
        item_id: mp?.[1] ?? null,
        extra_attributes: extra,
      };
    });

    const headline = detail.title || detail.description?.slice(0, 80) || "Content item";
    const currency = detail.price?.match(/(LKR|USD|Rs\.?|€|£|\$)/i)?.[0] ?? null;
    const price_numeric = detail.price
      ? Number.parseFloat(detail.price.replace(/[^\d.]/g, "")) || null
      : null;

    return {
      ...detail,
      headline,
      source_url: url,
      currency,
      price_numeric,
      attributes: detail.extra_attributes ?? {},
    };
  }

  async extractPrimaryImageUrl() {
    const page = this.ensurePage();
    return page.evaluate(() => {
      const candidates = [...document.querySelectorAll(
        "img[src*='scontent'], img[src*='fbcdn'], img[data-visualcompletion='media-vc-image']"
      )]
        .map((img) => ({
          src: img.src,
          area: (img.naturalWidth || img.width || 0) * (img.naturalHeight || img.height || 0),
          w: img.getBoundingClientRect().width,
        }))
        .filter((x) => x.src && x.w >= 80 && x.area >= 10000)
        .sort((a, b) => b.area - a.area);
      return candidates[0]?.src ?? null;
    });
  }

  async extractLocationDetails() {
    const page = this.ensurePage();
    const url = page.url().split("?")[0];

    const data = await page.evaluate(() => {
      const pickAll = (selectors) => {
        const values = [];
        for (const s of selectors) {
          document.querySelectorAll(s).forEach((el) => {
            const t = el.textContent?.replace(/\s+/g, " ").trim();
            if (t && t.length < 200) values.push(t);
          });
        }
        return [...new Set(values)];
      };

      const primary = document.querySelector("[data-testid='marketplace-pdp-location']")?.textContent
        ?.replace(/\s+/g, " ")
        .trim() ?? null;

      const mapLinks = [...document.querySelectorAll('a[href*="maps"], a[href*="google.com/maps"]')]
        .map((a) => ({ href: a.href, label: a.textContent?.trim() ?? null }));

      const locationSpans = pickAll([
        "[data-testid='marketplace-pdp-location']",
        "a[href*='maps']",
        "span[dir='auto']",
      ]).filter((t) =>
        /colombo|gampaha|kandy|negombo|kelaniya|kaduwela|homagama|maharagama|kiribathgoda|makola|srilanka|sri lanka|,/i.test(t)
        || (t.length < 60 && /[A-Za-z]/.test(t) && /\d{4,5}/.test(t) === false && t.split(" ").length <= 6)
      ).slice(0, 12);

      const body = document.body.innerText ?? "";
      const areaMentions = [];
      const areaPattern = /\b(?:Colombo \d{1,2}|Gampaha|Kelaniya|Kaduwela|Homagama|Maharagama|Kiribathgoda|Makola|Maligawatta|Naranwala|Dehiwala|Moratuwa|Ratmalana)\b/gi;
      let m;
      while ((m = areaPattern.exec(body)) !== null) {
        areaMentions.push(m[0]);
      }

      const title = document.querySelector("h1")?.textContent?.replace(/\s+/g, " ").trim() ?? null;

      return {
        primary_location: primary,
        location_candidates: locationSpans,
        map_links: mapLinks,
        area_mentions_in_body: [...new Set(areaMentions)].slice(0, 10),
        title_location_hint: title,
        page_url: window.location.href.split("?")[0],
      };
    });

    const bestLocation =
      data.primary_location
      ?? data.location_candidates.find((c) => c.length < 80)
      ?? data.area_mentions_in_body[0]
      ?? null;

    return {
      ...data,
      source_url: url,
      resolved_location: bestLocation,
      extraction_notes:
        "Use resolved_location for validate_location_match. area_mentions_in_body may include places mentioned in description.",
    };
  }

  async waitForLogin() {
    await this.navigate("https://www.facebook.com/");
    return {
      message: "Log into Facebook, then press Enter when ready.",
      url: this.ensurePage().url(),
    };
  }
}
