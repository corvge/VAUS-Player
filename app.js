// ===== Preencha com os dados do seu projeto (são chaves públicas) =====
const SUPABASE_URL = "https://qdunspxhtgpcqatqimqw.supabase.co";
const SUPABASE_KEY = "sb_publishable_GQ_KAWbi2J1WENon09zFCw_m7_a7Qpd";
// NUNCA coloque aqui a chave secret / service_role.

const $ = id => document.getElementById(id);
const audio = $("audio");
const MAX = 50 * 1024 * 1024;
const DAWS = ["Reaper", "FL Studio", "Ableton Live", "Outro"];
let sb, user, albums = [], album = null, tracks = [], projects = [], urls = {}, cur = null, tab = "albums", queue = [], likeRows = [], viewRows = [];

const say = t => { $("msg").textContent = t || ""; $("msg").hidden = !t; if (t) scrollTo(0, 0); };
const clock = s => isFinite(s) ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") : "0:00";
const node = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const btn = (textContent, onclick, className = "") => node("button", { type: "button", textContent, onclick, className });
const field = (value, label, save) => node("input", { type: "text", value, ariaLabel: label, placeholder: label, onchange: e => save(e.target.value.trim()) });
const myName = () => user.user_metadata?.name || user.email.split("@")[0];
function twice(label, action) {
  let t; const b = btn(label, () => {
    if (b.dataset.armed) { clearTimeout(t); return run(action); }
    b.dataset.armed = 1; b.textContent = "Toque de novo para confirmar";
    t = setTimeout(() => { delete b.dataset.armed; b.textContent = label; }, 4000);
  }, "wide"); return b;
}
// toda resposta do Supabase passa por aqui
async function q(promise) { const { data, error } = await promise; if (error) throw error; return data; }
async function run(job) { try { await job(); } catch (e) { say("Não deu certo: " + (e.message || e)); } }
const files = () => sb.storage.from("vaus");

async function upload(file, albumId) {
  if (file.size > MAX) throw new Error(file.name + " passa de 50 MB, o limite do plano grátis.");
  const ext = (file.name.match(/\.[a-z0-9]{1,5}$/i) || [""])[0].toLowerCase();
  const path = `${albumId}/${crypto.randomUUID()}${ext}`;
  await q(files().upload(path, file, { contentType: file.type || "application/octet-stream" }));
  return path;
}
async function sign(paths) {
  const list = [...new Set(paths.filter(Boolean))];
  if (!list.length) return;
  for (const r of await q(files().createSignedUrls(list, 60 * 60 * 12))) if (r.signedUrl) urls[r.path] = r.signedUrl;
}

// ---------- carregar ----------
async function loadAlbums() {
  albums = await q(sb.from("albums").select("*").order("created"));
  await sign(albums.map(a => a.cover_path));
  album = albums.find(a => a.id === album?.id) || null;
}
async function loadAlbum() {
  if (!album) { tracks = []; projects = []; likeRows = []; viewRows = []; return; }
  const id = album.id;
  const t = await q(sb.from("tracks").select("*, notes(*)").eq("album_id", id).order("created"));
  const trackIds = t.map(x => x.id);
  const [likes, views] = trackIds.length ? await Promise.all([
    q(sb.from("track_likes").select("track_id,user_id").in("track_id", trackIds)),
    q(sb.from("track_views").select("track_id,user_id").in("track_id", trackIds))
  ]) : [[], []];
  const p = await q(sb.from("projects").select("*, versions(*)").eq("album_id", id).order("created"));
  const m = await q(sb.from("members").select("*").eq("album_id", id));
  await sign(t.flatMap(x => [x.path, x.cover_path]));
  if (album?.id !== id) return;
  tracks = t; likeRows = likes; viewRows = views; projects = p; album.members = m;
  if (cur) cur = tracks.find(x => x.id === cur.id) || cur;
}
const refresh = async () => { await loadAlbums(); await loadAlbum(); show(); };

