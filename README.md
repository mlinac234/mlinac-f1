# Ocjene utrka Formule 1 od 2012.

Osobna web stranica Luke Mlinca s ocjenama svih utrka Formule 1 od 2012. do 2026. (314 utrka). Svaku utrku ocjenjujem od 1 do 10 u tri sektora (Borbe, Strategija, Završnica). Uz ocjene stranica prikazuje ocjene publike, rezultate vozača i timova, obrise staza i procjenu broja pretjecanja. Posjetitelj se može registrirati i prijaviti te upisati vlastite ocjene, koje se spremaju u bazu podataka.

Seminarski rad iz kolegija **Mrežni i mobilni operacijski sustavi** (FIIT Rijeka, Multimedijski sustavi): web aplikacija (Node.js + PostgreSQL) u Docker slici, objavljena na oblak platformi.

| | |
|---|---|
| Javna adresa | https://mlinac-f1.onrender.com |
| Docker Hub | https://hub.docker.com/r/lukamlinac/mlinac-f1-ocjene |
| Autor | Luka Mlinac |

> Besplatna usluga na Renderu gasi se nakon 15 minuta bez prometa. Prvo otvaranje nakon pauze traje oko minute.

---

## Što stranica radi

Stranica ima šest podstranica s navigacijom na vrhu:

| Stranica | Sadržaj |
|---|---|
| **Početna** (`index.html`) | Staza najbolje ocijenjene utrke, kartice za ostale stranice i animacija bolida u pozadini (bolid dolazi slijeva, pali gume i odlazi udesno). Gumb "Pauziraj animaciju". |
| **Utrke** (`utrke.html`) | Tablica utrka s tri prikaza ocjena: Publika (prosjek čitatelja RaceFansa), Lukine ocjene po sektorima i Moje ocjene (upisuje posjetitelj; bez računa ostaju u pregledniku, s računom se spremaju u bazu). Filteri: sezona, vozač, tim i staza. Zadano se otvara sezona 2012., a gumb na dnu vodi na sljedeću ili prethodnu sezonu. Detalj utrke (klik na naziv): pobjednik, pole, svi timovi s najboljim automobilom, procijenjena pretjecanja, YouTube highlights i poveznica na službene rezultate na formula1.com. |
| **Statistika** (`statistika.html`) | Graf prosjeka po sezonama i najbolje staze (po ocjeni ili po pretjecanjima). Klik na sezonu ili stazu otvara Utrke već filtrirane. |
| **O meni** (`o-meni.html`) | Kartica s osnovnim podacima o autoru, simracing videi i galerija fotografija Sebastiana Vettela s filtrom po momčadi. |
| **O ocjenjivanju** (`ocjenjivanje.html`) | Kako se ocjenjuje, izvori podataka i metoda procjene pretjecanja. |
| **Prijava** (`prijava.html`) | Prijava i registracija. Nakon prijave ocjene iz preglednika prenose se na račun, a na računu su dostupne na svakom uređaju. Račun s korisničkim imenom iz `ADMIN_USERNAME` je administratorski: njegove ocjene svi vide kao **Lukine ocjene**. |

Filteri rade i preko adrese, npr. `utrke.html?vozac=Sebastian%20Vettel` ili `utrke.html?godina=2013&tim=ferrari`.

## Arhitektura

```
preglednik ──HTTP──► Node.js (Express) u Docker kontejneru ──SQL──► PostgreSQL (Neon)
                     ├─ poslužuje src/ (HTML, CSS, JS, JSON)
                     └─ API: /api/register, /login, /logout, /me, /ratings, /luka
```

- **Lozinke** se spremaju samo kao bcrypt hash. **Prijava** je JWT u `httpOnly` kolačiću (nedostupan JavaScriptu, `SameSite=Lax`, `Secure` iza HTTPS-a).
- Registracija i prijava ograničene su na 30 pokušaja u 15 minuta po adresi; zahtjevi koji mijenjaju podatke moraju biti JSON.
- Svi upiti prema bazi parametrizirani su (nema SQL injectiona). Tablice (`users`, `ratings`) poslužitelj sam stvara pri pokretanju.
- Bez varijable `DATABASE_URL` aplikacija radi kao statična stranica: API vraća 503, prijava je isključena, a ocjene posjetitelja ostaju u pregledniku.

### Varijable okruženja

