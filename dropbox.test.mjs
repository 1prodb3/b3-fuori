// Prove delle parti di calcolo del collegamento a Dropbox (14/12). Uso: node --test dropbox.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './dropbox.js';
const D = globalThis.DropboxB3;

test('indirizzo di accesso: sola lettura, codice da copiare, niente redirect', () => {
  const u = new URL(D.urlAccesso('CHIAVE', 'SFIDA'));
  assert.equal(u.origin + u.pathname, 'https://www.dropbox.com/oauth2/authorize');
  assert.equal(u.searchParams.get('client_id'), 'CHIAVE');
  assert.equal(u.searchParams.get('response_type'), 'code');
  assert.equal(u.searchParams.get('code_challenge'), 'SFIDA');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('token_access_type'), 'offline');
  assert.equal(u.searchParams.get('scope'), 'files.metadata.read files.content.read');
  assert.equal(u.searchParams.get('redirect_uri'), null);
});

test('sfida PKCE = SHA-256 del verificatore in base64url', async () => {
  // esempio ufficiale dell'RFC 7636
  assert.equal(await D.sfida('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

test('verificatore: lungo 43-128 caratteri e senza simboli vietati', () => {
  const v = D.nuovoVerificatore();
  assert.ok(v.length >= 43 && v.length <= 128);
  assert.match(v, /^[A-Za-z0-9\-._~]+$/);
});

test('riconosce i file audio dal nome', () => {
  for (const n of ['a.mp3', 'B.WAV', 'c.m4a', 'd.aif', 'e.aiff', 'f.flac', 'g.aac', 'h.caf']) assert.equal(D.eAudio(n), true, n);
  for (const n of ['a.flp', 'b.mp4', 'c', 'mp3.txt']) assert.equal(D.eAudio(n), false, n);
});

test('cartelle prima, poi audio, in ordine alfabetico; il resto non si vede', () => {
  const v = D.ordina([
    { '.tag': 'file', name: 'b.mp3', path_lower: '/b.mp3' },
    { '.tag': 'file', name: 'progetto.flp', path_lower: '/p.flp' },
    { '.tag': 'folder', name: 'Zeta', path_lower: '/zeta' },
    { '.tag': 'file', name: 'A.wav', path_lower: '/a.wav' },
    { '.tag': 'folder', name: 'alfa', path_lower: '/alfa' },
  ]);
  assert.deepEqual(v.map(x => x.name), ['alfa', 'Zeta', 'A.wav', 'b.mp3']);
});

test('cartella di sopra', () => {
  assert.equal(D.sopra('/Loop/Febbraio'), '/Loop');
  assert.equal(D.sopra('/Loop'), '');
  assert.equal(D.sopra(''), '');
});
