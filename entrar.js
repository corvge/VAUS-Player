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
#loginBox{width:min(340px,calc(100% - 32px));border:0;border-radius:20px;padding:20px;background:#1c1c1e;color:#d1d1d6;font:15px/1.4 -apple-system,system-ui,sans-serif;text-align:center}
#loginBox::backdrop{background:rgba(0,0,0,.6);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
#loginBox h3{margin:0 0 4px;font-size:17px;color:#fff}
#loginBox p{margin:0 0 12px;color:#98989f;font-size:13px}
#loginBox input{box-sizing:border-box;width:100%;margin:0 0 8px;min-height:44px;padding:6px 12px;border:0;border-radius:10px;background:#2c2c2e;color:#fff;font:inherit;font-size:16px}
#loginBox button{width:100%;margin:4px 0 0;min-height:44px;border:0;border-radius:12px;background:none;color:#0a84ff;font:inherit;cursor:pointer}
#loginBox button[type=submit]{background:#0a84ff;color:#fff;font-weight:600}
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
