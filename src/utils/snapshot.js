import { config } from "../config.js";

const NOISE_PATTERNS = [
  /^cookie/i,
  /^log in/i,
  /^sign up/i,
  /^create new account/i,
  /^notifications/i,
  /^menu$/i,
];

function isNoise(text) {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 2) return true;
  return NOISE_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function truncate(text, maxChars) {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n...[truncated ${text.length - maxChars} chars]`;
}

/**
 * Build a compact, token-efficient page summary for the agent.
 */
export async function buildPageSnapshot(page, { maxChars = config.snapshotMaxChars } = {}) {
  const data = await page.evaluate(() => {
    const lines = [];
    const links = [];
    const buttons = [];

    const title = document.title;
    const url = location.href;

    const pushLine = (prefix, text) => {
      const value = text?.replace(/\s+/g, " ").trim();
      if (value) lines.push(`${prefix}${value}`);
    };

    document.querySelectorAll("h1, h2, h3, [role='heading']").forEach((el, i) => {
      if (i < 12) pushLine("H: ", el.textContent);
    });

    document.querySelectorAll("span, div, p").forEach((el) => {
      const text = el.textContent?.replace(/\s+/g, " ").trim();
      if (!text || text.length > 180) return;
      if (el.children.length > 2) return;
      if (/^\$|Rs\.|LKR|USD|€|£/.test(text) || /\d{4}/.test(text)) {
        pushLine("• ", text);
      }
    });

    document.querySelectorAll("a[href]").forEach((a, i) => {
      if (i >= 30) return;
      const text = a.textContent?.replace(/\s+/g, " ").trim();
      const href = a.getAttribute("href");
      if (!href || !text || text.length > 120) return;
      if (href.includes("/marketplace/item/") || text.length < 80) {
        links.push({ text, href });
      }
    });

    document.querySelectorAll("button, [role='button']").forEach((btn, i) => {
      if (i >= 15) return;
      const text = btn.textContent?.replace(/\s+/g, " ").trim();
      if (text && text.length < 80) buttons.push(text);
    });

    return { title, url, lines: [...new Set(lines)].slice(0, 40), links, buttons: [...new Set(buttons)] };
  });

  const filteredLines = data.lines.filter((line) => !isNoise(line.replace(/^[H•]: /, "")));
  const parts = [
    `URL: ${data.url}`,
    `Title: ${data.title}`,
    "",
    "Visible text:",
    ...filteredLines.map((line) => `- ${line}`),
  ];

  if (data.links.length) {
    parts.push("", "Links:");
    for (const link of data.links.slice(0, 20)) {
      parts.push(`- [${link.text}] ${link.href}`);
    }
  }

  if (data.buttons.length) {
    parts.push("", "Buttons:", ...data.buttons.map((b) => `- ${b}`));
  }

  return truncate(parts.join("\n"), maxChars);
}
