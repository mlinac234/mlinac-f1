/* Stranica prijave: prijava, registracija i odjava preko API-ja poslužitelja. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var registracija = false;

  function api(method, url, body) {
    return fetch(url, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; });
    });
  }

  function prikazi(user) {
    $('gost').hidden = !!user;
    $('clan').hidden = !user;
    $('ph').textContent = user ? 'Moj račun' : (registracija ? 'Registracija' : 'Prijava');
    $('pp').hidden = !!user;
    if (user) { $('an').textContent = user.username; $('aadm').hidden = !user.admin; }
  }

  function nacin(reg) {
    registracija = reg;
    $('t-prijava').setAttribute('aria-pressed', String(!reg));
    $('t-reg').setAttribute('aria-pressed', String(reg));
    $('asub').textContent = reg ? 'Registriraj se' : 'Prijavi se';
    $('ap').autocomplete = reg ? 'new-password' : 'current-password';
    $('au-h').hidden = $('ap-h').hidden = !reg;
    $('aerr').textContent = '';
    $('ph').textContent = reg ? 'Registracija' : 'Prijava';
  }

  $('t-prijava').addEventListener('click', function () { nacin(false); });
  $('t-reg').addEventListener('click', function () { nacin(true); });

  $('aform').addEventListener('submit', function (e) {
    e.preventDefault();
    var u = $('au').value.trim(), p = $('ap').value;
    $('aerr').textContent = '';
    if (!u || !p) { $('aerr').textContent = 'Upiši korisničko ime i lozinku.'; return; }
    $('asub').disabled = true;
    api('POST', registracija ? '/api/register' : '/api/login', { username: u, password: p }).then(function (r) {
      $('asub').disabled = false;
      if (!r.ok) { $('aerr').textContent = r.j.error || 'Nešto je pošlo po zlu. Pokušaj opet.'; return; }
      $('ap').value = '';
      location.href = 'utrke.html';
    }).catch(function () { $('asub').disabled = false; $('aerr').textContent = 'Poslužitelj se ne javlja. Pokušaj opet za koji trenutak.'; });
  });

  $('aout').addEventListener('click', function () {
    api('POST', '/api/logout', {}).then(function () { location.href = 'index.html'; });
  });

  // Početno stanje: radi li baza i je li korisnik već prijavljen
  api('GET', '/api/status').then(function (s) {
    if (!s.ok || !s.j.db) { $('anodb').hidden = false; return null; }
    return api('GET', '/api/me').then(function (m) { prikazi(m.j.user || null); });
  }).catch(function () { $('anodb').hidden = false; });
})();
