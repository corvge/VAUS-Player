// ---------- perfil: foto e exclusão de conta ----------
(() => {
  if (!sb) return;
  let me = null;
  const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="4"/><path d="M4 20.5c1.2-4 4.3-5.5 8-5.5s6.8 1.5 8 5.5"/></svg>';
  document.head.append(Object.assign(document.createElement("style"), { textContent: `
#perfilBtn{display:grid;place-items:center;width:40px;height:40px;min-height:40px;margin-left:auto;margin-right:8px;padding:0;border-radius:50%;overflow:hidden}
.wrap:has(>#app[hidden]) #perfilBtn{display:none}
#perfilBtn img,#perfil .foto img{width:100%;height:100%;object-fit:cover;display:block}
#perfilBtn svg,#perfil .foto svg{width:60%;height:60%;fill:none;stroke:#98989f;stroke-width:1.6;stroke-linecap:round}
#perfil{box-sizing:border-box;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;padding:calc(16px + env(safe-area-inset-top)) 16px calc(16px + env(safe-area-inset-bottom));background:#000;color:#d1d1d6;overflow-y:auto;text-align:center}
#perfil>div{max-width:428px;margin:0 auto}
#perfil .foto{display:grid;place-items:center;width:140px;height:140px;margin:20px auto 14px;border-radius:50%;overflow:hidden;background:#1c1c1e}
html:has(#perfil[open]){overflow:hidden}
#perfil h3{margin:0;font-size:20px;overflow-wrap:anywhere}
#perfil h3 button{max-width:100%;margin:0;padding:4px 10px;background:none;font:inherit;cursor:text}
#perfil h3 button::after{content:" ✎";font-size:14px;color:#98989f}
#perfil .nome{text-align:center}
#perfil p{margin:4px 0 14px;color:#98989f;font-size:14px;overflow-wrap:anywhere}
#perfil button{min-height:44px;margin:0 4px 8px;padding:6px 16px;background:#1c1c1e}
#perfil button.solid{background:#d1d1d6;color:#000}
#perfil button:disabled{opacity:.4}
#perfil .zona{margin-top:36px;padding-top:18px;border-top:1px solid #2c2c2e;text-align:left}
#perfil .nome,#perfil .zona input{box-sizing:border-box;width:100%;min-height:44px;margin:0 0 10px;padding:6px 10px;border:0;border-radius:10px;background:#1c1c1e;color:#d1d1d6;font:inherit;font-size:16px}
#perfil .zona button{width:100%;margin:0 0 8px;color:#ff453a}
#perfil [role=status]{color:#d1d1d6}
` }));

  const btnTop = Object.assign(document.createElement("button"), { type: "button", id: "perfilBtn", ariaLabel: "Perfil", onclick: open });
  document.getElementById("out").before(btnTop);

  const avatars = () => sb.storage.from("avatars");
  const photoUrl = () => me?.user_metadata?.avatar ? avatars().getPublicUrl(me.user_metadata.avatar).data.publicUrl : "";
  const picture = () => {
    if (!photoUrl()) { const s = document.createElement("span"); s.innerHTML = PERSON; return s.firstChild; }
    return Object.assign(document.createElement("img"), { src: photoUrl(), alt: "Sua foto" });
  };
  const paint = () => {
    btnTop.replaceChildren(picture());
    const d = document.getElementById("perfil");
    if (!d) return;
    d.querySelector(".foto").replaceChildren(picture());
    d.querySelector("[data-a=photo]").textContent = photoUrl() ? "Trocar foto" : "Adicionar foto";
    d.querySelector("[data-a=remove]").hidden = !photoUrl();
  };
  sb.auth.onAuthStateChange((event, session) => { me = session?.user || null; if (!me) document.getElementById("perfil")?.close(); paint(); });

  async function setPhoto(path) {
    const old = me.user_metadata?.avatar;
    const data = await q(sb.auth.updateUser({ data: { avatar: path } }));
    me = data.user; paint();
    if (old) await avatars().remove([old]).catch(() => {});
  }

  function open() {
    if (!me || document.getElementById("perfil")) return;
    const d = document.createElement("dialog");
    d.id = "perfil";
    d.setAttribute("aria-label", "Perfil");
    d.innerHTML = `<div>
<div class="foto"></div>
<h3><button type="button" data-a="name" aria-label="Mudar nome"></button></h3>
<input type="text" class="nome" aria-label="Seu nome" placeholder="Seu nome" maxlength="60" autocomplete="name" enterkeyhint="done" hidden>
<p class="mail"></p>
<p role="status"></p>
<input type="file" accept="image/*" hidden>
<button type="button" class="solid" data-a="photo"></button><button type="button" data-a="remove">Remover foto</button><br>
<button type="button" data-a="close">Voltar</button>
<section class="zona">
<h2>Excluir conta</h2>
<p>Apaga para sempre sua conta, foto, curtidas e os álbuns que você criou, com músicas, capas, notas, projetos e links. Os colaboradores também perdem o acesso a esses álbuns. O que você enviou para álbuns de outras pessoas continua com elas. Não dá para desfazer.</p>
<input type="text" aria-label="Digite EXCLUIR para confirmar" placeholder="Digite EXCLUIR para confirmar" autocapitalize="characters" autocomplete="off">
<button type="button" data-a="delete" disabled>Excluir minha conta</button>
</section></div>`;
    const at = a => d.querySelector(`[data-a=${a}]`), status = d.querySelector("[role=status]");
    const file = d.querySelector("input[type=file]"), word = d.querySelector(".zona input"), nome = d.querySelector(".nome"), nameBtn = at("name"), title = d.querySelector("h3");
    nameBtn.textContent = myName();
    d.querySelector(".mail").textContent = me.email || "Entrou sem conta";
    let busy = false;
    const work = async (text, job) => {
      if (busy) return;
      if (!navigator.onLine) return status.textContent = "Conecte à internet.";
      busy = true; status.textContent = text;
      try { await job(); status.textContent = ""; } catch (e) { status.textContent = "Não deu certo: " + (e.message || e); }
      busy = false;
    };
    at("photo").onclick = () => file.click();
    file.onchange = () => {
      const f = file.files[0]; file.value = "";
      if (f) work("Enviando foto…", async () => {
        const path = `${me.id}/${crypto.randomUUID()}.jpg`;
        await q(avatars().upload(path, await square(f), { contentType: "image/jpeg" }));
        await setPhoto(path);
      });
    };
    at("remove").onclick = () => work("Removendo foto…", () => setPhoto(null));
    // tocar no nome abre o teclado; Enter ou tocar fora salva; Esc cancela
    nameBtn.onclick = () => {
      if (busy) return;
      title.hidden = true; nome.hidden = false;
      nome.value = nameBtn.textContent; nome.focus(); nome.select();
    };
    nome.onblur = () => {
      nome.hidden = true; title.hidden = false;
      const name = nome.value.trim(), old = nameBtn.textContent;
      if (!name || name === old) return;
      work("Salvando nome…", async () => {
        me = (await q(sb.auth.updateUser({ data: { name } }))).user;
        nameBtn.textContent = name;
        await q(sb.from("members").update({ name }).eq("user_id", me.id)); // lista de colaboradores
        refresh().catch(() => {});
      });
    };
    nome.onkeydown = e => {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      e.preventDefault(); // Esc não fecha o perfil
      if (e.key === "Escape") nome.value = nameBtn.textContent;
      nome.blur();
    };
    at("close").onclick = () => d.close();
    word.oninput = () => at("delete").disabled = word.value.trim().toUpperCase() !== "EXCLUIR";
    at("delete").onclick = () => work("Excluindo a conta… não feche o site.", async () => {
      const { error } = await sb.functions.invoke("delete-account", { body: { confirm: "EXCLUIR" } });
      if (error) {
        const detail = await error.context?.json?.().catch(() => null);
        throw new Error(detail?.error || error.message);
      }
      // limpa este aparelho
      await sb.auth.signOut({ scope: "local" }).catch(() => {});
      Offline.keepUser(null); await Offline.clear().catch(() => {});
      try { for (const k of ["vaus-login", "vaus-ultima", "vaus-convite"]) localStorage.removeItem(k); } catch {}
      alert("Sua conta foi excluída.");
      location.replace("./");
    });
    d.onclose = () => d.remove();
    d.oncancel = e => { if (busy) e.preventDefault(); };
    document.body.append(d);
    paint();
    d.showModal();
  }
})();
