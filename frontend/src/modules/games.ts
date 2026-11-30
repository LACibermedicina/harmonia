// Área de jogos de aprendizagem: o Piano Fall (estilo Tetris) roda num quadro dentro do app e pode
// receber a composição aberta (melodia + letra). No jogo dá para tocar no PRÓPRIO instrumento:
// o microfone reconhece a nota e conta como apertar a tecla.
import { h } from "../core/ui";
import { store } from "../core/store";
import { analyze } from "../core/analysis";

export const GAMES = [
  { id: "piano-fall", title: "Piano Fall", subtitle: "notas caindo estilo Tetris", src: "/games/piano-fall.html", emoji: "🎹",
    desc: "Toque a nota quando o bloco chega à linha — no teclado da tela, no teclado do computador, num teclado MIDI ou no seu instrumento pelo microfone (voz, violão, violino, flauta, sax, trompete…). Modo Treino espera você acertar; Arcade mantém o ritmo." },
];

const INST_MAP: Record<string, string> = { piano: "piano", guitar: "guitar", eguitar: "eguitar", ebass: "bass", contrabass: "bass", violin: "violin", viola: "violin", cello: "cello", flute: "flute", sax: "sax", clarinet: "sax", oboe: "flute", trumpet: "trumpet", "voice-s": "voice", "voice-t": "voice-low" };

/** Melodia do tema (com letra) no formato do jogo: [midi, início, duração, sílaba]. */
export function songFromScore() {
  const s = store.score, a = analyze(s);
  const l = a.theme; if (!l?.notes.length) return null;
  const notes = [...l.notes].sort((x, y) => x.start - y.start).map((n) => [n.pitch, n.start, n.dur, (n.lyric || "").replace(/-$/, "")]);
  return { title: s.title || "Minha composição", bpm: s.tempo, notes, instrument: INST_MAP[l.instrument || ""] };
}

export function mountGame(body: HTMLElement, gameId = "piano-fall") {
  body.classList.add("game-host");
  const g = GAMES.find((x) => x.id === gameId) ?? GAMES[0];
  const frame = h("iframe", { src: g.src, title: g.title, allow: "microphone; midi; autoplay", class: "game-frame" }) as HTMLIFrameElement;
  const send = (select: boolean) => { const song = songFromScore(); if (song) frame.contentWindow?.postMessage({ type: "harmonia:song", song, select }, location.origin); return !!song; };
  const sendB = h("button", { class: "btn primary", onclick: () => { if (!send(true)) sendB.textContent = "Escreva uma melodia primeiro"; } }, "🎼 Jogar com a minha composição");
  const bar = h("div", { class: "game-bar" }, h("b", {}, `${g.emoji} ${g.title}`), h("small", {}, g.subtitle), h("span", { class: "spacer" }), sendB,
    h("button", { class: "btn ghost", title: "Tela cheia", onclick: () => frame.requestFullscreen?.() }, "⤢"));
  // quando o jogo fica pronto, a composição aparece na lista de músicas (sem trocar a música escolhida)
  const onMsg = (e: MessageEvent) => { if (e.origin === location.origin && e.data?.type === "harmonia:game-ready" && e.source === frame.contentWindow) send(false); };
  addEventListener("message", onMsg);
  body.append(bar, frame);
  return () => removeEventListener("message", onMsg);
}
