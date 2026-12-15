'use strict';

// Signing in to Google (the "installed app" flow with PKCE and a temporary local web address)
// and making authorised calls to the Calendar and Tasks APIs.

const crypto = require('crypto');
const http = require('http');

const DEFAULT_BASES = {
  auth: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  revoke: 'https://oauth2.googleapis.com/revoke',
  cal: 'https://www.googleapis.com/calendar/v3',
  tasks: 'https://tasks.googleapis.com/tasks/v1'
};

const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/tasks'
].join(' ');

class GoogleError extends Error {
  constructor(message, status, reason) {
    super(message);
    this.name = 'GoogleError';
    this.status = status || 0;
    this.reason = reason || '';
    this.fatal = reason === 'invalid_grant'; // the sign-in is no longer valid; the user must reconnect
  }
}

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PAGE = (ok, text) =>
  `<!doctype html><meta charset="utf-8"><title>Calendar Widget</title>` +
  `<body style="font-family:Segoe UI,system-ui,sans-serif;background:#0b0d12;color:#e9ecf3;display:grid;place-items:center;height:100vh;margin:0">` +
  `<div style="text-align:center;max-width:420px;padding:24px"><div style="font-size:42px">${ok ? '&#10003;' : '&#9888;'}</div>` +
  `<h2 style="margin:8px 0">${ok ? 'Connected to Google' : 'Not connected'}</h2><p style="color:#8790a5">${text}</p></div></body>`;

class GoogleClient {
  constructor(opts) {
    this.fetch = opts.fetch;
    this.bases = { ...DEFAULT_BASES, ...(opts.bases || {}) };
    this.auth = opts.auth; // { load() -> object|null, save(object) }
    this.openExternal = opts.openExternal;
    this.log = opts.log || (() => {});
    this.access = null;
    this.expires = 0;
    this.pending = null; // sign-in in progress
  }

  data() {
    return this.auth.load() || {};
  }

  hasCredentials() {
    const a = this.data();
    return !!(a.clientId && a.clientSecret);
  }

  hasToken() {
    return !!this.data().refreshToken;
  }

  needsReconnect() {
    const a = this.data();
    return !!(a.refreshToken && a.needsReconnect);
  }

  isConnected() {
    return this.hasToken() && !this.needsReconnect();
  }

  saveCredentials(clientId, clientSecret) {
    const a = this.data();
    const changed = a.clientId !== clientId || a.clientSecret !== clientSecret;
    this.auth.save({ ...(changed ? {} : a), clientId, clientSecret });
    if (changed) this.access = null;
  }

