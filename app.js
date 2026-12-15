// app.js — B3 Fuori (14/12). Fuori senza computer: click + loop in cuffia e video della faccia.
// La traccia audio del video contiene il click e il loop (NON il microfono, che resta spento: acceso metterebbe
// le AirPods in modalita' chiamata). Il Mac trova li' il primo click; nel nome del file ci sono ritardo cuffie, BPM, click.
const $ = id => document.getElementById(id);
const T = globalThis.Tempi;
let ctx = null, dest = null, flusso = null, recorder = null, pezzi = [], sorgenti = [];
let t0 = 0, latPlay = 0, giraPlay = false, inizioReg = null, fileFatto = null, animazione = null;

// ---------- impostazioni ricordate ----------
const imp = JSON.parse(localStorage.getItem('b3fuori') || '{}');
$('bpm').value = imp.bpm || 130;
$('click').value = String([0, 1, 2].includes(imp.click) ? imp.click : 1);
$('camera').value = imp.camera || 'user';
$('battute').value = String([4, 8, 16, 32].includes(imp.battute) ? imp.battute : 16);
$('ascolto').value = imp.ascolto === 'altoparlante' ? 'altoparlante' : 'cuffie';
function salvaImp() {
  localStorage.setItem('b3fuori', JSON.stringify({ bpm: +$('bpm').value, click: +$('click').value, battute: +$('battute').value,
                                                   camera: $('camera').value, loop: $('loop').value, ascolto: $('ascolto').value }));
}
['bpm', 'click', 'battute', 'camera', 'loop', 'ascolto'].forEach(id => $(id).addEventListener('change', salvaImp));
$('camera').addEventListener('change', () => accendiCamera());

function stato(s) { $('stato').textContent = s; }

// (14/12) App key dell'app «B3 Fuori» su dropbox.com/developers (non e' segreta: identifica solo l'app)
const DROPBOX_CHIAVE = 'q9yx4q4y9pbvtb8';

