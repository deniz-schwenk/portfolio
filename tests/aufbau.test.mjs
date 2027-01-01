// Prüft die reine Aufbau-Logik der CV-Grafik: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const wurzel = fileURLToPath(new URL('..', import.meta.url));
function lade() {
  const CV = vm.runInNewContext(readFileSync(wurzel + 'cv-grafik.js', 'utf8') + '\n;CV', {});
  const html = readFileSync(wurzel + 'index.html', 'utf8');
  const m = html.match(/<script type="application\/json" id="cv-daten">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('Datenblock #cv-daten fehlt in index.html');
  const daten = JSON.parse(m[1]);
  const geo = CV.rechne(daten);
  return { CV, daten, geo, bei: (t) => CV.aufbau(geo, t, daten) };
}
const jahr = (z, j) => [...z.jahre].find((x) => x.jahr === j);
const feld = (z, i) => [...z.felder].find((x) => x.index === i);

test('vorher: vor dem Beginn ist nichts gezeichnet', () => {
  const { bei, geo } = lade();
  const z = bei(geo.grenzen[0] - 1);
  assert.ok([...z.jahre].every((j) => j.d === '' && j.anteil === 0));
  assert.ok([...z.felder].every((f) => f.d === '' && f.anteil === 0 && f.text === 0));
  assert.ok([...z.kreise].every((k) => k.massstab === 0));
  assert.equal(z.kopf, null);
  assert.equal(z.aktiv.length, 0, 'vor dem Beginn läuft noch nichts');
});

test('nachher: am Ende steht alles vollständig da', () => {
  const { bei, geo } = lade();
  const z = bei(geo.grenzen[3] + 1);
  assert.equal(z.jahre.length, 27);
  assert.equal(z.felder.length, 10);
  assert.ok([...z.jahre].every((j) => j.anteil === 1 && j.text === 1 && /^M.*Z$/.test(j.d)));
  assert.ok([...z.felder].every((f) => f.anteil === 1 && f.text === 1 && /^M.*Z$/.test(f.d)));
  assert.ok([...z.kreise].every((k) => k.massstab === 1 && k.name === 1));
  assert.ok(!/NaN/.test(JSON.stringify(z)));
});

test('mittenImJahr: vergangene Jahre sind fertig, das laufende wächst, künftige fehlen', () => {
  const { bei, geo } = lade();
  const z = bei(2010.5);
  assert.equal(jahr(z, 2009).anteil, 1);
  assert.ok(jahr(z, 2010).anteil > 0.4 && jahr(z, 2010).anteil < 0.6, String(jahr(z, 2010).anteil));
  assert.equal(jahr(z, 2011).anteil, 0);
  assert.equal(jahr(z, 2011).d, '');
  assert.equal(z.jahr, 2010);
  assert.equal(z.ort, 2);
  const p = geo.punkt(2010.5, 0);
  assert.ok(Math.hypot(z.kopf[0] - p[0], z.kopf[1] - p[1]) < 1e-6);
});

test('feldWaechst: ein Feld wächst mit, sein Name kommt erst, wenn Platz dafür gezeichnet ist', () => {
  const { bei } = lade();
  assert.equal(feld(bei(2010.9), 7).d, '');
  const frueh = feld(bei(2012), 7), spaet = feld(bei(2023), 7);
  assert.ok(frueh.anteil > 0 && frueh.anteil < 0.2 && frueh.d !== '');
  assert.equal(frueh.text, 0);
  assert.equal(spaet.text, 1);
  assert.ok(spaet.anteil > frueh.anteil && spaet.d !== frueh.d);
});

test('kreisePloppen: ein Ortskreis erscheint kurz vor seinem Bogen und schwingt leicht über', () => {
  const { bei } = lade();
  assert.equal(bei(2003.9).kreise[1].massstab, 0);
  const werte = [];
  for (let t = 2004.05; t <= 2004.8; t += 0.01) werte.push(bei(t).kreise[1].massstab);
  assert.ok(Math.max(...werte) > 1 && Math.max(...werte) < 1.15, `Spitze ${Math.max(...werte)}`);
  assert.equal(bei(2004.8).kreise[1].massstab, 1);
  assert.ok(bei(2000.5).kreise[0].massstab > 0, 'der erste Kreis kommt schon im Vorlauf');
});

test('stetig: über den Ortswechsel wächst das Jahr 2004 ohne Sprung und ohne NaN', () => {
  const { bei } = lade();
  let vorher = jahr(bei(2004.29), 2004).anteil;
  for (let t = 2004.3; t <= 2004.7; t += 0.01) {
    const j = jahr(bei(t), 2004);
    assert.ok(j.anteil >= vorher && j.anteil - vorher < 0.03, `Sprung bei ${t}`);
    assert.ok(j.d && !/NaN/.test(j.d));
    vorher = j.anteil;
  }
});

test('aktivUndOrt: laufende Segmente und der Ort zur Zeit t', () => {
  const { bei } = lade();
  assert.deepEqual([...bei(2024.5).aktiv], [7, 8]);
  assert.deepEqual([...bei(2015.5).aktiv], [7, 1]);   // in der Reihenfolge, in der sie begonnen haben
  assert.equal(bei(2003).ort, 0);
  assert.equal(bei(2006).ort, 1);
  assert.equal(bei(2040).jahr, 2027);
});

test('2026: Independent Wire läuft als IW, das Jahr ist gefüllt, erst 2027 ist offen', () => {
  const { bei, daten, geo } = lade();
  assert.deepEqual([...bei(2026.5).aktiv], [9]);
  assert.equal(daten.segmente[9].text, 'IW');
  assert.equal(daten.segmente[9].name, 'Independent Wire');
  const z = bei(geo.grenzen[3] + 1);
  assert.equal(jahr(z, 2026).offen, false);
  assert.equal(jahr(z, 2027).offen, true);
});

/* ── liegende Fassung für breite Fenster: dieselben Daten, überschrieben mit daten.liegend ── */
function ladeLiegend() {
  const x = lade();
  assert.ok(x.daten.liegend, 'der Datenblock braucht den Abschnitt "liegend"');
  const daten = { ...x.daten, ...x.daten.liegend };
  const geo = x.CV.rechne(daten);
  return { CV: x.CV, daten, geo, grund: x.daten };
}
const nah = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

test('liegend: die Orte liegen von links nach rechts auf einer Linie, das Bild ist breiter als hoch', () => {
  const { geo } = ladeLiegend();
  const c = [...geo.kreise].map((k) => [...k.c]);
  assert.ok(c[0][0] < c[1][0] && c[1][0] < c[2][0], 'oberes Berlin links, Istanbul in der Mitte, unteres Berlin rechts');
  assert.ok(c.every((p) => nah(p[1], c[2][1])), 'alle Mittelpunkte auf einer Höhe');
  const r = [...geo.rahmen];
  assert.ok(r[2] - r[0] > 1.4 * (r[3] - r[1]));
  // das lange Band um das untere Berlin beginnt oben: dort steht die Schrift aufrecht
  assert.ok(geo.punkt(2013, 0)[1] < c[2][1]);
});

test('gespiegelt: dieselbe Gestalt, an der Achse gespiegelt, Spuren bleiben auf ihrer Seite', () => {
  const { CV, daten } = lade();
  const a = CV.rechne(daten), b = CV.rechne({ ...daten, spiegel: true });
  for (const t of [2001.2, 2003.9, 2005, 2008.7, 2010, 2019.3, 2027.5]) {
    for (const ab of [0, -8.5, 40, 86]) {
      const p = a.punkt(t, ab), q = b.punkt(t, ab);
      assert.ok(nah(p[0], q[0]) && nah(p[1], -q[1]), `Punkt bei ${t} / ${ab}`);
    }
    assert.ok(nah(b.zeitBei(...b.punkt(t, 40), 40), t, 1e-4), `Zeit zum Punkt bei ${t}`);
  }
  assert.ok(nah(a.laenge(2002, 2020, 60), b.laenge(2002, 2020, 60)));
  const d = b.flaeche(2003, 2012, 60.35, 34.1);
  assert.ok(/^M.*Z$/.test(d) && !/NaN/.test(d));
  assert.notEqual(d, a.flaeche(2003, 2012, 60.35, 34.1));
});

test('lesbar: wo das Band nach links läuft, bekommt die Schrift einen umgekehrten Weg', () => {
  const { geo } = ladeLiegend();
  assert.equal(geo.nachLinks(2012, 2013, 0), false, 'oben um das untere Berlin läuft das Band nach rechts');
  assert.equal(geo.nachLinks(2024, 2025, 0), true, 'unten läuft es zurück nach links');
  assert.equal(geo.nachLinks(2006, 2007, 60), false, 'unter Istanbul läuft es nach rechts');
  const vor = geo.pfad(2024, 2025, 0), zurueck = geo.pfadZurueck(2024, 2025, 0);
  const zahlen = (d) => d.match(/-?\d+(\.\d+)?/g).map(Number);
  const v = zahlen(vor), z = zahlen(zurueck);
  assert.deepEqual(z.slice(0, 2), v.slice(-2), 'beginnt, wo der Weg vorwärts endet');
  assert.deepEqual(z.slice(-2), v.slice(0, 2), 'endet, wo er beginnt');
});

test('umriss und passe: das Bild steht unten so groß und so mittig wie möglich und lässt die Ecke oben links frei', () => {
  const { CV, geo } = ladeLiegend();
  const punkte = CV.umriss(geo), r = [...geo.rahmen];
  assert.ok(punkte.length > 300);
  assert.ok([...punkte].every((p) => p[0] >= r[0] - 0.5 && p[0] <= r[2] + 0.5 && p[1] >= r[1] - 0.5 && p[1] <= r[3] + 0.5));
  // einfaches Beispiel: Rechteck 100 × 50 in 200 × 100
  const ecke = [[0, 0], [100, 0], [100, 50], [0, 50]], kasten = [0, 0, 100, 50];
  let s = CV.passe(ecke, kasten, 200, 100, [0, 0]);
  assert.ok(nah(s.m, 2) && nah(s.x, 0), 'ohne Legende füllt es alles');
  s = CV.passe(ecke, kasten, 200, 100, [50, 50]);
  assert.ok(nah(s.m, 1.5, 1e-3) && nah(s.x, 50, 0.1), 'die Ecke schiebt es nach rechts: ' + JSON.stringify(s));
  s = CV.passe(ecke, kasten, 400, 100, [50, 50]);
  assert.ok(nah(s.m, 2) && nah(s.x, 100), 'ist Platz, steht es mittig: ' + JSON.stringify(s));
  // echte Grafik: mit Legende 480 × 220 in 1342 × 775 liegt kein Punkt in der Ecke
  const k = [r[0] - 8, r[1] - 8, r[2] + 8, r[3] + 8], bw = k[2] - k[0];
  s = CV.passe(punkte, k, 1342, 775, [480, 220]);
  assert.ok(s.m > 1.8 && s.m <= Math.min(1342 / bw, 775 / (k[3] - k[1])) + 1e-9, 'Maßstab ' + s.m);
  assert.ok(s.x >= (1342 - bw * s.m) / 2 - 1e-6 && s.x <= 1342 - bw * s.m + 1e-6, 'zwischen mittig und rechts');
  assert.ok([...punkte].every((p) => s.x + (p[0] - k[0]) * s.m >= 480 - 1e-6 || 775 - (k[3] - p[1]) * s.m >= 220 - 1e-6));
});
