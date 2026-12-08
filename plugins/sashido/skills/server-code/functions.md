# Functions, triggers and jobs

Part of the `server-code` skill. `Parse` is a global in server code: don't require or initialize it. The page with the details for the app's version: <https://www.sashido.io/en/docs/developers/cloud-code.md>. Check the version the app runs first (`get_app_infrastructure`); what follows holds for Parse Server 6 and newer.

## Which one

| The need | Use |
|---|---|
| The client asks for something and waits for the answer | a function: `Parse.Cloud.define` |
| A rule that must hold whenever a record is saved or deleted, whoever does it | a trigger: `beforeSave`, `beforeDelete` |
| Something that follows a save and the client need not wait for (a counter, a notification) | `afterSave`; when it can take seconds, it starts a job instead |
| Work that takes more than a few seconds, or runs on a schedule | a job: `Parse.Cloud.job`, started with `run_job` or `schedule_job` |

A trigger runs on every matching request and the client waits for it: check and set fields there, nothing slow.

## Let the server check the caller, not your code

A function and a trigger take a third argument that the server enforces before your code runs. Use it instead of hand-written checks: it can't be forgotten in one branch.

```js
Parse.Cloud.define("createOrder", async (request) => {
  const { productId, quantity } = request.params;
  // request.user is there: requireUser said so
  // ...
}, {
  requireUser: true,
  fields: {
    productId: { required: true, type: String, options: (v) => v.length === 10, error: "Unknown product." },
    quantity: { required: true, type: Number, options: (v) => Number.isInteger(v) && v > 0 && v <= 100, error: "Quantity is from 1 to 100." },
  },
});
```

- `requireUser: true`: refuses a caller who is not signed in.
- `requireAnyUserRoles: ["admin"]`, `requireAllUserRoles: [...]`: for what only some people may do.
- `requireMaster: true`: for a function only the server or an admin tool calls.
- `fields`: each parameter's type and rule, with the message the client can show.

**A limit on how often.** Parse Server's `rateLimit` in this object is **not enforced on SashiDo yet**: don't rely on it. A function that costs money or can be abused (sending, paying, inviting) counts for itself: keep when the user last did it (a field on a record of theirs), refuse when it is too soon, and say when they can try again.

The same object works on `beforeSave` and the other triggers, with `fields` checking the object's fields.

**See it refuse.** A validator is only as good as the proof that it runs: after `apply_code`, call the function not signed in and with a parameter that breaks its rule, and both must be refused ("Validation failed…"). If one goes through, the app runs an image that does not pass validators on (apps built before this was fixed): do the same checks in the code's first lines, and tell the person that building the app again brings the fix.

## Who the code acts as

A query or a save inside a function runs with nobody's permissions unless you pass them on. Pass the caller's, so the app's permissions decide:

```js
const orders = await new Parse.Query("Order").find({ sessionToken: request.user.getSessionToken() });
```

`{ useMasterKey: true }` skips every permission. Use it only where the code must see or change what the caller may not, after the validator or your own check has settled who the caller is, with a comment saying why.

**What the master key saves, nobody owns.** A record saved with the master key gets no access list by itself: unless its class is closed, anyone with the app's public keys can read it. Decide for each record the code creates:

```js
// the person's own record: only they read it, only the server changes it
const acl = new Parse.ACL();
acl.setReadAccess(request.user, true);
receipt.setACL(acl);
await receipt.save(null, { useMasterKey: true }); // the server writes receipts; clients may not

// the server's own record (a log, a code, a counter): its class is serverOnly, made with create_class
await new Parse.Object("PaymentEvent").save({ order, kind }, { useMasterKey: true });
```

Never rely on "the app has no screen that shows it": the API answers anyone who asks it for a class, screen or not.

**Answer with fields, not with records.** Return `{ id: order.id, total: order.get("total") }`, not `order`, when the record holds anything the caller should not see; never return a user object from a function other people can call.

## Errors the client can use

```js
throw new Parse.Error(Parse.Error.OBJECT_NOT_FOUND, "That order does not exist.");
```

A code and a sentence a person can read. Never a bare string, never the text of an internal error, never a success that hides a failure.

## Ready-made: only the owner writes their own records

A permission on a class says "a signed-in user may create", not "for themselves": a signed-in user can still save a record that names someone else as its owner. This rule on the server closes it. It was tried on a running app as two different users.

```js
Parse.Cloud.beforeSave("Note", (request) => {
  if (request.master) return;
  if (!request.user) throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Sign in first.");
  const note = request.object;
  if (note.isNew()) {
    note.set("owner", request.user);
    note.setACL(new Parse.ACL(request.user));
  } else if (note.dirty("owner")) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "A note keeps its owner.");
  }
});
```

Check it as two users: one saves a note naming the other as owner, and the note must come back owned by the one who saved it; the other must not be able to read it or change it; nobody reads it without signing in. The class must exist first (`create_class`), with every operation requiring a signed-in user.

## Ready-made: what only an admin may do

Who is an admin is a role, set from outside the app: the person names the account and `add_user_to_role` puts it in the role "admin" (`create_role` first). The code only asks whether the caller is in it:

```js
Parse.Cloud.define("deleteAnyOrder", async (request) => {
  console.info(`deleteAnyOrder: admin=${request.user.id} order=${request.params.orderId}`);
  // ...
}, { requireUser: true, requireAnyUserRoles: ["admin"] });
```

Never write a function through which a user becomes an admin, "the first to claim it" included: whoever finds it first owns the app. Check it as an admin, as an ordinary user and as nobody; the last two must be refused.

## Ready-made: a function that calls a paid service

The page calls the function; the function checks the caller and the input, reads the key from the environment and makes the call. Without the variable it fails with a clear error and a warning in the logs, never with a call that has no key:

```js
Parse.Cloud.define("sendInvite", async (request) => {
  const key = process.env.MAIL_API_KEY;
  if (!key) {
    console.warn("sendInvite: MAIL_API_KEY is not set");
    throw new Parse.Error(Parse.Error.SCRIPT_FAILED, "Email is not set up yet.");
  }
  // ...
}, { requireUser: true });
```

The person sets `MAIL_API_KEY` themselves in the Dashboard under Runtime › Environment Variables.

## A job

```js
Parse.Cloud.job("sendWeeklyDigest", async (request) => {
  console.info("sendWeeklyDigest: started");
  let sent = 0;
  await new Parse.Query(Parse.User).equalTo("digest", true).each(async (user) => {
    await sendDigest(user);
    sent += 1;
  }, { useMasterKey: true });
  console.info(`sendWeeklyDigest: done, ${sent} sent`);
});
```

- A job can be run twice or stop halfway: write it so a second run does no harm (mark what was done, skip it next time).
- Go through a large class with `each`, never with one `find`.
- `list_available_jobs` shows it after the code is loaded; `run_job` runs it once; `get_job_status` says how it went; `schedule_job` puts it on a schedule.