// ---------- loop salvati nel telefono (IndexedDB): poi funzionano anche senza campo ----------
function db() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open('b3fuori', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('loop', { keyPath: 'nome' });
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
}
async function tx(modo, fn) {
  const d = await db();
  return new Promise((ok, ko) => {
    const t = d.transaction('loop', modo); const r = fn(t.objectStore('loop'));
    t.oncomplete = () => ok(r && r.result); t.onerror = () => ko(t.error);
  });
}
async function elencoLoop() {
  const tutti = (await tx('readonly', s => s.getAll())) || [];
  tutti.sort((a, b) => b.data - a.data);
  // si tengono gli ultimi 5
  for (const vecchio of tutti.slice(5)) await tx('readwrite', s => s.delete(vecchio.nome));
  const sel = $('loop'); sel.innerHTML = '<option value="">— scegli un loop —</option>';
  for (const l of tutti.slice(0, 5)) { const o = document.createElement('option'); o.value = o.textContent = l.nome; sel.appendChild(o); }
  if (imp.loop && tutti.some(l => l.nome === imp.loop)) sel.value = imp.loop;
}
// (14/12) prima di scegliere il file si spegne la fotocamera: con la fotocamera accesa, mentre Dropbox scarica il file
// iOS puo' chiudere e riaprire l'app per mancanza di memoria, e il file si perde
$('togli').onclick = async () => {
  const nome = $('loop').value; if (!nome) { stato('Scegli prima quale loop togliere.'); return; }
  await tx('readwrite', s => s.delete(nome)); imp.loop = ''; await elencoLoop(); salvaImp();
  stato('Tolto dall\'app: ' + nome + ' (su Dropbox e nel telefono resta).');
};
$('aggiungi').onclick = () => {
  if (flusso) { flusso.getTracks().forEach(t => t.stop()); flusso = null; $('specchio').srcObject = null; }
  sessionStorage.setItem('b3fuori-scelta', String(Date.now())); localStorage.setItem('b3fuori-scelta', String(Date.now()));
  stato('Scegli il loop… (la fotocamera si riaccende dopo)');
  $('file').click();
};
$('file').onchange = async e => {
  const f = e.target.files && e.target.files[0];
  if (!f) { stato('Nessun file arrivato dalla scelta (riprova).'); return; }
  stato('File scelto: ' + f.name + ' (' + Math.round(f.size / 1024) + ' KB). Lo leggo…');
  let dati;
  try { dati = await leggiFile(f); }
  catch (err) { stato('Non riesco a leggere ' + f.name + ' (' + (err.name || err) + '). Se è su Dropbox, aprilo prima nell\'app Dropbox e scegli «Rendi disponibile offline».'); e.target.value = ''; return; }
  if (!dati || !dati.byteLength) { stato('Il file ' + f.name + ' risulta vuoto: probabilmente non è ancora scaricato sul telefono.'); e.target.value = ''; return; }
  try { sbloccaAudio(); await ctx.decodeAudioData(dati.slice(0)); }
  catch (err) { stato(f.name + ' non sembra un file audio che iPhone sa leggere (mp3, wav, m4a, aif).'); e.target.value = ''; accendiCamera(); return; }
  try {
    await tx('readwrite', s => s.put({ nome: f.name, dati, data: Date.now() }));
  } catch (err) { stato('Letto, ma non riesco a salvarlo nel telefono (' + (err && err.name || err) + ').'); e.target.value = ''; return; }
  imp.loop = f.name;
  try { await elencoLoop(); } catch (err) { stato('Salvato, ma non riesco a mostrare l\'elenco (' + (err && err.name || err) + ').'); }
  $('loop').value = f.name; salvaImp();
  stato('Loop salvato nel telefono: ' + f.name);
  e.target.value = '';
  sessionStorage.removeItem('b3fuori-scelta'); localStorage.removeItem('b3fuori-scelta');
  accendiCamera();
};
// controlla che sia audio e lo salva nel telefono; usato da «+ File» e da «Da Dropbox»
async function salvaLoop(nome, dati) {
  if (!dati || !dati.byteLength) throw new Error('il file è vuoto');
  sbloccaAudio();
  try { await ctx.decodeAudioData(dati.slice(0)); } catch (e) { throw new Error('non è un audio che iPhone sa leggere (mp3, wav, m4a, aif)'); }
  await tx('readwrite', s => s.put({ nome, dati, data: Date.now() }));
  imp.loop = nome; await elencoLoop(); $('loop').value = nome; salvaImp();
}

// legge il file: prima il modo moderno, se non va il vecchio FileReader (piu' tollerante con i file di Dropbox/iCloud)
function leggiFile(f) {
  const vecchio = () => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsArrayBuffer(f); });
  return f.arrayBuffer ? f.arrayBuffer().catch(vecchio) : vecchio();
}

