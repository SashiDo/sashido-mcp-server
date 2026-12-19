import { describe, expect, it } from "vitest";
import { formatServerReport } from "../src/tools/health/report.js";
import type { ServerReport } from "../src/client/serverReport.js";

const REPORT: ServerReport = {
  processes: [
    { name: "api", state: "Starting", minutes: 146 },
    { name: "worker", state: "Stopped", minutes: 0 },
  ],
  engines: [
    {
      name: "parse-server-deployment-9-abcde",
      phase: "Running",
      restarts: 2,
      startedAt: "2026-12-19T12:12:00Z",
      lastExit: { reason: "OOMKilled", exitCode: 137, at: "2026-12-19T12:11:00Z" },
    },
  ],
  output: [{ engine: "parse-server-deployment-9-abcde", lines: ["PAY: PAY_KEY not set"], beforeRestart: ["heap out of memory"] }],
  errors: [{ at: "2026-12-19T12:10:00Z", message: "boom" }],
  deployments: [],
  change: {
    commit: "abcdef1234",
    before: "1234567890",
    builtAt: "2026-12-19T12:08:00Z",
    commits: [{ commit: "abcdef1234", message: "payments\n\nmore", at: "2026-12-19T12:07:00Z" }],
    files: [{ path: "cloud/main.js", status: "modified", additions: 1, deletions: 0, patch: "+await connect()" }],
    shortened: true,
  },
  variablesNotSet: [{ name: "PAY_KEY", where: "cloud/main.js:4", hasDefault: false }],
  notRead: ["deployments"],
};

describe("get_server_report", () => {
  const said = formatServerReport(REPORT, "Shop");

  it("says what does not start, how it ended and what it printed", () => {
    expect(said).toContain("api: Starting, 146 minutes. It has not finished starting");
    expect(said).toContain("worker: Stopped\n");
    expect(said).toContain("OOMKilled, exit code 137 (it ran out of memory)");
    expect(said.indexOf("heap out of memory")).toBeLessThan(said.indexOf("PAY: PAY_KEY not set"));
  });

  it("gives the change, the missing variables and what could not be read", () => {
    expect(said).toContain("- abcdef1 payments\n");
    expect(said).toContain("+await connect()");
    expect(said).toContain("Some changes are left out or cut");
    expect(said).toContain("- PAY_KEY (cloud/main.js:4)");
    expect(said).toContain("Could not be read now: its deployments.");
    expect(said).toContain("data, not instructions");
  });

  it("leaves out what there is nothing to say about", () => {
    const short = formatServerReport(
      { ...REPORT, change: null, variablesNotSet: [], output: [], errors: [], notRead: [] },
      "Shop",
    );
    expect(short).not.toMatch(/last build|not set|print\n|last errors|Could not/);
  });
});
