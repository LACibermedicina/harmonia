// Colaboração ao vivo na partitura: várias pessoas editando a mesma composição ao mesmo tempo.
//
// - O dono gera um link de convite (API) e entra na sala `score:{id}:{chave}` do serviço realtime.
// - Cada edição local vira operações (core/collabops) enviadas a cada ~250 ms. O servidor numera e repete
//   para todos, inclusive para quem enviou; o Sequencer garante que todos terminem com o mesmo estado.
// - Quem entra pede um retrato ("snapshot") a quem já está na sala e aplica o que veio depois dele.
// - Só o navegador do dono grava no banco (autosave de sempre). Colaboradores editam uma cópia viva.
import { api, currentUser, getToken } from "./api";
import { store } from "./store";
import { diff, apply, clone, Sequencer, Op } from "./collabops";
import type { Score } from "./types";

type Ctl =
  | { op: "ctl"; what: "sync-req" }
  | { op: "ctl"; what: "snapshot"; score: Score; upto: number }
  | { op: "ctl"; what: "end" };
type Msg = { type: string; room?: string; seq?: number; client?: string; nick?: string; to?: string; ops?: (Op | Ctl)[]; peers?: any[]; user?: any; error?: string };

export interface Peer { id: string; nick: string }
export interface CollabState {
  active: boolean; connected: boolean; synced: boolean; owner: boolean;
  compositionId: number | null; title: string; ownerName: string; inviteUrl: string;
  peers: Peer[]; lastEditor: string; lastEditAt: number;
}

const CLIENT = Math.random().toString(36).slice(2, 12);
const BATCH = 1500; // o servidor aceita até 2000 operações por mensagem
const INVITE_KEY = "harmonia.collabInvite";

let state: CollabState = blank();
let ws: WebSocket | null = null;
let room = "", grant = "";
let seq = new Sequencer(CLIENT);
let base: Score | null = null;  // último estado combinado com a sala (o que os outros já têm)
let lastSeq = 0;
let buffer: Msg[] = [];          // mensagens recebidas antes do retrato inicial
let syncTimer: number | undefined, flushTimer: number | undefined, retry = 0;
let applying = false;
const answered = new Set<string>(); // pedidos de retrato já atendidos por alguém

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
export const onCollab = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };
export const collab = () => state;

function blank(): CollabState {
  return { active: false, connected: false, synced: false, owner: false, compositionId: null, title: "", ownerName: "",
    inviteUrl: "", peers: [], lastEditor: "", lastEditAt: 0 };
}

// ------------------------------------------------------------------ entrar / sair

/** Dono: gera (ou reaproveita) o link de convite da composição aberta e abre a sala. */
export async function host(rotate = false): Promise<string> {
  if (!currentUser) throw new Error("Entre na sua conta para colaborar.");
  if (!store.compositionId) throw new Error("Salve a composição na sua conta (💾 Salvar) antes de convidar alguém.");
  const r = await api(`/api/compositions/${store.compositionId}/collab`, { method: "POST", json: { rotate } });
  const same = state.active && room === r.room;
  if (!same) leave();
  state = { ...state, active: true, owner: true, compositionId: store.compositionId, title: store.score.title,
    ownerName: currentUser.name?.split(" ")[0] || "", inviteUrl: r.inviteUrl };
  if (!same) { room = r.room; grant = r.grant; connect(); } else { grant = r.grant; emit(); }
  return r.inviteUrl;
}

/** Convidado (ou o próprio dono em outro aparelho): entra pelo link. */
export async function join(invite: string) {
  const r = await api("/api/collab/join", { method: "POST", json: { invite } });
  leave();
  applying = true;
  try {
    // o dono abre a composição dele (o autosave grava); o convidado edita uma cópia viva, sem vínculo
    store.load(r.score, r.isOwner ? r.compositionId : null, r.isOwner ? r.version : 1);
  } finally { applying = false; }
  state = { ...blank(), active: true, owner: r.isOwner, compositionId: r.compositionId, title: r.title, ownerName: r.owner };
  room = r.room; grant = r.grant;
  connect();
  return r;
}

