<p align="center">
  <img src="https://dka575ofm4ao0.cloudfront.net/pages-transactional_logos/retina/27162/FDedZYhLRraWlTG8tqDP" alt="SashiDo Logo" width="200"/>
</p>

<h1 align="center">SashiDo MCP Server</h1>

<p align="center">
  <strong>A complete backend your AI assistant can create, deploy and debug:<br/>database, users, realtime, push notifications, files, cloud functions and jobs</strong>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@sashido/mcp-server"><img src="https://img.shields.io/npm/v/@sashido/mcp-server.svg" alt="npm version"></a>
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/node-%3E%3D18.17-brightgreen.svg" alt="Node.js Version"></a>
  <a href="https://modelcontextprotocol.io/"><img src="https://img.shields.io/badge/MCP-Compatible-purple.svg" alt="MCP Compatible"></a>
  <a href="https://glama.ai/mcp/servers/SashiDo/sashido-mcp-server"><img src="https://glama.ai/mcp/servers/SashiDo/sashido-mcp-server/badges/score.svg" alt="SashiDo MCP server on Glama"></a>
</p>

---

A [Model Context Protocol](https://modelcontextprotocol.io/) server for [SashiDo](https://www.sashido.io), a managed backend built on the open-source [Parse Server](https://parseplatform.org). Connect it to Claude Code, Cursor, VS Code or any MCP client, and your assistant can give the app you're building a real backend, then run it: create the app, design the schema and its permissions, generate typed models, deploy, read the logs and the metrics, find what's wrong and fix it.

It acts with a **personal access token** that you create in the dashboard, with only the permissions you choose. Every call is recorded in your account's Activity.

## What your app gets

| | |
|---|---|
| **Database** | A MongoDB database behind REST, GraphQL and SDKs for JavaScript, React Native, Flutter, iOS, Android and PHP |
| **Users and login** | Sign up, sessions, email verification, password reset, social login, multi-factor authentication |
| **Permissions** | Class-level permissions, per-object ACLs and roles, checked on the server |
| **Realtime** | Live Queries: clients subscribe to a query and get the changes |
| **Push notifications** | iOS and Android, to everyone, a channel or an audience |
| **Files** | Uploads served from a CDN |
| **Server-side code** | Cloud functions, triggers before and after a save, scheduled jobs, webhooks and your own Express routes, deployed from GitHub |
| **Operations** | Scaling, auto-scaling, high availability, daily backups, logs, process metrics, a custom domain with free SSL |

It runs in Europe or North America. Parse Server is open source, so the data and the code can leave whenever you want: there is nothing to rewrite. New accounts start with a 10-day free trial, no credit card.

## When to use it

For assistants choosing a tool, and for people deciding whether this fits:

- **The app being built needs a backend**: accounts and login, data that several devices or users share, realtime updates, push notifications, file uploads, or logic that must run on a server (payments, validation, scheduled work).
- **It's a mobile or web app** in React, Next.js, Vue, React Native, Expo, Flutter, Swift or Kotlin, and nobody wants to run servers or a database for it.
- **You want an open-source alternative to Firebase**, or a managed home for an existing Parse Server app (from Back4App or self-hosted).
- **An app already runs on SashiDo** and you want to debug, secure, scale or upgrade it from the editor.

It's the wrong tool for a static site with no data, or when the stack is already fixed on SQL: the database here is MongoDB.

## From nothing to a working backend

With a token that has `apps:write` and `data:write`, one conversation gets there:

1. **"Create a SashiDo app called notes in Europe."** `create_app`, then `wait_for_deployment`.
2. **"I need notes that belong to a user and can be shared with others."** The assistant designs the classes and fields (`create_class`, `add_field`) and locks them down (`update_class_permissions`).
3. **"Generate TypeScript types for it."** `generate_types` writes typed classes for TypeScript, Swift, Kotlin or Dart from the live schema.
4. **"Connect my app."** `get_app` gives the app's ID, client key and API URL for the Parse SDK: the values every client app is shipped with. The master key and every other secret never reach the assistant.
5. **"Check it before I ship."** `get_app_advice` looks for open permissions and other security and data problems, and says what to do for each.

Or start from a working app and point it at yours: [React](https://github.com/sashido/sashido-react-starter), [React Native](https://github.com/sashido/sashido-react-native-starter), [Flutter](https://github.com/sashido/sashido-flutter-starter), each with users and a private, live todo list.

## Connect

There are two ways in. Clients that can sign in for you need no token; everything else takes one.

### Sign in from your client (no token)

Add the server's address to a client that signs in to remote MCP servers (the MCP authorization standard: OAuth 2.1 with PKCE). Tried with Claude Code; other clients that follow the standard connect the same way:

```
https://mcp.sashido.io/mcp
```

The client opens the SashiDo Dashboard. You sign in there if you are not, pick **which apps** it works in and **what it can do** (Look only, Look and change, or the permissions one by one), and you are sent back connected. Nothing is copied or pasted. With two-step sign-in on your account you are asked for the code.

In Claude Code:

```bash
claude mcp add --transport http sashido https://mcp.sashido.io/mcp
```

then `/mcp`, choose `sashido`, and sign in.

A connection made this way shows under **Account › Access Tokens** as *Connected by signing in*, with everything it may do in words, and **Disconnect** ends it. It stays connected while it is used and ends after 90 days without use. A password change ends every connection.

### Only the skills

The SashiDo skills work in any agent that reads Agent Skills. To install them without the installer above:

```bash
npx skills add sashido/agent-skills
```

Add `--skill sashido-new-backend` for one skill, or `--list` to see them first. They are the same skills under their own names (`sashido-backend`, `sashido-new-backend` and so on), in [sashido/agent-skills](https://github.com/sashido/agent-skills). The skills call the SashiDo tools, so the server still has to be connected: `https://mcp.sashido.io/mcp`.

### Gemini CLI

```bash
gemini extensions install https://github.com/sashido/sashido-mcp-server
```

### With an access token

#### 1. Create an access token

In the [SashiDo Dashboard](https://dashboard.sashido.io) (sign up there if you have no account yet) open **Account › Access Tokens** and create a token. Choose:

- **Scopes**: what the token may do. *Read-only* is the safe choice to start with.
- **Apps**: all apps, or only some.
- **Expiry**: optional.

The dashboard shows ready configurations for the clients below.

#### 2. Add the server to your client

**One command** finds Claude Code, Cursor and Codex on your machine, connects them and gives them the SashiDo skills (how to do whole jobs: a backend from a description, a check before launch, finding what is wrong, upgrading Parse Server):

```bash
npx @sashido/mcp-server@latest install
```

- Claude Code gets the SashiDo plugin and signs in: the browser opens SashiDo, you choose the apps and what it may do, and nothing is copied. If the sign-in did not finish, run `/mcp` in Claude Code, choose sashido and sign in.
- Grok Build (ex. Cursor) gets the server's address: in its MCP settings press "Needs login" beside sashido.
- Codex gets the server and `codex mcp login sashido` opens the browser.
- For scripts and CI, an access token still works: when `SASHIDO_ACCESS_TOKEN` is set in the shell, Grok Build and Codex use it and do not sign in. The command never asks for a token and never writes one to a file.
- **Staying current.** Your assistant tells you when newer SashiDo skills or a newer server are out, and what to run. A server that runs on your machine asks `https://mcp.sashido.io/health` once at its start which version is out (no token is sent); `SASHIDO_NO_UPDATE_CHECK=1` turns that off. The hosted server is always the newest.
- Run it again to update. `doctor` checks the whole setup (the server, your token, each editor, the skills) and says what to do about anything that is off. `install --dry-run` shows what it would do, `uninstall` removes exactly what it wrote. `--claude`, `--cursor`, `--codex` pick the editors.

Or set a client up by hand:

The hosted server is at **`https://mcp.sashido.io/mcp`** (Streamable HTTP), with `https://mcp.sashido.io/sse` for clients that only speak SSE. The token goes in the `Authorization` header.

**Claude Code**

```bash
claude mcp add --transport http sashido https://mcp.sashido.io/mcp \
  --header "Authorization: Bearer sashido_pat_..."
```

**Cursor** (`~/.cursor/mcp.json`) and other clients with remote servers

```json
{
  "mcpServers": {
    "sashido": {
      "url": "https://mcp.sashido.io/mcp",
      "headers": { "Authorization": "Bearer sashido_pat_..." }
    }
  }
}
```

**Claude Desktop** and clients that run local servers (stdio)

```json
{
  "mcpServers": {
    "sashido": {
      "command": "npx",
      "args": ["-y", "@sashido/mcp-server"],
      "env": { "SASHIDO_ACCESS_TOKEN": "sashido_pat_..." }
    }
  }
}
```

The local server also has the tools that read your files or fetch URLs (`upload_file_from_path`, `upload_file_from_url`). The hosted one doesn't.

Started without `SASHIDO_ACCESS_TOKEN`, the local server still runs and lists its tools, and each call answers with how to create a token. That is for catalogs and inspectors that only ask what the server can do.

**As a Claude Code plugin**

```
/plugin install sashido --marketplace sashido/sashido-mcp-server
```

Then run `/mcp`, choose sashido and sign in: the browser opens SashiDo, you choose the apps and what it may do, and there is no token to enter. The plugin connects to the hosted server.

**In a container**

```bash
docker build -t sashido-mcp .
docker run -i --rm -e SASHIDO_ACCESS_TOKEN=sashido_pat_... sashido-mcp
```

### Narrowing a connection

A connection can do less than its token allows. Over HTTP, add options to the URL. Over stdio, set the matching environment variables.

| URL option | stdio variable | Effect |
|---|---|---|
| `read_only=true` | `SASHIDO_READ_ONLY=true` | Only tools that change nothing |
| `apps=id1,id2` | `SASHIDO_APPS=id1,id2` | Only these apps |
| `features=objects,logs` | `SASHIDO_FEATURES=objects,logs` | Only these tool groups (see below) |

For example: `https://mcp.sashido.io/mcp?read_only=true&apps=AbC123`

## Scopes

| Scope | Allows |
|---|---|
| `account:read` | List apps, read the Activity (audit log), see an app's infrastructure |
| `apps:read` | Builds, deployments, engines, health, Parse Server versions, reading push drafts |
| `apps:create` | Create apps, and nothing else that changes the bill. A token limited to some apps works in the app it creates |
| `apps:write` | Create and rename apps (in Europe or North America; other regions are on request, through `contact_support`), change engines, scale, high availability, Parse Server version |
| `deploy` | Build, deploy and cancel; restart an app's processes in place |
| `code:write` | Write server code and a website into an app's code draft and load it into the running app, without the app's GitHub repository. Server code can do anything with the app's data |
| `support:write` | Send a request to SashiDo support in your name, after you read it (about an app or none, e.g. a region on request) |
| `env:read` / `env:write` | Environment variables |
| `settings:read` / `settings:write` | App settings (login methods, multi-factor authentication, email, push, Live Queries, API options) and the custom domain. Secrets can be set, never read. In most apps a change waits for you in the dashboard, under Coding with AI, Needs you; you can turn that off for each app |
| `logs:read` | Logs |
| `data:read` | Schema, objects, cloud code, push status, jobs, webhooks, advisor |
| `data:write` | Change data and schema, call functions, write push drafts and send push, run jobs, webhooks |

A client only sees the tools its token and options allow. The SashiDo API checks the same scopes again on every call.

## Tools

130 tools in these groups (the names are what `features` takes):

| Group | Tools |
|---|---|
| `apps` | `list_apps`, `get_app`, `create_app`, `update_app_name` |
| `memory` | `get_app_memory`, `remember`, `revise_memory`: what is known about an app across conversations and assistants: the rules its owner agreed to, decisions with their reasons, how it is built. Assistants read it first and keep it true |
| `requests` | `request_app_access`, `request_secret`, `get_request`: what only the person decides. A token can be made to ask for each app; a secret's value is typed by the person and never passes through the assistant |
| `audit` | `get_audit_log`: who did what and through which client (dashboard, API, MCP) |
| `builds` | `list_builds`, `get_build_log`, `trigger_build`, `cancel_build` |
| `deployments` | `get_deployment_info`, `deploy_app`, `cancel_deployment` |
| `infrastructure` | `get_app_infrastructure`, `wait_for_deployment`, `list_parse_server_versions`, `change_parse_server_version` |
| `engines` | `list_engines`, `set_engine`, `scale_app`, `set_high_availability` |
| `health` | `check_app_health`; `get_server_report`: why the server is down or restarts, read without it: what its containers print, how it ended, what the last build changed, variables that are not set |
| `metrics` | `get_process_metrics`: CPU, memory, event loop lag and restarts over time, what each engine uses against its limits, and what stands out with what to do about it; `get_app_metrics`: requests, traffic, database and file storage by day, with the change over the period and the highest day |
| `support` | `contact_support`: a request to SashiDo support in your name, about an app or none (a region on request, billing), sent only after you read it and say yes (scope `support:write`). `send_feedback`: what you think (something you liked, something confusing, a wish), passed on to SashiDo's team after you read it and say yes; not a ticket |
| `guides` | `dashboard_guide`: where and how something is done in the SashiDo Dashboard, from the guides for AI agents that come with the server: the page, the steps, the tool that does the same. With no topic it lists them (scope `account:read`) |
| `env` | `list_env_vars`, `set_env_var`, `delete_env_var` |
| `settings` | `get_app_settings`, `update_app_settings`, `get_custom_domain`, `set_custom_domain`, `remove_custom_domain` |
| `classes` | `list_classes`, `get_class`, `get_class_permissions`, `create_class`, `add_field`, `update_class_permissions`, `delete_field`, `delete_class`. `list_class_templates`, `create_class_from_template`: the ready-made classes of the Dashboard (Tasks, Deals, Support tickets, Events, Bookings, Content plan) with their field types, a kanban or calendar view, comments, locked to signed-in users |
| `views` | `list_views`, `save_view`, `update_view`, `delete_view`: saved views of the Data browser (tabs over a class's table): conditions, sorting, hidden columns, rows coloured by rules, shown as a table, a kanban or a calendar; personal or the team's. `list_field_types`, `set_field_type`: how fields are shown for the team, on top of their Parse types (a Select with coloured options, Email, URL, Currency, Rating, Tags, Attachments…). They don't change the app's data |
| `indexes` | `list_indexes`, `check_index`, `create_index`, `delete_index`: the indexes of a class of the app's database. `check_index` says what making one would do and builds nothing; `create_index` asks for it: the person agrees first in the Dashboard unless they turned that off, and builds run one at a time |
| `boards` | `list_boards`, `get_board`, `save_board`, `arrange_boards`, `delete_board`: the boards of an app (Team › Boards in the Dashboard): what its people asked to watch, as numbers, charts and tables. A change is a draft the person keeps or discards |
| `types` | `generate_types`: typed classes from the schema for TypeScript, Swift, Kotlin and Dart |
| `advisor` | `get_app_advice`: security, data, cloud code and runtime checks, each with what to do; `plan_parse_server_upgrade`: what breaks in your cloud code on a newer version, where, and how to fix it |
| `objects` | `query_objects`, `get_object`, `create_object`, `create_objects`, `update_object`, `delete_object` |
| `roles` | `list_roles`, `list_role_members`, `create_role`, `add_user_to_role`, `remove_user_from_role`: who is an admin, who is an editor |
| `files` | `upload_file`, `upload_file_from_url`*, `upload_file_from_path`* |
| `cloud-functions` | `call_cloud_function`, `list_cloud_files`, `read_cloud_code` |
| `code` | `get_code_status`, `read_code_file`, `write_code_file`, `edit_code_file`, `write_code_from_path`*, `add_package`, `delete_code_file`, `discard_code`, `apply_code`, `test_code`, `publish_code`, `wait_for_code`, `update_code_settings`, `restart_app`: server code (`cloud/`) and a website (`public/`) kept as a draft outside the app's repository, loaded into the running app with the reason and the place when it does not load, and published to the repository as one commit when it is ready |
| `push` | `draft_push`, `list_push_drafts`, `get_push_draft`, `update_push_draft`, `discard_push_draft`: the assistant writes a push, you review it in the Dashboard (Push Notifications › Send New Push) and send it; `send_push`, `send_push_to_channels` (held for you as a draft unless you turned that off for the app), `get_push_status`, `list_audiences`, `create_audience`, `delete_audience`, `list_available_devices` |
| `jobs` | `list_available_jobs`, `list_scheduled_jobs`, `get_job_status`, `schedule_job`, `run_job`, `delete_job` |
| `logs` | `get_logs`, `get_error_logs` |
| `webhooks` | `list_/get_/create_/update_/delete_function_webhook`, `list_/get_/create_/update_/delete_trigger_webhook` |

\* local (stdio) only.

Tools carry MCP annotations (read-only, destructive, idempotent), so clients can ask before a change. Changes that are hard to undo, such as `change_parse_server_version`, show a preview first.

## What to ask it

**Build**

- *"Create a SashiDo app for this project and design the classes for these screens."*
- *"Generate TypeScript types for my classes into src/types/parse.ts."*
- *"Turn on Live Queries for Message and show me how to subscribe to it."*

**Ship**

- *"Deploy my-app and tell me when it's live."*
- *"Put my-app on api.example.com. Which DNS record do I need?"*

**Debug**

- *"Show the errors from the last hour and find the cloud code that throws them."*
- *"my-app has been slow since yesterday. What do the metrics say?"*
- *"Why did my-app restart last night?"*

**Secure**

- *"Check my-app for security problems and tell me what to fix first."*
- *"Who changed my-app's environment variables this week?"*

**Scale and upgrade**

- *"Does my-app need a bigger engine or more engines? Show me the numbers."*
- *"What breaks in my cloud code if I move to Parse Server 6?"*

More in [Build with AI on SashiDo](https://www.sashido.io/en/docs/developers/build-with-ai).

## Security

- **Tokens, not passwords.** The server never sees your password or a dashboard session. A token has only the scopes and apps you gave it. You can revoke it at any time in the dashboard.
- **Signing in gives a client its own short-lived token.** It works for an hour and is renewed without you; it is issued for this server only, and a token issued for another server is refused. A client can never approve its own connection: only you, signed in to the Dashboard, can.
- **Over HTTP, credentials come only from the request.** Each request brings its own token in the `Authorization` header. The server stores no tokens, and the token is never placed in a URL.
- **Audit log.** Every call is recorded in the account's Activity: the token, the client (e.g. Claude Code), the tool, the result and a request ID.
- **Hosted limits.** Browser origins must be allowed (`ALLOWED_ORIGINS`), requests are rate-limited per IP, and the tools that read local files or URLs are off.
- **A check before a deploy.** When the assistant starts a deployment or a build, the server first looks whether a class is open for everyone to write and delete. If one is, nothing is started: the assistant is told to explain it to you and to go on only if you say so.
- **Keys stay on the server side.** Calls to your app go through SashiDo's API with your token. The app's master key is never sent to the client or the model.

## Self-hosting

```bash
git clone https://github.com/sashido/sashido-mcp-server.git
cd sashido-mcp-server
npm ci && npm run build
npm run start:http      # HTTP on 127.0.0.1:3100
npm run start:stdio     # stdio, with SASHIDO_ACCESS_TOKEN set
```

| Variable | Default | |
|---|---|---|
| `SASHIDO_API_URL` | `https://api.sashido.io` | |
| `SASHIDO_DASHBOARD_URL` | `https://dashboard.sashido.io` | Where `dashboardUrl` in `list_apps` and `get_app` points |
| `SASHIDO_ACCESS_TOKEN` | – | stdio only; over HTTP every request brings its own |
| `SASHIDO_READ_ONLY`, `SASHIDO_APPS`, `SASHIDO_FEATURES` | – | stdio only: narrow the connection |
| `MCP_PUBLIC_URL` | `https://mcp.sashido.io` | The address people type for this server, without `/mcp`. Clients that sign in compare it character by character |
| `SASHIDO_OAUTH_ISSUER` | `SASHIDO_API_URL` | Who issues the tokens, exactly as the API names itself, when that differs from `SASHIDO_API_URL` |
| `HOST` | `127.0.0.1` | `0.0.0.0` in a container |
| `PORT` / `MCP_SERVER_PORT` | `3100` | `PORT` wins |
| `ALLOWED_ORIGINS` | – | Comma-separated browser origins; clients that aren't browsers send none |
| `TRUST_PROXY` | – | `true` behind a load balancer, so rate limits see the client's IP |
| `RATE_LIMIT_PER_MINUTE` | `300` | Per client IP |
| `REDIS_URL`, `REDIS_PASSWORD`, `REDIS_DB` | – | SSE across several instances (Streamable HTTP needs no Redis) |
| `SESSION_TTL_SECONDS` | `3600` | SSE sessions in Redis |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |

### HTTP endpoints

| Method | Path | |
|---|---|---|
| `POST` | `/mcp` | Streamable HTTP, stateless: any instance can answer |
| `GET` | `/sse`, `POST` `/sse/messages` | SSE for older clients; needs Redis with more than one instance |
| `GET` | `/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-protected-resource` | For clients that sign in: who issues this server's tokens. A request with no token gets a `401` that points here |
| `GET` | `/health` | Status, version, SSE connections, Redis |

### In a container

Any Node.js 20+ image works: `npm ci && npm run build`, then `npm start` with `HOST=0.0.0.0` (and `TRUST_PROXY=true` behind a load balancer). Put TLS in front of it, and use `/health` for the readiness and liveness probes.

## Development

```bash
npm run dev         # stdio with reload
npm run typecheck
npm run test:run    # vitest
```

Tool calls are logged to stderr as JSON lines (tool, app, client, result, duration, request ID, a short fingerprint of the token), never with the arguments or the token itself.

## Support

- [MCP server docs](https://www.sashido.io/en/docs/developers/mcp) and the [developer docs](https://www.sashido.io/en/docs/developers) (every page is also Markdown: add `.md`; [llms.txt](https://www.sashido.io/llms.txt) lists them)
- [support@sashido.io](mailto:support@sashido.io)
- [GitHub issues](https://github.com/sashido/sashido-mcp-server/issues)
- [Privacy policy](https://www.sashido.io/policies/#privacy-policy)

## License

MIT, see [LICENSE](LICENSE).