// ---------- «Da Dropbox»: sfoglia le cartelle e scarica i loop (sola lettura) ----------
const D = globalThis.DropboxB3;
let dbxQui = localStorage.getItem('b3fuori-dbx-cartella') || '';
function dbxStato(s) { $('dbxStato').textContent = s; }
function dbxMostraCollega(si) { $('dbxCollega').style.display = si ? 'block' : 'none'; $('dbxLista').style.display = si ? 'none' : 'block'; }
$('dadropbox').onclick = async () => {
  if (!DROPBOX_CHIAVE) { stato('Manca ancora la chiave dell\'app Dropbox: la mette Claude.'); return; }
  $('dbx').classList.add('aperto');
  if (!D.collegato()) { dbxMostraCollega(true); dbxStato(''); await dbxPreparaLink(); return; }
  dbxMostraCollega(false); await dbxApri(dbxQui);
};
$('dbxChiudi').onclick = () => $('dbx').classList.remove('aperto');
$('dbxSu').onclick = () => { if (D.collegato()) dbxApri(D.sopra(dbxQui)); };
// (14/12) l'indirizzo si prepara PRIMA del tocco: iPhone blocca le pagine aperte dopo un'attesa
async function dbxPreparaLink() {
  const a = $('dbxApri'); a.classList.add('attesa'); a.removeAttribute('href');
  a.href = await D.iniziaAccesso(DROPBOX_CHIAVE); a.classList.remove('attesa');
}
$('dbxApri').onclick = () => dbxStato('Dopo «Consenti», copia il codice e torna qui.');
$('dbxConferma').onclick = async () => {
  const c = $('dbxCodice').value; if (!c.trim()) { dbxStato('Incolla prima il codice.'); return; }
  dbxStato('Collego…');
  try { await D.completaAccesso(DROPBOX_CHIAVE, c); $('dbxCodice').value = ''; dbxMostraCollega(false); await dbxApri(dbxQui); }
  catch (e) { dbxStato('Non riesco a collegarmi (' + e.message + '). Riprova dal passo 1: il codice vale una volta sola.'); await dbxPreparaLink(); }
};
$('dbxScollega').onclick = async () => { D.scollega(); dbxMostraCollega(true); dbxStato('Dropbox scollegato.'); await dbxPreparaLink(); };
async function dbxApri(percorso) {
  dbxStato('Carico…'); $('dbxLista').innerHTML = '';
  let voci;
  try { voci = await D.elenca(DROPBOX_CHIAVE, percorso); }
  catch (e) {
    if (percorso) { dbxQui = ''; return dbxApri(''); }
    dbxStato(navigator.onLine ? 'Errore da Dropbox: ' + e.message : 'Serve internet per sfogliare Dropbox. I loop già scaricati sono nel menu «Loop».');
    return;
  }
  dbxQui = percorso; localStorage.setItem('b3fuori-dbx-cartella', percorso);
  $('dbxPercorso').textContent = 'Dropbox' + (percorso ? ' › ' + percorso.split('/').filter(Boolean).slice(-2).join(' › ') : '');
  for (const v of voci) {
    const d = document.createElement('div');
    d.className = v['.tag'] === 'folder' ? 'cartella' : 'audio';
    const n = document.createElement('span'); n.textContent = v.name; n.className = 'nome'; d.appendChild(n);
    if (v['.tag'] === 'folder') d.onclick = () => dbxApri(v.path_lower);
    else {
      n.onclick = () => dbxScarica(v);
      const p = document.createElement('button'); p.className = 'prova'; p.textContent = '▶︎';
      p.onclick = ev => { ev.stopPropagation(); dbxProva(v, p); };
      d.appendChild(p);
    }
    $('dbxLista').appendChild(d);
  }
  dbxStato(voci.length ? '▶︎ per sentire un loop, il nome per sceglierlo e scaricarlo.' : 'Qui non ci sono loop audio.');
}
// (14/12) «▶︎» accanto a un loop: lo fa sentire (in streaming) senza sceglierlo
const sentire = new Audio(); sentire.loop = true; let provaBottone = null;
function dbxFermaProva() { sentire.pause(); if (provaBottone) provaBottone.textContent = '▶︎'; provaBottone = null; }
async function dbxProva(v, bottone) {
  if (provaBottone === bottone) { dbxFermaProva(); return; }
  dbxFermaProva(); provaBottone = bottone; bottone.textContent = '…';
  try {
    sentire.src = await D.link(DROPBOX_CHIAVE, v.path_lower);
    await sentire.play(); if (provaBottone === bottone) bottone.textContent = '■';
  } catch (e) { bottone.textContent = '▶︎'; provaBottone = null; dbxStato('Non riesco a farlo sentire: ' + e.message); }
}
$('dbxChiudi').addEventListener('click', dbxFermaProva);
$('dbxSu').addEventListener('click', dbxFermaProva);

async function dbxScarica(v) {
  dbxFermaProva();
  dbxStato('Scarico ' + v.name + '…');
  try {
    await salvaLoop(v.name, await D.scarica(DROPBOX_CHIAVE, v.path_lower));
    $('dbx').classList.remove('aperto'); stato('Loop salvato nel telefono: ' + v.name + ' (va anche senza campo)');
  } catch (e) { dbxStato('Non riesco a scaricarlo: ' + e.message); }
}

