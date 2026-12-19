---
name: server-code
description: Write code that runs on the server of a SashiDo app, and its website, straight into the app, without a GitHub account or a repository on the person's machine. Use when the app needs a rule the client can't be trusted with, a payment, an email, a call to another service, a scheduled job, a web page or a whole frontend to host, or when the person says "add a function", "make it send an email", "put my site online", "turn this prototype into a real app". Writes the code as a draft, tries it in the running app, runs its tests, and keeps it only when the person says so.
---

# Server code and a website, written into the app

The person has an app, often a prototype made elsewhere. You leave them with server code and pages that are safe, tested and can be maintained by whoever comes next. They will usually not read the code: what you leave is what they have. Follow the rules in the `backend` skill.

Needs a token that may write code. If `write_code_file` is not among your tools, say that the token lacks the permission to write code (Account › Access Tokens, the "Coding with AI" preset) and stop.

## Security comes first

These hold whatever the person asks for. When a request goes against one, say why and offer the safe way.

1. **No secret in any file.** A key, a password, a token or a database address is never written into code, a page or a test. Code reads it from the environment: `process.env.STRIPE_SECRET_KEY`.
2. **The secret's value never passes through you.** Ask for it with `request_secret`: the variable's name and one sentence on what it is for and where the person gets it. They type the value in the SashiDo Dashboard (Coding with AI of the app), it goes straight to the app, and you are told only that it was set (`get_request`). Setting it redeploys the app: say so. Go on meanwhile with what does not need it. Without that tool, tell them the name and to set it under Runtime › Environment Variables. Never ask them to tell you the value, and never set a secret with `set_env_var`. `list_env_vars` shows you that the name exists, not its value. If a secret was pasted into the chat anyway, don't use it: say it must be replaced where it was issued.
3. **Nothing secret under `public/`.** Every file there is sent to every visitor. A page holds only the app ID, the client key and the API URL. What needs a secret is a function on the server that the page calls.
4. **The server decides who may do what.** Never trust what the client sent about who the user is or what they own. Take the user from the request (`request.user`), refuse when there is none, and set the owner of a record on the server (see the recipe below).
5. **The master key stays out of ordinary paths.** `useMasterKey: true` skips every permission. Use it only where a rule needs it, after checking the user yourself, and say in a comment why.
6. **Check what comes in.** Every function checks its parameters: type, length, range. Refuse with a clear error; never pass input on to a query, a file name or another service unchecked.
7. **No personal data and no secrets in logs.** Log ids, not emails, names, tokens or the content of what people wrote.
8. **A class the code writes exists first, and is closed.** Code that saves a record into a class that is not there yet creates that class open to everyone. The app ID and the client key are in every page and every client, so anyone can then ask the API for that class directly, past the app's screens and past your functions: they read every record in it that carries no access list of its own, add records, and add fields. A record that server code saves with the master key carries none unless the code sets it. So, before the code first writes a class: `create_class`, with `access: "serverOnly"` for what only the server uses (a log, a counter, codes and tokens, payments, messages people sent to support, the bookkeeping of a job), then read it back with `get_class_permissions`. Code that reads or writes a `serverOnly` class passes `{ useMasterKey: true }`, with the comment rule 5 asks for; a record the person themselves should read gets an access list naming them (`functions.md`).
9. **An answer holds what the screen needs, not the record.** Whatever a function returns reaches the caller whole. Never return a user or a record as it is when it holds fields meant for the server (a reset or confirmation code, a token, another service's customer id, notes for support): build the answer from the fields the caller may see.

`write_code_file` refuses a file that holds what looks like a real secret. Fix the code; don't route around the refusal.

## Before the first line

- **The app's version.** Writing code into the app works on Parse Server 6.5.11 today, and newer versions get it as SashiDo releases them (`get_app_infrastructure` says what the app runs). On an older one, say so in a sentence and offer the move with the `upgrade-parse-server` skill: it checks the app's existing code first. On a newer one where the draft is refused, say that it is not there yet for that version and that 6.5.11 has it. A new app made for this work is created on 6.5.11 (`create_app` with that version; `list_parse_server_versions` has its exact name).
- **Which app.** The one the person named, and no other: see the `backend` skill. Turning a prototype or an artifact into an app starts with the question whether to make a new app or use one of theirs. Code written into an app replaces what runs there.
- **A draft from before.** `get_code_status` first. If a draft is waiting from an earlier conversation, say so before anything else: what is in it, since when, and that it is not kept yet. Ask whether to keep it, go on with it, or throw it away.

## The path

1. **Read what is there.** `get_code_status`, then `read_code_file` for each file you will change: it gives the draft's copy, or the file as the app's repository has it. Never write a file whole without having read it.
2. **Say the plan and wait for one "yes"**: what will exist, who may call it, what it costs the person to do by hand (variables to set).
3. **Write.** `write_code_file` for code under `cloud/` (the entry is `cloud/main.js`) and pages under `public/`. When the content is already a file or a folder on the person's disk (a page, the output of a frontend's build), `write_code_from_path` sends it as it is: never type out again what is on disk. To change a file that is already there, `edit_code_file`: it sends only what changes, so a small change takes seconds and the rest of the file stays as it was. For a package, `add_package`: it changes one line of `package.json` and keeps the rest. Many packages are there already (express, stripe, twilio, sendgrid, aws-sdk, jsonwebtoken, moment); add one only when the code needs it, with a version, never "latest".
4. **Try it in the app.** `apply_code` loads the draft into the running app. When server code or a package changed, **the app stops answering while it restarts**, from seconds to a minute: on an app that people use, say so and ask first. A change of pages only (`public/`) restarts nothing. If it fails, it says why and where; fix and load again.
5. **Check as a real client.** Call the function with `call_cloud_function`, once the way it should work and once the way it must refuse (not signed in, someone else's record, bad input). Read `get_logs` for what your code logged. Then the data: `list_classes` must show no class you did not create on purpose, and `get_class_permissions` for every class the code writes must say what the plan said. A class that says "everyone" and was not in the plan as public is a hole: close it before going on.
6. **Run the tests.** `test_code`. Tests that do not pass keep the draft out of the repository.
7. **Keep it only when the person says so, and always ask.** `publish_code` puts the draft into the app's repository as one commit; the app then builds and deploys by itself, and `wait_for_deployment` says when it serves. Until then nothing is permanent: `discard_code` throws the draft away.
   - **In most apps you do not commit it yourself.** Unless the app's owner turned it off, Commit & Deploy is theirs: `publish_code` then commits nothing and leaves a request for them in the Dashboard (the app, Coding with AI), where they look the changes over and press Commit & Deploy. Say so in one sentence, with the button's name ("It is ready; it waits for you in the Dashboard, under Coding with AI, to look over and Commit & Deploy"), go on with what does not depend on it, and later `get_request` shows their answer and the operation to follow. It is not an error and not something to work around.
   - `get_code_status` says which it is for this app (publishNeedsMe). Where the owner let assistants commit and deploy by themselves, the question in the paragraph below is all that stands between a draft and the repository: ask it every time.

**Never leave a draft unmentioned.** A draft runs, so the work looks finished, and it is not: it is not in the repository. Whenever a piece of work is done and tried, end with the question, in plain words: "This runs in your app now but is not saved for good yet. Shall I save it?" Ask again when the person says they are done, changes the subject, or thanks you. One short line each time, not a lecture.

## Read the part you need

Each is a file beside this one. Read it before writing that kind of code; don't work from memory.

| When you write | Read |
|---|---|
| A function, a rule on saving or deleting, a scheduled or long task | `functions.md` |
| The app's own routes, a webhook, a page rendered on the server, a direct line to the database or another service | `advanced.md` |
| Queries, how the data is shaped, an index, a change of existing data | `data.md` |
| Any code at all: logging, structure, tests, packages | `writing.md` |
| TypeScript, a linter that must pass, anything compiled before it runs | `build.md` |

The short of `writing.md`, because it holds for every line: log with `console.info`, `console.warn` and `console.error` (`console.log` does not reach the app's logs), fail with a clear error, keep files small, and write a test with the code.

A website: files under `public/` are served at the app's address, and `public/index.html` is the front page. A page holds only the app ID, the client key and the API URL from `get_app`.

Large media is not code: video and big images go to the app's files (`upload_file`), and a page points to their address.

## Say what is true now

> **Added:** sending a welcome email when someone signs up.
> **Who can use it:** it runs by itself after a sign-up; nobody can call it directly.
> **Checked:** it sends for a new account; it does nothing for a sign-up that fails. 4 tests pass.
> **For you to do:** set `MAIL_API_KEY` in the Dashboard under Runtime › Environment Variables. Until then no email is sent, and the app says so in its logs.
> **Kept for good:** not yet. It runs in your app now as a draft; say "keep it" and I'll save it.

List what you did not do or could not check, and any index worth adding. When the code stores a new kind of record, say who can reach it ("the payment records: only the server").
