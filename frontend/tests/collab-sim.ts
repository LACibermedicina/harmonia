// Teste de convergência da colaboração ao vivo (npm test): vários participantes editam a mesma partitura
// ao mesmo tempo — inclusive a mesma nota/camada — com atrasos de rede aleatórios. Ao final, todos
// precisam ter exatamente o mesmo estado. O "servidor" só repete as mensagens para todos, na ordem.
import { diff, apply, clone, Sequencer, Op } from "../src/core/collabops";
declare const process: any, console: any;

const stable = (x: unknown) => JSON.stringify(x, (_k, v) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v);

function run(seed: number, N: number): boolean {
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const base: any = { title: "T", tempo: 90, timeSig: [4, 4], keySig: 0, measures: 4, chords: [[], [], [], []], annotations: [],
    layers: [{ id: "A", name: "Mel", notes: [{ id: "n1", pitch: 60, start: 0, dur: 1 }, { id: "n2", pitch: 62, start: 1, dur: 1 }], muted: false, solo: false, color: "#f00" },
      { id: "B", name: "Bx", notes: [{ id: "n3", pitch: 48, start: 0, dur: 2 }], muted: false, solo: false, color: "#00f" }] };
  type Msg = { client: string; ops: Op[] };
  const peers = Array.from({ length: N }, (_, i) => ({ id: "c" + i, score: clone(base), synced: clone(base), seq: new Sequencer("c" + i), inbox: [] as Msg[], outbox: [] as Op[][] }));
  peers.forEach((p) => p.seq.start(p.score));
  let uidc = 0;
  const edit = (p: any) => {
    const s = p.score, r = rnd();
    if (!s.layers.length || r < 0.08) { s.layers.push({ id: "L" + uidc++, name: "nova", notes: [], muted: false, solo: false, color: "#0f0" }); return; }
    const l = pick(s.layers) as any;
    if (r < 0.14) { s.layers = s.layers.filter((x: any) => x !== l); return; }
    if (r < 0.2) { s.tempo = 60 + Math.floor(rnd() * 100); return; }
    if (r < 0.25) { s.layers.reverse(); return; }
    if (r < 0.32) { l.name = "nome" + Math.floor(rnd() * 9); if (rnd() < 0.3) delete l.color; return; }
    if (r < 0.38) { s.chords[Math.floor(rnd() * 4)] = [{ symbol: "C" + Math.floor(rnd() * 9) }]; return; }
    if (r < 0.55 || !l.notes.length) { l.notes.push({ id: "x" + uidc++, pitch: 50 + Math.floor(rnd() * 20), start: rnd() * 8, dur: 1 }); return; }
    const n = pick(l.notes) as any;
    if (r < 0.7) { l.notes = l.notes.filter((x: any) => x !== n); return; }
    n.pitch = 40 + Math.floor(rnd() * 40); n.start = Math.floor(rnd() * 16) / 2;
  };
  const flush = (p: any) => { const ops = diff(p.synced, p.score); if (!ops.length) return; p.seq.sent(ops); p.synced = clone(p.score); p.outbox.push(ops); };
  const deliver = (p: any) => {
    const m = p.inbox.shift(); if (!m) return;
    flush(p); // como no app: envia o pendente antes de aplicar o que chegou
    const ops = p.seq.receive(m.client, m.ops);
    apply(p.score, ops); apply(p.synced, ops); p.seq.reorder(p.score); p.seq.reorder(p.synced);
  };
  const toServer = (q: any) => { const ops = q.outbox.shift(); if (!ops) return; const m = { client: q.id, ops }; peers.forEach((x) => x.inbox.push(m)); };
  for (let step = 0; step < 3000; step++) {
    const p = pick(peers), r = rnd();
    if (r < 0.35) edit(p); else if (r < 0.55) flush(p); else if (r < 0.75) toServer(pick(peers)); else deliver(p);
  }
  for (let k = 0; k < 50; k++) {
    peers.forEach(flush);
    for (const q of peers) while (q.outbox.length) toServer(q);
    for (const p of peers) while (p.inbox.length) deliver(p);
  }
  const norm = (s: any) => stable({ ...s, layers: s.layers.map((l: any) => ({ ...l, notes: [...l.notes].sort((a: any, b: any) => (a.id < b.id ? -1 : 1)) })) });
  const states = peers.map((p) => norm(p.score));
  return states.every((x) => x === states[0]) && peers.every((p) => p.seq.pending() === 0);
}

let fails = 0;
for (let seed = 1; seed <= 30; seed++) for (const n of [2, 3, 5]) if (!run(seed, n)) { fails++; console.error(`divergiu: semente ${seed}, ${n} participantes`); }
console.log(fails ? `FALHOU: ${fails} cenários divergiram` : "ok: 90 cenários de edição simultânea convergiram");
if (fails) process.exit(1);
