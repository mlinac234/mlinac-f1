'use strict';
// Web poslužitelj: poslužuje statičnu stranicu iz mape src/ i API za prijavu i ocjene.
// Baza je Postgres. Ako DATABASE_URL nije postavljen, stranica radi kao i prije
// (ocjene u pregledniku), a API javlja da baza nije dostupna.

const path = require('path');
const express = require('express');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const USER_RE = /^[A-Za-z0-9_.-]{3,24}$/;
const RACE_RE = /^\d{4}-\d{2}$/;
const COOKIE = 'sid';
const DAY = 24 * 60 * 60 * 1000;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL,
  username_lc   TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  is_admin      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ratings (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  race_id    TEXT NOT NULL,
  s1         SMALLINT NOT NULL DEFAULT 0,
  s2         SMALLINT NOT NULL DEFAULT 0,
  s3         SMALLINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, race_id)
);`;

function validRatings(a) {
  return Array.isArray(a) && a.length === 3 && a.every((v) => Number.isInteger(v) && v >= 0 && v <= 10);
}

function createApp({ pool, secret, adminUsername = '', publicDir, prod = false }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render stavlja HTTPS proxy ispred kontejnera
  app.use(compression());

  // Sigurnosna zaglavlja
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.set('X-Frame-Options', 'DENY');
    next();
  });

  app.get('/healthz', (req, res) => res.type('text').send('ok'));

  /* ---------- API ---------- */
  const api = express.Router();
  api.use(express.json({ limit: '64kb' }));
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Izmjene samo kao JSON: običan HTML obrazac s tuđe stranice ne može poslati takav zahtjev
    if (!['GET', 'HEAD'].includes(req.method) && !/^application\/json/i.test(req.headers['content-type'] || '')) return res.status(415).json({ error: 'Očekujem JSON.' });
    next();
  });

  const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Previše pokušaja. Pokušaj opet za nekoliko minuta.' } });

  const needDb = (req, res, next) => (pool ? next() : res.status(503).json({ error: 'Baza podataka nije dostupna.' }));

  function setSession(req, res, uid) {
    const token = jwt.sign({ uid }, secret, { expiresIn: '30d' });
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: prod && req.secure, maxAge: 30 * DAY, path: '/' });
  }

  function readUid(req) {
    const m = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie || '');
    if (!m) return null;
    try { return jwt.verify(decodeURIComponent(m[1]), secret).uid; } catch { return null; }
  }

  async function currentUser(req) {
    const uid = readUid(req);
    if (!uid) return null;
    const r = await pool.query('SELECT id, username, is_admin FROM users WHERE id = $1', [uid]);
    return r.rows[0] || null;
  }

  const needUser = async (req, res, next) => {
    try {
      const u = await currentUser(req);
      if (!u) return res.status(401).json({ error: 'Prijavi se.' });
      req.user = u;
      next();
    } catch (e) { next(e); }
  };

  const publicUser = (u) => ({ username: u.username, admin: u.is_admin });

  api.get('/status', (req, res) => res.json({ db: !!pool }));

  api.post('/register', needDb, authLimit, async (req, res, next) => {
    try {
      const { username, password } = req.body || {};
      if (typeof username !== 'string' || !USER_RE.test(username)) return res.status(400).json({ error: 'Korisničko ime: 3 do 24 znaka (slova, brojevi, _ . -).' });
      if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) return res.status(400).json({ error: 'Lozinka mora imati 8 do 72 znaka.' });
      const hash = await bcrypt.hash(password, 11);
      const lc = username.toLowerCase();
      const isAdmin = !!adminUsername && lc === adminUsername.toLowerCase();
      const r = await pool.query('INSERT INTO users (username, username_lc, password_hash, is_admin) VALUES ($1,$2,$3,$4) RETURNING id, username, is_admin', [username, lc, hash, isAdmin]);
      setSession(req, res, r.rows[0].id);
      res.status(201).json({ user: publicUser(r.rows[0]) });
    } catch (e) {
      if (e && e.code === '23505') return res.status(409).json({ error: 'To korisničko ime je zauzeto.' });
      next(e);
    }
  });

  api.post('/login', needDb, authLimit, async (req, res, next) => {
    try {
      const { username, password } = req.body || {};
      if (typeof username !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'Upiši korisničko ime i lozinku.' });
      const r = await pool.query('SELECT id, username, is_admin, password_hash FROM users WHERE username_lc = $1', [username.toLowerCase()]);
      const u = r.rows[0];
      // Ista poruka za nepostojeće ime i pogrešnu lozinku, da se ne odaje tko ima račun
      const ok = await bcrypt.compare(password, u ? u.password_hash : '$2a$11$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali');
      if (!u || !ok) return res.status(401).json({ error: 'Pogrešno korisničko ime ili lozinka.' });
      setSession(req, res, u.id);
      res.json({ user: publicUser(u) });
    } catch (e) { next(e); }
  });

  api.post('/logout', (req, res) => {
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  api.get('/me', needDb, async (req, res, next) => {
    try {
      const u = await currentUser(req);
      res.json({ user: u ? publicUser(u) : null });
    } catch (e) { next(e); }
  });

  const rowsToMap = (rows) => Object.fromEntries(rows.map((x) => [x.race_id, [x.s1, x.s2, x.s3]]));

  api.get('/ratings', needDb, needUser, async (req, res, next) => {
    try {
      const r = await pool.query('SELECT race_id, s1, s2, s3 FROM ratings WHERE user_id = $1', [req.user.id]);
      res.json({ ratings: rowsToMap(r.rows) });
    } catch (e) { next(e); }
  });

  async function saveRating(userId, raceId, a) {
    if (a.every((v) => v === 0)) return pool.query('DELETE FROM ratings WHERE user_id = $1 AND race_id = $2', [userId, raceId]);
    return pool.query(
      `INSERT INTO ratings (user_id, race_id, s1, s2, s3) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (user_id, race_id) DO UPDATE SET s1 = $3, s2 = $4, s3 = $5, updated_at = now()`,
      [userId, raceId, a[0], a[1], a[2]]);
  }

  api.put('/ratings', needDb, needUser, async (req, res, next) => {
    try {
      const { raceId, a } = req.body || {};
      if (typeof raceId !== 'string' || !RACE_RE.test(raceId) || !validRatings(a)) return res.status(400).json({ error: 'Neispravna ocjena.' });
      await saveRating(req.user.id, raceId, a);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  // Prijenos ocjena koje su dosad bile samo u pregledniku. Ne prepisuje ocjene koje već postoje na računu.
  api.post('/ratings/import', needDb, needUser, async (req, res, next) => {
    try {
      const src = (req.body || {}).ratings;
      if (!src || typeof src !== 'object') return res.status(400).json({ error: 'Neispravni podaci.' });
      const entries = Object.entries(src).filter(([id, a]) => RACE_RE.test(id) && validRatings(a) && a.some((v) => v > 0)).slice(0, 400);
      let n = 0;
      for (const [id, a] of entries) {
        const r = await pool.query(
          `INSERT INTO ratings (user_id, race_id, s1, s2, s3) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id, race_id) DO NOTHING`,
          [req.user.id, id, a[0], a[1], a[2]]);
        n += r.rowCount;
      }
      res.json({ uvezeno: n });
    } catch (e) { next(e); }
  });

  api.delete('/ratings', needDb, needUser, async (req, res, next) => {
    try {
      await pool.query('DELETE FROM ratings WHERE user_id = $1', [req.user.id]);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  // Lukine ocjene: ocjene admin računa, javno vidljive
  api.get('/luka', needDb, async (req, res, next) => {
    try {
      const r = await pool.query('SELECT r.race_id, r.s1, r.s2, r.s3 FROM ratings r JOIN users u ON u.id = r.user_id WHERE u.is_admin');
      res.json({ ratings: rowsToMap(r.rows) });
    } catch (e) { next(e); }
  });

  api.use((req, res) => res.status(404).json({ error: 'Nepoznata adresa.' }));
  app.use('/api', api);

  /* ---------- Statična stranica ---------- */
  const LONG = /\.(woff2|jpg|jpeg|png|webp|svg|ico|mp4)$/i;
  app.use(express.static(publicDir, {
    index: 'index.html',
    setHeaders(res, file) {
      // Fontovi, slike i videi se rijetko mijenjaju. HTML, CSS, JS i JSON preglednik uvijek provjerava.
      res.set('Cache-Control', LONG.test(file) ? 'public, max-age=2592000' : 'no-cache');
    }
  }));
  app.use((req, res) => res.status(404).type('text').send('Stranica ne postoji.'));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return;
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Neispravan JSON.' });
    res.status(500).json({ error: 'Greška na poslužitelju.' });
  });

  return app;
}

module.exports = { createApp, SCHEMA };
