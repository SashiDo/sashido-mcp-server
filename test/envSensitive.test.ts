import { describe, expect, it } from "vitest";
import { isSensitiveEnvValue, isSensitiveEnvVar, redactEnvVars } from "../src/tools/env/sensitive.js";

// Every value here is made up.

// in pieces: whole, GitHub takes the made-up address for a real one and refuses the push
const SLACK_LIKE = ["https://hooks.slack.com", "services", "T" + "0".repeat(8), "B" + "0".repeat(8), "X".repeat(24)].join("/");

describe("list_env_vars hides what is secret", () => {
  it("by the name of the variable", () => {
    for (const name of ["MASTER_KEY", "DB_PASSWORD", "API_TOKEN", "SMTP_PASS", "SENTRY_DSN", "SLACK_WEBHOOK_URI", "MY_HOOK", "MONGO_URL"]) {
      expect(isSensitiveEnvVar(name, "anything")).toBe(true);
    }
  });

  it("by the value, whatever the name: an address that works as a credential", () => {
    // found on 19 December 2026: a Slack webhook came back in clear
    expect(isSensitiveEnvVar("NOTIFY_URI", SLACK_LIKE)).toBe(true);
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

  it("shows the public keys a client app is shipped with", () => {
    const id = "aB3dE6gH9jK2mN5pQ8sT1vW4xY7zA0cD3fG6hJ9k";
    for (const name of ["APP_ID", "PARSE_APP_ID", "APPLICATION_ID", "CLIENT_KEY", "PARSE_JAVASCRIPT_KEY", "JS_KEY", "DOTNET_KEY", "NEXT_PUBLIC_PARSE_APP_ID", "TURNSTILE_SITE_KEY"]) {
      expect([name, isSensitiveEnvVar(name, id)]).toEqual([name, false]);
    }
    expect(isSensitiveEnvVar("STRIPE_PUBLISHABLE_KEY", "pk_live_madeup")).toBe(false);
  });

  it("does not trust a public name that holds a secret", () => {
    for (const name of ["MASTER_KEY", "REST_API_KEY", "WEBHOOK_KEY", "CLIENT_SECRET", "PUBLIC_MASTER_KEY", "NEXT_PUBLIC_SECRET"]) {
      expect([name, isSensitiveEnvVar(name, "aB3dE6gH9jK2mN5pQ8sT1vW4")]).toEqual([name, true]);
    }
    expect(isSensitiveEnvVar("CLIENT_KEY", "sk_live_madeup")).toBe(true);
    expect(isSensitiveEnvVar("VITE_DB", "mongodb://app:made-up@db.example.com/app")).toBe(true);
  });

  it("redacts the value and keeps the name", () => {
    expect(redactEnvVars([
      { name: "NODE_ENV", value: "production" },
      { name: "NOTIFY_URI", value: SLACK_LIKE },
    ])).toEqual([
      { name: "NODE_ENV", value: "production" },
      { name: "NOTIFY_URI", value: "[REDACTED]" },
    ]);
  });
});
