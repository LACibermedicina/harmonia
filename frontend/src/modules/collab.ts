// Botão "👥 Colaborar" do editor: gera o link de convite, mostra quem está editando junto e encerra.
import { h, toast } from "../core/ui";
import { store } from "../core/store";
import { currentUser } from "../core/api";
import { collab, onCollab, host, stop, leave } from "../core/collab";

export function collabButton(): HTMLElement {
  const label = h("span", {}, "Colaborar");
  const dot = h("i", { class: "colab-dot", "aria-hidden": "true" });
  const btn = h("button", { class: "btn colab-btn", "aria-haspopup": "dialog", "aria-expanded": "false",
    title: "Editar esta composição ao vivo com outras pessoas", onclick: () => toggle() }, "👥 ", label, dot) as HTMLButtonElement;
  const pop = h("div", { class: "colab-pop", role: "dialog", "aria-label": "Colaboração ao vivo", hidden: true });
  const wrap = h("div", { class: "colab-wrap" }, btn, pop);
  let open = false;

  function toggle(v = !open) {
    open = v; pop.hidden = !v; btn.setAttribute("aria-expanded", String(v));
    if (v) draw();
  }
  addEventListener("pointerdown", (e) => { if (open && !wrap.contains(e.target as Node)) toggle(false); }, true);

  async function startHost(rotate = false, b?: HTMLButtonElement) {
    if (b) b.disabled = true;
    try {
      const url = await host(rotate);
      try { await navigator.clipboard.writeText(url); toast("Link de convite copiado — envie para quem vai compor com você.", "ok"); }
      catch { toast("Link de convite gerado.", "ok"); }
    } catch (e: any) { toast(e.message, "warn", 6000); }
    finally { if (b) b.disabled = false; draw(); }
  }

  function draw() {
    const c = collab();
    if (!c.active) {
      const can = !!currentUser && !!store.compositionId;
      const go = h("button", { class: "btn primary", disabled: !can, onclick: (e: Event) => startHost(false, e.currentTarget as HTMLButtonElement) }, "🔗 Gerar link de convite");
      pop.replaceChildren(
        h("b", {}, "Compor junto, ao vivo"),
        h("p", {}, "Quem abrir o link (com conta no harmonIA) edita esta partitura com você em tempo real: notas, camadas, cifras e letra aparecem para todos na hora."),
        h("p", { class: "muted" }, can ? "Só o seu navegador grava a composição; os convidados editam uma cópia viva. O link vale 7 dias e pode ser encerrado quando quiser."
          : !currentUser ? "Entre na sua conta para convidar alguém." : "Salve a composição na sua conta (💾 Salvar) para poder convidar."),
        go);
      return;
    }
    const people = c.peers.length ? c.peers.map((p) => h("li", {}, "● " + p.nick)) : [h("li", { class: "muted" }, "Só você por enquanto")];
    const st = !c.connected ? "Conectando…" : !c.synced ? "Sincronizando…" : `${c.peers.length} na sala`;
    const kids: (HTMLElement | string)[] = [
      h("b", {}, c.owner ? "Sessão de colaboração aberta" : `Colaborando com ${c.ownerName}`),
      h("p", { class: "muted" }, `${st}${c.lastEditor && Date.now() - c.lastEditAt < 60000 ? ` · última edição: ${c.lastEditor}` : ""}`),
      h("ul", { class: "colab-peers" }, ...people),
    ];
    if (c.owner && c.inviteUrl) {
      const inp = h("input", { readonly: true, value: c.inviteUrl, "aria-label": "Link de convite", onfocus: (e: Event) => (e.target as HTMLInputElement).select() }) as HTMLInputElement;
      kids.push(h("div", { class: "colab-link" }, inp,
        h("button", { class: "btn", onclick: async () => { try { await navigator.clipboard.writeText(c.inviteUrl); toast("Link copiado", "ok"); } catch { inp.select(); } } }, "Copiar")));
      kids.push(h("div", { class: "colab-actions" },
        h("button", { class: "btn ghost", title: "Gera outro link; o anterior para de funcionar", onclick: (e: Event) => startHost(true, e.currentTarget as HTMLButtonElement) }, "Trocar link"),
        h("button", { class: "btn danger", onclick: async () => { await stop(); toast("Colaboração encerrada", "info"); draw(); } }, "Encerrar")));
    } else {
      if (!c.owner) kids.push(h("p", { class: "muted" }, "Você edita uma cópia viva: para guardar uma versão sua, use 💾 Salvar como novo."));
      kids.push(h("div", { class: "colab-actions" }, h("button", { class: "btn", onclick: () => { leave(); toast("Você saiu da colaboração", "info"); draw(); } }, "Sair da sessão")));
    }
    pop.replaceChildren(...kids);
  }

  const refresh = () => {
    const c = collab();
    btn.classList.toggle("on", c.active);
    dot.className = "colab-dot" + (c.active ? (c.synced ? " live" : " wait") : "");
    label.textContent = c.active ? (c.peers.length > 1 ? `${c.peers.length} editando` : "Colaborando") : "Colaborar";
    if (open) draw();
  };
  onCollab(refresh);
  store.on((r) => { if (r === "load" && open) draw(); });
  setInterval(() => { if (open && collab().active) draw(); }, 15000);
  refresh();
  return wrap;
}
