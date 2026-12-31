// ---------- usado pelo player e pelo link público ----------
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5S3.5 15.3 3.5 9.2A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.5 2.8c0 6.1-8.5 11.3-8.5 11.3z"/></svg>';
const num = n => new Intl.NumberFormat("pt-BR", { notation: "compact" }).format(n);
const count = (n, one, many) => num(n) + " " + (n === 1 ? one : many);
const hasAccount = u => !!u && !u.is_anonymous;

// caixinha de login
function loginBox(sb, { note = "", before, after } = {}) {
  if (document.getElementById("loginBox")) return;
  const d = document.createElement("dialog");
  d.id = "loginBox";
  d.innerHTML = `<style>
#loginBox{box-sizing:border-box;width:min(360px,calc(100% - 32px));border:1px solid #2c2c2e;border-radius:18px;padding:22px;background:#111;color:#d1d1d6;font:15px/1.45 -apple-system,system-ui,sans-serif;text-align:center;box-shadow:0 18px 60px rgba(0,0,0,.55)}
#loginBox::backdrop{background:rgba(0,0,0,.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
#loginBox h3{margin:0 0 6px;font-size:19px;color:#f2f2f2;font-weight:650}
#loginBox p{margin:0 0 14px;color:#98989f;font-size:13px}
#loginBox input{box-sizing:border-box;width:100%;margin:0 0 9px;min-height:46px;padding:8px 12px;border:1px solid #2c2c2e;border-radius:10px;background:#1c1c1e;color:#f2f2f2;font:inherit;font-size:16px;outline:none}
#loginBox input:focus{border-color:#777}
#loginBox button{width:100%;margin:5px 0 0;min-height:44px;border:1px solid #2c2c2e;border-radius:11px;background:#1c1c1e;color:#d1d1d6;font:inherit;cursor:pointer}
#loginBox button[type=submit]{background:#d1d1d6;border-color:#d1d1d6;color:#000;font-weight:650}
#loginBox button:disabled{opacity:.5}
#loginBox [role=alert]{color:#d6d6d6}
#loginBox [hidden]{display:none}
</style>
<form>
<h3>Faça login para curtir</h3>
<p>Para curtir, você precisa estar logado. ${note}</p>
<input name="nick" placeholder="Seu nome" aria-label="Seu nome" autocomplete="name" maxlength="60" hidden>
<input name="email" type="email" placeholder="E-mail" aria-label="E-mail" autocomplete="email" required>
<input name="pass" type="password" placeholder="Senha (mínimo 8)" aria-label="Senha" autocomplete="current-password" minlength="8" required>
<p role="alert" hidden></p>
<button type="submit">Entrar</button>
<button type="button" data-a="mode">Criar conta</button>
<button type="button" data-a="close">Agora não</button>
</form>`;
  const f = d.querySelector("form"), { nick, email, pass } = f.elements, warn = f.querySelector("[role=alert]");
  const go = f.querySelector("[type=submit]"), mode = f.querySelector("[data-a=mode]");
  let creating = false;
  const say = t => { warn.textContent = t; warn.hidden = !t; };
  mode.onclick = () => {
    creating = !creating;
    nick.hidden = !creating; nick.required = creating;
    go.textContent = creating ? "Criar conta" : "Entrar";
    mode.textContent = creating ? "Já tenho conta" : "Criar conta";
    say("");
  };
  f.querySelector("[data-a=close]").onclick = () => d.close();
  d.onclose = () => d.remove();
  f.onsubmit = async e => {
    e.preventDefault(); say(""); go.disabled = true;
    before?.();
    const login = { email: email.value.trim(), password: pass.value };
    const { data, error } = creating
      ? await sb.auth.signUp({ ...login, options: { data: { name: nick.value.trim() } } })
      : await sb.auth.signInWithPassword(login);
    go.disabled = false;
    if (error) return say("Não deu certo: " + error.message);
    if (!data.session && creating) return say("Confirme o e-mail que enviamos e depois toque em Entrar.");
    d.close(); after?.();
  };
  document.body.append(d);
  d.showModal();
}

// ---------- clipe sincronizado: vídeo com a mesma duração da música ----------
// a música comanda; o vídeo (sem som) segue a linha do tempo dela
let clipeAtual = null, desligarClipe = null;
function ligarClipe(audio, video) {
  if (video === clipeAtual) return;
  desligarClipe?.();
  clipeAtual = video;
  desligarClipe = video ? sincronizarClipe(audio, video) : null;
}
function sincronizarClipe(audio, video) {
  const controle = new AbortController();
  const ouvir = (alvo, evento, fn) => alvo.addEventListener(evento, fn, { signal: controle.signal });
  let sincronizado = false;

  function alinhar(forcar) {
    if (!sincronizado) return;
    const alvo = Math.min(audio.currentTime, video.duration);
    // só corrige se a diferença for perceptível, para o vídeo não engasgar
    if (forcar || (!video.seeking && Math.abs(video.currentTime - alvo) > 0.3)) video.currentTime = alvo;
  }
  function tocar() {
    if (sincronizado && !audio.paused && audio.currentTime < video.duration - 0.05) video.play().catch(() => {});
  }
  function verificar() {
    // tolerância de meio segundo: os arquivos raramente batem no milésimo
    sincronizado = Math.abs(audio.duration - video.duration) <= 0.5; // NaN = ainda carregando
    video.loop = !sincronizado;
    if (!sincronizado) return;
    alinhar(true);
    if (audio.paused) video.pause(); else tocar();
  }

  ouvir(audio, "loadedmetadata", verificar);
  ouvir(video, "loadedmetadata", verificar);
  ouvir(audio, "emptied", () => { sincronizado = false; video.loop = true; });
  ouvir(audio, "play", () => { alinhar(true); tocar(); });
  ouvir(audio, "playing", () => { alinhar(false); tocar(); });
  ouvir(audio, "pause", () => { if (sincronizado) { video.pause(); alinhar(true); } });
  ouvir(audio, "waiting", () => { if (sincronizado) video.pause(); });
  ouvir(audio, "seeking", () => alinhar(true)); // avançar, voltar, arrastar
  ouvir(audio, "seeked", () => { alinhar(true); tocar(); });
  ouvir(audio, "timeupdate", () => { alinhar(false); if (video.paused) tocar(); });
  ouvir(audio, "ratechange", () => { video.playbackRate = audio.playbackRate; });
  ouvir(document, "visibilitychange", () => { if (!document.hidden) { alinhar(true); tocar(); } });

  verificar();
  return () => controle.abort();
}
