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
2. **The secret's value never passes through you.** The person sets the variable themselves in the SashiDo Dashboard, under Runtime › Environment Variables. Tell them the name to use and where; never ask them to tell you the value, and never set a secret with `set_env_var`. `list_env_vars` shows you that the name exists, not its value. If a secret was pasted into the chat anyway, don't use it: say it must be replaced where it was issued.
3. **Nothing secret under `public/`.** Every file there is sent to every visitor. A page holds only the app ID, the client key and the API URL. What needs a secret is a function on the server that the page calls.
4. **The server decides who may do what.** Never trust what the client sent about who the user is or what they own. Take the user from the request (`request.user`), refuse when there is none, and set the owner of a record on the server (see the recipe below).
5. **The master key stays out of ordinary paths.** `useMasterKey: true` skips every permission. Use it only where a rule needs it, after checking the user yourself, and say in a comment why.
6. **Check what comes in.** Every function checks its parameters: type, length, range. Refuse with a clear error; never pass input on to a query, a file name or another service unchecked.
7. **No personal data and no secrets in logs.** Log ids, not emails, names, tokens or the content of what people wrote.

`write_code_file` refuses a file that holds what looks like a real secret. Fix the code; don't route around the refusal.

## The path

1. **Read what is there.** `get_code_status`, then `read_code_file` for each file you will change: it gives the draft's copy, or the file as the app's repository has it. Never write a file whole without having read it.
2. **Say the plan and wait for one "yes"**: what will exist, who may call it, what it costs the person to do by hand (variables to set).
3. **Write.** `write_code_file` for code under `cloud/` (the entry is `cloud/main.js`) and pages under `public/`. For a package, `add_package`: it changes one line of `package.json` and keeps the rest. Many packages are there already (express, stripe, twilio, sendgrid, aws-sdk, jsonwebtoken, moment); add one only when the code needs it, with a version, never "latest".
4. **Try it in the app.** `apply_code` loads the draft into the running app. **The app stops answering while it restarts**, from seconds to a minute. On an app that people use, say so and ask first. If it fails, it says why and where; fix and load again.
5. **Check as a real client.** Call the function with `call_cloud_function`, once the way it should work and once the way it must refuse (not signed in, someone else's record, bad input). Read `get_logs` for what your code logged.
6. **Run the tests.** `test_code`. Tests that do not pass keep the draft out of the repository.
7. **Keep it only when the person says so.** `publish_code` puts the draft into the app's repository as one commit; the app then builds and deploys by itself, and `wait_for_deployment` says when it serves. Until then nothing is permanent: `discard_code` throws the draft away.

## How to write it

- **Log so it can be found later.** `console.info`, `console.warn` and `console.error` reach the app's logs; `console.log` does not. One line when a function or job starts and one when it fails, with the ids needed to find the case.
- **Fail clearly.** Throw `new Parse.Error(code, "what the client can show")`. Never swallow an error; never return a success that isn't one.
- **Small files.** `cloud/main.js` only requires the others: one file per feature under `cloud/`, plain functions under `cloud/lib/` that a test can call without a server.
- **Slow work is a job, not a function.** Anything that can take more than a few seconds (sending to many people, importing, a report) is a `Parse.Cloud.job`, started with `run_job` or on a schedule with `schedule_job`. A function a client waits for answers fast.
- **Write tests with the code.** A `test` script in `package.json` and test files under `cloud/tests/`. Node's own `assert` needs no package. Test the plain functions in `cloud/lib/`, above all the rules about who may do what. The tests run inside the running app, with its real data: a test that writes data removes it, and never touches what real users made.
- **Queries that stay fast.** Ask for what the screen shows, with a limit; filter on the fields you query by, not in code after loading everything. When you add a query on a field of a large class, tell the person in the summary which field it is, so an index can be added.
- **Large media is not code.** Video and big images go to the app's files (`upload_file`); a page points to their address. A draft is for code and pages.

## Recipes

**Only the owner writes their own records.** A permission on the class says "a signed-in user may create", not "for themselves". Enforce it on the server:

```js
Parse.Cloud.beforeSave("Note", (request) => {
  if (request.master) return;
  if (!request.user) throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Sign in first.");
  const note = request.object;
  if (note.isNew()) {
    note.set("owner", request.user);
    const acl = new Parse.ACL(request.user);
    note.setACL(acl);
  } else if (note.dirty("owner")) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "A note keeps its owner.");
  }
});
```

Then check it as two different users: the second must not read or change the first one's note.

**A function that calls a paid service.** The page calls the function; the function checks the user and the input, reads the key from the environment and makes the call. If the variable is missing it fails with an error that names the variable, never with a call without a key.

**A website.** Files under `public/` are served at the app's address: `public/index.html` is the front page. A single-page app is built on the person's machine and its output folder written under `public/`; it initializes the Parse SDK with the app ID, the client key and the API URL from `get_app`.

## Say what is true now

> **Added:** sending a welcome email when someone signs up.
> **Who can use it:** it runs by itself after a sign-up; nobody can call it directly.
> **Checked:** it sends for a new account; it does nothing for a sign-up that fails. 4 tests pass.
> **For you to do:** set `MAIL_API_KEY` in the Dashboard under Runtime › Environment Variables. Until then no email is sent, and the app says so in its logs.
> **Kept for good:** not yet. It runs in your app now as a draft; say "keep it" and I'll save it.

List what you did not do or could not check, and any index worth adding.
