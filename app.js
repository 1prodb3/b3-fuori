// app.js — B3 Fuori (14/12). Fuori senza computer: click + loop in cuffia e video della faccia.
// La traccia audio del video contiene il click e il loop (NON il microfono, che resta spento: acceso metterebbe
// le AirPods in modalita' chiamata). Il Mac trova li' il primo click; nel nome del file ci sono ritardo cuffie, BPM, click.
const $ = id => document.getElementById(id);
const T = globalThis.Tempi;
let ctx = null, dest = null, flusso = null, recorder = null, pezzi = [], sorgenti = [];
let t0 = 0, latPlay = 0, inizioReg = null, fileFatto = null, animazione = null;

// ---------- impostazioni ricordate ----------
const imp = JSON.parse(localStorage.getItem('b3fuori') || '{}');
$('bpm').value = imp.bpm || 130;
$('click').value = imp.click ?? 4;
$('camera').value = imp.camera || 'user';
function salvaImp() {
  localStorage.setItem('b3fuori', JSON.stringify({ bpm: +$('bpm').value, click: +$('click').value,
                                                   camera: $('camera').value, loop: $('loop').value }));
}
['bpm', 'click', 'camera', 'loop'].forEach(id => $(id).addEventListener('change', salvaImp));
$('camera').addEventListener('change', () => accendiCamera());

function stato(s) { $('stato').textContent = s; }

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
$('aggiungi').onclick = () => $('file').click();
$('file').onchange = async e => {
  const f = e.target.files && e.target.files[0];
  if (!f) { stato('Nessun file arrivato dalla scelta (riprova).'); return; }
  stato('File scelto: ' + f.name + ' (' + Math.round(f.size / 1024) + ' KB). Lo leggo…');
  let dati;
  try { dati = await leggiFile(f); }
  catch (err) { stato('Non riesco a leggere ' + f.name + ' (' + (err.name || err) + '). Se è su Dropbox, aprilo prima nell\'app Dropbox e scegli «Rendi disponibile offline».'); e.target.value = ''; return; }
  if (!dati || !dati.byteLength) { stato('Il file ' + f.name + ' risulta vuoto: probabilmente non è ancora scaricato sul telefono.'); e.target.value = ''; return; }
  try {
    await tx('readwrite', s => s.put({ nome: f.name, dati, data: Date.now() }));
  } catch (err) { stato('Letto, ma non riesco a salvarlo nel telefono (' + (err && err.name || err) + ').'); e.target.value = ''; return; }
  imp.loop = f.name;
  try { await elencoLoop(); } catch (err) { stato('Salvato, ma non riesco a mostrare l\'elenco (' + (err && err.name || err) + ').'); }
  $('loop').value = f.name; salvaImp();
  stato('Loop salvato nel telefono: ' + f.name);
  e.target.value = '';
};
// legge il file: prima il modo moderno, se non va il vecchio FileReader (piu' tollerante con i file di Dropbox/iCloud)
function leggiFile(f) {
  const vecchio = () => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsArrayBuffer(f); });
  return f.arrayBuffer ? f.arrayBuffer().catch(vecchio) : vecchio();
}

