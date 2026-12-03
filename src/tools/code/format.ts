import { CodeDraft, CodeOperation } from "../../client/code.js";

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

/** What an operation has become, in words, with what to do next */
export function describeOperation(op: CodeOperation): string[] {
  if (op.kind === "publish") {
    return describePublish(op);
  }
  const what = op.kind === "apply" ? `Loading draft version ${op.version} into the running app` : `Restarting ${op.processes.join(" and ") || "the app"}`;
  if (op.state === "running") {
    return [`${what}: ${op.stage} (operation ${op.id}, started ${op.startedAt}).`];
  }
  const took = op.seconds !== undefined ? ` in ${op.seconds} s` : "";
  if (op.state === "done") {
    const lines = [
      op.kind === "apply"
        ? `Draft version ${op.version} is loaded and the app answers with it (${op.processes.join(", ")} restarted${took}).`
        : `Restarted ${op.processes.join(" and ")}${took}; the app answers.`,
    ];
    if (op.npm) {
      lines.push(`npm install ran (${op.npm.seconds} s) because package.json changed.`);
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
  if (op.hint) {
    lines.push(op.hint);
  }
  return lines;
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
  lines.push("");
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
