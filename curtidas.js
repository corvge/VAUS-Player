// ---------- curtidas e reproduções ----------
let stats = {}; // id da faixa -> { likes, liked, plays }
const statsLabel = id => stats[id] ? `♥ ${num(stats[id].likes)}   ▶\uFE0E ${num(stats[id].plays)}` : "";

async function loadStats(albumId) {
  try { for (const r of await q(sb.rpc("track_stats", { p_album: albumId }))) stats[r.track_id] = r; }
  catch {} // sem o curtidas.sql ou sem internet, o player segue normal
}
function paintSocial() {
  const s = cur && !offline && stats[cur.id];
  $("social").hidden = !s;
  if (!s) return;
  $("like").setAttribute("aria-pressed", String(s.liked));
  $("likes").textContent = count(s.likes, "curtida", "curtidas");
  $("plays").textContent = count(s.plays, "reprodução", "reproduções");
}
const busy = new Set();
// on: true curte, false descurte, sem valor alterna
async function like(on) {
  const t = cur, s = t && stats[t.id];
  if (!s || offline) return;
  if (!hasAccount(user)) {
    const code = albums.find(a => a.id === t.album_id)?.code;
    return loginBox(sb, {
      note: "O que você criou como visitante não passa para a conta.",
      // guarda o convite para a conta continuar neste álbum
      before: () => { try { if (code) localStorage.setItem("vaus-convite", code); } catch {} }
    });
  }
  on ??= !s.liked;
  if (on) burst();
  if (on === s.liked || busy.has(t.id)) return;
  busy.add(t.id);
  const before = { liked: s.liked, likes: s.likes };
  s.liked = on; s.likes += on ? 1 : -1; paintSocial(); // responde na hora
  try { s.likes = await q(sb.rpc("set_like", { p_track: t.id, p_on: on })); }
  catch (e) { Object.assign(s, before); say("Não deu certo: " + e.message); }
  busy.delete(t.id); paintSocial();
}
function burst() {
  const h = document.createElement("span");
  h.className = "burst"; h.innerHTML = HEART;
  document.querySelector(".coverBox").append(h);
  setTimeout(() => h.remove(), 800);
}
// um toque na capa abre as opções; dois toques curtem
let tapTimer;
function coverTap(e, single) {
  if (!e.detail) return single(); // teclado
  if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; return like(true); }
  tapTimer = setTimeout(() => { tapTimer = null; single(); }, 280);
}

// conta a reprodução depois de 15 s ouvidos (ou metade, em faixas curtas)
{
  const a = document.getElementById("audio");
  let id, heard = 0, last = 0, counted = false;
  a.addEventListener("timeupdate", async () => {
    if (!cur) return;
    const t = a.currentTime, restarted = t < 1 && last > a.duration - 2;
    if (cur.id !== id || restarted) { id = cur.id; heard = 0; counted = false; last = t; }
    if (!a.paused && t > last && t - last < 2) heard += t - last;
    last = t;
    if (counted || heard < Math.min(15, a.duration / 2) || !navigator.onLine || !hasAccount(user)) return;
    counted = true;
    const track = id;
    try { const n = await q(sb.rpc("add_play", { p_track: track })); if (stats[track]) stats[track].plays = n; paintSocial(); } catch {}
  });
  document.getElementById("like").onclick = () => like();
}

// botão de tela cheia: criado aqui caso o index.html publicado não tenha
if (!document.getElementById("full")) {
  document.head.append(Object.assign(document.createElement("style"), { textContent: `/* tela cheia */
#full{position:absolute;top:10px;right:10px;display:grid;place-items:center;width:40px;height:40px;padding:0;border-radius:50%;background:rgba(0,0,0,.55)}
#full svg{width:20px;height:20px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
body.full{overflow:hidden}
body.full #deck{position:fixed;inset:0;z-index:1;box-sizing:border-box;margin:0;max-width:none;width:100%;height:100%;justify-self:stretch;overflow-y:auto;background:#000;display:flex;flex-direction:column;padding:calc(12px + env(safe-area-inset-top)) 16px calc(12px + env(safe-area-inset-bottom))}
body.full #deck>*{box-sizing:border-box;flex:none;width:100%;max-width:520px;margin-left:auto!important;margin-right:auto!important}
body.full #deck>:first-child{margin-top:auto}
body.full #deck>:last-child{margin-bottom:auto}
body.full #deck>.coverBox{max-width:max(220px,min(520px,calc(100vh - 380px)));max-width:max(220px,min(520px,calc(100dvh - 380px)))}
body.full #edit,body.full #marks,body.full #notes{display:none}
` }));
  document.querySelector(".coverBox").insertAdjacentHTML("beforeend", `<button type="button" id="full" aria-label="Tela cheia" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg></button>`);
// tela cheia: no iPhone o navegador não permite esconder as barras, então o player cobre a página
const fullBtn = document.getElementById("full"), root = document.documentElement;
function setFull(on) {
  document.body.classList.toggle("full", on);
  fullBtn.setAttribute("aria-pressed", String(on));
  fullBtn.ariaLabel = on ? "Sair da tela cheia" : "Tela cheia";
  fullBtn.querySelector("path").setAttribute("d", on ? "M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" : "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5");
  const change = on ? !document.fullscreenElement && root.requestFullscreen?.() : document.fullscreenElement && document.exitFullscreen();
  if (change) change.catch(() => {});
}
fullBtn.onclick = () => setFull(!document.body.classList.contains("full"));
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) setFull(false); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && document.body.classList.contains("full")) setFull(false); });
}

// perfil (foto e exclusão de conta): carrega depois do app.js
addEventListener("load", () => document.body.append(Object.assign(document.createElement("script"), { src: "perfil.js" })));

// pasta nos quadrados sem capa; some sozinha quando entra foto, GIF ou vídeo
document.head.append(Object.assign(document.createElement("style"), { textContent: `
.alb div.thumb,#cover:not(:has(img,video)),.bigcover:not(:has(img)){background:#111 url(pasta.svg) center 42%/66% no-repeat}
#cover:not(:has(img,video)),.bigcover:not(:has(img)){align-content:end;padding:0 10px 7%;font-size:13px}
.bigcover:not(:has(img)){display:grid;justify-items:center}
` }));
