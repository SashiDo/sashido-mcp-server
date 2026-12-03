# Your own routes and services: Advanced Cloud Code

Part of the `server-code` skill. Beside functions and triggers, an app can have its own Express application: any route, any middleware, any Node package. It is how an app gets a webhook endpoint, a page rendered on the server, an API in its own shape, or a direct line to a service Parse does not cover.

## How it is wired

`cloud/main.js` exports the Express app, and the platform mounts it on the app's address:

```js
// cloud/main.js
require("./functions");
module.exports.app = require("./app");
```

```js
// cloud/app.js
const express = require("express");
const app = express();

app.get("/health-of-my-thing", (req, res) => res.json({ ok: true }));

module.exports = app;
```

Read `cloud/main.js` first (`read_code_file`): a new app already has both files, and removing the export takes every route down.

## What answers a request, in this order

1. A file under `public/`.
2. The Parse API under `/1/`.
3. Your Express app: everything else.

So a route can't live under `/1/`, and a file in `public/` wins over a route with the same path. A single-page app needs a catch-all as the **last** route, sending `public/index.html`.

## Nothing protects a route but you

The Parse API checks keys, sessions and permissions. A route of yours has none of that until you add it. For every route decide who may call it, and enforce it first:

- **A signed-in user:** the client sends its session token in a header; the route turns it into the user and refuses without one.

  ```js
  async function requireUser(req, res, next) {
    const token = req.get("X-Parse-Session-Token");
    if (!token) return res.status(401).json({ error: "Sign in first." });
    try {
      req.user = await new Parse.Query(Parse.Session).equalTo("sessionToken", token).first({ useMasterKey: true }).then((s) => s && s.get("user"));
      if (!req.user) return res.status(401).json({ error: "Sign in again." });
      next();
    } catch (e) {
      console.error("requireUser failed", e.message);
      res.status(500).json({ error: "Try again." });
    }
  }
  ```

- **Another service (a webhook):** verify its signature with the secret from the environment, on the raw body, before anything else. A webhook without a check is an open door.
- **Everyone:** only what is truly public, and then with a limit on how often it can be called.

Also: check every input, set a size limit on bodies (`express.json({ limit: "100kb" })`), never echo an internal error to the caller, and never build a query or a file path from input as it came.

## Straight to the database or another service

Parse gives permissions, triggers and live updates; going around it gives them up. Do it only for what Parse can't do well: an aggregation over a large class, a bulk change, a service of its own (a search engine, a queue, another database).

- Prefer Parse's own way first: `new Parse.Query("Order").aggregate(pipeline, { useMasterKey: true })` runs a MongoDB aggregation without a second connection.
- With the MongoDB driver: one client for the whole process, created once and reused, never one per request. Its address is in the app's environment as `PARSE_SERVER_DATABASE_URI`; never write it into code and never log it. A write that goes around Parse runs no trigger and no permission check: say so in the summary.
- Another service: its key in an environment variable the person sets; a timeout on every call; a log line when it fails, with what was asked and no secret.

## Try it

After `apply_code`, call the route as a client would, signed in and not, and with input that must be refused. `get_logs` shows what the route logged.
