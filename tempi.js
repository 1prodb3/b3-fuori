// tempi.js — calcoli di B3 Fuori (14/12), senza niente di pagina: provati con `node --test tempi.test.mjs`.
(function () {
  const due = n => String(n).padStart(2, '0');

  // durata di una battuta (4/4) in secondi
  function battutaS(bpm) { return 4 * 60 / bpm; }

  // "B3 fuori 2026-12-14 15-30-05 lat=176 bpm=130 click=4.mp4": il Mac legge da qui ritardo, BPM e click
  // gira = l'anteprima era girata (⇆): il Mac raddrizza il video come lo vedeva Giuseppe
  function nomeFile(d, latS, bpm, click, ext, gira, geo) {
    const data = `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())} ${due(d.getHours())}-${due(d.getMinutes())}-${due(d.getSeconds())}`;
    const lat = Math.round((latS || 0) * 1000);
    // (15/12) geo = posizione del telefono al Play (4 decimali ~ 10 m) → a casa diventa la riga LOC
    const pos = geo ? ` geo=${geo.lat.toFixed(4)},${geo.lon.toFixed(4)}` : '';
    return `B3 fuori ${data} lat=${lat} bpm=${Number(bpm)} click=${click}${gira ? ' gira=1' : ''}${pos}.${ext}`;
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

  // (14/12) controlli dopo lo Stop, per non tornare a casa con video inutilizzabili.
  // d: larg, alt (video) · campioni, conFaccia (fotogrammi controllati / con faccia) · largFaccia (mediana, 0-1)
  //    luce, luceFaccia (0-1) · durataDopoLoop, durataLoop (s) · lat (s) · audio (bool)
  function valutaRipresa(d) {
    const r = [];
    const voce = (chiave, esito, testo) => r.push({ chiave, esito, testo });
    const quota = d.campioni ? d.conFaccia / d.campioni : 0;
    if (quota < 0.8) voce('faccia', 'no', `Faccia trovata solo nel ${Math.round(quota * 100)}% del video`);
    else if (d.largFaccia < 0.1) voce('faccia', 'no', 'Faccia troppo piccola: avvicina il telefono');
    else voce('faccia', 'si', `Faccia trovata (${Math.round(quota * 100)}%)`);
    if (d.larg > d.alt) voce('orizzontale', 'si', 'Orizzontale');
    else voce('orizzontale', 'no', 'Il video è verticale: gira il telefono');
    if (d.luce < 0.18) voce('luce', 'no', 'Troppo buio');
    else if (d.luceFaccia < 0.25 && d.luceFaccia < d.luce * 0.6) voce('luce', 'attenzione', 'Controluce: la faccia è scura');
    else voce('luce', 'si', 'Luce');
    const quante = d.battute ? `${d.battute} battute` : 'il loop';
    if (d.durataDopoLoop >= d.durataLoop) voce('lunghezza', 'si', d.battute ? `${quante} registrate` : 'Un giro intero del loop');
    else voce('lunghezza', 'no', `Non arrivato alla fine delle ${quante} (${Math.max(0, d.durataDopoLoop).toFixed(0)} s su ${d.durataLoop.toFixed(0)})`);
    if (!(d.lat > 0)) voce('cuffie', 'no', 'Ritardo delle cuffie non letto');
    else if (d.ascolto === 'altoparlante') {   // (15/12) senza cuffie, scelto apposta
      if (forseAltoparlante(d.lat)) voce('cuffie', 'si', `Altoparlante (${Math.round(d.lat * 1000)} ms)`);
      else voce('cuffie', 'attenzione', `Hai scelto Altoparlante ma sembrano collegate le cuffie (${Math.round(d.lat * 1000)} ms)`);
    }
    else if (forseAltoparlante(d.lat)) voce('cuffie', 'attenzione', `Altoparlante? (${Math.round(d.lat * 1000)} ms): se avevi le cuffie, rifalla`);
    else voce('cuffie', 'si', `Cuffie (${Math.round(d.lat * 1000)} ms)`);
    if (d.audio) voce('audio', 'si', 'Riferimento per la sincronia');
    else voce('audio', 'no', "Manca l'audio di riferimento");
    if (d.posizione === true) voce('posizione', 'si', 'Posizione trovata (per la riga LOC)');
    else if (d.posizione === false) voce('posizione', 'attenzione', 'Posizione non trovata: LOC andrà scritto a mano');
    return r;
  }

  // (15/12) cosa mostrare in grande: durante i click il conto alla rovescia dei battiti (4 3 2 1), poi BAR n
  function testoConteggio(t, t0, bpm, click, battute) {
    if (t < t0) return '';
    const totale = click * 4, i = Math.floor((t - t0) / (60 / bpm) + 1e-9);
    if (i < totale) return String(totale - i);
    return 'BAR ' + Math.min(battutaCorrente(t, t0, bpm, click), battute);
  }

  // (15/12) conta quante battute Giuseppe vuole registrare, non quanto dura il file (export con stems: minuti)
  function durataBattute(bpm, battute) { return battute * battutaS(bpm); }
  // istante (orologio audio) in cui la ripresa si ferma da sola: click + battute + margine
  function fineAutomatica(t0, bpm, click, battute, margine) { return inizioLoop(t0, bpm, click) + durataBattute(bpm, battute) + margine; }

  globalThis.Tempi = { battutaS, nomeFile, battutaCorrente, clickDaSuonare, inizioLoop, forseAltoparlante, valutaRipresa, durataBattute, fineAutomatica, testoConteggio };
})();
