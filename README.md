# Ocjene utrka Formule 1 od 2012.

Web aplikacija s ocjenama svih 314 utrka Formule 1 od 2012. do 2026. Svaka utrka ocjenjuje se od 1 do 10 u tri sektora (Borbe, Strategija, Završnica). Aplikacija prikazuje i ocjene publike, rezultate vozača i timova, obrise staza te procjenu broja pretjecanja. Registrirani korisnici spremaju vlastite ocjene u bazu podataka.

Seminarski rad iz kolegija *Mrežni i mobilni operacijski sustavi* (Fakultet informatike i digitalnih tehnologija, Rijeka, studij Informatika i digitalne tehnologije, modul Multimedijski sustavi). Autor: **Luka Mlinac**.

| | |
|---|---|
| Javna aplikacija | https://mlinac-f1.onrender.com |
| Docker slika (Docker Hub) | https://hub.docker.com/r/lukamlinac/mlinac-f1-ocjene |
| Izvorni kod (GitHub) | https://github.com/mlinac234/mlinac-f1 |

> Besplatna usluga na Renderu miruje nakon 15 minuta bez prometa. Prvo otvaranje nakon mirovanja traje oko minutu.

---

## 1. Pregled

### Arhitektura

```
preglednik ──HTTP──► Node.js (Express) u Docker kontejneru ──SQL──► PostgreSQL (Neon)
                     ├─ poslužuje mapu src/ (HTML, CSS, JS, JSON)
                     └─ API: /api/register, /login, /logout, /me, /ratings, /luka
```

- Lozinke se spremaju kao bcrypt hash. Prijava je JWT u `httpOnly` kolačiću (`SameSite=Lax`, `Secure` iza HTTPS-a).
- Prijava i registracija ograničene su na 30 pokušaja u 15 minuta po adresi. Zahtjevi koji mijenjaju podatke moraju biti JSON.
- Svi SQL upiti su parametrizirani. Tablice `users` i `ratings` poslužitelj stvara pri pokretanju.
- Bez varijable `DATABASE_URL` aplikacija radi kao statična stranica: API vraća 503, prijava je isključena, a ocjene ostaju u pregledniku.

### Stranice

| Stranica | Sadržaj |
|---|---|
| Početna (`index.html`) | Staza najbolje ocijenjene utrke, kartice za ostale stranice, animacija bolida u pozadini s gumbom za pauzu. |
| Utrke (`utrke.html`) | Tablica utrka s prikazima Publika, Lukine ocjene i Moje ocjene. Filteri: sezona, vozač, tim, staza. Detalj utrke: pobjednik, pole, timovi, procijenjena pretjecanja, YouTube highlights i poveznica na službene rezultate. |
| Statistika (`statistika.html`) | Graf prosjeka po sezonama i najbolje staze. |
| O meni (`o-meni.html`) | Kartica s podacima o autoru, simracing videi i galerija fotografija. |
| O ocjenjivanju (`ocjenjivanje.html`) | Način ocjenjivanja, izvori i metoda procjene pretjecanja. |
| Prijava (`prijava.html`) | Registracija i prijava. Ocjene prijavljenog korisnika spremaju se na račun, a ocjene administratorskog računa prikazuju se svima kao **Lukine ocjene**. |

Filteri rade i preko adrese, npr. `utrke.html?vozac=Sebastian%20Vettel` ili `utrke.html?godina=2013&tim=ferrari`.

### Varijable okruženja

| Varijabla | Značenje |
|---|---|
| `DATABASE_URL` | Adresa PostgreSQL baze (Neon: *Connection string*). Bez nje nema računa. |
| `SESSION_SECRET` | Dugačak slučajan niz za potpisivanje prijava. Ako nije postavljen, generira se pri svakom pokretanju (korisnici se odjavljuju pri ponovnom pokretanju). |
| `ADMIN_USERNAME` | Korisničko ime administratora. Račun registriran s tim imenom postaje administratorski. |
| `PORT` | Port poslužitelja (zadano 8080). Render ga postavlja sam. |

