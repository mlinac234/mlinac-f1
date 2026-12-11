# =============================================================================
# Dockerfile: osobna stranica "Ocjene utrka Formule 1 od 2012."
#
# Autor:     Luka Mlinac (Fakultet informatike i digitalnih tehnologija, Rijeka,
#            studij Informatika i digitalne tehnologije)
# Kolegij:   Mrežni i mobilni operacijski sustavi, seminarski rad
# Opis slike: web aplikacija s pet podstranica (HTML, CSS, JavaScript, JSON
#            podaci) koja prikazuje ocjene svih utrka Formule 1 od 2012. do
#            2026. Uz statične stranice slika sadrži mali Node.js (Express)
#            poslužitelj s prijavom i registracijom korisnika te spremanjem
#            ocjena u PostgreSQL bazu (Neon ili bilo koja Postgres baza,
#            spaja se preko varijable DATABASE_URL).
# =============================================================================

# -----------------------------------------------------------------------------
# 1. OSNOVNA SLIKA
# node:22-alpine je službena Node.js slika na Alpine Linuxu (mala i brza za
# prijenos). Node nam treba jer poslužitelj više ne poslužuje samo datoteke
# nego i API za račune i ocjene.
# -----------------------------------------------------------------------------
FROM node:22-alpine

# -----------------------------------------------------------------------------
# 2. METAPODACI (OCI oznake)
# LABEL ne mijenja ponašanje slike. Vidi se naredbom `docker inspect`, a Docker
# Hub i drugi alati ih mogu prikazati.
# -----------------------------------------------------------------------------
LABEL org.opencontainers.image.title="mlinac-f1-ocjene" \
      org.opencontainers.image.description="Osobna web aplikacija s ocjenama utrka Formule 1 od 2012. do 2026. (Node.js, Express, PostgreSQL, prijava korisnika)" \
      org.opencontainers.image.authors="Luka Mlinac" \
      org.opencontainers.image.version="2.0"

# -----------------------------------------------------------------------------
# 3. RADNA MAPA I OKRUŽENJE
# Sve ostale naredbe izvršavaju se u /app. NODE_ENV=production uključuje
# produkcijske postavke (sigurni kolačić iza HTTPS-a, bez razvojnih paketa).
# PORT je zadan na 8080, a oblak (npr. Render) može ga prebrisati svojom
# vrijednošću, jer poslužitelj čita varijablu PORT.
#
# Tajne se NE upisuju u sliku. Pri pokretanju se predaju varijablama:
#   DATABASE_URL    adresa Postgres baze (bez nje radi samo statična stranica)
#   SESSION_SECRET  tajni ključ za potpisivanje prijava (dugačak slučajan niz)
#   ADMIN_USERNAME  korisničko ime čiji su račun i ocjene "Lukine ocjene"
# -----------------------------------------------------------------------------
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080

# -----------------------------------------------------------------------------
# 4. OVISNOSTI
# Prvo kopiramo samo package*.json i instaliramo pakete. Docker taj sloj
# sprema u predmemoriju pa se paketi ne instaliraju ponovno dok se ne promijeni
# popis ovisnosti (promjena stranice ne troši vrijeme na npm).
# `npm ci` instalira točno one verzije iz package-lock.json, a --omit=dev
# preskače razvojne pakete.
# -----------------------------------------------------------------------------
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev && npm cache clean --force

# -----------------------------------------------------------------------------
# 5. KOD I SADRŽAJ STRANICE
# Kopiramo poslužitelj i mapu src/ (HTML, css/, js/, data/, fonts/, media/).
# Sadržaj stranice mijenja se najčešće, pa je zadnji sloj i build je brz.
# -----------------------------------------------------------------------------
COPY server/ ./server/
COPY src/ ./src/

# -----------------------------------------------------------------------------
# 6. SIGURNOST
# Aplikacija ne treba root ovlasti. Korisnik "node" već postoji u slici.
# -----------------------------------------------------------------------------
USER node

# -----------------------------------------------------------------------------
# 7. PORT I PROVJERA ISPRAVNOSTI
# EXPOSE je samo dokumentacija (stvarno mapiranje radi `docker run -p`).
# HEALTHCHECK svakih 30 s traži /healthz; ako poslužitelj ne odgovori, Docker
# kontejner označi kao "unhealthy".
# -----------------------------------------------------------------------------
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1

# -----------------------------------------------------------------------------
# 8. POKRETANJE
# Poslužitelj poslužuje mapu src/ i API na /api/*.
# -----------------------------------------------------------------------------
CMD ["node", "server/index.js"]
