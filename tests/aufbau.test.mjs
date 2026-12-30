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
