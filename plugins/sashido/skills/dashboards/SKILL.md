---
name: dashboards
description: Make a dashboard for an app on SashiDo that shows what its people want to watch (sign-ups, orders, revenue, how the server is doing), in the SashiDo dashboard and on a TV. Use when the person says "make me a dashboard", "I want to see how many users sign up", "what should I be tracking?", "put our numbers on the office TV", "add revenue to the dashboard", or asks to change or fix a dashboard. Proposes dashboards from the app's own classes and server code, chooses where each number comes from, prepares numbers in the app when a class is large or the number should be fresh, and checks that every widget shows something.
---

# A dashboard of what matters

The person says what they want to watch. You write a description of a dashboard; SashiDo draws it under Metrics > Dashboards and on any TV the person links to it. Follow the rules in the `backend` skill.

A dashboard is a description, not code: a title and widgets, each with a type (a number, a gauge, bars, a line, an area, rows, a pie, a donut, or a combo of several things in one chart) and a source of numbers. `save_board` holds the whole format. This skill is about what to show and where each number should come from.

## 1. Find out what to show

Read before you propose anything:

1. `get_app_memory`: what is already decided about this app.
2. `list_boards`: change the dashboard that exists instead of making a second.
3. `list_classes`, and `get_class` for the ones that look like the heart of the app (orders, bookings, posts, subscriptions).
4. `read_cloud_code`: what the app does when something is saved, and which jobs it runs.

Then say in two or three sentences what you understand the app to be, and offer two or three dashboards that fit it, each with who it is for and the five to eight things it would show. For a shop: orders and revenue. For a social app: sign-ups and what people do. For any app: how the server is doing. Ask which one, and what is missing from it.

When the person already said exactly what they want, make that. Never make a dashboard nobody asked for.

## 2. What makes a dashboard worth watching

- **One dashboard, one audience.** The founder's numbers and the server's health are two dashboards, not one crowded one.
- **The numbers that matter first.** A top row of three to five numbers, then how they move over time, then how they break down.
- **A number says more next to its past.** Give the main numbers `compare: true`, so the person reads "up 9% on last week" and not only "312".
- **The type says what kind of answer it is.**

  | The person wants to know | Type |
  |---|---|
  | How much, right now | number |
  | How close to a limit or a goal | gauge, with max |
  | How it moves, day by day | bars |
  | How it moves, with no gaps (memory, a running total) | line, or area when the size of it matters |
  | What it is made of, a few parts of one whole (up to about six) | donut or pie |
  | What it is made of, many parts, or parts to compare | rows |
  | Whether two things move together (orders and revenue, requests and memory) | combo: both in one chart |
  | What a total is made of, over time (requests from the API and from cloud code) | combo of stacked bars |
  | Whether each of several things is fine (services, regions, jobs, integrations) | status, as a list or as tiles |
  | Where in the world (users, orders, visits by country) | map |
  | Two or three values for each of several things (spend and revenue by channel) | groups, side by side |
  | How a whole splits, for each of several things (visits by device, each quarter) | groups, as shares |

  A pie of twelve slices says nothing: use rows. Do not show the same thing twice in two types.

  A combo is for a question, not for saving room: "did revenue follow orders?", "did memory rise with requests?". Put two things of different sizes on two scales (one on the right), or the smaller one is a flat line at the bottom. Three things at most read well; four is the limit.
- **A status is a word, not a number.** For "is everything up?" use a status widget: one entry per thing, with the state as the app words it (ok, degraded, Major Outage). Tiles for a wall, a list beside other widgets. The usual words get their colour by themselves; for the app's own words say what they mean with states. Keep the states few and the same across things, or the wall is a patchwork.
- **A number says what it counts.** "0 apps", "38 req/s": give a plain number its word with unit. Money takes a currency, sizes take the format bytes and are shown as KB, MB or GB by themselves.
- **A number that can go wrong says when.** Errors an hour, a queue that grows, stock that runs low: give the number levels (warning, bad) and its tile turns amber and red by itself. Ask the person where "worth a look" and "wrong" begin; do not guess the levels.
- **A number is more with its past.** Give the main numbers trend: true and each tile shows how it moved lately. It needs a past: a platform metric has one, a prepared number has one when its rows carry a time.
- **Mark what happened.** When the person says "we launched on the 3rd" or "the campaign ran last week", put it in the dashboard's marks: every chart over time then shows the moment, and a jump in a line explains itself. Only what they told you, with the date they gave. Set deploys to true when they want to read numbers against releases of their code.
- **A map needs a country on each object.** Look for a field that already holds one (country, countryCode, locale). Two letters (BG) and English names both work; a city, a language or free text do not. When the app has no such field, say so and offer to save the country at sign-up from now on: do not guess a country from an IP address, a phone number or a name, and do not show where single people are, only counts.
- **Live is for what should move while someone looks.** Orders coming in, a queue, the state of services: a number the app keeps ready can be live (live: true), and it follows the app within two seconds. It needs a save trigger or a job that keeps the number up to date; a number that changes once a day gains nothing from being live. Up to eight on a dashboard: make the few that matter live, not all of them.
- **A limit is a target.** Memory near the engine's limit, a goal for the month: give the widget a target and it warns by itself.
- **Every widget says what it is.** Give each one an about: a sentence or two, in the person's words, on what it shows and how it is counted ("Orders with the status paid, counted the moment an order is saved. Refunds take one off."). Anyone on the team can open it behind the widget's info icon, so write it for someone who was not in this conversation. SashiDo adds where the number comes from by itself.
- **Titles in the person's words.** "Paid orders today", not "Order count where status is paid".
- **A TV is read from across a room.** Twelve widgets at most, and nothing that needs explaining.
- **Ask where "today" begins.** Set the dashboard's timezone to where its people are.

