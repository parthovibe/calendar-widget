'use strict';

// Pure helpers for the Google sync: converting between the widget's items and Google's
// events / tasks, and merging saved lists. Nothing here touches the network or the disk.

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

function diffDays(a, b) {
  return Math.round((parseYmd(a) - parseYmd(b)) / 86400000);
}

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function stripHtml(s) {
  return String(s || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const looksLikeHtml = (s) => /<[a-z][\s\S]*>/i.test(s || '');

// A local item has changed since it was last synced.
function isDirty(it) {
  return (it.updatedAt || 0) > ((it.g && it.g.base) || 0);
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
function remoteEventFields(ev) {
  const raw = ev.description || '';
  const out = { title: ev.summary || '(No title)', notes: looksLikeHtml(raw) ? stripHtml(raw) : raw, rawDesc: looksLikeHtml(raw) ? raw : '' };

  if (ev.start && ev.start.date) {
    out.date = ev.start.date;
    out.time = '';
    out.dur = 0;
    const lastDay = addDays(ev.end && ev.end.date ? ev.end.date : addDays(ev.start.date, 1), -1);
    out.endDate = lastDay > out.date ? lastDay : '';
  } else if (ev.start && ev.start.dateTime) {
    const s = new Date(ev.start.dateTime);
    out.date = ymd(s);
    out.time = hm(s);
    out.endDate = '';
    const e = ev.end && ev.end.dateTime ? new Date(ev.end.dateTime) : null;
    out.dur = e ? Math.max(0, Math.round((e - s) / 60000)) : 60;
  } else {
    return null;
  }
  return out;
}

function eventBody(item, opts = {}) {
  const body = { summary: item.title };
  const skipDesc = opts.rawDesc && (item.notes || '') === stripHtml(opts.rawDesc);
  if (!skipDesc) body.description = item.notes || '';

  if (!item.time) {
    const last = item.endDate && item.endDate >= item.date ? item.endDate : item.date;
    body.start = { date: item.date };
    body.end = { date: addDays(last, 1) };
    if (opts.patch) {
      body.start.dateTime = null;
      body.start.timeZone = null;
      body.end.dateTime = null;
      body.end.timeZone = null;
    }
  } else {
    const [h, m] = item.time.split(':').map(Number);
    const s = parseYmd(item.date);
    s.setHours(h, m, 0, 0);
    const e = new Date(s.getTime() + (item.dur || 60) * 60000);
    body.start = { dateTime: s.toISOString(), timeZone: timeZone() };
    body.end = { dateTime: e.toISOString(), timeZone: timeZone() };
    if (opts.patch) {
      body.start.date = null;
      body.end.date = null;
    }
  }
  return body;
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------
function remoteTaskFields(t) {
  return {
    title: t.title || '(No title)',
    notes: t.notes || '',
    date: t.due ? String(t.due).slice(0, 10) : '',
    done: t.status === 'completed'
  };
}

function taskBody(item, patch) {
  const body = { title: item.title, notes: item.notes || '', status: item.done ? 'completed' : 'needsAction' };
  if (item.date) body.due = `${item.date}T00:00:00.000Z`;
  else if (patch) body.due = null;
  if (patch && !item.done) body.completed = null;
  return body;
}

const subSnap = (s) => `${s.title}\u0001${s.done ? 1 : 0}`;

// ---------------------------------------------------------------------------
// Saving: the page sends its whole list; sync may have changed things in the meantime.
// Keep whichever copy of an item is newer, and never lose a link to Google.
// ---------------------------------------------------------------------------
function newerLink(a, b) {
  if (!a) return b;
  if (!b) return a;
  return (b.rev || 0) > (a.rev || 0) ? b : a;
}

function mergeSavedItems(stored, incoming) {
  const byId = new Map(stored.map((i) => [i.id, i]));
  const seen = new Set();
  const out = [];
  for (const inc of incoming) {
    seen.add(inc.id);
    const cur = byId.get(inc.id);
    if (!cur) {
      out.push(inc);
      continue;
    }
    const base = (cur.updatedAt || 0) > (inc.updatedAt || 0) ? cur : inc;
    const g = newerLink(cur.g, inc.g);
    const merged = { ...base };
    if (g) merged.g = g;
    else delete merged.g;
    out.push(merged);
  }
  // Linked items the page does not know about yet were created by a sync that finished after the page's copy was made.
  for (const cur of stored) if (!seen.has(cur.id) && cur.g) out.push(cur);
  return out;
}

module.exports = {
  ymd, hm, parseYmd, addDays, diffDays, stripHtml, looksLikeHtml, isDirty,
  remoteEventFields, eventBody, remoteTaskFields, taskBody, subSnap, mergeSavedItems, newerLink
};