// ---------- telas ----------
const picture = (path, cls) => path && urls[path] ? node("img", { src: urls[path], alt: "", className: cls }) : node("div", { className: cls });
function show() {
  for (const [k, id] of [["player", "vPlayer"], ["albums", "vAlbums"], ["projects", "vProjects"]]) $(id).hidden = k !== tab;
  document.querySelectorAll("nav button").forEach(b => b.setAttribute("aria-current", b.dataset.tab === tab));
  renderPlayer();
  if (tab === "albums") renderAlbums();
  if (tab === "projects") renderProjects();
}
function renderPlayer() {
  const path = cur?.cover_path || (cur && albums.find(a => a.id === cur.album_id)?.cover_path);
  $("cover").replaceChildren(urls[path] ? node("img", { src: urls[path], alt: "" }) : cur ? "+ Pôr capa" : "Escolha uma música em Álbuns");
  $("name").textContent = cur ? cur.name : "Nenhuma música";
  $("edit").hidden = $("notesBox").hidden = !cur;
  $("play").textContent = $("miniPlay").textContent = audio.paused ? "Tocar" : "Pausar";
  $("mini").hidden = !cur || tab === "player";
  $("miniName").textContent = cur?.name || "";
  $("notes").replaceChildren(...(cur?.notes || []).slice().sort((a, b) => a.done - b.done || a.at - b.at).map(n =>
    node("div", { className: "note" + (n.done ? " done" : "") },
      btn(clock(n.at), () => { audio.currentTime = n.at; start(); }),
      node("p", { textContent: n.text + (n.author ? "  — " + n.author : "") }),
      btn(n.done ? "↺" : "✓", () => run(async () => { await q(sb.from("notes").update({ done: !n.done }).eq("id", n.id)); n.done = !n.done; renderPlayer(); })),
      btn("✕", () => run(async () => { await q(sb.from("notes").delete().eq("id", n.id)); cur.notes.splice(cur.notes.indexOf(n), 1); renderPlayer(); })))));
}
function albumPicker() {
  const s = node("select", { ariaLabel: "Álbum", onchange: () => run(async () => { album = albums.find(a => a.id === s.value) || null; await loadAlbum(); show(); }) },
    new Option("Escolha um álbum…", ""), ...albums.map(a => new Option(a.name, a.id, false, a.id === album?.id)));
  return s;
}
function renderAlbums() {
  const box = $("vAlbums");
  if (!album) {
    box.replaceChildren(
      btn("+ Novo álbum", () => run(async () => {
        const id = await q(sb.rpc("create_album", { album_name: "Novo álbum", who: myName() }));
        await loadAlbums(); album = albums.find(a => a.id === id); await loadAlbum(); show();
      }), "solid wide"),
      node("div", { className: "grid" }, ...albums.map(a => node("button", { className: "alb", onclick: () => run(async () => { album = a; await loadAlbum(); show(); }) },
        picture(a.cover_path, "thumb"), a.name))));
    return;
  }
  const a = album, mine = a.owner === user.id;
  const link = location.origin + location.pathname + "?c=" + a.code;
  const invite = node("input", { type: "text", readOnly: true, value: link, ariaLabel: "Link de convite" });
  const copy = btn("Copiar convite", async () => { try { await navigator.clipboard.writeText(link); copy.textContent = "Copiado"; } catch { invite.select(); } }, "solid wide");
  box.replaceChildren(
    btn("‹ Álbuns", () => { album = null; show(); }, "wide"),
    node("button", { className: "bigcover", onclick: () => pickCover("albums", a) }, urls[a.cover_path] ? node("img", { src: urls[a.cover_path], alt: "" }) : "+ Pôr capa"),
    field(a.name, "Nome do álbum", v => v && run(async () => { await q(sb.from("albums").update({ name: v }).eq("id", a.id)); a.name = v; })),
    node("h2", { className: "gap", textContent: "Faixas" }),
    ...tracks.map(t => {
      const likes = likeRows.filter(x => x.track_id === t.id);
      const views = viewRows.filter(x => x.track_id === t.id);
      const liked = likes.some(x => x.user_id === user.id);
      return node("div", { className: "line" },
        btn("▶\uFE0E", () => { queue = tracks.slice(); select(t); }),
        field(t.name, "Nome da faixa", v => v && run(async () => { await q(sb.from("tracks").update({ name: v }).eq("id", t.id)); t.name = v; renderPlayer(); })),
        btn((liked ? "♥ " : "♡ ") + likes.length, () => run(async () => {
          if (liked) {
            await q(sb.from("track_likes").delete().eq("track_id", t.id).eq("user_id", user.id));
            likeRows = likeRows.filter(x => !(x.track_id === t.id && x.user_id === user.id));
          } else {
            await q(sb.from("track_likes").insert({ track_id: t.id, user_id: user.id }));
            likeRows.push({ track_id: t.id, user_id: user.id });
          }
          renderAlbums();
        })),
        node("span", { textContent: " " + views.length + " visualizações" }),
        btn("›", () => { queue = tracks.slice(); select(t); tab = "player"; show(); })
      );
    }),
    btn("+ Enviar faixas (até 50 MB cada)", () => $("fAudio").click(), "solid wide"),
    node("h2", { className: "gap", textContent: "Colaboradores" }),
    node("p", { textContent: (a.members || []).map(m => m.name).join(", ") }),
    node("p", { className: "msg", textContent: "Quem abrir este link e criar conta entra no álbum e pode editar. Envie só para quem você confia." }),
    invite, node("div", { style: "height:8px" }), copy,
    mine ? twice("Excluir álbum e todos os arquivos", async () => {
      const paths = [a.cover_path, ...tracks.flatMap(t => [t.path, t.cover_path]), ...projects.flatMap(p => p.versions.map(v => v.path))].filter(Boolean);
      if (paths.length) await q(files().remove(paths));
      await q(sb.from("albums").delete().eq("id", a.id));
      if (cur?.album_id === a.id) stop();
      album = null; await refresh();
    }) : "");
}
function renderProjects() {
  const box = $("vProjects");
  if (!album) return box.replaceChildren(albumPicker(), node("p", { className: "msg", textContent: "Os projetos ficam dentro de um álbum." }));
  box.replaceChildren(albumPicker(),
    node("p", { className: "msg", textContent: "Compacte a pasta do projeto em .zip (até 50 MB)." }),
    btn("+ Novo projeto", () => pickProject(null), "solid wide"),
    ...projects.map(p => {
      const vs = p.versions.slice().sort((x, y) => x.created.localeCompare(y.created));
      const patch = (k, v) => run(async () => { await q(sb.from("projects").update({ [k]: v }).eq("id", p.id)); p[k] = v; });
      return node("div", { className: "card" },
        field(p.name, "Nome do projeto", v => v && patch("name", v)),
        node("div", { className: "row" }, node("select", { ariaLabel: "Programa", onchange: e => patch("daw", e.target.value) }, ...DAWS.map(d => new Option(d, d, false, d === p.daw)))),
        ...vs.map((v, i) => node("div", { className: "line" },
          node("span", { style: "flex:1", textContent: `v${i + 1} · ${v.author} · ${new Date(v.created).toLocaleDateString("pt-BR")} · ${(v.size / 1e6).toFixed(1)} MB` }),
          btn("Baixar", () => run(async () => {
            const name = `${p.name.replace(/[\\/:*?"<>|]/g, "_")} v${i + 1}.zip`;
            const d = await q(files().createSignedUrl(v.path, 300, { download: name }));
            location.assign(d.signedUrl);
          })))).reverse(),
        node("textarea", { rows: 2, value: p.note, placeholder: "O que precisa alterar?", onchange: e => patch("note", e.target.value) }),
        btn("Enviar nova versão", () => pickProject(p), "wide"),
        twice("Excluir projeto", async () => {
          if (vs.length) await q(files().remove(vs.map(v => v.path)));
          await q(sb.from("projects").delete().eq("id", p.id)); await loadAlbum(); show();
        }));
    }));
}

