// ===== Preencha com os dados do seu projeto (são chaves públicas) =====
const SUPABASE_URL =  "https://qdunspxhtgpcqatqimqw.supabase.co";
const SUPABASE_KEY =  "sb_publishable_GQ_KAWbi2J1WENon09zFCw_m7_a7Qpd";
// NUNCA coloque aqui a chave secret / service_role.

const $ = id => document.getElementById(id);
const audio = $("audio");
const MAX = 50 * 1024 * 1024;
const DAWS = ["Reaper", "FL Studio", "Ableton Live", "Outro"];
let sb, user, albums = [], album = null, tracks = [], projects = [], urls = {}, cur = null, tab = "albums", queue = [];
let editFor = null; // música com o menu da capa aberto

const say = t => { $("msg").textContent = t || ""; $("msg").hidden = !t; if (t) scrollTo(0, 0); };
const clock = s => isFinite(s) ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") : "0:00";
const node = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const btn = (textContent, onclick, className = "") => node("button", { type: "button", textContent, onclick, className });
const field = (value, label, save) => node("input", { type: "text", value, ariaLabel: label, placeholder: label, onchange: e => save(e.target.value.trim()) });
const myName = () => user.user_metadata?.name || (user.email || "Visitante").split("@")[0];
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
  // o que está baixado toca direto do aparelho
  for (const p of paths) if (Offline.local[p]) urls[p] = Offline.local[p];
  const list = [...new Set(paths.filter(p => p && !Offline.local[p]))];
  if (!list.length || !navigator.onLine) return;
  for (const r of await q(files().createSignedUrls(list, 60 * 60 * 12))) if (r.signedUrl) urls[r.path] = r.signedUrl;
}

// ---------- links públicos ----------
function shareBox(kind, id, albumId, label) {
  const box = node("div", {});
  const open = btn(label, () => run(async () => {
    let s = await q(sb.from("shares").select("code").eq("target", id).maybeSingle());
    s ||= await q(sb.from("shares").insert({ kind, target: id, album_id: albumId }).select("code").single());
    const link = new URL("s.html?s=" + s.code, location.href).href;
    const input = node("input", { type: "text", readOnly: true, value: link, ariaLabel: "Link público" });
    const copy = btn("Copiar link público", async () => { try { await navigator.clipboard.writeText(link); copy.textContent = "Copiado"; } catch { input.select(); } }, "solid");
    const off = btn("Desativar link", () => run(async () => { await q(sb.from("shares").delete().eq("target", id)); box.replaceChildren(open); }));
    box.replaceChildren(input, node("div", { className: "row" }, copy, off));
  }), "wide");
  box.append(open);
  return box;
}

