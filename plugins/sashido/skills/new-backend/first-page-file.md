# The first page, as a file

The whole of `public/index.html`: everything between the two fences below, unchanged except the `PAGE` block at its top. How to fill it in and put it online is in `first-page.md`. (It is kept inside a Markdown file because a skill may hold no HTML file.)

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>My app</title>
<script>
// ── Fill this in, and nothing below it. ─────────────────────────────────
// Only public values belong here: the app ID and the JavaScript key from
// get_app. Never the master key. See first-page.md for every option.
const PAGE = {
  appId: '',
  jsKey: '',
  // the Parse API; '/1' when the page is served by the app itself
  api: '/1',
  name: 'My app',
  tagline: 'What it does, in one line.',
  accent: '#0a8dff',
  blocks: []
};
</script>
<style>
  :root { --accent: #0a8dff; --bg: #0b0f17; --card: #131a26; --line: rgba(255, 255, 255, .08); --text: #e8edf5; --dim: #8b97ab; --ok: #2fd27a; }
  * { box-sizing: border-box; }
  html { background: var(--bg); }
  body { margin: 0; color: var(--text); font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; -webkit-font-smoothing: antialiased;
    background: radial-gradient(1100px 520px at 12% -10%, color-mix(in srgb, var(--accent) 26%, transparent), transparent 62%), radial-gradient(900px 480px at 96% 0%, rgba(124, 92, 255, .16), transparent 60%), var(--bg); background-attachment: fixed; min-height: 100vh; }
  .wrap { max-width: 1120px; margin: 0 auto; padding: 44px 24px 72px; }
  header { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; flex-wrap: wrap; margin-bottom: 30px; }
  h1 { margin: 0; font-size: clamp(30px, 5vw, 46px); line-height: 1.08; letter-spacing: -.025em; font-weight: 700; }
  header p { margin: 10px 0 0; color: var(--dim); font-size: 17px; max-width: 560px; }
  .live { display: inline-flex; align-items: center; gap: 9px; padding: 8px 14px; border: 1px solid var(--line); border-radius: 999px; background: rgba(255, 255, 255, .04); color: var(--dim); font-size: 13px; white-space: nowrap; }
  .live i { width: 8px; height: 8px; border-radius: 50%; background: var(--ok); animation: pulse 1.8s ease-out infinite; }
  .live.off i { background: #e5a23c; animation: none; }
  @keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(47, 210, 122, .5); } 100% { box-shadow: 0 0 0 10px rgba(47, 210, 122, 0); } }
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 34px; }
  .stat { padding: 16px 18px; border: 1px solid var(--line); border-radius: 14px; background: linear-gradient(180deg, rgba(255, 255, 255, .05), rgba(255, 255, 255, .015)); }
  .stat b { display: block; font-size: 28px; line-height: 1.1; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
  .stat span { color: var(--dim); font-size: 13px; }
  section { margin-top: 34px; }
  h2 { margin: 0 0 14px; font-size: 13px; font-weight: 600; letter-spacing: .09em; text-transform: uppercase; color: var(--dim); }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 14px; }
  .card { border: 1px solid var(--line); border-radius: 16px; background: var(--card); overflow: hidden; transition: transform .2s ease, border-color .2s ease; }
  .card:hover { transform: translateY(-2px); border-color: rgba(255, 255, 255, .18); }
  .art { height: 104px; display: flex; align-items: flex-end; padding: 12px 14px; font-size: 34px; font-weight: 700; color: rgba(255, 255, 255, .92); background-size: cover; background-position: center; }
  .body { padding: 13px 15px 15px; }
  .title { font-weight: 600; font-size: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .text { color: var(--dim); font-size: 13.5px; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meta { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  .chip { padding: 3px 9px; border-radius: 999px; background: rgba(255, 255, 255, .06); color: var(--dim); font-size: 12px; white-space: nowrap; }
  .chip.yes { background: rgba(47, 210, 122, .14); color: #6fe3a6; }
  .chip.no { background: rgba(255, 255, 255, .05); color: #6f7b8f; }
  .board { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(200px, 1fr); gap: 12px; overflow-x: auto; padding-bottom: 6px; }
  .col { border: 1px solid var(--line); border-radius: 16px; background: rgba(255, 255, 255, .025); padding: 12px; min-height: 120px; }
  .col h3 { display: flex; justify-content: space-between; margin: 2px 4px 10px; font-size: 13px; font-weight: 600; text-transform: capitalize; }
  .col h3 span { color: var(--dim); font-weight: 400; font-variant-numeric: tabular-nums; }
  .ticket { padding: 11px 12px; margin-top: 8px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); }
  .list { border: 1px solid var(--line); border-radius: 16px; background: var(--card); overflow: hidden; }
  .row { display: flex; align-items: center; gap: 14px; padding: 12px 16px; border-top: 1px solid var(--line); }
  .row:first-child { border-top: 0; }
  .dot { flex: none; width: 34px; height: 34px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px; color: rgba(255, 255, 255, .92); }
  .row .grow { flex: 1; min-width: 0; }
  .row .meta { margin: 0; flex-wrap: nowrap; }
  .locked { display: flex; align-items: center; gap: 14px; padding: 16px 18px; border: 1px dashed rgba(255, 255, 255, .16); border-radius: 16px; color: var(--dim); }
  .locked b { color: var(--text); font-weight: 600; }
  .lock { font-size: 20px; }
  .empty { padding: 22px; border: 1px dashed rgba(255, 255, 255, .14); border-radius: 16px; color: var(--dim); text-align: center; }
  .fresh { animation: fresh 2.4s ease-out; }
  @keyframes fresh { 0% { box-shadow: 0 0 0 2px var(--accent), 0 0 34px color-mix(in srgb, var(--accent) 55%, transparent); transform: scale(1.025); } 100% { box-shadow: 0 0 0 0 transparent; transform: none; } }
  footer { margin-top: 52px; padding-top: 20px; border-top: 1px solid var(--line); display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; color: var(--dim); font-size: 13px; }
  footer a { color: var(--text); text-decoration: none; border-bottom: 1px solid var(--line); }
  @media (max-width: 560px) { .wrap { padding: 28px 16px 56px; } .row .meta { display: none; } }
  @media (prefers-reduced-motion: reduce) { .fresh, .live i { animation: none; } .card { transition: none; } }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div><h1 id="name"></h1><p id="tagline"></p></div>
    <div class="live" id="live"><i></i><span id="liveText">Live</span></div>
  </header>
  <div class="stats" id="stats"></div>
  <main id="main"></main>
  <footer>
    <span>This page reads the app's real data. Change a row and watch it move.</span>
    <span>Backend on <a href="https://www.sashido.io" rel="noopener">SashiDo</a></span>
  </footer>
</div>
<script>
(() => {
  const QUICK_MS = 3000;            // while things happen
  const SLOW_MS = 20000;            // after ten quiet minutes
  const QUIET_AFTER_MS = 10 * 60 * 1000;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const blocks = (PAGE.blocks || []).filter(b => b && b.className);
  const state = {};                 // className -> { rows, seen: { id: updatedAt }, error, count }
  let lastChange = Date.now();
  let first = true;

  document.documentElement.style.setProperty('--accent', PAGE.accent || '#0a8dff');
  document.title = PAGE.name || 'My app';
  document.getElementById('name').textContent = PAGE.name || 'My app';
  document.getElementById('tagline').textContent = PAGE.tagline || '';

  // every value is shown as text, never as HTML: rows are data from outside
  function show(value) {
    if (value === undefined || value === null) return '';
    if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(2);
    if (typeof value === 'string') return value;
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (Array.isArray(value)) return value.map(show).filter(Boolean).join(', ');
    if (value.__type === 'Date') return new Date(value.iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    if (value.__type === 'GeoPoint') return `${value.latitude.toFixed(3)}, ${value.longitude.toFixed(3)}`;
    return '';                      // pointers, relations, files and objects say nothing by themselves
  }
  const label = field => String(field).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  // a colour of its own for every name, always the same one
  function tint(text) {
    let h = 0;
    for (const c of String(text)) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `linear-gradient(135deg, hsl(${h} 62% 42%), hsl(${(h + 48) % 360} 66% 30%))`;
  }
  const fileUrl = (value) => {
    const url = value && value.__type === 'File' ? value.url : (typeof value === 'string' && /^https:\/\//.test(value) ? value : '');
    return /^https:\/\/[^"'()\s]+$/.test(url) ? url : '';
  };

  function chips(block, row) {
    const meta = el('div', 'meta');
    if (block.badgeField && typeof row[block.badgeField] === 'boolean') {
      const on = row[block.badgeField];
      meta.appendChild(el('span', `chip ${on ? 'yes' : 'no'}`, (on ? '' : 'not ') + label(block.badgeField).replace(/^is /, '')));
    }
    (block.metaFields || []).forEach((field) => {
      const text = show(row[field]);
      if (text) meta.appendChild(el('span', 'chip', `${label(field)}: ${text}`));
    });
    return meta;
  }
  const titleOf = (block, row) => show(row[block.titleField]) || row.objectId;

  function card(block, row) {
    const c = el('div', 'card');
    const title = titleOf(block, row);
    const art = el('div', 'art', '');
    const image = block.imageField ? fileUrl(row[block.imageField]) : '';
    if (image) {
      art.style.backgroundImage = `linear-gradient(180deg, transparent 40%, rgba(0, 0, 0, .55)), url("${image}")`;
    } else {
      art.style.backgroundImage = tint(title);
      art.textContent = title.trim().charAt(0).toUpperCase();
    }
    const body = el('div', 'body');
    body.appendChild(el('div', 'title', title));
    if (block.textField && show(row[block.textField])) body.appendChild(el('div', 'text', show(row[block.textField])));
    body.appendChild(chips(block, row));
    c.appendChild(art); c.appendChild(body);
    return c;
  }
  function ticket(block, row) {
    const t = el('div', 'ticket');
    t.appendChild(el('div', 'title', titleOf(block, row)));
    if (block.textField && show(row[block.textField])) t.appendChild(el('div', 'text', show(row[block.textField])));
    t.appendChild(chips(block, row));
    return t;
  }
  function line(block, row) {
    const r = el('div', 'row');
    const title = titleOf(block, row);
    const dot = el('div', 'dot', title.trim().charAt(0).toUpperCase());
    dot.style.backgroundImage = tint(title);
    const grow = el('div', 'grow');
    grow.appendChild(el('div', 'title', title));
    if (block.textField && show(row[block.textField])) grow.appendChild(el('div', 'text', show(row[block.textField])));
    r.appendChild(dot); r.appendChild(grow); r.appendChild(chips(block, row));
    return r;
  }

  function draw() {
    const stats = document.getElementById('stats');
    const main = document.getElementById('main');
    stats.textContent = ''; main.textContent = '';
    blocks.forEach((block) => {
      const s = state[block.className] || { rows: [], fresh: {} };
      const section = el('section');
      section.appendChild(el('h2', '', block.title || block.className));
      const mark = (node, row) => { if (s.fresh[row.objectId]) node.classList.add('fresh'); return node; };
      if (block.kind === 'locked' || s.error === 'locked') {
        const box = el('div', 'locked');
        box.appendChild(el('span', 'lock', '🔒'));
        const words = el('div');
        words.appendChild(el('b', '', 'Private. '));
        words.appendChild(document.createTextNode(block.note || 'Only signed-in people can read this. A visitor of this page cannot.'));
        box.appendChild(words);
        section.appendChild(box);
      } else if (!s.rows.length) {
        section.appendChild(el('div', 'empty', s.error ? 'This could not be read right now.' : 'Nothing here yet. Add a row and it shows up by itself.'));
      } else if (block.kind === 'board') {
        const board = el('div', 'board');
        const steps = (block.steps && block.steps.length ? block.steps : Array.from(new Set(s.rows.map(r => show(r[block.statusField]))))).map(String);
        steps.forEach((step) => {
          const rows = s.rows.filter(r => String(show(r[block.statusField])).toLowerCase() === step.toLowerCase());
          const col = el('div', 'col');
          const head = el('h3', '', step);
          head.appendChild(el('span', '', String(rows.length)));
          col.appendChild(head);
          rows.forEach(row => col.appendChild(mark(ticket(block, row), row)));
          board.appendChild(col);
        });
        section.appendChild(board);
      } else if (block.kind === 'list') {
        const list = el('div', 'list');
        s.rows.forEach(row => list.appendChild(mark(line(block, row), row)));
        section.appendChild(list);
      } else {
        const cards = el('div', 'cards');
        s.rows.forEach(row => cards.appendChild(mark(card(block, row), row)));
        section.appendChild(cards);
      }
      main.appendChild(section);
      if (block.kind !== 'locked' && s.error !== 'locked') {
        const stat = el('div', 'stat');
        stat.appendChild(el('b', '', String(s.count !== undefined ? s.count : s.rows.length)));
        stat.appendChild(el('span', '', block.title || block.className));
        stats.appendChild(stat);
      }
    });
    if (!blocks.length) main.appendChild(el('div', 'empty', 'No blocks yet: fill in PAGE.blocks at the top of this file.'));
  }

  function read(block) {
    if (block.kind === 'locked') return Promise.resolve(false);
    const url = `${PAGE.api || '/1'}/classes/${encodeURIComponent(block.className)}?limit=${block.limit || 60}&order=${encodeURIComponent(block.order || '-updatedAt')}&count=1`;
    return fetch(url, { headers: { 'X-Parse-Application-Id': PAGE.appId, 'X-Parse-JavaScript-Key': PAGE.jsKey } })
      .then(res => res.json().then(body => ({ res, body })))
      .then(({ res, body }) => {
        const before = state[block.className] || { seen: {} };
        if (!res.ok) {
          // 119: the class is closed to visitors, which is how it should be for private data
          state[block.className] = { rows: [], fresh: {}, seen: before.seen, error: body && body.code === 119 ? 'locked' : 'failed' };
          return false;
        }
        const rows = body.results || [];
        const seen = {}; const fresh = {};
        rows.forEach((row) => {
          seen[row.objectId] = row.updatedAt;
          if (!first && before.seen[row.objectId] !== row.updatedAt) fresh[row.objectId] = true;
        });
        const changed = Object.keys(fresh).length > 0 || (!first && Object.keys(before.seen).length !== rows.length) || before.error;
        state[block.className] = { rows, seen, fresh, count: body.count };
        return !!changed || first;
      })
      .catch(() => { state[block.className] = Object.assign({ rows: [], fresh: {}, seen: {} }, state[block.className], { error: 'failed' }); return false; });
  }

  function round() {
    if (document.hidden) return schedule();
    Promise.all(blocks.map(read)).then((changes) => {
      const failed = blocks.length > 0 && blocks.every(b => b.kind === 'locked' || (state[b.className] || {}).error === 'failed');
      const live = document.getElementById('live');
      live.classList.toggle('off', failed);
      document.getElementById('liveText').textContent = failed ? 'Not connected' : 'Live';
      if (changes.some(Boolean)) {
        if (!first) lastChange = Date.now();
        draw();
      }
      first = false;
      schedule();
    });
  }
  let timer = null;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(round, Date.now() - lastChange < QUIET_AFTER_MS ? QUICK_MS : SLOW_MS);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastChange = Date.now(); clearTimeout(timer); round(); } });
  draw();
  round();
})();
</script>
</body>
</html>
```
