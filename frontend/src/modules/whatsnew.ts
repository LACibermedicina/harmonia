// Tela animada de versão/novidades — no estilo da ilustração de referência: palco central com a partitura,
// balões de destaque (captura em tempo real, análise), o Maestro apresentando, abas verticais à direita,
// barra de estudo embaixo e a linha do tempo das versões. Abre sozinha quando a versão muda.
import { h } from "../core/ui";
import { ICONS } from "../core/icons";
import { api } from "../core/api";
import { RELEASES, Release } from "../core/releases";

const SEEN = "harmonia.seenVersion";

export function maybeShowWhatsNew(version: string) {
  let seen = ""; try { seen = localStorage.getItem(SEEN) || ""; } catch { /* */ }
  // 1ª visita: não interrompe a apresentação inicial — só marca a versão
  if (!seen) { try { localStorage.setItem(SEEN, version); } catch { /* */ } return; }
  if (seen !== version) setTimeout(() => showWhatsNew(version), 1200);
}

export async function showWhatsNew(version: string) {
  document.querySelector(".wn")?.remove();
  try { localStorage.setItem(SEEN, version); } catch { /* */ }
  let rel: Release = RELEASES.find((r) => r.v === version) ?? RELEASES[0];
  // versões do site e do servidor (aviso se estiverem diferentes)
  const vBadge = h("span", { class: "wn-ver" }, `web ${version} · API …`);
  api<any>("/api/health").then((hc) => {
    vBadge.textContent = `web ${version} · API ${hc.version}`;
    if (hc.version !== version) { vBadge.classList.add("warn"); vBadge.title = "O servidor ainda não aplicou esta versão — a atualização automática está pendente"; }
  }).catch(() => (vBadge.textContent = `web ${version} · API offline`));

  // ---- palco central: partitura animada com módulo e motivo
  const staff = (y: number) => Array.from({ length: 5 }, (_, i) => `<line x1="40" x2="600" y1="${y + i * 9}" y2="${y + i * 9}" class="wn-l"/>`).join("");
  const notes = [[90, 0], [125, 2], [160, 1], [195, 3], [250, 4], [300, 2], [345, 5], [380, 4], [440, 3], [475, 1], [510, 2], [560, 0]];
  const nsvg = notes.map(([x, st], i) => `<g class="wn-n" style="animation-delay:${0.6 + i * 0.12}s"><ellipse cx="${x}" cy="${86 - st * 4.5}" rx="6.5" ry="4.6" transform="rotate(-20 ${x} ${86 - st * 4.5})"/><line x1="${x + 6}" x2="${x + 6}" y1="${86 - st * 4.5}" y2="${58 - st * 4.5}"/></g>`).join("");
  const score = h("div", { class: "wn-stage" },
    h("div", { class: "wn-dots" }, h("i"), h("i"), h("i")),
    h("h2", { class: "wn-title" }, rel.title),
    h("div", { class: "wn-score", html: `<svg viewBox="0 0 640 220" role="img" aria-label="Partitura animada">
      <rect x="215" y="40" width="190" height="66" rx="6" class="wn-hl"/>
      ${staff(68)}${staff(150)}
      <text x="44" y="104" class="wn-clef">𝄞</text><text x="46" y="180" class="wn-clef f">𝄢</text>
      <path d="M85 40 v-8 H200 v8" class="wn-br a"/><text x="100" y="26" class="wn-tag a">Motivo rítmico</text>
      <path d="M220 40 v-8 H400 v8" class="wn-br b"/><text x="250" y="26" class="wn-tag b">Módulo temático (A)</text>
      ${nsvg}
      ${[110, 230, 350, 470].map((x, i) => `<g class="wn-n" style="animation-delay:${1.6 + i * 0.15}s"><ellipse cx="${x}" cy="${168 - (i % 2) * 9}" rx="6.5" ry="4.6" class="hollow"/></g>`).join("")}
      <line x1="60" x2="60" y1="56" y2="196" class="wn-play"/>
    </svg>` }),
    h("div", { class: "wn-chip-row" }, h("span", { class: "wn-chip c1" }, "Harmonização recomendada: C → G7 → Am")));

  // ---- balões da esquerda
  const wave = h("div", { class: "wn-wave" }, ...Array.from({ length: 22 }, (_, i) => h("i", { style: { animationDelay: `${(i % 7) * 0.08}s` } as any })));
  const b1 = h("div", { class: "wn-bubble b1" }, h("b", {}, "Captura em tempo real 🎤"), h("small", {}, "• transcrevendo notas ao vivo"), wave);
  const b2 = h("div", { class: "wn-bubble b2" }, h("b", {}, "🔎 Análise teórica & técnica"), h("small", {}, "motivo e módulos identificados automaticamente"));

  // ---- Maestro apresentando a versão
  const speech = h("div", { class: "wn-speech" }, h("b", {}, `Novidades da ${rel.v}`), h("ul", {}));
  const bot = h("div", { class: "wn-bot", "aria-hidden": "true" },
    h("div", { class: "wn-head" }, h("i", { class: "e l" }), h("i", { class: "e r" }), h("i", { class: "m" }), h("i", { class: "ant" })), h("div", { class: "wn-body" }, "♪"), h("i", { class: "wn-baton" }));

  // ---- abas verticais + painel de propriedades
  const tabs = h("div", { class: "wn-tabs" }, ...[["props", "Propriedades"], ["layers", "Camadas"], ["notes", "Anotações"], ["import", "Importar"], ["export", "Exportar"], ["community", "Comunidade"]]
    .map(([ic, lb], i) => h("div", { class: "wn-tab", style: { animationDelay: `${0.3 + i * 0.1}s` } as any }, h("span", { html: (ICONS as any)[ic] }), h("small", {}, lb))));
  const slider = (lb: string, v: number, on: boolean) => h("div", { class: "wn-sl" }, h("span", {}, lb), h("div", { class: "wn-track" }, h("i", { style: { "--v": v + "%" } as any })), h("b", { class: "wn-sw" + (on ? " on" : "") }));
  const props = h("div", { class: "wn-props" }, h("b", {}, "Propriedades · Mesa de som"), h("small", {}, "CAMADAS / MULTI-INSTRUMENTOS"),
    slider("🎹 Piano", 62, false), slider("🎻 Violino", 78, false), slider("🎸 Violão", 70, true), slider("🎸 Baixo", 30, false));
  const impCard = h("div", { class: "wn-imp" }, h("b", {}, "Importação por IA"), h("div", { class: "wn-imp-r" }, h("span", { html: ICONS.transcribe }), "→", h("span", { html: ICONS.import })), h("small", {}, "áudio / imagem → transcrição automática"));

  // ---- barra de estudo
  const bar = h("div", { class: "wn-bar" }, ...[["mic", "Microfone"], ["transcribe", "Transcrever"], ["instruments", "Multi-instrumentos"], ["arpeggio", "Arpejos"], ["solo", "Solo / Ornamentos"], ["harm", "Harmonizar"], ["trophy", "Aprender"], ["assistant", "IA Assistente"]]
    .map(([ic, lb], i) => h("span", { class: "wn-pill p" + i, style: { animationDelay: `${1 + i * 0.09}s` } as any }, h("i", { html: (ICONS as any)[ic] }), lb)));

  // ---- linha do tempo das versões
  const tl = h("div", { class: "wn-tl", role: "tablist", "aria-label": "Versões" });
  const drawTl = () => tl.replaceChildren(...RELEASES.map((r) => h("button", { class: "wn-v" + (r.v === rel.v ? " on" : ""), role: "tab", "aria-selected": String(r.v === rel.v), onclick: () => { rel = r; fill(); drawTl(); } },
    h("b", {}, r.v.replace("-alpha", "")), h("small", {}, new Date(r.date + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })))));
  const fill = () => {
    (score.querySelector(".wn-title") as HTMLElement).textContent = rel.title;
    speech.firstChild!.textContent = `Novidades da ${rel.v}`;
    const ul = speech.querySelector("ul")!;
    ul.replaceChildren(...rel.items.map((it, i) => h("li", { style: { animationDelay: `${0.15 + i * 0.25}s` } as any }, h("span", {}, it.icon), " ", it.text)));
    ov.classList.remove("replay"); void ov.offsetWidth; ov.classList.add("replay");
  };

  const close = () => { ov.classList.add("out"); setTimeout(() => ov.remove(), 350); removeEventListener("keydown", onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  const ov = h("div", { class: "wn replay", role: "dialog", "aria-modal": "true", "aria-label": `Novidades da versão ${version}` },
    h("div", { class: "wn-sparks", "aria-hidden": "true" }, ...Array.from({ length: 14 }, (_, i) => h("i", { style: { left: (i * 7.3) % 100 + "%", animationDelay: (i * 0.37) % 4 + "s" } as any }, ["♪", "♫", "✦", "♩"][i % 4]))),
    h("header", { class: "wn-top" }, h("span", { class: "wn-logo", html: ICONS.compose }), h("b", { class: "wn-brand" }, "harmon", h("i", {}, "IA")), vBadge, h("span", { class: "spacer" }),
      h("button", { class: "wn-x", "aria-label": "Fechar", onclick: close }, "✕")),
    h("div", { class: "wn-grid" },
      h("div", { class: "wn-left" }, b1, b2, h("div", { class: "wn-maestro" }, bot, speech)),
      h("div", { class: "wn-center" }, score, impCard),
      h("div", { class: "wn-right" }, props, tabs)),
    bar,
    h("footer", { class: "wn-foot" }, tl, h("button", { class: "btn primary big", onclick: close }, "Começar ▶")));
  document.body.append(ov);
  addEventListener("keydown", onKey);
  drawTl(); fill();
}
