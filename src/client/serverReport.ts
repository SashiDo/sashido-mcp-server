// GET /apps/{id}/server-report: why an app's server is down, read from its
// containers, its database and its repository, never from that server.

export interface ServerReport {
  processes: Array<{ name: string; state: string; minutes: number }>;
  engines: Array<{
    name: string;
    phase: string;
    restarts: number;
    startedAt?: string;
    waiting?: string;
    lastExit?: { reason: string; exitCode: number; at: string };
  }>;
  output: Array<{ engine: string; lines: string[]; beforeRestart?: string[] }>;
  errors: Array<{ at: string; message: string }>;
  deployments: Array<Record<string, unknown>>;
  change: {
    commit: string;
    before: string;
    builtAt: string;
    commits: Array<{ commit: string; message: string; at: string }>;
    files: Array<{ path: string; status: string; additions: number; deletions: number; patch?: string }>;
    shortened: boolean;
  } | null;
  variablesNotSet: Array<{ name: string; where: string; hasDefault: boolean }>;
  /** files in the code draft: they may be loaded over the built code */
  draftFiles?: string[];
  notRead: string[];
}
