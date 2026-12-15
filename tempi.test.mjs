// Prove dei calcoli di B3 Fuori (14/12). Uso: node --test tempi.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './tempi.js';
const T = globalThis.Tempi;

test('nome del file con ritardo, bpm e click', () => {
  const d = new Date(2026, 11, 14, 15, 30, 5);
  assert.equal(T.nomeFile(d, 0.1764, 130, 4, 'mp4'), 'B3 fuori 2026-12-14 15-30-05 lat=176 bpm=130 click=4.mp4');
});

test('bpm con decimali resta leggibile', () => {
  const d = new Date(2026, 0, 2, 3, 4, 5);
  assert.equal(T.nomeFile(d, 0.013, 128.5, 2, 'mov'), 'B3 fuori 2026-01-02 03-04-05 lat=13 bpm=128.5 click=2.mov');
});

test('durata di una battuta', () => {
  assert.ok(Math.abs(T.battutaS(120) - 2.0) < 1e-12);
});

test('conteggio: click negativi, poi battute da 1', () => {
  // 120 BPM, 4 battute di click (8 s) che partono a t0 = 10
  assert.equal(T.battutaCorrente(10.0, 10, 120, 4), -4);
  assert.equal(T.battutaCorrente(11.99, 10, 120, 4), -4);
  assert.equal(T.battutaCorrente(12.0, 10, 120, 4), -3);
  assert.equal(T.battutaCorrente(17.99, 10, 120, 4), -1);
  assert.equal(T.battutaCorrente(18.0, 10, 120, 4), 1);
  assert.equal(T.battutaCorrente(20.5, 10, 120, 4), 2);
});

test('istanti dei click: uno per battito, accento a inizio battuta', () => {
  const c = T.clickDaSuonare(10, 120, 1);   // 1 battuta = 4 battiti da 0,5 s
  assert.deepEqual(c, [{ t: 10, forte: true }, { t: 10.5, forte: false }, { t: 11, forte: false }, { t: 11.5, forte: false }]);
});

test('inizio del loop dopo i click', () => {
  assert.ok(Math.abs(T.inizioLoop(10, 130, 4) - (10 + 4 * 4 * 60 / 130)) < 1e-12);
});

test('avviso cuffie: sotto 50 ms probabilmente altoparlante', () => {
  assert.equal(T.forseAltoparlante(0.013), true);
  assert.equal(T.forseAltoparlante(0.176), false);
  assert.equal(T.forseAltoparlante(undefined), false);
});

test('(14/12) nome del file con gira=1 se l\'anteprima era girata', () => {
  const d = new Date(2026, 11, 14, 15, 30, 5);
  assert.equal(T.nomeFile(d, 0.176, 130, 4, 'mp4', true), 'B3 fuori 2026-12-14 15-30-05 lat=176 bpm=130 click=4 gira=1.mp4');
  assert.equal(T.nomeFile(d, 0.176, 130, 4, 'mp4', false), 'B3 fuori 2026-12-14 15-30-05 lat=176 bpm=130 click=4.mp4');
});

// (14/12) controlli dopo lo Stop: verde (si), giallo (attenzione), rosso (no)
const buona = { larg: 1920, alt: 1080, campioni: 40, conFaccia: 38, largFaccia: 0.22, luce: 0.45,
  luceFaccia: 0.42, durataDopoLoop: 20, durataLoop: 16, lat: 0.176, audio: true };
const stato = (r, chiave) => r.find(x => x.chiave === chiave).esito;

test('ripresa buona: tutto verde', () => {
  const r = T.valutaRipresa(buona);
  assert.deepEqual(r.map(x => x.chiave), ['faccia', 'orizzontale', 'luce', 'lunghezza', 'cuffie', 'audio']);
  assert.ok(r.every(x => x.esito === 'si'), JSON.stringify(r));
});
test('faccia trovata poco o troppo piccola: rosso', () => {
  assert.equal(stato(T.valutaRipresa({ ...buona, conFaccia: 20 }), 'faccia'), 'no');
  assert.equal(stato(T.valutaRipresa({ ...buona, largFaccia: 0.06 }), 'faccia'), 'no');
  assert.equal(stato(T.valutaRipresa({ ...buona, campioni: 0, conFaccia: 0 }), 'faccia'), 'no');
});
test('verticale: rosso', () => { assert.equal(stato(T.valutaRipresa({ ...buona, larg: 1080, alt: 1920 }), 'orizzontale'), 'no'); });
test('buio rosso, controluce giallo', () => {
  assert.equal(stato(T.valutaRipresa({ ...buona, luce: 0.10 }), 'luce'), 'no');
  assert.equal(stato(T.valutaRipresa({ ...buona, luce: 0.6, luceFaccia: 0.2 }), 'luce'), 'attenzione');
});
test('loop non arrivato alla fine: rosso', () => {
  assert.equal(stato(T.valutaRipresa({ ...buona, durataDopoLoop: 9 }), 'lunghezza'), 'no');
});
test('cuffie: ritardo 0 rosso, da altoparlante giallo', () => {
  assert.equal(stato(T.valutaRipresa({ ...buona, lat: 0 }), 'cuffie'), 'no');
  assert.equal(stato(T.valutaRipresa({ ...buona, lat: 0.013 }), 'cuffie'), 'attenzione');
});
test('senza audio di riferimento: rosso', () => { assert.equal(stato(T.valutaRipresa({ ...buona, audio: false }), 'audio'), 'no'); });

