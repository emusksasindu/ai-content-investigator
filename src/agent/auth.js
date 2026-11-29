import { Cursor, AuthenticationError } from "@cursor/sdk";
import { buildAgentOptions } from "../config.js";

/**
 * Ensure the Cursor SDK has credentials.
 *
 * The SDK does NOT reuse Cursor CLI / desktop app login.
 * Resolution order: CURSOR_API_KEY env → ~/.cursor/sdk/auth.json (from cursor-login).
 */
export async function ensureSdkAuth() {
  const status = await Cursor.auth.status();

  if (status.status === "logged-in") {
    return status;
  }

  throw new AuthenticationError(
    "Cursor SDK is not authenticated.\n\n" +
      "Note: Cursor CLI login and @cursor/sdk use separate credential stores.\n" +
      "The CLI does not pass its session to Node.js programs.\n\n" +
      "Fix (pick one):\n" +
      "  1. npm run cursor-login     # one-time browser login, saved to ~/.cursor/sdk/auth.json\n" +
      "  2. Set CURSOR_API_KEY in .env  # optional manual key from cursor.com/dashboard/integrations"
  );
}

export async function runCursorLogin() {
  console.log("Opening Cursor login in your browser...");
  console.log("(This mints an SDK API key — separate from `cursor agent` CLI auth.)\n");

  const result = await Cursor.auth.login({
    apiKeyName: "marketplace-investigator",
  });

  console.log(`Logged in${result.email ? ` as ${result.email}` : ""}.`);
  console.log(`SDK credentials saved to ~/.cursor/sdk/auth.json`);
  if (result.apiKeyExpiresAtMs) {
    console.log(`Key expires: ${new Date(result.apiKeyExpiresAtMs).toLocaleString()}`);
  }
  return result;
}

export async function showCursorAuthStatus() {
  const status = await Cursor.auth.status();
  if (status.status === "logged-out") {
    console.log("SDK auth: logged out");
    console.log("Run: npm run cursor-login");
    return status;
  }

  console.log("SDK auth: logged in");
  if (status.email) console.log(`Account: ${status.email}`);
  if (status.apiKeyExpiresAtMs) {
    console.log(`Key expires: ${new Date(status.apiKeyExpiresAtMs).toLocaleString()}`);
  }
  return status;
}

export { buildAgentOptions };
