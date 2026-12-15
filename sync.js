'use strict';

// One full two-way sync run between the widget's items and Google Calendar / Google Tasks.
//
// Rules in short:
//  - Items from calendars you can only read (holidays, birthdays, shared) are copied down fresh every time.
//  - Items on calendars you can edit are merged: a change made on one side is copied to the other.
//  - If both sides changed the same item, the most recent edit wins.
//  - Something is deleted on Google only when you deleted it in the widget.
//  - Repeating events and events you do not own are shown but never changed.

const crypto = require('crypto');
const core = require('./sync-core');

const HOLIDAY_RE = /#holiday@group\.v\.calendar\.google\.com$/;
const uid = () => crypto.randomUUID();
const enc = encodeURIComponent;

async function listAll(client, base, path, query) {
  const out = [];
  let pageToken;
  do {
    const res = await client.request('GET', base, path, { query: { ...query, pageToken } });
    for (const it of (res && res.items) || []) out.push(it);
    pageToken = res && res.nextPageToken;
  } while (pageToken);
  return out;
}

function isEditable(cal) {
  return cal.accessRole === 'owner' || cal.accessRole === 'writer';
}

function eventFlags(ev, cal) {
  const plainType = !ev.eventType || ev.eventType === 'default';
  const notOwner = ev.organizer && ev.organizer.self === false && !ev.guestsCanModify;
  return { readonly: !isEditable(cal) || !plainType || !!ev.locked || !!notOwner, recurring: !!ev.recurringEventId };
}

// Signed in with a different Google account than before: forget every link so nothing is changed on the wrong account.
function resetLinks(items) {
  return items
    .filter((i) => !(i.g && (i.g.readonly || i.g.recurring)) && !i.deleted)
    .map((i) => {
      if (!i.g) return i;
      const c = { ...i };
      c.calId = c.g.calId || c.calId;
      delete c.g;
      delete c.subDeleted;
      if (c.type === 'task') c.subtasks = (c.subtasks || []).map(({ gid, etag, snap, ...rest }) => rest);
      return c;
    });
}

