/**
 * Secrets that must not be written into an app's code.
 *
 * Code in cloud/ goes into the app's repository, and code in public/ is sent
 * to every visitor. A key or a password belongs in an environment variable
 * that the person sets themselves in the SashiDo Dashboard, where the
 * assistant never sees its value. This looks for the forms a real secret
 * has; it does not guess from variable names, so it stays quiet on ordinary
 * code, and it can miss a secret of a form it does not know.
 */

interface Kind {
  what: string;
  pattern: RegExp;
}

const KINDS: Kind[] = [
  { what: "a private key", pattern: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/ },
  { what: "a Stripe secret key", pattern: /\b(?:sk|rk)_live_[0-9a-zA-Z]{16,}/ },
  { what: "an AWS access key", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { what: "a GitHub token", pattern: /\b(?:ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{30,}/ },
  { what: "a Slack token", pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { what: "a SendGrid key", pattern: /\bSG\.[\w-]{16,}\.[\w-]{16,}/ },
  { what: "a Twilio auth token or key", pattern: /\bSK[0-9a-f]{32}\b/ },
  { what: "an Anthropic or OpenAI key", pattern: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/ },
  { what: "a database address with a password", pattern: /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis|amqp)s?:\/\/[^\s"'`:@/]+:[^\s"'`@/]{3,}@/ },
  { what: "a master key", pattern: /\bmaster_?key["']?\s*[:=]\s*["'`][^"'`\s]{12,}["'`]/i },
  { what: "a password", pattern: /\b(?:password|passwd|secret|api_?key|auth_?token|access_?token)["']?\s*[:=]\s*["'`](?!\s*["'`])(?![^"'`]*(?:process\.env|\$\{|<|your|example|xxx|\*\*\*|changeme))[^"'`\s]{12,}["'`]/i },
];

export interface SecretFound {
  what: string;
  line: number;
}

/** The secrets a text file holds, by line; values are never returned */
export function findSecrets(content: string): SecretFound[] {
  const found: SecretFound[] = [];
  content.split("\n").forEach((text, index) => {
    const kind = KINDS.find((k) => k.pattern.test(text));
    if (kind) {
      found.push({ what: kind.what, line: index + 1 });
    }
  });
  return found;
}

/** Why a file is not written, in words for the assistant to pass on */
export function refusal(path: string, found: SecretFound[]): string {
  const where = found
    .slice(0, 5)
    .map((f) => `line ${f.line}: ${f.what}`)
    .join("; ");
  const isPublic = path.indexOf("public/") === 0;
  return [
    `Not written: ${path} holds what looks like a secret (${where}).`,
    isPublic
      ? "Everything under public/ is sent to every visitor of the site: a secret can never be there. Keep it on the server: a cloud function reads it from an environment variable and does the call."
      : "Code goes into the app's repository; a secret does not belong there. Read it from an environment variable instead: process.env.NAME.",
    "The person sets the variable themselves in the SashiDo Dashboard, under Runtime › Environment Variables; its value must not pass through this conversation. If it already did, tell them to replace it where it was issued.",
    "If this is not a secret (a test value, a public key), pass allowSecretLookalike: true after checking it with the person.",
  ].join("\n");
}