### Povezivanje s bazom podataka

Aplikacija se na bazu spaja isključivo preko varijable `DATABASE_URL` (biblioteka `pg`, datoteka `server/index.js`). Podaci za spajanje nikad se ne upisuju u kod ni u sliku.

**Oblik adrese:**

```
postgresql://KORISNIK:LOZINKA@HOST/BAZA?sslmode=require
```

| Dio | Neon (primjer oblika) | Lokalno (Docker Compose) |
|---|---|---|
| Korisnik | `neondb_owner` | `f1` |
| Lozinka | generira Neon | `f1lozinka` |
| Host | `ep-...-pooler.eu-central-1.aws.neon.tech` | `db` (naziv servisa u `docker-compose.yml`) |
| Baza | `neondb` | `f1` |
| SSL | `?sslmode=require` (obavezno) | bez SSL-a |

Lokalno `docker-compose.yml` sam postavlja `DATABASE_URL=postgres://f1:f1lozinka@db:5432/f1`, pa nikakva ručna konfiguracija nije potrebna.

**Što poslužitelj radi pri pokretanju:**

1. Ako `DATABASE_URL` nije postavljen, aplikacija radi bez baze (prijava je isključena, ocjene ostaju u pregledniku).
2. Inače otvara skup veza (`Pool`, najviše 5 istodobnih veza).
3. Izvršava SQL shemu koja stvara tablice `users` i `ratings` ako ne postoje (`CREATE TABLE IF NOT EXISTS`), pa ručno stvaranje tablica nije potrebno.
4. Ako baza ne odgovori (Neon se nakon mirovanja budi nekoliko sekundi), pokušava još do 8 puta u razmaku od 2 s. Ako baza ni tada nije dostupna, poslužitelj nastavlja bez nje i u zapisniku ispisuje grešku.

**Shema:**

```sql
CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL,
  username_lc   TEXT NOT NULL UNIQUE,        -- korisničko ime malim slovima (jedinstveno)
  password_hash TEXT NOT NULL,               -- bcrypt hash, lozinka se ne sprema
  is_admin      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE ratings (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  race_id    TEXT NOT NULL,                  -- npr. 2024-01 (godina-kolo)
  s1 SMALLINT NOT NULL DEFAULT 0,            -- Borbe
  s2 SMALLINT NOT NULL DEFAULT 0,            -- Strategija
  s3 SMALLINT NOT NULL DEFAULT 0,            -- Završnica
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, race_id)
);
```

**Provjera veze:**

- Aplikacija: `GET /api/status` vraća `{"db":true}` kad je baza spojena.
- Lokalna baza (Compose), popis tablica i korisnika:

```powershell
docker compose exec db psql -U f1 -d f1 -c "\dt"
docker compose exec db psql -U f1 -d f1 -c "SELECT id, username, is_admin FROM users;"
```

- Neon: na https://console.neon.tech otvoriti projekt, **SQL Editor**, pa izvršiti `SELECT id, username, is_admin FROM users;`.

**Najčešći uzroci greške veze:**

| Poruka u zapisniku | Uzrok |
|---|---|
| `DATABASE_URL nije postavljen` | Varijabla nedostaje (Render: **Environment**). |
| `password authentication failed` | Pogrešna lozinka u adresi; kopirati novi *Connection string* iz Neona. |
| `SSL/TLS required` | Adresi nedostaje `?sslmode=require`. |
| `Čekam bazu (n/8)` | Baza se budi; obično prođe nakon nekoliko pokušaja. |

### Struktura repozitorija

