import { serve } from "@hono/node-server";
import app from "./routes.js";
import { config } from "../config.js";
import { getDatabase } from "../db/database.js";
import { pruneOrphanContentItems } from "../db/repositories/findings.js";

getDatabase();
const pruned = pruneOrphanContentItems();
if (pruned > 0) {
  console.log(`Pruned ${pruned} orphan content item(s)`);
}

serve({ fetch: app.fetch, port: config.apiPort }, () => {
  console.log(`API server running at http://localhost:${config.apiPort}`);
});
