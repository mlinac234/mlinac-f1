// Ocjene utrka od 2012.: podaci dolaze iz data/*.json, a tuđe ocjene pamti preglednik
const KEY = 'mlinac-f1-ocjene-v2';
const NS = 'http://www.w3.org/2000/svg';
const PAGE = document.body.dataset.page;
// Svaka stranica ima samo dio elemenata. Za one kojih nema vraćamo prazan element izvan stranice,
// pa isti kod radi na svim stranicama bez provjere na svakom mjestu.
const spare = {};
const $ = (id) => document.getElementById(id) || (spare[id] ||= document.createElement(id === 'sort' || id === 'vozac' || id === 'tim' || id === 'staza' ? 'select' : 'div'));
const DEFAULT_D = 'M60,170 C45,120 80,70 140,60 L230,48 C285,40 300,80 270,105 C245,125 250,150 285,155 L345,160 C385,165 392,215 350,225 L150,235 C100,240 70,215 60,170 Z';
const has = (id) => !!document.getElementById(id);
const go = (url) => { location.href = url; };

let sektori = [];       // nazivi tri sektora
let races = [];         // sve utrke iz utrke.json
let staze = {};         // SVG obrisi staza po stazaId (staze.json)
let defaultD = '';      // zadani obris iz index.html
let publika = {};       // ocjene publike (RaceFans), jedna ocjena po utrci
let luka = {};          // Lukine ocjene: { 'godina-kolo': [s1, s2, s3] }
let me = null;          // prijavljeni korisnik ({ username, admin }) ili null
let dbOn = false;       // radi li API s bazom
let mine = {};          // ocjene posjetitelja, isti oblik
let mode = 'publika';   // 'publika', 'luka' ili 'ti'
let year = 'sve';       // 'sve' ili godina
let sort = 'kron';      // 'kron', 'najbolje' ili 'najgore'
let vozac = 'sve';      // 'sve' ili indeks vozača iz rezultati.json
let vozaci = [];        // imena vozača
let rez = {};           // rezultati: { idUtrke: Map(vozač -> [pozicija, start]) }
let limit = 30;         // koliko redaka tablice je prikazano
let filtKey = '';       // otisak filtara, za vraćanje na prvih 30 redaka
let tim = 'sve';        // 'sve' ili indeks tima iz timovi.json
let timovi = [];        // { naziv, kratica, boja }
let rezT = {};          // { idUtrke: Map(tim -> [najbolja pozicija, druga pozicija]) }, 0 = nije završio
let f1put = {};         // putanja do rezultata utrke na formula1.com
let pret = {};          // procjena broja pretjecanja po utrci
let showAllTracks = false;
let trackBy = 'ocjena';  // 'ocjena' ili 'pret'
let staza = 'sve';      // 'sve' ili id staze
let openId = null;      // utrka čiji je detalj otvoren

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}

function loadMine() { try { mine = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { mine = {}; } }
// Poziv API-ja: vraća JSON ili baca grešku
async function api(method, url, body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.status);
  return j;
}

// Prijava: tko je prijavljen, njegove ocjene s računa i Lukine ocjene (ocjene admin računa).
// Ako poslužitelj nema bazu (ili se stranica otvara kao obične datoteke), sve radi kao prije, s ocjenama u pregledniku.
async function authInit() {
  try {
    dbOn = !!(await api('GET', '/api/status')).db;
    if (dbOn) {
      me = (await api('GET', '/api/me')).user;
      const lr = (await api('GET', '/api/luka')).ratings;
      if (lr && Object.keys(lr).length) luka = lr;
      if (me) {
        // Ocjene koje su dotad bile samo u pregledniku prenose se na račun
        if (Object.keys(mine).length) { await api('POST', '/api/ratings/import', { ratings: mine }); mine = {}; saveMine(); }
        mine = (await api('GET', '/api/ratings')).ratings;
      }
    }
  } catch { dbOn = false; me = null; }
  const a = document.getElementById('navauth');
  if (a && me) a.textContent = me.username;
}

function hintText() {
  if (me) return me.admin ? 'Prijavljen si kao administrator: ocjene se spremaju na račun i prikazuju se svima kao Lukine ocjene.' : 'Ocjene biraš u izborniku svakog sektora i spremaju se na tvoj račun. Upisuj u kronološkom poretku, jer se u ostalima prikazuju samo potpuno ocijenjene utrke.';
  return 'Ocjenu biraš u izborniku svakog sektora. Upisuj u kronološkom poretku, jer se u ostalima prikazuju samo potpuno ocijenjene utrke. Ocjene ostaju samo u tvom pregledniku' + (dbOn ? ', a prijavom se spremaju na račun.' : '.');
}