// ---------- audio e ritardo delle cuffie ----------
function preparaAudio() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  dest = ctx.createMediaStreamDestination();
  setInterval(mostraRitardo, 500);
}
function mostraRitardo() {
  if (!ctx) return;
  const lat = ctx.outputLatency;
  const r = $('ritardo');
  if (typeof lat !== 'number') { r.textContent = 'Ritardo cuffie: non disponibile'; return; }
  r.textContent = 'Ritardo cuffie: ' + Math.round(lat * 1000) + ' ms';
  r.classList.toggle('male', T.forseAltoparlante(lat));
  if (T.forseAltoparlante(lat) && !recorder) stato('Il ritardo è molto basso: stai usando l\'altoparlante? Se hai le cuffie collegate, ricarica la pagina.');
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

// ---------- fotocamera (solo video, orizzontale) ----------
async function accendiCamera() {
  if (flusso) flusso.getTracks().forEach(t => t.stop());
  try {
    flusso = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { facingMode: $('camera').value, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
    $('specchio').srcObject = flusso;
    $('specchio').style.transform = $('camera').value === 'user' ? 'scaleX(-1)' : 'none';
  } catch (e) { stato('Fotocamera non disponibile: ' + e.message); }
}

// ---------- Play / Stop ----------
$('play').onclick = async () => { if (recorder) ferma(); else await parti(); };

async function parti() {
  const nome = $('loop').value;
  if (!nome) { stato('Scegli prima un loop (+ File).'); return; }
  const bpm = +$('bpm').value, click = Math.max(0, Math.round(+$('click').value));
  if (!(bpm >= 40 && bpm <= 250)) { stato('Scrivi il BPM del loop.'); return; }
  preparaAudio(); await ctx.resume();
  if (!flusso) await accendiCamera();
  if (!flusso) return;
  let buffer;
  try {
    const l = await tx('readonly', s => s.get(nome));
    buffer = await ctx.decodeAudioData(l.dati.slice(0));
  } catch (e) { stato('Non riesco a leggere il loop: ' + e.message); return; }

  latPlay = ctx.outputLatency || 0;
  const tipo = ['video/mp4', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
  const tutto = new MediaStream([...flusso.getVideoTracks(), ...dest.stream.getAudioTracks()]);
  pezzi = []; fileFatto = null; $('salva').style.display = 'none';
  recorder = new MediaRecorder(tutto, tipo ? { mimeType: tipo, videoBitsPerSecond: 8000000 } : undefined);
  recorder.ondataavailable = e => { if (e.data && e.data.size) pezzi.push(e.data); };
  recorder.onstop = finito;
  await new Promise(ok => { recorder.onstart = ok; recorder.start(1000); });
  inizioReg = new Date();
  try { await navigator.wakeLock?.request('screen'); } catch (e) {}

  // click e loop partono mezzo secondo dopo l'inizio della registrazione
  t0 = ctx.currentTime + 0.5;
  for (const c of T.clickDaSuonare(t0, bpm, click)) suonaClick(c.t, c.forte);
  const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true;
  s.connect(ctx.destination); s.connect(dest);
  s.start(T.inizioLoop(t0, bpm, click)); sorgenti.push(s);

  $('play').textContent = '■ Stop'; $('play').classList.add('ferma');
  stato('Registro… (cuffie ' + Math.round(latPlay * 1000) + ' ms)');
  const conta = () => {
    const b = T.battutaCorrente(ctx.currentTime, t0, bpm, click);
    $('conta').textContent = ctx.currentTime < t0 ? '' : (b < 0 ? b : 'BAR ' + b);
    animazione = requestAnimationFrame(conta);
  };
  conta();
}

function ferma() {
  sorgenti.forEach(s => { try { s.stop(); } catch (e) {} }); sorgenti = [];
  cancelAnimationFrame(animazione); $('conta').textContent = '';
  if (recorder && recorder.state !== 'inactive') recorder.stop();
  $('play').textContent = '● Play'; $('play').classList.remove('ferma');
}

function finito() {
  const tipo = recorder.mimeType || 'video/mp4';
  const ext = tipo.includes('webm') ? 'webm' : 'mp4';
  const nome = T.nomeFile(inizioReg || new Date(), latPlay, +$('bpm').value, Math.round(+$('click').value), ext);
  fileFatto = new File(pezzi, nome, { type: tipo.split(';')[0] });
  recorder = null;
  $('salva').style.display = 'block';
  stato('Fatto: ' + nome + '\nPremi «Salva il video».');
}

// il foglio di condivisione si apre solo dopo un tocco: per questo c'e' il pulsante "Salva"
$('salva').onclick = async () => {
  if (!fileFatto) return;
  try {
    if (navigator.canShare && navigator.canShare({ files: [fileFatto] })) {
      await navigator.share({ files: [fileFatto], title: fileFatto.name });
      stato('Salvato. Nome: ' + fileFatto.name);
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
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
document.addEventListener('touchstart', function primo() { preparaAudio(); ctx.resume(); accendiCamera();
  document.removeEventListener('touchstart', primo); }, { once: true });
