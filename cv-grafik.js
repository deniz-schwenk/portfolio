/* CV-Grafik für den Abschnitt Werdegang.
   1. RECHNEN  – Daten zu Geometrie (aus dem Generator cv_grafik.html; hier dazu: spiegel, pfadZurueck, nachLinks)
   2. AUFBAU   – was zu einer Zeit t zu sehen ist
   3. BÜHNE    – zeichnet ins SVG und koppelt die Zeit ans Scrollen
   Die Daten stehen in index.html im Block <script id="cv-daten">; sie haben dasselbe Format wie im Generator.
   Tests: node --test tests/*.test.mjs */

/* ══════════ 1. RECHNEN ══════════ */
// Reine Rechnung: keine Seite, kein DOM. Winkel in Grad, im Uhrzeigersinn ab der x-Achse (y zeigt nach unten).
// Der Mittelpunkt des unteren Bogens liegt im Ursprung; eingepasst wird erst beim Zeichnen (geo.rahmen).
var CV = {};

CV.MASSE = {
  band: 17,      // Breite des Jahresbands
  luft: 3.8,     // Abstand zwischen Ortskreis und nächster Spur
  luecke: 3,     // Trennlücke zwischen Jahren und zwischen Feldern
  bahn: 2.5,     // Abstand zweier Bahnen derselben Spur
  spuren: [      // Stapel vom Band weg; "vor" ist die Lücke vor der Spur
    { name: 'bildung', breite: 29.5, vor: 2.5 },
    { name: 'station', breite: 34.1, vor: 2.8 },
    { name: 'projekt', breite: 10.8, vor: 3.1 }
  ]
};

// '2004-07' -> 2004.5 (Monatsanfang); mit ende = true das Monatsende
CV.zeit = function (monat, ende) {
  var m = /^(\d{4})-(\d{1,2})$/.exec(String(monat == null ? '' : monat));
  if (!m) return NaN;
  return +m[1] + (+m[2] - 1 + (ende ? 1 : 0)) / 12;
};

// Umkehrung, auf ganze Monate gerundet; mit ende = true der Monat, der bei t endet
CV.monat = function (t, ende) {
  var n = Math.round(t * 12) - (ende ? 1 : 0);
  var jahr = Math.floor(n / 12), m = n - jahr * 12 + 1;
  return jahr + '-' + (m < 10 ? '0' : '') + m;
};

