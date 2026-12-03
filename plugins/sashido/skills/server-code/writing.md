# Code that can be understood and fixed later

Part of the `server-code` skill. The person will usually not read this code. The next assistant, or SashiDo's support, will: with nothing but the files and the logs. Write for them.

## Logs are the app's memory

The SashiDo Dashboard shows an app's logs in three kinds: info, warnings and errors. They are also what `get_logs` and `get_error_logs` read. Use each level for what it means, so a person looking at "errors" sees real ones:

| Call | For |
|---|---|
| `console.info` | what happened, in the normal course: a function started, a job finished, how many it handled |
| `console.warn` | something unexpected that the code handled: a retry, a missing optional setting, input that was refused |
| `console.error` | something failed and somebody must look: a call to another service failed, a record could not be saved |

`console.log` does **not** reach the app's logs. Never use it in server code.

Every line answers "what, about which record, and how did it end":

```js
console.info(`createOrder: started user=${request.user.id} product=${productId}`);
// ...
console.error(`createOrder: payment failed user=${request.user.id} order=${order.id} reason=${e.message}`);
```

- Start the line with the function's or job's name: it is what one searches by.
- Ids, never emails, names, tokens, card data or what people wrote.
- One line at the start and one at the end or the failure, not one per step: noise hides the line that matters.
- Never log and continue as if nothing happened: an error is logged and then thrown or handled on purpose.

## Structure

- `cloud/main.js` only requires other files. One file per feature (`cloud/orders.js`), named by what it is for.
- Rules and calculations as plain functions under `cloud/lib/`, with no `Parse` in them where possible: they can be tested without a server and read without knowing Parse.
- A comment at the top of each file: what it is for, in a sentence. Comments in the code say why, never what.
- Names from the app's own words ("order", "invitation"), the same in code, classes and logs.
- Configuration and addresses from the environment, with a clear failure when one is missing: `if (!process.env.MAIL_API_KEY) throw new Parse.Error(141, "Email is not set up yet.")`, and a `console.warn` naming the variable.
- No dead code, no commented-out blocks, no file kept "just in case": the repository's history keeps the past.

## Tests

- A `test` script in `package.json` and files under `cloud/tests/`. Node's own `assert` and `node --test` need no package.
- Test first the rules about who may do what and the calculations about money and dates.
- The tests run inside the running app, with its real data. A test that needs records makes its own, marks them, removes them at the end, and never touches what real users made. Prefer testing the plain functions in `cloud/lib/`, which need no data at all.
- A bug that was found gets a test before it gets a fix.

## Packages

- Every app has some packages without asking (aws-sdk, express, jsonwebtoken, moment, sendgrid, stripe, twilio and others), but in versions from years ago. For anything the code depends on, add a current version with `add_package`, so the code runs on what it was written for.
- A version or a range, never "latest". Few packages: each one is code the person now maintains.
