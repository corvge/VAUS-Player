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
