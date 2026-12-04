---
name: frontend
description: Put a web frontend online on a SashiDo app and connect it to the app's data. Use when the person has, or wants, a site or a web app built with Vite, React, Vue, Svelte, Astro or Next.js, a single HTML page, an artifact or a prototype made in an AI tool (Claude, Lovable, v0, Bolt), and says "put my site online", "host my frontend", "make this prototype real", "deploy my React app", "connect my app to the backend". Builds it, puts the built files under the app's public/ folder, wires it to the Parse SDK with the app's public keys only, tries it at the app's address and keeps it when the person says so.
---

# A frontend on the app

The person has a frontend, or the idea of one. You leave them with it online at the app's address, talking to the app's data, with nothing secret in it. Follow the rules in the `backend` skill (which app, the memory, one plan and one "yes") and of `server-code` (the draft, trying it, asking before it is saved).

Needs a token that may write code. If `write_code_file` is not among your tools, say so (Account › Access Tokens, the "Coding with AI" preset) and stop.

## What the platform does

- Every file under `public/` in the app's code is served at the app's address; `public/index.html` is the front page.
- A request is answered by the first of these that has it: a file under `public/`, then the Parse API under `/1/`, then the app's own Express routes (`cloud/main.js`, see `advanced.md` in `server-code`).
- Through the draft you put **built, static files** online: you build on the person's machine and send the output. A draft holds `cloud/`, `public/` and `package.json`, so a frontend's own source and configuration do not live in it.
- A frontend that renders on the server (Next.js, Astro with a server adapter) is a different path: its sources go into the draft under `cloud/`, the app's build step builds them, and its server is mounted in the app's Express (see "Rendering on the server" below). Choose with the person before starting: static files are simpler and faster wherever the page does not need the server.
- A change of files under `public/` alone restarts nothing: the site changes while the app keeps answering.
- Limits of a draft: 10 MB a file, 2000 files, 100 MB in all (`get_code_status` shows them). Video and large images are not code: `upload_file`, and the page points to their address.

## Security comes first

1. **Everything under `public/` is public.** A page may hold the app ID, the client (or JavaScript) key and the API URL from `get_app`, and nothing else. No master key, no key of another service, no password.
2. **A frontend's "environment variables" are not secret.** Whatever a build puts into the page (`VITE_*`, `NEXT_PUBLIC_*`, `PUBLIC_*`) is readable by every visitor. A value that must stay secret lives on the server: a cloud function reads it from the app's environment and does the call (`request_secret` asks the person for it).
3. **The server decides who may do what.** The page can hide a button; only class permissions, ACLs and checks in cloud functions keep data safe (`ready-to-ship`). Never trust what the page sends about who the user is.
4. If the frontend came with keys in it (a prototype often does), say which, take them out, and tell the person to replace them where they were issued.

## The path

1. **Look at what there is.** The project's `package.json` (the framework and its build script), how it reads and writes data today (local state, a mock, another backend's SDK), and `get_code_status` for what the app's `public/` already holds. A site that is already there is replaced by yours: say so and ask.
2. **Say the plan and wait for one "yes"**: what will be online and where, what data it will keep in the app, what stays the same.
3. **Connect it to the app** (below), in the project's own code, before building.
4. **Build** with the project's own script. Read the output for errors; a build that warns about a missing variable is not done.
5. **Send the output**: `write_code_from_path` with the build's folder (`dist`, `build` or `out`) to `public`. It is on the local server only; without it, write the files with `write_code_file`, which suits a few files, not a large build: say that the hosted server cannot read the person's disk.
6. **Load and try**: `apply_code`, then open the app's address (`get_app` has it) and check the front page, one inner page loaded directly, sign-in, and one read and one write of data. Read `get_logs` for errors.
7. **Ask before it is saved**, as in `server-code`: "It is online at … as a draft. Shall I save it for good?"

## Connecting it to the app

- The SDK: `npm install parse`, then once, before anything else runs:

```js
import Parse from "parse";
Parse.initialize(APP_ID, JAVASCRIPT_KEY);
Parse.serverURL = API_URL; // from get_app: serverUrl, or publicServerUrl with a custom domain
```