## 3. Where each number comes from

| The number | Source | Notes |
|---|---|---|
| Requests, traffic, storage, CPU, memory, restarts | `platform` | SashiDo measures these for every app. Nothing to prepare. |
| A count, a sum or an average on a class of up to 50,000 objects | `data` | Asked of the app each time the dashboard refreshes. Filters are "equal to" only. |
| Anything on a larger class, and any number that should be fresh the moment something happens | `prepared` | The app keeps the number ready. See the next section. |
| Something that must be worked out when asked (a call to another service, a formula over several classes) | `function` | A cloud function of the app. See below. |
| One number as a share of another | `ratio` | Divides two number widgets of the same dashboard. |

Unsure whether a class is small enough? Use `data`, save, and read what the widget says: it refuses a class that is too large and names the way out.

## 4. Numbers the app keeps ready

Large classes and live counters are not counted when the dashboard is looked at. The app keeps the numbers in one small class, the dashboard reads them.

**The class is the same in every app. Do not invent another name or other fields.**

| | |
|---|---|
| Class | SashiDoDashboardStat |
| key (String) | which number this is |
| value (Number) | the number |
| t (Date) | for bars and a line: the start of the day or hour the value is of |
| label (String) | for rows: what the value is of |

Make it with `create_class` before any code writes to it, with access `serverOnly`: only the server reads and writes it.

**Keys are named the same way everywhere:** what it is, a dot, which measure, in lower case. `orders.paid` for one number, `orders.by-day` for points, `orders.by-status` for rows, `revenue.today`, `users.active`. A widget of the source `prepared` names the key and nothing else.

Three shapes:

- **One number:** one row for the key. The code changes its value.
- **Points over time:** one row for the key and each day (or hour), with t at the start of that day.
- **Rows:** one row for the key and each label.

Two ways to keep them, written and deployed as the `server-code` skill says:

- **A save trigger, for a number that should be fresh.** When an order is saved as paid, add one to the row of `orders.paid` and to today's row of `orders.by-day`. Use the increment operation, not "read, add, save": two saves at the same moment must both count. Write with the master key. Catch every error: a counter that fails must never make the person's order fail.
- **A job, for what needs a pass over the data** (a sum over a large class, a number of active users). It works in steps and remembers where it stopped, so each run reads only what is new. Schedule it with `schedule_job`.

A new counter starts at zero while the class already holds history. Fill it once with a job that counts what is there, then let the trigger keep it.

**Counters need no lock.** SashiDo adds up the rows of the same key and the same time (or label). Two saves at the same moment that both find no row yet each make one and add to it: nothing is lost, the dashboard shows their sum. So a trigger only ever does one thing, "find the row or make it, then add to it", and never reads a number to write it back.

Two rules follow from that:

- **A key has one shape and one kind of writer.** It is either added to (a counter, by triggers) or set (a number a job works out). A number that is set has exactly one row, made and overwritten by its one job; adding up would double it if there were two.
- **Keep the rows few.** A dashboard reads at most the last 30 days. So: one row per key and hour (or day), or per minute when a moment matters, never one row per event.
- **Ask what one point should be** when there are more readings than fit in a chart (400), and write it as `every` and `take`: the sum of every hour for orders, the average or the highest of every 5 minutes for people online. The chart says which it shows; say it to the person too, so nobody reads one for the other.
- **How long the history is kept is the person's decision.** Nothing deletes old rows by itself, so nothing is ever lost, and the class grows. Say so when you set a counter up, and offer a job that deletes points older than a time they choose (three months, a year, never). Write the job only when they want it, with the time they said. Do not delete history on your own.
- **The name is fixed.** The class is SashiDoDashboardStat in every app, so that it never meets a class of the app's own. Do not use another name and do not keep anything else in it.
- **To take something back, add a negative amount** (an order refunded: add -1). Never delete a row to correct a counter.

