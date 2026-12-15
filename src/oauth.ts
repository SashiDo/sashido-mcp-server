import { appConfig } from "./config.js";
import type { TokenInfo } from "./client/sashido.js";

// Signing in from an application (Claude, ChatGPT, an editor) instead of
// pasting a token. This server is the "resource": it says where to sign in
// (the SashiDo API issues the tokens) and takes only tokens issued for it.
// A personal access token made by hand keeps working as before.

// What a client asks for when it starts a sign-in: reading. The person
// picks more on SashiDo's screen if they want the application to change
// things, and the token says what they picked.
export const FIRST_SCOPES = ["account:read", "apps:read", "env:read", "settings:read", "logs:read", "data:read"];

const ALL_SCOPES = FIRST_SCOPES.concat([
  "apps:create",
  "apps:write",
  "deploy",
  "env:write",
  "settings:write",
  "data:write",
  "support:write",
  "code:write",
]);

export const RESOURCE_METADATA_PATHS = ["/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource"];

/** What clients read to learn who issues tokens for this server (RFC 9728) */
export function resourceMetadata() {
  return {
    resource: appConfig.oauth.resource,
    authorization_servers: [appConfig.oauth.issuer],
    scopes_supported: ALL_SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: "SashiDo",
  };
}

/**
 * The WWW-Authenticate of a 401: where to sign in and what to ask for.
 * `invalid`: a token came and was refused (none came: nothing is wrong yet,
 * the client just has to sign in).
 */
export function challenge(invalid: boolean): string {
  const parts = [
    `resource_metadata="${appConfig.oauth.publicUrl}${RESOURCE_METADATA_PATHS[0]}"`,
    `scope="${FIRST_SCOPES.join(" ")}"`,
  ];
  if (invalid) {
    parts.unshift('error="invalid_token"');
  }
  return `Bearer ${parts.join(", ")}`;
}

/**
 * A token a person got by signing in from an application names the server
 * it was issued for: one issued for another server is not taken here. A
 * token made by hand names none.
 */
export function issuedForThisServer(info: TokenInfo): boolean {
  return !info.resource || info.resource === appConfig.oauth.resource;
}