- Put the three values where the framework reads public configuration (a `.env` with the framework's public prefix, or a small config module). They are public; still, do not print the token or any other secret next to them.
- Typed models: `generate_types` writes them from the app's classes.
- Accounts: `Parse.User.signUp`, `logIn`, `logOut`, `Parse.User.current()`. Data: `Parse.Object`, `Parse.Query`. Live updates: Live Queries, when the class has them on. What only the server may do: `Parse.Cloud.run("name", params)`.
- When the site is served from the app itself, the API is on the same address under `/1/`: no cross-origin setup is needed.

## Choosing what to build with

In this order:

1. **The person said what they want** (a framework, or a project that already uses one): give it to them. Never turn a framework down because it was not tried here. Not every framework was; there is a way to find out:
   - say in one sentence that this one was not tried on SashiDo yet and that you will try it now;
   - set it up, build it, load it and open it on the app, the way "The path" says;
   - if it works, it works: go on, and remember in the app's memory that it does and how it was set up;
   - if it does not, show what failed in plain words and recommend the nearest one from the table below that does the same job. Offer; the choice stays theirs.
2. **They did not say:** ask once, in their terms, not in framework names: "Should people find this through Google, or is it something people sign in to use?" and "Does the content change by itself (posts, products, prices), or only when you change it?" Two questions are enough.
3. **They do not know or do not care:** recommend one, by what they are making, and say why in a sentence they can repeat. Then build it; do not present a menu.

| What they are making | Recommend | Why, in their words |
|---|---|---|
| A blog, a docs site, a landing or marketing page | Astro, built to static files | Search engines get complete pages, it is the fastest to load, and it costs the app nothing to serve |
| The same, with content that people add in the app and that must show at once (posts written in an admin, comments) | Astro rendered on the server | Still complete pages for search engines, with the latest content at each visit |
| A shop, listings, anything with many pages that must be found and that changes often | Next.js rendered on the server | Pages are complete for search engines and the interactive parts (cart, filters, account) are first-class |
| An admin panel, a dashboard, an internal tool, anything behind a sign-in | A Vite app with React, static files | Nobody searches for it, so rendering on the server buys nothing; it is the simplest to build and to change |
| One page, a prototype, a form | Plain HTML and a little JavaScript, or a Vite app if it will grow | Nothing to build and nothing to break |
| A mobile app | No site: the app talks to the backend with the Parse SDK | See the `backend` skill |

What to weigh, and to say when it matters:

- **Found by search engines?** Then the page must arrive complete: static files or rendering on the server. A Vite app renders in the browser; search engines index it less reliably and a link preview shows nothing.
- **Does the content change without a new build?** Static files show what was there when they were built. If posts or prices come from the app's data and must show at once, render on the server, or build to static and fetch the changing part in the browser.
- **Rendering on the server shares the app's process and memory with the API.** Static files do not. For a site with real traffic prefer static wherever the page allows it, and say so.
- **Next.js has a known limit on this platform** when the app's image is built (see "Rendering on the server"). When Astro would do the job equally well, prefer Astro.

**One frontend per app.** Pick one of these and stay with it. Several frameworks in one app share one build, one set of packages and one small container: every load builds all of them, the packages grow by hundreds of megabytes each, and a failure in one stops the others. If the person asks for a second site of another kind (a marketing site beside an admin panel), suggest a second app for it, or one framework that does both.

Remember the choice and the reason in the app's memory, so the next conversation does not ask again.

## By framework

| Built with | Build | Output to send | Mind |
|---|---|---|---|
| Vite (React, Vue, Svelte, Solid) | `npm run build` | `dist/` | Public values are `VITE_*`. With a client-side router, see "Inner pages" |
| Astro | `npm run build` | `dist/` | The default static output; set `base` when it goes under a folder. For its server output see "Rendering on the server" |
| Next.js | `output: "export"` in `next.config`, then `npm run build` | `out/` | The static export is what the draft can hold. Server components that fetch at request time, API routes and middleware do not exist in an export: move that logic to cloud functions, or take the path in "Rendering on the server" |
| Create React App, or another bundler | its build script | `build/` | Set the public path to `/` |
| One HTML page, no build | none | the file, as `public/index.html` | The SDK from its own package, not a random CDN copy, when the page will hold real users |

Tried on the platform: a Vite site (React, a router, a call to a cloud function from the page) and an Astro static site, each built on the person's machine and sent to a folder under `public/`. Not tried, so try on the app before promising: a Next.js static export with dynamic routes, and very large builds near the draft's limits.

A site under a folder (`public/shop/`) needs the framework's base path set to it (`base: '/shop/'` in Vite, `base: '/shop'` in Astro).

## Rendering on the server

A frontend that renders on the server (Next.js, Astro with a server adapter) runs **inside the app**, mounted in the app's own Express, and is built by the app's build step. Read `build.md` in `server-code` first: the `sashido-build` script, where files may live, and how to tell that the app's image has the build step. Without the build step this path does not work.

What it gives: pages rendered at each request, API routes, server components, one address for the site and the API, and the app's own data without a network hop: the global `Parse` is there on the server side, so a page can call `Parse.Cloud.run(...)` or query while it renders.

What it costs: the site shares the app's process and memory with the API. Heavy rendering slows the API, and a build inside a running container is slow (a small Next.js site took about four minutes on the smallest engine; the same build takes about a minute and a half when the image is built). For a site with real traffic say so, and prefer static files where the page does not need the server.

The sources live under `cloud/`, because a draft holds nothing else. Nothing under `cloud/` is served as a file.

**Next.js** (tried with 14.2 on Node 18: a page with `getServerSideProps`, an API route, a server component):

```json
{
  "scripts": { "sashido-build": "NEXT_TELEMETRY_DISABLED=1 next build cloud/web" },
  "dependencies": { "next": "14.2.15", "react": "18.3.1", "react-dom": "18.3.1" }
}
```

```js
// cloud/main.js: the site's sources are in cloud/web (pages/ or app/, next.config.js)
const path = require("path");
const express = require("express");
const next = require("next");

const web = next({ dev: false, dir: path.join(__dirname, "web") });
const handle = web.getRequestHandler();
const ready = web.prepare();
ready.catch((e) => console.error("Next.js did not start:", e && e.message));

const app = express();
app.all("*", (req, res) => ready.then(() => handle(req, res)).catch(() => res.status(503).send("The site is starting.")));
module.exports.app = app;
```

**Astro** (tried with 5.18 and `@astrojs/node` 9 in `middleware` mode: a page rendered at each request, an endpoint):

```js
// cloud/astro/astro.config.mjs
import { defineConfig } from "astro/config";
import node from "@astrojs/node";
export default defineConfig({ output: "server", adapter: node({ mode: "middleware" }) });
```

```js
// cloud/main.js: built by "astro build --root cloud/astro" in sashido-build
const astro = import(path.join(__dirname, "astro/dist/server/entry.mjs"));
app.use(express.static(path.join(__dirname, "astro/dist/client")));
app.use((req, res, next) => astro.then((server) => server.handler(req, res, next)).catch(next));
```

In an Astro page the SDK is `globalThis.Parse`.

Mind:

- `next`, `react`, `astro` and the adapter are `dependencies`, not `devDependencies`: the site needs them while it runs.
- The Node version is the app's image's (`get_app_infrastructure`). Check that the framework's version supports it before you pick one; the newest major often asks for a newer Node.
- Your routes come after the files under `public/` and after the API under `/1/`. Put routes for webhooks and the like before the site's catch-all.
- A request is cut after 30 seconds. A page that renders longer than that needs another design.
- Remember in the app's memory: the framework and its version, where its sources are, and what the build runs.

**A known limit, for Next.js:** when the app's image is built (after `publish_code` or a push), `next build` can fail with `EPERM: operation not permitted, copyfile ...`. That is the platform's build machines, not the person's code: some of them refuse that file copy. Say so plainly before they choose Next.js, and when it happens:

- The app is not harmed: it stays on its previous image, and a draft that is loaded keeps working (loading a draft is not affected).
- Build again (`trigger_build`, after asking): the next build may run on a machine where it passes. Do not change the code to get around it.
- If it fails three times in a row, it is not theirs to fix: `contact_support`, as the `diagnose` skill says.
- A build with TypeScript only passed on those machines. Astro rendered on the server was not tried there.

Not tried, so try on the app before promising: Next.js 15 and later, image optimisation, middleware, incremental regeneration; SvelteKit, Nuxt, Remix (each has a Node adapter that mounts the same way, by its docs).

## Inner pages

A router that works in the browser (React Router, Vue Router) needs the server to answer `/orders/42` with the front page. A file under `public/` is found first, the API second, the app's Express routes last: so the last route of `cloud/main.js` sends `public/index.html` for everything else (the catch-all in `advanced.md` of `server-code`). Without it, an inner page loaded directly answers "not found". Add it when the app has such a router, and check it by loading an inner page directly. Changing `cloud/main.js` restarts the app once.

## A prototype made in an AI tool

An artifact, or an app from Lovable, Replit, v0 or Bolt, usually works on the person's screen and keeps nothing: its data is in memory, in the browser's storage, or in the tool's own backend.

1. Ask first whether to make a new app or use one of theirs (`backend`). Never pick.
2. Read the whole prototype before changing it. List what it keeps (each kind of thing is a class), who should see and change each (permissions), and what it does that needs a server (payments, email, anything with a key).
3. Give it a real home: when it is one file, a small Vite project around it is easier to maintain than a single page. Keep its look and behaviour exactly: the person chose them.
4. Replace what it kept locally with the app's data, one piece at a time, trying each. Where it used another backend's SDK, replace the calls and remove that SDK and its keys.
5. Accounts and permissions before real data goes in (`new-backend` has the order).
6. Tell the person what changed in how it works, in their words, and what you could not carry over.

## A nicer address

The app's address is long. When the site is ready for people, offer the person's own domain (`set_custom_domain`, with a free certificate) instead of sending the long one around. They own the domain and set its DNS record themselves; tell them the record.

## Say what is true now

> **Online:** your site, at https://…
> **It keeps:** orders and guests in your app; each guest sees only their own orders.
> **Checked:** the front page, an order's page opened directly, sign-in, placing an order.
> **Nothing secret in the page:** only the app's public keys.
> **Kept for good:** not yet. It is a draft; say "keep it" and I'll save it.
> **Not done:** the payment step needs a key only you can set; I asked for it in your dashboard.

Remember in the app's memory what the next conversation needs: the framework and its build command, the folder that is sent, and that the catch-all is there.