// ---------- carregar ----------
let offline = false; // true quando a lista veio do aparelho
async function loadAlbums() {
  const saved = Offline.albums(user.id);
  try {
    if (!navigator.onLine) throw new Error("Sem internet");
    albums = await q(sb.from("albums").select("*").order("created"));
    offline = false;
  } catch (e) {
    if (!saved.length && navigator.onLine) throw e;
    albums = saved; offline = true;
  }
  if (!offline) {
    // álbum que sumiu da lista (removido ou excluído): sai também deste aparelho
    const has = id => albums.some(a => a.id === id);
    for (const a of saved) if (!has(a.id)) forget(await Offline.remove(user.id, a.id));
    if (cur && !has(cur.album_id)) stop();
  }
  await sign(albums.map(a => a.cover_path));
  album = albums.find(a => a.id === album?.id) || null;
}
async function loadAlbum() {
  if (!album) { tracks = []; projects = []; return; }
  const id = album.id;
  if (offline) {
    const e = Offline.get(user.id, id);
    tracks = e?.tracks || []; projects = []; album.members = [];
    await sign(tracks.flatMap(x => [x.path, x.cover_path, x.anim_path]));
    if (cur) cur = tracks.find(x => x.id === cur.id) || cur;
    return;
  }
  const t = await q(sb.from("tracks").select("*, notes(*)").eq("album_id", id).order("created"));
  const p = await q(sb.from("projects").select("*, versions(*)").eq("album_id", id).order("created"));
  const m = await q(sb.from("members").select("*").eq("album_id", id));
  await sign(t.flatMap(x => [x.path, x.cover_path, x.anim_path]));
  if (album?.id !== id) return;
  await loadStats(id);
  if (album?.id !== id) return;
  tracks = t; projects = p; album.members = m;
  if (cur) cur = tracks.find(x => x.id === cur.id) || cur;
  // álbum já baixado: atualiza nomes e notas guardados no aparelho
  if (Offline.get(user.id, id)) await Offline.save(user.id, album, t).then(forget).catch(() => {});
}
// confere se o dono removeu esta conta enquanto o site estava aberto
async function checkAccess() {
  if (!user || !albums.length || offline || !navigator.onLine || document.hidden) return;
  const { data, error } = await sb.from("albums").select("id");
  if (error || !user || albums.every(a => data.some(d => d.id === a.id))) return;
  await run(refresh);
}
setInterval(checkAccess, 30000);
document.addEventListener("visibilitychange", checkAccess);
// ---------- baixar álbum ----------
const forget = removed => removed.forEach(p => delete urls[p]);
let downloading = null; // { id, text }
async function download(a) {
  if (downloading) return;
  const list = tracks.slice(), who = user.id;
  downloading = { id: a.id, text: "Preparando…" };
  try {
    navigator.storage?.persist?.().catch(() => {}); // pede para o navegador não apagar sozinho
    show();
    await sign([a.cover_path, ...list.flatMap(t => [t.path, t.cover_path, t.anim_path])]);
    const extra = async path => { if (path && urls[path]) await Offline.saveFile(path, urls[path]).catch(() => {}); };
    await extra(a.cover_path);
    for (const [i, t] of list.entries()) {
      downloading.text = `Baixando ${i + 1} de ${list.length}…`; show();
      await Offline.saveFile(t.path, urls[t.path]);
      await extra(t.cover_path); await extra(t.anim_path);
      if (user?.id !== who) return;
      await Offline.save(who, a, list);
    }
    say("");
  } finally { downloading = null; if (user) show(); }
}
function downloadBox(a) {
  if (!Offline.available()) return "";
  const entry = Offline.get(user.id, a.id);
  if (downloading?.id === a.id) return node("p", { className: "msg", role: "status", textContent: downloading.text });
  const missing = tracks.filter(t => !entry?.tracks.some(x => x.path === t.path)).length;
  return node("div", {},
    tracks.length && !entry && !offline ? btn("Baixar álbum para ouvir offline", () => run(() => download(a)), "wide") : "",
    entry && missing && !offline ? btn(`Baixar o que falta (${missing})`, () => run(() => download(a)), "wide") : "",
    entry ? node("p", { className: "msg", textContent: `${entry.tracks.length} faixa(s) disponível(is) sem internet.` }) : "",
    entry ? twice("Remover download", async () => { forget(await Offline.remove(user.id, a.id)); await refresh(); }) : "");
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
  renderCover();
  const albumName = cur && albums.find(a => a.id === cur.album_id)?.name;
  $("albumTag").textContent = albumName ? "Álbum: " + albumName : "";
  $("albumTag").hidden = !albumName;
  $("btnNoAnim").hidden = !cur?.anim_path;
  $("name").textContent = cur ? cur.name : "Nenhuma música";
  $("notesBox").hidden = !cur;
  $("edit").hidden = !cur || editFor !== cur.id;
  $("cover").setAttribute("aria-expanded", String(!$("edit").hidden));
  $("btnNoCover").hidden = !cur?.cover_path;
  paintPlay();
  $("mini").hidden = !cur || tab === "player";
  $("miniName").textContent = cur?.name || "";
  const sh = $("shareTrack");
  if (sh.dataset.id !== (cur?.id || "")) { sh.dataset.id = cur?.id || ""; sh.replaceChildren(...(cur ? [shareBox("track", cur.id, cur.album_id, "Compartilhar faixa")] : [])); }
  renderNotes();
  paintSocial();
}
// ---------- capa (fixa parada, animada tocando) ----------
let coverKey = "";
function renderCover() {
  const still = cur?.cover_path || (cur && albums.find(a => a.id === cur.album_id)?.cover_path);
  const anim = cur?.anim_path && urls[cur.anim_path] ? cur.anim_path : "";
  const isVideo = /\.(mp4|webm|mov)$/i.test(anim);
  const path = anim && (isVideo || !audio.paused) ? anim : still;
  // só recria quando o arquivo muda, para o vídeo não voltar ao começo
  const key = urls[path] ? path : cur ? "vazia" : "sem-musica";
  if (key !== coverKey) {
    coverKey = key;
    $("cover").replaceChildren(!urls[path] ? (cur ? "+ Pôr capa" : "Escolha uma música em Álbuns")
      : path === anim && isVideo ? node("video", { src: urls[path] + "#t=0.001", muted: true, loop: true, playsInline: true, preload: "auto", poster: urls[still] || "" })
      : node("img", { src: urls[path], alt: "" }));
  }
  const video = $("cover").querySelector("video");
  if (video) audio.paused ? video.pause() : video.play().catch(() => {});
  ligarClipe(audio, video);
}
// ---------- marcadores de notas ----------
let mark = null, draft = ""; // mark = { track, at }
const near = (n, at) => Math.abs(n.at - at) < 1;
function renderNotes() {
  if (mark && mark.track !== cur?.id) mark = null;
  const all = cur?.notes || [], dur = audio.duration, points = [];
  for (const n of all.slice().sort((a, b) => a.at - b.at)) if (!points.some(at => near(n, at))) points.push(n.at);
  if (mark && !points.some(at => Math.abs(at - mark.at) < 1)) points.push(mark.at);
  $("marks").replaceChildren(...(dur ? points.map(at => {
    const b = btn("✎", () => openMark(at));
    b.style.left = `calc(8px + (100% - 16px) * ${Math.min(1, at / dur)})`;
    b.ariaLabel = "Nota em " + clock(at); b.ariaPressed = !!mark && near(mark, at);
    return b;
  }) : []));
  const box = $("notes");
  box.hidden = !mark;
  if (!mark) return box.replaceChildren();
  const text = node("textarea", { rows: 2, value: draft, maxLength: 4000, placeholder: "O que precisa alterar?", oninput: () => draft = text.value });
  box.replaceChildren(
    node("h2", { textContent: "Nota em " + clock(mark.at) }),
    ...all.filter(n => near(n, mark.at)).map(n => node("div", { className: "note" + (n.done ? " done" : "") },
      node("p", { textContent: n.text + (n.author ? "  — " + n.author : "") }),
      btn(n.done ? "↺" : "✓", () => run(async () => { await q(sb.from("notes").update({ done: !n.done }).eq("id", n.id)); n.done = !n.done; renderNotes(); })),
      btn("✕", () => run(async () => { await q(sb.from("notes").delete().eq("id", n.id)); cur.notes.splice(cur.notes.indexOf(n), 1); renderNotes(); })))),
    text,
    node("div", { className: "row" }, btn("Salvar nota", saveNote, "solid"), btn("Fechar", () => { mark = null; draft = ""; renderNotes(); })));
}
function openMark(at) {
  const t = cur;
  mark = { track: t.id, at }; draft = ""; audio.currentTime = at; renderNotes();
  // busca notas novas de quem recebeu o link
  if (!offline && navigator.onLine) run(async () => { t.notes = await q(sb.from("notes").select("*").eq("track_id", t.id)); if (cur !== t) return; const typing = document.activeElement?.tagName === "TEXTAREA"; renderNotes(); if (typing) $("notes").querySelector("textarea")?.focus(); });
}
const saveNote = () => run(async () => {
  const text = draft.trim(), t = cur, m = mark;
  if (!t || !m || !text) return;
  if (!navigator.onLine) return say("Para salvar a nota, conecte à internet.");
  const n = await q(sb.from("notes").insert({ track_id: t.id, at: m.at, text, author: myName() }).select().single());
  (t.notes ||= []).push(n); draft = ""; renderNotes();
});
function albumPicker() {
  const s = node("select", { ariaLabel: "Álbum", onchange: () => run(async () => { album = albums.find(a => a.id === s.value) || null; await loadAlbum(); show(); }) },
    new Option("Escolha um álbum…", ""), ...albums.map(a => new Option(a.name, a.id, false, a.id === album?.id)));
  return s;
}
function renderAlbums() {
  const box = $("vAlbums");
  if (!album) {
    box.replaceChildren(
      offline ? node("p", { className: "msg", textContent: "Sem internet: aqui estão os álbuns baixados." }) : btn("+ Novo álbum", () => run(async () => {
        const id = await q(sb.rpc("create_album", { album_name: "Novo álbum", who: myName() }));
        await loadAlbums(); album = albums.find(a => a.id === id); await loadAlbum(); show();
      }), "solid wide"),
      node("div", { className: "grid" }, ...albums.map(a => node("button", { className: "alb", onclick: () => run(async () => { album = a; await loadAlbum(); show(); }) },
        picture(a.cover_path, "thumb"), a.name, Offline.get(user.id, a.id) ? node("small", { textContent: "Baixado" }) : ""))));
    return;
  }
  const a = album, mine = a.owner === user.id;
  if (offline) return box.replaceChildren(
    btn("‹ Álbuns", () => { album = null; show(); }, "wide"),
    node("h2", { textContent: a.name }),
    ...tracks.map(t => btn(t.name, () => { queue = tracks.slice(); select(t); tab = "player"; show(); }, "wide")),
    downloadBox(a));
  const link = location.origin + location.pathname + "?c=" + a.code;
  const invite = node("input", { type: "text", readOnly: true, value: link, ariaLabel: "Link de convite" });
  const copy = btn("Copiar convite", async () => { try { await navigator.clipboard.writeText(link); copy.textContent = "Copiado"; } catch { invite.select(); } }, "solid wide");
  box.replaceChildren(
    btn("‹ Álbuns", () => { album = null; show(); }, "wide"),
    node("button", { className: "bigcover", onclick: () => pickCover("albums", a) }, urls[a.cover_path] ? node("img", { src: urls[a.cover_path], alt: "" }) : "+ Pôr capa"),
    field(a.name, "Nome do álbum", v => v && run(async () => { await q(sb.from("albums").update({ name: v }).eq("id", a.id)); a.name = v; })),
    node("h2", { className: "gap", textContent: "Faixas" }),
    ...tracks.map(t => node("div", { className: "line" },
      btn("▶\uFE0E", () => { queue = tracks.slice(); select(t); }),
      field(t.name, "Nome da faixa", v => v && run(async () => { await q(sb.from("tracks").update({ name: v }).eq("id", t.id)); t.name = v; renderPlayer(); })),
      node("small", { className: "stat", textContent: statsLabel(t.id) }),
      btn("›", () => { queue = tracks.slice(); select(t); tab = "player"; show(); }))),
    btn("+ Enviar faixas (até 50 MB cada)", () => $("fAudio").click(), "solid wide"),
    downloadBox(a),
    shareBox("album", a.id, a.id, "Compartilhar álbum (só ouvir)"),
    node("h2", { className: "gap", textContent: "Colaboradores" }),
    ...(a.members || []).map(m => node("div", { className: "line" },
      node("span", { style: "flex:1;min-width:0;overflow-wrap:anywhere", textContent: m.name + (m.user_id === a.owner ? " (dono)" : "") }),
      mine && m.user_id !== a.owner ? removeButton(a, m) : "")),
    node("p", { className: "msg", textContent: "Quem abrir este link e criar conta entra no álbum e pode editar. Envie só para quem você confia." }),
    invite, node("div", { style: "height:8px" }), copy,
    mine ? twice("Excluir álbum e todos os arquivos", async () => {
      const paths = [a.cover_path, ...tracks.flatMap(t => [t.path, t.cover_path, t.anim_path]), ...projects.flatMap(p => p.versions.map(v => v.path))].filter(Boolean);
      if (paths.length) await q(files().remove(paths));
      await q(sb.from("albums").delete().eq("id", a.id));
      if (cur?.album_id === a.id) stop();
      album = null; await refresh();
    }) : "");
}
function removeButton(a, m) {
  const b = twice("Remover", async () => {
    await q(sb.rpc("remove_member", { p_album: a.id, p_user: m.user_id }));
    await refresh();
    say(m.name + " foi removido. O link de convite mudou: copie o novo para convidar alguém.");
  });
  b.className = "";
  return b;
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
        shareBox("project", p.id, p.album_id, "Compartilhar projeto"),
        twice("Excluir projeto", async () => {
          if (vs.length) await q(files().remove(vs.map(v => v.path)));
          await q(sb.from("projects").delete().eq("id", p.id)); await loadAlbum(); show();
        }));
    }));
}

