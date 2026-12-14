/*
 * The ready-made classes, the same six as the Dashboard's "Add a new class"
 * (dashboard.sashido.io src/lib/classTemplates.js, 2026-12-14): a class with
 * its fields, how they are shown, a team view as a kanban or a calendar,
 * comments where they help, locked to signed-in users, and examples.
 * Keep the two copies the same.
 */

export interface TemplateField {
  name: string;
  type: string;
  targetClass?: string;
}

export interface ClassTemplate {
  id: string;
  title: string;
  shows: string;
  about: string;
  fields: TemplateField[];
  fieldShows?: Record<string, { showAs: string; options?: Array<{ value: string; color?: string }>; currency?: string }>;
  comments?: boolean;
  view: { name: string; layout: Record<string, unknown>; colors: Array<Record<string, unknown>> };
  examples: Array<Record<string, unknown>>;
}

export const CLASS_TEMPLATES: ClassTemplate[] = [
  {
    id: 'Task',
    title: 'Tasks',
    shows: 'Kanban by status',
    about: 'Work moving from to do to done, with who does it and by when.',
    fields: [
      { name: 'title', type: 'String' },
      { name: 'status', type: 'String' },
      { name: 'priority', type: 'String' },
      { name: 'assignee', type: 'Pointer', targetClass: '_User' },
      { name: 'dueDate', type: 'Date' },
      { name: 'notes', type: 'String' },
      { name: 'attachments', type: 'Array' },
    ],
    // how its fields are shown (2026-12-14), and a class for comments
    fieldShows: {
      status: { showAs: 'select', options: [{ value: 'to do', color: 'gray' }, { value: 'doing', color: 'blue' }, { value: 'review', color: 'purple' }, { value: 'done', color: 'green' }] },
      priority: { showAs: 'select', options: [{ value: 'low', color: 'gray' }, { value: 'normal', color: 'blue' }, { value: 'high', color: 'red' }] },
      notes: { showAs: 'longText' },
      attachments: { showAs: 'attachments' },
    },
    comments: true,
    view: {
      name: 'Task board',
      layout: { type: 'kanban', groupBy: 'status', cardFields: ['priority', 'assignee', 'dueDate'], showEmpty: true },
      colors: [
        { field: 'status', constraint: 'eq', value: 'to do', color: 'gray' },
        { field: 'status', constraint: 'eq', value: 'doing', color: 'blue' },
        { field: 'status', constraint: 'eq', value: 'review', color: 'purple' },
        { field: 'status', constraint: 'eq', value: 'done', color: 'green' },
      ],
    },
    examples: [
      { title: 'Write the welcome email', status: 'to do', priority: 'high', due: 2 },
      { title: 'Fix the sign-up button on Android', status: 'doing', priority: 'high', due: 1 },
      { title: 'New icons for the menu', status: 'review', priority: 'normal', due: 3 },
      { title: 'Move the images to the CDN', status: 'done', priority: 'low', due: -1 },
      { title: 'Ask five users about search', status: 'to do', priority: 'normal', due: 6 },
    ],
  },
  {
    id: 'Deal',
    title: 'Deals',
    shows: 'Kanban by stage',
    about: 'A sales pipeline: each deal with its value, moving from lead to won or lost.',
    fields: [
      { name: 'name', type: 'String' },
      { name: 'stage', type: 'String' },
      { name: 'value', type: 'Number' },
      { name: 'company', type: 'String' },
      { name: 'owner', type: 'Pointer', targetClass: '_User' },
      { name: 'closeDate', type: 'Date' },
    ],
    fieldShows: {
      stage: { showAs: 'select', options: [{ value: 'lead', color: 'gray' }, { value: 'contacted', color: 'blue' }, { value: 'proposal', color: 'yellow' }, { value: 'won', color: 'green' }, { value: 'lost', color: 'red' }] },
      value: { showAs: 'currency', currency: 'EUR' },
    },
    view: {
      name: 'Pipeline',
      layout: { type: 'kanban', groupBy: 'stage', cardFields: ['company', 'value', 'closeDate'], showEmpty: true },
      colors: [
        { field: 'stage', constraint: 'eq', value: 'lead', color: 'gray' },
        { field: 'stage', constraint: 'eq', value: 'contacted', color: 'blue' },
        { field: 'stage', constraint: 'eq', value: 'proposal', color: 'yellow' },
        { field: 'stage', constraint: 'eq', value: 'won', color: 'green' },
        { field: 'stage', constraint: 'eq', value: 'lost', color: 'red' },
      ],
    },
    examples: [
      { name: 'Annual plan', stage: 'lead', value: 4800, company: 'Northwind Trails', due: 20 },
      { name: '50 seats', stage: 'contacted', value: 12000, company: 'Blue Fern Studio', due: 14 },
      { name: 'Pilot', stage: 'proposal', value: 2500, company: 'Harbor Bikes', due: 7 },
      { name: 'Renewal', stage: 'won', value: 6000, company: 'Maple & Co', due: -3 },
      { name: 'Team plan', stage: 'lost', value: 1800, company: 'Quiet Owl', due: -10 },
    ],
  },
  {
    id: 'Ticket',
    title: 'Support tickets',
    shows: 'Kanban by status',
    about: 'What customers ask for help with, until it is solved.',
    fields: [
      { name: 'subject', type: 'String' },
      { name: 'status', type: 'String' },
      { name: 'priority', type: 'String' },
      { name: 'customerEmail', type: 'String' },
      { name: 'assignee', type: 'Pointer', targetClass: '_User' },
    ],
    fieldShows: {
      status: { showAs: 'select', options: [{ value: 'new', color: 'blue' }, { value: 'open', color: 'yellow' }, { value: 'waiting', color: 'purple' }, { value: 'solved', color: 'green' }] },
      priority: { showAs: 'select', options: [{ value: 'low', color: 'gray' }, { value: 'normal', color: 'blue' }, { value: 'urgent', color: 'red' }] },
      customerEmail: { showAs: 'email' },
    },
    comments: true,
    view: {
      name: 'Support queue',
      layout: { type: 'kanban', groupBy: 'status', cardFields: ['priority', 'customerEmail', 'assignee'], showEmpty: true },
      colors: [
        { field: 'priority', constraint: 'eq', value: 'urgent', color: 'red' },
        { field: 'status', constraint: 'eq', value: 'solved', color: 'green' },
      ],
    },
    examples: [
      { subject: 'Can’t reset my password', status: 'new', priority: 'urgent', customerEmail: 'lena@example.com' },
      { subject: 'Invoice for November', status: 'open', priority: 'normal', customerEmail: 'jonas@example.com' },
      { subject: 'App crashes on start', status: 'waiting', priority: 'urgent', customerEmail: 'mia@example.com' },
      { subject: 'How do I export my data?', status: 'solved', priority: 'low', customerEmail: 'tom@example.com' },
    ],
  },
  {
    id: 'Event',
    title: 'Events',
    shows: 'Calendar by startsAt',
    about: 'Meetups, launches, classes: what happens when, and where.',
    fields: [
      { name: 'title', type: 'String' },
      { name: 'startsAt', type: 'Date' },
      { name: 'endsAt', type: 'Date' },
      { name: 'location', type: 'String' },
      { name: 'description', type: 'String' },
    ],
    fieldShows: {
      description: { showAs: 'longText' },
    },
    view: {
      name: 'Event calendar',
      layout: { type: 'calendar', dateField: 'startsAt', cardFields: ['location'] },
      colors: [],
    },
    examples: [
      { title: 'Product launch', location: 'Online', at: 3 },
      { title: 'Team offsite', location: 'Lisbon', at: 9 },
      { title: 'Beta users call', location: 'Online', at: 1 },
      { title: 'Workshop: getting started', location: 'Berlin', at: 15 },
    ],
  },
  {
    id: 'Booking',
    title: 'Bookings',
    shows: 'Calendar by startsAt',
    about: 'Appointments and reservations: who comes, for what, and when.',
    fields: [
      { name: 'customerName', type: 'String' },
      { name: 'service', type: 'String' },
      { name: 'startsAt', type: 'Date' },
      { name: 'status', type: 'String' },
      { name: 'notes', type: 'String' },
    ],
    fieldShows: {
      status: { showAs: 'select', options: [{ value: 'pending', color: 'yellow' }, { value: 'confirmed', color: 'green' }, { value: 'cancelled', color: 'red' }] },
      notes: { showAs: 'longText' },
    },
    view: {
      name: 'Booking calendar',
      layout: { type: 'calendar', dateField: 'startsAt', cardFields: ['service'] },
      colors: [
        { field: 'status', constraint: 'eq', value: 'confirmed', color: 'green' },
        { field: 'status', constraint: 'eq', value: 'cancelled', color: 'red' },
      ],
    },
    examples: [
      { customerName: 'Ana Petrova', service: 'Haircut', status: 'confirmed', at: 0 },
      { customerName: 'Liam Murphy', service: 'Massage', status: 'pending', at: 1 },
      { customerName: 'Sofia Rossi', service: 'Haircut', status: 'confirmed', at: 2 },
      { customerName: 'Noah Jansen', service: 'Consultation', status: 'cancelled', at: 4 },
    ],
  },
  {
    id: 'Post',
    title: 'Content plan',
    shows: 'Calendar by publishAt',
    about: 'Posts, articles and newsletters, from idea to published.',
    fields: [
      { name: 'title', type: 'String' },
      { name: 'status', type: 'String' },
      { name: 'publishAt', type: 'Date' },
      { name: 'channel', type: 'String' },
      { name: 'author', type: 'Pointer', targetClass: '_User' },
    ],
    fieldShows: {
      status: { showAs: 'select', options: [{ value: 'idea', color: 'gray' }, { value: 'writing', color: 'blue' }, { value: 'scheduled', color: 'yellow' }, { value: 'published', color: 'green' }] },
      channel: { showAs: 'select', options: [{ value: 'Blog', color: 'blue' }, { value: 'Email', color: 'purple' }, { value: 'YouTube', color: 'red' }] },
    },
    view: {
      name: 'Content calendar',
      layout: { type: 'calendar', dateField: 'publishAt', cardFields: ['channel'] },
      colors: [
        { field: 'status', constraint: 'eq', value: 'idea', color: 'gray' },
        { field: 'status', constraint: 'eq', value: 'writing', color: 'blue' },
        { field: 'status', constraint: 'eq', value: 'scheduled', color: 'yellow' },
        { field: 'status', constraint: 'eq', value: 'published', color: 'green' },
      ],
    },
    examples: [
      { title: '5 tips for faster sign-ups', status: 'scheduled', channel: 'Blog', at: 2 },
      { title: 'December newsletter', status: 'writing', channel: 'Email', at: 5 },
      { title: 'New feature video', status: 'idea', channel: 'YouTube', at: 10 },
      { title: 'Customer story: Harbor Bikes', status: 'published', channel: 'Blog', at: -2 },
    ],
  },
];

