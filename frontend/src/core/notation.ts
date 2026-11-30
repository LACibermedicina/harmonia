// Escrita musical coerente para notas captadas/transcritas: uma nota longa vira UMA nota (com ponto ou
// ligadura), não várias figurinhas picadas. Usado na gravação pelo microfone e em todas as transcrições.
//
//  1) limpeza: junta fragmentos da mesma altura separados por respiros curtos; remove "piscadas" (nota
//     curtíssima entre vizinhas iguais) e erros de oitava isolados (salto de 12 que volta logo);
//  2) alturas: nota fora da tonalidade e muito curta, entre notas da escala, vai para a nota da escala vizinha;
//  3) ritmo provável: início quantizado com custo métrico (cabeça do tempo < meio tempo < semicolcheia —
//     só usa posições complexas quando o erro compensa); fim encosta na próxima nota (legato) quando o
//     silêncio é menor que meio tempo; duração → figura simples, pontuada ou soma ligada;
//  4) escrita (renderização): segmentos que cruzam a barra de compasso ou que não cabem numa figura viram
//     figuras ligadas (ver splitForNotation).
import type { Note } from "./types";

const FIG = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25];
const isFig = (d: number) => FIG.some((f) => Math.abs(f - d) < 1e-6);

/** Custo métrico de uma posição dentro do compasso (0 = cabeça do compasso). */
function metricCost(pos: number, bpm: number) {
  const inBeat = ((pos % 1) + 1) % 1;
  if (Math.abs(pos % bpm) < 1e-6) return 0;
  if (inBeat < 1e-6) return 0.02;
  if (Math.abs(inBeat - 0.5) < 1e-6) return 0.07;
  return 0.14; // semicolcheia
}

export interface RegOpts { bpm: number; grid?: number; scale?: number[] | null; legato?: number; mono?: boolean }