```js
// One number, kept fresh by a trigger. SashiDoDashboardStat is server-only.
async function addTo(key, amount, extra = {}) {
  const query = new Parse.Query('SashiDoDashboardStat').equalTo('key', key);
  Object.keys(extra).forEach((field) => query.equalTo(field, extra[field]));
  const row = (await query.first({ useMasterKey: true })) || new Parse.Object('SashiDoDashboardStat', { key, value: 0, ...extra });
  row.increment('value', amount);
  await row.save(null, { useMasterKey: true });
}

Parse.Cloud.afterSave('Order', async (request) => {
  try {
    const paidNow = request.object.get('status') === 'paid' && (!request.original || request.original.get('status') !== 'paid');
    if (paidNow) {
      const day = new Date(); day.setUTCHours(0, 0, 0, 0);
      await addTo('orders.paid', 1);
      await addTo('orders.by-day', 1, { t: day });
    }
  } catch (e) {
    console.error('dashboard counter', e.message);
  }
});
```

Older Parse Server versions write triggers differently: the `server-code` skill says how for the app's version.

### States of things

A status widget reads the same class under a key, one row per thing:

| Field | Holds |
|---|---|
| key | which list this is, e.g. services.status |
| label | the thing: "Payments API" |
| status | the state it is in, a text: "ok" |
| value | optional: its place in the list (1, 2, 3); without it the list is by name |

The code that checks a thing (a job that calls each service, a trigger on the class that already holds the state) finds the row of that key and label and sets its status. Change the row, do not add one per check: the newest row of a label counts, and old ones only pile up. The widget shows since when a state has held, from when the row last changed, so do not save a row whose status did not change.

When the app already has a class with one object per thing and its state in a field, do not copy it: use the source data with className, labelField and statusField.

## 5. A cloud function as a source

The function answers one of three shapes, by the widget's type: a number as `{ value }`, bars or a line as `{ points: [{ t, v }] }` (t is a date), rows as `{ rows: [{ label, value }] }`. Anything else is not drawn.

**It answers only the server.** Anyone holding the app's public keys can call a cloud function, so its first line refuses every caller without the master key:

```js
Parse.Cloud.define('dashboardRevenue', async (request) => {
  if (!request.master) throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, 'Not for clients.');
  // ... work it out, keep it quick: it is called on every refresh
  return { value: total };
});
```

It is called once per refresh of the dashboard, however many screens show it, and it has a few seconds to answer. If it needs longer, it is a job and a `prepared` number.

## 6. How fresh the numbers are

A dashboard refreshes by itself, every 30 seconds at the fastest. A widget marked live is looked at every two seconds while someone watches. Either way a number is only as fresh as what keeps it: one kept by a save trigger is right the moment something is saved, one kept by a job is as fresh as the job's last run. When the person asks for "live", make the number one a save trigger keeps, mark the widget live, and say that it follows within two seconds.

Reading what the app keeps ready costs the app nothing: it is read from the app's database, not through its Parse Server, so it is no request and no work for the engines. A number counted directly on a class, and a cloud function, are asked of the app at every refresh.

## 7. What never goes on a dashboard

A dashboard may hang on a wall. Sessions, devices and the fields that identify a person are refused by SashiDo. Hold to the same line in what you prepare: no names, emails or phone numbers as labels of rows, no single person's activity. Count people, do not list them.

## 8. Save, check, hand over

1. `save_board`. What you save is a draft: nothing that is shown changes, and no TV shows it. It answers with what each widget of the draft shows now.
2. A widget that has nothing to show says why. Fix what it names (a wrong field, a class to prepare) and save again, until every widget has numbers, or tell the person what the app has to prepare first.
3. Check the numbers are the ones meant: `query_objects` on a small class, or the person's own sense of "we had about 40 orders today".
4. Hand it over. Tell the person the draft waits for them under Metrics > Dashboards: they look at it and press Keep, which makes it the next version, or Discard, which leaves the dashboard as it was. You cannot keep or discard for them, and do not say "done" before they kept it. If they want something different, save again: the new draft replaces the old one.
5. After it is kept, a TV is linked there by them: "Show on a TV", then the code the TV shows at the dashboard's address with /screen at the end. You cannot link a screen for them.
6. Write into the app's memory (remember) which keys of SashiDoDashboardStat are kept, and by which trigger or job. The next conversation needs it.

## 9. Changing a dashboard later

- Read it with `get_board`, change the description, send it back whole with its id. What you leave out is gone. This writes a draft beside what the dashboard shows; the TVs keep showing the last version until the person keeps the draft.
- When it already has a draft, `get_board` gives you the draft: go on from it, unless the person wants to start over from what is shown.
- Every kept draft is a version (the last 20 stay). When a change turned out wrong, the person brings an earlier version back under Versions in the dashboard; you do not rebuild it from memory.
- Keep the ids of the widgets that stay.
- Do not rename a key that a widget uses. Add a new key, move the widget, then stop writing the old one.
- When a widget goes, say whether the trigger or job that fed it goes too. Code that counts for nobody still costs a write on every save.
- `arrange_boards` puts the tabs in the order the person asked for: give every dashboard's id, the first one first. Only when they ask; they can also drag a tab themselves. It is not a draft and needs nobody to keep it.
- `delete_board` only when the person asked for it.
