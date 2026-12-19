import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";

/**
 * What each tool needs and does. A tool is registered only when the access
 * token has its scope, it isn't a change in read-only mode, its group is
 * enabled, and (for local-only tools) the server runs locally over stdio.
 * The API enforces the same scopes; this keeps clients from seeing tools
 * that would only fail.
 */
export type Scope =
  | "account:read"
  | "apps:read"
  | "apps:create"
  | "apps:write"
  | "support:write"
  | "deploy"
  | "code:write"
  | "support:write"
  | "env:read"
  | "env:write"
  | "settings:read"
  | "settings:write"
  | "logs:read"
  | "data:read"
  | "data:write";

/** read: no changes; write: changes; destructive: deletes or overwrites */
export type ToolKind = "read" | "write" | "destructive";

export interface ToolPolicy {
  scope: Scope;
  kind: ToolKind;
  /** Reads local files or fetches URLs: only on the user's own machine */
  localOnly?: boolean;
  /** Needs a token for all apps: one limited to some can't, e.g., add apps */
  allApps?: boolean;
  /** A second scope the tool needs as well */
  also?: Scope;
  /**
   * Every connection has it, whatever its token may do, read-only or not,
   * whichever groups it chose: telling SashiDo what went wrong must never
   * be the thing a token cannot do (the owner, 2026-12-15)
   */
  always?: boolean;
}

const read = (scope: Scope): ToolPolicy => ({ scope, kind: "read" });
const write = (scope: Scope): ToolPolicy => ({ scope, kind: "write" });
const destructive = (scope: Scope): ToolPolicy => ({
  scope,
  kind: "destructive",
});

