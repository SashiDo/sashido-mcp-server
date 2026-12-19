import { describe, expect, it } from "vitest";
import { isSensitiveEnvValue, isSensitiveEnvVar, redactEnvVars } from "../src/tools/env/sensitive.js";

// Every value here is made up.

describe("list_env_vars hides what is secret", () => {
  it("by the name of the variable", () => {
    for (const name of ["MASTER_KEY", "DB_PASSWORD", "API_TOKEN", "SMTP_PASS", "SENTRY_DSN", "SLACK_WEBHOOK_URI", "MY_HOOK", "MONGO_URL"]) {
      expect(isSensitiveEnvVar(name, "anything")).toBe(true);
    }
  });

  it("by the value, whatever the name: an address that works as a credential", () => {
    // found on 19 December 2026: a Slack webhook came back in clear
    expect(isSensitiveEnvVar("NOTIFY_URI", "https://hooks.slack.com/services/made-up")).toBe(true);
    expect(isSensitiveEnvVar("ALERTS", "https://discord.com/api/webhooks/123456789012345678/abcDEF123ghiJKL456mnoPQR789stu")).toBe(true);
    expect(isSensitiveEnvVar("STORE", "mongodb://app:made-up@db.example.com:27017/app")).toBe(true);
    expect(isSensitiveEnvVar("QUEUE", "redis://queue.example.com:6379/0")).toBe(true);
    expect(isSensitiveEnvVar("FEED", "https://user:made-up@feed.example.com/in")).toBe(true);
    expect(isSensitiveEnvVar("CALLBACK", "https://api.example.com/in?access_token=made-up")).toBe(true);
    expect(isSensitiveEnvVar("CALLBACK", "https://api.example.com/in/9f8e7d6c5b4a39281706f5e4d3c2b1a0")).toBe(true);
  });

  it("by the value: keys, signed tokens and long random text", () => {
    expect(isSensitiveEnvValue("sk-proj-madeupmadeupmadeup")).toBe(true);
    expect(isSensitiveEnvValue("xoxb-0000-made-up")).toBe(true);
    expect(isSensitiveEnvValue("ghp_madeupmadeupmadeupmadeup")).toBe(true);
    expect(isSensitiveEnvValue("eyJhbGciOiJ.eyJzdWIiOiIx.c2lnbmF0dXJl")).toBe(true);
    expect(isSensitiveEnvValue("-----BEGIN RSA PRIVATE KEY-----\nmade up\n-----END RSA PRIVATE KEY-----")).toBe(true);
    expect(isSensitiveEnvValue("9f8e7d6c5b4a39281706f5e4d3c2b1a0")).toBe(true);
    expect(isSensitiveEnvValue("aB3dE6gH9jK2mN5pQ8sT1vW4")).toBe(true);
  });

  it("keeps plain configuration readable", () => {
    const plain: Array<[string, string]> = [
      ["NODE_ENV", "production"],
      ["MAX_UPLOAD_SIZE", "20mb"],
      ["SERVER_URL", "https://pg-app-8q0zmyz1axs982kpychecqsdsrlzfv.scalabl.cloud/1/"],
      ["PUBLIC_SERVER_URL", "https://api.example.com/1/"],
      ["SITE", "https://www.example.com/pricing?plan=pro"],
      ["REGION", "eu-west-3"],
      ["FEATURE_FLAGS", "new-checkout,dark-mode"],
      ["TIMEOUT_MS", "15000"],
      ["GREETING", "Hello and welcome to the shop"],
      ["EMPTY", ""],
    ];
    for (const [name, value] of plain) {
      expect([name, isSensitiveEnvVar(name, value)]).toEqual([name, false]);
    }
  });

  it("redacts the value and keeps the name", () => {
    expect(redactEnvVars([
      { name: "NODE_ENV", value: "production" },
      { name: "NOTIFY_URI", value: "https://hooks.slack.com/services/made-up" },
    ])).toEqual([
      { name: "NODE_ENV", value: "production" },
      { name: "NOTIFY_URI", value: "[REDACTED]" },
    ]);
  });
});
