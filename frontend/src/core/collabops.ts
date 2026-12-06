// Operações da colaboração ao vivo: diferença entre dois estados da partitura e aplicação dessas
// diferenças. Puro (sem DOM nem rede) para poder ser testado e reaproveitado.
//
// Granularidade: metadados (título, andamento, cifras…) por chave; camadas por propriedades; notas uma a
// uma. Cada operação tem uma "chave" — duas edições na mesma chave: vale a última na ordem do servidor.
import type { Score, Layer, Note } from "./types";

export type Op =
  | { op: "meta"; key: string; value?: unknown; del?: true }
  | { op: "layer"; layer: Partial<Layer> & { id: string }; full?: true } // full = camada nova (com notas)
  | { op: "layer-del"; id: string }
  | { op: "order"; ids: string[] }
  | { op: "note"; layer: string; note: Note }
  | { op: "note-del"; layer: string; id: string };

/** Preferências de quem ouve/edita, que não viajam: mudo/solo e o áudio local ainda não enviado. */
const LOCAL_LAYER_KEYS = new Set(["notes", "muted", "solo", "audioUrl"]);

/** JSON com chaves em ordem: dois objetos iguais dão o mesmo texto, venham de onde vierem. */
const j = (x: unknown): string => JSON.stringify(x, (_k, v) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v);
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

function layerProps(l: Layer): Partial<Layer> & { id: string } {
  const out: any = {};
  for (const k of Object.keys(l)) if (!LOCAL_LAYER_KEYS.has(k)) out[k] = (l as any)[k];
  return out;
}

/** O que mudou de `a` para `b`. */
export function diff(a: Score, b: Score): Op[] {
  const ops: Op[] = [];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  keys.delete("layers");
  for (const k of keys) {
    const va = (a as any)[k], vb = (b as any)[k];
    if (j(va) === j(vb)) continue;
    ops.push(vb === undefined ? { op: "meta", key: k, del: true } : { op: "meta", key: k, value: clone(vb) });
  }
  const before = new Map(a.layers.map((l) => [l.id, l]));
  const after = new Set(b.layers.map((l) => l.id));
  for (const l of a.layers) if (!after.has(l.id)) ops.push({ op: "layer-del", id: l.id });
  for (const l of b.layers) {
    const p = before.get(l.id);
    if (!p) { const full: any = layerProps(l); full.notes = clone(l.notes); ops.push({ op: "layer", layer: clone(full), full: true }); continue; }
    const pa = layerProps(p), pb = layerProps(l);
    if (j(pa) !== j(pb)) ops.push({ op: "layer", layer: clone(pb) });
    const pn = new Map(p.notes.map((n) => [n.id, n]));
    const bn = new Set(l.notes.map((n) => n.id));
    for (const n of p.notes) if (!bn.has(n.id)) ops.push({ op: "note-del", layer: l.id, id: n.id });
    for (const n of l.notes) { const o = pn.get(n.id); if (!o || j(o) !== j(n)) ops.push({ op: "note", layer: l.id, note: clone(n) }); }
  }
  const common = (xs: Layer[]) => xs.filter((l) => before.has(l.id) && after.has(l.id)).map((l) => l.id);
  if (j(common(a.layers)) !== j(common(b.layers))) ops.push({ op: "order", ids: b.layers.map((l) => l.id) });
  return ops;
}

/** Chave de conflito da operação (mesma chave = mesma coisa sendo editada). */
export function opKey(o: Op): string {
  switch (o.op) {
    case "meta": return "m:" + o.key;
    case "layer": case "layer-del": return "l:" + (o.op === "layer" ? o.layer.id : o.id);
    case "order": return "order";
    case "note": return `n:${o.layer}:${o.note.id}`;
    case "note-del": return `n:${o.layer}:${o.id}`;
  }
}