// ---------- audio e ritardo delle cuffie ----------
function preparaAudio() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  dest = ctx.createMediaStreamDestination();
  // (14/12) iOS dice il ritardo vero (es. 176 ms con le AirPods) solo quando l'audio sta davvero uscendo:
  // un suono muto tiene sempre acceso il collegamento con le cuffie
  const muto = ctx.createConstantSource ? ctx.createConstantSource() : ctx.createOscillator();
  const g = ctx.createGain(); g.gain.value = 0.00001;
  muto.connect(g); g.connect(ctx.destination); muto.start();
  setInterval(mostraRitardo, 500);
}
function sbloccaAudio() { preparaAudio(); if (ctx.state !== 'running') ctx.resume(); }
function mostraRitardo() {
  if (!ctx) return;
  const r = $('ritardo');
  if (ctx.state !== 'running') { r.textContent = 'Tocca lo schermo per attivare l\'audio'; r.classList.add('male'); return; }
  const lat = ctx.outputLatency;
  if (typeof lat !== 'number') { r.textContent = 'Ritardo cuffie: non disponibile'; return; }
  if (recorder && lat > latPlay) latPlay = lat;
  r.textContent = 'Ritardo cuffie: ' + Math.round(lat * 1000) + ' ms' + (navigator.standalone ? '' : ' (Safari)');
  const senzaCuffie = $('ascolto').value === 'altoparlante';   // (15/12) scelto apposta: niente avviso
  r.classList.toggle('male', T.forseAltoparlante(lat) && !senzaCuffie);
  if (T.forseAltoparlante(lat) && !senzaCuffie && !recorder) stato('Il ritardo è molto basso: stai usando l\'altoparlante? Se hai le cuffie collegate, chiudi del tutto l\'app e riaprila.');
}
// aspetta che iOS dia il ritardo vero (al massimo 1,5 s)
async function ritardoStabile() {
  for (let i = 0; i < 15; i++) { if ((ctx.outputLatency || 0) > 0) break; await new Promise(ok => setTimeout(ok, 100)); }
  return ctx.outputLatency || 0;
}
// (14/12) un tic breve che finisce SOLO nel video (non nelle cuffie), 0,25 s prima del primo click / del loop:
// il Mac lo usa come punto fisso anche quando i click sono 0 o il loop parte piano
function segnoNelFile(t) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = 3000;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.8, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  o.connect(g); g.connect(dest);
  o.start(t); o.stop(t + 0.04); sorgenti.push(o);
}
function suonaClick(t, forte) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = forte ? 1500 : 1000;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.7, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  o.connect(g); g.connect(ctx.destination); g.connect(dest);
  o.start(t); o.stop(t + 0.06); sorgenti.push(o);
}

// ---------- «Ascolta il loop» (prima di scegliere) ----------
let ascolto = null;
function fermaAscolto() { if (ascolto) { try { ascolto.stop(); } catch (e) {} ascolto = null; } $('ascolta').textContent = '▶︎ Ascolta il loop'; }
$('ascolta').onclick = async () => {
  if (ascolto) { fermaAscolto(); return; }
  const nome = $('loop').value; if (!nome) { stato('Scegli prima un loop.'); return; }
  sbloccaAudio(); await ctx.resume();
  try {
    const l = await tx('readonly', s => s.get(nome));
    const b = await ctx.decodeAudioData(l.dati.slice(0));
    ascolto = ctx.createBufferSource(); ascolto.buffer = b; ascolto.loop = true;
    ascolto.connect(ctx.destination); ascolto.start();   // solo in cuffia: non va nella ripresa
    $('ascolta').textContent = '■ Ferma l\'ascolto';
  } catch (e) { stato('Non riesco a suonare il loop: ' + e.message); }
};
$('loop').addEventListener('change', fermaAscolto);

// (14/12) ⇆ gira solo l'anteprima dal vivo (non il file); la scelta resta ricordata
function giraAnteprima() { $('specchio').style.transform = localStorage.getItem('b3fuori-gira') === '1' ? 'scaleX(-1)' : 'none'; }
$('gira').onclick = () => { localStorage.setItem('b3fuori-gira', localStorage.getItem('b3fuori-gira') === '1' ? '0' : '1'); giraAnteprima(); };
giraAnteprima();