function unlink(it) {
  const copy = { ...it };
  if (copy.g) copy.calId = copy.calId || copy.g.calId;
  delete copy.g;
  return copy;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
function newRemoteEvent(ev, cal, f, flags, now) {
  const readonly = flags.readonly;
  return {
    id: readonly ? `g:${cal.id}:${ev.id}` : uid(),
    type: 'event',
    title: f.title,
    date: f.date,
    endDate: f.endDate,
    time: f.time,
    dur: f.dur,
    notes: f.notes,
    done: false,
    createdAt: now,
    updatedAt: now,
    g: { id: ev.id, calId: cal.id, etag: ev.etag, updated: ev.updated, base: now, rev: 1, readonly, recurring: flags.recurring, ...(f.rawDesc ? { descRaw: f.rawDesc } : {}) }
  };
}

function applyCalendar(ctx, cal, events, stats) {
  const now = Date.now();
  let items = ctx.getItems().slice();

  if (!isEditable(cal)) {
    // Read-only calendar: replace everything from it with what Google has now.
    const next = new Map(); // g.id -> item (kept as is when unchanged on Google)
    const old = new Map();
    items.forEach((i) => { if (i.g && i.g.calId === cal.id) old.set(i.g.id, i); });
    for (const ev of events) {
      if (ev.status === 'cancelled') continue;
      const f = core.remoteEventFields(ev);
      if (!f) continue;
      const prev = old.get(ev.id);
      if (prev && prev.g.etag === ev.etag && !prev.deleted) { next.set(ev.id, prev); continue; }
      next.set(ev.id, newRemoteEvent(ev, cal, f, { readonly: true, recurring: !!ev.recurringEventId }, now));
      stats.pulled++;
    }
    const seen = new Set();
    const out = [];
    for (const i of items) {
      if (!(i.g && i.g.calId === cal.id)) { out.push(i); continue; }
      const r = next.get(i.g.id);
      if (r && !seen.has(i.g.id)) { out.push(r); seen.add(i.g.id); }
    }
    for (const [id, r] of next) if (!seen.has(id)) out.push(r);
    items = out;
    ctx.setItems(items);
    return;
  }

  const index = new Map();
  items.forEach((it, k) => { if (it.g && it.g.calId === cal.id) index.set(it.g.id, k); });

  for (const ev of events) {
    const k = index.get(ev.id);

    if (ev.status === 'cancelled') {
      if (k === undefined) continue;
      const it = items[k];
      if (it.deleted || !core.isDirty(it) || it.g.readonly || it.g.recurring) {
        items[k] = null; // removed on Google (and nothing of yours is waiting to be saved)
        stats.removed++;
      } else {
        items[k] = unlink(it); // you edited it here after it was deleted there: keep yours as a new item
      }
      continue;
    }

    const f = core.remoteEventFields(ev);
    if (!f) continue;
    const flags = eventFlags(ev, cal);

    if (k === undefined) {
      items.push(newRemoteEvent(ev, cal, f, flags, now));
      stats.pulled++;
      continue;
    }

    const it = items[k];
    it.g.readonly = flags.readonly;
    it.g.recurring = flags.recurring;
    if (ev.etag === it.g.etag) continue; // nothing changed on Google

    if (it.deleted) {
      it.g.etag = ev.etag; // you deleted it here; the delete is sent below
      continue;
    }
    const localDirty = core.isDirty(it) && !flags.readonly && !flags.recurring;
    if (localDirty && (it.updatedAt || 0) >= Date.parse(ev.updated || 0)) {
      it.g.etag = ev.etag; // your edit is newer: it will overwrite Google's copy
      continue;
    }
    items[k] = {
      ...it,
      title: f.title,
      date: f.date,
      endDate: f.endDate,
      time: f.time,
      dur: f.dur,
      notes: f.notes,
      updatedAt: now,
      g: { ...it.g, etag: ev.etag, updated: ev.updated, base: now, descRaw: f.rawDesc || undefined }
    };
    if (!f.rawDesc) delete items[k].g.descRaw;
    stats.pulled++;
  }
  ctx.setItems(items.filter(Boolean));
}

async function pushEvents(ctx, stats) {
  const { client } = ctx;
  const live = (id) => ctx.getItems().find((i) => i.id === id);
  const drop = (id) => ctx.setItems(ctx.getItems().filter((i) => i.id !== id));
  const writable = new Set(ctx.google.calendars.filter(isEditable).map((c) => c.id));
  const primary = ctx.google.calendars.find((c) => c.primary && isEditable(c));

  for (const snap of ctx.getItems().filter((i) => i.type === 'event')) {
    const id = snap.id;
    try {
      const it = live(id);
      if (!it) continue;

      if (it.g && (it.g.readonly || it.g.recurring)) {
        if (it.deleted) drop(id); // cannot be changed on Google, so just hide it here
        continue;
      }

      if (!it.g) {
        if (it.deleted) { drop(id); continue; }
        const calId = it.calId && writable.has(it.calId) ? it.calId : primary && primary.id;
        if (!calId) continue;
        const stamp = it.updatedAt || 0;
        const res = await client.request('POST', 'cal', `/calendars/${enc(calId)}/events`, { body: core.eventBody(it) });
        const cur = live(id);
        if (cur) cur.g = { id: res.id, calId, etag: res.etag, updated: res.updated, base: stamp, rev: 1, readonly: false, recurring: false };
        stats.pushed++;
      } else if (it.deleted) {
        try {
          await client.request('DELETE', 'cal', `/calendars/${enc(it.g.calId)}/events/${enc(it.g.id)}`);
        } catch (e) {
          if (e.status !== 404 && e.status !== 410) throw e;
        }
        drop(id);
        stats.pushed++;
      } else if (core.isDirty(it)) {
        const stamp = it.updatedAt || 0;
        const res = await client.request('PATCH', 'cal', `/calendars/${enc(it.g.calId)}/events/${enc(it.g.id)}`, {
          body: core.eventBody(it, { patch: true, rawDesc: it.g.descRaw })
        });
        const cur = live(id);
        if (cur && cur.g) {
          cur.g.etag = res.etag;
          cur.g.updated = res.updated;
          cur.g.base = stamp;
          cur.g.rev = (cur.g.rev || 0) + 1;
        }
        stats.pushed++;
      }
    } catch (e) {
      if (e.fatal) throw e;
      ctx.warn(`Event "${snap.title}": ${e.message}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Tasks (and their subtasks)
// ---------------------------------------------------------------------------
function newRemoteTask(r, f, now) {
  return {
    id: uid(),
    type: 'task',
    title: f.title,
    date: f.date,
    time: '',
    notes: f.notes,
    done: f.done,
    subtasks: [],
    createdAt: now,
    updatedAt: now,
    g: { id: r.id, etag: r.etag, updated: r.updated, base: now, rev: 1 }
  };
}

function applyTasks(ctx, remote, stats) {
  const now = Date.now();
  const items = ctx.getItems().slice();
  const findTask = (gid) => items.findIndex((it) => it && it.type === 'task' && it.g && it.g.id === gid);

  const top = remote.filter((r) => !r.parent);
  const kids = remote.filter((r) => r.parent).sort((a, b) => String(a.position || '').localeCompare(String(b.position || '')));

  for (const r of top) {
    const k = findTask(r.id);
    if (r.deleted) {
      if (k < 0) continue;
      const it = items[k];
      if (it.deleted || !core.isDirty(it)) { items[k] = null; stats.removed++; } else items[k] = unlink(it);
      continue;
    }
    const f = core.remoteTaskFields(r);
    if (k < 0) {
      items.push(newRemoteTask(r, f, now));
      stats.pulled++;
      continue;
    }
    const it = items[k];
    if (r.etag === it.g.etag) continue;
    if (it.deleted) { it.g.etag = r.etag; continue; }
    if (core.isDirty(it) && (it.updatedAt || 0) >= Date.parse(r.updated || 0)) { it.g.etag = r.etag; continue; }
    // The time of day is kept here only; Google stores just the date.
    items[k] = { ...it, title: f.title, notes: f.notes, date: f.date, done: f.done, updatedAt: now, g: { ...it.g, etag: r.etag, updated: r.updated, base: now } };
    stats.pulled++;
  }

  for (const r of kids) {
    const pk = findTask(r.parent);
    if (pk < 0) continue;
    const p = items[pk];
    if (!p) continue;
    const subs = (p.subtasks || []).slice();
    const si = subs.findIndex((s) => s.gid === r.id);

    if (r.deleted) {
      if (si >= 0) {
        if (core.subSnap(subs[si]) === subs[si].snap) subs.splice(si, 1);
        else { const s = { ...subs[si] }; delete s.gid; delete s.etag; delete s.snap; subs[si] = s; } // edited here: keep as new
      }
    } else {
      const f = core.remoteTaskFields(r);
      if (si < 0) {
        if ((p.subDeleted || []).includes(r.id)) continue; // you removed it here; the delete is sent below
        subs.push({ id: uid(), title: f.title, done: f.done, gid: r.id, etag: r.etag, snap: core.subSnap(f) });
        stats.pulled++;
      } else if (r.etag !== subs[si].etag) {
        const s = subs[si];
        subs[si] = core.subSnap(s) === s.snap
          ? { ...s, title: f.title, done: f.done, etag: r.etag, snap: core.subSnap(f) }
          : { ...s, etag: r.etag }; // you changed it here too: yours is sent below
      }
    }
    items[pk] = { ...p, subtasks: subs }; // the task's own "changed" marker is left alone on purpose
  }
  ctx.setItems(items.filter(Boolean));
}

async function pushSubtasks(ctx, taskId, stats) {
  const { client } = ctx;
  const liveTask = () => ctx.getItems().find((i) => i.id === taskId);
  const t0 = liveTask();
  if (!t0 || !t0.g || t0.deleted) return;
  const parent = t0.g.id;

  for (const gid of (t0.subDeleted || []).slice()) {
    try {
      await client.request('DELETE', 'tasks', `/lists/@default/tasks/${enc(gid)}`);
    } catch (e) {
      if (e.status !== 404 && e.status !== 410) throw e;
    }
    const t = liveTask();
    if (t) t.subDeleted = (t.subDeleted || []).filter((x) => x !== gid);
    stats.pushed++;
  }

  for (const s0 of (liveTask().subtasks || []).slice()) {
    const sid = s0.id;
    const find = () => (liveTask() && (liveTask().subtasks || []).find((s) => s.id === sid)) || null;
    const s = find();
    if (!s || !String(s.title || '').trim()) continue;
    const snap = core.subSnap(s);
    if (!s.gid) {
      const res = await client.request('POST', 'tasks', '/lists/@default/tasks', {
        query: { parent },
        body: { title: s.title, status: s.done ? 'completed' : 'needsAction' }
      });
      const cur = find();
      if (cur) { cur.gid = res.id; cur.etag = res.etag; cur.snap = snap; }
      stats.pushed++;
    } else if (snap !== s.snap) {
      const res = await client.request('PATCH', 'tasks', `/lists/@default/tasks/${enc(s.gid)}`, {
        body: { title: s.title, status: s.done ? 'completed' : 'needsAction', ...(s.done ? {} : { completed: null }) }
      });
      const cur = find();
      if (cur) { cur.etag = res.etag; cur.snap = snap; }
      stats.pushed++;
    }
  }
}

async function pushTasks(ctx, stats) {
  const { client } = ctx;
  const live = (id) => ctx.getItems().find((i) => i.id === id);
  const drop = (id) => ctx.setItems(ctx.getItems().filter((i) => i.id !== id));

  for (const snap of ctx.getItems().filter((i) => i.type === 'task')) {
    const id = snap.id;
    try {
      const it = live(id);
      if (!it) continue;

      if (!it.g) {
        if (it.deleted) { drop(id); continue; }
        const stamp = it.updatedAt || 0;
        const res = await client.request('POST', 'tasks', '/lists/@default/tasks', { body: core.taskBody(it) });
        const cur = live(id);
        if (cur) cur.g = { id: res.id, etag: res.etag, updated: res.updated, base: stamp, rev: 1 };
        stats.pushed++;
      } else if (it.deleted) {
        try {
          await client.request('DELETE', 'tasks', `/lists/@default/tasks/${enc(it.g.id)}`);
        } catch (e) {
          if (e.status !== 404 && e.status !== 410) throw e;
        }
        drop(id);
        stats.pushed++;
        continue;
      } else if (core.isDirty(it)) {
        const stamp = it.updatedAt || 0;
        const res = await client.request('PATCH', 'tasks', `/lists/@default/tasks/${enc(it.g.id)}`, { body: core.taskBody(it, true) });
        const cur = live(id);
        if (cur && cur.g) { cur.g.etag = res.etag; cur.g.updated = res.updated; cur.g.base = stamp; cur.g.rev = (cur.g.rev || 0) + 1; }
        stats.pushed++;
      }
      await pushSubtasks(ctx, id, stats);
    } catch (e) {
      if (e.fatal) throw e;
      ctx.warn(`Task "${snap.title}": ${e.message}`);
    }
  }
}

async function syncTasks(ctx, stats) {
  const { client, google } = ctx;
  const full = !google.tasksSince || ctx.now - (google.tasksFullAt || 0) > 24 * 3600 * 1000;
  const query = { showCompleted: true, showHidden: true, showDeleted: true, maxResults: 100 };
  if (!full) query.updatedMin = google.tasksSince;

  const remote = await listAll(client, 'tasks', '/lists/@default/tasks', query);
  let latest = full ? '' : google.tasksSince;
  for (const r of remote) if (r.updated && r.updated > latest) latest = r.updated;

  applyTasks(ctx, remote, stats);
  await pushTasks(ctx, stats);

  if (full) google.tasksFullAt = ctx.now;
  if (latest) google.tasksSince = latest;
}

// ---------------------------------------------------------------------------
// The whole run
// ---------------------------------------------------------------------------
async function syncAll(ctx) {
  const { client, google } = ctx;
  const stats = { pulled: 0, pushed: 0, removed: 0, failed: 0, errors: [] };
  ctx.warn = (msg) => {
    stats.failed++;
    if (stats.errors.length < 5) stats.errors.push(msg);
    ctx.log('sync problem:', msg);
  };

  const remoteCals = await listAll(client, 'cal', '/users/me/calendarList', {});
  const wasHidden = new Map((google.calendars || []).map((c) => [c.id, c.hidden]));
  google.calendars = remoteCals.map((c) => ({
    id: c.id,
    name: c.summaryOverride || c.summary || c.id,
    color: c.backgroundColor || '#4285f4',
    accessRole: c.accessRole,
    primary: !!c.primary,
    holiday: HOLIDAY_RE.test(c.id),
    hidden: wasHidden.has(c.id) ? wasHidden.get(c.id) : c.selected === false
  }));
  const primary = google.calendars.find((c) => c.primary);
  if (primary) {
    google.email = primary.id;
    if (google.accountEmail && google.accountEmail !== primary.id) {
      ctx.log('different Google account: forgetting old links');
      ctx.setItems(resetLinks(ctx.getItems()));
      google.tasksSince = '';
      google.tasksFullAt = 0;
    }
    google.accountEmail = primary.id;
  }

  const base = new Date(ctx.now);
  const timeMin = new Date(base.getFullYear(), base.getMonth() - 3, 1).toISOString();
  const timeMax = new Date(base.getFullYear(), base.getMonth() + 13, 1).toISOString();

  for (const cal of google.calendars) {
    try {
      const events = await listAll(client, 'cal', `/calendars/${enc(cal.id)}/events`, {
        singleEvents: true, showDeleted: true, maxResults: 2500, timeMin, timeMax
      });
      applyCalendar(ctx, cal, events, stats);
    } catch (e) {
      if (e.fatal) throw e;
      ctx.warn(`Calendar "${cal.name}": ${e.message}`);
    }
  }
  await pushEvents(ctx, stats);

  try {
    await syncTasks(ctx, stats);
  } catch (e) {
    if (e.fatal) throw e;
    ctx.warn(`Tasks: ${e.message}`);
  }
  return stats;
}

module.exports = { syncAll, resetLinks };