test('(15/12) durata delle battute da registrare, non del file', () => {
  assert.ok(Math.abs(T.durataBattute(120, 16) - 32) < 1e-9);
  assert.ok(Math.abs(T.durataBattute(118, 8) - 8 * 4 * 60 / 118) < 1e-9);
});
test('(15/12) fine automatica: dopo click + battute, piu\' un margine', () => {
  assert.ok(Math.abs(T.fineAutomatica(10, 120, 1, 16, 0.75) - (10 + 2 + 32 + 0.75)) < 1e-9);
});
test('(15/12) testo della lunghezza parla di battute', () => {
  const r = T.valutaRipresa({ ...buona, durataDopoLoop: 9, durataLoop: 16, battute: 8 });
  assert.match(r.find(x => x.chiave === 'lunghezza').testo, /8 battute/);
  const ok = T.valutaRipresa({ ...buona, battute: 16 });
  assert.match(ok.find(x => x.chiave === 'lunghezza').testo, /16 battute registrate/);
});

// (15/12) LOC automatico: la posizione del telefono va nel nome del file
test('(15/12) nome del file con la posizione (4 decimali, anche negativa)', () => {
  const d = new Date(2026, 11, 14, 15, 30, 5);
  assert.equal(T.nomeFile(d, 0.176, 130, 4, 'mp4', true, { lat: 48.858412, lon: 2.294488 }),
    'B3 fuori 2026-12-14 15-30-05 lat=176 bpm=130 click=4 gira=1 geo=48.8584,2.2945.mp4');
  assert.equal(T.nomeFile(d, 0.176, 130, 4, 'mp4', false, { lat: -33.85678, lon: 151.21529 }),
    'B3 fuori 2026-12-14 15-30-05 lat=176 bpm=130 click=4 geo=-33.8568,151.2153.mp4');
  assert.equal(T.nomeFile(d, 0.176, 130, 4, 'mp4', false, null), 'B3 fuori 2026-12-14 15-30-05 lat=176 bpm=130 click=4.mp4');
});
test('(15/12) controllo della posizione: giallo se manca, verde se c\'è', () => {
  assert.equal(stato(T.valutaRipresa({ ...buona, posizione: true }), 'posizione'), 'si');
  assert.equal(stato(T.valutaRipresa({ ...buona, posizione: false }), 'posizione'), 'attenzione');
  assert.equal(T.valutaRipresa(buona).find(x => x.chiave === 'posizione'), undefined);
});

// (15/12) conto alla rovescia durante i click, poi BAR
test('(15/12) testoConteggio: 4 3 2 1 poi BAR 1', () => {
  const b = 60 / 120;   // 0,5 s a battito
  assert.equal(T.testoConteggio(9.9, 10, 120, 1, 16), '');
  assert.equal(T.testoConteggio(10.0, 10, 120, 1, 16), '4');
  assert.equal(T.testoConteggio(10 + b * 1.5, 10, 120, 1, 16), '3');
  assert.equal(T.testoConteggio(10 + b * 3.9, 10, 120, 1, 16), '1');
  assert.equal(T.testoConteggio(10 + b * 4.01, 10, 120, 1, 16), 'BAR 1');
  assert.equal(T.testoConteggio(10, 10, 120, 2, 16), '8');
  assert.equal(T.testoConteggio(10, 10, 120, 0, 16), 'BAR 1');
  assert.equal(T.testoConteggio(10 + 100, 10, 120, 1, 16), 'BAR 16');
});
// (15/12) senza cuffie: altoparlante scelto apposta
test('(15/12) ascolto altoparlante: verde se il ritardo è da altoparlante, giallo se sembrano cuffie', () => {
  assert.equal(stato(T.valutaRipresa({ ...buona, lat: 0.013, ascolto: 'altoparlante' }), 'cuffie'), 'si');
  assert.equal(stato(T.valutaRipresa({ ...buona, lat: 0.176, ascolto: 'altoparlante' }), 'cuffie'), 'attenzione');
  assert.equal(stato(T.valutaRipresa({ ...buona, lat: 0.013, ascolto: 'cuffie' }), 'cuffie'), 'attenzione');
  assert.equal(stato(T.valutaRipresa({ ...buona, lat: 0, ascolto: 'altoparlante' }), 'cuffie'), 'no');
});
