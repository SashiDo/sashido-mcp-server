# SashiDo plugin for Claude

Connects Claude to [SashiDo](https://www.sashido.io), a managed backend built on the open-source Parse Server: a MongoDB database, users and login, permissions, realtime, push notifications, files, cloud functions and scheduled jobs.

With it Claude can create an app, design the classes and their permissions, generate typed models for your client, deploy and wait until it is live, read the logs and the process metrics, find why something fails or is slow, and check the app for security problems before it ships.

## Setup

1. Install the plugin. In Claude Code:

   ```
   /plugin install sashido --marketplace sashido/sashido-mcp-server
   ```

   or from a terminal (run it again later to update):

   ```
   npx @sashido/mcp-server@latest install --claude
   ```

   The marketplace is cloned over SSH; without a GitHub SSH key set `CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1` first. The terminal command uses HTTPS by itself.
2. Sign in. In Claude Code run `/reload-plugins`, then `/mcp`, choose sashido and sign in. The browser opens SashiDo, where you choose which apps it works in and what it may do: Look only, Look and change, or the permissions one by one under Custom. There is no token to enter.

To give it more later, disconnect it in the SashiDo Dashboard under **Account › Access Tokens** and sign in again.

The plugin connects to the hosted SashiDo MCP server at `https://mcp.sashido.io/mcp`. Nothing is installed on your machine and no secret is stored in a file.

## Skills

The plugin also teaches Claude how to do whole jobs with those tools. You don't call them; Claude picks one from what you ask.

| Skill | When |
|---|---|
| `new-backend` | Your app needs a backend: accounts, stored data, sharing. From a plain description to a running, locked-down backend connected to your project, with typed models |
| `server-code` | Code on the server or a website, written straight into your app without a GitHub account: tried in the running app, tested, kept when you say so. No secrets in code |
| `ready-to-ship` | Before launch or a deploy: what must be fixed first, what should be, what is fine |
| `diagnose` | Something is slow, failing or restarting: the cause, from metrics, errors, deployments and the code that really runs |
| `upgrade-parse-server` | A newer Parse Server version: code first, then the version, with a way back |

They explain things by what they mean for your app, show the plan before changing anything, and end with what is true now.

## What to ask

- "Create a SashiDo app for this project and design the classes for these screens."
- "Show the errors from the last hour and find the cloud code that throws them."
- "my-app has been slow since yesterday. What do the metrics say?"
- "Check my-app for security problems and tell me what to fix first."

## Safety

Every tool is marked as read, write or destructive. Changes that are hard to undo show what will happen first. Every call is recorded in your account's Activity with the token, the client and the tool. Changing an engine, scaling or high availability affects your bill.

## Links

- [MCP server docs](https://www.sashido.io/en/docs/developers/mcp)
- [Source](https://github.com/sashido/sashido-mcp-server), MIT
- [Privacy policy](https://www.sashido.io/policies/#privacy-policy)
- [support@sashido.io](mailto:support@sashido.io)