/** Regulariza uma linha melódica (monofônica) ou as notas de uma camada polifônica. */
export function regularize(src: Note[], o: RegOpts): Note[] {
  const grid = o.grid ?? 0.25, bpm = o.bpm, legato = o.legato ?? 0.5;
  let ns = src.map((n) => ({ ...n })).sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  if (!ns.length) return ns;
  const mono = o.mono ?? !ns.some((n, i) => i && Math.abs(n.start - ns[i - 1].start) < 0.05 && n.pitch !== ns[i - 1].pitch);
  if (mono) {
    // 1a) erro de oitava isolado e "piscada" curta entre vizinhas iguais
    for (let i = 1; i + 1 < ns.length; i++) {
      const a = ns[i - 1], b = ns[i], c = ns[i + 1];
      if (Math.abs(b.pitch - a.pitch) === 12 && Math.abs(c.pitch - a.pitch) <= 2 && b.dur <= 0.5) b.pitch = a.pitch;
      else if (b.dur < 0.3 && a.pitch === c.pitch && Math.abs(b.pitch - a.pitch) <= 2 && !b.lyric) b.pitch = a.pitch;
    }
    // 2) fora da escala, curta, entre notas da escala → nota vizinha da escala
    if (o.scale) for (let i = 0; i < ns.length; i++) {
      const n = ns[i], pc = ((n.pitch % 12) + 12) % 12;
      if (o.scale.includes(pc) || n.dur > 0.5) continue;
      const prev = ns[i - 1]?.pitch ?? n.pitch, next = ns[i + 1]?.pitch ?? n.pitch;
      const up = o.scale.includes((pc + 1) % 12), dn = o.scale.includes((pc + 11) % 12);
      if (up && dn) n.pitch += Math.abs(next - (n.pitch + 1)) <= Math.abs(next - (n.pitch - 1)) ? 1 : -1;
      else if (up) n.pitch += 1; else if (dn) n.pitch -= 1;
      void prev;
    }
    // 1b) junta fragmentos da mesma altura (respiro curto ou nota contínua picada)
    const merged: Note[] = [];
    for (const n of ns) {
      const L = merged[merged.length - 1];
      // continuação (art=false) junta com respiro de até 0,3 tempo; sem essa informação, só fragmento curto colado
      const gap = n.start - (L ? L.start + L.dur : 0);
      const frag = n.art === false ? gap <= 0.3 : n.art === undefined && gap <= 0.1 && (n.dur < 0.35 || (L?.dur ?? 1) < 0.35);
      if (L && L.pitch === n.pitch && frag && !(n.lyric && L.lyric && n.lyric !== "_")) {
        L.dur = Math.max(L.dur, n.start + n.dur - L.start); L.vel = Math.max(L.vel ?? 80, n.vel ?? 80); continue;
      }
      merged.push(n);
    }
    ns = merged;
  } else {
    // polifônico: só junta a MESMA altura picada
    const byP = new Map<number, Note[]>();
    ns.forEach((n) => { const arr = byP.get(n.pitch) || []; byP.set(n.pitch, arr); const L = arr[arr.length - 1]; if (L && n.art !== true && n.start - (L.start + L.dur) <= (n.art === false ? 0.3 : 0.1)) L.dur = Math.max(L.dur, n.start + n.dur - L.start); else arr.push(n); });
    ns = [...byP.values()].flat().sort((a, b) => a.start - b.start);
  }
  // 3) inícios com custo métrico
  const qs = (t: number) => {
    let best = Math.round(t / grid) * grid, bc = Infinity;
    for (let c = Math.floor(t / grid) * grid - grid; c <= t + 2 * grid; c += grid) {
      if (c < 0) continue;
      const cost = Math.abs(t - c) + metricCost(c, bpm);
      if (cost < bc) { bc = cost; best = c; }
    }
    return Math.round(best / grid) * grid;
  };
  ns.forEach((n) => { const end = n.start + n.dur; n.start = qs(n.start); (n as any)._end = end; });
  // 3b) fim: legato até a próxima nota (melodia) e quantização métrica do fim
  ns.sort((a, b) => a.start - b.start);
  for (let i = 0; i < ns.length; i++) {
    const n = ns[i], end0 = (n as any)._end as number;
    const nextStart = mono ? ns.slice(i + 1).find((x) => x.start > n.start + 1e-6)?.start : undefined;
    let end = qs(end0);
    if (nextStart !== undefined) {
      if (nextStart - end0 <= legato) end = nextStart;       // respiro curto: encosta (legato)
      end = Math.min(end, nextStart);                          // nunca sobrepõe a próxima
    }
    n.dur = Math.max(grid, end - n.start);
    delete (n as any)._end;
  }
  // remove duplicatas (mesma altura e início depois da quantização)
  const seen = new Set<string>();
  return ns.filter((n) => { const k = n.pitch + "@" + n.start; if (seen.has(k)) return false; seen.add(k); return true; }).map((n) => { delete n.art; return n; });
}

/** Partes escritas de uma nota: separa na barra de compasso e em figuras representáveis (ligadas). */
export function splitForNotation(start: number, dur: number, bpm: number): { start: number; dur: number }[] {
  const out: { start: number; dur: number }[] = [];
  let t = start, rest = dur;
  while (rest > 1e-6) {
    const barEnd = (Math.floor(t / bpm + 1e-9) + 1) * bpm;
    let chunk = Math.min(rest, barEnd - t);
    // maior figura que cabe e começa bem (pontuadas só onde a métrica permite)
    if (!isFig(chunk)) {
      const inBeat = ((t % 1) + 1) % 1;
      chunk = FIG.find((f) => f <= chunk + 1e-6 && (inBeat < 1e-6 || f <= 1 - inBeat + 1e-6 || f < 1)) ?? Math.max(0.25, chunk);
    }
    out.push({ start: t, dur: chunk });
    t += chunk; rest -= chunk;
  }
  return out;
}
