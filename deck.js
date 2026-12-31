// ---------- volume, tela cheia e tela bloqueada do link "só ouvir" ----------
{
// volume: no iPhone o <audio> não deixa mudar o volume, então ele passa pela Web Audio
const player = document.getElementById("audio"), vol = document.getElementById("vol"), mute = document.getElementById("mute");
player.volume = 0.5;
// alguns iPhones aceitam o número mas não mudam o som, então também conferimos o aparelho
const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const fixed = ios || player.volume !== 0.5;
player.volume = 1;
let level = 100, ctx, gain;
try { level = Number(localStorage.getItem("vaus-volume") ?? 100); } catch {}
if (!(level >= 0 && level <= 100)) level = 100;
vol.value = level;

// só liga quando o volume é usado: em 100% a música toca direto, inclusive com a tela bloqueada
function connect() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (gain || !Ctx) return;
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback";
    ctx = new Ctx();
    const g = ctx.createGain();
    ctx.createMediaElementSource(player).connect(g).connect(ctx.destination);
    gain = g;
  } catch {}
}
const wake = () => { if (ctx && ctx.state !== "running") ctx.resume().then(() => apply()).catch(() => {}); };
function apply() {
  if (!fixed) player.volume = level / 100;
  else if (gain) gain.gain.value = player.muted ? 0 : level / 100;
  document.getElementById("volNum").textContent = level + "%" + (gain && ctx.state === "running" ? " ✓" : "");
}
// o iPhone só libera a Web Audio dentro de um toque (click ou touchend), não durante o arrasto
function unlock() {
  if (!fixed || (level === 100 && !gain)) return;
  connect(); wake(); apply();
}
function setLevel(v) {
  level = Math.min(100, Math.max(0, v));
  vol.value = level;
  apply();
  try { localStorage.setItem("vaus-volume", level); } catch {}
}
document.getElementById("volDown").onclick = () => { setLevel(level - 10); unlock(); };
document.getElementById("volUp").onclick = () => { setLevel(level + 10); unlock(); };
mute.onclick = () => {
  player.muted = !player.muted; mute.textContent = player.muted ? "Ativar som" : "Silenciar";
  if (fixed) { connect(); wake(); }
  apply();
};
vol.addEventListener("input", () => setLevel(Number(vol.value)));
for (const type of ["change", "touchend"]) vol.addEventListener(type, unlock);
document.addEventListener("click", unlock); // volume salvo: liga no primeiro toque (ex.: Tocar)
player.addEventListener("play", wake);
document.addEventListener("visibilitychange", () => { if (!document.hidden && !player.paused) wake(); });
apply();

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
// controles na tela bloqueada
function lockScreen(audio, { info, play, prev, next }) {
  if (!("mediaSession" in navigator)) return;
  const ms = navigator.mediaSession;
  const posicao = () => {
    try { ms.playbackState = audio.paused ? "paused" : "playing"; } catch {}
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    try { ms.setPositionState({ duration: audio.duration, playbackRate: audio.playbackRate || 1, position: Math.min(audio.currentTime, audio.duration) }); } catch {}
  };
  const dados = () => {
    const i = info();
    if (!i) return;
    try { ms.metadata = new MediaMetadata({ title: i.title, artist: "VAUS", album: i.album || "", artwork: i.art ? [{ src: i.art, sizes: "512x512" }] : [] }); } catch {}
  };
  const ir = t => { if (Number.isFinite(audio.duration)) audio.currentTime = Math.max(0, Math.min(t, audio.duration)); posicao(); };
  const acoes = {
    play, pause: () => audio.pause(), previoustrack: prev, nexttrack: next,
    seekto: d => Number.isFinite(d.seekTime) && ir(d.seekTime),
    seekbackward: d => ir(audio.currentTime - (d.seekOffset || 10)),
    seekforward: d => ir(audio.currentTime + (d.seekOffset || 10))
  };
  for (const [nome, fn] of Object.entries(acoes)) { try { ms.setActionHandler(nome, fn); } catch {} }
  for (const e of ["loadedmetadata", "playing"]) audio.addEventListener(e, () => { dados(); posicao(); });
  for (const e of ["play", "pause", "seeked", "ratechange"]) audio.addEventListener(e, posicao);
}