CV.rechne = function (daten, hoechstens) {
  var M = CV.MASSE, RAD = Math.PI / 180, MONAT = 1 / 12;
  var halb = M.band / 2;
  var s = Math.max(1, +daten.massstab || 35);
  var R3 = Math.max(20, +daten.radiusUnten || 150);
  var ri = [+(daten.richtungen || [])[0], +(daten.richtungen || [])[1]].map(function (v) { return isFinite(v) ? v : -90; });

  // ---- Grenzen der Orte: aufsteigend, jeder Ort mindestens einen Monat lang
  var w = daten.wechsel || [];
  var t0 = CV.zeit(daten.beginn); if (!isFinite(t0)) t0 = 2000;
  var t1 = CV.zeit(w[0]); if (!isFinite(t1)) t1 = t0;
  var t2 = CV.zeit(w[1]); if (!isFinite(t2)) t2 = t1;
  var t3 = CV.zeit(daten.ende, true); if (!isFinite(t3)) t3 = t2;
  t1 = Math.max(t1, t0 + MONAT); t2 = Math.max(t2, t1 + MONAT); t3 = Math.max(t3, t2 + MONAT);
  t3 = Math.min(t3, t2 + 350 * RAD * R3 / s);              // der letzte Bogen überlagert sich nie
  if (hoechstens != null) t3 = Math.min(t3, Math.max(t2 + MONAT, hoechstens));
  var T = [t1 - t0, t2 - t1, t3 - t2];

  // ---- Segmente: auf das Band beschnitten, Unzeichenbares fällt weg
  var breiten = {};
  M.spuren.forEach(function (sp) { breiten[sp.name] = sp.breite; });
  var felder = [];
  (daten.segmente || []).forEach(function (sg, i) {
    if (!sg || !(sg.spur in breiten)) return;
    var von = Math.max(CV.zeit(sg.von), t0), bis = Math.min(CV.zeit(sg.bis, true), t3);
    if (!(bis - von > 1e-9)) return;
    felder.push({ index: i, spur: sg.spur, bahn: 0, abstand: 0, breite: breiten[sg.spur], von: von, bis: bis });
  });

  // ---- Stapel: je Spur so viele Bahnen, wie sich Segmente überlappen
  var stapel = {}, d = halb;
  M.spuren.forEach(function (sp) {
    var enden = [];
    felder.filter(function (f) { return f.spur === sp.name; })
      .sort(function (a, b) { return a.von - b.von || a.index - b.index; })
      .forEach(function (f) {
        var k = 0;
        while (k < enden.length && enden[k] > f.von + 1e-9) k++;
        enden[k] = f.bis; f.bahn = k;
      });
    d += sp.vor;
    var mitten = [];
    for (var k = 0; k < Math.max(1, enden.length); k++) {
      if (k > 0) d += M.bahn;
      mitten.push(d + sp.breite / 2);
      d += sp.breite;
    }
    stapel[sp.name] = mitten;
  });
  var aussen = d;                                          // äußere Kante des ganzen Stapels
  felder.forEach(function (f) { f.abstand = stapel[f.spur][f.bahn]; });

  // äußerste belegte Kante zwischen zwei Zeiten; "beruehrt" zählt auch Felder, die an der Grenze enden oder beginnen
  function kante(ta, tb, beruehrt) {
    var e = beruehrt ? 1e-9 : -1e-9, k = halb;
    felder.forEach(function (f) { if (f.von < tb + e && f.bis > ta - e) k = Math.max(k, f.abstand + f.breite / 2); });
    return k;
  }

  // ---- Istanbul: Winkel aus den beiden Richtungen, Radius aus Dauer und Maßstab
  var th2 = (((ri[0] + 180 - ri[1]) % 360) + 360) % 360;
  th2 = Math.min(340, Math.max(20, th2));
  var ri1 = ri[0] + 180 - th2;                             // Richtung Istanbul -> oberer Ort, nach dem Anschlag
  var r2 = s * T[1] / (th2 * RAD);

  // ---- Ortskreise: Fläche entspricht der Dauer
  var k = Math.max(0, (R3 - kante(t2, t3, false) - M.luft) / Math.sqrt(T[2]));
  var platz2 = Math.max(0, r2 - halb - M.luft);
  if (platz2 > 0) k = Math.min(k, platz2 / Math.sqrt(T[1]));
  var kreisR = [k * Math.sqrt(T[0]), Math.min(k * Math.sqrt(T[1]), platz2), k * Math.sqrt(T[2])];

  // ---- oberer Bogen: so eng wie möglich
  var r1 = kreisR[0] + M.luft + kante(t0, t1, true);
  var th1 = s * T[0] / r1 / RAD;
  if (th1 > 350) { th1 = 350; r1 = s * T[0] / (th1 * RAD); }
  var th3 = s * T[2] / R3 / RAD;

  // Das Bandende darf den Feldern um Istanbul nicht zu nahe kommen: sonst wird das Band dort abgeschnitten
  if (hoechstens == null) {
    var rho = R3 + halb, weit = R3 + r2, frei = r2 + kante(t1, t2, true) + M.luecke;
    var cosinus = (rho * rho + weit * weit - frei * frei) / (2 * rho * weit);
    if (cosinus < 1) {
      var erlaubt = 360 - Math.acos(Math.max(-1, cosinus)) / RAD;       // größter Winkel des unteren Bogens
      if (th3 > erlaubt) return CV.rechne(daten, t2 + erlaubt * RAD * R3 / s);
    }
  }

  // spiegel: an der Waagerechten durch den unteren Ort gespiegelt. Das Band dreht andersherum (dir),
  // die Spuren bleiben auf ihrer Seite des Bands (seite): innen um Berlin, außen um Istanbul.
  var sp = daten.spiegel ? -1 : 1;
  function richtung(a) { return [Math.cos(a * RAD), sp * Math.sin(a * RAD)]; }
  var C3 = [0, 0];
  var u = richtung(ri[0]), C2 = [C3[0] + (R3 + r2) * u[0], C3[1] + (R3 + r2) * u[1]];
  var v = richtung(ri1), C1 = [C2[0] + (r2 + r1) * v[0], C2[1] + (r2 + r1) * v[1]];
  var boegen = [
    { c: C1, r: r1, a0: sp * (ri1 + 180 + th1), dir: -sp, seite: -1, t0: t0, t1: t1, w: th1 / T[0] },
    { c: C2, r: r2, a0: sp * ri1, dir: sp, seite: 1, t0: t1, t1: t2, w: th2 / T[1] },
    { c: C3, r: R3, a0: sp * ri[0], dir: -sp, seite: -1, t0: t2, t1: t3, w: th3 / T[2] }
  ];

  // ---- Wege entlang des Bands; "abstand" zählt nach links in Laufrichtung
  function radius(B, abstand) { return Math.max(0, B.r + B.seite * abstand); }
  function auf(B, t, abstand) {
    var a = (B.a0 + B.dir * B.w * (t - B.t0)) * RAD, r = radius(B, abstand);
    return [B.c[0] + r * Math.cos(a), B.c[1] + r * Math.sin(a)];
  }
  function stuecke(ta, tb) {
    var liste = [];
    boegen.forEach(function (B) {
      var a = Math.max(ta, B.t0), b = Math.min(tb, B.t1);
      if (b - a > 1e-9) liste.push({ B: B, a: a, b: b });
    });
    return liste;
  }
  function z(n) { return (Math.round(n * 100) / 100).toString(); }
  function bogenZu(st, abstand, rueckwaerts) {
    var p = auf(st.B, rueckwaerts ? st.a : st.b, abstand), r = radius(st.B, abstand);
    var gross = st.B.w * (st.b - st.a) > 180 ? 1 : 0;
    var dreh = (st.B.dir > 0) !== !!rueckwaerts ? 1 : 0;
    return 'A' + z(r) + ' ' + z(r) + ' 0 ' + gross + ' ' + dreh + ' ' + z(p[0]) + ' ' + z(p[1]);
  }
  function klemme(t) { return Math.min(t3, Math.max(t0, t)); }
  function punkt(t, abstand) {
    t = klemme(t);
    return auf(t < t1 ? boegen[0] : t < t2 ? boegen[1] : boegen[2], t, abstand || 0);
  }
  function pfad(ta, tb, abstand) {
    var st = stuecke(klemme(ta), klemme(tb));
    if (!st.length) return '';
    var p = auf(st[0].B, st[0].a, abstand);
    return 'M' + z(p[0]) + ' ' + z(p[1]) + st.map(function (x) { return bogenZu(x, abstand, false); }).join('');
  }
  // derselbe Weg rückwärts: für Schrift, die sonst auf dem Kopf stünde
  function pfadZurueck(ta, tb, abstand) {
    var st = stuecke(klemme(ta), klemme(tb));
    if (!st.length) return '';
    var p = auf(st[st.length - 1].B, st[st.length - 1].b, abstand);
    return 'M' + z(p[0]) + ' ' + z(p[1]) + st.slice().reverse().map(function (x) { return bogenZu(x, abstand, true); }).join('');
  }
  // läuft das Band in der Mitte zwischen ta und tb nach links?
  function nachLinks(ta, tb, abstand) {
    var m = (klemme(ta) + klemme(tb)) / 2;
    return punkt(m + 1e-4, abstand)[0] - punkt(m - 1e-4, abstand)[0] < -1e-9;
  }
  function flaeche(ta, tb, abstand, breite) {
    var st = stuecke(klemme(ta), klemme(tb));
    if (!st.length) return '';
    var innen = abstand - breite / 2, weit = abstand + breite / 2;
    var q = auf(st[st.length - 1].B, st[st.length - 1].b, weit);
    return pfad(ta, tb, innen) + 'L' + z(q[0]) + ' ' + z(q[1]) +
      st.slice().reverse().map(function (x) { return bogenZu(x, weit, true); }).join('') + 'Z';
  }
  function laenge(ta, tb, abstand) {
    return stuecke(klemme(ta), klemme(tb)).reduce(function (sum, x) {
      return sum + x.B.w * RAD * (x.b - x.a) * radius(x.B, abstand);
    }, 0);
  }
  // pt je Jahr auf einer Spur zur Zeit t
  function tempo(t, abstand) {
    t = klemme(t);
    var B = t < t1 ? boegen[0] : t < t2 ? boegen[1] : boegen[2];
    return B.w * RAD * radius(B, abstand);
  }
  // Zeit zu einem Punkt; mit "abstand" wird der Bogen gewählt, dessen Spur am nächsten liegt
  function zeitBei(x, y, abstand) {
    var beste = null;
    boegen.forEach(function (B) {
      var dx = x - B.c[0], dy = y - B.c[1], rho = Math.hypot(dx, dy);
      var weite = B.w * (B.t1 - B.t0);
      var delta = ((B.dir * (Math.atan2(dy, dx) / RAD - B.a0)) % 360 + 360) % 360, daneben = 0;
      if (delta > weite) {
        if (delta - weite < 360 - delta) { daneben = delta - weite; delta = weite; }
        else { daneben = 360 - delta; delta = 0; }
      }
      var ab = B.seite * (rho - B.r);
      var kosten = daneben * RAD * rho + (abstand == null
        ? Math.max(0, -halb - ab, ab - aussen)
        : Math.abs(ab - abstand));
      if (!beste || kosten < beste.kosten) beste = { kosten: kosten, t: B.t0 + delta / B.w };
    });
    return beste.t;
  }

  // ---- Rahmen um alles Sichtbare
  var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  function nimm(p, r) {
    x0 = Math.min(x0, p[0] - r); y0 = Math.min(y0, p[1] - r); x1 = Math.max(x1, p[0] + r); y1 = Math.max(y1, p[1] + r);
  }
  boegen.forEach(function (B, i) {
    nimm(B.c, kreisR[i]);
    var rand = Math.max(halb, kante(B.t0, B.t1, true));
    for (var n = 0; n <= 180; n++) {
      var t = B.t0 + (B.t1 - B.t0) * n / 180;
      nimm(auf(B, t, -halb), 0); nimm(auf(B, t, rand), 0);
    }
  });

  var jahre = [];
  for (var j = Math.floor(t0 + 1e-9); j < t3 - 1e-9; j++) {
    jahre.push({ jahr: j, von: Math.max(j, t0), bis: Math.min(j + 1, t3), offen: j >= +daten.offenAb });
  }
  var orte = daten.orte || [];
  return {
    boegen: boegen,
    grenzen: [t0, t1, t2, t3],
    kreise: boegen.map(function (B, i) { return { c: B.c, r: kreisR[i], name: (orte[i] || {}).name || '' }; }),
    stapel: stapel, aussen: aussen, jahre: jahre, felder: felder, rahmen: [x0, y0, x1, y1],
    punkt: punkt, pfad: pfad, pfadZurueck: pfadZurueck, nachLinks: nachLinks,
    flaeche: flaeche, laenge: laenge, tempo: tempo, zeitBei: zeitBei
  };
};

