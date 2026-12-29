// ---------- curtidas e reproduções ----------
let stats = {}; // id da faixa -> { likes, liked, plays }
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5S3.5 15.3 3.5 9.2A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.5 2.8c0 6.1-8.5 11.3-8.5 11.3z"/></svg>';
const num = n => new Intl.NumberFormat("pt-BR", { notation: "compact" }).format(n);
const count = (n, one, many) => num(n) + " " + (n === 1 ? one : many);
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
  if (user.is_anonymous) return say("Para curtir, crie uma conta: toque em Sair e depois em Criar conta. Ao sair, o visitante perde o acesso ao que criou.");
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
    if (counted || heard < Math.min(15, a.duration / 2) || !navigator.onLine) return;
    counted = true;
    const track = id;
    try { const n = await q(sb.rpc("add_play", { p_track: track })); if (stats[track]) stats[track].plays = n; paintSocial(); } catch {}
  });
  document.getElementById("like").onclick = () => like();
}