// ---------- player ----------
const start = () => { if (cur) audio.play().catch(() => renderPlayer()); };
function select(t) {
  if (cur?.id !== t.id) {
    cur = t; audio.src = urls[t.path] || ""; $("seek").value = 0; $("text").value = "";
    if (!viewRows.some(x => x.track_id === t.id && x.user_id === user.id)) {
      run(async () => {
        await q(sb.from("track_views").upsert(
          { track_id: t.id, user_id: user.id },
          { onConflict: "track_id,user_id", ignoreDuplicates: true }
        ));
        if (!viewRows.some(x => x.track_id === t.id && x.user_id === user.id)) {
          viewRows.push({ track_id: t.id, user_id: user.id });
          if (tab === "albums") renderAlbums();
        }
      });
    }
  }
  renderPlayer(); start();
}
function stop() { cur = null; audio.pause(); audio.removeAttribute("src"); audio.load(); }
function step(d) { if (!cur || !queue.length) return; const i = queue.findIndex(t => t.id === cur.id); select(queue[(i + d + queue.length) % queue.length]); }
const jump = s => { if (cur) audio.currentTime = Math.max(0, Math.min(audio.duration || 0, audio.currentTime + s)); };
$("play").onclick = $("miniPlay").onclick = () => !cur ? (tab = "albums", show()) : audio.paused ? start() : audio.pause();
$("prev").onclick = () => step(-1); $("next").onclick = () => step(1);
$("back").onclick = () => jump(-10); $("fwd").onclick = () => jump(10);
audio.onplay = audio.onpause = () => { $("play").textContent = $("miniPlay").textContent = audio.paused ? "Tocar" : "Pausar"; };
audio.onended = () => { if (queue.findIndex(t => t.id === cur?.id) < queue.length - 1) step(1); };
audio.onloadedmetadata = () => $("dur").textContent = clock(audio.duration);
audio.ontimeupdate = () => { $("cur").textContent = clock(audio.currentTime); if (audio.duration) $("seek").value = audio.currentTime / audio.duration * 1000; };
$("seek").oninput = () => { if (audio.duration) audio.currentTime = $("seek").value / 1000 * audio.duration; };
$("miniName").onclick = () => { tab = "player"; show(); };
document.querySelectorAll("nav button").forEach(b => b.onclick = () => { tab = b.dataset.tab; say(""); run(async () => { show(); await refresh(); }); });
$("addNote").onclick = () => run(async () => {
  const text = $("text").value.trim(), t = cur;
  if (!t || !text) return;
  const n = await q(sb.from("notes").insert({ track_id: t.id, at: audio.currentTime || 0, text, author: myName() }).select().single());
  (t.notes ||= []).push(n); $("text").value = ""; renderPlayer();
});
$("btnName").onclick = () => {
  const i = field(cur.name, "Novo nome", v => { const t = cur; if (v) run(async () => { await q(sb.from("tracks").update({ name: v }).eq("id", t.id)); t.name = v; renderPlayer(); }); });
  i.onblur = () => i.remove(); $("name").replaceChildren(i); i.focus();
};
$("delTrack").onclick = e => {
  const b = e.currentTarget;
  if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = "Toque de novo para excluir"; return setTimeout(() => { delete b.dataset.armed; b.textContent = "Excluir música"; }, 4000); }
  delete b.dataset.armed; b.textContent = "Excluir música";
  run(async () => { const t = cur; await q(files().remove([t.path, t.cover_path].filter(Boolean))); await q(sb.from("tracks").delete().eq("id", t.id)); stop(); await refresh(); });
};

