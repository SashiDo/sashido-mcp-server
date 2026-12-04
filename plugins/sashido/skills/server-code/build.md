# TypeScript and the build step

Part of the `server-code` skill. An app can have a build step of its own: TypeScript compiled to JavaScript, a linter that must pass, a frontend's sources turned into what is served. The platform runs it; the compiled output is never written by hand and never goes into the repository.

## How it works

The app says it has a build step with a script named **`sashido-build`** in its `package.json`:

```json
{
  "scripts": { "sashido-build": "tsc -p cloud/ts" },
  "devDependencies": { "typescript": "5.4.5" }
}
```

- The platform runs `npm run sashido-build` after the packages are in place, in two places: when a draft is loaded (`apply_code`), and when the app's image is built (after `publish_code`, or a push to the repository).
- The name is the platform's own on purpose. A script named `build` is not run: many projects have one meant for the developer's machine.
- Compilers, linters and bundlers go under `devDependencies`. The platform installs them for the build; in the built image they are removed again after it.
- It runs on every load that changed a file, not only when `package.json` changed.
- A build that fails stops the load. Nothing is restarted and the app keeps answering with the last code that built. `apply_code` shows the end of what the build printed: the compiler's lines.
- **When the app's container starts again** (a deploy, a restart, the platform moving it), a draft that was loaded and not published has to be built again there. The app comes up at once with the published code and builds the draft right after, which takes minutes; then it switches to the draft by itself. During those minutes the person sees the published version, not their latest. `get_code_status` says exactly that while it lasts ("started again and is loading draft version N by itself"), and says so too if that build failed. Tell the person before they wonder; publishing the draft (`publish_code`) ends the difference for good.
- A build that fails while the image is built fails that build; `get_build_log` has its output, and the app stays on the previous image.

## Where the files go

A draft holds `cloud/`, `public/`, `package.json` and its lock, and nothing else at the root. So the sources and their configuration live under `cloud/`:

```
package.json            the sashido-build script, typescript under devDependencies
cloud/main.js           plain JavaScript: requires what the build makes
cloud/ts/tsconfig.json  rootDir ".", outDir "../built"
cloud/ts/*.ts           the sources
cloud/built/            made by the build; never write here, never read it back as source
```

```json
{
  "compilerOptions": {
    "target": "ES2020", "module": "commonjs", "strict": true,
    "rootDir": ".", "outDir": "../built", "types": [], "skipLibCheck": true
  },
  "include": ["*.ts"]
}
```

```js
// cloud/main.js
require("./built/hello.js");
```

```ts
// cloud/ts/hello.ts
declare const Parse: any; // or the types of the "parse" package, as a devDependency

Parse.Cloud.define("hello", (request: { params: { name?: string } }): string => {
  return `Hello, ${request.params.name || "world"}`;
});
```

`cloud/main.js` stays JavaScript: it is the file the platform loads. Keep it to the `require` lines.

## More than a compiler

The script is a shell command, so steps chain with `&&` and the first that fails stops the load:

```json
{ "scripts": { "sashido-build": "eslint cloud/ts && tsc -p cloud/ts" } }
```

Put a linter first when the person wants rules enforced: code that breaks them then never loads. Keep the build fast and silent on success; it runs on every load.

A frontend that renders on the server is built by the same script: see the `frontend` skill.

## Before you rely on it

The build step is in apps on Parse Server 6.5.11 whose image was built on or after 2026-12-04. An app takes a newer image at its next build.

- The sign that it ran: `apply_code` says "The app's build step (sashido-build) ran".
- If you changed a source file, the load succeeded and that line is missing, the app's image is older than the build step: nothing was compiled, and the app runs the old output or fails to find it. Say so. A new build of the app (`trigger_build`) takes the current image; that restarts the app, so ask first.
- On other Parse Server versions a draft is not built. Do not set up TypeScript there without saying so.

## The path

1. Read the app's memory and `get_code_status`: an app that already has `cloud/ts` and the script is to be continued, not set up again.
2. For an app with JavaScript cloud code, do not convert it unasked. Offer it; when the person says yes, move one file at a time, loading after each.
3. Write the sources, the `tsconfig.json`, the `package.json` script and the `require` in `cloud/main.js`; `apply_code`; read its answer for the build line; call the function.
4. A type error is yours to fix before the person sees it: read the lines `apply_code` printed, fix, load again.
5. Remember in the app's memory: that the app is TypeScript, where the sources are and what the build runs.

## What was tried, and what was not

Tried on a test app: a function in TypeScript loaded from a draft; a change of the source only; a type error (the load stopped, the app kept answering); a publish and the image's build compiling it.

Not tried: a linter in the script, path aliases, a monorepo layout, `ts-node` or other ways of running TypeScript without compiling. Try on the app before promising any of them.