function saveMine() { try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch { /* preglednik ne dopušta spremanje */ } }

// Boja ocjene: 9 do 10 ljubičasta, 7 do 8 zelena, 5 do 6 žuta, 1 do 4 crvena
function tone(v) { const n = Math.round(v); return n >= 9 ? 'ljub' : n >= 7 ? 'zel' : n >= 5 ? 'zut' : 'crv'; }

// Prosjek postoji samo ako su sva tri sektora ocijenjena
function average(a) { return a.every((v) => v > 0) ? a.reduce((s, v) => s + v, 0) / 3 : null; }
function ratingsOf(r) { return (mode === 'luka' ? luka[r.id] : mine[r.id]) || [0, 0, 0]; }
function overall(r, a) { return mode === 'publika' ? (publika[r.id] ?? null) : average(a); }

function shortDate(iso) { const [, m, d] = iso.split('-'); return `${Number(d)}. ${Number(m)}.`; }
function inScope(r) { return (year === 'sve' || r.godina === year) && (staza === 'sve' || r.stazaId === staza) && (vozac === 'sve' || (rez[r.id] && rez[r.id].has(Number(vozac)))) && (tim === 'sve' || (rezT[r.id] && rezT[r.id].has(Number(tim)))); }

// Rezultat odabranog vozača u utrci: [pozicija, start] ili null (pozicija 0 = nije završio)
function driverResult(r) { return vozac === 'sve' || !rez[r.id] ? null : rez[r.id].get(Number(vozac)) || null; }
function resText(x) { return x ? (x[0] ? `P${x[0]}` : 'nije završio') + (x[1] ? `, start P${x[1]}` : ', start iz boksa') : ''; }
// Za poredak: prava pozicija, a odustajanja idu na kraj
// Start → cilj, s označenom promjenom pozicija
function driverBlock(x) {
  const [fin, st] = x;
  const box = el('div', undefined, 'drv');
  box.append(el('span', st ? `P${st}` : 'boks', 'from'), el('span', '→', 'arr'));
  box.append(el('span', fin ? `P${fin}` : 'odustao', 'to' + (fin && fin <= 3 ? ' pod' : '') + (fin ? '' : ' dnf')));
  if (fin && st) {
    const d = st - fin;
    box.append(el('span', d > 0 ? `▲ ${d}` : d < 0 ? `▼ ${-d}` : '=', 'dl ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'eq')));
  }
  box.setAttribute('aria-label', resText(x));
  return box;
}
function resRank(r) {
  const x = driverResult(r);
  if (x) return x[0] ? x[0] : 99;
  const t = teamResult(r);
  return t && t[0] ? t[0] : 99;
}

// Oznaka tima: boja tima i kratica (tekst je taman ili svijetao prema svjetlini pozadine)
function chip(i, text) {
  const t = timovi[i];
  const n = parseInt(t.boja.slice(1), 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  const c = el('span', text || t.kratica, 'chip');
  c.style.background = t.boja;
  c.style.color = lum > 0.55 ? '#0b0b0c' : '#fff';
  c.title = t.naziv;
  return c;
}
function teamResult(r) { return tim === 'sve' || !rezT[r.id] ? null : rezT[r.id].get(Number(tim)) || null; }
function teamBlock(x) {
  const box = el('div', undefined, 'drv');
  box.append(chip(Number(tim), timovi[Number(tim)].naziv));
  const fmt = (p) => (p ? `P${p}` : 'odustao');
  box.append(el('span', fmt(x[0]) + (x[1] !== undefined && x[1] !== null ? ` · ${fmt(x[1])}` : ''), 'to' + (x[0] && x[0] <= 3 ? ' pod' : '') + (x[0] ? '' : ' dnf')));
  return box;
}

// Utrke za prikaz: filtri i poredak
function visibleRows() {
  let rows = races.filter(inScope).map((r) => { const a = ratingsOf(r); return { r, a, avg: overall(r, a) }; });
  const rated = rows.filter((x) => x.avg !== null);
  if (sort === 'najbolje') rows = rated.slice().sort((x, y) => y.avg - x.avg);
  if (sort === 'najgore') rows = rated.slice().sort((x, y) => x.avg - y.avg);
  if (sort === 'pretjecanja') rows = rows.slice().sort((x, y) => (pret[y.r.id] ?? -1) - (pret[x.r.id] ?? -1));
  if (sort === 'rezultat') rows = rows.slice().sort((x, y) => resRank(x.r) - resRank(y.r) || (y.avg ?? -1) - (x.avg ?? -1));
  return { rows, rated };
}

function cell(row, s) {
  const v = row.a[s];
  const cls = 'cell ' + (v ? tone(v) : 'empty');
  if (mode !== 'ti') return el('span', v || '–', cls);

  // Moje ocjene: izbornik od 1 do 10
  const sel = el('select', undefined, cls);
  sel.dataset.id = row.r.id;
  sel.dataset.s = s;
  sel.setAttribute('aria-label', `${sektori[s]}, ${row.r.gp} ${row.r.godina}`);
  sel.append(new Option('–', '0'));
  for (let i = 1; i <= 10; i++) sel.append(new Option(String(i), String(i)));
  sel.value = String(v);
  return sel;
}

/* ---------- Staza: bojanje sektora ---------- */

// Tri boje sektora za utrku: Lukine/tvoje po sektoru, a kod publike jedna boja za sva tri
function sectorTones(r) {
  const none = ['none', 'none', 'none'];
  if (mode === 'publika') { const v = publika[r.id]; return v ? [tone(v), tone(v), tone(v)] : none; }
  const a = ratingsOf(r);
  return a.map((v) => (v ? tone(v) : 'none'));
}

function paintTrack(svg, tones) {
  svg.querySelectorAll('.sec').forEach((u, i) => {
    u.setAttribute('class', 'sec s' + (i + 1) + (tones ? ' t-' + tones[i] : ''));
  });
}

function trackCaption() {
  const cap = $('trackcap');
  const r = races.find((x) => x.id === openId);
  if (!r) {
    cap.textContent = staza === 'sve'
      ? 'Klikni naziv utrke u tablici i staza se oboji njezinim ocjenama.'
      : $('staza').selectedOptions[0].dataset.naziv + (staze[staza] ? '' : ' (obris ove staze još nemam)');
    return;
  }
  cap.replaceChildren();
  cap.append(el('b', `${r.gp} ${r.godina}`));
  const a = mode === 'publika' ? null : ratingsOf(r);
  const txt = mode === 'publika'
    ? (publika[r.id] ? ` · publika ${publika[r.id].toFixed(1)}` : ' · nema ocjene publike')
    : (a.some((v) => v) ? ` · ${a.map((v, i) => `${sektori[i]} ${v || '–'}`).join(', ')}` : ' · još nije ocijenjena');
  cap.append(txt);
}

// Obris staze u zaglavlju: prava staza ako je poznata, inače zadani oblik
function setShape(id) {
  if (!has('track')) return;
  const d = (id && staze[id]) || defaultD;
  const path = $('track');
  if (path.getAttribute('d') !== d) path.setAttribute('d', d);
  // Bijela crta starta okomita na smjer vožnje
  const len = path.getTotalLength();
  const a = path.getPointAtLength(0), b = path.getPointAtLength(len * 0.01);
  const dx = b.x - a.x, dy = b.y - a.y, m = Math.hypot(dx, dy) || 1;
  const nx = -dy / m * 14, ny = dx / m * 14;
  $('start').setAttribute('d', `M${a.x - nx},${a.y - ny} L${a.x + nx},${a.y + ny}`);
}

function updateHero() {
  if (!has('track')) return;
  const r = races.find((x) => x.id === openId);
  setShape(r ? r.stazaId : staza !== 'sve' ? staza : null);
  paintTrack(document.querySelector('.circuit'), r ? sectorTones(r) : null);
  trackCaption();
}

function miniTrack(tones, id) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 420 270');
  svg.setAttribute('aria-hidden', 'true');
  [1, 2, 3].forEach((n) => {
    const u = document.createElementNS(NS, 'path');
    u.setAttribute('d', staze[id] || defaultD);
    u.setAttribute('pathLength', '3');
    u.setAttribute('class', 'sec s' + n);
    svg.append(u);
  });
  paintTrack(svg, tones);
  return svg;
}

/* ---------- Detalj utrke ---------- */

function detailRow(r) {
  const tr = el('tr', undefined, 'detail');
  const td = el('td'); td.colSpan = 6;
  const box = el('div', undefined, 'dbox');
  const dl = el('dl');
  const add = (k, v) => { dl.append(el('dt', k)); const dd = el('dd'); if (v instanceof Node) dd.append(v); else dd.textContent = v; dl.append(dd); };

  if (r.pob) {
    add('Pobjednik', `${r.pob} (${r.tim})`);
    if (r.pole) add('Pole position', r.pole);
  } else {
    add('Rezultat', 'Još nije dostupan');
  }
  if (driverResult(r)) add(vozaci[Number(vozac)], resText(driverResult(r)));
  if (rezT[r.id]) {
    const wrap = el('span', undefined, 'chips');
    [...rezT[r.id]].forEach(([ti, [best]]) => wrap.append(chip(ti, `${timovi[ti].kratica} ${best ? 'P' + best : '–'}`)));
    add('Timovi (najbolji auto)', wrap);
  }
  if (pret[r.id] !== undefined) add('Pretjecanja', `≈ ${pret[r.id]} (procjena)`);
  add('Staza', `${r.stazaNaziv}, ${r.staza}`);
  add('Datum', r.datum.split('-').reverse().join('. ') + '.');
  if (publika[r.id]) add('Publika', publika[r.id].toFixed(1) + ' / 10');

  const q = encodeURIComponent(`F1 ${r.godina} ${r.en} Grand Prix race highlights`);
  const a = el('a', 'Highlights na YouTubeu');
  a.href = 'https://www.youtube.com/results?search_query=' + q;
  a.target = '_blank'; a.rel = 'noopener';
  add('Video', a);
  const f = el('a', 'Službeni rezultati na F1.com');
  f.href = f1put[r.id] ? `https://www.formula1.com/en/results/${f1put[r.id]}/race-result` : `https://www.formula1.com/en/results/${r.godina}/races`;
  f.target = '_blank'; f.rel = 'noopener';
  add('Rezultati', f);

  box.append(dl, miniTrack(sectorTones(r), r.stazaId));
  td.append(box); tr.append(td);
  return tr;
}

/* ---------- Tablica ---------- */

function render() {
  const { rows, rated } = visibleRows();
  if (openId && !rows.some((x) => x.r.id === openId)) openId = null;
  $('pos').textContent = sort === 'kron' ? 'Kolo' : 'Poz.';

  const total = rated.length;
  const inRange = races.filter(inScope).length;
  const scope = (year === 'sve' ? 'od 2012.' : `u ${year}.`) + (staza === 'sve' ? '' : `, ${$('staza').selectedOptions[0].dataset.naziv}`) + (vozac === 'sve' ? '' : `, ${vozaci[Number(vozac)]}`) + (tim === 'sve' ? '' : `, ${timovi[Number(tim)].naziv}`);
  const who = mode === 'publika' ? 'ocjena publike' : mode === 'luka' ? 'Lukinih ocjena' : 'tvojih ocjena';
  const mean = total ? (rated.reduce((s, x) => s + x.avg, 0) / total).toFixed(1) : null;
  $('summary').textContent = total
    ? `Prosjek ${who} (${scope}) je ${mean}. Ocijenjeno ${total} od ${inRange} utrka.`
    : `Nema ocijenjenih utrka (${scope}).`;
  if (vozac !== 'sve') {
    const mine2 = races.filter(inScope).map(driverResult).filter(Boolean);
    const w = mine2.filter((x) => x[0] === 1).length, pd = mine2.filter((x) => x[0] >= 1 && x[0] <= 3).length, po = mine2.filter((x) => x[1] === 1).length;
    $('summary').textContent += ` ${vozaci[Number(vozac)]}: ${mine2.length} utrka, ${w} pobjeda, ${pd} postolja, ${po} startova s pole positiona.`;
  }
  $('lead').textContent = mode === 'publika'
    ? 'Prosjek ocjena čitatelja RaceFansa, od 1 do 10. Za neke utrke podataka nema.'
    : 'Svaki sektor ocjenjujem od 1 do 10, a prosjek tri sektora je ocjena utrke.';

  const body = $('rows');
  body.replaceChildren();
  const frag = document.createDocumentFragment();

  const key = [mode, year, staza, vozac, tim, sort].join('|');
  if (key !== filtKey) { limit = 30; filtKey = key; }
  rows.slice(0, limit).forEach((row, i) => {
    const tr = el('tr', undefined, row.r.id === openId ? 'open' : '');
    tr.append(el('td', sort === 'kron' ? row.r.kolo : i + 1, 'pos'));

    const gp = el('td', undefined, 'gp');
    const btn = el('button', row.r.gp, 'gpbtn');
    btn.type = 'button';
    btn.dataset.id = row.r.id;
    btn.setAttribute('aria-expanded', String(row.r.id === openId));
    gp.append(btn, el('span', String(row.r.godina), 'yr'));
    if (sort === 'pretjecanja' && pret[row.r.id] !== undefined) gp.append(el('span', `≈ ${pret[row.r.id]} pretjecanja`, 'res pod'));
    const dr = driverResult(row.r);
    if (dr) gp.append(driverBlock(dr));
    const tr2 = teamResult(row.r);
    if (tr2) gp.append(teamBlock(tr2));
    if (row.r.sprint) gp.append(el('span', 'sprint', 'sp'));
    gp.append(el('small', `${row.r.staza}, ${shortDate(row.r.datum)}`));
    tr.append(gp);

    for (let s = 0; s < 3; s++) {
      const td = el('td', undefined, 'num sek');
      td.append(cell(row, s));
      tr.append(td);
    }

    const tot = el('td', undefined, 'num');
    if (mode === 'publika') tot.append(el('span', row.avg ? row.avg.toFixed(1) : '–', row.avg ? 'cell ' + tone(row.avg) : 'cell empty'));
    else tot.append(el('span', row.avg ? row.avg.toFixed(1) : '–', 'total'));
    tr.append(tot);
    frag.append(tr);
    if (row.r.id === openId) frag.append(detailRow(row.r));
  });
  body.append(frag);
  if (!rows.length) {
    const tr = el('tr'); const td = el('td', 'Nema utrka za prikaz.'); td.colSpan = 6;
    tr.append(td); body.append(tr);
  }
  const more = $('rows-more');
  more.hidden = rows.length <= limit;
  more.textContent = `Prikaži još ${Math.min(30, rows.length - limit)} (prikazano ${Math.min(limit, rows.length)} od ${rows.length})`;
  renderPager();
  updateHero();
  renderChart();
  renderTracks();
}

// Prelazak između sezona: prethodna i sljedeća
function renderPager() {
  const godine = [...new Set(races.map((r) => r.godina))];
  const i = godine.indexOf(year);
  const prev = $('sprev'), next = $('snext');
  prev.hidden = i <= 0;
  next.hidden = i < 0 || i >= godine.length - 1;
  if (i > 0) prev.textContent = `← Sezona ${godine[i - 1]}.`;
  if (i >= 0 && i < godine.length - 1) next.textContent = `Sezona ${godine[i + 1]}. →`;
}

/* ---------- Graf po sezonama ---------- */

function renderChart() {
  const chart = $('chart');
  chart.replaceChildren();
  const godine = [...new Set(races.map((r) => r.godina))];
  let partial = false;
  godine.forEach((g) => {
    const rs = races.filter((r) => r.godina === g);
    const pub = rs.map((r) => publika[r.id]).filter((v) => v !== undefined);
    const lk = rs.map((r) => average(luka[r.id] || [0])).filter((v) => v !== null);

    const col = el('button', undefined, 'col');
    col.type = 'button';
    col.dataset.y = g;
    col.setAttribute('aria-pressed', String(year === g));
    const avg = pub.length ? pub.reduce((s, v) => s + v, 0) / pub.length : null;
    col.setAttribute('aria-label', `${g}: ` + (avg ? `prosjek publike ${avg.toFixed(1)} iz ${pub.length} od ${rs.length} utrka` : 'nema ocjena publike'));

    if (avg) {
      const few = pub.length < rs.length * 0.6;
      if (few) partial = true;
      const bar = el('div', undefined, 'bar ' + tone(avg) + (few ? ' few' : ''));
      bar.style.height = (avg * 10) + '%';
      bar.append(el('span', avg.toFixed(1), 'val'));
      col.append(bar);
    }
    if (lk.length) {
      const m = lk.reduce((s, v) => s + v, 0) / lk.length;
      const dot = el('i', undefined, 'luka');
      dot.style.bottom = (m * 10) + '%';
      dot.title = `Luka ${m.toFixed(1)}`;
      col.append(dot);
    }
    col.append(el('span', String(g), 'yl'));
    chart.append(col);
  });
  const note = $('chartnote');
  note.replaceChildren();
  if (Object.keys(luka).length) { const dot = el('i'); note.append(dot, 'Lukin prosjek sezone. '); }
  if (partial) note.append('Blijeđi stupci su sezone za koje publika nema ocjene svih utrka, pa je prosjek samo iz dijela.');
}

/* ---------- Najbolje staze ---------- */

function renderTracks() {
  const byPret = trackBy === 'pret';
  const by = new Map();
  races.forEach((r) => {
    const v = byPret ? pret[r.id] : overall(r, ratingsOf(r));
    if (v === undefined || v === null) return;
    const e = by.get(r.stazaId) || { naziv: r.stazaNaziv, mjesto: r.staza, sum: 0, n: 0 };
    e.sum += v; e.n++; by.set(r.stazaId, e);
  });
  const MIN = byPret || mode === 'publika' ? 3 : 2;
  const list = [...by].map(([id, e]) => ({ id, ...e, avg: e.sum / e.n })).filter((e) => e.n >= MIN).sort((a, b) => b.avg - a.avg || b.n - a.n);
  const max = list.length ? list[0].avg : 1;
  const who = mode === 'publika' ? 'publike' : mode === 'luka' ? 'Lukinih ocjena' : 'tvojih ocjena';
  $('tracklead').textContent = !list.length
    ? `Za ovaj prikaz još nema staza s barem ${MIN} ocijenjene utrke.`
    : byPret
      ? 'Prosječan procijenjeni broj pretjecanja po utrci kroz sve sezone, za staze s barem 3 utrke. Pravila i automobili su se kroz godine mijenjali, pa su brojke okvirne.'
      : `Staze poredane po prosjeku ${who} kroz sve sezone. Računaju se samo staze s barem ${MIN} ocijenjene utrke. Klik na stazu filtrira tablicu.`;
  $('tb-ocj').setAttribute('aria-pressed', String(!byPret));
  $('tb-pret').setAttribute('aria-pressed', String(byPret));
  const ol = $('tracks');
  ol.replaceChildren();
  (showAllTracks ? list : list.slice(0, 10)).forEach((e, i) => {
    const li = el('li');
    const b = el('button', undefined, 'tbtn');
    b.type = 'button'; b.dataset.id = e.id;
    b.setAttribute('aria-pressed', String(staza === e.id));
    const tn = el('span', e.naziv, 'tn');
    tn.append(el('small', `${e.mjesto} · ${e.n} ${e.n === 1 ? 'utrka' : 'utrke'}`));
    const bar = el('span', undefined, 'tbar');
    bar.style.width = (byPret ? e.avg / max * 100 : e.avg * 10) + '%';
    bar.style.background = byPret ? 'var(--kreda)' : `var(--${tone(e.avg)})`;
    b.append(el('span', String(i + 1), 'rk'), tn, bar, el('span', byPret ? String(Math.round(e.avg)) : e.avg.toFixed(1), 'tv'));
    li.append(b); ol.append(li);
  });
  $('tracks-all').hidden = list.length <= 10;
  $('tracks-all').textContent = showAllTracks ? 'Prikaži samo prvih 10' : `Prikaži sve staze (${list.length})`;
  $('tracks-all').setAttribute('aria-expanded', String(showAllTracks));
}

/* ---------- Kontrole ---------- */

function setMode(m) {
  mode = m;
  $('board').dataset.mode = m;
  $('m-pub').setAttribute('aria-pressed', m === 'publika');
  $('m-luka').setAttribute('aria-pressed', m === 'luka');
  $('m-ti').setAttribute('aria-pressed', m === 'ti');
  $('hint').hidden = $('reset').hidden = m !== 'ti';
  $('hint').textContent = hintText();
  if (m === 'ti' && !me && dbOn) { const l = el('a', ' Prijavi se'); l.href = 'prijava.html'; $('hint').append(l, '.'); }
  render();
}

function setYear(y) {
  year = y;
  [...$('years').children].forEach((b) => b.setAttribute('aria-pressed', b.dataset.y === String(y)));
  render();
}

function init() {
  // Gumbi sezona: sve godine i svaka godina koja postoji u podacima
  const godine = [...new Set(races.map((r) => r.godina))];
  ['sve', ...godine].forEach((g) => {
    const b = el('button', g === 'sve' ? 'Sve godine' : String(g));
    b.type = 'button';
    b.dataset.y = g;
    b.setAttribute('aria-pressed', g === 'sve');
    b.addEventListener('click', () => setYear(g));
    $('years').append(b);
  });

  // Filtar staza: abecedno, s brojem utrka
  const staze = new Map();
  races.forEach((r) => { const e = staze.get(r.stazaId) || { naziv: r.stazaNaziv, mjesto: r.staza, n: 0 }; e.n++; staze.set(r.stazaId, e); });
  [...staze].sort((a, b) => a[1].naziv.localeCompare(b[1].naziv, 'hr')).forEach(([id, e]) => {
    const o = new Option(`${e.naziv} (${e.n})`, id);
    o.dataset.naziv = e.naziv;
    $('staza').append(o);
  });
  $('staza').addEventListener('change', (e) => { staza = e.target.value; render(); });

  // Filtar vozača: abecedno po imenu, s brojem utrka
  const cnt = {};
  Object.values(rez).forEach((m) => m.forEach((_, k) => { cnt[k] = (cnt[k] || 0) + 1; }));
  vozaci.map((n, i) => [n, i]).sort((a, b) => a[0].localeCompare(b[0], 'hr')).forEach(([n, i]) => $('vozac').append(new Option(`${n} (${cnt[i] || 0})`, String(i))));
  // Filtar timova: abecedno, s brojem utrka u kojima je tim sudjelovao
  const tc = {};
  Object.values(rezT).forEach((m) => m.forEach((_, k) => { tc[k] = (tc[k] || 0) + 1; }));
  timovi.map((t, i) => [t, i]).forEach(([t, i]) => $('tim').append(new Option(`${t.naziv} (${tc[i] || 0})`, String(i))));
  // Poredak po rezultatu radi kad je odabran vozač ili tim
  const syncSort = () => {
    const aktivan = vozac !== 'sve' || tim !== 'sve';
    const opt = $('sort').querySelector('[value="rezultat"]'); if (opt) opt.disabled = !aktivan;
    if (aktivan) { sort = 'rezultat'; $('sort').value = 'rezultat'; }
    else if (sort === 'rezultat') { sort = 'kron'; $('sort').value = 'kron'; }
  };
  $('vozac').addEventListener('change', (e) => { vozac = e.target.value; syncSort(); render(); });
  $('tim').addEventListener('change', (e) => { tim = e.target.value; syncSort(); render(); });
  $('tracks').addEventListener('click', (e) => {
    const b = e.target.closest('.tbtn');
    if (!b) return;
    if (!has('board')) { go('utrke.html?staza=' + encodeURIComponent(b.dataset.id)); return; }
    staza = staza === b.dataset.id ? 'sve' : b.dataset.id;
    $('staza').value = staza;
    render();
    if (staza !== 'sve') $('board').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  $('tb-ocj').addEventListener('click', () => { trackBy = 'ocjena'; renderTracks(); });
  $('tb-pret').addEventListener('click', () => { trackBy = 'pret'; renderTracks(); });
  $('tracks-all').addEventListener('click', () => { showAllTracks = !showAllTracks; renderTracks(); });

  [1, 2, 3].forEach((n) => { $('h' + n).textContent = sektori[n - 1]; });
  $('m-pub').addEventListener('click', () => setMode('publika'));
  $('m-luka').addEventListener('click', () => setMode('luka'));
  $('m-ti').addEventListener('click', () => setMode('ti'));
  $('sort').addEventListener('change', (e) => { sort = e.target.value; render(); });

  // Graf: klik na sezonu
  $('chart').addEventListener('click', (e) => {
    const col = e.target.closest('.col');
    if (!col) return;
    const g = Number(col.dataset.y);
    if (!has('board')) { go('utrke.html?godina=' + g); return; }
    setYear(year === g ? 'sve' : g);
    document.getElementById('board').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });

  // Klik na naziv utrke otvara ili zatvara detalj
  $('rows').addEventListener('click', (e) => {
    const b = e.target.closest('.gpbtn');
    if (!b) return;
    openId = openId === b.dataset.id ? null : b.dataset.id;
    render();
    document.querySelector(`.gpbtn[data-id="${b.dataset.id}"]`)?.focus();
  });

  // Upis ocjene u izborniku
  $('rows').addEventListener('change', (e) => {
    const sel = e.target.closest('select.cell');
    if (!sel) return;
    const { id, s } = sel.dataset;
    const a = mine[id] || [0, 0, 0];
    a[Number(s)] = Number(sel.value);
    mine[id] = a;
    if (me) {
      if (me.admin) luka[id] = a.slice();
      api('PUT', '/api/ratings', { raceId: id, a: a.slice() }).catch(() => { $('hint').textContent = 'Ocjena nije spremljena na račun. Provjeri vezu i pokušaj opet.'; $('hint').hidden = false; });
    } else saveMine();
    render();
    // Redak se može premjestiti pa fokus vraćamo na isti izbornik
    document.querySelector(`select.cell[data-id="${id}"][data-s="${s}"]`)?.focus();
  });

  $('reset').addEventListener('click', () => { mine = {}; if (me) api('DELETE', '/api/ratings').catch(() => {}); else saveMine(); render(); });
  $('rows-more').addEventListener('click', () => { limit += 30; render(); });
  const skok = (d) => { setYear(godine[godine.indexOf(year) + d]); $('board').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  $('sprev').addEventListener('click', () => skok(-1));
  $('snext').addEventListener('click', () => skok(1));

  // Filtri iz adrese, npr. utrke.html?vozac=Sebastian%20Vettel&godina=2013
  const q = new URLSearchParams(location.search);
  const g = Number(q.get('godina'));
  if (godine.includes(g)) { year = g; [...$('years').children].forEach((b) => b.setAttribute('aria-pressed', b.dataset.y === String(g))); }
  if (staze.has(q.get('staza'))) { staza = q.get('staza'); $('staza').value = staza; }
  const vi = vozaci.indexOf(q.get('vozac'));
  if (vi >= 0) { vozac = String(vi); $('vozac').value = vozac; }
  const ti = timovi.findIndex((t) => t.id === q.get('tim'));
  if (ti >= 0) { tim = String(ti); $('tim').value = tim; }
  // Bez filtara u adresi tablica počinje od prve sezone, a sljedeće se otvaraju gumbom na dnu
  if (PAGE === 'utrke' && !['godina', 'staza', 'vozac', 'tim'].some((k) => q.has(k))) {
    year = godine[0];
    [...$('years').children].forEach((b) => b.setAttribute('aria-pressed', b.dataset.y === String(year)));
  }
  syncSort();

  if (PAGE === 'home') {
    $('pauza').addEventListener('click', (e) => {
      const stoji = document.querySelector('.strip').classList.toggle('pauza');
      e.target.setAttribute('aria-pressed', String(stoji));
      e.target.textContent = stoji ? 'Pokreni animaciju' : 'Pauziraj animaciju';
    });
    // Početna: staza najbolje ocijenjene utrke po publici
    const best = races.filter((r) => publika[r.id]).sort((a, b) => publika[b.id] - publika[a.id])[0];
    if (best) openId = best.id;
    updateHero();
    return;
  }
  render();
}

// Auto vozi krug po stazi, osim ako je u sustavu uključeno smanjeno kretanje
function lap() {
  if (!has('track')) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const path = $('track'), car = $('car');
  const start = performance.now();
  (function frame(t) {
    const p = path.getPointAtLength((((t - start) / 7000) % 1) * path.getTotalLength());
    car.setAttribute('cx', p.x); car.setAttribute('cy', p.y);
    requestAnimationFrame(frame);
  })(start);
}

function getJson(url) {
  return fetch(url).then((r) => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); });
}

loadMine();
lap();
Promise.all([getJson('data/utrke.json?v=9'), getJson('data/ocjene.json?v=9'), getJson('data/profil.json?v=9'), getJson('data/publika.json?v=9'), getJson('data/staze.json?v=9'), getJson('data/rezultati.json?v=9'), getJson('data/pretjecanja.json?v=9'), getJson('data/timovi.json?v=10'), getJson('data/f1linkovi.json?v=10')])
  .then(async ([u, o, p, pub, st, rz, pr, tm, fl]) => {
    timovi = tm.timovi; f1put = fl.putanje;
    Object.entries(tm.utrke).forEach(([id, a]) => { rezT[id] = new Map(a.map(([t, b, s2]) => [t, [b, s2]])); });
    pret = pr.pretjecanja;
    vozaci = rz.vozaci;
    Object.entries(rz.utrke).forEach(([id, a]) => { rez[id] = new Map(a.map(([d, pos, g]) => [d, [pos, g]])); });
    staze = st.staze; defaultD = DEFAULT_D;
    sektori = u.sektori; races = u.utrke; luka = o.ocjene; publika = pub.ocjene;
    p.linkovi.filter((l) => l.url).forEach((l) => {
      const a = el('a', l.label);
      a.href = l.url; a.target = '_blank'; a.rel = 'noopener';
      $('links').append(a);
    });
    await authInit();
    if (['prijava', 'ocjenjivanje', 'o-meni'].includes(PAGE)) return;
    init();
  })
  .catch(() => { $('lead').textContent = 'Ocjene se nisu učitale. Pokreni stranicu preko web servera.'; });
