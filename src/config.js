import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

dotenv.config();

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export const config = {
  rootDir,
  /** Optional — SDK also reads ~/.cursor/sdk/auth.json from `npm run cursor-login` */
  apiKey: process.env.CURSOR_API_KEY,
  model: process.env.CURSOR_MODEL ?? "composer-2.5",
  headless: process.env.HEADLESS !== "false",
  maxListings: Number.parseInt(process.env.MAX_LISTINGS ?? "10", 10) || 10,
  databasePath: path.resolve(
    rootDir,
    process.env.DATABASE_PATH ?? "./data/marketplace.db"
  ),
  browserProfileDir: path.resolve(rootDir, ".browser-profile"),
  snapshotMaxChars: Number.parseInt(process.env.SNAPSHOT_MAX_CHARS ?? "3500", 10) || 3500,
  apiPort: Number.parseInt(process.env.API_PORT ?? "3001", 10) || 3001,
  webPort: Number.parseInt(process.env.WEB_PORT ?? "5173", 10) || 5173,
  defaultLocationRadiusKm: Number.parseFloat(process.env.LOCATION_RADIUS_KM ?? "2") || 2,
};

/** Agent options — omit apiKey when unset so SDK uses stored login. */
export function buildAgentOptions(extra = {}) {
  const options = {
    model: { id: config.model },
    ...extra,
  };
  if (config.apiKey) {
    options.apiKey = config.apiKey;
  }
  return options;
}
