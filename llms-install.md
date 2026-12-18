# Installing the SashiDo MCP server (for AI assistants)

This file is for an AI assistant, such as Cline, that sets the server up for a person. Follow it in order.

## What you are installing

An MCP server for SashiDo, a managed backend built on the open-source Parse Server. The hosted server is at `https://mcp.sashido.io/mcp` (Streamable HTTP). There is also a local server that runs with `npx` over stdio.

## Rules

- Never ask the person to paste an access token, a master key or a password into the chat. If they do, tell them to revoke it in the SashiDo Dashboard under Account > Access Tokens.
- Do not invent a token. If one is needed and the environment does not have it, stop and tell the person where to create it.

## Option A: the hosted server, signing in (preferred)

Use this when the client can sign in to remote MCP servers (OAuth). No token is needed.

Add this to the client's MCP settings. In Cline the file is `cline_mcp_settings.json` (MCP Servers > Configure > Configure MCP Servers):

```json
{
  "mcpServers": {
    "sashido": {
      "type": "streamableHttp",
      "url": "https://mcp.sashido.io/mcp"
    }
  }
}
```

Then start the sign-in from the client. The browser opens the SashiDo Dashboard. The person chooses which apps you work in and what you may do, and presses Connect. A person with no account signs up on that page first (10-day free trial, no credit card).

## Option B: the hosted server with an access token

Use this when the client cannot sign in. The person creates a token in the SashiDo Dashboard (https://dashboard.sashido.io) under Account > Access Tokens. Read-only is the safe start. They set it as the environment variable `SASHIDO_ACCESS_TOKEN` themselves.

```json
{
  "mcpServers": {
    "sashido": {
      "type": "streamableHttp",
      "url": "https://mcp.sashido.io/mcp",
      "headers": { "Authorization": "Bearer <the token, set by the person>" }
    }
  }
}
```

Leave the placeholder in the file and ask the person to put the token in. Tell them to keep this file out of any repository.

## Option C: the local server (stdio)

Needs Node.js 18.17 or newer (`node --version`).

```json
{
  "mcpServers": {
    "sashido": {
      "command": "npx",
      "args": ["-y", "@sashido/mcp-server"],
      "env": { "SASHIDO_ACCESS_TOKEN": "<the token, set by the person>" }
    }
  }
}
```

Started without `SASHIDO_ACCESS_TOKEN`, the local server still runs and lists its tools, and each call answers with how to create a token.

Optional variables that narrow the connection: `SASHIDO_READ_ONLY=true` (only tools that change nothing), `SASHIDO_APPS=<id>,<id>` (only these apps), `SASHIDO_FEATURES=objects,logs` (only these tool groups).

## Check that it works

Call `list_apps`. A list of apps, or an empty list for a new account, means the server is connected. An answer that explains how to create a token means the sign-in or the token is missing: go back to the option you used.

## More

- Docs: https://www.sashido.io/en/docs/developers/mcp
- Setup steps for assistants: https://www.sashido.io/en/docs/developers/agent-setup.md
- Issues: https://github.com/sashido/sashido-mcp-server/issues