| Varijabla | Značenje |
|---|---|
| `DATABASE_URL` | Adresa Postgres baze (Neon: *Connection string*). Bez nje nema računa. |
| `SESSION_SECRET` | Dugačak slučajan niz za potpisivanje prijava. Ako nedostaje, generira se nasumično pri svakom pokretanju (svi se odjave). |
| `ADMIN_USERNAME` | Tko se registrira s ovim korisničkim imenom postaje administrator (njegove ocjene su "Lukine ocjene"). Registriraj ga odmah nakon objave. |
| `PORT` | Port poslužitelja (zadano 8080; Render ga postavlja sam). |

## Struktura projekta

```
landing-page/
├── Dockerfile                  # izrada slike (node:22-alpine)
├── docker-compose.yml          # lokalno: aplikacija + Postgres
├── .env.example                # primjer varijabli okruženja
├── .dockerignore               # što se ne šalje u izradu slike
├── server/                     # poslužitelj
│   ├── index.js                # pokretanje, spajanje na bazu
│   ├── app.js                  # Express aplikacija i API
│   └── package.json            # ovisnosti (+ package-lock.json)
└── src/                        # sadržaj stranice
    ├── index.html, utrke.html, statistika.html, o-meni.html, ocjenjivanje.html, prijava.html
    ├── css/                    # style.css, fonts.css
    ├── js/
    │   ├── app.js              # logika svih stranica (bez biblioteka)
    │   ├── prijava.js          # prijava i registracija
    │   └── galerija.js         # galerija fotografija na stranici O meni
    ├── fonts/                  # fontovi (lokalno, bez vanjskih zahtjeva)
    ├── media/                  # fotografije (vettel/) i videi (video/)
    └── data/                   # JSON podaci (utrke, ocjene, publika, rezultati, timovi, ...)
```

### Unos Lukinih ocjena

Ocjene se upisuju kroz stranicu: prijavi se administratorskim računom (korisničko ime iz `ADMIN_USERNAME`), otvori **Utrke → Moje ocjene** i odaberi ocjene u izbornicima. Spremaju se u bazu i odmah su javno vidljive kao **Lukine ocjene**. Nova izrada slike nije potrebna.

Ako baza nije spojena, kao rezervna opcija služi `src/data/ocjene.json` (ključ `godina-kolo`, tri ocjene redom Borbe, Strategija, Završnica):

```json
{ "ocjene": { "2024-01": [8, 7, 9] } }
```

Ocjena utrke je prosjek tri sektora i računa se samo ako su sva tri upisana.

---

## Pokretanje od nule

