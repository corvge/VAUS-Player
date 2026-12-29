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
