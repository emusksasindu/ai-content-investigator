import path from "node:path";
import { config } from "../config.js";
import { saveFindingMedia } from "../db/repositories/findings.js";

export function imagePathFor(investigationId, externalKey, sortOrder = 0) {
  const filename = `${String(sortOrder + 1).padStart(2, "0")}.jpg`;
  return path.join(config.rootDir, "data", "images", investigationId, externalKey, filename);
}

export function imageUrlPath(investigationId, externalKey, sortOrder = 0) {
  const filename = `${String(sortOrder + 1).padStart(2, "0")}.jpg`;
  return `/api/images/${investigationId}/${externalKey}/${filename}`;
}

export async function downloadFindingImage({
  browser,
  investigationId,
  contentItemId,
  externalKey,
  sourceUrl,
  sortOrder = 0,
}) {
  if (!sourceUrl) return null;

  const localPath = imagePathFor(investigationId, externalKey, sortOrder);
  const fs = await import("node:fs");
  fs.mkdirSync(path.dirname(localPath), { recursive: true });

  const relativePath = path.relative(config.rootDir, localPath).replace(/\\/g, "/");

  if (fs.existsSync(localPath) && fs.statSync(localPath).size > 500) {
    saveFindingMedia({ contentItemId, investigationId, sourceUrl, localPath: relativePath, sortOrder });
    return localPath;
  }

  const page = browser.ensurePage();
  const referer = page.url();

  try {
    const response = await page.request.get(sourceUrl, {
      headers: {
        Referer: referer,
        Accept: "image/*,*/*",
      },
      timeout: 30000,
    });
    if (!response.ok()) {
      saveFindingMedia({ contentItemId, investigationId, sourceUrl, localPath: null, sortOrder });
      return null;
    }
    const body = await response.body();
    if (!body?.length || body.length < 500) {
      saveFindingMedia({ contentItemId, investigationId, sourceUrl, localPath: null, sortOrder });
      return null;
    }
    fs.writeFileSync(localPath, body);
    saveFindingMedia({ contentItemId, investigationId, sourceUrl, localPath: relativePath, sortOrder });
    return localPath;
  } catch {
    saveFindingMedia({ contentItemId, investigationId, sourceUrl, localPath: null, sortOrder });
    return null;
  }
}

export async function ensureFindingImage({ browser, investigationId, contentItemId, externalKey, sourceUrl }) {
  let url = sourceUrl;
  if (!url) {
    url = await browser.extractPrimaryImageUrl();
  }
  if (!url) return { downloaded: false, source_url: null };

  const local = await downloadFindingImage({
    browser,
    investigationId,
    contentItemId,
    externalKey,
    sourceUrl: url,
  });
  return { downloaded: Boolean(local), source_url: url, local_path: local };
}
