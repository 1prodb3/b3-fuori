// dropbox.js — collegamento in SOLA LETTURA al Dropbox di Giuseppe (14/12).
// Accesso PKCE senza redirect: Dropbox mostra un codice da copiare nell'app (funziona anche dall'icona sulla Home).
// Le parti di calcolo si provano con `node --test dropbox.test.mjs`.
(function () {
  const AUDIO = /\.(mp3|wav|m4a|aif|aiff|flac|aac|caf)$/i;

  function b64url(bytes) {
    let s = ''; for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function nuovoVerificatore() { const a = new Uint8Array(48); crypto.getRandomValues(a); return b64url(a); }
  async function sfida(verificatore) {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificatore));
    return b64url(new Uint8Array(h));
  }
  function urlAccesso(chiave, sfidaS256) {
    const u = new URL('https://www.dropbox.com/oauth2/authorize');
    u.search = new URLSearchParams({ client_id: chiave, response_type: 'code', code_challenge: sfidaS256,
      code_challenge_method: 'S256', token_access_type: 'offline', scope: 'files.metadata.read files.content.read' });
    return u.toString();
  }
  function eAudio(nome) { return AUDIO.test(nome); }
  function ordina(voci) {
    const az = (a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' });
    return [...voci.filter(v => v['.tag'] === 'folder').sort(az), ...voci.filter(v => v['.tag'] === 'file' && eAudio(v.name)).sort(az)];
  }
  function sopra(percorso) { const i = percorso.lastIndexOf('/'); return i <= 0 ? '' : percorso.slice(0, i); }

  // ---------- parte che parla con Dropbox (solo nel telefono) ----------
  const K = 'b3fuori-dropbox';
  const salvato = () => JSON.parse(localStorage.getItem(K) || '{}');
  const salva = o => localStorage.setItem(K, JSON.stringify(Object.assign(salvato(), o)));
  function collegato() { return !!salvato().refresh; }
  function scollega() { localStorage.removeItem(K); }

  async function iniziaAccesso(chiave) {
    const v = nuovoVerificatore(); salva({ verificatore: v });
    return urlAccesso(chiave, await sfida(v));
  }
  async function token(corpo) {
    const r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.error || ('errore ' + r.status));
    salva({ accesso: j.access_token, scade: Date.now() + (j.expires_in - 60) * 1000, ...(j.refresh_token ? { refresh: j.refresh_token } : {}) });
  }
  async function completaAccesso(chiave, codice) {
    await token({ code: codice.trim(), grant_type: 'authorization_code', client_id: chiave, code_verifier: salvato().verificatore });
  }
  async function accesso(chiave) {
    const s = salvato();
    if (s.accesso && Date.now() < s.scade) return s.accesso;
    if (!s.refresh) throw new Error('non collegato');
    await token({ grant_type: 'refresh_token', refresh_token: s.refresh, client_id: chiave });
    return salvato().accesso;
  }
  async function api(chiave, metodo, corpo) {
    const r = await fetch('https://api.dropboxapi.com/2/' + metodo, { method: 'POST',
      headers: { Authorization: 'Bearer ' + await accesso(chiave), 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_summary || ('errore ' + r.status));
    return j;
  }
  async function elenca(chiave, percorso) {
    let j = await api(chiave, 'files/list_folder', { path: percorso, limit: 2000 }), voci = j.entries;
    while (j.has_more) { j = await api(chiave, 'files/list_folder/continue', { cursor: j.cursor }); voci = voci.concat(j.entries); }
    return ordina(voci);
  }
  async function link(chiave, percorso) { return (await api(chiave, 'files/get_temporary_link', { path: percorso })).link; }
  async function scarica(chiave, percorso) {
    const l = await link(chiave, percorso);
    const r = await fetch(l); if (!r.ok) throw new Error('download ' + r.status);
    return r.arrayBuffer();
  }

  globalThis.DropboxB3 = { nuovoVerificatore, sfida, urlAccesso, eAudio, ordina, sopra,
    collegato, scollega, iniziaAccesso, completaAccesso, elenca, link, scarica };
})();