// ---------- continuar de onde parou (guardado neste aparelho) ----------
const RESUME = "vaus-ultima";
let resumeAt = 0; // ponto ainda não aplicado ao áudio
function remember() {
  if (!cur || !user) return;
  try { localStorage.setItem(RESUME, JSON.stringify({ user: user.id, album: cur.album_id, track: cur.id, at: resumeAt || audio.currentTime })); } catch {}
}
async function restore() {
  let s; try { s = JSON.parse(localStorage.getItem(RESUME)); } catch {}
  if (cur || !s || s.user !== user?.id) return;
  const a = albums.find(x => x.id === s.album);
  if (!a) return;
  album = a; await loadAlbum();
  const t = tracks.find(x => x.id === s.track);
  if (!t || cur) return show();
  cur = t; queue = tracks.slice(); resumeAt = s.at || 0;
  audio.src = urls[t.path] || "";
  $("cur").textContent = clock(resumeAt);
  tab = "player"; show();
}
addEventListener("pagehide", remember);
document.addEventListener("visibilitychange", () => { if (document.hidden) remember(); });

// ---------- player ----------
function paintPlay() {
  $("miniPlay").textContent = audio.paused ? "Tocar" : "Pausar";
  $("play").classList.toggle("playing", !audio.paused);
  $("play").ariaLabel = audio.paused ? "Tocar" : "Pausar";
}
let shuffle = false, heard = new Set(), past = []; // aleatório: já tocadas e caminho de volta
try { shuffle = localStorage.getItem("vaus-aleatorio") === "1"; audio.loop = localStorage.getItem("vaus-repetir") === "1"; } catch {}
const paintModes = () => { $("shuffle").ariaPressed = shuffle; $("repeat").ariaPressed = audio.loop; };
const keepMode = (key, on) => { try { localStorage.setItem(key, on ? "1" : "0"); } catch {} paintModes(); };
$("shuffle").onclick = () => { shuffle = !shuffle; heard = new Set(); past = []; keepMode("vaus-aleatorio", shuffle); };
$("repeat").onclick = () => { audio.loop = !audio.loop; keepMode("vaus-repetir", audio.loop); };
paintModes();
const start = () => { if (cur) audio.play().catch(() => renderPlayer()); };
function select(t) {
  if (cur?.id !== t.id) { resumeAt = 0; cur = t; audio.src = urls[t.path] || ""; $("seek").value = 0; mark = null; draft = ""; }
  renderPlayer(); remember(); start();
}
function stop() { cur = null; audio.pause(); audio.removeAttribute("src"); audio.load(); }
function step(d, auto) {
  if (!cur || !queue.length) return;
  if (!shuffle) { const i = queue.findIndex(t => t.id === cur.id); return select(queue[(i + d + queue.length) % queue.length]); }
  if (d < 0) {
    while (past.length) { const id = past.pop(), t = queue.find(x => x.id === id); if (t) return select(t); }
    audio.currentTime = 0; return;
  }
  heard.add(cur.id);
  let rest = queue.filter(t => !heard.has(t.id));
  if (!rest.length) { if (auto) return; heard = new Set(); rest = queue.filter(t => t.id !== cur.id); }
  if (!rest.length) return;
  past.push(cur.id); select(rest[Math.floor(Math.random() * rest.length)]);
}
$("play").onclick = $("miniPlay").onclick = () => !cur ? (tab = "albums", show()) : audio.paused ? start() : audio.pause();
$("prev").onclick = () => { if (cur && audio.currentTime > 3) { audio.currentTime = 0; start(); } else step(-1); }; $("next").onclick = () => step(1);
audio.onplay = audio.onpause = () => { remember(); renderCover(); paintPlay(); };
audio.onended = () => { if (shuffle) step(1, true); else if (queue.findIndex(t => t.id === cur?.id) < queue.length - 1) step(1); };
audio.onloadedmetadata = () => { if (resumeAt) { audio.currentTime = resumeAt < audio.duration - 2 ? resumeAt : 0; resumeAt = 0; } $("dur").textContent = clock(audio.duration); renderNotes(); };
audio.ontimeupdate = () => { remember(); $("cur").textContent = clock(audio.currentTime); if (audio.duration) $("seek").value = audio.currentTime / audio.duration * 1000; };
$("seek").oninput = () => { if (audio.duration) audio.currentTime = $("seek").value / 1000 * audio.duration; };
$("miniName").onclick = () => { tab = "player"; show(); };
document.querySelectorAll("nav button").forEach(b => b.onclick = () => { tab = b.dataset.tab; say(""); run(async () => { show(); await refresh(); }); });
$("addNote").onclick = () => {
  if (!cur) return;
  if (!audio.duration) return say("Espere a música carregar.");
  openMark(audio.currentTime);
  $("notes").querySelector("textarea").focus();
};

