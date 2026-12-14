# Data, queries and indexes

Part of the `server-code` skill. Details for the app's version: <https://www.sashido.io/en/docs/developers/data-modeling.md> and <https://www.sashido.io/en/docs/developers/performance.md>.

## Before writing a query

`list_classes` and `get_class` show what the app really stores; write against that, not against what the client code seems to assume. `get_process_metrics` and the slow queries in the app's advice (`get_app_advice`) say which queries hurt today.

## Queries that stay fast as the data grows

- **Ask for what the screen shows.** A `limit`, the fields with `select`, a clear order. A query without a limit returns 100 objects; none returns "all".
- **Filter in the query, not in code.** Never load a class and filter it in JavaScript.
- **Filter on equality first.** `equalTo` on a field with an index is fast at any size. These read every record and get slower with every one added: `notEqualTo`, `notContainedIn`, `doesNotExist`, `matches` with a pattern that does not start at the beginning, `contains`, `endsWith`. Reshape the data so the question becomes an equality (a `status` field, a lower-cased copy of a name for search by prefix with `startsWith`).
- **Don't count large classes on a page load.** `count` reads every match. Keep a number in a record and change it in `afterSave`, or count in a job.
- **Page by a field, not by `skip`.** `skip` reads and throws away what it skips. Order by `createdAt` and ask for "older than the last one I have".
- **Bring related records in one request** with `include`, instead of one query per row.
- **Go through a whole class** with `each` in a job, never in a function a client waits for.
- **Write many at once** with `Parse.Object.saveAll`, in batches of a few hundred.

## Shape the data for the questions the app asks

- A pointer for "belongs to one"; a relation or a joining class for "many to many"; an array only when it stays short.
- Copy a small field (an author's name on a post) when every list would otherwise include another class; keep it right in `afterSave`.
- Fields people may not read: hide them with the app's protected fields (`update_app_settings`, `protectedFields`), not by trusting the client to leave them out.
- A new kind of record is a new class, and a class is made with `create_class` before any code saves into it: closed to clients (`serverOnly`) when only the server uses it. A class that came into being because code saved into it is open to anyone who has the app's public keys (rule 8 in `SKILL.md`).
- What the server keeps for itself does not go into a class that clients read. A code, a token or a note for support on a record the client may fetch is readable by that client: keep it in a `serverOnly` class that points to the record, or hide the field with protected fields.

## Fields the server checks

The person can make the app's own server refuse values that do not fit a field: a status that takes only its options, an email that must look like one, a rating from 1 to 5. `list_field_types` marks those fields "the server refuses other values".

- Read `list_field_types` for a class before you write code that saves to it. Write a Select's value exactly as its option is spelled (`"paid"`, not `"Paid"`).
- A save that breaks a rule fails with error 142 and a message that names the field and what it takes. When a save is refused, look there first: fix the value in the code, do not look for a way around the rule.
- The check sees every write: the SDKs, REST, cloud code with the master key, a webhook, a job. `useMasterKey` does not pass it.
- An empty value is always taken; a rule does not make a field required.
- If the code needs a value the field does not take (a new status), ask the person to add the option in the Dashboard. It works at once in the app, without a deploy.
- Switching a rule on (`set_field_type` with `enforce: true`), or changing a field that has one, is the person's decision: in most apps your request waits for them under Coding with AI, Needs you. Before you ask, read what the code writes to that field, fix any value that would not fit, and give the reason in `why`. Until they agree, nothing changes.

## Indexes

An index makes a query on a field fast and makes every write a little slower. Add one for a field the app filters or sorts by on a class that is large or will be; for two fields used together, one index on both, the equality field first.

Indexes are made with the tools, not in code:

1. `list_indexes` shows what a class has and how many rows. An index that begins with the same fields already serves the query.
2. `check_index` says what a new one would do and builds nothing: how long the build takes, how much storage, and what a sample of the rows says of the field. A field with two or three values narrows little on its own; put the field the query sorts by after it.
3. `create_index` asks for it, with the query it is for as the reason. In most apps the person agrees first in the SashiDo Dashboard: say what you asked for and why, and go on with other work. Builds run one at a time for an app and for its database, in the background; a very large class waits for SashiDo's team.

- The fields go in the order the query uses them: first what it filters by with equals, last what it sorts by. A list of a customer's orders, newest first, needs `customer`, then `createdAt` descending.
- Give the fields by their names in the class (`customer`, `createdAt`), not the database's own (`_p_customer`, `_created_at`).
- One index for one query you have seen in the code, on a class that is large or will be. Never one "just in case": each makes every write to the class slower and takes storage.
- A new or small class gets its `createdAt` index by itself when it is opened in the Dashboard.
- These read every row whatever index there is: a search inside text (`matches`, `contains`), `endsWith`, `notEqualTo`. Change the query before adding an index for them.
- **Leave a trace in the code.** An index made with a tool is not in the repository, so write it down there in the same change: add it to `cloud/indexes.json`, the record of how the database got its shape. Whoever sets the app up again (another environment, a copy for testing) makes the indexes from that file with `create_index`.

```json
[
  {
    "class": "Order",
    "fields": [{ "field": "customer" }, { "field": "createdAt", "order": "desc" }],
    "for": "The orders screen lists a customer's orders newest first (cloud/orders.js)",
    "added": "2026-12-14"
  }
]
```

  Take an index out of the file when it is removed. If `list_indexes` and the file disagree, say so to the person instead of fixing either quietly.
- Do not add an index with `Parse.Schema.addIndex` in a job: Parse Server cannot make one on `createdAt` or `updatedAt` that way, and a build started from the app's code runs outside the platform's queue, at once, on a database the app shares with others. The file above keeps the trace a migration would; the tool does the build safely.
- A change of data (a backfill of a new field, a rename) is still a migration: a job kept in the code, named by date and purpose, that goes through the records with `each` in batches, logs how many it changed, and does no harm when run twice. Start it with `run_job` when the app is quiet, and tell the person first.

## In the summary

Say which indexes exist now and which queries they serve, and name any query you left that will slow down as the data grows.
