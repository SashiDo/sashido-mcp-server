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

## Indexes

An index makes a query on a field fast and makes every write a little slower. Add one for a field the app filters or sorts by on a class that is large or will be; for two fields used together, one index on both, the equality field first.

There is no tool that adds an index. Write it as a migration: a job that changes the schema, kept in the code, run once.

```js
// cloud/migrations/2026-12-03-order-indexes.js
Parse.Cloud.job("migrate_2026_12_03_order_indexes", async () => {
  console.info("migration order indexes: started");
  const schema = new Parse.Schema("Order");
  schema.addIndex("customer_status", { _p_customer: 1, status: 1 });
  try {
    await schema.update({ useMasterKey: true });
    console.info("migration order indexes: done");
  } catch (e) {
    // a second run: the server answers "Index customer_status exists, cannot update."
    if (!/exists/.test(e.message)) throw e;
    console.info("migration order indexes: already there");
  }
});
```

- A pointer field is stored with the prefix `_p_` (`_p_customer`); other fields by their name.
- Running it twice must do no harm, as above.
- A job runs in the app's background process, not in the one that answers requests: start it with `run_job`, not by calling an address of the app.
- Building an index on a large class takes time and load: run it with `run_job` when the app is quiet, and tell the person before you do. `get_job_status` says how it went.
- Require the migration from `cloud/main.js`, keep the file after it ran, and name it by date and purpose: it is the record of how the database got its shape.
- The same pattern serves any change of data: a backfill of a new field, a rename. A migration that changes records goes through them with `each`, in batches, and logs how many it changed.

## In the summary

Say which indexes exist now and which queries they serve, and name any query you left that will slow down as the data grows.