const DAY = 86400000;

// an example as the fields of a row: days from today become dates, midday UTC
export function exampleRow(template: ClassTemplate, example: Record<string, unknown>, now: Date): Record<string, unknown> {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12);
  const names = template.fields.map((f) => f.name);
  const row: Record<string, unknown> = {};
  Object.keys(example).forEach((k) => {
    if (names.indexOf(k) > -1) {
      row[k] = example[k];
    }
  });
  const iso = (ms: number) => ({ __type: 'Date', iso: new Date(ms).toISOString() });
  const dateField = template.fields.find((f) => f.type === 'Date');
  if (dateField && typeof example['due'] === 'number') {
    row[dateField.name] = iso(today + (example['due'] as number) * DAY);
  }
  if (typeof example['at'] === 'number') {
    const first = String(template.view.layout['dateField']);
    row[first] = iso(today + (example['at'] as number) * DAY - 2 * 3600000);
    if (names.indexOf('endsAt') > -1) {
      row['endsAt'] = iso(today + (example['at'] as number) * DAY);
    }
  }
  return row;
}

export function commentClassOf(template: ClassTemplate): { className: string; field: string; fields: TemplateField[] } | null {
  if (!template.comments) {
    return null;
  }
  const field = template.id.charAt(0).toLowerCase() + template.id.slice(1);
  return {
    className: `${template.id}Comment`,
    field,
    fields: [
      { name: field, type: 'Pointer', targetClass: template.id },
      { name: 'text', type: 'String' },
      { name: 'by', type: 'String' },
    ],
  };
}

// locked: signed-in users of the app and the master key; no fields added from the app
export const LOCKED_CLP: Record<string, Record<string, boolean>> = {
  find: { requiresAuthentication: true },
  count: { requiresAuthentication: true },
  get: { requiresAuthentication: true },
  create: { requiresAuthentication: true },
  update: { requiresAuthentication: true },
  delete: { requiresAuthentication: true },
  addField: {},
};

// a comments class: nobody but the master key. The comments are the team's
// own talk and carry who wrote each; the Dashboard reads and writes them
// with the master key (the same as the Dashboard's lib/classTemplates.js)
export const MASTER_ONLY_CLP: Record<string, Record<string, boolean>> = {
  find: {},
  count: {},
  get: {},
  create: {},
  update: {},
  delete: {},
  addField: {},
};
