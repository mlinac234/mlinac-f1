/* Galerija: Sebastian Vettel. Samostalna skripta, ne ovisi o app.js osim o izborniku #vozac. */
(function () {
  var F = [
    ['v01', 'Ferrari', 'Ferrari SF90'],
    ['v03', 'Ferrari', 'Ferrari'],
    ['v04', 'Ferrari', 'Ferrari'],
    ['v08', 'Ferrari', 'Podij, Bahrein 2018.'],
    ['v10', 'Ferrari', 'Ferrari uz Mercedes'],
    ['v13', 'Ferrari', 'Ferrari'],
    ['v05', 'Red Bull', 'Red Bull'],
    ['v06', 'Red Bull', 'Red Bull po kiši'],
    ['v07', 'Red Bull', 'Slavlje na podiju'],
    ['v09', 'Red Bull', 'Red Bull uz Mercedes'],
    ['v11', 'Red Bull', 'Red Bull'],
    ['v14', 'Red Bull', 'Red Bull'],
    ['v02', 'Aston Martin', 'Aston Martin'],
    ['v12', 'Aston Martin', 'Aston Martin']
  ];
  var teams = ['Sve', 'Red Bull', 'Ferrari', 'Aston Martin'];
  var gal = document.getElementById('gal'), bar = document.getElementById('gteam');
  if (!gal) return;
  var cur = 'Sve';

  function draw() {
    gal.textContent = '';
    F.forEach(function (f) {
      if (cur !== 'Sve' && f[1] !== cur) return;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'gph';
      var im = document.createElement('img');
      im.src = 'media/vettel/' + f[0] + '.jpg'; im.loading = 'lazy'; im.decoding = 'async';
      im.alt = 'Sebastian Vettel, ' + f[2];
      var c = document.createElement('span'); c.textContent = f[2];
      b.appendChild(im); b.appendChild(c);
      b.addEventListener('click', function () {
        var lb = document.getElementById('lb'), li = document.getElementById('lbi');
        li.src = im.src; li.alt = im.alt;
        if (lb.showModal) lb.showModal(); else lb.setAttribute('open', '');
      });
      gal.appendChild(b);
    });
  }
  teams.forEach(function (t) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = t; b.setAttribute('aria-pressed', t === cur);
    b.addEventListener('click', function () {
      cur = t;
      Array.prototype.forEach.call(bar.children, function (x) { x.setAttribute('aria-pressed', x === b); });
      draw();
    });
    bar.appendChild(b);
  });
  draw();

  var lb = document.getElementById('lb');
  function close() { if (lb.close) lb.close(); else lb.removeAttribute('open'); }
  document.getElementById('lbx').addEventListener('click', close);
  lb.addEventListener('click', function (e) { if (e.target === lb) close(); });

})();