export const TOOL_POLICY: Record<string, ToolPolicy> = {
  // apps
  list_apps: read("account:read"),
  // audit log: the account's activity
  get_audit_log: read("account:read"),
  get_app: read("account:read"),
  // apps:create, or apps:write that includes it. Not on a connection its
  // user narrowed to some apps (the apps option): that is a wish to stay in them.
  create_app: { ...write("apps:create"), allApps: true },
  update_app_name: write("apps:write"),
  // a request to SashiDo support in the person's name, after their yes; about an app or none
  contact_support: write("support:write"),
  // what the person thinks, passed on to the team: not a ticket, no answer promised
  send_feedback: { ...write("apps:read"), always: true },
  // where and how something is done in the Dashboard: the guides that come with the server
  dashboard_guide: read("account:read"),
  // builds and deployments
  list_builds: read("apps:read"),
  get_build_log: read("apps:read"),
  trigger_build: write("deploy"),
  cancel_build: write("deploy"),
  deploy_app: write("deploy"),
  cancel_deployment: write("deploy"),
  get_deployment_info: read("apps:read"),
  // the code draft: server code and a website without the repository
  get_code_status: read("apps:read"),
  read_code_file: read("apps:read"),
  wait_for_code: read("apps:read"),
  // server code can do anything with the app's data, so it has its own scope
  write_code_file: write("code:write"),
  edit_code_file: write("code:write"),
  apply_code: write("code:write"),
  // reads the person's disk, so only where the server runs on their machine
  write_code_from_path: { ...write("code:write"), localOnly: true },
  add_package: write("code:write"),
  // runs the app's own code in its container, as apply does
  test_code: write("code:write"),
  delete_code_file: destructive("code:write"),
  discard_code: destructive("code:write"),
  update_code_settings: write("code:write"),
  restart_app: write("deploy"),
  // a publish is a commit and the build and deployment that follow it
  publish_code: { ...write("code:write"), also: "deploy" },
  // infrastructure: what runs an app, versions
  get_app_infrastructure: read("account:read"),
  wait_for_deployment: read("apps:read"),
  list_parse_server_versions: read("apps:read"),
  // a new major version can break cloud code and clients
  change_parse_server_version: destructive("apps:write"),
  // engines, scale and health
  list_engines: read("apps:read"),
  set_engine: write("apps:write"),
  scale_app: write("apps:write"),
  set_high_availability: write("apps:write"),
  check_app_health: read("apps:read"),
  // what the containers print and what a build changed: logs and code (the API asks for apps:read and data:read too)
  get_server_report: { ...read("logs:read"), also: "data:read" },
  // CPU, memory, event loop lag and restarts over time, with what stands out
  get_process_metrics: read("apps:read"),
  // requests, traffic, database and file storage by day
  get_app_metrics: read("apps:read"),
  // environment variables
  list_env_vars: read("env:read"),
  set_env_var: write("env:write"),
  delete_env_var: destructive("env:write"),
  // App Settings: login methods, email, push, Live Queries, custom domain
  get_app_settings: read("settings:read"),
  update_app_settings: write("settings:write"),
  // saved views of the Data browser: they only read the app's data
  list_views: read("apps:read"),
  save_view: write("data:write"),
  update_view: write("data:write"),
  delete_view: destructive("data:write"),
  list_field_types: read("apps:read"),
  set_field_type: write("data:write"),
  // indexes of a class of the app's database: looking and checking only
  // read; making one is asked for (the API queues it, and the person agrees
  // first unless they turned that off)
  list_indexes: read("apps:read"),
  check_index: read("apps:read"),
  create_index: write("data:write"),
  delete_index: destructive("data:write"),
  get_custom_domain: read("settings:read"),
  set_custom_domain: write("settings:write"),
  remove_custom_domain: destructive("settings:write"),
  // classes (schema)
  list_classes: read("data:read"),
  generate_types: read("data:read"),
  // advisor: checks and upgrade plans, read only
  get_app_advice: read("data:read"),
  plan_parse_server_upgrade: read("data:read"),
  get_class: read("data:read"),
  get_class_permissions: read("data:read"),
  create_class: write("data:write"),
  list_class_templates: read("apps:read"),
  create_class_from_template: write("data:write"),
  add_field: write("data:write"),
  update_class_permissions: write("data:write"),
  delete_field: destructive("data:write"),
  delete_class: destructive("data:write"),
  // objects
  query_objects: read("data:read"),
  get_object: read("data:read"),
  create_object: write("data:write"),
  create_objects: write("data:write"),
  // the app's memory: what whoever works on it next should know. Writing
  // it is for a token that may change the app (the API checks which).
  get_app_memory: read("apps:read"),
  remember: write("apps:read"),
  revise_memory: write("apps:read"),
  // the dashboards of an app: what its people asked to watch. Making and
  // changing one is for a token that may change the app (the API checks
  // which); linking a TV is never for a token.
  list_boards: read("apps:read"),
  get_board: read("apps:read"),
  save_board: write("apps:read"),
  arrange_boards: write("apps:read"),
  delete_board: write("apps:read"),
  // asking the person: for an app, or for a secret only they type. Asking
  // changes nothing by itself, so it is there in read-only mode too.
  request_app_access: read("apps:read"),
  request_secret: read("apps:read"),
  get_request: read("apps:read"),
  // roles: who is in which group; changing one changes what people may do
  list_roles: read("data:read"),
  list_role_members: read("data:read"),
  create_role: write("data:write"),
  add_user_to_role: write("data:write"),
  remove_user_from_role: destructive("data:write"),
  update_object: write("data:write"),
  delete_object: destructive("data:write"),
  // files
  upload_file: write("data:write"),
  upload_file_from_url: { ...write("data:write"), localOnly: true },
  upload_file_from_path: { ...write("data:write"), localOnly: true },
  // cloud code
  call_cloud_function: write("data:write"),
  list_cloud_files: read("data:read"),
  read_cloud_code: read("data:read"),
  // push
  send_push: write("data:write"),
  send_push_to_channels: write("data:write"),
  get_push_status: read("data:read"),
  // push drafts: the assistant writes, the person sends from the dashboard.
  // The API reads drafts with apps:read and writes them with data:write,
  // the scope that can send a push.
  draft_push: write("data:write"),
  list_push_drafts: read("apps:read"),
  get_push_draft: read("apps:read"),
  update_push_draft: write("data:write"),
  // marks a draft discarded, for good; only one this token wrote
  discard_push_draft: destructive("data:write"),
  list_audiences: read("data:read"),
  list_available_devices: read("data:read"),
  create_audience: write("data:write"),
  delete_audience: destructive("data:write"),
  // jobs
  list_available_jobs: read("data:read"),
  list_scheduled_jobs: read("data:read"),
  get_job_status: read("data:read"),
  schedule_job: write("data:write"),
  run_job: write("data:write"),
  delete_job: destructive("data:write"),
  // logs
  get_logs: read("logs:read"),
  get_error_logs: read("logs:read"),
  // webhooks
  list_function_webhooks: read("data:read"),
  get_function_webhook: read("data:read"),
  create_function_webhook: write("data:write"),
  update_function_webhook: write("data:write"),
  delete_function_webhook: destructive("data:write"),
  list_trigger_webhooks: read("data:read"),
  get_trigger_webhook: read("data:read"),
  create_trigger_webhook: write("data:write"),
  update_trigger_webhook: write("data:write"),
  delete_trigger_webhook: destructive("data:write"),
};

