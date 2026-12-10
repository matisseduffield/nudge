(() => {
  const L = window.NudgeLib;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const app = window.nudgeApp/* ios:cut */ || null/* ios:end */;
  /* ios:cut */
  // The iPhone app says so before the page runs. It has its own notifications and
  // nothing to set up but those, and it keeps the keyboard down until a field is tapped.
  const ios = window.nudgePlatform === 'ios';
  if (ios) document.documentElement.dataset.platform = 'ios';
  /* ios:end */
  // Where the phone can't keep a reminder ringing by itself, one that has rung still has
  // rings to come that only the page can plan again (lib.js, firings).
  const late = /* ios:cut */ios && /* ios:end */true;

  const COLOURS = ['#2C53C4', '#1D7548', '#B0392D', '#C08A14', '#7A4FB5', '#5B6861'];
  const ICON = {
    tick: '<svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2.5 7 3 3 5-6.5"/></svg>',
    bell: '<svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M6 1a3.6 3.6 0 0 0-3.6 3.6c0 2.6-1 3.6-1.4 4h10c-.4-.4-1.4-1.4-1.4-4A3.6 3.6 0 0 0 6 1Zm-1.3 9a1.4 1.4 0 0 0 2.6 0z"/></svg>',
    repeat: '<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 5.5A3.5 3.5 0 0 1 5.5 2H9M7.5.5 9 2 7.5 3.5M10 6.5A3.5 3.5 0 0 1 6.5 10H3M4.5 11.5 3 10l1.5-1.5"/></svg>',
    grip: '<svg width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M1 1h14M1 5h14M1 9h14"/></svg>',
    cross: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg>',
  };

  // ---- the data ----
  // The phone's copy wins when there is one: it's the one that travels in the phone's
  // backup, and it's where taps on notifications go. localStorage just gives the
  // first screen something to draw straight away.
  const read = k => { try { return JSON.parse(localStorage.getItem('nudge.' + k)); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem('nudge.' + k, JSON.stringify(v)); } catch {} };
  let state = L.tidy(L.cleanState(read('state')), Date.now());
  if (!read('state')) state.lists = [{ id: 'home', name: 'Home', colour: COLOURS[1] }, { id: 'work', name: 'Work', colour: COLOURS[0] }];
  let tab = ['today', 'upcoming', 'lists'].includes(read('tab')) ? read('tab') : 'today';

  const now = () => new Date();
  const listOf = id => state.lists.find(l => l.id === id);

  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    write('state', state);
    const open = state.tasks.filter(L.isOpen);
    toApp({ type: 'save', state: JSON.stringify(state), alarms: L.schedule(state, now(), late)/* ios:cut */, widget: { day: L.iso(now()), items: L.widgetItems(state.tasks, now()) }/* ios:end */ });
    if (/* ios:cut */app && /* ios:end */open.some(x => x.reminders.length) && health && !health.notifications && !read('askedNotify')) {
      write('askedNotify', true);
      toApp({ type: 'askNotifications' });
    }
    /* ios:cut */
    askForExact();
    /* ios:end */
  }
  function commit() { save(); render(); }
  // Typing saves once it pauses, not on every key: each save sets every reminder again.
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 400);
  }
  function saveNow() { if (saveTimer) save(); }
  /* ios:cut */
  window.nudgeFlush = saveNow;
  /* ios:end */
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
  window.addEventListener('pagehide', saveNow);

  function setTask(id, change, soon) {
    state.tasks = state.tasks.map(t => (t.id === id ? { ...t, ...change } : t));
    if (soon) saveSoon(); else save();
  }
  const task = id => state.tasks.find(t => t.id === id);

  // ---- undo ----
  let toastTimer = 0, undo = null;
  function say(text, restore) {
    clearTimeout(toastTimer);
    undo = restore || null;
    $('toastText').textContent = text;
    $('toastUndo').hidden = !restore;
    $('toast').hidden = false;
    placeToast();
    toastTimer = setTimeout(() => { $('toast').hidden = true; undo = null; }, 5000);
  }
  // Over a page, the footer can't be reached, so the message goes on the page: the one on
  // top, and it follows as pages open and close, so Undo stays in reach. A question isn't a
  // page, and the message waits behind it.
  function placeToast() {
    if ($('toast').hidden) return;
    const page = topPage();
    // Already there: left alone, so it isn't read out again.
    if ($('toast').parentNode === (page || document.querySelector('footer'))) return;
    // Where the page runs down under the home bar, it sits above the page's add box, clear of it.
    const quick = /* ios:cut */ios && /* ios:end */page ? page.querySelector('.page-quick') : null;
    if (quick) quick.before($('toast')); else if (page) page.append($('toast')); else document.querySelector('footer').prepend($('toast'));
  }
  $('toastUndo').addEventListener('click', () => {
    if (undo) undo();
    undo = null;
    $('toast').hidden = true;
  });

  // ---- drawing a task ----
  /* ios:cut */
  // On Android a reminder set to keep nudging goes on after its time until it's dealt with,
  // and only the phone knows if it has been: it counts as still ringing, as Alarms.keep has it.
  const nudging = t => !ios && L.isOpen(t) && L.nagOf(t) > 0 && t.reminders.length > 0;
  /* ios:end */
  // Whether anything is still to ring. A reminder whose time has gone by isn't one.
  const rings = t => L.firings(t, now(), 60, false, late).length > 0/* ios:cut */ || nudging(t)/* ios:end */;
  // The tasks drawn with a bell, to tell when one has rung its last while the app sits open.
  const bells = () => state.tasks.filter(rings).map(t => t.id).join();
  let belled = '';
  // Under a heading that already says the day, the row leaves it out.
  function subline(t, showList = true, headed = null) {
    const sub = el('div', 'sub');
    const day = L.iso(now());
    if (t.due) {
      const when = [t.due === headed ? '' : L.dayText(t.due, now()), L.timeText(t.time, state.prefs.use24)].filter(Boolean).join(', ');
      if (when) sub.append(el('span', !t.done && t.due < day ? 'late' : '', when));
    }
    if (t.repeat) { const s = el('span'); s.innerHTML = ICON.repeat; s.append(L.repeatText(t.repeat)); sub.append(s); }
    if (rings(t)) {
      const s = el('span'/* ios:cut */, t.loud ? 'loud' : ''/* ios:end */);
      s.innerHTML = ICON.bell;
      /* ios:cut */
      if (t.loud) s.append('Rings like a call'); else
      /* ios:end */
      if (t.nag) s.append('Keeps nudging');
      else if (t.reminders.length > 1) s.append(String(t.reminders.length), el('span', 'vh', 'reminders'));
      else s.append(el('span', 'vh', 'Reminder'));
      sub.append(s);
    }
    if (t.subs.length) sub.append(el('span', '', `${t.subs.filter(x => x.done).length}/${t.subs.length}`));
    const list = showList && listOf(t.list);
    if (list) { const s = el('span'); const d = el('i', 'dot'); d.style.background = list.colour; s.append(d, list.name); sub.append(s); }
    return sub;
  }

  function row(t, showList = true, sortable = false, headed = null) {
    const r = el('div', `${t.done ? 'task done' : 'task'}${sortable ? ' sortable' : ''}`);
    r.dataset.id = t.id;
    const tick = el('button', `tick pri${t.pri}`);
    tick.type = 'button';
    tick.dataset.tick = t.id;
    tick.setAttribute('aria-label', t.done ? `Mark ${t.title} not done` : `Mark ${t.title} done`);
    tick.innerHTML = `<i>${ICON.tick}</i>`;
    const main = el('button', 'task-main');
    main.type = 'button';
    main.dataset.open = t.id;
    main.append(el('b', '', t.title));
    const sub = subline(t, showList, headed);
    if (sub.childElementCount) main.append(sub);
    r.append(tick, main);
    if (sortable) {
      const grip = el('button', 'grip');
      grip.type = 'button';
      grip.setAttribute('aria-label', `Move ${t.title}. Use the up and down arrow keys.`);
      grip.innerHTML = ICON.grip;
      r.append(grip);
    }
    return r;
  }
  const taskList = (tasks, showList, sortable, headed) => { const box = el('div', 'tasks'); box.append(...tasks.map(t => row(t, showList, sortable, headed))); return box; };
  // A section heading. A count only where the rows themselves are hidden.
  function head(text, actions = [], cls = '') {
    const h = el('div', `head ${cls}`);
    const name = el('span', '', text);
    name.setAttribute('role', 'heading');
    name.setAttribute('aria-level', '2');
    h.append(name);
    const acts = actions.filter(Boolean);
    if (acts.length) { const box = el('span', 'acts'); box.append(...acts); h.append(box); }
    return h;
  }
  // A heading's button. Its label says what it acts on, as "Hide" alone doesn't.
  function action(text, key, label, expanded) {
    const b = el('button', '', text);
    b.type = 'button';
    b.dataset[key] = '1';
    b.setAttribute('aria-label', label);
    if (expanded != null) b.setAttribute('aria-expanded', String(expanded));
    return b;
  }
  // Done today and Completed: shown, or folded away behind their count.
  const folded = (name, count, open, key, what, extra = []) =>
    head(open ? name : `${name} (${count})`, [...(open ? extra : []), action(open ? 'Hide' : 'Show', key, `${open ? 'Hide' : 'Show'} ${what}`, open)]);

  // ---- the three tabs ----
  let showDoneToday = false;
  // The top of a tab: one big figure, and a line on what it means.
  function hero(n, label, sub, cls = '') {
    const h = el('div', `hero ${cls}`);
    const big = el('b', 'big', String(n));
    big.setAttribute('aria-hidden', 'true');
    const words = el('div', 'hero-words');
    const name = el('span', 'hero-k', label);
    name.setAttribute('role', 'heading');
    name.setAttribute('aria-level', '2');
    name.setAttribute('aria-label', `${n} ${label}`);
    words.append(name);
    if (sub) words.append(el('span', 'hero-sub', sub));
    h.append(big, words);
    return h;
  }
  const minutes = time => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
  // Today's timed tasks along the day: a mark for each, filled once done, red once its time has gone,
  // and a line for now. It runs 6am to midnight, or wider for a task outside that.
  function dayLine(tasks) {
    const at = now(), nowMin = at.getHours() * 60 + at.getMinutes();
    const timed = tasks.filter(t => t.time);
    const times = timed.map(t => minutes(t.time));
    const from = Math.min(360, ...times.map(m => Math.floor(m / 60) * 60)), to = Math.max(1440, ...times.map(m => Math.ceil((m + 1) / 60) * 60));
    const x = m => `${(((m - from) / (to - from)) * 100).toFixed(2)}%`;
    const box = el('div', 'line');
    box.setAttribute('aria-hidden', 'true');
    const track = el('div', 'line-track');
    const past = el('i', 'line-past');
    past.style.width = x(Math.max(from, Math.min(to, nowMin)));
    track.append(past);
    for (const t of timed.sort((a, b) => minutes(a.time) - minutes(b.time))) {
      const m = el('i', `mark${t.done ? ' done' : minutes(t.time) < nowMin ? ' late' : ''}`);
      m.style.left = x(minutes(t.time));
      track.append(m);
    }
    if (nowMin >= from && nowMin <= to) { const n = el('i', 'line-now'); n.style.left = x(nowMin); track.append(n); }
    const scale = el('div', 'line-scale');
    for (let m = from; m <= to; m += (to - from) / 3) {
      const h = Math.round(m / 60) % 24;
      const s = el('span', '', state.prefs.use24 ? `${String(h).padStart(2, '0')}:00` : `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`);
      s.style.left = x(m);
      scale.append(s);
    }
    box.append(track, scale);
    return box;
  }
  // Today's figure: what's left, what's done, and what's next.
  function todayHead(overdue, today, done) {
    const left = overdue.length + today.length;
    const day = L.iso(now()), nowMin = now().getHours() * 60 + now().getMinutes();
    const next = today.filter(t => t.time && minutes(t.time) >= nowMin).sort((a, b) => minutes(a.time) - minutes(b.time))[0];
    const sub = [done.length ? `${done.length} done` : '', next ? `next ${L.timeText(next.time, state.prefs.use24)}` : '', overdue.length ? `${overdue.length} overdue` : ''].filter(Boolean).join(' \u00b7 ');
    const box = el('div', 'top-figure');
    if (left || !done.length) box.append(hero(left, left ? 'to do today' : 'due today', sub, left ? '' : 'calm'));
    else box.append(hero(done.length, 'done today', 'All clear', 'clear'));
    const onDay = [...today, ...done.filter(t => t.due === day)];
    if (onDay.some(t => t.time)) box.append(dayLine(onDay));
    else if (left + done.length) {
      // No times today: a bar that fills as the day's tasks get done.
      const bar = el('div', 'bar');
      bar.setAttribute('aria-hidden', 'true');
      const fill = el('i');
      fill.style.width = `${(done.length / (left + done.length)) * 100}%`;
      bar.append(fill);
      box.append(bar);
    }
    return box;
  }
  // First run: what you type, and the task it turns into.
  function howTo() {
    const box = el('div', 'how');
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', 'Type Call mum tomorrow 5pm #home and Nudge makes a task, Call mum, for tomorrow at 5 pm in Home.');
    const home = state.lists.find(l => l.name.toLowerCase() === 'home');
    box.innerHTML = `<p class="how-type" aria-hidden="true">Call mum <em>tomorrow 5pm</em> <em>#home</em></p>
      <div class="how-task" aria-hidden="true"><i></i><span><b>Call mum</b><small>Tomorrow, ${L.timeText('17:00', state.prefs.use24)}<u style="background:${home ? home.colour : 'var(--pos)'}"></u>Home</small></span></div>`;
    return box;
  }
  // An empty page: the outline of the tasks that will be here, fading out, and a line saying so.
  function blank(title, colour) {
    const box = el('div', 'blank');
    const ghost = el('div', 'ghost');
    ghost.setAttribute('aria-hidden', 'true');
    for (const w of [58, 42, 66]) { const r = el('i'); r.append(el('u'), el('s')); r.lastChild.style.width = w + '%'; ghost.append(r); }
    if (colour) ghost.style.setProperty('--tint', colour);
    box.append(ghost, el('p', 'blank-t', title));
    return box;
  }
  function renderToday() {
    const { overdue, today } = L.today(state.tasks, now());
    // First run: what to type, and nothing else.
    if (!state.tasks.some(t => !t.deleted)) return [howTo()];
    const out = [todayHead(overdue, today, L.doneToday(state.tasks, now()))];
    if (overdue.length) {
      const movable = overdue.some(t => L.canMove(t, now()));
      out.push(head('Overdue', [movable && action('Move to today', 'moveOverdue', 'Move overdue tasks to today')], 'late'), taskList(overdue));
    }
    const day = L.iso(now());
    // Without Overdue above it, the tab already says Today.
    if (today.length) out.push(...(overdue.length ? [head('Today')] : []), taskList(today, true, false, day));
    const done = L.doneToday(state.tasks, now());
    if (out.length === 1) {
      // Nothing for today: the next things due, so the day isn't a blank page.
      const next = L.upcoming(state.tasks, now()).days.flatMap(d => d.tasks).slice(0, 3);
      if (next.length && !done.length) out.push(head('Next up'), taskList(next));
    }
    if (done.length) {
      out.push(folded('Done today', done.length, showDoneToday, 'doneToday', 'tasks done today'));
      if (showDoneToday) out.push(taskList(done, true, false, day));
    }
    return out;
  }
  function renderUpcoming() {
    const { days, someday } = L.upcoming(state.tasks, now());
    // The week ahead as bars, one a day, and a tap goes to that day.
    const due = new Map(days.map(d => [d.date, d.tasks.length]));
    const first = L.iso(now());
    // Today's bar is what's left of today (with any overdue), and takes you to Today.
    const { overdue, today } = L.today(state.tasks, now());
    due.set(first, overdue.length + today.length);
    const week = [...Array(7)].map((_, i) => { const date = L.addDays(first, i); return { date, n: due.get(date) || 0 }; });
    const most = Math.max(1, ...week.map(d => d.n));
    const total = week.reduce((a, d) => a + d.n, 0);
    const later = days.filter(d => d.date > L.addDays(first, 6)).reduce((a, d) => a + d.tasks.length, 0);
    const box = el('div', 'top-figure');
    box.append(hero(total, 'due this week', [later ? `${later} later` : '', someday.length ? `${someday.length} with no date` : ''].filter(Boolean).join(' \u00b7 '), total ? '' : 'calm'));
    const chart = el('div', 'bars');
    for (const [i, d] of week.entries()) {
      const at = new Date(d.date + 'T12:00');
      const c = el(d.n ? 'button' : 'div', `bd${i ? '' : ' now'}${d.n ? ' has' : ''}`);
      if (d.n) { c.type = 'button'; c.dataset[i ? 'day' : 'tab'] = i ? d.date : 'today'; c.setAttribute('aria-label', `${L.dayText(d.date, now())}, ${d.n} due`); }
      else c.setAttribute('aria-hidden', 'true');
      const col = el('span', 'bd-col');
      const bar = el('i');
      bar.style.height = d.n ? `${Math.max(14, (d.n / most) * 100)}%` : '';
      col.append(el('small', '', d.n ? String(d.n) : ''), bar);
      c.append(col, el('span', 'bd-day', new Intl.DateTimeFormat('en-AU', { weekday: 'narrow' }).format(at)), el('b', '', String(at.getDate())));
      chart.append(c);
    }
    box.append(chart);
    const out = [box];
    for (const d of days) { const h = head(L.dayText(d.date, now())); h.dataset.at = d.date; out.push(h, taskList(d.tasks, true, false, d.date)); }
    if (someday.length) out.push(head('No date'), taskList(someday));
    if (out.length === 1) out.push(blank('Nothing coming up'));
    return out;
  }
  function renderLists() {
    const box = el('div', 'tiles');
    const count = id => state.tasks.filter(t => L.isOpen(t) && (t.list || null) === id).length;
    const line = (id, name, colour) => {
      const b = el('button', 'tile');
      b.type = 'button';
      b.dataset.list = id || 'inbox';
      const n = count(id);
      b.setAttribute('aria-label', `${name}, ${n} to do`);
      const d = el('i', 'dot');
      d.style.background = colour;
      const top = el('span', 'tile-top');
      top.append(d, el('span', n ? 'tile-n' : 'tile-n none', String(n)));
      b.append(top, el('span', 'tile-k', name));
      return b;
    };
    const add = el('button', 'tile adder');
    add.type = 'button';
    add.dataset.newList = '1';
    add.innerHTML = '<span class="tile-top"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg></span>';
    add.append(el('span', 'tile-k', 'New list'));
    box.append(line(null, 'Inbox', 'var(--line-strong)'), ...state.lists.map(l => line(l.id, l.name, l.colour)), add);
    const open = state.tasks.filter(L.isOpen).length;
    const lists = state.lists.length;
    const top = el('div', 'top-figure');
    top.append(hero(open, open === 1 ? 'task to do' : 'tasks to do', `in ${lists + 1} ${lists ? 'lists' : 'list'}`, open ? '' : 'calm'));
    return [top, box];
  }

  function render() {
    for (const b of document.querySelectorAll('#tabbar [data-tab]')) { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
    $('meta').textContent = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }).format(now());
    belled = bells();
    $('view').replaceChildren(...{ today: renderToday, upcoming: renderUpcoming, lists: renderLists }[tab]());
    if ($('listPage').open) renderListPage();
    if ($('findPage').open) renderFind();
  }

  function goTab(e) {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    const same = tab === b.dataset.tab;
    tab = b.dataset.tab;
    write('tab', tab);
    if (!same) render();
    $('view').scrollTo({ top: 0, behavior: same ? 'smooth' : 'instant' });
  }
  $('tabbar').addEventListener('click', goTab);
  $('view').addEventListener('click', goTab);

  // Drawing again replaces the rows, and focus goes with them. It comes back to the
  // row, or the one that took its place, and only if it was on a row to begin with.
  function placeOf(r) {
    const region = r?.closest('#view, #listBody, #findBody');
    if (!region) return null;
    const ids = [...region.querySelectorAll('.task')].map(x => x.dataset.id);
    const i = ids.indexOf(r.dataset.id);
    return { region, id: r.dataset.id, done: r.classList.contains('done'), next: [ids[i + 1], ids[i - 1]].filter(Boolean) };
  }
  // [same] says whether the row itself counts if it's still there, given whether it's done now.
  function refocus(place, key, same = () => true) {
    if (!place) return;
    const find = id => place.region.querySelector(`.task[data-id="${CSS.escape(id)}"]`);
    const here = find(place.id);
    const r = here && same(here.classList.contains('done')) ? here : place.next.map(find).find(Boolean);
    r?.querySelector(`[data-${key}]`)?.focus();
  }

  // Ticks and rows work the same everywhere they're drawn.
  function toggle(id) {
    const before = task(id);
    if (!before) return;
    haptic();
    // A row that's moved to Done or back isn't where the list was going: the next one is.
    const place = placeOf(document.activeElement?.closest('.task'));
    const back = () => refocus(place, 'tick', done => done === place.done);
    if (before.done) { setTask(id, { done: null }); render(); return back(); }
    const after = L.complete(before, now());
    state.tasks = state.tasks.map(t => (t.id === id ? after : t));
    commit();
    back();
    say(after.done ? 'Done' : `Next: ${L.dayText(after.due, now())}`, () => { state.tasks = state.tasks.map(t => (t.id === id ? before : t)); commit(); });
  }
  document.addEventListener('click', e => {
    const tick = e.target.closest('[data-tick]');
    if (tick) return toggle(tick.dataset.tick);
    const open = e.target.closest('[data-open]');
    if (open) return openTask(open.dataset.open);
    const day = e.target.closest('[data-day]');
    if (day) return $('view').querySelector(`[data-at="${day.dataset.day}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const list = e.target.closest('[data-list]');
    if (list) return openList(list.dataset.list === 'inbox' ? null : list.dataset.list);
    if (e.target.closest('[data-new-list]')) return newList();
    if (e.target.closest('[data-done-today]')) { showDoneToday = !showDoneToday; return render(); }
    if (e.target.closest('[data-move-overdue]')) {
      // Undo puts back only these dates, not anything done since.
      const day = L.iso(now());
      const was = new Map(state.tasks.filter(t => L.canMove(t, now())).map(t => [t.id, t.due]));
      state.tasks = L.moveOverdue(state.tasks, now());
      commit();
      return say('Moved to today', () => {
        state.tasks = state.tasks.map(t => (was.has(t.id) && t.due === day ? { ...t, due: was.get(t.id) } : t));
        commit();
      });
    }
    if (e.target.closest('[data-close]')) e.target.closest('dialog').close();
  });

  // ---- quick add ----
  function parseQuick(text) {
    const q = L.parseQuick(text, now(), state.lists, { use24: state.prefs.use24 });
    /* ios:cut */
    // The iPhone can't ring like a call, so three marks there mean urgent and no more.
    if (ios) q.loud = false;
    /* ios:end */
    return q;
  }
  function previewText(q) {
    const bits = [];
    if (q.due) bits.push(L.dayText(q.due, now()));
    if (q.time) bits.push(L.timeText(q.time, state.prefs.use24));
    if (q.repeat) bits.push(L.repeatText(q.repeat));
    if (q.listName) bits.push(listOf(q.list)?.name || `New list: ${q.listName}`);
    if (q.pri) bits.push(q.pri === 2 ? 'Urgent' : 'High');
    if (q.remind != null) bits.push(L.reminderText({ before: q.remind }, now(), state.prefs.use24, q.time));
    /* ios:cut */
    if (q.loud) bits.push('Rings like a call');
    /* ios:end */
    return bits.join(' · ');
  }
  function addFrom(text, list) {
    const q = parseQuick(text);
    if (!q.title) return null;
    if (q.listName && !q.list) {
      // No longer than a name typed on the list's own page can be, and one cut short is found again.
      const name = (q.listName[0].toUpperCase() + q.listName.slice(1)).slice(0, 30);
      const made = state.lists.find(l => l.name === name) || { id: L.newId(now()), name, colour: COLOURS[state.lists.length % COLOURS.length] };
      if (!listOf(made.id)) state.lists = [...state.lists, made];
      q.list = made.id;
    }
    const t = L.makeTask({ ...q, list: q.list || list || null }, now(), state.prefs);
    state.tasks = [...state.tasks, t];
    commit();
    return t;
  }
  function preview() {
    const text = previewText(parseQuick($('quickBox').value));
    $('preview').hidden = !text;
    $('preview').textContent = text;
  }
  // Half typed, it's still there if the app is closed or reloaded.
  $('quickBox').value = read('draft') || '';
  if ($('quickBox').value) preview();
  $('quickBox').addEventListener('input', () => { write('draft', $('quickBox').value); preview(); });
  $('quick').addEventListener('submit', e => {
    e.preventDefault();
    const t = addFrom($('quickBox').value);
    if (!t) return;
    $('quickBox').value = '';
    write('draft', '');
    $('preview').hidden = true;
    // Show where it went, if that isn't on the tab in view.
    const here = tab === 'lists' || (tab === 'today' ? t.due && t.due <= L.iso(now()) : !t.due || t.due > L.iso(now()));
    if (!here) say(t.due ? `Added for ${L.dayText(t.due, now())}` : 'Added with no date');
  });
  // The + opens the box in place of the tab bar. It stays for the next task, and goes when you
  // leave it (a half-typed one is kept for next time), or with Back or Escape.
  const adding = () => !$('quick').hidden;
  function openAdd() {
    $('quick').hidden = false;
    $('tabbar').hidden = true;
    $('addBtn').setAttribute('aria-expanded', 'true');
    $('quickBox').focus();
    /* ios:cut */
    tellBack();
    /* ios:end */
  }
  function closeAdd() {
    if (!adding()) return;
    $('quick').hidden = true;
    $('tabbar').hidden = false;
    $('addBtn').setAttribute('aria-expanded', 'false');
    if ($('quick').contains(document.activeElement)) document.activeElement.blur();
    /* ios:cut */
    tellBack();
    /* ios:end */
  }
  $('addBtn').addEventListener('click', openAdd);
  // The add button keeps the focus in the box, so the keyboard stays up between tasks.
  $('quick').querySelector('.add').addEventListener('pointerdown', e => e.preventDefault());
  $('quickBox').addEventListener('blur', () => setTimeout(() => { if (!$('quick').contains(document.activeElement)) closeAdd(); }, 0));
  $('quickBox').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeAdd(); } });

  // ---- one list ----
  // Edit mode brings the name, the colours, Delete and the drag handles.
  let openListId;
  let showDone = false, listEditing = false, draft = null, editName = '';
  // New list's list is only saved once it's named, coloured, given a task or kept with
  // Done, so backing out, or the app closing, leaves nothing behind.
  const pageList = () => listOf(openListId) || (draft?.id === openListId ? draft : null);
  function keepDraft() {
    if (!draft) return;
    state.lists = [...state.lists, draft];
    draft = null;
  }
  function renderListPage() {
    const list = pageList();
    $('listTitle').textContent = list ? list.name : 'Inbox';
    const mine = state.tasks.filter(t => !t.deleted && (t.list || null) === openListId);
    const open = L.listOrder(mine.filter(t => !t.done));
    const done = mine.filter(t => t.done).sort((a, b) => b.done - a.done);
    listEditing = listEditing && !!list;
    $('listEdit').hidden = !list;
    // A pencil to edit; while editing, the word Done in its place.
    $('listEdit').setAttribute('aria-label', listEditing ? 'Done' : 'Edit');
    $('listEdit').classList.toggle('on', listEditing);
    $('listShare').hidden = listEditing || !open.length;
    $('listDelete').hidden = !listEditing || !!draft;
    $('listForm').hidden = !listEditing;
    if (listEditing) drawSwatches(list.colour);
    const out = [];
    // The list's figure: what's left, and a bar in its colour that fills as it gets done.
    if (!listEditing && open.length) {
      const top = el('div', 'top-figure');
      top.append(hero(open.length, 'to do', done.length ? `${done.length} done` : ''));
      if (done.length) {
        const bar = el('div', 'bar');
        bar.setAttribute('aria-hidden', 'true');
        const fill = el('i');
        fill.style.width = `${(done.length / mine.length) * 100}%`;
        if (list) fill.style.background = list.colour;
        bar.append(fill);
        top.append(bar);
      }
      out.push(top);
    }
    out.push(open.length ? taskList(open, false, listEditing) : blank(done.length ? 'All done' : `Nothing in ${list ? list.name : "this list"} yet`, list && list.colour));
    if (done.length) {
      out.push(folded('Completed', done.length, showDone, 'doneToggle', 'completed tasks', [action('Clear', 'clearDone', 'Clear completed tasks')]));
      if (showDone) out.push(taskList(done, false));
    }
    $('listBody').replaceChildren(...out);
  }
  function openList(id, editing = false) {
    openListId = id;
    showDone = false;
    listEditing = editing;
    editName = pageList()?.name || '';
    $('listName').value = editName;
    renderListPage();
    show('listPage');
  }
  // It opens in edit mode, ready to name. The keyboard waits for a tap on the name.
  function newList() {
    draft = { id: L.newId(now()), name: 'New list', colour: COLOURS[state.lists.length % COLOURS.length] };
    openList(draft.id, true);
    // Empty, so Name shows and typing starts clean. Left empty, it stays New list.
    $('listName').value = '';
  }
  function setList(change) {
    if (draft) { draft = { ...draft, ...change }; keepDraft(); return; }
    state.lists = state.lists.map(l => (l.id === openListId ? { ...l, ...change } : l));
  }
  $('listEdit').addEventListener('click', () => {
    if (listEditing) keepDraft();   // Done keeps a new list, even unnamed
    listEditing = !listEditing;
    editName = pageList()?.name || '';
    $('listName').value = editName;
    commit();
  });
  // Changes save as they're made. Emptied, the name goes back to what it was.
  $('listName').addEventListener('input', () => {
    const name = $('listName').value.trim() || editName;
    $('listTitle').textContent = name;
    if (pageList()?.name === name) return;
    setList({ name });
    saveSoon();
  });
  $('listNameForm').addEventListener('submit', e => { e.preventDefault(); $('listName').blur(); });
  function drawSwatches(current) {
    $('listColours').replaceChildren(...COLOURS.map((c, i) => {
      const b = el('button', 'swatch');
      b.type = 'button';
      b.style.background = c;
      b.dataset.colour = c;
      b.setAttribute('aria-pressed', String(c === current));
      b.setAttribute('aria-label', `Colour ${i + 1}`);
      return b;
    }));
  }
  $('listColours').addEventListener('click', e => {
    const b = e.target.closest('[data-colour]');
    if (!b) return;
    setList({ colour: b.dataset.colour });
    save();
    drawSwatches(b.dataset.colour);
  });
  $('listPage').addEventListener('close', () => {
    draft = null;
    listEditing = false;
    commit();
  });
  $('listBody').addEventListener('click', e => {
    if (e.target.closest('[data-clear-done]')) {
      const stamp = +now();
      state.tasks = state.tasks.map(t => (t.done && !t.deleted && (t.list || null) === openListId ? { ...t, deleted: stamp } : t));
      commit();
      return say('Cleared', () => { state.tasks = state.tasks.map(t => (t.deleted === stamp ? { ...t, deleted: null } : t)); commit(); });
    }
    if (!e.target.closest('[data-done-toggle]')) return;
    showDone = !showDone;
    renderListPage();
  });

  // Rows move by the grip, or by the arrow keys on it.
  let lifted = null;
  const openRows = () => [...$('listBody').querySelectorAll('.task.sortable')];
  function placeRow(ids) {
    const order = new Map(ids.map((id, i) => [id, i]));
    state.tasks = state.tasks.map(t => (order.has(t.id) ? { ...t, order: order.get(t.id) } : t));
    // An Undo from before the drag would put a task back in an old place.
    undo = null;
    $('toast').hidden = true;
    save();
    renderListPage();
  }
  $('listBody').addEventListener('pointerdown', e => {
    const grip = e.target.closest('.grip');
    if (!grip) return;
    const r = grip.closest('.task');
    const rows = openRows();
    grip.setPointerCapture(e.pointerId);
    r.classList.add('lifted');
    const middle = x => { const b = x.getBoundingClientRect(); return b.top + b.height / 2; };
    lifted = { id: e.pointerId, r, rows, from: rows.indexOf(r), to: rows.indexOf(r), y: e.clientY, h: r.getBoundingClientRect().height, centres: rows.map(middle) };
  });
  $('listBody').addEventListener('pointermove', e => {
    if (!lifted || e.pointerId !== lifted.id) return;
    const { r, rows, from, h, centres } = lifted;
    const dy = e.clientY - lifted.y;
    r.style.transform = `translateY(${dy}px)`;
    // Its place is however many rows it has passed, whatever their heights.
    lifted.to = centres.filter((c, i) => i !== from && c < centres[from] + dy).length;
    rows.forEach((x, i) => {
      if (x === r) return;
      const shift = i > from && i <= lifted.to ? -h : i < from && i >= lifted.to ? h : 0;
      x.style.transform = shift ? `translateY(${shift}px)` : '';
    });
  });
  function dropRow(e) {
    if (!lifted || e.pointerId !== lifted.id) return;
    const { rows, from, to } = lifted;
    lifted = null;
    const ids = rows.map(x => x.dataset.id);
    if (e.type === 'pointerup' && to !== from) { ids.splice(to, 0, ...ids.splice(from, 1)); haptic(); placeRow(ids); } else renderListPage();
  }
  $('listBody').addEventListener('pointerup', dropRow);
  $('listBody').addEventListener('pointercancel', dropRow);
  $('listBody').addEventListener('keydown', e => {
    const grip = e.target.closest('.grip');
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!grip || !step) return;
    e.preventDefault();
    const ids = openRows().map(x => x.dataset.id);
    const from = ids.indexOf(grip.closest('.task').dataset.id);
    const to = Math.max(0, Math.min(ids.length - 1, from + step));
    ids.splice(to, 0, ...ids.splice(from, 1));
    placeRow(ids);
    openRows()[to].querySelector('.grip').focus();
  });

  $('listShare').addEventListener('click', () => {
    const list = listOf(openListId);
    const name = list ? list.name : 'Inbox';
    const lines = L.listOrder(state.tasks.filter(t => L.isOpen(t) && (t.list || null) === openListId)).map(t => `- ${t.title}`);
    const text = [name, ...lines].join('\n');
    /* ios:cut */if (app) /* ios:end */return toApp({ type: 'share', title: name, text });
    /* ios:cut */
    if (navigator.share) return navigator.share({ text }).catch(() => {});
    navigator.clipboard?.writeText(text).then(() => say('Copied'), () => {});
    /* ios:end */
  });
  $('listQuick').addEventListener('submit', e => {
    e.preventDefault();
    if (!$('listBox').value.trim()) return;
    keepDraft();
    if (addFrom($('listBox').value, openListId)) $('listBox').value = '';
  });
  // Its tasks go to the Inbox rather than vanish, and it asks first, saying so.
  $('listDelete').addEventListener('click', () => {
    const list = listOf(openListId);
    if (!list) return;
    const n = state.tasks.filter(t => !t.deleted && t.list === list.id).length;
    $('askTitle').textContent = `Delete ${list.name}?`;
    $('askText').textContent = n ? `Its ${n === 1 ? 'task moves' : `${n} tasks move`} to Inbox.` : 'It has no tasks.';
    show('listAsk');
  });
  $('listAsk').addEventListener('click', e => { if (e.target.closest('[data-cancel]')) $('listAsk').close(); });
  $('askDelete').addEventListener('click', () => {
    const id = openListId;
    state.lists = state.lists.filter(l => l.id !== id);
    state.tasks = state.tasks.map(t => (t.list === id ? { ...t, list: null, order: undefined } : t));
    $('listAsk').close();
    $('listPage').close();
    commit();
  });

  // ---- one task ----
  let editing = null;
  function openTask(id) {
    const t = task(id);
    if (!t) return;
    editing = id;
    $('fTitle').value = t.title;
    $('fNotes').value = t.notes;
    $('fDue').value = t.due || '';
    $('fTime').value = t.time || '';
    // Quick add can make repeats the menu doesn't list, like every 3 days. One
    // added for another task goes, so it isn't offered here.
    const repeat = t.repeat ? `${t.repeat.every || 1} ${t.repeat.unit}` : '';
    for (const o of $('fRepeat').querySelectorAll('[data-extra]')) if (o.value !== repeat) o.remove();
    if (repeat && ![...$('fRepeat').options].some(o => o.value === repeat)) {
      const o = el('option', '', L.repeatText(t.repeat));
      o.value = repeat;
      o.dataset.extra = '1';
      $('fRepeat').append(o);
    }
    $('fRepeat').value = repeat === '1 days' ? '1 days' : repeat;
    $('fUntil').value = t.repeat?.until || '';
    /* ios:cut */
    $('fLoud').checked = !!t.loud;
    /* ios:end */
    $('fPri').value = String(t.pri);
    $('fList').replaceChildren(el('option', '', 'Inbox'), ...state.lists.map(l => { const o = el('option', '', l.name); o.value = l.id; return o; }));
    $('fList').firstChild.value = '';
    $('fList').value = t.list || '';
    $('fCustomRow').hidden = true;
    drawTaskExtras();
    // The tick in the head stands as the row's does.
    $('taskTick').classList.toggle('ticked', !!t.done);
    $('taskTick').setAttribute('aria-label', t.done ? 'Mark not done' : 'Mark done');
    $('taskPage').querySelector('.page-body').scrollTop = 0;   // each task opens at its title
    show('taskPage');
    // Sized once the page is showing; hidden, they measure nothing.
    requestAnimationFrame(fitText);
  }
  function drawTaskExtras() {
    const t = task(editing);
    $('fUntilWrap').hidden = !t.repeat;
    $('fUntil').value = t.repeat?.until || '';
    $('fUntil').min = t.due || '';
    /* ios:cut */
    // With no reminder there's nothing to ring like a call, so both read as off.
    const loud = !!t.loud && t.reminders.length > 0;
    $('fLoud').checked = loud;
    // Ringing like a call nudges by itself, so this shows what it will really do.
    /* ios:end */
    $('fNag').value = String(L.nagOf({ ...t/* ios:cut */, loud/* ios:end */ }));
    /* ios:cut */
    $('fNag').disabled = loud;
    renderLoudFix();
    /* ios:end */
    $('fUntil').value = t.repeat?.until || '';
    const days = t.repeat?.unit === 'days' ? t.repeat.days || [] : null;
    $('fDaysRow').hidden = !days;
    if (days) {
      $('fDays').replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map(d => {
        const b = el('button', '', ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]);
        b.type = 'button';
        b.dataset.day = d;
        b.setAttribute('aria-pressed', String(days.includes(d)));
        return b;
      }));
    }
    $('fReminders').replaceChildren(...t.reminders.map((r, i) => {
      const text = L.reminderText(r, now(), state.prefs.use24, t.time);
      const row = el('div', 'row');
      const b = el('button', 'row-x');
      b.type = 'button';
      b.dataset.dropReminder = i;
      b.setAttribute('aria-label', `Remove reminder: ${text}`);
      b.innerHTML = ICON.cross;
      row.append(el('span', 'row-k', text));
      // One with nothing left to ring says so, rather than standing as if it were to come.
      if (L.isOpen(t) /* ios:cut */&& !nudging(t) /* ios:end */&& !L.firings({ ...t, reminders: [r], snooze: null }, now(), 60, false, late).length) row.append(el('span', 'row-v', 'Passed'));
      row.append(b);
      return row;
    }));
    $('fSubs').replaceChildren(...t.subs.map(s => {
      const r = el('div', s.done ? 'row step done' : 'row step');
      const tick = el('button', 'tick');
      tick.type = 'button';
      tick.dataset.stepTick = s.id;
      tick.setAttribute('aria-label', `Mark ${s.title} ${s.done ? 'not done' : 'done'}`);
      tick.innerHTML = `<i>${ICON.tick}</i>`;
      const x = el('button', 'step-x');
      x.type = 'button';
      x.dataset.stepDrop = s.id;
      x.setAttribute('aria-label', `Remove ${s.title}`);
      x.innerHTML = ICON.cross;
      r.append(tick, el('span', '', s.title), x);
      return r;
    }));
    rowValues(t);
  }
  // Each row shows its value on the right, or a quiet None.
  const chosen = sel => sel.selectedOptions[0]?.textContent || '';
  function value(id, text, set = !!text) {
    $(id).textContent = text || 'None';
    $(id).classList.toggle('set', set);
  }
  function rowValues(t) {
    value('vDue', t.due ? L.dayText(t.due, now()) : '');
    value('vTime', L.timeText(t.time, state.prefs.use24));
    value('vRepeat', chosen($('fRepeat')), !!t.repeat);
    value('vUntil', t.repeat?.until ? L.dayText(t.repeat.until, now()) : 'Never', !!t.repeat?.until);
    // The row has less room than the picker: an iPhone's longer wording is shortened to fit.
    value('vNag', chosen($('fNag')).replace(' minutes,', ' min,'), $('fNag').value !== '0');
    value('vList', chosen($('fList')), true);
    value('vPri', chosen($('fPri')), t.pri > 0);
    $('xDue').hidden = !t.due;
    $('xTime').hidden = !t.time;
    $('xUntil').hidden = !t.repeat?.until;
  }
  // The title and the notes are as tall as what's in them.
  function fitText() { for (const box of [$('fTitle'), $('fNotes')]) { box.style.height = ''; box.style.height = `${box.scrollHeight}px`; } }
  // A clear button empties its field as if it had been cleared by hand.
  for (const [x, field] of [['xDue', 'fDue'], ['xTime', 'fTime'], ['xUntil', 'fUntil']]) {
    // Focus stays on the row, as the button that was pressed goes away.
    $(x).addEventListener('click', () => { $(field).value = ''; $(field).dispatchEvent(new Event('change'));/* ios:cut */ if (!ios) $(field).focus();/* ios:end */ });
  }
  // Tapping anywhere on a date or time row opens its picker, wherever the page is running.
  for (const input of document.querySelectorAll('input.over')) {
    input.addEventListener('click', () => { try { input.showPicker(); } catch {} });
  }
  $('fNotes').addEventListener('input', fitText);
  // A title is one line of words, however many lines it runs to: Enter puts the keyboard
  // away, as it does for a list's name, and a pasted line break becomes a space.
  $('fTitle').addEventListener('input', () => {
    if ($('fTitle').value.includes('\n')) $('fTitle').value = $('fTitle').value.replace(/\s*\n\s*/g, ' ');
    fitText();
  });
  // Turned on its side, or the text made larger, the lines break somewhere else.
  window.addEventListener('resize', () => { if ($('taskPage').open) fitText(); });
  $('fTitle').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('fTitle').blur(); } });
  $('fTitle').addEventListener('beforeinput', e => { if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') { e.preventDefault(); $('fTitle').blur(); } });
  const edit = change => {
    const t = L.edited(task(editing), change);
    /* ios:cut */
    // Ringing like a call goes with the last reminder, or adding one later would bring it back unseen.
    if (t.loud && !t.reminders.length) t.loud = false;
    /* ios:end */
    setTask(editing, t);
    drawTaskExtras();
  };
  // Changes save as they're made, so there's no Save to miss.
  $('fTitle').addEventListener('input', () => { const v = $('fTitle').value.trim(); if (v) setTask(editing, { title: v }, true); });
  $('fNotes').addEventListener('input', () => setTask(editing, { notes: $('fNotes').value }, true));
  $('fDue').addEventListener('change', () => {
    const due = $('fDue').value || null;
    const t = task(editing);
    const change = { due };
    if (!due) {
      change.time = null;
      change.repeat = null;
      change.reminders = t.reminders.filter(r => r.before == null);   // nothing left to count back from
      $('fTime').value = '';
      $('fRepeat').value = '';
    } else if (t.repeat?.dom) change.repeat = { ...t.repeat, dom: L.parseDay(due).getDate() };
    if (due && t.repeat) { change.due = L.fitToDays(due, t.repeat); $('fDue').value = change.due; }
    if (due && !t.due && !t.reminders.length && state.prefs.defaultReminder != null) change.reminders = [{ before: state.prefs.defaultReminder }];
    edit(change);
  });
  $('fTime').addEventListener('change', () => {
    const time = $('fTime').value || null;
    const t = task(editing);
    const change = { time };
    if (time && !t.due) { change.due = L.iso(now()); $('fDue').value = change.due; }
    edit(change);
  });
  $('fRepeat').addEventListener('change', () => {
    const v = $('fRepeat').value;
    const t = task(editing);
    if (!v) return edit({ repeat: null });
    const [every, unit] = v.split(' ');
    const repeat = { every: Number(every), unit, until: t.repeat?.until || undefined };
    const due = L.fitToDays(t.due || L.iso(now()), repeat);
    $('fDue').value = due;
    repeat.dom = L.parseDay(due).getDate();
    if (unit === 'days') repeat.days = [L.parseDay(due).getDay()];
    edit({ due, repeat });
  });
  $('fDays').addEventListener('click', e => {
    const b = e.target.closest('[data-day]');
    if (!b) return;
    const t = task(editing), day = Number(b.dataset.day), days = t.repeat.days || [];
    const next = days.includes(day) ? days.filter(d => d !== day) : [...days, day];
    if (!next.length) return;   // a repeat needs at least one day
    const repeat = { ...t.repeat, days: next };
    const due = L.fitToDays(t.due, repeat);
    $('fDue').value = due;
    edit({ repeat, due });
  });
  $('fUntil').addEventListener('change', () => {
    const t = task(editing);
    if (t.repeat) edit({ repeat: { ...t.repeat, until: $('fUntil').value || undefined } });
  });
  $('fAddReminder').addEventListener('change', () => {
    const v = $('fAddReminder').value;
    $('fAddReminder').value = '';
    if (!v) return;
    if (v === 'custom') { $('fCustomRow').hidden = false; $('fCustom').focus(); try { $('fCustom').showPicker(); } catch {} return; }
    const t = task(editing);
    const before = Number(v);
    if (t.reminders.some(r => r.before === before)) return;
    // A reminder needs something to count back from.
    const change = { reminders: [...t.reminders, { before }] };
    if (!t.due) { change.due = L.iso(now()); $('fDue').value = change.due; }
    edit(change);
  });
  // An iPhone's picker says it has changed at every touch of it, so there the
  // reminder is added once the picker is put away.
  $('fCustom').addEventListener(/* ios:cut */ios ? /* ios:end */'blur'/* ios:cut */ : 'change'/* ios:end */, () => {
    const at = $('fCustom').value;
    const t = task(editing);
    if (!at || !t) return;
    $('fCustom').value = '';
    $('fCustomRow').hidden = true;
    edit({ reminders: [...t.reminders, { at }] });
    // Put away by leaving the task: its row is already drawn, so it's drawn again.
    if (!$('taskPage').open) render();
  });
  $('fReminders').addEventListener('click', e => {
    const b = e.target.closest('[data-drop-reminder]');
    if (!b) return;
    const t = task(editing);
    edit({ reminders: t.reminders.filter((_, i) => i !== Number(b.dataset.dropReminder)) });
  });
  $('fNag').addEventListener('change', () => edit({ nag: Number($('fNag').value) }));
  /* ios:cut */
  $('fLoud').addEventListener('change', () => {
    const t = task(editing);
    const change = { loud: $('fLoud').checked };
    // It needs a moment to ring at.
    if (change.loud && !t.reminders.length) {
      change.reminders = [{ before: 0 }];
      if (!t.due) { change.due = L.iso(now()); $('fDue').value = change.due; }
    }
    // If its time has gone by, it rings in 5 minutes, as its nudging would.
    if (change.loud) change.reminders = L.ensureRing({ ...t, ...change }, now(), L.LOUD_NAG).reminders;
    edit(change);
  });
  /* ios:end */
  $('fPri').addEventListener('change', () => edit({ pri: Number($('fPri').value) }));
  // Its place in the old list means nothing in the new one.
  $('fList').addEventListener('change', () => edit({ list: $('fList').value || null, order: undefined }));
  $('fSubForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = $('fSubBox').value.trim();
    if (!title) return;
    $('fSubBox').value = '';
    edit({ subs: [...task(editing).subs, { id: L.newId(now()), title, done: false }] });
  });
  $('fSubs').addEventListener('click', e => {
    const tick = e.target.closest('[data-step-tick]'), drop = e.target.closest('[data-step-drop]');
    const t = task(editing);
    if (tick) edit({ subs: t.subs.map(s => (s.id === tick.dataset.stepTick ? { ...s, done: !s.done } : s)) });
    if (drop) edit({ subs: t.subs.filter(s => s.id !== drop.dataset.stepDrop) });
  });
  // The tick in the head does what the row's does, Undo and all, and goes back to the list.
  $('taskTick').addEventListener('click', () => {
    const id = editing;
    $('taskPage').close();
    toggle(id);
  });
  $('taskDelete').addEventListener('click', () => {
    const id = editing;
    setTask(id, { deleted: +now() });
    $('taskPage').close();   // which draws the screen again
    say('Deleted', () => { setTask(id, { deleted: null }); render(); });
  });
  $('taskPage').addEventListener('close', () => {
    // Back to its row, unless focus has gone somewhere else, like the add box.
    const a = document.activeElement;
    const fromList = !a || a === document.body || $('taskPage').contains(a) || a.closest('.task');
    const top = openDialog();
    const region = top ? top.querySelector('#listBody, #findBody') : $('view');
    const place = fromList ? placeOf(region?.querySelector(`.task[data-id="${CSS.escape(editing)}"]`)) : null;
    saveNow();
    render();
    refocus(place, 'open');
  });

  // ---- search ----
  function renderFind() {
    // The field's own clear button, there while there's something to clear.
    $('findClear').hidden = !$('findBox').value;
    const hits = L.search(state.tasks, $('findBox').value);
    $('findBody').replaceChildren(...(hits.length ? [taskList(hits)] : $('findBox').value.trim() ? [el('p', 'empty', 'Nothing matches.')] : []));
  }
  $('searchBtn').addEventListener('click', () => {
    $('findBox').value = '';
    renderFind();
    show('findPage');
  });
  $('findBox').addEventListener('input', renderFind);
  // Clear empties the field as if by hand, and the field keeps the focus.
  // The press doesn't take the focus from the field, so a phone's keyboard stays up.
  $('findClear').addEventListener('mousedown', e => e.preventDefault());
  $('findClear').addEventListener('click', () => {
    $('findBox').value = '';
    $('findBox').dispatchEvent(new Event('input'));
    $('findBox').focus();
  });

  // ---- settings ----
  let health = null/* ios:cut */, askExact = false/* ios:end */;
  function renderHealth() {
    $('healthBox').hidden = !health;
    const warning = L.reminderWarning(health/* ios:cut */, askExact/* ios:end */);
    /* ios:cut */
    // While Ring on time? asks, the banner would only say it again.
    /* ios:end */
    $('warn').hidden = !warning /* ios:cut */|| $('exactAsk').open /* ios:end */|| !state.tasks.some(t => L.isOpen(t) && t.reminders.length);
    $('warn').textContent = warning || '';
    if (!health) return;
    const line = (name, ok/* ios:cut */, what/* ios:end */) => {
      const r = el('div', 'check');
      r.append(el('span', '', name));
      if (ok) r.append(el('b', '', 'On'));
      else {
        const b = el('button', 'tool', 'Turn on');
        b.type = 'button';
        b.addEventListener('click', () => toApp({ type: 'openSettings'/* ios:cut */, what/* ios:end */ }));
        r.append(b);
      }
      return r;
    };
    /* ios:cut */if (ios) return /* ios:end */$('health').replaceChildren(line('Notifications', health.notifications/* ios:cut */, 'notifications'/* ios:end */));
    /* ios:cut */
    $('health').replaceChildren(
      line('Notifications', health.notifications, 'notifications'),
      line('Exact alarms', health.exact, 'alarms'),
      line('No battery limits', health.battery, 'battery'),
      line('Full-screen alarms', health.fullScreen, 'fullscreen'),
      line('Show over other apps', health.overlay, 'overlay'),
    );
    /* ios:end */
  }
  $('warn').addEventListener('click', () => openSettings());

  /* ios:cut */
  // Says why before Android's settings page opens, and takes no for an answer.
  function askForExact() {
    const hasReminders = state.tasks.some(t => L.isOpen(t) && t.reminders.length);
    if (!L.shouldAskExact(health, askExact, hasReminders, read('askedExact'))) return;
    write('askedExact', true);
    show('exactAsk');
    renderHealth();
  }
  $('exactAsk').addEventListener('close', renderHealth);
  $('exactLater').addEventListener('click', () => $('exactAsk').close());
  $('exactGo').addEventListener('click', () => { $('exactAsk').close(); toApp({ type: 'openSettings', what: 'alarms' }); });

  function renderLoudFix() {
    const need = editing && task(editing)?.loud ? L.loudBlocker(health, askExact) : null;
    $('fLoudFix').hidden = !need;
    if (need) $('fLoudFix').textContent = need.text;
  }
  $('fLoudFix').addEventListener('click', () => {
    const need = L.loudBlocker(health, askExact);
    if (need) toApp({ type: 'openSettings', what: need.what });
  });
  /* ios:end */
  function openSettings() {
    $('sDefault').value = state.prefs.defaultReminder == null ? '' : String(state.prefs.defaultReminder);
    $('sSummary').value = state.prefs.summary || '';
    $('s24').checked = !!state.prefs.use24;
    settingsValues();
    renderTrash();
    renderHealth();
    show('settingsPage');
  }
  function renderTrash() {
    const gone = state.tasks.filter(t => t.deleted).sort((a, b) => b.deleted - a.deleted).slice(0, 30);
    $('trashBox').hidden = !gone.length;
    $('trash').replaceChildren(...gone.map(t => {
      const r = el('div', 'check');
      r.append(el('span', '', t.title));
      const b = el('button', 'tool', 'Restore');
      b.type = 'button';
      b.addEventListener('click', () => { setTask(t.id, { deleted: null }); renderTrash(); render(); });
      r.append(b);
      return r;
    }));
  }
  $('settingsBtn').addEventListener('click', openSettings);
  const pref = change => { state.prefs = { ...state.prefs, ...change }; commit(); };
  function settingsValues() {
    // The summary's times are written as every other time is, 24-hour or not.
    for (const o of $('sSummary').options) if (o.value) o.textContent = L.timeText(o.value, state.prefs.use24);
    value('vDefault', chosen($('sDefault')), $('sDefault').value !== '');
    value('vSummary', chosen($('sSummary')), $('sSummary').value !== '');
  }
  $('sDefault').addEventListener('change', () => { pref({ defaultReminder: $('sDefault').value === '' ? null : Number($('sDefault').value) }); settingsValues(); });
  $('sSummary').addEventListener('change', () => { pref({ summary: $('sSummary').value || null }); settingsValues(); });
  $('s24').addEventListener('change', () => { pref({ use24: $('s24').checked }); settingsValues(); });

  // ---- pages over the app, and the app's bridge ----
  /* ios:cut */
  // The bridge is the Android app's or the iPhone app's, and absent in a browser.
  /* ios:end */
  const stack = [];
  // A dialog opens with its first button focused, which a phone then rings in
  // the accent colour as if a keyboard had found it. On touch the page itself
  // takes the focus instead.
  const touch = matchMedia('(hover: none)');
  function show(id) {
    const d = $(id);
    if (!d.open) {
      d.showModal(); stack.push(d);
      if (touch.matches) { d.tabIndex = -1; d.focus({ preventScroll: true }); }
      placeToast();
    }
    /* ios:cut */
    tellBack();
    /* ios:end */
  }
  // The one on top, whichever order they sit in the page.
  function openDialog() {
    while (stack.length && !stack[stack.length - 1].open) stack.pop();
    return stack[stack.length - 1];
  }
  // The page on top, under any question that's over it.
  function topPage() {
    return stack.filter(d => d.open && d.classList.contains('page')).pop();
  }
  function toApp(msg) {
    /* ios:cut */
    if (!app) return;
    /* ios:end */
    try { app.postMessage(JSON.stringify(msg)); } catch {}
  }
  function haptic() { toApp({ type: 'haptic' }); }
  window.nudgeBack = () => {
    // An open drop-down goes first.
    if (pickOpen()) { closePick(); return true; }
    if (adding() && !openDialog()) { closeAdd(); return true; }
    const d = openDialog();
    if (d) { d.close(); return true; }
    return false;
  };
  /* ios:cut */
  // The Android app is told when its Back button has something to close.
  function tellBack() { toApp({ type: 'back', enabled: pickOpen() || !!openDialog() || adding() }); }
  /* ios:end */
  for (const d of document.querySelectorAll('dialog')) d.addEventListener('close', () => { /* ios:cut */tellBack(); /* ios:end */placeToast(); });

  // ---- drop-downs ----
  // Each choice row is a button beside its hidden <select>, which stays the source of truth: the
  // menu is made from the select's options each time it opens, and choosing a row sets the select
  // and fires the change the rest of the app listens for.
  const ROW_TICK = '<svg class="tick" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 10.5 4 4 8-9"/></svg>';
  const pickMenu = $('pickMenu');
  let picking = null;   // the row whose menu is open
  let pickedAt = 0;     // when it opened
  // Open, and its page still is: a page that has just closed takes its menu with it.
  const pickOpen = () => !!picking && picking.closest('dialog')?.open !== false;
  function openPick(trigger) {
    closePick();
    const select = $(trigger.dataset.pick);
    if (select.disabled) return;
    // Add a reminder does something rather than choose: no tick, and its first option,
    // which only names the row, isn't a row of the menu.
    const action = 'pickAction' in trigger.dataset;
    const rows = [...select.options].filter(o => !o.hidden && !(action && o.value === '')).map(o => {
      const row = el('button', 'menu-row');
      row.type = 'button';
      row.dataset.value = o.value;
      row.disabled = o.disabled;
      row.setAttribute('role', action ? 'menuitem' : 'menuitemradio');
      if (!action) row.setAttribute('aria-checked', String(o.value === select.value));
      row.append(el('span', '', o.textContent));
      if (!action) row.insertAdjacentHTML('beforeend', ROW_TICK);
      return row;
    });
    if (!rows.length) return;
    pickMenu.replaceChildren(...rows);
    pickMenu.setAttribute('aria-label', select.getAttribute('aria-label') || '');
    // A page is a <dialog>, drawn above everything outside it: the menu goes inside the one it's for.
    (trigger.closest('dialog') || document.body).append(pickMenu);
    // Under its row, from the row's right edge, where the value is. Above it when it doesn't fit
    // below and there's more room there. Never off the screen, and no taller than the room it
    // has: the rest scrolls.
    pickMenu.style.cssText = '';
    pickMenu.hidden = false;
    const t = (trigger.closest('.row') || trigger).getBoundingClientRect(), W = document.documentElement.clientWidth, H = innerHeight;
    const w = pickMenu.offsetWidth, h = pickMenu.offsetHeight;
    const below = H - 12 - (t.bottom - 4), above = t.top + 4 - 12;
    const up = h > below && above > below;
    pickMenu.style.left = Math.max(12, Math.min(W - 12 - w, t.right - w)) + 'px';
    pickMenu.style.top = (up ? Math.max(12, t.top + 4 - h) : t.bottom - 4) + 'px';
    pickMenu.style.maxHeight = (up ? above : below) + 'px';
    pickMenu.style.transformOrigin = `${up ? 'bottom' : 'top'} right`;
    picking = trigger;
    pickedAt = performance.now();
    trigger.setAttribute('aria-expanded', 'true');
    const at = pickMenu.querySelector('[aria-checked="true"]') || pickMenu.querySelector('.menu-row:not(:disabled)');
    if (at) { at.focus({ preventScroll: true }); at.scrollIntoView({ block: 'nearest' }); }
    /* ios:cut */
    tellBack();
    /* ios:end */
  }
  // Focus goes back to the row, so the keyboard carries on from where it was.
  function closePick(refocus = true) {
    if (!picking) return;
    const trigger = picking;
    picking = null;
    pickMenu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (refocus) trigger.focus({ preventScroll: true });
    /* ios:cut */
    tellBack();
    /* ios:end */
  }
  for (const b of document.querySelectorAll('[data-pick]')) {
    b.addEventListener('click', () => (picking === b ? closePick() : openPick(b)));
    b.addEventListener('keydown', e => { if (e.key === 'ArrowDown' && picking !== b) { e.preventDefault(); openPick(b); } });
    // A select the code switches off takes its row with it.
    const select = $(b.dataset.pick);
    const match = () => { b.disabled = select.disabled; if (select.disabled && picking === b) closePick(false); };
    new MutationObserver(match).observe(select, { attributes: true, attributeFilter: ['disabled'] });
    match();
  }
  pickMenu.addEventListener('click', e => {
    const row = e.target.closest('.menu-row');
    if (!row || row.disabled || !picking) return;
    const select = $(picking.dataset.pick), value = row.dataset.value;
    closePick();
    // As with the phone's own picker, choosing what's already chosen changes nothing.
    if (value === select.value) return;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  pickMenu.addEventListener('keydown', e => {
    const rows = [...pickMenu.querySelectorAll('.menu-row:not(:disabled)')], at = rows.indexOf(document.activeElement);
    const to = { ArrowDown: (at + 1) % rows.length, ArrowUp: (at - 1 + rows.length) % rows.length, Home: 0, End: rows.length - 1 }[e.key];
    if (to != null) { e.preventDefault(); rows[to].focus(); }
    else if (e.key === 'Tab') closePick();
  });
  // A tap anywhere else, Escape, the page scrolling or the screen changing shape puts it away.
  // Like the phone's own picker, that tap does nothing else. Only another choice row takes it, and opens.
  let swallow = false;
  document.addEventListener('pointerdown', e => {
    swallow = false;
    if (!picking || e.target.closest('#pickMenu') || e.target.closest('[data-pick]') === picking) return;
    closePick();
    if (e.target.closest('[data-pick]')) return;
    swallow = true;
    e.stopPropagation();
  }, true);
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => setTimeout(() => { swallow = false; }), true);
  document.addEventListener('click', e => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
  // Escape puts the menu away and leaves its page open.
  let escapedAt = 0;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && picking) { e.preventDefault(); escapedAt = performance.now(); closePick(); } }, true);
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('cancel', e => { if (picking || performance.now() - escapedAt < 200) { e.preventDefault(); closePick(); } });
    d.addEventListener('close', () => closePick(false));
  }
  // (Not the tail of a scroll that was still settling as the menu opened.)
  document.addEventListener('scroll', e => { if (picking && !pickMenu.contains(e.target) && performance.now() - pickedAt > 250) closePick(); }, true);
  addEventListener('resize', () => closePick());
  // Focus rings on the rows and the menu are for the keyboard, not for a finger.
  document.addEventListener('keydown', e => { if (e.key === 'Tab' || e.key.startsWith('Arrow')) document.documentElement.classList.add('kbd'); }, true);
  document.addEventListener('pointerdown', () => document.documentElement.classList.remove('kbd'), true);

  function takeActions(actions) {
    if (!Array.isArray(actions) || !actions.length) return;
    state = L.applyActions(state, actions, now());
    commit();
  }
  /* ios:cut */
  if (app) {
  /* ios:end */
    app.onmessage = e => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'state') {
        if (m.state) { try { state = L.tidy(L.cleanState(JSON.parse(m.state)), Date.now()); } catch {} }
        takeActions(m.actions);
        save();
        render();
      } else if (m.type === 'actions') takeActions(m.actions);
      else if (m.type === 'health') {
        health = m;
        renderHealth();
        /* ios:cut */
        renderLoudFix();
        askForExact();
        /* ios:end */
      } else if (m.type === 'open') {
        if (m.task) openTask(m.task);
      /* ios:cut */
      } else if (m.type === 'focusAdd') {
        while (window.nudgeBack());
        openAdd();
      /* ios:end */
      } else if (m.type === 'info') {
        /* ios:cut */
        askExact = m.askExact === true;
        /* ios:end */
        // A row of About's list: the word at the left, the number at the right.
        $('aboutVer').replaceChildren(el('span', '', 'Version'), el('span', '', m.version || ''));
        $('aboutVer').hidden = !m.version;
      }
    };
  /* ios:cut */
  }
  /* ios:end */
  $('aboutBtn').addEventListener('click', () => show('aboutPage'));

  // A new day while the app sits open.
  let shown = L.iso(now());
  function checkDay() {
    if (L.iso(now()) !== shown) { shown = L.iso(now()); return commit(); }
    // A reminder has rung its last, so its bell goes. Only with the lists in plain view and
    // nothing under a finger, in a field or in a menu, so nothing in use is drawn again.
    const a = document.activeElement;
    const busy = openDialog() || pickOpen() || lifted || document.querySelector(':active') || (a && (a.matches('input, textarea') || $('view').contains(a)));
    if (!busy && bells() !== belled) render();
  }
  setInterval(() => { if (!document.hidden) checkDay(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDay(); });

  // ---- boot ----
  /* ios:cut */
  // An iPhone can't hand its screen to a reminder, so the switch for it isn't offered.
  if (ios) $('fLoud').closest('.row').hidden = true;
  /* ios:end */
  // An iPhone lets a reminder ring only so many times unanswered.
  /* ios:cut */if (ios) /* ios:end */$('fNag').setAttribute('aria-label', 'Keep nudging');
  /* ios:cut */if (ios) /* ios:end */for (const o of $('fNag').options) if (o.value !== '0') o.textContent += ', 3 more times';
  // Hello goes first, so a bad local copy can't stop the phone's good one arriving.
  /* ios:cut */if (app) /* ios:end */toApp({ type: 'hello' });/* ios:cut */ else write('state', state);/* ios:end */
  render();
})();