/** Aplica as operações em `s` (no lugar). Operações sobre algo que já não existe são ignoradas. */
export function apply(s: Score, ops: Op[]): void {
  for (const o of ops) {
    switch (o.op) {
      case "meta":
        if (o.key === "layers") break;
        if (o.del) delete (s as any)[o.key]; else (s as any)[o.key] = clone(o.value);
        break;
      case "layer": {
        const cur = s.layers.find((l) => l.id === o.layer.id);
        if (cur) {
          for (const k of Object.keys(cur)) if (!LOCAL_LAYER_KEYS.has(k) && !(k in o.layer)) delete (cur as any)[k];
          Object.assign(cur, clone(o.layer), { notes: o.full ? clone((o.layer as Layer).notes || []) : cur.notes });
        } else if (o.full) {
          s.layers.push({ muted: false, solo: false, ...clone(o.layer), notes: clone((o.layer as Layer).notes || []) } as Layer);
        }
        break;
      }
      case "layer-del":
        s.layers = s.layers.filter((l) => l.id !== o.id);
        break;
      case "order": {
        const pos = new Map(o.ids.map((id, i) => [id, i]));
        s.layers = [...s.layers].sort((x, y) => (pos.get(x.id) ?? 1e9) - (pos.get(y.id) ?? 1e9));
        break;
      }
      case "note": {
        const l = s.layers.find((x) => x.id === o.layer); if (!l) break;
        const i = l.notes.findIndex((n) => n.id === o.note.id);
        if (i >= 0) l.notes[i] = clone(o.note); else l.notes.push(clone(o.note));
        break;
      }
      case "note-del": {
        const l = s.layers.find((x) => x.id === o.layer);
        if (l) l.notes = l.notes.filter((n) => n.id !== o.id);
        break;
      }
    }
  }
}

/**
 * Sequenciador: aplica as mensagens na ordem em que o servidor as distribui (todas, inclusive o eco das
 * próprias). Uma edição remota numa chave em que ainda há edição local "em voo" é descartada — o servidor
 * ordenou a remota ANTES da nossa, e a nossa (que chegará em seguida a todos) é a que vale. Assim todos
 * os participantes terminam com o mesmo estado, sem servidor central de partitura.
 */
export class Sequencer {
  private inflight = new Map<string, number>();
  /** Ordem das camadas: a última operação "order" na sequência do servidor… */
  private orderReg: string[] = [];
  /** …e, para as camadas que ela não cita, a ordem em que o servidor distribuiu a criação de cada uma. */
  private created: string[] = [];
  constructor(public readonly client: string) {}
  /** Estado inicial comum (partitura carregada ou snapshot recebido ao entrar). */
  start(s: Score) { this.inflight.clear(); this.orderReg = s.layers.map((l) => l.id); this.created = []; }
  /** Registra operações locais enviadas. */
  sent(ops: Op[]) { for (const o of ops) { const k = opKey(o); this.inflight.set(k, (this.inflight.get(k) || 0) + 1); } }
  /** Filtra uma mensagem recebida: devolve as operações a aplicar localmente. */
  receive(client: string, ops: Op[]): Op[] {
    for (const o of ops) {
      if (o.op === "order") this.orderReg = [...o.ids];
      else if (o.op === "layer" && o.full && !this.created.includes(o.layer.id)) this.created.push(o.layer.id);
    }
    if (client === this.client) {
      for (const o of ops) { const k = opKey(o), n = (this.inflight.get(k) || 0) - 1; if (n > 0) this.inflight.set(k, n); else this.inflight.delete(k); }
      return []; // já está aplicado aqui
    }
    // apagar uma camada sempre vence edições de propriedades dela (a edição remota não a recriaria nos outros)
    return ops.filter((o) => o.op === "layer-del" || !this.inflight.has(opKey(o)));
  }
  /** Põe as camadas na ordem combinada (não mexe enquanto uma reordenação local estiver em voo). */
  reorder(s: Score) {
    if (this.inflight.has("order")) return;
    const pos = new Map<string, number>();
    this.orderReg.forEach((id, i) => pos.set(id, i));
    this.created.forEach((id, i) => { if (!pos.has(id)) pos.set(id, 1e6 + i); });
    s.layers = [...s.layers].sort((x, y) => (pos.get(x.id) ?? 2e6) - (pos.get(y.id) ?? 2e6)); // sort estável
  }
  pending() { return this.inflight.size; }
}