// ---------- envios ----------
$("fAudio").onchange = e => { const list = [...e.target.files], a = album; e.target.value = ""; run(async () => {
  const errors = [];
  for (const [i, f] of list.entries()) {
    say(`Enviando ${i + 1}/${list.length}: ${f.name}`);
    try { const path = await upload(f, a.id); await q(sb.from("tracks").insert({ album_id: a.id, name: f.name.replace(/\.[^.]+$/, ""), path })); }
    catch (err) { errors.push(err.message); }
  }
  await refresh(); say(errors.join(" "));
}); };
let coverFor = null;
function pickCover(table, item) { coverFor = { table, item }; $("fCover").click(); }
$("cover").onclick = $("btnCover").onclick = () => cur ? pickCover("tracks", cur) : (tab = "albums", show());
function square(file) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), i = new Image();
    i.onload = () => { const s = Math.min(i.width, i.height), c = document.createElement("canvas"); c.width = c.height = 700;
      c.getContext("2d").drawImage(i, (i.width - s) / 2, (i.height - s) / 2, s, s, 0, 0, 700, 700); URL.revokeObjectURL(u);
      c.toBlob(b => b ? ok(new File([b], "capa.jpg", { type: "image/jpeg" })) : no(new Error("Imagem inválida")), "image/jpeg", .85); };
    i.onerror = () => no(new Error("Não consegui abrir essa imagem")); i.src = u;
  });
}
$("fCover").onchange = e => { const f = e.target.files[0], { table, item } = coverFor || {}; e.target.value = ""; if (!f) return; run(async () => {
  say("Enviando capa…");
  const old = item.cover_path, path = await upload(await square(f), table === "albums" ? item.id : item.album_id);
  await q(sb.from(table).update({ cover_path: path }).eq("id", item.id));
  item.cover_path = path;
  if (old) await files().remove([old]);
  await sign([path]); await refresh(); say("");
}); };
let projectFor = null;
function pickProject(p) { projectFor = p; $("fProj").click(); }
$("fProj").onchange = e => { const f = e.target.files[0], a = album, old = projectFor; e.target.value = ""; if (!f) return; run(async () => {
  if (!/\.zip$/i.test(f.name)) throw new Error("Envie um arquivo .zip");
  say("Enviando projeto…");
  const path = await upload(f, a.id);
  const p = old || await q(sb.from("projects").insert({ album_id: a.id, name: f.name.replace(/\.zip$/i, "") }).select().single());
  await q(sb.from("versions").insert({ project_id: p.id, path, size: f.size, author: myName() }));
  await loadAlbum(); show(); say("");
}); };

