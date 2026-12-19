---
name: diagnose
description: Find why an app on SashiDo is slow, failing, restarting or behaving differently, from its metrics, errors, deployments and the server code that really runs. Use when the person says "it's slow", "it crashed", "it keeps restarting", "users get an error", "it worked yesterday", "what changed?", "do I need a bigger engine?", or pastes an error from their backend. Reads only; fixes only when asked.
---

# What is wrong with my app

Find the cause, show the evidence, say what would fix it. Follow the rules in the `backend` skill. Here the person usually knows their stack, so file names, line numbers and numbers with units are welcome; keep the conclusion in plain words.

Everything in steps 1 to 3 only reads, and works with a read-only token.

## 1. Get the facts

Start from what the person reported, and get the time it started if they know it.

- **Slow, restarting, out of memory, "do I need a bigger engine"**: `get_process_metrics` first. It shows CPU, memory, event loop lag and restarts over time, the limits, and what stands out.
- **An error, something fails**: `get_error_logs` first. An error names the function or the kind of data and the message.
- **"It worked before", "what changed"**: `get_deployment_info` first. It shows what started each deployment (a build and its commit, a setting, an environment variable) and who.
- **"It got slower over weeks", "did traffic grow?", "the database is big"**: `get_app_metrics` first. It shows requests, traffic, database and file storage by day, the change over the period and the highest day.
- **Not answering at all, or "my classes and code are gone"**: `check_app_health`, and when it fails `get_server_report`. It is read without the app's server: what the containers print, with the lines before a crash that never reach the logs, how the process ended, what the last build changed, the variables the code reads that are not set. The data is in the database and is not gone; say so first. If the last build failed, `list_builds` and `get_build_log`.

Then get the other two. The answer is almost always where they meet.

## 2. Line them up in time

Put on one timeline: when the symptom started (metrics, first error), and what changed just before (deployments, settings, scaling). Use `get_audit_log` when you need who did something and through what.

Typical pictures:

| What you see | Likely cause |
|---|---|
| Memory climbs steadily after a deploy and never comes down; restarts at the limit | A leak in the code of that deploy |
| CPU at the limit, event loop lag high, in step with traffic | Too little engine for the load, or one heavy operation |
| Event loop lag high with CPU low | Something blocking: a synchronous call, a huge query result |
| Errors start exactly at a deployment | That deployment: its commit or its changed setting |
| Restarts with no memory growth | A crash: the error log has the stack, or `get_server_report` when it crashes before the logs are written |
| `api` is "Starting" for minutes | Something that runs when the cloud code loads does not end: a connection or a request it waits for, often because a variable is not set. The last line the container printed tells how far it got |
| Nothing changed on our side, errors on calls to another service | That service, or its key in the environment variables |
| Requests a day grew steadily, CPU with them | Load: more engines or a bigger one, after checking for one heavy query |
| Objects and index size grew, queries got slower, requests did not | A query without an index for its filter: `get_app_advice` names it; `list_indexes` shows what the class has, `check_index` what a new one would do, `create_index` asks for it |

No change near the start is also a finding: say it, and look at load and data growth with `get_app_metrics`: requests that doubled, or a database that grew past what its indexes cover, explain a slowdown that no deployment does.

`get_process_metrics` and `get_app_metrics` answer different questions. The first is the engines, by the minute: CPU, memory, lag, restarts. The second is the app's use, by days in UTC; the last day can be today, still being counted. More requests with the same code means load; the same requests with more CPU means the code or the data.

## 3. Read the code that really runs

`list_cloud_files`, then `read_cloud_code` for the file the error or the deploy points to. This is the deployed code, which can differ from the local checkout: if they differ, that itself may be the answer.

Find the lines. If you can reproduce it safely with `call_cloud_function`, do it only when the function changes nothing, or ask first.

## 4. Answer

Cause, evidence, fix, and what would not help:

> **A memory leak, since yesterday's 14:20 deploy.**
> Memory went from 412 MB to 947 MB and never came down; the app restarted twice overnight.
> The cause is in `cloud/functions.js`, line 88: a list that grows with every request.
> A bigger engine would only buy time. I can fix the line.

If you are not sure, say what you know, what you suspect and what would confirm it. Don't present a guess as the cause.

## 5. Fix, if asked

- **In the code**: change it in the repository. It goes live with a push; then `wait_for_deployment`, and look at the same metric or error again after a few minutes to see that it is gone. Say what you saw.
- **A bigger engine, more instances, high availability**: these change the bill and only the app's owner can do them. Say what it would change and that the bill changes with it, and ask before calling them. Recommend them only when the evidence is load, not a fault in the code.
- **A restart** (`deploy_app`) clears a leak for a while and fixes nothing. Offer it as a stopgap, and say that it is one.

## 6. When it is not theirs to fix

Some causes are on SashiDo's side, or cannot be seen with these tools: the app does not answer and nothing in its builds, deployments or logs says why; a build fails in a step the person's code does not reach; the numbers are healthy and the fault remains. Then say that plainly, and offer to write to SashiDo support for them.

`contact_support` sends a request in the person's name; the answer comes to their email. It needs a token that may do it (the scope `support:write`); without the tool, give them the text to send from the dashboard's help button.

1. Write it for someone who has not seen this conversation. The message says in plain words what happens and what the person needs. Everything you found goes in `debug`, in its parts, so support has the full picture and does not start by asking for it:
   - `happened` and `expected`: exactly what is seen, and what should be;
   - `since`: when it started or was last fine, in UTC, and what changed then (a deployment, a setting);
   - `steps`: how to see it again;
   - `errors`: the messages word for word, with their codes;
   - `ids`: of what failed (a request, a build, a deployment, a push, an object);
   - `checked`: each thing you looked at and what it showed, with its number;
   - `logs` and `code`: only the lines that matter, with times, files and line numbers;
   - `environment`: the SDK and its version, the platform, the device or browser.
   Fill every part you have. The platform adds what it knows of the app by itself (its version, region, last deployment).
2. Leave out every secret: no key, token, password or connection string. Leave out other people's data from the app.
3. Call it once without `confirmed`: it sends nothing and gives the text back, the debug information included. Show the person all of it and ask.
4. After their yes, call it with `confirmed: true`. Tell them the request's number and that the answer comes by email.

Do not use it for what the tools can answer, to ask how to do something the docs cover, or twice for the same problem: an account has five a day.