**Preduvjeti:** Docker Desktop (pokrenut, status "Engine running") i PowerShell. Za objavu još trebaju računi na [Docker Hubu](https://hub.docker.com), [Renderu](https://render.com) i [Neonu](https://neon.tech).

### 1. Pokretanje gotove slike (najbrže, bez baze)

```powershell
docker run --rm -p 8080:8080 lukamlinac/mlinac-f1-ocjene:latest
```

Otvori http://localhost:8080. Bez `DATABASE_URL` radi sve osim računa. Prozor terminala mora ostati otvoren; `Ctrl+C` zaustavlja kontejner. Za rad u pozadini: `docker run -d --name f1 -p 8080:8080 ...`, zatim `docker stop f1` i `docker rm f1`.

### 2. Lokalno s bazom (docker compose)

U mapi projekta:

```powershell
docker compose up --build
```

Pokreće aplikaciju i Postgres, na http://localhost:8080 rade registracija, prijava i spremanje ocjena. Zadano admin korisničko ime je `luka` (promjena: `$env:ADMIN_USERNAME="drugo"` prije naredbe). Zaustavljanje: `Ctrl+C`, zatim `docker compose down` (podaci ostaju) ili `docker compose down -v` (briše i bazu).

### 3. Izrada slike iz izvornog koda

```powershell
docker build -t mlinac-f1:2.0 .
docker run --rm -p 8080:8080 mlinac-f1:2.0
```

Provjera zdravlja (nakon oko 30 s u stupcu STATUS treba pisati `healthy`): `docker ps`. Provjera porta iz varijable `PORT` (tako ju koristi Render):

```powershell
docker run --rm -e PORT=10000 -p 9000:10000 mlinac-f1:2.0
```

### 4. Objava na Docker Hubu

1. Na Docker Hubu napravi **javni** repozitorij `mlinac-f1-ocjene` s kratkim opisom i Overviewom.
2. U PowerShellu:

```powershell
docker login
docker tag mlinac-f1:2.0 lukamlinac/mlinac-f1-ocjene:2.0
docker tag mlinac-f1:2.0 lukamlinac/mlinac-f1-ocjene:latest
docker push lukamlinac/mlinac-f1-ocjene:2.0
docker push lukamlinac/mlinac-f1-ocjene:latest
```

3. Provjera iz čiste slike (kao novi korisnik):

```powershell
docker rmi lukamlinac/mlinac-f1-ocjene:latest lukamlinac/mlinac-f1-ocjene:2.0 mlinac-f1:2.0
docker pull lukamlinac/mlinac-f1-ocjene:latest
```

### 5. Baza na Neonu

1. Registriraj se na https://neon.tech i napravi projekt (regija Frankfurt, `eu-central-1`).
2. Na nadzornoj ploči projekta klikni **Connect** i kopiraj *Connection string* (oblika `postgresql://korisnik:lozinka@host/baza?sslmode=require`). To je `DATABASE_URL`; tajna je i ne dijeli se.
3. Tablice ne treba stvarati: poslužitelj ih napravi pri prvom pokretanju. Neon se nakon mirovanja budi nekoliko sekundi, pa poslužitelj pri pokretanju više puta pokušava spajanje.

### 6. Objava u oblaku (Render)

1. Na https://dashboard.render.com/web/new odaberi **Existing Image** i unesi `docker.io/lukamlinac/mlinac-f1-ocjene:latest`.
2. Name: `mlinac-f1`, Region: **Frankfurt**, Instance type: **Free**.
3. U **Environment** dodaj varijable `DATABASE_URL` (iz Neona), `SESSION_SECRET` (dugačak slučajan niz; npr. `[guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")` u PowerShellu) i `ADMIN_USERNAME` (npr. `luka`).
4. **Deploy Web Service**. `PORT` se ne postavlja ručno, Render ga postavlja sam.
5. Kad je usluga Live, **odmah registriraj administratorski račun** na `https://<ime-usluge>.onrender.com/prijava.html` s korisničkim imenom iz `ADMIN_USERNAME`; tko prvi registrira to ime, postaje administrator.

Slika mora biti izgrađena za `linux/amd64` (zadano na običnom Windows računalu).

### 7. Nova verzija

Render ne prati promjene slike na Docker Hubu sam, pa nakon izmjene (verziju zamijeni novom):

```powershell
$v = "2.1"
docker build -t lukamlinac/mlinac-f1-ocjene:$v -t lukamlinac/mlinac-f1-ocjene:latest .
docker run --rm -p 8080:8080 lukamlinac/mlinac-f1-ocjene:latest    # provjera na http://localhost:8080, zatim Ctrl+C
docker push lukamlinac/mlinac-f1-ocjene:$v
docker push lukamlinac/mlinac-f1-ocjene:latest
```

Zatim na Renderu: usluga → **Manual Deploy** → **Deploy latest reference**. Kad status postane "Live", osvježi stranicu s `Ctrl+F5`. Javna adresa je `onrender.com` poddomena, pa vlastita domena nije potrebna.

---

## Rješavanje problema

| Simptom | Uzrok i rješenje |
|---|---|
| `ERR_CONNECTION_REFUSED` na localhostu | Kontejner ne radi. Provjeri `docker ps`; pokreni `docker run` i ostavi prozor otvorenim ili koristi `-d`. |
| `pull access denied` / `repository does not exist` | Slika nije objavljena ili repozitorij nije javan. Ponovi `docker push`, provjeri da na Hubu piše *Public*. |
| `port is already allocated` | Port 8080 zauzima drugi program. Koristi drugi: `-p 8081:8080`. |
| Stranica pokazuje staro stanje | Osvježi tvrdo (`Ctrl+F5`); `?v=N` u HTML datotekama poništava predmemoriju skripti i stilova, a ako se broj ne mijenja, preglednik može čuvati staru verziju. |
| Prvo otvaranje na Renderu traje dugo | Besplatna usluga se probudila nakon 15 minuta mirovanja. Pričekaj oko minutu. |
| Ocjene se ne učitavaju | Stranica ne radi bez web poslužitelja: otvaranje `index.html` izravno iz mape blokira učitavanje JSON-a. Pokreni preko Dockera. |
| Stranica *Prijava* piše da baza nije spojena | Nije postavljen `DATABASE_URL` ili je neispravan. Na Renderu pogledaj **Logs**; ispravi varijablu u **Environment**. |
| Poslije mirovanja prijava prvi put dugo traje | Neon i Render besplatno miruju; pričekaj nekoliko sekundi. |
| Animacija bolida se ne vrti | Provjeri je li pritisnut gumb "Pauziraj animaciju" na početnoj stranici. |

---

## Podaci i izvori

| Podatak | Izvor | Licenca |
|---|---|---|
| Ocjene publike | Čitatelji [RaceFansa](https://www.racefans.net) ("Rate the Race"), jedna ocjena po utrci | Prosjeci su preuzeti kao činjenični podaci; autor ih ne posjeduje. Nedostaju za 2015.–2018., većinu 2023. i 2026. te sprint utrke |
| Utrke, staze, rezultati, vozači, timovi | [F1DB](https://github.com/f1db/f1db) | CC BY 4.0 |
| Pozicije po krugovima (za procjenu pretjecanja) | [TracingInsights/RaceData](https://github.com/TracingInsights/RaceData) (izvedeno iz Ergast/Jolpica) | CC0 |
| Obrisi staza | [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (GeoJSON pretvoren u SVG putanje) | MIT |
| Poveznice na rezultate | Službene stranice [formula1.com](https://www.formula1.com/en/results) (samo poveznice) | |
| Fontovi | Big Shoulders Display, Hanken Grotesk (lokalno uključeni) | SIL OFL |
| Boje i kratice timova, animacija bolida | Vlastiti rad autora (nisu službeni logotipi ni dizajn timova) | |
| Lukine ocjene, simracing videi | Vlastiti sadržaj autora | |
| Fotografije Sebastiana Vettela | Preuzete s weba; koriste se samo u obrazovne svrhe (seminarski rad). Autorska prava pripadaju izvornim autorima | |

Obrisi za staze Buddh (Indija), Valencia i Yeongam (Koreja) ne postoje u izvoru, pa se za njih prikazuje zadani oblik.

Podaci o timovima za posljednju utrku u bazi (Abu Dhabi 2026.) još nisu dostupni u F1DB-u.

### Kako je izračunata procjena pretjecanja

Za 2012.–2026. ne postoji jedinstven javni skup brojeva pretjecanja po utrci (izvori pokrivaju različita razdoblja i broje različito). Zato su brojke u `pretjecanja.json` **procjena** iz podataka o krugovima, jednakom metodom za sve sezone:

1. Za svaki krug usporedi redoslijed vozača s redoslijedom u prethodnom krugu. Za prvi krug usporedba je sa startnom pozicijom.
2. Svaka zamjena pozicije dvaju vozača broji se kao jedno pretjecanje.
3. Ne broje se vozači koji su u tom ili prethodnom krugu ušli u boks niti oni koji zaostaju za krug.

Provjera na poznatim utrkama: Brazil 2012. daje 179 (Pirelli: 147), Kina 2016. 152 (Pirelli: 161), Abu Dhabi 2025. 63 (po FastF1 analizi: 57), a Monaco 2025. gotovo 0. Vrijednosti su okvirne i služe za usporedbu utrka međusobno, ne kao službena statistika.

---

## Slika (sažetak Dockerfilea)

- **Osnova:** `node:22-alpine`
- **Ovisnosti:** `npm ci --omit=dev` u zasebnom sloju (predmemorija), pa kod poslužitelja i mapa `src/`
- **Port:** `ENV PORT=8080`; poslužitelj čita `PORT`, pa slika radi lokalno i u oblaku koji traži drugi port
- **Sigurnost:** pokreće se kao korisnik `node`, tajne se ne upisuju u sliku nego se predaju varijablama okruženja
- **Predmemorija:** `no-cache` za HTML, CSS, JS i JSON; dugo predmemoriranje fontova, slika i videa; gzip kompresija
- **Provjera zdravlja:** `HEALTHCHECK` svakih 30 s traži `/healthz`
- **Metapodaci:** OCI `LABEL` s naslovom, opisom, autorom i verzijom

Svaka naredba u `Dockerfile` ima detaljan komentar.