// ---------- redefinir senha ----------
$("forgot").onclick = () => { $("forgotBox").hidden = !$("forgotBox").hidden; $("resetEmail").value ||= $("email").value; };
$("sendReset").onclick = () => run(async () => {
  const email = $("resetEmail").value.trim();
  if (!email) return say("Digite o e-mail da conta.");
  await q(sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
  say("Se houver uma conta com esse e-mail, o link chegará em instantes.");
});
$("resetEmail").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); $("sendReset").click(); } };
$("savePass").onclick = () => run(async () => {
  const password = $("newPass").value;
  if (password.length < 8) return say("A senha precisa de pelo menos 8 caracteres.");
  await q(sb.auth.updateUser({ password }));
  $("newPass").value = ""; $("newpass").hidden = true; say("Senha alterada.");
});
$("btnName").onclick = () => {
  const i = field(cur.name, "Novo nome", v => { const t = cur; if (v) run(async () => { await q(sb.from("tracks").update({ name: v }).eq("id", t.id)); t.name = v; renderPlayer(); }); });
  i.onblur = () => i.remove(); $("name").replaceChildren(i); i.focus();
};
$("delTrack").onclick = e => {
  const b = e.currentTarget;
  if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = "Toque de novo para excluir"; return setTimeout(() => { delete b.dataset.armed; b.textContent = "Excluir música"; }, 4000); }
  delete b.dataset.armed; b.textContent = "Excluir música";
  run(async () => { const t = cur; await q(files().remove([t.path, t.cover_path, t.anim_path].filter(Boolean))); await q(sb.from("tracks").delete().eq("id", t.id)); stop(); await refresh(); });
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
$("btnCover").onclick = () => cur && pickCover("tracks", cur);
// tocar na capa mostra ou esconde as opções
$("cover").onclick = e => {
  if (!cur) return (tab = "albums", show());
  coverTap(e, () => { editFor = editFor === cur?.id ? null : cur?.id; renderPlayer(); });
};
$("btnNoCover").onclick = () => run(async () => {
  const t = cur, old = t?.cover_path;
  if (!old) return;
  await q(sb.from("tracks").update({ cover_path: null }).eq("id", t.id));
  t.cover_path = null; await files().remove([old]); renderPlayer();
});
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
// ---------- GIF ou vídeo na capa ----------
let animFor = null;
$("btnAnim").onclick = () => { if (cur) { animFor = cur; $("fAnim").click(); } };
$("fAnim").onchange = e => { const f = e.target.files[0], t = animFor; e.target.value = ""; if (!f || !t) return; run(async () => {
  if (!/\.(gif|mp4|webm|mov)$/i.test(f.name)) throw new Error("Envie um GIF ou um vídeo MP4, WebM ou MOV");
  if (f.size > MAX) throw new Error("Use um GIF ou vídeo de até 50 MB");
  say("Enviando animação…");
  const old = t.anim_path, change = { anim_path: await upload(f, t.album_id) };
  // GIF sem capa fixa: usa o primeiro quadro quando a música estiver parada
  if (!t.cover_path && /\.gif$/i.test(f.name)) change.cover_path = await upload(await square(f), t.album_id);
  await q(sb.from("tracks").update(change).eq("id", t.id));
  Object.assign(t, change);
  if (old) await files().remove([old]);
  await sign([change.anim_path, change.cover_path]); await refresh(); say("");
}); };
$("btnNoAnim").onclick = () => run(async () => {
  const t = cur, old = t?.anim_path;
  if (!old) return;
  await q(sb.from("tracks").update({ anim_path: null }).eq("id", t.id));
  t.anim_path = null; await files().remove([old]); renderPlayer();
});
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
  await Offline.ready;
  if (session?.user) Offline.keepUser(session.user);
  // sem sessão por falta de rede: usa a última conta deste aparelho (ao sair, ela é apagada)
  const next = session?.user || Offline.user();
  const changed = next?.id !== user?.id;
  user = next;
  $("auth").hidden = !!user; $("app").hidden = $("out").hidden = !user;
  if (!user) { stop(); album = null; albums = []; tracks = []; projects = []; $("mini").hidden = true; return; }
  if (!changed) return;
  stats = {};
  await run(async () => {
    let code = invite; try { code = code || localStorage.getItem("vaus-convite"); } catch {}
    if (code && navigator.onLine) {
      try { localStorage.removeItem("vaus-convite"); } catch {}
      history.replaceState(null, "", location.pathname);
      try {
        const id = await q(sb.rpc("join_album", { invite: code, who: myName() }));
        await loadAlbums(); album = albums.find(a => a.id === id) || null;
      } catch (e) { say("Não deu para entrar no álbum: " + (e.message || e)); }
    }
    await refresh();
    if (!code) await restore();
  });
}
$("auth").onsubmit = e => { e.preventDefault(); say(""); run(async () => { await q(sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("pass").value })); }); };
$("signup").onclick = () => { if (!$("auth").reportValidity()) return; say(""); run(async () => {
  const name = $("who").value.trim().slice(0, 60);
  if (!name) throw new Error("Escreva seu nome");
  const d = await q(sb.auth.signUp({ email: $("email").value.trim(), password: $("pass").value, options: { data: { name } } }));
  if (!d.session) say("Confirme o e-mail para entrar (ou desligue a confirmação no Supabase).");
}); };
$("guest").onclick = () => { say(""); run(async () => { await q(sb.auth.signInAnonymously({ options: { data: { name: $("who").value.trim().slice(0, 60) || "Visitante" } } })); }); };
$("out").onclick = () => run(async () => {
  if (user?.is_anonymous && !confirm("Você entrou sem conta. Se sair, perde o acesso ao que criou. Sair mesmo assim?")) return;
  if (!navigator.onLine) return say("Conecte à internet para sair da conta.");
  await q(sb.auth.signOut()); Offline.keepUser(null); await Offline.clear(); urls = {}; });