  async form(url, params) {
    const res = await this.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString()
    });
    const text = await res.text();
    let json = {};
    try { json = text ? JSON.parse(text) : {}; } catch (e) { /* not JSON */ }
    return { ok: res.ok, status: res.status, json };
  }

  cancelSignIn() {
    if (this.pending) this.pending.cancel();
  }

  // Opens the browser, waits for Google to send the person back to us, and stores the tokens.
  async connect() {
    const a = this.data();
    if (!a.clientId || !a.clientSecret) throw new GoogleError('Enter your Client ID and Client secret first.');
    if (this.pending) this.pending.cancel();

    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));
    const server = http.createServer();
    let redirect = '';

    const code = await new Promise((resolve, reject) => {
      let done = false;
      const finish = (fn, value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.pending = null;
        try { server.close(); if (server.closeAllConnections) server.closeAllConnections(); } catch (e) { /* already closed */ }
        fn(value);
      };
      const timer = setTimeout(() => finish(reject, new GoogleError('Sign-in took too long. Please try again.')), 5 * 60 * 1000);
      this.pending = { cancel: () => finish(reject, new GoogleError('Sign-in was cancelled.')) };

      server.on('request', (req, res) => {
        const u = new URL(req.url, 'http://127.0.0.1');
        if (u.pathname !== '/') {
          res.writeHead(404).end();
          return;
        }
        const err = u.searchParams.get('error');
        const c = u.searchParams.get('code');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        if (err) {
          res.end(PAGE(false, 'Google did not allow the sign-in. You can close this tab and try again in the widget.'));
          finish(reject, new GoogleError(err === 'access_denied' ? 'Google refused access. If you see "access_denied", add your account as a test user (see the setup guide).' : `Google sign-in failed: ${err}`));
        } else if (u.searchParams.get('state') !== state || !c) {
          res.end(PAGE(false, 'This sign-in link was not recognised. Please try again from the widget.'));
          finish(reject, new GoogleError('The sign-in answer did not match. Please try again.'));
        } else {
          res.end(PAGE(true, 'You can close this tab and go back to the widget.'));
          finish(resolve, c);
        }
      });

      server.on('error', (e) => finish(reject, new GoogleError('Could not start the local sign-in listener: ' + e.message)));
      server.listen(0, '127.0.0.1', () => {
        redirect = `http://127.0.0.1:${server.address().port}`;
        const url = new URL(this.bases.auth);
        const q = {
          client_id: a.clientId,
          redirect_uri: redirect,
          response_type: 'code',
          scope: SCOPES,
          code_challenge: challenge,
          code_challenge_method: 'S256',
          access_type: 'offline',
          prompt: 'consent',
          state
        };
        for (const [k, v] of Object.entries(q)) url.searchParams.set(k, v);
        Promise.resolve(this.openExternal(url.toString())).catch((e) => finish(reject, new GoogleError('Could not open the browser: ' + e.message)));
      });
    });

    const r = await this.form(this.bases.token, {
      code,
      client_id: a.clientId,
      client_secret: a.clientSecret,
      code_verifier: verifier,
      redirect_uri: redirect,
      grant_type: 'authorization_code'
    });
    if (!r.ok || !r.json.refresh_token) {
      const why = r.json.error === 'invalid_client'
        ? 'Google did not accept the Client ID or Client secret. Check that you copied them completely.'
        : r.json.error_description || r.json.error || 'Google did not return a sign-in token.';
      throw new GoogleError(why, r.status, r.json.error);
    }
    this.access = r.json.access_token;
    this.expires = Date.now() + (r.json.expires_in || 3600) * 1000;
    this.auth.save({ ...this.data(), refreshToken: r.json.refresh_token, needsReconnect: false });
  }

  async disconnect() {
    const a = this.data();
    if (a.refreshToken) {
      try { await this.form(this.bases.revoke, { token: a.refreshToken }); } catch (e) { /* best effort */ }
    }
    const { clientId, clientSecret } = a;
    this.auth.save({ clientId, clientSecret });
    this.access = null;
  }

  async token() {
    if (this.access && Date.now() < this.expires - 60000) return this.access;
    const a = this.data();
    if (!a.refreshToken) throw new GoogleError('Not connected to Google.', 0, 'not_connected');
    const r = await this.form(this.bases.token, {
      client_id: a.clientId,
      client_secret: a.clientSecret,
      refresh_token: a.refreshToken,
      grant_type: 'refresh_token'
    });
    if (!r.ok) {
      const reason = r.json.error || 'token_error';
      if (reason === 'invalid_grant') {
        this.auth.save({ ...a, needsReconnect: true });
        throw new GoogleError('Google sign-in has expired. Please reconnect.', r.status, 'invalid_grant');
      }
      throw new GoogleError(r.json.error_description || 'Could not refresh the Google sign-in.', r.status, reason);
    }
    this.access = r.json.access_token;
    this.expires = Date.now() + (r.json.expires_in || 3600) * 1000;
    return this.access;
  }

  async request(method, base, path, { query, body } = {}) {
    const url = new URL(this.bases[base] + path);
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));

    for (let attempt = 0; attempt < 3; attempt++) {
      const tok = await this.token();
      const res = await this.fetch(url.toString(), {
        method,
        headers: { Authorization: `Bearer ${tok}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
      if (res.status === 401 && attempt === 0) {
        this.access = null;
        continue;
      }
      if ((res.status === 429 || res.status >= 500) && attempt < 2) {
        await sleep(700 * (attempt + 1));
        continue;
      }
      if (res.status === 204) return null;
      const text = await res.text();
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
      if (!res.ok) {
        const reason = json && json.error && json.error.errors && json.error.errors[0] && json.error.errors[0].reason;
        let msg = (json && json.error && json.error.message) || `Google returned error ${res.status}.`;
        if (reason === 'accessNotConfigured' || /has not been used|is disabled/i.test(msg)) {
          msg = 'The Google Calendar API or Google Tasks API is not turned on for your project. Turn both on (step 3 of the setup guide).';
        }
        throw new GoogleError(msg, res.status, reason);
      }
      return json;
    }
    throw new GoogleError('Google did not answer. Will try again later.');
  }
}

module.exports = { GoogleClient, GoogleError, SCOPES, DEFAULT_BASES };