// ---------- fotocamera (solo video, orizzontale) ----------
async function accendiCamera() {
  if (flusso) flusso.getTracks().forEach(t => t.stop());
  try {
    flusso = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { facingMode: $('camera').value, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
    $('specchio').srcObject = flusso;
    giraAnteprima();
  } catch (e) { stato('Fotocamera non disponibile: ' + e.message); }
}

// ---------- Play / Stop ----------
$('play').onclick = async () => { if (recorder) ferma(); else await parti(); };

async function parti() {
  fermaAscolto();
  const nome = $('loop').value;
  if (!nome) { stato('Scegli prima un loop (+ File).'); return; }
  const bpm = +$('bpm').value, click = Math.max(0, Math.round(+$('click').value));
  if (!(bpm >= 40 && bpm <= 250)) { stato('Scrivi il BPM del loop.'); return; }
  sbloccaAudio(); await ctx.resume();
  if (!flusso) await accendiCamera();
  if (!flusso) return;
  let buffer;
  try {
    const l = await tx('readonly', s => s.get(nome));
    buffer = await ctx.decodeAudioData(l.dati.slice(0));
  } catch (e) { stato('Non riesco a leggere il loop: ' + e.message); return; }

  if (posPlay && Date.now() - posPlay.t > 600000) posPlay = null;   // più di 10 minuti fa: potresti esserti spostato
  cercaPosizione();
  latPlay = await ritardoStabile();
  battutePlay = +$('battute').value; durataLoopPlay = T.durataBattute(bpm, battutePlay); bpmPlay = bpm; clickPlay = click;
  avviaControlli();
  giraPlay = localStorage.getItem('b3fuori-gira') === '1';
  const tipo = ['video/mp4', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
  // (14/12 sera) se l'anteprima e' girata, il file si registra gia' girato (da una tela),
  // cosi' esce giusto anche nel Rullino; se la tela non si puo' usare resta gira=1 nel nome
  // (15/12) fotocamera diretta, senza ridisegnarla (la tela perdeva fotogrammi): se l'anteprima e' girata,
  // il file resta com'e' e nel nome va gira=1 → il Mac lo raddrizza; l'anteprima nell'app lo mostra gia' giusto
  fileGiratoDopo = giraPlay;
  const video = flusso.getVideoTracks();
  const tutto = new MediaStream([...video, ...dest.stream.getAudioTracks()]);
  pezzi = []; fileFatto = null; chiudiAnteprima();
  recorder = new MediaRecorder(tutto, tipo ? { mimeType: tipo, videoBitsPerSecond: 8000000 } : undefined);
  recorder.ondataavailable = e => { if (e.data && e.data.size) pezzi.push(e.data); };
  recorder.onstop = finito;
  await new Promise(ok => { recorder.onstart = ok; recorder.start(1000); });
  inizioReg = new Date();
  try { await navigator.wakeLock?.request('screen'); } catch (e) {}

  // click e loop partono mezzo secondo dopo l'inizio della registrazione
  t0 = ctx.currentTime + 0.5;
  for (const c of T.clickDaSuonare(t0, bpm, click)) suonaClick(c.t, c.forte);
  segnoNelFile(t0 - 0.25);   // (14/12) solo nel file, non in cuffia: per il Mac, anche con 0 click
  const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true;
  s.connect(ctx.destination); s.connect(dest);
  s.start(T.inizioLoop(t0, bpm, click)); sorgenti.push(s);

  $('play').textContent = '■ Stop'; $('play').classList.add('ferma');
  stato('Registro… suona: ' + nome);
  // (15/12) lampo bianco insieme al segno: illumina la faccia → nel video è il riferimento che allinea immagine e suono
  const tLampo = t0 - 0.25;
  const conta = () => {
    $('lampo').style.display = (ctx.currentTime >= tLampo && ctx.currentTime < tLampo + 0.15) ? 'block' : 'none';
    $('conta').textContent = T.testoConteggio(ctx.currentTime, t0, bpm, click, battutePlay);
    // (15/12) si ferma da solo poco dopo l'ultima battuta (puoi fermarla prima tu)
    if (ctx.currentTime >= T.fineAutomatica(t0, bpm, click, battutePlay, 0.75)) { ferma(); return; }
    animazione = requestAnimationFrame(conta);
  };
  conta();
}

// ---------- registrazione girata: la fotocamera ridisegnata allo specchio su una tela ----------
let tela = null, disegno = null, fileGiratoDopo = false;
function tracceGirate() {
  fileGiratoDopo = false;
  const v = $('specchio');
  if (!v.videoWidth || !HTMLCanvasElement.prototype.captureStream) return null;
  tela = document.createElement('canvas');
  tela.width = v.videoWidth; tela.height = v.videoHeight;
  const g = tela.getContext('2d');
  g.setTransform(-1, 0, 0, 1, tela.width, 0);
  // (14/12 notte) con requestAnimationFrame mancavano fotogrammi (54 buchi > 50 ms in 36 s): ora si disegna
  // esattamente a ogni fotogramma nuovo della fotocamera e lo si consegna subito (requestFrame)
  const manuale = 'requestVideoFrameCallback' in v;
  const traccia = tela.captureStream(manuale ? 0 : 30).getVideoTracks()[0];
  const passo = () => {
    if (!tela) return;
    g.drawImage(v, 0, 0, tela.width, tela.height);
    if (manuale) { traccia.requestFrame?.(); disegno = { rvfc: v.requestVideoFrameCallback(passo) }; }
    else disegno = { raf: requestAnimationFrame(passo) };
  };
  passo();
  return [traccia];
}
function fermaTela() {
  const v = $('specchio');
  if (disegno?.rvfc != null) v.cancelVideoFrameCallback?.(disegno.rvfc);
  if (disegno?.raf != null) cancelAnimationFrame(disegno.raf);
  disegno = null; tela = null;
}

// ---------- (14/12) controlli durante la ripresa: faccia, luce, verso, lunghezza ----------
// Ogni mezzo secondo guarda l'anteprima dal vivo (non il file): riconoscimento della faccia di MediaPipe
// (gli stessi file del Mac, dentro l'app, quindi anche senza campo) e quanta luce c'e'.
let rileva = null, rilevaInCorso = null;
let durataLoopPlay = 0, bpmPlay = 0, clickPlay = 0, battutePlay = 16, esitoControlli = null;
function preparaFaccia() {
  if (rileva || rilevaInCorso) return rilevaInCorso;
  rilevaInCorso = (async () => {
    try {
      const { FilesetResolver, FaceDetector } = await import('./mp/vision_bundle.mjs');
      const fs = await FilesetResolver.forVisionTasks(new URL('mp', location.href).href);
      rileva = await FaceDetector.createFromOptions(fs, {
        baseOptions: { modelAssetPath: new URL('mp/blaze_face_short_range.tflite', location.href).href, delegate: 'CPU' },
        runningMode: 'VIDEO', minDetectionConfidence: 0.5 });
    } catch (e) { rileva = null; console.warn('faccia', e); }
    return rileva;
  })();
  return rilevaInCorso;
}
const piccola = document.createElement('canvas'); piccola.width = 64; piccola.height = 36;
function luminosita(g, x, y, w, h) {
  const d = g.getImageData(x, y, Math.max(1, w), Math.max(1, h)).data; let t = 0;
  for (let i = 0; i < d.length; i += 4) t += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return t / (d.length / 4) / 255;
}
// (15/12) niente controlli DURANTE la ripresa: ogni controllo faceva saltare un fotogramma (buchi ogni 0,5 s).
// Durante si prepara solo il riconoscimento; dopo lo Stop si guarda il FILE, fotogramma per fotogramma (1 al secondo).
// (15/12) LOC automatico: posizione del telefono (GPS, funziona anche senza campo), cercata all'apertura e al Play
let posPlay = null, posCerca = false;
function cercaPosizione() {
  if (posCerca || !navigator.geolocation) return;
  posCerca = true;
  navigator.geolocation.getCurrentPosition(
    p => { posPlay = { lat: p.coords.latitude, lon: p.coords.longitude, t: Date.now() }; posCerca = false; },
    () => { posCerca = false; },
    { enableHighAccuracy: true, timeout: 30000, maximumAge: 600000 });
}
let datiStop = null;
function avviaControlli() { esitoControlli = null; datiStop = null; preparaFaccia(); }
function chiudiControlli() {
  datiStop = { durataDopoLoop: ctx.currentTime - T.inizioLoop(t0, bpmPlay, clickPlay), durataLoop: durataLoopPlay,
               battute: battutePlay, lat: latPlay, audio: dest.stream.getAudioTracks().length > 0, posizione: !!posPlay, ascolto: $('ascolto').value };
}
const attendi = (el, ev) => new Promise(ok => el.addEventListener(ev, ok, { once: true }));
async function analizzaFile(file) {
  if (!datiStop) return;
  const ul = $('controlli'); ul.innerHTML = '<li class="titolo">Controllo in corso…</li>';
  const misure = { campioni: 0, conFaccia: 0, larghezze: [], luce: [], luceFaccia: [] };
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
  // Safari decodifica i fotogrammi solo se il video e' nella pagina: invisibile, fuori dallo schermo
  v.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.appendChild(v);
  const url = URL.createObjectURL(file); v.src = url; v.load();
  let larg = 0, alt = 0;
  try {
    await Promise.race([attendi(v, 'loadeddata'), new Promise(ok => setTimeout(ok, 5000))]);
    larg = v.videoWidth; alt = v.videoHeight;
    let durata = v.duration;
    if (!isFinite(durata)) durata = datiStop.durataDopoLoop + 1;
    await preparaFaccia();
    const g = piccola.getContext('2d', { willReadFrequently: true });
    for (let t = 0.5; t < durata - 0.1; t += 1) {
      v.currentTime = t;
      await Promise.race([attendi(v, 'seeked'), new Promise(ok => setTimeout(ok, 1500))]);
      if (!v.videoWidth) continue;
      g.drawImage(v, 0, 0, 64, 36);
      misure.luce.push(luminosita(g, 0, 0, 64, 36));
      if (!rileva) continue;
      try {
        const det = rileva.detectForVideo(v, Math.round(performance.now())).detections;
        misure.campioni++;
        if (det.length) {
          const b = det.map(d => d.boundingBox).sort((a, c) => c.width * c.height - a.width * a.height)[0];
          misure.conFaccia++; misure.larghezze.push(b.width / v.videoWidth);
          const k = 64 / v.videoWidth;
          misure.luceFaccia.push(luminosita(g, Math.round(b.originX * k), Math.round(b.originY * k), Math.round(b.width * k), Math.round(b.height * k)));
        }
      } catch (e) { console.warn(e); }
    }
  } finally { v.removeAttribute('src'); v.remove(); URL.revokeObjectURL(url); }
  if (!larg) { const sv = $('specchio'); larg = sv.videoWidth; alt = sv.videoHeight; }
  esitoControlli = T.valutaRipresa({ ...datiStop, larg, alt, campioni: misure.campioni, conFaccia: misure.conFaccia,
    largFaccia: mediana(misure.larghezze), luce: media(misure.luce), luceFaccia: media(misure.luceFaccia) });
  if (!rileva || !misure.campioni) {   // il riconoscimento non e' partito: non dire «rosso» per colpa sua
    const f = esitoControlli.find(x => x.chiave === 'faccia');
    f.esito = 'attenzione'; f.testo = 'Controllo della faccia non disponibile: guardala tu';
  }
  if (fileFatto === file) mostraControlli();
}
const media = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const mediana = a => a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0;
function mostraControlli() {
  const ul = $('controlli'); ul.innerHTML = '';
  if (!esitoControlli) return;
  const rossi = esitoControlli.filter(x => x.esito === 'no').length;
  const titolo = document.createElement('li'); titolo.className = 'titolo';
  titolo.textContent = rossi ? `✗ ${rossi === 1 ? 'Un problema' : rossi + ' problemi'}: meglio rifarla` : '✓ Ripresa utilizzabile';
  ul.appendChild(titolo);
  for (const x of esitoControlli) {
    const li = document.createElement('li'); li.className = x.esito;
    li.textContent = (x.esito === 'si' ? '✓ ' : x.esito === 'attenzione' ? '⚠︎ ' : '✗ ') + x.testo;
    ul.appendChild(li);
  }
}

function ferma() {
  if (recorder) chiudiControlli();
  sorgenti.forEach(s => { try { s.stop(); } catch (e) {} }); sorgenti = [];
  cancelAnimationFrame(animazione); $('conta').textContent = ''; $('lampo').style.display = 'none';
  if (recorder && recorder.state !== 'inactive') recorder.stop();
  fermaTela();
  $('play').textContent = '● Play'; $('play').classList.remove('ferma');
}

function finito() {
  const tipo = recorder.mimeType || 'video/mp4';
  const ext = tipo.includes('webm') ? 'webm' : 'mp4';
  const nome = T.nomeFile(inizioReg || new Date(), latPlay, +$('bpm').value, Math.round(+$('click').value), ext, giraPlay && fileGiratoDopo, posPlay);
  fileFatto = new File(pezzi, nome, { type: tipo.split(';')[0] });
  recorder = null;
  mostraAnteprima(); analizzaFile(fileFatto);
  stato('Riguardala: se va bene «Salva», se no «Scarta».');
}

// (14/12) anteprima della ripresa (con click e loop, come li sentivi) prima di salvarla
let urlAnteprima = null;
function mostraAnteprima() {
  urlAnteprima = URL.createObjectURL(fileFatto);
  $('anteprima').src = urlAnteprima; $('rivedi').style.display = 'block';
  $('anteprima').style.transform = (giraPlay && fileGiratoDopo) ? 'scaleX(-1)' : 'none';   // il file e' gia' girato
  $('rivedi').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function chiudiAnteprima() {
  $('anteprima').pause(); $('anteprima').removeAttribute('src'); $('rivedi').style.display = 'none';
  if (urlAnteprima) { URL.revokeObjectURL(urlAnteprima); urlAnteprima = null; }
}
$('scarta').onclick = () => { fileFatto = null; chiudiAnteprima(); stato('Ripresa scartata.'); };

// il foglio di condivisione si apre solo dopo un tocco: per questo c'e' il pulsante "Salva"
$('salva').onclick = async () => {
  if (!fileFatto) return;
  try {
    if (navigator.canShare && navigator.canShare({ files: [fileFatto] })) {
      await navigator.share({ files: [fileFatto], title: fileFatto.name });
      stato('Salvato: ' + fileFatto.name); fileFatto = null; chiudiAnteprima();
      return;
    }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(fileFatto); a.download = fileFatto.name; a.click();
  stato('Scaricato: ' + fileFatto.name);
};

// se la pagina va in secondo piano (chiamata, blocco schermo) la ripresa si chiude pulita
document.addEventListener('visibilitychange', () => { if (document.hidden && recorder) ferma(); });

// ---------- avvio ----------
elencoLoop();
{ const t = +sessionStorage.getItem('b3fuori-scelta') || +localStorage.getItem('b3fuori-scelta') || 0;
  if (t && Date.now() - t < 5 * 60 * 1000) stato('L\'app si è riavviata mentre sceglievi il file (iPhone l\'ha chiusa). Riprova: se succede ancora, copia prima il loop in «Sul mio iPhone» dall\'app File.');
  localStorage.removeItem('b3fuori-scelta'); sessionStorage.removeItem('b3fuori-scelta'); }
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update());
  // quando arriva una versione nuova, la pagina si ricarica da sola (mai durante una ripresa)
  let ricaricata = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!ricaricata && !recorder && !fileFatto) { ricaricata = true; location.reload(); } });
}
// (14/12) l'audio si sblocca al tocco "finito" (touchend/click): touchstart su iOS recente non basta
// la fotocamera NON si accende toccando «+ File» o il menu dei loop: su iPhone il permesso della fotocamera e la scelta
// del file insieme si disturbano
function primo(e) {
  sbloccaAudio(); preparaFaccia();
  if (!posPlay) cercaPosizione();
  const t = e && e.target;
  if (!flusso && !(t && t.closest && t.closest('#aggiungi, #file, #loop'))) accendiCamera();
}
document.addEventListener('touchend', primo);
document.addEventListener('click', primo);
