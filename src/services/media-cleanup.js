import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";

export function deleteInvestigationImages(investigationId) {
  const dir = path.join(config.rootDir, "data", "images", investigationId);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

export function deleteFindingImages(investigationId, externalKey) {
  if (!investigationId || !externalKey) return;
  const dir = path.join(config.rootDir, "data", "images", investigationId, externalKey);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}
