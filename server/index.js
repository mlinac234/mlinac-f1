'use strict';
const path = require('path');
const crypto = require('crypto');
const { Pool } = require('pg');
const { createApp, SCHEMA } = require('./app');

const PORT = Number(process.env.PORT) || 8080;
const PROD = process.env.NODE_ENV === 'production';
const PUBLIC_DIR = process.env.PUBLIC_DIR || path.join(__dirname, '..', 'src');

let secret = process.env.SESSION_SECRET;
if (!secret) {
  // Bez stalne tajne prijave se poništavaju pri svakom restartu
  secret = crypto.randomBytes(32).toString('hex');
  console.warn('SESSION_SECRET nije postavljen: koristim privremenu tajnu, prijave vrijede samo do restarta.');
}

async function main() {
  let pool = null;
  if (process.env.DATABASE_URL) {
    pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 30000 });
    pool.on('error', (e) => console.error('Greška veze s bazom:', e.message));
    // Baza (npr. Neon) se zna "probuditi" nekoliko sekundi, pa pokušavamo više puta
    for (let i = 1; ; i++) {
      try { await pool.query(SCHEMA); break; } catch (e) {
        if (i >= 8) { console.error('Baza nije dostupna, nastavljam bez nje:', e.message); pool = null; break; }
        console.warn(`Čekam bazu (${i}/8): ${e.message}`);
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  } else {
    console.warn('DATABASE_URL nije postavljen: prijava i spremanje ocjena na račun nisu dostupni.');
  }

  const app = createApp({ pool, secret, adminUsername: process.env.ADMIN_USERNAME || '', publicDir: PUBLIC_DIR, prod: PROD });
  const server = app.listen(PORT, () => console.log(`Poslužitelj radi na portu ${PORT}${pool ? ' (baza spojena)' : ' (bez baze)'}`));
  const stop = () => server.close(() => { (pool ? pool.end() : Promise.resolve()).finally(() => process.exit(0)); });
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main();