/* ══════════ 2. AUFBAU: der Zustand der Grafik zu einer Zeit t (rein, ohne Seite) ══════════ */

CV.weich = function (a, b, x) {                 // weiche Stufe von 0 (bei a) nach 1 (bei b)
  if (b <= a) return x >= b ? 1 : 0;
  x = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
CV.plopp = function (x) {                       // 0 → 1 mit leichtem Überschwingen
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  var c = 1.70158, y = x - 1;
  return 1 + (c + 1) * y * y * y + c * y * y;
};
CV.VORLAUF = 0.6;                               // Jahre: so früh vor seinem Bogen erscheint ein Ortskreis
CV.PLOPP = 0.5;                                 // Jahre: so lange dauert sein Erscheinen

// Was zur Zeit t zu sehen ist: jedes Jahr und jedes Feld wächst entlang des Bands bis t.
CV.aufbau = function (geo, t, daten) {
  var M = CV.MASSE, g = geo.grenzen, jetzt = Math.min(g[3], Math.max(g[0], t));

  // sichtbarer Teil einer Fläche; an beiden Enden bleibt die halbe Trennlücke frei
  function stueck(von, bis, abstand, breite) {
    var a = von + M.luecke / 2 / Math.max(1e-6, geo.tempo(von + 1e-6, abstand));
    var b = bis - M.luecke / 2 / Math.max(1e-6, geo.tempo(bis - 1e-6, abstand));
    if (b <= a) { a = von; b = bis; }
    var bisJetzt = Math.min(b, t);
    return {
      d: bisJetzt - a > 1e-4 ? geo.flaeche(a, bisJetzt, abstand, breite) : '',
      anteil: Math.min(1, Math.max(0, (t - a) / (b - a)))
    };
  }

  var jahre = geo.jahre.map(function (j) {
    var s = stueck(j.von, j.bis, 0, M.band);
    return { jahr: j.jahr, offen: j.offen, d: s.d, anteil: s.anteil, text: CV.weich(0.55, 0.9, s.anteil) };
  });

  var felder = geo.felder.map(function (f) {
    var s = stueck(f.von, f.bis, f.abstand, f.breite);
    // Der Name steht mittig im Feld: er kommt, sobald das Feld über sein hinteres Ende hinaus gezeichnet ist
    var name = String((daten.segmente[f.index] || {}).text || '');
    var lang = Math.max(1, geo.laenge(f.von, f.bis, f.abstand));
    var ab = Math.min(0.94, 0.5 + (name.length * 5.6 / 2 + 4) / lang);
    return { index: f.index, spur: f.spur, d: s.d, anteil: s.anteil, text: CV.weich(ab, Math.min(1, ab + 0.06), s.anteil) };
  });

  var kreise = geo.kreise.map(function (k, i) {
    var x = (t - (geo.boegen[i].t0 - CV.VORLAUF)) / CV.PLOPP;
    return { index: i, massstab: CV.plopp(x), name: CV.weich(0.6, 1, x) };
  });

  var aktiv = geo.felder.filter(function (f) { return t >= g[0] - 1e-9 && f.von <= jetzt + 1e-9 && jetzt < f.bis - 1e-9; })
    .sort(function (a, b) { return a.von - b.von || a.index - b.index; })
    .map(function (f) { return f.index; });

  return {
    jahre: jahre, felder: felder, kreise: kreise, aktiv: aktiv,
    kopf: t >= g[0] - 1e-9 ? geo.punkt(jetzt, 0) : null,
    jahr: Math.min(geo.jahre[geo.jahre.length - 1].jahr, Math.floor(jetzt + 1e-9)),
    ort: jetzt < g[1] ? 0 : jetzt < g[2] ? 1 : 2
  };
};

/* ── Einpassen neben der Legende (liegende Fassung) ── */

// Punkte auf dem Rand alles Sichtbaren: Band, Felder, Ortskreise
CV.umriss = function (geo) {
  var g = geo.grenzen, halb = CV.MASSE.band / 2, punkte = [];
  function entlang(von, bis, abstand, n) {
    for (var i = 0; i <= n; i++) punkte.push(geo.punkt(von + (bis - von) * i / n, abstand));
  }
  entlang(g[0], g[3], -halb, 240); entlang(g[0], g[3], halb, 240);
  geo.felder.forEach(function (f) {
    var n = Math.max(4, Math.ceil((f.bis - f.von) * 12));
    entlang(f.von, f.bis, f.abstand - f.breite / 2, n); entlang(f.von, f.bis, f.abstand + f.breite / 2, n);
  });
  geo.kreise.forEach(function (k) {
    for (var i = 0; i < 36; i++) punkte.push([k.c[0] + k.r * Math.cos(i * Math.PI / 18), k.c[1] + k.r * Math.sin(i * Math.PI / 18)]);
  });
  return punkte;
};

// Das Bild (kasten = [x0, y0, x1, y1]) steht unten in breite × hoehe und lässt die Ecke oben links (frei = [breite, hoehe] in px) leer.
// Ergebnis: { m: größter Maßstab in px je Einheit, x: linker Rand in px }; das Bild steht so mittig, wie die Ecke es zulässt.
CV.passe = function (punkte, kasten, breite, hoehe, frei) {
  var bw = kasten[2] - kasten[0], bh = kasten[3] - kasten[1], i, mitte;
  function geht(m, x) {                                            // liegt bei Maßstab m und linkem Rand x kein Punkt in der Ecke?
    return punkte.every(function (p) {
      return x + (p[0] - kasten[0]) * m >= frei[0] || hoehe - (kasten[3] - p[1]) * m >= frei[1];
    });
  }
  // ganz rechts ist am meisten Platz: dort den größten Maßstab suchen
  var hoch = Math.min(breite / bw, hoehe / bh), tief = hoch * 0.3;
  if (geht(hoch, breite - bw * hoch)) tief = hoch;
  else for (i = 0; i < 30; i++) { mitte = (hoch + tief) / 2; if (geht(mitte, breite - bw * mitte)) tief = mitte; else hoch = mitte; }
  var m = tief;
  // dann so weit zur Mitte rücken, wie die Ecke frei bleibt
  var rechts = breite - bw * m, links = rechts / 2;
  if (!geht(m, links)) {
    for (i = 0; i < 30; i++) { mitte = (links + rechts) / 2; if (geht(m, mitte)) rechts = mitte; else links = mitte; }
    links = rechts;
  }
  return { m: m, x: links };
};


/* ══════════ 3. BÜHNE: zeichnet die Grafik und baut sie beim Scrollen auf ══════════ */

if (typeof document !== 'undefined') (function () {
  var NS = 'http://www.w3.org/2000/svg';
  var WORTE = {
    de: { bildung: 'Bildung', station: 'Station', projekt: 'Projekt', heute: 'heute' },
    en: { bildung: 'Education', station: 'Position', projekt: 'Venture', heute: 'today' }
  };
  function el(name, attribute, eltern) {
    var e = document.createElementNS(NS, name);
    for (var k in attribute) if (attribute[k] != null) e.setAttribute(k, attribute[k]);
    if (eltern) eltern.appendChild(e);
    return e;
  }
  function klemme(x) { return Math.min(1, Math.max(0, x)); }

  function starte() {
    var buehne = document.querySelector('[data-cv]'), block = document.getElementById('cv-daten');
    if (!buehne || !block) return;
    var fest = buehne.querySelector('.cv-fest'), svg = buehne.querySelector('svg'), legendenKasten = buehne.querySelector('.cv-legende');
    var zahl = buehne.querySelector('.cv-zahl'), ortText = buehne.querySelector('.cv-ort'), liste = buehne.querySelector('.cv-liste');
    var grund = JSON.parse(block.textContent);
    var ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // breite Fenster bekommen die liegende Fassung: dieselben Daten, überschrieben mit grund.liegend
    var breit = matchMedia('(min-width: 901px) and (min-aspect-ratio: 1/1)');
    function sollLiegen() { return !!(grund.liegend && breit.matches); }

    var liegend = null, daten, geo, kasten, umriss, jahre, felder, kreise, kopf, tBeginn, tEnde;
    var gezeigt = { jahr: null, ort: null, aktiv: null, sprache: null }, zeilen = {};

    // ---- aufbauen: je Jahr und Feld eine Fläche und ein Text, je Ort ein Kreis, dazu der Laufpunkt
    function baue() {
      liegend = sollLiegen();
      daten = {};
      var k;
      for (k in grund) daten[k] = grund[k];
      if (liegend) for (k in grund.liegend) daten[k] = grund.liegend[k];
      geo = CV.rechne(daten);
      buehne.classList.toggle('cv-liegend', liegend && !ruhig);
      tBeginn = geo.grenzen[0]; tEnde = geo.grenzen[3] + 0.05;

      [].slice.call(svg.children).forEach(function (e) { if (e.nodeName.toLowerCase() !== 'title') svg.removeChild(e); });
      var r = geo.rahmen;
      kasten = [r[0] - 8, r[1] - 8, r[2] + 8, r[3] + 8];
      umriss = CV.umriss(geo);
      svg.setAttribute('viewBox', [kasten[0], kasten[1], kasten[2] - kasten[0], kasten[3] - kasten[1]].map(function (n) { return n.toFixed(1); }).join(' '));
      var wege = el('defs', {}, svg), gBand = el('g', {}, svg), gFelder = el('g', {}, svg), gKreise = el('g', {}, svg), gText = el('g', {}, svg);
      var nr = 0;
      function schrift(text, klasse, von, bis, abstand) {
        if (!text) return null;
        var id = 'cv-weg' + (++nr);
        // lesbar: wo das Band nach links läuft, steht die Schrift auf dem umgekehrten Weg und damit nicht auf dem Kopf
        var d = daten.lesbar && geo.nachLinks(von, bis, abstand) ? geo.pfadZurueck(von, bis, abstand) : geo.pfad(von, bis, abstand);
        el('path', { id: id, d: d }, wege);
        var t = el('text', { 'class': klasse, dy: '0.35em' }, gText);
        el('textPath', { href: '#' + id, startOffset: '50%' }, t).textContent = text;
        t.style.opacity = 0;
        return t;
      }
      jahre = geo.jahre.map(function (j) {
        return {
          form: el('path', { 'class': j.offen ? 'cv-offen' : 'cv-band' }, gBand),
          text: geo.laenge(j.von, j.bis, 0) > 18 ? schrift(String(j.jahr), 'cv-t-jahr' + (j.offen ? ' cv-auf-papier' : ''), j.von, j.bis, 0) : null
        };
      });
      felder = geo.felder.map(function (f) {
        var name = String(daten.segmente[f.index].text || '').trim();
        return {
          feld: f, name: name,
          form: el('path', { 'class': 'cv-' + f.spur }, gFelder),
          text: schrift(name, 'cv-t-feld cv-t-' + f.spur, f.von, f.bis, f.abstand)
        };
      });
      kreise = geo.kreise.map(function (k) {
        var c = el('circle', { 'class': 'cv-kreis', cx: k.c[0].toFixed(2), cy: k.c[1].toFixed(2), r: 0 }, gKreise);
        var t = k.name ? el('text', { 'class': 'cv-t-ort', x: k.c[0].toFixed(2), y: k.c[1].toFixed(2), dy: '0.27em' }, gText) : null;
        if (t) { t.textContent = k.name; t.style.opacity = 0; }
        return { kreis: k, form: c, text: t };
      });
      kopf = el('g', { 'class': 'cv-kopf' }, svg);
      el('circle', { 'class': 'cv-puls', r: 5 }, kopf);
      el('circle', { 'class': 'cv-punkt', r: 4.2 }, kopf);

      // so viele Zeilen braucht die Legende höchstens zugleich
      var meiste = 1;
      geo.felder.forEach(function (f) {
        meiste = Math.max(meiste, geo.felder.filter(function (x) { return x.von <= f.von + 1e-9 && f.von < x.bis - 1e-9; }).length);
      });
      buehne.style.setProperty('--cv-zeilen', meiste);
      gezeigt.ort = null;
    }

    // zu lange Namen werden erst kleiner, dann kürzer (wie im Generator); braucht die geladene Schrift
    function passeTexteEin() {
      felder.forEach(function (x) {
        if (!x.text) return;
        var tp = x.text.firstChild, name = x.name, platz = geo.laenge(x.feld.von, x.feld.bis, x.feld.abstand) - 6;
        x.text.style.fontSize = ''; tp.textContent = name;
        var lang = x.text.getComputedTextLength();
        if (lang <= platz) return;
        x.text.style.fontSize = Math.max(5, Math.floor(74 * platz / Math.max(1, lang)) / 10) + 'px';
        while (name.length > 0 && x.text.getComputedTextLength() > platz) { name = name.slice(0, -1); tp.textContent = name; }
      });
      kreise.forEach(function (x) {
        if (!x.text) return;
        var name = x.kreis.name, platz = 2 * x.kreis.r - 6;
        x.text.style.fontSize = ''; x.text.textContent = name;
        var lang = x.text.getComputedTextLength();
        if (lang <= platz) return;
        x.text.style.fontSize = Math.max(5, Math.floor(135 * platz / Math.max(1, lang)) / 10) + 'px';
        while (name.length > 0 && x.text.getComputedTextLength() > platz) { name = name.slice(0, -1); x.text.textContent = name; }
      });
    }

    // ---- Zustand zeigen; geschrieben wird nur, was sich geändert hat
    function setze(e, name, wert) { if (e && e.getAttribute(name) !== wert) e.setAttribute(name, wert); }
    function deck(e, wert) { if (!e) return; wert = (Math.round(wert * 100) / 100).toString(); if (e.style.opacity !== wert) e.style.opacity = wert; }
    function spanne(sg) { return sg.von.slice(0, 4) === sg.bis.slice(0, 4) ? sg.von.slice(0, 4) : sg.von.slice(0, 4) + ' — ' + sg.bis.slice(0, 4); }
    function legende(z) {
      var sprache = document.documentElement.lang === 'en' ? 'en' : 'de', worte = WORTE[sprache];
      if (gezeigt.jahr !== z.jahr) { gezeigt.jahr = z.jahr; zahl.textContent = z.jahr; }
      if (gezeigt.ort !== z.ort) { gezeigt.ort = z.ort; ortText.textContent = geo.kreise[z.ort].name; }
      var schluessel = z.aktiv.join(',');
      if (gezeigt.aktiv === schluessel && gezeigt.sprache === sprache) return;
      if (gezeigt.sprache !== sprache) { liste.textContent = ''; zeilen = {}; }
      gezeigt.aktiv = schluessel; gezeigt.sprache = sprache;
      Object.keys(zeilen).forEach(function (i) { if (z.aktiv.indexOf(+i) < 0) { liste.removeChild(zeilen[i]); delete zeilen[i]; } });
      z.aktiv.forEach(function (i) {
        if (zeilen[i]) return;
        var sg = daten.segmente[i], li = document.createElement('li');
        li.className = 'cv-zeile cv-z-' + sg.spur;
        [['cd cv-art', worte[sg.spur]], ['cv-name xp', sg.name || sg.text], ['cd cv-zeit', spanne(sg)]].forEach(function (x) {
          var s = document.createElement('span'); s.className = x[0]; s.textContent = x[1]; li.appendChild(s);
        });
        zeilen[i] = li; liste.appendChild(li);
      });
    }
    function zeige(t) {
      var z = CV.aufbau(geo, t, daten);
      z.jahre.forEach(function (j, i) { setze(jahre[i].form, 'd', j.d); deck(jahre[i].text, j.text); });
      z.felder.forEach(function (f, i) { setze(felder[i].form, 'd', f.d); deck(felder[i].text, f.text); });
      z.kreise.forEach(function (k, i) { setze(kreise[i].form, 'r', (kreise[i].kreis.r * k.massstab).toFixed(2)); deck(kreise[i].text, k.name); });
      if (z.kopf) setze(kopf, 'transform', 'translate(' + z.kopf[0].toFixed(2) + ' ' + z.kopf[1].toFixed(2) + ')');
      deck(kopf, z.kopf && t < geo.grenzen[3] ? 1 : 0);
      legende(z);
    }

    // ---- Scrollen: der Weg durch die Bühne wird zur Zeit auf dem Band
    // p läuft von -1 (die Bühne kommt gerade ins Bild) über 0 (sie bleibt stehen) bis 1 (sie wird losgelassen)
    function zeitBei(p) {
      if (p < 0) return tBeginn + (CV.VORLAUF + 0.05) * p;          // Anlauf: der erste Ortskreis erscheint, während die Bühne hereinkommt
      return tBeginn + klemme(p / 0.9) * (tEnde - tBeginn);          // im letzten Zehntel steht das fertige Bild
    }
    function fortschritt() {
      // gemessen an der Bühne selbst; das festgehaltene Element wandert mit und taugt nicht als Maß
      var b = buehne.getBoundingClientRect(), weg = b.height - fest.offsetHeight;
      if (weg <= 0) return 1;
      if (b.top <= oben) return Math.min(1, (oben - b.top) / weg);
      return -Math.min(1, (b.top - oben) / (innerHeight * 0.6));
    }
    var ziel = 0, ist = 0, bild = 0, sichtbar = true, oben = 0;
    function jetzt() { return ruhig ? tEnde : zeitBei(ist); }
    function schritt() {
      bild = 0;
      ist += (ziel - ist) * 0.16;                                   // weich nachziehen statt hart am Scrollrad hängen
      if (Math.abs(ziel - ist) < 0.0004) ist = ziel;
      zeige(zeitBei(ist));
      if (ist !== ziel) bild = requestAnimationFrame(schritt);
    }
    function beimScrollen() {
      if (ruhig || !sichtbar) return;
      ziel = fortschritt();
      if (!bild && ziel !== ist) bild = requestAnimationFrame(schritt);
    }

    // ---- Maße: wo die Bühne stehen bleibt und, liegend, wie groß das Bild neben der Legende sein darf
    function ordne() {
      if (liegend !== sollLiegen()) { baue(); passeTexteEin(); zeige(jetzt()); }
      if (!ruhig) {
        var leiste = document.querySelector('header.top');
        oben = leiste ? leiste.offsetHeight : 0;                     // so weit unter dem Fensterrand bleibt die Bühne stehen
        buehne.style.setProperty('--cv-oben', oben + 'px');
      }
      if (liegend && !ruhig) {
        var rand = parseFloat(getComputedStyle(fest).paddingTop) || 0;
        var sitz = CV.passe(umriss, kasten, fest.clientWidth, fest.clientHeight - 2 * rand,
          [legendenKasten.offsetWidth + 18, legendenKasten.offsetHeight + 14]);
        svg.style.width = ((kasten[2] - kasten[0]) * sitz.m).toFixed(1) + 'px';
        svg.style.height = ((kasten[3] - kasten[1]) * sitz.m).toFixed(1) + 'px';
        svg.style.left = sitz.x.toFixed(1) + 'px';
      } else {
        svg.style.width = svg.style.height = svg.style.left = '';
      }
    }

    baue();
    if (ruhig) buehne.classList.add('cv-ruhig');                    // weniger Bewegung gewünscht: fertiges Bild, kein Festhalten
    ordne();
    if (!ruhig) ist = ziel = fortschritt();
    zeige(jetzt());
    addEventListener('scroll', beimScrollen, { passive: true });
    addEventListener('resize', function () { ordne(); beimScrollen(); });
    if (!ruhig && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { sichtbar = es[0].isIntersecting; if (sichtbar) beimScrollen(); }, { rootMargin: '20% 0px' }).observe(buehne);
    }
    document.addEventListener('langchange', function () { gezeigt.aktiv = null; zeige(jetzt()); });
    function nachSchrift() { passeTexteEin(); ordne(); }             // die Legende ist mit der geladenen Schrift anders breit
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(nachSchrift); else nachSchrift();
    buehne.classList.add('cv-bereit');
    CV.buehne = { zeige: zeige, zeitBei: zeitBei, geo: function () { return geo; }, liegend: function () { return liegend; } };   // zum Prüfen von außen
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', starte); else starte();
})();
