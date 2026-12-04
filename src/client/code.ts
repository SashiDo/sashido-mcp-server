/**
 * The code draft of an app, as the API tells it: files under cloud/ and
 * public/ written through the API, kept outside the app's repository until
 * they are published, and the operations that load them into the running app.
 */

export interface DraftAuthor {
  id: string;
  name?: string;
  /** Through what: the dashboard, an access token's name, an MCP client */
  via?: string;
}

export interface DraftFileEntry {
  path: string;
  size: number;
  sha256: string;
  at: string;
  by: DraftAuthor;
}

export interface DraftLimits {
  maxFileBytes: number;
  maxTotalBytes: number;
  maxFiles: number;
}

export interface CodeDraft {
  /** 0 when nothing was ever written */
  version: number;
  updatedAt: string | null;
  files: DraftFileEntry[];
  /** Paths the draft removes from what the repository holds */
  deletes: Array<{ path: string; at: string; by: DraftAuthor }>;
  totalBytes: number;
  limits?: Partial<DraftLimits>;
  settings?: DraftSettings;
  /**
   * What the app's container holds: the draft's version loaded in it, null
   * when none is, missing when the container could not be asked
   */
  loaded?: { version: number } | null;
  /**
   * Set while the container loads a version. atStart: the container started
   * and loads the draft again by itself; until it ends the app runs the
   * code of its last build
   */
  loading?: { version: number; since: string | null; atStart: boolean };
  /** Set when the last load in the container failed or was interrupted */
  lastLoad?: { version: number; error: string; at: string | null };
}

/** What the app's owner can turn on and off about the draft */
export interface DraftSettings {
  /** A container that starts takes the draft that last loaded and ran */
  restoreAtStart: boolean;
  /** one: an app with one container only; all: every container of the app */
  containers: "one" | "all";
  /**
   * An assistant that asks to save the draft for good does not save it: the
   * person does, in the Dashboard. Missing on an API that has no such setting
   */
  publishNeedsMe?: boolean;
}

export interface DraftFile {
  path: string;
  size: number;
  sha256: string;
  /** text as it is, anything else as base64 */
  encoding: "utf8" | "base64";
  content: string;
}

/** A file as the app's repository has it, told by the app's container */
export interface RepositoryFile {
  path: string;
  /** false: the repository does not have this file */
  found: boolean;
  size?: number;
  encoding?: "utf8" | "base64";
  content?: string;
  /** true: too large to show */
  notShown?: boolean;
}

export interface DraftChange {
  version: number;
  path: string;
  action: "write" | "delete" | "discard";
  size: number;
  at: string;
}

/** Loading the draft into the app's container, or restarting its processes */
export interface CodeOperation {
  id: string;
  kind: "apply" | "restart" | "publish" | "test";
  state: "running" | "done" | "failed";
  /** requested, loading, restarting, starting, publishing, testing, done, failed */
  stage: string;
  version?: number;
  processes: string[];
  startedAt: string;
  finishedAt?: string;
  seconds?: number;
  error?: string;
  /** For code that did not load: where in the app's files, nearest first */
  where?: string[];
  hint?: string;
  npm?: { exitCode: number | null; seconds: number; output: string };
  /** Apply: the app's own build step (its sashido-build script), when it ran */
  build?: { exitCode: number | null; seconds: number; output: string };
  /** Test: the end of what the app's tests printed */
  output?: string;
  /** Publish: the commit in the app's repository */
  commit?: string;
  /** Publish: the paths the commit changed */
  changed?: string[];
  /** Publish: false when the repository already held the draft */
  pushed?: boolean;
}
