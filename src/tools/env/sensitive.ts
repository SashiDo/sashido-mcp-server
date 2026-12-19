// Which environment variables are shown as "[REDACTED]" by list_env_vars.
//
// A variable is hidden when its NAME says it holds a secret, or when its
// VALUE is one whatever the name is. The second rule was added on
// 19 December 2026: SLACK_WEBHOOK_URI came back in clear, because nothing in
// that name says "secret", yet the address itself lets anyone post to the
// channel. When in doubt a value is hidden: the person can read it in the
// Dashboard, and an assistant rarely needs more than the name.

const SENSITIVE_NAMES = [
  /key/i,
  /secret/i,
  /pass/i,
  /pwd/i,
  /token/i,
  /credential/i,
  /private/i,
  /auth/i,
  /cert/i,
  /signature/i,
  /salt/i,
  /webhook/i,
  /hook/i,
  /dsn/i,
  /database/i,
  /mongo/i,
  /postgres/i,
  /mysql/i,
  /redis/i,
  /smtp/i,
  /aws/i,
  /azure/i,
  /gcp/i,
  /stripe/i,
  /twilio/i,
  /sendgrid/i,
  /mailgun/i,
  /mandrill/i,
  /slack/i,
  /discord/i,
  /sentry/i,
];

// Addresses that work as a credential: whoever has one can post or call
const WEBHOOK_HOSTS = [
  /(^|\.)hooks\.slack\.com$/i,
  /(^|\.)discord(app)?\.com$/i,
  /(^|\.)webhook\.office\.com$/i,
  /(^|\.)hooks\.zapier\.com$/i,
  /(^|\.)api\.telegram\.org$/i,
  /(^|\.)ingest\.sentry\.io$/i,
];

const SECRET_PARAM = /(key|secret|token|sig|signature|pass|password|auth|code)$/i;

// What well-known keys start with
const KEY_PREFIXES = /^(sk|pk|rk)[-_](live|test|proj|ant)?|^xox[abprs]-|^gh[pousr]_|^github_pat_|^AKIA[0-9A-Z]{12}|^AIza|^SG\.|^glpat-|^npm_|^sashido_/;

const JWT = /^eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;

function urlOf(value: string): URL | null {
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    return null;
  }
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function urlCarriesSecret(url: URL): boolean {
  if (url.username || url.password) {
    return true;
  }
  if (WEBHOOK_HOSTS.some((host) => host.test(url.hostname))) {
    return true;
  }
  if (!/^https?:$/i.test(url.protocol)) {
    // mongodb://, redis://, amqp://, postgres://: a connection string
    return true;
  }
  for (const name of url.searchParams.keys()) {
    if (SECRET_PARAM.test(name)) {
      return true;
    }
  }
  // a long random part of the path is the secret of a webhook
  return url.pathname.split("/").some(looksRandom);
}

/** A long run of letters and digits with no words in it */
function looksRandom(text: string): boolean {
  if (text.length < 20 || /\s/.test(text) || !/^[A-Za-z0-9+/=_-]+$/.test(text)) {
    return false;
  }
  const digits = (text.match(/[0-9]/g) || []).length;
  const letters = (text.match(/[A-Za-z]/g) || []).length;
  if (digits < 2 || letters < 2) {
    return false;
  }
  // hex of 32 and more, or letters in both cases mixed with digits
  return /^[0-9a-f]{32,}$/i.test(text) || (/[a-z]/.test(text) && /[A-Z]/.test(text)) || text.length >= 32;
}

export function isSensitiveEnvValue(value: unknown): boolean {
  const text = String(value === undefined || value === null ? "" : value).trim();
  if (!text) {
    return false;
  }
  if (PRIVATE_KEY.test(text) || JWT.test(text) || KEY_PREFIXES.test(text)) {
    return true;
  }
  const url = urlOf(text);
  if (url) {
    return urlCarriesSecret(url);
  }
  return looksRandom(text);
}

// What every client app is shipped with: the app ID, the client, JavaScript
// and .NET keys, and what a name calls public. get_app gives these too. An
// assistant needs them to set a project up (the owner, 19 December 2026).
const PUBLIC_NAMES = [
  /(^|_)(APP|APPLICATION)_?ID$/i,
  /(^|_)(CLIENT|JAVASCRIPT|JS|DOT_?NET)_?KEY$/i,
  /^(NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC|NUXT_PUBLIC|PUBLIC)_/i,
  /(^|_)(PUBLISHABLE|SITE)_?KEY$/i,
];

// A name that says public does not make these public
const NEVER_PUBLIC = /secret|master|private|password|token|credential/i;

// Keys a service itself calls publishable
const PUBLISHABLE_VALUE = /^pk[-_](live|test)[-_]/;

function isPublicByName(name: string, value: unknown): boolean {
  if (NEVER_PUBLIC.test(name) || !PUBLIC_NAMES.some((pattern) => pattern.test(name))) {
    return false;
  }
  const text = String(value === undefined || value === null ? "" : value).trim();
  // a secret put under a public name by mistake is still hidden
  if (PUBLISHABLE_VALUE.test(text)) {
    return true;
  }
  const url = urlOf(text);
  return !(PRIVATE_KEY.test(text) || JWT.test(text) || KEY_PREFIXES.test(text) || (url && urlCarriesSecret(url)));
}

export function isSensitiveEnvVar(name: string, value?: unknown): boolean {
  if (isPublicByName(name, value)) {
    return false;
  }
  return SENSITIVE_NAMES.some((pattern) => pattern.test(name)) || isSensitiveEnvValue(value);
}

export function redactEnvVars(
  envVars: Array<{ name: string; value: string }>,
): Array<{ name: string; value: string }> {
  return envVars.map((env) => ({
    name: env.name,
    value: isSensitiveEnvVar(env.name, env.value) ? "[REDACTED]" : env.value,
  }));
}
