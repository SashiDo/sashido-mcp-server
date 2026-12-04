import { CodeDraft, CodeOperation, DraftSettings } from "../../client/code.js";

export function size(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const who = (by?: { name?: string; via?: string }) =>
  by && (by.name || by.via) ? ` by ${[by.name, by.via && `via ${by.via}`].filter(Boolean).join(" ")}` : "";

/** The last lines of npm's output: where it says what went wrong */
function npmTail(output: string, lines = 15): string[] {
  const all = output.trim().split("\n");
  return all.slice(-lines).map((line) => `    ${line}`);
}

/** A publish: the draft put into the app's repository as one commit */
function describePublish(op: CodeOperation): string[] {
  if (op.state === "running") {
    return [`Publishing draft version ${op.version} to the app's repository: ${op.stage} (operation ${op.id}, started ${op.startedAt}).`];
  }
  const took = op.seconds !== undefined ? ` in ${op.seconds} s` : "";
  if (op.state === "failed") {
    const lines = [`❌ Draft version ${op.version} was not published${took}: ${op.error || "unknown error"}`];
    return op.hint ? [...lines, op.hint] : lines;
  }
  if (op.pushed === false) {
    return [`The app's repository already held draft version ${op.version}: nothing was pushed, and the draft is emptied.`];
  }
  const changed = op.changed || [];
  return [
    `Draft version ${op.version} is in the app's repository${took}: commit ${(op.commit || "").slice(0, 10)}, ${changed.length} file${changed.length === 1 ? "" : "s"} changed.`,
    ...changed.slice(0, 30).map((p) => `  ${p}`),
    "The draft is emptied. The app now builds and deploys from the repository by itself: wait_for_deployment says when it serves.",
  ];
}

/** A run of the app's own tests, with the end of what they printed */
function describeTest(op: CodeOperation): string[] {
  if (op.state === "running") {
    return [`Running the app's tests: ${op.stage} (operation ${op.id}, started ${op.startedAt}).`];
  }
  const took = op.seconds !== undefined ? ` in ${op.seconds} s` : "";
  const of = op.version ? ` with draft version ${op.version}` : "";
  const printed = op.output ? ["What they printed, the end of it:", ...npmTail(op.output, 40)] : [];
  if (op.state === "done") {
    return [`The app's tests passed${of}${took}.`, ...printed];
  }
  const lines = [`❌ ${op.error || "The app's tests did not pass."}${took ? ` (${took.trim()})` : ""}`, ...printed];
  if (op.hint) {
    lines.push(op.hint);
  }
  if (op.version) {
    lines.push(`Draft version ${op.version} is not published while its tests do not pass.`);
  }
  return lines;
}

/** What an operation has become, in words, with what to do next */
export function describeOperation(op: CodeOperation): string[] {
  if (op.kind === "publish") {
    return describePublish(op);
  }
  if (op.kind === "test") {
    return describeTest(op);
  }
  const what = op.kind === "apply" ? `Loading draft version ${op.version} into the running app` : `Restarting ${op.processes.join(" and ") || "the app"}`;
  if (op.state === "running") {
    return [`${what}: ${op.stage} (operation ${op.id}, started ${op.startedAt}).`];
  }
  const took = op.seconds !== undefined ? ` in ${op.seconds} s` : "";
  if (op.state === "done") {
    const lines = [
      op.kind === "apply"
        ? op.processes.length
          ? `Draft version ${op.version} is loaded and the app answers with it (${op.processes.join(", ")} restarted${took}).`
          : `Draft version ${op.version} is loaded${took}. Only the website's files changed, so nothing was restarted: the app kept answering.`
        : `Restarted ${op.processes.join(" and ")}${took}; the app answers.`,
    ];
    if (op.npm) {
      lines.push(`npm install ran (${op.npm.seconds} s) because package.json changed.`);
    }
    if (op.build) {
      lines.push(`The app's build step (sashido-build) ran (${op.build.seconds} s).`);
    }
    return lines;
  }
  const lines = [`❌ ${op.kind === "apply" ? `Draft version ${op.version} was not loaded` : "The restart failed"}${took}: ${op.error || "unknown error"}`];
  if (op.where && op.where.length) {
    lines.push(`Where, nearest first: ${op.where.join(", ")}`);
  }
  if (op.npm && op.npm.exitCode !== 0) {
    lines.push(`npm install ended with code ${op.npm.exitCode}. Its last lines:`, ...npmTail(op.npm.output));
  }
  if (op.build && op.build.exitCode !== 0) {
    lines.push(`The app's build step (sashido-build) ended with code ${op.build.exitCode}. Its last lines:`, ...npmTail(op.build.output, 30));
  }
  if (op.hint) {
    lines.push(op.hint);
  }
  return lines;
}

/**
 * A publish that saved nothing because the app's owner saves code
 * themselves: where the request waits and what to do meanwhile
 */
export function describePublishWaits(waiting: { requestId: string; next: string; version: number }): string {
  return [
    `⏳ Nothing was committed: in this app the person does Commit & Deploy themselves. Draft version ${waiting.version} now waits for them.`,
    "Where they answer: SashiDo Dashboard › the app › Coding with AI, under what needs them. They look the changes over there and press Commit & Deploy, or say no.",
    waiting.next,
    `Tell the person this in one plain sentence. Then get_request with ${waiting.requestId} shows their answer; once it is approved it names the operation, and wait_for_code with that operation says what the commit changed.`,
    `Request: ${waiting.requestId}`,
  ].join("\n");
}

/** What the app's owner turned on or off, in a line */
export function describeSettings(settings: DraftSettings): string {
  return [
    settings.restoreAtStart
      ? "A new container of the app takes the draft that last loaded and ran (restoreAtStart: on)."
      : "A new container of the app starts with the code of the repository, not the draft (restoreAtStart: off).",
    settings.containers === "all" ? "The draft is loaded into every container of the app." : "The draft is loaded into an app that runs one container.",
    settings.publishNeedsMe === undefined
      ? ""
      : settings.publishNeedsMe
        ? "Commit & Deploy is the person's: publish_code asks them in the Dashboard and commits nothing by itself (publishNeedsMe: on)."
        : "The person let assistants commit and deploy by themselves (publishNeedsMe: off): publish_code commits at once, so ask them first, every time.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Which version the app's container holds, when it could be asked */
function describeLoaded(draft: CodeDraft): string | null {
  if (draft.loaded === undefined) {
    return null;
  }
  if (draft.loading) {
    const since = draft.loading.since ? ` since ${draft.loading.since}` : "";
    return draft.loading.atStart
      ? `⏳ The app's container started again and is loading draft version ${draft.loading.version} by itself${since}: it installs the packages and runs the app's build step, which takes minutes. Until that ends the app answers with the code of its last build (what was published), not with the draft. Nothing is wrong and nothing has to be done: say so to the person, and look again with get_code_status in a few minutes.`
      : `⏳ Draft version ${draft.loading.version} is being loaded into the app${since}. Until that ends the app answers with what it ran before.`;
  }
  if (draft.lastLoad) {
    const at = draft.lastLoad.at ? ` (${draft.lastLoad.at})` : "";
    const runs = draft.loaded ? `version ${draft.loaded.version} of the draft` : "the code of its last build (what was published), not the draft";
    return `❌ The last load of draft version ${draft.lastLoad.version} into the app did not end well${at}: ${draft.lastLoad.error} The app runs ${runs}. Tell the person; apply_code loads the draft again and shows why it fails.`;
  }
  if (draft.loaded === null) {
    return "The app runs nothing of the draft now: apply_code loads it.";
  }
  return draft.loaded.version === draft.version
    ? `The app runs this version of the draft (${draft.version}).`
    : `The app runs version ${draft.loaded.version} of the draft; the draft is now version ${draft.version}: apply_code loads it.`;
}

/** The draft's files, what it removes, its size against the limits, and the last operation */
export function describeDraft(draft: CodeDraft, last: CodeOperation | null): string[] {
  if (!draft.files.length && !draft.deletes.length) {
    const lines = ["The draft is empty: the app runs the code of its repository."];
    return last ? [...lines, "", "Last operation:", ...describeOperation(last)] : lines;
  }
  const limits = draft.limits || {};
  const lines = [
    `Draft version ${draft.version}, changed ${draft.updatedAt}: ${draft.files.length} file${draft.files.length === 1 ? "" : "s"}, ${size(draft.totalBytes)}${limits.maxTotalBytes ? ` of ${size(limits.maxTotalBytes)}` : ""}.`,
    ...draft.files.map((f) => `  ${f.path}  ${size(f.size)}  ${f.at}${who(f.by)}`),
  ];
  if (draft.deletes.length) {
    lines.push("Removes from what the repository holds:", ...draft.deletes.map((d) => `  ${d.path}  ${d.at}${who(d.by)}`));
  }
  if (limits.maxFileBytes) {
    lines.push(`Limits: ${size(limits.maxFileBytes)} a file${limits.maxFiles ? `, ${limits.maxFiles} files` : ""}.`);
  }
  if (draft.settings) {
    lines.push(describeSettings(draft.settings));
  }
  lines.push("");
  // a draft is easy to forget: it runs, so the work looks finished
  lines.push(
    `Not kept yet: this draft is not in the app's repository${draft.updatedAt ? ` (last changed ${draft.updatedAt})` : ""}. When the person is done with it, ask whether to keep it (publish_code) or throw it away (discard_code); don't leave it waiting unmentioned.`,
  );
  const loaded = describeLoaded(draft);
  if (loaded) {
    lines.push(loaded);
    if (last) {
      lines.push("Last operation:", ...describeOperation(last));
    }
    return lines;
  }
  if (!last) {
    lines.push("The draft was not loaded into the running app yet: apply_code does it.");
  } else if (last.kind === "apply") {
    lines.push("Last load:", ...describeOperation(last));
    if (last.state === "done" && last.version !== draft.version) {
      lines.push(`The draft has changed since (it is version ${draft.version}): apply_code loads it.`);
    }
  } else if (last.kind === "publish") {
    lines.push("Last operation:", ...describeOperation(last));
  } else {
    // only the last operation is known, and a restart says nothing about
    // which version of the draft the app runs
    lines.push(
      "Last operation:",
      ...describeOperation(last),
      "Which version of the draft the app runs is not known from a restart: apply_code loads the current one.",
    );
  }
  return lines;
}