// ---------- conta ----------
const invite = new URLSearchParams(location.search).get("c");
if (invite) try { localStorage.setItem("vaus-convite", invite); } catch {}
async function enter(session) {
  const changed = session?.user?.id !== user?.id;
  user = session?.user || null;
  $("auth").hidden = !!user; $("app").hidden = $("out").hidden = !user;
  if (!user) { stop(); album = null; albums = []; tracks = []; projects = []; $("mini").hidden = true; return; }
  if (!changed) return;
  await run(async () => {
    let code = invite; try { code = code || localStorage.getItem("vaus-convite"); } catch {}
    if (code) {
      try { localStorage.removeItem("vaus-convite"); } catch {}
      history.replaceState(null, "", location.pathname);
      const id = await q(sb.rpc("join_album", { invite: code, who: myName() }));
      await loadAlbums(); album = albums.find(a => a.id === id) || null;
    }
    await refresh();
  });
}
$("auth").onsubmit = e => { e.preventDefault(); say(""); run(async () => { await q(sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("pass").value })); }); };
$("signup").onclick = () => { if (!$("auth").reportValidity()) return; say(""); run(async () => {
  const name = $("who").value.trim().slice(0, 60);
  if (!name) throw new Error("Escreva seu nome");
  const d = await q(sb.auth.signUp({ email: $("email").value.trim(), password: $("pass").value, options: { data: { name } } }));
  if (!d.session) say("Confirme o e-mail para entrar (ou desligue a confirmação no Supabase).");
}); };
$("out").onclick = () => run(async () => { await q(sb.auth.signOut()); });

if (SUPABASE_URL.startsWith("COLE")) say("Falta preencher a URL e a chave do Supabase no arquivo app.js.");
else {
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  // setTimeout: o Supabase não permite chamadas dentro deste aviso
  sb.auth.onAuthStateChange((_, session) => setTimeout(() => enter(session), 0));
}
