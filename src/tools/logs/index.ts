import { ToolContext, ToolServer } from '../../context.js';
import { z } from 'zod';
import { LogEntry, LogQuery, MAX_LIMIT, detailsOf, groupLogs, readLogs, timeOf } from '../../logs.js';

const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] });
const when = (entry: LogEntry) => (entry.timestamp ? new Date(entry.timestamp).toISOString() : 'unknown time');

// the details of an entry on one line: a stack is the part that finds the bug
function details(entry: LogEntry, max = 1200): string | null {
  const extra = detailsOf(entry);
  if (!Object.keys(extra).length) {
    return null;
  }
  const line = JSON.stringify(extra);
  return line.length > max ? `${line.slice(0, max)}… (${line.length - max} more characters)` : line;
}

const QUERY = {
  since: z.string().optional().describe('From when: how far back ("15m", "2h", "3d") or an ISO time. Default: 7 days back'),
  until: z.string().optional().describe('Up to when: how far back ("10m") or an ISO time. Default: now. To read on past what you have, pass the time of the last entry you saw'),
  contains: z.string().optional().describe('Only entries whose message or details hold this text, in any letter case: a function\'s name, an objectId, a word of the error'),
  order: z.enum(['newest', 'oldest']).optional().describe('newest first (default) or oldest first, to follow what happened in the order it happened'),
  limit: z.number().optional().describe(`How many entries at most (default 100, at most ${MAX_LIMIT})`),
  group: z.boolean().optional().describe('true: the same message counted once, with how many times and when first and last. Use it first on a busy app, then read one group with contains'),
};

function badTime(args: { since?: string; until?: string }): string | null {
  const now = Date.now();
  if (args.since && !timeOf(args.since, now)) {
    return `since: "${args.since}" is not a time. Give "15m", "2h", "3d" or an ISO time like 2026-12-15T09:00:00Z.`;
  }
  if (args.until && !timeOf(args.until, now)) {
    return `until: "${args.until}" is not a time. Give "10m", "2h" or an ISO time like 2026-12-15T09:00:00Z.`;
  }
  return null;
}

function render(title: string, query: LogQuery & { group?: boolean }, read: Awaited<ReturnType<typeof readLogs>>): string {
  const asked = [
    `level ${query.level || 'all'}`,
    query.since ? `since ${query.since}` : 'the last 7 days',
    query.until ? `until ${query.until}` : null,
    query.contains ? `holding "${query.contains}"` : null,
  ].filter(Boolean).join(', ');
  const out: string[] = [];
  if (query.group) {
    const groups = groupLogs(read.entries);
    out.push(`${title}: ${read.entries.length} entries in ${groups.length} kinds (${asked})`, '');
    for (const group of groups.slice(0, 40)) {
      out.push(`${group.count}× [${group.level}] ${group.shape}`);
      out.push(`   first ${group.first}, last ${group.last}`);
      const extra = details(group.example, 600);
      if (extra) {
        out.push(`   last one: ${extra}`);
      }
    }
    if (groups.length > 40) {
      out.push('', `${groups.length - 40} more kinds, each seen less often.`);
    }
  } else {
    out.push(`${title}: ${read.entries.length} entries, ${query.order === 'oldest' ? 'the oldest first' : 'the newest first'} (${asked})`, '');
    for (const entry of read.entries) {
      out.push(`[${when(entry)}] ${entry.level}: ${entry.message}`);
      const extra = details(entry);
      if (extra) {
        out.push(`   ${extra}`);
      }
    }
  }
  const notes: string[] = [];
  if (read.more && read.entries.length) {
    const last = read.entries[read.entries.length - 1]!;
    notes.push(query.order === 'oldest'
      ? `There is more. To read on, ask again with since: "${when(last)}".`
      : `There is more. To read on, ask again with until: "${when(last)}".`);
  } else if (read.more) {
    notes.push('The search stopped before the end of the window. Narrow it with since and until.');
  }
  if (query.contains) {
    notes.push(`${read.scanned} entries were read to find these.`);
  }
  if (read.skippedAt) {
    notes.push(`More than 100 entries were written at ${read.skippedAt}: some of that instant could not be read.`);
  }
  notes.push('An entry\'s time is when it was written to the log, up to 5 seconds after it happened. console.log is not kept: only console.info, console.warn and console.error.');
  return out.concat('', notes).join('\n');
}

export function registerLogTools(server: ToolServer, ctx: ToolContext): void {
  const read = async (appObjectId: string, query: LogQuery) => {
    const parse = await ctx.parse(appObjectId);
    return readLogs(ask => parse.getLogPage(ask), query);
  };

  server.tool(
    'get_logs',
    "An app's logs, to debug it live: what its cloud code wrote with console.info, console.warn and console.error (console.log is not kept) and Parse Server's own messages. Narrow them by time (since, until), level and text (contains), read them oldest first to follow one request or job, read on past the first answer, or ask for group: true to see each kind of message once with its count. The logs are the app's own and hold about the last 10 MB written: a busy app keeps hours, a quiet one weeks.",
    {
      appObjectId: z.string().describe('The application object ID'),
      level: z.enum(['all', 'info', 'warn', 'error']).optional().describe('all (default), or exactly one level'),
      ...QUERY,
    },
    async (args) => {
      const wrong = badTime(args);
      if (wrong) {
        return text(wrong);
      }
      try {
        const query: LogQuery = { level: args.level || 'all', since: args.since, until: args.until, contains: args.contains, order: args.order, limit: args.limit };
        const got = await read(args.appObjectId, query);
        if (!got.entries.length) {
          return text(`No log entries (level ${query.level}${args.since ? `, since ${args.since}` : ', the last 7 days'}${args.contains ? `, holding "${args.contains}"` : ''}).${args.contains ? ` ${got.scanned} entries were read.` : ''}\n\nLogs appear when cloud code uses console.info(), console.warn() or console.error(); console.log() is not kept.`);
        }
        return text(render('Logs', { ...query, group: args.group }, got));
      } catch (error) {
        return text(`Failed to get logs: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    },
  );

  server.tool(
    'get_error_logs',
    "Only the errors from an app's logs, each with its details (the stack, the function, the host) when the app wrote them. Start here when something fails: group: true shows which errors repeat and how often; then read one with contains, and the code with read_cloud_code.",
    {
      appObjectId: z.string().describe('The application object ID'),
      ...QUERY,
    },
    async (args) => {
      const wrong = badTime(args);
      if (wrong) {
        return text(wrong);
      }
      try {
        const query: LogQuery = { level: 'error', since: args.since, until: args.until, contains: args.contains, order: args.order, limit: args.limit || 50 };
        const got = await read(args.appObjectId, query);
        const entries = got.entries.filter(entry => String(entry.message ?? '').trim());
        if (!entries.length) {
          return text(`No errors in the logs (${args.since ? `since ${args.since}` : 'the last 7 days'}${args.contains ? `, holding "${args.contains}"` : ''}). An error that the code catches and does not write with console.error is not here.`);
        }
        return text(render('Errors', { ...query, group: args.group }, { ...got, entries }));
      } catch (error) {
        return text(`Failed to get error logs: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    },
  );
}
