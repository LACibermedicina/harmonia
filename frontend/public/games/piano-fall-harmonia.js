/* harmonIA × Piano Fall — tocar no SEU instrumento.
 *  • Microfone: a nota tocada (ou cantada) é reconhecida e conta como apertar a tecla (YIN para uma nota,
 *    soma harmônica para acordes), com limpeza de ruído e sem disparar o próprio som do jogo.
 *  • Instrumentos: timbre, dica de DIGITAÇÃO (piano: dedos; violão/baixo: corda e casa; violino/cello:
 *    corda e dedo; trompete: pistos; sopros: posição aproximada) e oitava de leitura de cada um.
 *  • Voz: letra em karaokê (sílaba atual acesa), trilha de afinação em ondas (alvo × o que você canta),
 *    leitura em Hz/cents e um tom que reproduz a frequência captada (e tom guia opcional).
 *  • Recebe a composição aberta no harmonIA (postMessage) como uma música do jogo.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const PT = ["Dó", "Dó♯", "Ré", "Mi♭", "Mi", "Fá", "Fá♯", "Sol", "Lá♭", "Lá", "Si♭", "Si"];
  const EN = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  const nm = (m) => `${PT[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
  const LOW = 60, HIGH = 83; // teclado do jogo: Dó4–Si5

  // ------------------------------------------------------------------ instrumentos
  // shift = oitavas entre o som real e a leitura do jogo (violão/baixo/voz grave soam abaixo do escrito)
  const INST = {
    piano: { name: "Piano", shift: 0, timbre: "piano" }, guitar: { name: "Violão", shift: 12, timbre: "pluck", strings: [40, 45, 50, 55, 59, 64], sn: ["Mi", "Lá", "Ré", "Sol", "Si", "Mi"] },
    eguitar: { name: "Guitarra", shift: 12, timbre: "pluck", strings: [40, 45, 50, 55, 59, 64], sn: ["Mi", "Lá", "Ré", "Sol", "Si", "Mi"] },
    bass: { name: "Baixo", shift: 24, timbre: "bass", strings: [28, 33, 38, 43], sn: ["Mi", "Lá", "Ré", "Sol"] },
    violin: { name: "Violino", shift: 0, timbre: "bow", bowed: [55, 62, 69, 76], sn: ["Sol", "Ré", "Lá", "Mi"] },
    cello: { name: "Violoncelo", shift: 12, timbre: "bow", bowed: [36, 43, 50, 57], sn: ["Dó", "Sol", "Ré", "Lá"] },
    flute: { name: "Flauta", shift: 0, timbre: "flute", wind: "flute" }, clarinet: { name: "Clarinete (Si♭)", shift: 0, timbre: "clar", wind: "clarinet", transpose: 2 }, sax: { name: "Saxofone", shift: 0, timbre: "reed", wind: "sax" },
    trumpet: { name: "Trompete", shift: 0, timbre: "brass" }, voice: { name: "Voz (aguda)", shift: 0, timbre: "voice", voice: true },
    "voice-low": { name: "Voz (grave)", shift: 12, timbre: "voice", voice: true },
  };
  let inst = INST.piano, instId = "piano";
  const anyOct = () => $("hx-oct").checked;

  // ------------------------------------------------------------------ timbre do sintetizador
  const origPlay = synth.playNote.bind(synth);
  let silent = false; // notas vindas do microfone não tocam o sintetizador (evita realimentação)
  synth.playNote = function (midi, velocity = 0.85) {
    if (silent) return;
    if (!listening && !$("hx-hitsound").checked) return;
    if (inst.timbre === "piano") return origPlay(midi, velocity);
    this.init();
    if (this.activeVoices.has(midi)) this.stopNote(midi, true);
    const c = this.ctx, now = c.currentTime, f = this.midiToFreq(midi - inst.shift);
    const g = c.createGain(), flt = c.createBiquadFilter(); flt.type = "lowpass";
    const o1 = c.createOscillator(), o2 = c.createOscillator(), o3 = c.createOscillator(), g2 = c.createGain(), g3 = c.createGain();
    const T = inst.timbre;
    o1.type = { pluck: "triangle", bass: "triangle", bow: "sawtooth", flute: "sine", reed: "square", clar: "square", brass: "sawtooth", voice: "sawtooth" }[T] || "triangle";
    o2.type = T === "voice" ? "sawtooth" : "sine"; o3.type = "sine";
    o1.frequency.value = f; o2.frequency.value = T === "voice" ? f * 1.004 : f * 2; o3.frequency.value = 5.5; // o3 = vibrato
    g2.gain.value = T === "voice" ? 0.6 : 0.18; g3.gain.value = ["bow", "flute", "voice"].includes(T) ? f * 0.006 : 0;
    o3.connect(g3).connect(o1.frequency);
    flt.frequency.value = { pluck: f * 5, bass: 900, bow: 3200, flute: 2500, reed: 1800, clar: 1300, brass: 2600, voice: 1400 }[T] || 3000;
    if (T === "clar") g2.gain.value = 0.04; // clarinete: harmônicos pares fracos (som "oco")
    if (T === "voice") { const fm = c.createBiquadFilter(); fm.type = "peaking"; fm.frequency.value = 800; fm.gain.value = 10; fm.Q.value = 2; flt.connect(fm); fm.connect(g); } else flt.connect(g);
    const v = Math.max(0.1, velocity) * (T === "reed" || T === "clar" ? 0.35 : 0.6);
    const att = { pluck: 0.005, bass: 0.01, bow: 0.09, flute: 0.06, reed: 0.03, clar: 0.04, brass: 0.04, voice: 0.08 }[T] || 0.02;
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(v, now + att);
    if (T === "pluck" || T === "bass") g.gain.exponentialRampToValueAtTime(0.001, now + (T === "bass" ? 2.2 : 1.6));
    else g.gain.setTargetAtTime(v * 0.75, now + att, 0.3);
    o1.connect(flt); o2.connect(g2).connect(flt); g.connect(this.masterGain);
    o1.start(now); o2.start(now); o3.start(now);
    this.activeVoices.set(midi, { osc1: o1, osc2: o2, osc3: o3, voiceGain: g });
  };

  // ------------------------------------------------------------------ digitação
  let pianoFingers = new Map(); // id da nota → dedo (mão direita), calculado ao carregar a música
  function computePianoFingers() {
    pianoFingers = new Map();
    const ns = [...state.fallingNotes].sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);
    const white = (m) => { const pc = ((m % 12) + 12) % 12; const W = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]; return Math.floor(m / 12) * 7 + W[pc]; };
    let base = ns.length ? white(ns[0].midi) : 0; // polegar
    for (let i = 0; i < ns.length; i++) {
      const n = ns[i], w = white(n.midi);
      // acorde (mesmo início): distribui 1-3-5
      const chord = ns.filter((x) => Math.abs(x.startBeat - n.startBeat) < 0.02);
      if (chord.length > 1) { const sorted = chord.map((x) => x.midi).sort((a, b) => a - b); const k = sorted.indexOf(n.midi); pianoFingers.set(n.id, [1, 3, 5, 5][Math.min(3, k)] - (sorted.length === 2 && k === 1 ? 2 : 0)); base = white(sorted[0]); continue; }
      let f = w - base + 1;
      if (f < 1 || f > 5) { base = f < 1 ? w : w - 4; f = w - base + 1; } // nova posição da mão
      pianoFingers.set(n.id, f);
    }
  }
  const fretFor = (midi, strings) => {
    let best = null;
    strings.forEach((s0, i) => { const fr = midi - s0; if (fr >= 0 && fr <= 12) { const sc = fr + (fr > 4 ? 4 : 0) - i * 0.1; if (!best || sc < best.sc) best = { s: i, fr, sc }; } });
    return best;
  };
  function fretSvg(strings, names, pos) {
    const n = strings.length, W = 196, H = 18 + n * 13, fx = (f) => 30 + f * 32;
    let g = `<svg viewBox="0 0 ${W} ${H}"><rect x="28" y="8" width="164" height="${(n - 1) * 13}" fill="#1e293b" rx="3"/>`;
    for (let f = 0; f <= 5; f++) g += `<line x1="${fx(f)}" x2="${fx(f)}" y1="8" y2="${8 + (n - 1) * 13}" stroke="${f ? "#64748b" : "#e2e8f0"}" stroke-width="${f ? 1.2 : 3}"/>`;
    for (let i = 0; i < n; i++) { const y = 8 + (n - 1 - i) * 13; g += `<line x1="28" x2="192" y1="${y}" y2="${y}" stroke="#cbd5e1" stroke-width="${1 + (n - i) * 0.15}"/><text x="2" y="${y + 4}" font-size="10" fill="#94a3b8">${names[i]}</text>`; }
    if (pos) { const y = 8 + (n - 1 - pos.s) * 13, fr = Math.min(5, pos.fr); g += pos.fr === 0 ? `<circle cx="22" cy="${y}" r="5" fill="none" stroke="#22d3ee" stroke-width="2"/>` : `<circle cx="${fx(fr) - 16}" cy="${y}" r="6" fill="#22d3ee"/><text x="${fx(fr) - 16}" y="${y + 3.5}" font-size="9" text-anchor="middle" fill="#0f172a" font-weight="700">${pos.fr > 5 ? pos.fr : ""}</text>`; }
    return g + "</svg>";
  }
  const VALVES = ["0", "2", "1", "1+2", "2+3", "1+3", "1+2+3"];
  function trumpetValves(midi) { // série harmônica em Si♭ (som real)
    const partials = [58, 65, 70, 74, 77, 80, 82, 84];
    for (const p of partials) { const d = p - midi; if (d >= 0 && d <= 6) return VALVES[d]; }
    return "—";
  }
  // posições aproximadas (L = mão esquerda 1-2-3, R = mão direita 1-2-3) — referência visual simplificada
  const WIND = { sax: { 11: "L1", 9: "L1 L2", 7: "L1 L2 L3", 5: "L1 L2 L3 · R1", 4: "L1 L2 L3 · R1 R2", 2: "L1 L2 L3 · R1 R2 R3", 0: "L2", 10: "L1 + bis", 6: "L1 L2 L3 · R2", 1: "nenhum (aberto)", 3: "L1 L2 L3 · R1 R2 R3 + Mi♭", 8: "L1 L2 L3 + Sol♯" },
    flute: { 0: "L1 L2 L3 · R1 R2 R3 (polegar)", 2: "L1 L2 L3 · R1 R2 R3", 4: "L1 L2 L3 · R1 R2", 5: "L1 L2 L3 · R1", 7: "L1 L2 L3", 9: "L1 L2 (polegar)", 11: "L1 (polegar)", 10: "L1 · R1", 6: "L1 L2 L3 · R3", 1: "L2 L3 · R1 R2 R3", 3: "L1 L2 L3 · R1 R2 R3 + Mi♭", 8: "L1 L2 L3 + Sol♯" } };
  function windSvg(desc) {
    const on = (k) => desc.includes(k);
    const hole = (x, y, k) => `<circle cx="${x}" cy="${y}" r="7" fill="${on(k) ? "#22d3ee" : "none"}" stroke="#94a3b8" stroke-width="1.6"/><text x="${x}" y="${y + 20}" font-size="8" text-anchor="middle" fill="#64748b">${k}</text>`;
    return `<svg viewBox="0 0 196 46"><rect x="4" y="10" width="188" height="10" rx="5" fill="#1e293b"/>${hole(24, 15, "L1")}${hole(48, 15, "L2")}${hole(72, 15, "L3")}${hole(124, 15, "R1")}${hole(148, 15, "R2")}${hole(172, 15, "R3")}</svg>`;
  }
  function fingering(note) {
    const real = note.midi - inst.shift, pc = ((real % 12) + 12) % 12;
    if (inst.voice) return `<div class="hx-finger-txt">🎤 cante <b>${PT[pc]}</b> — ${(440 * Math.pow(2, (real - 69) / 12)).toFixed(1)} Hz${note.lyric ? ` · sílaba <b>“${note.lyric}”</b>` : ""}</div>`;
    if (instId === "piano") { const f = pianoFingers.get(note.id); return `<div class="hx-finger-txt">✋ mão direita · dedo <b>${f ?? "?"}</b> <span style="color:#94a3b8">(1 = polegar)</span></div>`; }
    if (inst.strings) { const p = fretFor(real, inst.strings); return fretSvg(inst.strings, inst.sn, p) + `<div class="hx-finger-txt">${p ? `corda <b>${inst.sn[p.s]}</b> (${inst.strings.length - p.s}ª) · ${p.fr ? `casa <b>${p.fr}</b>` : "<b>solta</b>"}` : "fora da extensão"}</div>`; }
    if (inst.bowed) {
      let best = null; inst.bowed.forEach((s0, i) => { const d = real - s0; if (d >= 0 && d <= 7 && (!best || d < best.d)) best = { i, d }; });
      if (!best) return `<div class="hx-finger-txt">fora da 1ª posição</div>`;
      const dedo = best.d === 0 ? "corda solta" : `dedo ${best.d <= 2 ? 1 : best.d <= 4 ? 2 : best.d === 5 ? 3 : 4}`;
      return fretSvg(inst.bowed, inst.sn, { s: best.i, fr: best.d <= 2 ? (best.d ? 1 : 0) : best.d <= 4 ? 2 : best.d === 5 ? 3 : 4 }) + `<div class="hx-finger-txt">corda <b>${inst.sn[best.i]}</b> · <b>${dedo}</b> (1ª posição)</div>`;
    }
    if (instId === "trumpet") { const v = trumpetValves(real); return `<svg viewBox="0 0 196 40">${[0, 1, 2].map((i) => `<rect x="${50 + i * 36}" y="6" width="24" height="28" rx="8" fill="${v.split("+").includes(String(i + 1)) ? "#22d3ee" : "#1e293b"}" stroke="#94a3b8"/><text x="${62 + i * 36}" y="25" font-size="12" text-anchor="middle" fill="#e2e8f0">${i + 1}</text>`).join("")}</svg><div class="hx-finger-txt">pistos <b>${v === "0" ? "nenhum (aberto)" : v}</b></div>`; }
    if (inst.wind === "clarinet") {
      const w = real + 2; // clarinete em Si♭: escrito = som real + 2 semitons
      const CL = { 7: "aberto (nenhum)", 5: "polegar", 4: "polegar · L1", 2: "polegar · L1 L2", 0: "polegar · L1 L2 L3", 11: "polegar · L1 L2 L3 · R1", 9: "polegar · L1 L2 L3 · R1 R2", 6: "polegar · L1 (chave lateral)", 1: "polegar · L1 L2 · chave lateral", 3: "polegar · L1 L2 L3 · R1 R2 R3 (chave Ré♯)", 10: "polegar · L1 L2 L3 · R1 (chave lateral)", 8: "polegar · L1 L2 L3 · R1 R2 R3 (chave Sol♯)" };
      let d, reg = "";
      if (w >= 71) { d = CL[(((w - 19) % 12) + 12) % 12] || "—"; reg = " + chave de registro (clarim: 12ª acima)"; }
      else if (w >= 68) d = { 68: "chave do Sol♯ (garganta)", 69: "chave do Lá (garganta)", 70: "chave do Lá + chave de registro" }[w];
      else d = CL[((w % 12) + 12) % 12] || "—";
      return windSvg(d) + `<div class="hx-finger-txt">escrito <b>${nm(w)}</b> (Si♭) · <b>${d}</b>${reg} <span style="color:#94a3b8">· aprox.</span></div>`;
    }
    if (inst.wind) { const d = WIND[inst.wind][pc] || "—"; return windSvg(d) + `<div class="hx-finger-txt">posição aprox.: <b>${d}</b></div>`; }
    return "";
  }

  // ------------------------------------------------------------------ letra (karaokê)
  function attachLyrics() {
    const song = SONGS_LIBRARY[state.songKey]; if (!song || song.isEndless) return;
    const ns = [...state.fallingNotes].sort((a, b) => a.startBeat - b.startBeat || b.midi - a.midi);
    const melody = ns.filter((n, i) => i === 0 || Math.abs(n.startBeat - ns[i - 1].startBeat) > 0.02); // nota mais aguda de cada ataque
    if (song.lyrics) { const syl = song.lyrics.split(/[\s-]+/).filter(Boolean); let k = 0; melody.forEach((n) => { n.lyric = syl[k++] || ""; }); }
    else if (song.notes[0] && song.notes[0][3] !== undefined) state.fallingNotes.forEach((n, i) => { n.lyric = song.notes[i][3] || ""; });
    else melody.forEach((n) => (n.lyric = PT[((n.midi - inst.shift) % 12 + 12) % 12])); // solfejo
  }
  function drawLyrics() {
    const box = $("hx-lyrics");
    if (!inst.voice || !state.isStarted) { box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    const ns = state.fallingNotes.filter((n) => n.lyric).sort((a, b) => a.startBeat - b.startBeat);
    const i = Math.max(0, ns.findIndex((n) => !n.hit && !n.missed && n.startBeat + n.duration >= state.currentBeat - 0.1));
    const from = Math.max(0, i - 3), to = Math.min(ns.length, i + 7);
    box.innerHTML = ns.slice(from, to).map((n, k) => (from + k === i ? `<b>${n.lyric}</b>` : from + k < i ? `<span style="opacity:.45">${n.lyric}</span>` : `<i>${n.lyric}</i>`)).join(" ");
  }

  // ------------------------------------------------------------------ microfone → nota
  let mic = null;
  const held = new Map(); // nota do jogo → quadros sem ouvir
  const cand = new Map();
  const pitchHist = []; // {t, m (midi fracionário) | null}
  let monitor = null, guide = null;
  function laneFor(mReal) {
    const m = mReal + inst.shift;
    if (!anyOct()) return m >= LOW && m <= HIGH ? m : null;
    const pc = ((m % 12) + 12) % 12;
    // prefere a nota esperada perto da linha de acerto com a mesma classe de altura
    const pend = state.fallingNotes.filter((n) => !n.hit && !n.missed && ((n.midi % 12) + 12) % 12 === pc && Math.abs(n.startBeat - state.currentBeat) < 1.2)
      .sort((a, b) => Math.abs(a.startBeat - state.currentBeat) - Math.abs(b.startBeat - state.currentBeat))[0];
    if (pend) return pend.midi;
    let best = null; for (let k = LOW; k <= HIGH; k++) if (k % 12 === pc && (best === null || Math.abs(k - m) < Math.abs(best - m))) best = k;
    return best;
  }
  function yin(buf, sr) {
    const n = buf.length, half = n >> 1; let rms = 0; for (let i = 0; i < n; i++) rms += buf[i] * buf[i]; rms = Math.sqrt(rms / n);
    if (rms < 0.01) return null;
    const minL = Math.floor(sr / 1100), maxL = Math.min(half - 1, Math.floor(sr / 60));
    const d = new Float32Array(maxL + 1); for (let l = minL; l <= maxL; l++) { let s = 0; for (let i = 0; i < half; i++) { const x = buf[i] - buf[i + l]; s += x * x; } d[l] = s; }
    let run = 0; const cm = new Float32Array(maxL + 1); for (let l = minL; l <= maxL; l++) { run += d[l]; cm[l] = run ? (d[l] * (l - minL + 1)) / run : 1; }
    let b = -1; for (let l = minL + 1; l < maxL; l++) if (cm[l] < 0.15 && cm[l] <= cm[l + 1]) { b = l; break; }
    if (b < 0) return null;
    const a = cm[b - 1], c0 = cm[b], c2 = cm[b + 1], sh = (a - c2) / (2 * (a - 2 * c0 + c2) || 1);
    return { f: sr / (b + (isFinite(sh) ? sh : 0)), clarity: 1 - c0, rms };
  }
  // várias notas: soma harmônica com subtração (piano/violão em acordes)
  function multi(mag, hz, first) {
    const S = Float32Array.from(mag), out = [];
    const amp = (f) => { const i = Math.round(f / hz); return i > 0 && i < S.length ? Math.max(S[i - 1], S[i], S[i + 1] || 0) : 0; };
    for (let v = 0; v < 4; v++) {
      let best = 0, bm = 0;
      for (let m = 36; m <= 96; m += 0.2) { const f0 = 440 * Math.pow(2, (m - 69) / 12); let sc = 0, pen = 0; for (let h = 1; h <= 8; h++) sc += amp(f0 * h) / Math.pow(h, 0.8); for (let h = 1; h <= 3; h++) pen += amp(f0 * (h - 0.5)); sc -= 0.55 * pen; if (sc > best) { best = sc; bm = m; } }
      if (!bm || (out.length && best < out[0].s * 0.4)) break;
      out.push({ m: Math.round(bm), s: best });
      const f0 = 440 * Math.pow(2, (bm - 69) / 12); for (let h = 1; h <= 10; h++) { const i = Math.round((f0 * h) / hz); for (let j = i - 2; j <= i + 2; j++) if (j > 0 && j < S.length) S[j] *= 0.12; }
    }
    if (first !== null && !out.some((o) => o.m === first)) out.unshift({ m: first, s: 1 });
    return out.map((o) => o.m);
  }
  async function startMic() {
    synth.init();
    const c = synth.ctx;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
    const src = c.createMediaStreamSource(stream);
    const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 50;
    const an = c.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0; src.connect(hp).connect(an); // NÃO vai para os alto-falantes
    const td = new Float32Array(2048), db = new Float32Array(an.frequencyBinCount), mag = new Float32Array(an.frequencyBinCount);
    const floor = new Float32Array(an.frequencyBinCount).fill(1e-6), hz = c.sampleRate / an.fftSize;
    // tom que reproduz a frequência captada (monitor) e tom guia
    const mo = c.createOscillator(), mg = c.createGain(); mo.type = "triangle"; mg.gain.value = 0; mo.connect(mg).connect(synth.masterGain); mo.start();
    const go = c.createOscillator(), gg = c.createGain(); go.type = "sine"; gg.gain.value = 0; go.connect(gg).connect(synth.masterGain); go.start();
    monitor = { mo, mg }; guide = { go, gg };
    let smoothF = 0;
    const timer = setInterval(() => {
      an.getFloatTimeDomainData(td); an.getFloatFrequencyData(db);
      for (let i = 0; i < db.length; i++) { const m = Math.pow(10, db[i] / 20); floor[i] = m < floor[i] ? floor[i] * 0.7 + m * 0.3 : Math.min(m, floor[i] * 1.003 + 1e-8); mag[i] = Math.max(0, m - 2 * floor[i]); }
      const p = yin(td, c.sampleRate);
      const now = performance.now() / 1000;
      let main = null;
      if (p && p.clarity > 0.62) { main = 69 + 12 * Math.log2(p.f / 440); smoothF = smoothF ? smoothF * 0.6 + p.f * 0.4 : p.f; } else smoothF = 0;
      pitchHist.push({ t: now, m: main }); while (pitchHist.length && pitchHist[0].t < now - 5) pitchHist.shift();
      // monitor: reproduz a frequência que está sendo captada
      const monOn = $("hx-monitor").checked && inst.voice && smoothF;
      mo.frequency.setTargetAtTime(smoothF || 220, c.currentTime, 0.02); mg.gain.setTargetAtTime(monOn ? 0.08 : 0, c.currentTime, 0.04);
      // notas reconhecidas (acorde se a música tiver notas simultâneas)
      const chordy = state.fallingNotes.some((n, i, a) => i && Math.abs(n.startBeat - a[i - 1].startBeat) < 0.02);
      let heard = [];
      if (main !== null) heard = chordy && !inst.voice && !inst.bowed && !inst.wind && instId !== "trumpet" ? multi(mag, hz, Math.round(main)) : [Math.round(main)];
      const lanes = new Set(heard.map(laneFor).filter((x) => x !== null));
      for (const l of lanes) {
        if (held.has(l)) { held.set(l, 0); continue; }
        const k = (cand.get(l) || 0) + 1; cand.set(l, k);
        if (k >= 2) { cand.delete(l); held.set(l, 0); silent = true; try { handleNoteOn(l, Math.min(1, 0.4 + p.rms * 6)); } finally { silent = false; } state.keyElements.get(l)?.classList.add("key-mic"); }
      }
      for (const k of [...cand.keys()]) if (!lanes.has(k)) cand.delete(k);
      // nota SUSTENTADA (voz, sopro, arco): segue valendo quando o bloco chega à linha
      if (state.isPlaying) for (const l of held.keys()) {
        const due = state.fallingNotes.some((n) => n.midi === l && !n.hit && !n.missed && Math.abs(n.startBeat - state.currentBeat) <= 0.3);
        if (due) evaluateNoteHit(l);
      }
      for (const [l, miss] of [...held]) if (!lanes.has(l)) { if (miss + 1 >= 4) { held.delete(l); handleNoteOff(l); state.keyElements.get(l)?.classList.remove("key-mic"); } else held.set(l, miss + 1); }
      // tom guia: a próxima nota esperada, baixinho
      const nx = nextNote();
      const gOn = $("hx-guide").checked && nx && state.isPlaying;
      if (nx) go.frequency.setTargetAtTime(440 * Math.pow(2, (nx.midi - inst.shift - 69) / 12), c.currentTime, 0.05);
      gg.gain.setTargetAtTime(gOn ? 0.035 : 0, c.currentTime, 0.08);
      $("hx-readout").textContent = main !== null ? `${nm(Math.round(main))}  ${p.f.toFixed(1)} Hz  ${((main - Math.round(main)) * 100 >= 0 ? "+" : "")}${Math.round((main - Math.round(main)) * 100)} cents` : "· · ·  (cante ou toque)";
    }, 30);
    return { stop() { clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); try { mo.stop(); go.stop(); } catch (e) { /* */ } held.forEach((_, l) => handleNoteOff(l)); held.clear(); monitor = guide = null; } };
  }
  $("hx-mic").addEventListener("click", async () => {
    const b = $("hx-mic");
    if (mic) { mic.stop(); mic = null; b.classList.remove("on"); $("hx-mic-t").textContent = "Tocar no instrumento"; layout(); return; }
    try { mic = await startMic(); b.classList.add("on"); $("hx-mic-t").textContent = "Ouvindo seu " + (inst.voice ? "canto" : "instrumento"); layout(); }
    catch (e) { $("hx-mic-t").textContent = "Sem permissão do microfone"; }
  });

  // ------------------------------------------------------------------ trilha de afinação (ondas)
  const pcv = $("hx-pitch-cv"), px = pcv.getContext("2d");
  function bpmNow() { const s = SONGS_LIBRARY[state.songKey]; return (s ? s.bpm : 100) * state.speedMultiplier; }
  function drawPitch() {
    const box = $("hx-pitch"); if (box.classList.contains("hidden")) return;
    const W = pcv.clientWidth, H = pcv.clientHeight; if (pcv.width !== W * 2) { pcv.width = W * 2; pcv.height = H * 2; }
    px.setTransform(2, 0, 0, 2, 0, 0); px.clearRect(0, 0, W, H);
    const now = performance.now() / 1000, span = 5, nowX = W * 0.7;
    // faixa de alturas: em torno das notas visíveis
    const vis = state.fallingNotes.filter((n) => Math.abs(n.startBeat - state.currentBeat) < 8).map((n) => n.midi - inst.shift);
    const hist = pitchHist.filter((p) => p.m !== null).map((p) => p.m);
    const all = vis.concat(hist); let lo = Math.min(...all, 60) - 2, hi = Math.max(...all, 72) + 2; if (hi - lo < 14) { const c = (hi + lo) / 2; lo = c - 7; hi = c + 7; }
    const y = (m) => H - 8 - ((m - lo) / (hi - lo)) * (H - 22);
    for (let m = Math.ceil(lo); m <= hi; m++) { const isC = ((m % 12) + 12) % 12 === 0; px.strokeStyle = isC ? "rgba(148,163,184,.25)" : "rgba(148,163,184,.07)"; px.beginPath(); px.moveTo(0, y(m)); px.lineTo(W, y(m)); px.stroke(); if (isC) { px.fillStyle = "#64748b"; px.font = "9px Inter"; px.fillText(nm(m), 4, y(m) - 2); } }
    // notas-alvo (barras) — tempo musical convertido em segundos
    const spb = 60 / bpmNow(), pps = (W - nowX) / 2.2;
    for (const n of state.fallingNotes) {
      const t0 = (n.startBeat - state.currentBeat) * spb, t1 = t0 + n.duration * spb;
      const x0 = nowX + t0 * pps, x1 = nowX + t1 * pps; if (x1 < 0 || x0 > W) continue;
      const yy = y(n.midi - inst.shift);
      px.fillStyle = n.hit ? "rgba(52,211,153,.55)" : n.missed ? "rgba(244,63,94,.45)" : "rgba(129,140,248,.55)";
      px.beginPath(); px.roundRect ? px.roundRect(x0, yy - 5, Math.max(4, x1 - x0 - 2), 10, 5) : px.rect(x0, yy - 5, Math.max(4, x1 - x0 - 2), 10); px.fill();
      if (n.lyric && inst.voice) { px.fillStyle = "#e2e8f0"; px.font = "bold 10px Inter"; px.fillText(n.lyric, x0 + 2, yy - 8); }
    }
    // a sua voz/instrumento: onda que navega entre as notas
    px.lineWidth = 3; px.strokeStyle = "#22d3ee"; px.shadowColor = "#22d3ee"; px.shadowBlur = 10; px.beginPath();
    let pen = false;
    for (const p of pitchHist) { const x = nowX - (now - p.t) * ((nowX) / span); if (p.m === null) { pen = false; continue; } const yy = y(p.m); if (!pen) { px.moveTo(x, yy); pen = true; } else px.lineTo(x, yy); }
    px.stroke(); px.shadowBlur = 0;
    px.strokeStyle = "rgba(253,224,71,.8)"; px.lineWidth = 1.5; px.beginPath(); px.moveTo(nowX, 0); px.lineTo(nowX, H); px.stroke();
  }

  // ------------------------------------------------------------------ dica (próxima nota)
  function nextNote() {
    return state.fallingNotes.filter((n) => !n.hit && !n.missed && n.startBeat >= state.currentBeat - 0.6).sort((a, b) => a.startBeat - b.startBeat || b.midi - a.midi)[0] || null;
  }
  let lastCoach = "";
  function drawCoach() {
    const card = $("hx-coach");
    const n = state.isStarted ? nextNote() : null;
    card.classList.toggle("hidden", !n);
    if (!n) return;
    const key = `${n.id}|${instId}`; if (key === lastCoach) return; lastCoach = key;
    const real = n.midi - inst.shift;
    $("hx-coach-t").textContent = `${inst.name} · próxima nota`;
    $("hx-coach-big").innerHTML = `${nm(real)}<small>${EN[((real % 12) + 12) % 12]}${Math.floor(real / 12) - 1}${inst.shift ? ` · lida como ${nm(n.midi)}` : ""}</small>`;
    $("hx-finger").innerHTML = fingering(n);
  }
  function layout() {
    $("hx-pitch").classList.toggle("hidden", !(inst.voice || mic));
    lastCoach = "";
  }

  // ------------------------------------------------------------------ ganchos no jogo
  const origLoad = loadSong;
  loadSong = function (k) { origLoad(k); attachLyrics(); computePianoFingers(); lastCoach = ""; };
  const origRender = renderCanvas;
  renderCanvas = function () {
    origRender();
    // sílabas dentro dos blocos (voz)
    if (inst.voice) {
      const W = canvas.clientWidth, H = canvas.clientHeight, ppb = Math.max(75, H * 0.24), hitY = H - 10;
      ctx.save(); ctx.font = "bold 13px Inter"; ctx.textAlign = "center"; ctx.fillStyle = "#0f172a";
      for (const n of state.fallingNotes) { if (!n.lyric) continue; const m = state.keyMetrics.get(n.midi); if (!m) continue; const yb = hitY - (n.startBeat - state.currentBeat) * ppb; if (yb < 0 || yb > H + 40) continue; ctx.fillText(n.lyric, m.x + m.width / 2, yb - 8); }
      ctx.restore();
    }
    drawCoach(); drawLyrics(); drawPitch();
  };
  $("hx-inst").addEventListener("change", (e) => {
    instId = e.target.value; inst = INST[instId];
    $("hx-oct").checked = instId !== "piano";
    attachLyrics(); lastCoach = ""; layout();
    try { localStorage.setItem("harmonia.game.inst", instId); } catch (er) { /* */ }
  });
  try { const sv = localStorage.getItem("harmonia.game.inst"); if (sv && INST[sv]) { $("hx-inst").value = sv; instId = sv; inst = INST[sv]; $("hx-oct").checked = sv !== "piano"; } } catch (er) { /* */ }
  const params = new URLSearchParams(location.search);
  if (params.get("inst") && INST[params.get("inst")]) { instId = params.get("inst"); inst = INST[instId]; $("hx-inst").value = instId; $("hx-oct").checked = instId !== "piano"; }

  // ------------------------------------------------------------------ música vinda do harmonIA
  function addSong(key, song, select = true) {
    // leva a melodia para o teclado do jogo (Dó4–Si5) por oitavas
    const ps = song.notes.map((n) => n[0]).sort((a, b) => a - b), med = ps[Math.floor(ps.length / 2)] || 66;
    const sh = Math.round((71 - med) / 12) * 12;
    song.notes = song.notes.map((n) => { let m = n[0] + sh; while (m < LOW) m += 12; while (m > HIGH) m -= 12; return [m, n[1], n[2], n[3]]; }).sort((a, b) => a[1] - b[1]);
    SONGS_LIBRARY[key] = song;
    if (!SONG_KEYS.includes(key)) SONG_KEYS.unshift(key);
    let opt = songSelect.querySelector(`option[value="${key}"]`);
    if (!opt) { opt = document.createElement("option"); opt.value = key; songSelect.prepend(opt); }
    opt.textContent = `🎼 ${song.title}`;
    if (select) { songSelect.value = key; loadSong(key); }
  }
  addEventListener("message", (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== "harmonia:song") return;
    const s = e.data.song; if (!s || !s.notes || !s.notes.length) return;
    addSong("harmonia", { title: s.title || "Minha composição", bpm: s.bpm || 96, notes: s.notes }, e.data.select !== false);
    if (s.instrument && INST[s.instrument]) { $("hx-inst").value = s.instrument; $("hx-inst").dispatchEvent(new Event("change")); }
  });
  // ------------------------------------------------------------------ ajustes só quando pedidos
  const slot = $("hx-slot-game");
  [["Modo", "mode-select"], ["Velocidade", "speed-select"], ["Rótulos das teclas", "toggle-labels-btn"]].forEach(([lb, id]) => {
    const el = $(id); if (!el) return; const w = document.createElement("label"); w.style.display = "grid"; w.style.gap = "3px";
    const t = document.createElement("span"); t.textContent = lb; t.style.color = "#94a3b8"; w.append(t, el); slot.append(w);
  });
  const drawer = $("hx-settings"), gear = $("hx-gear");
  const setDrawer = (on) => { drawer.classList.toggle("hidden", !on); gear.classList.toggle("on", on); };
  gear.addEventListener("click", () => setDrawer(drawer.classList.contains("hidden")));
  $("hx-set-x").addEventListener("click", () => setDrawer(false));

  // ------------------------------------------------------------------ equalização
  let eq = null;
  function ensureEq() {
    synth.init();
    if (eq) return eq;
    const c = synth.ctx;
    const lo = c.createBiquadFilter(); lo.type = "lowshelf"; lo.frequency.value = 250;
    const mid = c.createBiquadFilter(); mid.type = "peaking"; mid.frequency.value = 1200; mid.Q.value = 0.9;
    const hi = c.createBiquadFilter(); hi.type = "highshelf"; hi.frequency.value = 4000;
    const out = c.createGain(); const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6;
    try { synth.masterGain.disconnect(); } catch (e) { /* */ }
    synth.masterGain.connect(lo); lo.connect(mid); mid.connect(hi); hi.connect(comp); comp.connect(out); out.connect(c.destination);
    eq = { lo, mid, hi, out };
    applyEq(); return eq;
  }
  function applyEq() {
    if (!eq) return;
    eq.lo.gain.value = +$("hx-eq-l").value; eq.mid.gain.value = +$("hx-eq-m").value; eq.hi.gain.value = +$("hx-eq-h").value;
    eq.out.gain.value = (+$("hx-vol").value / 100) * 1.2;
    ["hx-eq-l", "hx-eq-m", "hx-eq-h"].forEach((id) => { const o = $(id).nextElementSibling; if (o) o.textContent = `${+$(id).value > 0 ? "+" : ""}${$(id).value} dB`; });
    try { localStorage.setItem("harmonia.game.eq." + instId, JSON.stringify(["hx-eq-l", "hx-eq-m", "hx-eq-h", "hx-vol"].map((id) => +$(id).value))); } catch (e) { /* */ }
  }
  ["hx-eq-l", "hx-eq-m", "hx-eq-h", "hx-vol"].forEach((id) => $(id).addEventListener("input", () => { ensureEq(); applyEq(); }));
  document.addEventListener("pointerdown", () => ensureEq(), { once: true });
  document.addEventListener("keydown", () => ensureEq(), { once: true });

  // ------------------------------------------------------------------ pré-configuração por instrumento
  // (o comportamento mais adequado já vem ligado; os ajustes ficam no ⚙)
  const PRESET = {
    piano: { oct: false, monitor: false, guide: false, hit: true, labels: "both", eq: [0, 0, 0] },
    guitar: { oct: true, monitor: false, guide: false, hit: true, labels: "pt", eq: [2, 0, 2] }, eguitar: { oct: true, monitor: false, guide: false, hit: true, labels: "pt", eq: [0, 2, 3] },
    bass: { oct: true, monitor: false, guide: false, hit: true, labels: "pt", eq: [6, 0, -4] },
    violin: { oct: true, monitor: false, guide: true, hit: false, labels: "pt", eq: [-2, 2, 2] }, cello: { oct: true, monitor: false, guide: true, hit: false, labels: "pt", eq: [3, 1, -2] },
    flute: { oct: true, monitor: false, guide: true, hit: false, labels: "pt", eq: [-3, 1, 2] }, clarinet: { oct: true, monitor: false, guide: true, hit: false, labels: "pt", eq: [1, 2, -1] },
    sax: { oct: true, monitor: false, guide: true, hit: false, labels: "pt", eq: [0, 3, 0] }, trumpet: { oct: true, monitor: false, guide: true, hit: false, labels: "pt", eq: [-2, 3, 1] },
    voice: { oct: true, monitor: true, guide: true, hit: false, labels: "pt", eq: [-2, 3, 1] }, "voice-low": { oct: true, monitor: true, guide: true, hit: false, labels: "pt", eq: [2, 2, -1] },
  };
  function applyPreset(id) {
    const p = PRESET[id] || PRESET.piano;
    $("hx-oct").checked = p.oct; $("hx-monitor").checked = p.monitor; $("hx-guide").checked = p.guide; $("hx-hitsound").checked = p.hit;
    let saved = null; try { saved = JSON.parse(localStorage.getItem("harmonia.game.eq." + id) || "null"); } catch (e) { /* */ }
    const v = saved || [...p.eq, +$("hx-vol").value];
    $("hx-eq-l").value = v[0]; $("hx-eq-m").value = v[1]; $("hx-eq-h").value = v[2]; if (v[3] !== undefined) $("hx-vol").value = v[3];
    if (state.labelMode !== p.labels) { state.labelMode = p.labels; updateKeyLabelsDisplay(); }
    $("hx-preset").textContent = `pré-configurado para ${INST[id]?.name || id}`;
    applyEq();
  }
  $("hx-eq-reset").addEventListener("click", () => { try { localStorage.removeItem("harmonia.game.eq." + instId); } catch (e) { /* */ } applyPreset(instId); });
  $("hx-inst").addEventListener("change", () => applyPreset(instId));

  // ------------------------------------------------------------------ ouvir a música (o jogo toca sozinho)
  let listening = false;
  const playing = new Map();
  const origUpdate = updateGame;
  updateGame = function (dt) {
    if (listening && state.isPlaying) {
      const spb = 60 / bpmNow();
      for (const n of state.fallingNotes) if (!n.hit && !n.missed && n.startBeat <= state.currentBeat) {
        n.hit = true; n.listened = true; synth.playNote(n.midi, 0.75); state.keyElements.get(n.midi)?.classList.add("active");
        const m = state.keyMetrics.get(n.midi); if (m) spawnParticles(m.x + m.width / 2, canvas.clientHeight - 16, m.color, 8);
        clearTimeout(playing.get(n.midi)); playing.set(n.midi, setTimeout(() => { synth.stopNote(n.midi); state.keyElements.get(n.midi)?.classList.remove("active"); }, Math.max(120, n.duration * spb * 1000 - 40)));
      }
      state.waitingForInput = false;
    }
    return origUpdate(dt);
  };
  const origFinish = finishGame;
  finishGame = function (completed) {
    if (listening) { listening = false; $("hx-listen").classList.remove("on"); state.isPlaying = false; state.isStarted = false; updatePlayPauseUI(); loadSong(state.songKey); return; }
    return origFinish(completed);
  };
  $("hx-listen").addEventListener("click", () => {
    listening = !listening; $("hx-listen").classList.toggle("on", listening);
    ensureEq();
    if (listening) { overlayBanner.classList.add("hidden"); summaryModal.classList.add("hidden"); state.isStarted = true; loadSong(songSelect.value); state.isPlaying = true; state.lastFrameTime = performance.now(); updatePlayPauseUI(); }
    else { state.isPlaying = false; updatePlayPauseUI(); loadSong(state.songKey); state.isStarted = false; }
  });
  // pontuação não conta no modo ouvir
  const origHud = updateHUD; updateHUD = function () { if (listening) return; return origHud(); };

  applyPreset(instId);
  if (window.parent !== window) window.parent.postMessage({ type: "harmonia:game-ready" }, location.origin);
  layout();
  setTimeout(() => { attachLyrics(); computePianoFingers(); }, 300);
})();