```
mlinac-f1/
├── Dockerfile                  # izrada slike (node:22-alpine)
├── docker-compose.yml          # lokalno: aplikacija + PostgreSQL
├── .env.example                # primjer varijabli okruženja
├── .dockerignore
├── server/
│   ├── index.js                # pokretanje, spajanje na bazu
│   ├── app.js                  # Express aplikacija i API
│   └── package.json            # ovisnosti (+ package-lock.json)
└── src/
    ├── index.html, utrke.html, statistika.html, o-meni.html,
    │   ocjenjivanje.html, prijava.html
    ├── css/  js/  fonts/       # stilovi, skripte (app.js, prijava.js, galerija.js), fontovi
    ├── media/                  # fotografije (vettel/) i videi (video/)
    └── data/                   # JSON podaci (utrke, ocjene, publika, rezultati, timovi, ...)
```

---

## 2. Reprodukcija: korak po korak

**Preduvjeti:** Docker Desktop (pokrenut, status *Engine running*), Git i PowerShell. Za objavu su potrebni računi na [Docker Hubu](https://hub.docker.com), [Neonu](https://neon.tech) i [Renderu](https://render.com).

### Korak 1. Preuzimanje koda

```powershell
git clone https://github.com/mlinac234/mlinac-f1.git
cd mlinac-f1
```

Sve sljedeće naredbe izvršavaju se u toj mapi (u njoj je `Dockerfile`).

### Korak 2. Brzo pokretanje gotove slike (bez baze)

```powershell
docker run --rm -p 8080:8080 lukamlinac/mlinac-f1-ocjene:latest
```

Aplikacija je dostupna na http://localhost:8080. Bez baze rade sve stranice osim prijave. Prozor terminala mora ostati otvoren; `Ctrl+C` zaustavlja kontejner.

### Korak 3. Lokalno pokretanje s bazom (Docker Compose)

```powershell
docker compose up --build
```

Naredba pokreće aplikaciju i PostgreSQL. Na http://localhost:8080 rade registracija, prijava i spremanje ocjena. Zadano administratorsko korisničko ime je `luka`; drugo ime postavlja se prije naredbe:

```powershell
$env:ADMIN_USERNAME = "drugo_ime"
```

Zaustavljanje: `Ctrl+C`, zatim

```powershell
docker compose down        # podaci u bazi ostaju
docker compose down -v     # briše i bazu
```

### Korak 4. Izrada slike

```powershell
$v = "2.0"
docker build -t lukamlinac/mlinac-f1-ocjene:$v -t lukamlinac/mlinac-f1-ocjene:latest .
docker run --rm -p 8080:8080 lukamlinac/mlinac-f1-ocjene:latest
```

Za vlastiti Docker Hub račun `lukamlinac` zamijeniti vlastitim korisničkim imenom. Zdravlje kontejnera provjerava se naredbom `docker ps` (nakon oko 30 s u stupcu STATUS piše `healthy`). Provjera porta iz varijable `PORT`:

```powershell
docker run --rm -e PORT=10000 -p 9000:10000 lukamlinac/mlinac-f1-ocjene:latest
```

Aplikacija je tada na http://localhost:9000.

### Korak 5. Objava slike na Docker Hubu

1. Na Docker Hubu stvoriti **javni** repozitorij `mlinac-f1-ocjene` s kratkim opisom i Overviewom.
2. Prijaviti se i poslati slike:

```powershell
docker login
docker push lukamlinac/mlinac-f1-ocjene:$v
docker push lukamlinac/mlinac-f1-ocjene:latest
```

3. Provjera iz čiste slike:

```powershell
docker rmi lukamlinac/mlinac-f1-ocjene:latest lukamlinac/mlinac-f1-ocjene:$v
docker pull lukamlinac/mlinac-f1-ocjene:latest
```

Ispis `Downloaded newer image` ili `Image is up to date` potvrđuje da je slika javno dostupna.

### Korak 6. Baza na Neonu

1. Na https://neon.tech stvoriti projekt (regija Frankfurt, `eu-central-1`) i odabrati samo Postgres.
2. Na nadzornoj ploči projekta kliknuti **Connect** i kopirati *Connection string* (oblik `postgresql://korisnik:lozinka@host/baza?sslmode=require`). To je vrijednost za `DATABASE_URL`.
3. Ako string na kraju sadrži `&channel_binding=require`, taj dio ukloniti.
4. Tablice nije potrebno stvarati ručno: poslužitelj ih stvara pri prvom pokretanju. Neon se nakon mirovanja budi nekoliko sekundi, pa se poslužitelj pri pokretanju više puta pokušava spojiti.

Connection string je tajna i ne objavljuje se (ni u repozitoriju, ni u dokumentaciji).

### Korak 7. Objava na Renderu

1. Na https://dashboard.render.com/web/new odabrati **Existing Image** i unijeti `docker.io/lukamlinac/mlinac-f1-ocjene:latest`.
2. Name: `mlinac-f1`, Region: **Frankfurt**, Instance type: **Free**, zatim **Deploy Web Service**.
3. Na stranici usluge otvoriti **Environment** i dodati varijable (gumb **Add from .env** prima više redaka odjednom):

```
DATABASE_URL=<connection string iz Neona>
ADMIN_USERNAME=luka
SESSION_SECRET=<dugačak slučajan niz>
```

Slučajan niz za `SESSION_SECRET` generira se u PowerShellu:

```powershell
[guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
```

4. Spremiti promjene (**Save Changes**). Render pokreće novi deploy; ako ne, **Manual Deploy → Deploy latest reference**. `PORT` se ne postavlja ručno.
5. Kad je status **Live**, aplikacija je na `https://<ime-usluge>.onrender.com`. Slika mora biti izgrađena za `linux/amd64` (zadano na običnom Windows računalu).

### Korak 8. Administratorski račun

Odmah nakon objave otvoriti `https://<ime-usluge>.onrender.com/prijava.html`, odabrati **Registracija** i registrirati korisničko ime iz `ADMIN_USERNAME` (lozinka najmanje 8 znakova). Tko prvi registrira to ime, postaje administrator.

### Korak 9. Provjera

1. U navigaciji piše korisničko ime, a na stranici Prijava oznaka administratora.
2. U **Utrke → Moje ocjene** odabrati ocjene u izbornicima sektora; spremaju se u bazu i ostaju nakon osvježavanja stranice.
3. U anonimnom prozoru preglednika, u **Utrke → Lukine ocjene**, vide se ocjene administratora.
4. Poziv `https://<ime-usluge>.onrender.com/api/status` vraća `{"db":true}`.

### Korak 10. Nova verzija

Render ne prati promjene slike na Docker Hubu sam. Nakon izmjene koda:

```powershell
$v = "2.1"
docker build -t lukamlinac/mlinac-f1-ocjene:$v -t lukamlinac/mlinac-f1-ocjene:latest .
docker run --rm -p 8080:8080 lukamlinac/mlinac-f1-ocjene:latest
docker push lukamlinac/mlinac-f1-ocjene:$v
docker push lukamlinac/mlinac-f1-ocjene:latest
```

Zatim na Renderu: usluga → **Manual Deploy** → **Deploy latest reference**.

---

## 3. Rješavanje problema

| Simptom | Uzrok i rješenje |
|---|---|
| `error during connect` / `cannot find the file specified` | Docker Desktop nije pokrenut. Pokrenuti ga i pričekati *Engine running*. |
| `ERR_CONNECTION_REFUSED` na localhostu | Kontejner ne radi. Provjeriti `docker ps`; `docker run` mora ostati otvoren ili se koristi `-d`. |
| `port is already allocated` | Port 8080 je zauzet. Koristiti drugi, npr. `-p 8081:8080`. |
| `pull access denied` / `repository does not exist` | Slika nije objavljena ili repozitorij nije javan. Ponoviti `docker push` i provjeriti oznaku *Public*. |
| Prijava javlja da baza nije spojena | `DATABASE_URL` nije postavljen ili je neispravan. Provjeriti **Logs** na Renderu i varijablu u **Environment**. |
| Prvo otvaranje traje dugo | Render i Neon besplatno miruju; pričekati nekoliko sekundi do minute. |
| Stranica prikazuje staro stanje | Tvrdo osvježavanje (`Ctrl+F5`). |
| Podaci se ne učitavaju | Stranica zahtijeva web poslužitelj; otvaranje `index.html` izravno iz mape blokira učitavanje JSON-a. |

---

## 4. Podaci i izvori

| Podatak | Izvor | Licenca |
|---|---|---|
| Ocjene publike | Čitatelji [RaceFansa](https://www.racefans.net) ("Rate the Race"), jedna ocjena po utrci | Prosjeci kao činjenični podaci. Nedostaju za 2015.–2018., većinu 2023. i 2026. te sprint utrke |
| Utrke, staze, rezultati, vozači, timovi | [F1DB](https://github.com/f1db/f1db) | CC BY 4.0 |
| Pozicije po krugovima (procjena pretjecanja) | [TracingInsights/RaceData](https://github.com/TracingInsights/RaceData) (izvedeno iz Ergast/Jolpica) | CC0 |
| Obrisi staza | [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (GeoJSON pretvoren u SVG) | MIT |
| Poveznice na rezultate | [formula1.com](https://www.formula1.com/en/results) (samo poveznice) | |
| Fontovi | Big Shoulders Display, Hanken Grotesk (lokalno uključeni) | SIL OFL |
| Boje i kratice timova, animacija bolida | Vlastiti rad autora (nisu službeni logotipi ni dizajn timova) | |
| Lukine ocjene, simracing videi | Vlastiti sadržaj autora | |
| Fotografije Sebastiana Vettela | Preuzete s weba, koriste se samo u obrazovne svrhe (seminarski rad). Autorska prava pripadaju izvornim autorima | |

Obrisi za staze Buddh, Valencia i Yeongam ne postoje u izvoru pa se prikazuje zadani oblik. Podaci o timovima za Abu Dhabi 2026. još nisu u F1DB-u.

### Procjena broja pretjecanja

Za 2012.–2026. ne postoji jedinstven javni skup pretjecanja po utrci, pa su vrijednosti u `pretjecanja.json` **procjena** iz podataka o krugovima, jednakom metodom za sve sezone:

1. Za svaki krug usporediti redoslijed vozača s prethodnim krugom (za prvi krug sa startnom pozicijom).
2. Svaka zamjena pozicije dvaju vozača broji se kao jedno pretjecanje.
3. Ne broje se vozači koji su u tom ili prethodnom krugu ušli u boks niti oni koji zaostaju za krug.

Provjera na poznatim utrkama: Brazil 2012. daje 179 (Pirelli: 147), Kina 2016. 152 (Pirelli: 161), Abu Dhabi 2025. 63 (FastF1 analiza: 57), Monaco 2025. gotovo 0. Vrijednosti služe za usporedbu utrka međusobno, ne kao službena statistika.

---

## 5. Dockerfile (sažetak)

- **Osnova:** `node:22-alpine`
- **Ovisnosti:** `npm ci --omit=dev` u zasebnom sloju (predmemorija), zatim kod poslužitelja i mapa `src/`
- **Port:** `ENV PORT=8080`; poslužitelj čita `PORT`, pa slika radi lokalno i u oblaku koji traži drugi port
- **Sigurnost:** izvršava se kao korisnik `node`; tajne se predaju varijablama okruženja, ne upisuju se u sliku
- **Predmemorija:** `no-cache` za HTML, CSS, JS i JSON; dugo predmemoriranje fontova, slika i videa; gzip kompresija
- **Provjera zdravlja:** `HEALTHCHECK` svakih 30 s poziva `/healthz`
- **Metapodaci:** OCI `LABEL` s naslovom, opisom, autorom i verzijom

Svaka naredba u `Dockerfile`-u ima komentar.
