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
- A frontend that renders on the server (Next.js with server components, API routes) is a different path: its source lives in the app's GitHub repository and its server is mounted in the app's Express (see "Rendering on the server" below). Choose with the person before starting.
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

## By framework

| Built with | Build | Output to send | Mind |
|---|---|---|---|
| Vite (React, Vue, Svelte, Solid) | `npm run build` | `dist/` | Public values are `VITE_*`. With a client-side router, see "Inner pages" |
| Astro | `npm run build` | `dist/` | The default static output. Its server output needs a server the platform does not run |
| Next.js | `output: "export"` in `next.config`, then `npm run build` | `out/` | The static export is what the draft can hold. Server components that fetch at request time, API routes and middleware do not exist in an export: move that logic to cloud functions, or take the path in "Rendering on the server" |
| Create React App, or another bundler | its build script | `build/` | Set the public path to `/` |
| One HTML page, no build | none | the file, as `public/index.html` | The SDK from its own package, not a random CDN copy, when the page will hold real users |

Not verified on the platform by this skill's authors and worth a first try on a test app before promising it: a Next.js export with dynamic routes, and very large builds near the draft's limits.

## Rendering on the server

Next.js can render on the server inside the app, through the app's repository rather than the draft. SashiDo's own boilerplate shows the shape (`github.com/SashiDo/sashido-nextjs-boilerplate`, from 2020, last changed in 2021, on Next.js 11):

- the Next.js source (`src/pages`, `next.config.js`) sits in the repository beside `cloud/`;
- `cloud/main.js` exports an Express app that hands every request outside `/1` to Next.js's own request handler, started with the repository's folder in the container as its directory;
- the build runs when the app's image is built: a `postinstall` script in `package.json` runs `next build`.

Treat it as a pattern, not a recipe: it is old, and it has not been tried on the current Parse Server versions or with a current Next.js, which asks for a newer Node than it did then. Before promising it, try it on a test app: check the Node version the app runs (`get_app_infrastructure`), build, deploy, and read the logs. It needs the person's GitHub repository; say so first.

## Inner pages

A router that works in the browser (React Router, Vue Router) needs the server to answer `/orders/42` with the front page. A file under `public/` is found first, the API second, the app's Express routes last: so the last route of `cloud/main.js` sends `public/index.html` for everything else (the catch-all in `advanced.md` of `server-code`). Without it, an inner page loaded directly answers "not found". Add it when the app has such a router, and check it by loading an inner page directly. Changing `cloud/main.js` restarts the app once.

## A prototype made in an AI tool

An artifact, or an app from Lovable, v0 or Bolt, usually works on the person's screen and keeps nothing: its data is in memory, in the browser's storage, or in the tool's own backend.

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
