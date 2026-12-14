// tempi.js — calcoli di B3 Fuori (14/12), senza niente di pagina: provati con `node --test tempi.test.mjs`.
(function () {
  const due = n => String(n).padStart(2, '0');

  // durata di una battuta (4/4) in secondi
  function battutaS(bpm) { return 4 * 60 / bpm; }

  // "B3 fuori 2026-12-14 15-30-05 lat=176 bpm=130 click=4.mp4": il Mac legge da qui ritardo, BPM e click
  // gira = l'anteprima era girata (⇆): il Mac raddrizza il video come lo vedeva Giuseppe
  function nomeFile(d, latS, bpm, click, ext, gira) {
    const data = `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())} ${due(d.getHours())}-${due(d.getMinutes())}-${due(d.getSeconds())}`;
    const lat = Math.round((latS || 0) * 1000);
    return `B3 fuori ${data} lat=${lat} bpm=${Number(bpm)} click=${click}${gira ? ' gira=1' : ''}.${ext}`;
  }

  // battuta che si sta sentendo: durante i click -click..-1, poi 1, 2, 3...
  function battutaCorrente(t, t0, bpm, click) {
    const n = Math.floor((t - t0) / battutaS(bpm) + 1e-9);
    return n < click ? n - click : n - click + 1;
  }

  // un click per battito, il primo di ogni battuta "forte"
  function clickDaSuonare(t0, bpm, battute) {
    const b = 60 / bpm, out = [];
    for (let i = 0; i < battute * 4; i++) out.push({ t: t0 + i * b, forte: i % 4 === 0 });
    return out;
  }

  // il loop parte quando finiscono le battute di click
  function inizioLoop(t0, bpm, click) { return t0 + click * battutaS(bpm); }

  // outputLatency molto basso = suono dall'altoparlante (o cuffie collegate dopo aver aperto la pagina)
  function forseAltoparlante(latS) { return typeof latS === 'number' && latS < 0.05; }

  globalThis.Tempi = { battutaS, nomeFile, battutaCorrente, clickDaSuonare, inizioLoop, forseAltoparlante };
})();
