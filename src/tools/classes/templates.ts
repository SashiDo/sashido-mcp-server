import { z } from 'zod';
import { ToolContext, ToolServer } from '../../context.js';
import { CLASS_TEMPLATES, LOCKED_CLP, MASTER_ONLY_CLP, commentClassOf, exampleRow } from '../../templates/classes.js';

const text = (t: string, isError = false) => ({ ...(isError ? { isError: true } : {}), content: [{ type: 'text' as const, text: t }] });

/**
 * The ready-made classes (the same six as the Dashboard's "Add a new class"):
 * an assistant offers one when the person describes a task list, a sales
 * pipeline, a support desk, events, bookings or a content calendar, and makes
 * it the same way the Dashboard does.
 */
export function registerTemplateTools(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    'list_class_templates',
    "The ready-made classes SashiDo offers, the same as the Dashboard's \"Add a new class\": Tasks, Deals, Support tickets, Events, Bookings, Content plan. Each comes with its fields, how they are shown (a Select with colours…), a team view that opens as a kanban or a calendar, comments where they help, locked to signed-in users. Offer one when the person describes what it fits (\"a simple way to track support requests\", \"a booking calendar\"), and say what it will make before making it.",
    {},
    async () => {
      const lines = CLASS_TEMPLATES.map((t) => {
        const fields = t.fields.map((f) => `${f.name} ${f.type}${f.targetClass ? `<${f.targetClass}>` : ''}`).join(', ');
        const extra = commentClassOf(t) ? `, comments in ${t.id}Comment` : '';
        return `${t.id} (${t.title}): ${t.about} Fields: ${fields}. Opens as ${t.shows.toLowerCase()} in the team view "${t.view.name}"${extra}.`;
      });
      return text(`${lines.join('\n')}\n\ncreate_class_from_template makes one, with example rows if the person wants them.`);
    }
  );

  server.tool(
    'create_class_from_template',
    "Make one of the ready-made classes (list_class_templates) in an app, the same as the Dashboard does: the class and its fields; locked so only signed-in users of the app and the master key read and write it, and no fields are added from the app; how its fields are shown; a team view that opens first as a kanban or a calendar; a comments class where it has one, for the master key only (the team's own talk, read in the Dashboard); example rows only if examples is true. Ask before making it, and before adding examples to an app that has real data. Refused if the app already has a class with that name.",
    {
      appObjectId: z.string().describe('The application object ID'),
      template: z.enum(['Task', 'Deal', 'Ticket', 'Event', 'Booking', 'Post']).describe('Which one: Task (Tasks), Deal (Deals), Ticket (Support tickets), Event (Events), Booking (Bookings), Post (Content plan)'),
      examples: z.boolean().optional().describe('Add a few example rows to try it (default false)'),
    },
    async (args) => {
      const t = CLASS_TEMPLATES.find((x) => x.id === args.template);
      if (!t) {
        return text(`Error: no ready-made class "${args.template}".`, true);
      }
      const parse = await ctx.parse(args.appObjectId);
      const existing = (await parse.listClasses()).map((s) => s.className);
      if (existing.indexOf(t.id) > -1) {
        return text(`Nothing was made: the app already has a class ${t.id}. Use it, or make your own class with another name (create_class).`, true);
      }
      const done: string[] = [];
      const problems: string[] = [];
      const fields: Record<string, { type: string; targetClass?: string }> = {};
      t.fields.forEach((f) => { fields[f.name] = f.targetClass ? { type: f.type, targetClass: f.targetClass } : { type: f.type }; });
      await parse.createClass(t.id, fields);
      done.push(`class ${t.id} with ${t.fields.map((f) => f.name).join(', ')}`);
      const lock = async (name: string, clp: Record<string, Record<string, boolean>>) => {
        try {
          await parse.updateClassLevelPermissions(name, clp);
        } catch (e) {
          // an older Parse Server doesn't know "count"
          const { count, ...older } = clp;
          void count;
          await parse.updateClassLevelPermissions(name, older);
        }
      };
      await lock(t.id, LOCKED_CLP);
      done.push('locked to signed-in users of the app');
      const comments = commentClassOf(t);
      if (comments && existing.indexOf(comments.className) === -1) {
        const cf: Record<string, { type: string; targetClass?: string }> = {};
        comments.fields.forEach((f) => { cf[f.name] = f.targetClass ? { type: f.type, targetClass: f.targetClass } : { type: f.type }; });
        await parse.createClass(comments.className, cf);
        await lock(comments.className, MASTER_ONLY_CLP);
        done.push(`comments in ${comments.className} (the team's, for the master key only)`);
      }
      for (const [field, setting] of Object.entries(t.fieldShows || {})) {
        try {
          await ctx.sashido().setFieldSetting(args.appObjectId, t.id, field, setting as never);
        } catch (e) {
          problems.push(`how ${field} is shown wasn't saved (${(e as Error).message})`);
        }
      }
      if (t.fieldShows && Object.keys(t.fieldShows).length && !problems.length) {
        done.push(`fields shown as ${Object.entries(t.fieldShows).map(([f, s]) => `${f}: ${s.showAs}`).join(', ')}`);
      }
      try {
        await ctx.sashido().createView(args.appObjectId, {
          className: t.id, name: t.view.name, visibility: 'team', isDefault: true, filters: [], hidden: [],
          colors: t.view.colors as never, layout: t.view.layout as never,
        });
        done.push(`team view "${t.view.name}" (${t.shows.toLowerCase()}), opens first`);
      } catch (e) {
        problems.push(`the view wasn't saved (${(e as Error).message})`);
      }
      if (args.examples) {
        const now = new Date();
        for (const ex of t.examples) {
          await parse.createObject(t.id, exampleRow(t, ex, now));
        }
        done.push(`${t.examples.length} example rows`);
      }
      return text(`Made ${t.title}:\n- ${done.join('\n- ')}${problems.length ? `\n\nNot done: ${problems.join('; ')}.` : ''}\n\nIn the Dashboard: Core › Browser › ${t.id}.`);
    }
  );
}