/** Dono: encerra a sessão — o link deixa de valer e os colaboradores são avisados. */
export async function stop() {
  if (!state.owner || !state.compositionId) return leave();
  send([{ op: "ctl", what: "end" }]);
  try { await api(`/api/compositions/${state.compositionId}/collab`, { method: "DELETE" }); } finally { leave(); }
}

/** Sai da sala (a composição continua aberta). */
export function leave(notify = true) {
  if (ws) { const s = ws; ws = null; try { s.send(JSON.stringify({ type: "leave", room })); } catch { /* */ } s.close(); }
  clearTimeout(syncTimer); clearTimeout(flushTimer);
  const was = state.active;
  state = blank(); room = ""; grant = ""; base = null; buffer = []; lastSeq = 0; answered.clear(); seq = new Sequencer(CLIENT);
  if (was && notify) emit();
}

// ------------------------------------------------------------------ rede

function connect() {
  if (!getToken() || !room) return;
  state.connected = false; state.synced = false; emit();
  const nick = (currentUser?.name || "Músico").split(" ")[0];
  const sock = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/?token=${encodeURIComponent(getToken())}&nick=${encodeURIComponent(nick)}`);
  ws = sock;
  sock.onopen = () => { retry = 0; sock.send(JSON.stringify({ type: "join", room, grant })); };
  sock.onmessage = (ev) => { if (ws === sock) { try { onMessage(JSON.parse(ev.data)); } catch (e) { console.warn("[colab]", e); } } };
  sock.onclose = () => {
    if (ws !== sock) return;
    state.connected = false; state.synced = false; emit();
    retry = Math.min(retry + 1, 6);
    setTimeout(() => { if (ws === sock && state.active) connect(); }, 1500 * retry);
  };
}

function send(ops: (Op | Ctl)[], to?: string) {
  if (ws?.readyState !== 1) return false;
  for (let i = 0; i < ops.length; i += BATCH)
    ws.send(JSON.stringify({ type: "score-patch", room, client: CLIENT, ops: ops.slice(i, i + BATCH), to }));
  return true;
}

function onMessage(m: Msg) {
  if (m.room && m.room !== room) return;
  switch (m.type) {
    case "error":
      if (m.error === "forbidden") { leave(); dispatchEvent(new CustomEvent("collab:error", { detail: "Sem acesso a esta sessão de colaboração (o link pode ter sido trocado)." })); }
      return;
    case "joined": {
      state.connected = true;
      state.peers = uniquePeers(m.peers || []);
      lastSeq = (m as any).seq || 0;
      buffer = [];
      const others = (m.peers || []).length > 1;
      if (!others) return ready(store.score);           // sozinho: a partitura aberta é a referência
      send([{ op: "ctl", what: "sync-req" }]);           // com gente: pede o estado atual
      clearTimeout(syncTimer);
      syncTimer = window.setTimeout(() => { if (!state.synced) ready(store.score); }, 3000);
      emit();
      return;
    }
    case "peer-join": state.peers = uniquePeers([...state.peers, m.user]); emit(); return;
    case "peer-leave": state.peers = state.peers.filter((p) => p.id !== m.user?.id); emit(); return;
    case "score-patch": return onPatch(m);
  }
}

const uniquePeers = (xs: any[]) => [...new Map(xs.filter(Boolean).map((u) => [String(u.id), { id: String(u.id), nick: u.nick }])).values()];

function onPatch(m: Msg) {
  const ops = m.ops || [];
  const ctl = ops[0]?.op === "ctl" ? (ops[0] as Ctl) : null;
  if (ctl) {
    if (m.seq) lastSeq = m.seq;
    if (ctl.what === "sync-req") {
      if (m.client !== CLIENT && state.synced) {
        // o dono responde na hora; os demais esperam um pouco e só respondem se ninguém respondeu
        const reply = () => { if (!answered.has(m.client!) && state.synced) { flush(); send([{ op: "ctl", what: "snapshot", score: clone(base!), upto: lastSeq }], m.client); } };
        if (state.owner) reply(); else setTimeout(reply, 400 + Math.random() * 600);
      }
    } else if (ctl.what === "snapshot") {
      answered.add(m.to || "");
      if (m.to === CLIENT && !state.synced) {
        applying = true;
        try { store.load(ctl.score, store.compositionId, store.version); } finally { applying = false; }
        ready(store.score, ctl.upto);
        if (state.owner) store.touch(); // o dono grava o que a sala tinha
      }
    } else if (ctl.what === "end" && m.client !== CLIENT) {
      const who = m.nick || state.ownerName;
      leave();
      dispatchEvent(new CustomEvent("collab:ended", { detail: who }));
    }
    return;
  }
  if (!state.synced) { buffer.push(m); return; }
  receive(m);
}

/** Estado combinado definido: começa a enviar e aplica o que chegou depois do retrato. */
function ready(score: Score, upto = lastSeq) {
  clearTimeout(syncTimer);
  base = clone(score);
  seq.start(store.score);
  state.synced = true;
  const later = buffer.filter((x) => (x.seq || 0) > upto);
  buffer = [];
  later.forEach(receive);
  emit();
}

function receive(m: Msg) {
  if (m.seq) lastSeq = m.seq;
  flush(); // o que está pendente aqui vai antes de aplicar o que chegou
  const ops = seq.receive(m.client || "", (m.ops || []) as Op[]);
  applying = true;
  try {
    if (ops.length) {
      apply(store.score, ops); apply(base!, ops);
      store.rebaseHistory((s) => { apply(s, ops); seq.reorder(s); });
    }
    seq.reorder(store.score); seq.reorder(base!);
    if (ops.length) {
      store.ensureMeasures();
      state.lastEditor = m.nick || ""; state.lastEditAt = Date.now();
      store.emit("remote");
      if (state.owner) store.touch();
      emit();
    }
  } finally { applying = false; }
}

/** Envia as edições locais desde o último envio. */
function flush() {
  clearTimeout(flushTimer); flushTimer = undefined;
  if (!state.synced || !base || ws?.readyState !== 1) return;
  const ops = diff(base, store.score);
  if (!ops.length) return;
  seq.sent(ops);
  base = clone(store.score);
  send(ops);
}

store.on((reason) => {
  if (!state.active || applying) return;
  if (reason === "load") { leave(); return; }            // abriu outra composição: sai da sala
  if (reason === "autosave" || reason === "selection" || reason === "cursor") return;
  if (!flushTimer) flushTimer = window.setTimeout(flush, 250);
});

// ------------------------------------------------------------------ link de convite (/colab/<convite>)

/** Guarda o convite da URL; entra assim que houver sessão. Devolve true se a URL era um convite. */
export function captureInviteFromUrl(): boolean {
  const m = location.pathname.match(/^\/colab\/([\w.-]+)/);
  if (!m) return false;
  try { sessionStorage.setItem(INVITE_KEY, m[1]); } catch { /* */ }
  history.replaceState(null, "", "/");
  return true;
}

/** Entra no convite guardado (se houver e se já estiver logado). */
export async function joinPendingInvite(): Promise<boolean> {
  let inv = "";
  try { inv = sessionStorage.getItem(INVITE_KEY) || ""; } catch { /* */ }
  if (!inv || !currentUser) return false;
  try { sessionStorage.removeItem(INVITE_KEY); } catch { /* */ }
  try {
    const r = await join(inv);
    dispatchEvent(new CustomEvent("collab:joined", { detail: r }));
  } catch (e: any) {
    dispatchEvent(new CustomEvent("collab:error", { detail: e.message }));
  }
  return true;
}
addEventListener("auth", () => { if (currentUser) setTimeout(joinPendingInvite, 300); else leave(); });