/** Tool groups for the `features` option: the folders under src/tools */
export type ToolGroup = string;

/** Every scope a tool needs: what a token with all permissions has */
// a wider scope that includes a narrower one, as the API has it
const INCLUDED_IN: Record<string, string> = { "apps:create": "apps:write" };

export function hasScope(granted: string[], scope: string): boolean {
  const wider = INCLUDED_IN[scope];
  return granted.indexOf(scope) !== -1 || (!!wider && granted.indexOf(wider) !== -1);
}

export function allScopes(): Scope[] {
  // with the wider scopes that are no tool's own any more
  return Array.from(new Set(Object.keys(TOOL_POLICY).map((name) => TOOL_POLICY[name]!.scope).concat(Object.values(INCLUDED_IN) as Scope[])));
}

export interface Access {
  /** Scopes of the access token */
  scopes: string[];
  /** null: every app the token may use */
  appIds: string[] | null;
  /** The connection's own apps option narrowed it, beyond what the token allows */
  narrowedToApps?: boolean;
  /** Register only tools that change nothing */
  readOnly: boolean;
  /** null: every group */
  groups: ToolGroup[] | null;
  /** stdio: local files and URLs may be read */
  local: boolean;
}

export function isToolAllowed(
  name: string,
  group: ToolGroup,
  access: Access,
): boolean {
  const policy = TOOL_POLICY[name];
  if (!policy) {
    // every tool must be listed above; failing closed keeps a forgotten
    // tool from being exposed with unknown access
    return false;
  }
  if (policy.always) {
    return true;
  }
  if (!hasScope(access.scopes, policy.scope)) {
    return false;
  }
  if (policy.also && access.scopes.indexOf(policy.also) === -1) {
    return false;
  }
  if (access.readOnly && policy.kind !== "read") {
    return false;
  }
  if (policy.localOnly && !access.local) {
    return false;
  }
  // A token's own list of apps does not stop it: the API lets such a token
  // create an app and adds the app to its list.
  if (policy.allApps && access.narrowedToApps) {
    return false;
  }
  if (access.groups && access.groups.indexOf(group) === -1) {
    return false;
  }
  return true;
}

// words that keep their own spelling in a title
const TITLE_WORDS: Record<string, string> = { env: "environment", var: "variable", vars: "variables", acl: "ACL", clp: "CLP", url: "URL", ha: "high availability", id: "ID", mcp: "MCP", api: "API", ios: "iOS", graphql: "GraphQL" };

/** "get_app_advice" as "Get app advice" */
export function titleOf(name: string): string {
  const words = name.split("_").map((w) => TITLE_WORDS[w] ?? w);
  const text = words.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** MCP annotations, so clients can ask before changes and deletions */
export function annotationsFor(name: string): ToolAnnotations {
  const policy = TOOL_POLICY[name];
  if (!policy) {
    throw new Error(`Tool ${name} has no access policy`);
  }
  return {
    // a name a person can read: the directories of Claude and ChatGPT ask for one on every tool
    title: titleOf(name),
    readOnlyHint: policy.kind === "read",
    destructiveHint: policy.kind === "destructive",
    // these act on SashiDo, not on an open-ended world
    openWorldHint: false,
  };
}

/**
 * Options a client adds to the MCP URL (or env vars locally). They can only
 * narrow what the token allows: ?read_only=true&apps=id1,id2&features=objects,logs
 */
export function narrowAccess(
  base: Access,
  options: { readOnly?: string; apps?: string; features?: string },
): Access {
  const list = (value?: string) =>
    value
      ? value
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean)
      : null;

  const apps = list(options.apps);
  let appIds = base.appIds;
  if (apps) {
    appIds = base.appIds ? apps.filter((id) => base.appIds!.indexOf(id) !== -1) : apps;
  }

  return {
    ...base,
    readOnly: base.readOnly || options.readOnly === "true" || options.readOnly === "1",
    appIds,
    narrowedToApps: base.narrowedToApps || !!apps,
    groups: list(options.features) || base.groups,
  };
}
