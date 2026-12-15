/**
 * Reading an app's logs so that an assistant can work through them: a
 * time window, a level, text to look for, the oldest or the newest first,
 * more than one page, and the same message counted once.
 *
 * What the platform gives (read in the Parse Server image, 2026-12-15):
 * Parse Server's GET /scriptlog with level (one level exactly, or "all"),
 * n, from, until and order. It has no offset, no text search, and answers
 * at most 100 entries; `until` includes its own instant. So more than a
 * page is read by moving `until` back (or `from` forward) to the last
 * entry seen, and what came twice is dropped. An entry's time is the
 * moment its batch was written (every 5 seconds), so many entries share
 * one instant: when more than a page of them do, the rest of that instant
 * cannot be reached, and the reader says so.
 */

export interface LogEntry {
  timestamp: string;
  level: string;
  message: string;
  [key: string]: unknown;
}

export type LogLevel = "all" | "info" | "warn" | "error";

export interface LogQuery {
  level?: LogLevel;
  /** ISO time, or how far back from now: "15m", "2h", "3d" */
  since?: string;
  /** ISO time, or how far back from now */
  until?: string;
  order?: "newest" | "oldest";
  /** Kept only when the message or its details hold this text (any case) */
  contains?: string;
  limit?: number;
}

export interface LogPageAsk {
  level: LogLevel;
  n: number;
  from?: string;
  until?: string;
  order: "desc" | "asc";
}

export interface LogsRead {
  entries: LogEntry[];
  /** Entries read from the app before the text filter */
  scanned: number;
  /** True when there may be more than was read */
  more: boolean;
  /** An instant with more entries than one answer holds: some were skipped */
  skippedAt?: string;
}

export const PAGE = 100;
export const MAX_LIMIT = 1000;
// a search for a rare text stops here, so that one call cannot read an app's whole log
export const MAX_PAGES = 30;

/** "15m", "2h", "3d" back from `now`, or an ISO time; null when it is neither */
export function timeOf(value: string | undefined, now: number): string | null {
  if (!value) {
    return null;
  }
  const back = /^(\d+)\s*(m|h|d)$/i.exec(value.trim());
  if (back) {
    const unit = { m: 60e3, h: 3600e3, d: 86400e3 }[(back[2] || "m").toLowerCase() as "m" | "h" | "d"];
    return new Date(now - Number(back[1]) * unit).toISOString();
  }
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}

const keyOf = (entry: LogEntry) => `${entry.timestamp}|${entry.level}|${entry.message}|${JSON.stringify(detailsOf(entry))}`;

/** What an entry carries besides its time, level and message (a stack, the function's name, the host) */
export function detailsOf(entry: LogEntry): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(entry)) {
    if (key === "timestamp" || key === "level" || key === "message") {
      continue;
    }
    const value = entry[key];
    if (value === undefined || value === null || value === "") {
      continue;
    }
    if (typeof value === "object" && !Array.isArray(value) && Object.keys(value as object).length === 0) {
      continue;
    }
    out[key] = value;
  }
  return out;
}

function holds(entry: LogEntry, text: string): boolean {
  const where = `${entry.message ?? ""} ${JSON.stringify(detailsOf(entry))}`.toLowerCase();
  return where.indexOf(text) !== -1;
}

/**
 * Reads entries page by page until `limit` are found, the window ends or
 * MAX_PAGES were read. `page` asks the app for one page.
 */
export async function readLogs(
  page: (ask: LogPageAsk) => Promise<LogEntry[]>,
  query: LogQuery,
  now: number = Date.now(),
): Promise<LogsRead> {
  const limit = Math.max(1, Math.min(query.limit || PAGE, MAX_LIMIT));
  const order = query.order === "oldest" ? "asc" : "desc";
  const text = (query.contains || "").trim().toLowerCase();
  let from = timeOf(query.since, now) || undefined;
  let until = timeOf(query.until, now) || undefined;
  const seen = new Set<string>();
  const entries: LogEntry[] = [];
  let scanned = 0;
  let more = false;
  let skippedAt: string | undefined;

  for (let pages = 0; pages < MAX_PAGES; pages++) {
    const got = await page({ level: query.level || "all", n: PAGE, from, until, order });
    const fresh = (got || []).filter((entry) => {
      const key = keyOf(entry);
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
    scanned += fresh.length;
    for (const entry of fresh) {
      if (!text || holds(entry, text)) {
        entries.push(entry);
      }
    }
    if (entries.length >= limit) {
      more = entries.length > limit || (got || []).length >= PAGE;
      break;
    }
    if (!got || got.length < PAGE) {
      break;
    }
    // the next page starts at the last entry of this one
    const edge = got[got.length - 1]!.timestamp;
    const edgeAt = Date.parse(edge);
    if (Number.isNaN(edgeAt)) {
      break;
    }
    let next = new Date(edgeAt).toISOString();
    if (!fresh.length) {
      // a full page of what was already seen: more than a page shares this instant
      skippedAt = skippedAt || next;
      next = new Date(edgeAt + (order === "desc" ? -1 : 1)).toISOString();
    }
    if (order === "desc") {
      until = next;
    } else {
      from = next;
    }
    if (pages === MAX_PAGES - 1) {
      more = true;
    }
  }
  return { entries: entries.slice(0, limit), scanned, more, skippedAt };
}

/** A message with what changes from one time to the next taken out: ids, numbers, times, quoted values */
export function shapeOf(message: string): string {
  return String(message || "")
    .replace(/\b\d{4}-\d{2}-\d{2}T[\d:.]+Z?\b/g, "<time>")
    .replace(/\b[0-9a-f]{24}\b/gi, "<id>")
    .replace(/\b[A-Za-z0-9]{10}\b(?=[^A-Za-z0-9]|$)/g, (word) => (/\d/.test(word) && /[A-Za-z]/.test(word) ? "<id>" : word))
    .replace(/\b\d+(\.\d+)?\b/g, "<n>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

export interface LogGroup {
  shape: string;
  level: string;
  count: number;
  first: string;
  last: string;
  /** One entry of the group, as it was written */
  example: LogEntry;
}

/** The same message counted once, the most frequent first */
export function groupLogs(entries: LogEntry[]): LogGroup[] {
  const groups = new Map<string, LogGroup>();
  for (const entry of entries) {
    const shape = shapeOf(entry.message);
    const key = `${entry.level}|${shape}`;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { shape, level: entry.level, count: 1, first: entry.timestamp, last: entry.timestamp, example: entry });
      continue;
    }
    group.count += 1;
    if (Date.parse(entry.timestamp) < Date.parse(group.first)) {
      group.first = entry.timestamp;
    }
    if (Date.parse(entry.timestamp) > Date.parse(group.last)) {
      group.last = entry.timestamp;
      group.example = entry;
    }
  }
  return Array.from(groups.values()).sort((a, b) => b.count - a.count || Date.parse(b.last) - Date.parse(a.last));
}