if (SUPABASE_URL.startsWith("COLE")) say("Falta preencher a URL e a chave do Supabase no arquivo app.js.");
else {
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  // setTimeout: o Supabase não permite chamadas dentro deste aviso
  sb.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") $("newpass").hidden = false;
    if (event === "SIGNED_OUT") Offline.keepUser(null);
    setTimeout(() => enter(session), 0);
  });
  // sem internet, não espera o servidor para abrir
  if (!navigator.onLine && Offline.user()) enter(null);
  addEventListener("online", () => { if (user) run(async () => { await refresh(); }); });
  addEventListener("offline", () => { if (user) run(async () => { await refresh(); }); });
}

// ---------- controles na tela bloqueada ----------
if ("mediaSession" in navigator) {
  const ms = navigator.mediaSession;
  let lastPositionUpdate = 0;

  function updateMediaMetadata() {
    if (!cur) return;
    const a = albums.find(x => x.id === cur.album_id);
    const art = urls[cur.cover_path || a?.cover_path];
    const ext = (cur.cover_path || a?.cover_path || "").split(".").pop()?.toLowerCase();
    const mime = ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" })[ext] || "image/*";
    try {
      ms.metadata = new MediaMetadata({
        title: cur.name,
        artist: "VAUS",
        album: a?.name || "",
        artwork: art ? [{ src: art, sizes: "512x512", type: mime }] : []
      });
    } catch {}
  }

  function updateMediaState() {
    try { ms.playbackState = audio.paused ? "paused" : "playing"; } catch {}
    if (!cur || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const now = Date.now();
    if (now - lastPositionUpdate < 900 && !audio.paused) return;
    lastPositionUpdate = now;
    try {
      ms.setPositionState({
        duration: audio.duration,
        playbackRate: audio.playbackRate || 1,
        position: Math.max(0, Math.min(audio.currentTime || 0, audio.duration))
      });
    } catch {}
  }

  const actions = {
    play: () => start(),
    pause: () => audio.pause(),
    previoustrack: () => step(-1),
    nexttrack: () => step(1),
    seekto: d => {
      if (Number.isFinite(d.seekTime) && Number.isFinite(audio.duration)) {
        audio.currentTime = Math.max(0, Math.min(d.seekTime, audio.duration));
        updateMediaState();
      }
    },
    seekbackward: d => {
      if (Number.isFinite(audio.duration)) audio.currentTime = Math.max(0, audio.currentTime - (d.seekOffset || 10));
      updateMediaState();
    },
    seekforward: d => {
      if (Number.isFinite(audio.duration)) audio.currentTime = Math.min(audio.duration, audio.currentTime + (d.seekOffset || 10));
      updateMediaState();
    }
  };
  for (const [name, fn] of Object.entries(actions)) {
    try { ms.setActionHandler(name, fn); } catch {}
  }
  audio.addEventListener("loadedmetadata", () => { updateMediaMetadata(); updateMediaState(); });
  audio.addEventListener("durationchange", updateMediaState);
  audio.addEventListener("playing", () => { updateMediaMetadata(); updateMediaState(); });
  audio.addEventListener("play", updateMediaState);
  audio.addEventListener("pause", updateMediaState);
  audio.addEventListener("timeupdate", updateMediaState);
  audio.addEventListener("ratechange", updateMediaState);
}
