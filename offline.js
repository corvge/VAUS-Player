// ---------- músicas baixadas para ouvir sem internet (ficam só neste aparelho) ----------
const Offline = (() => {
  const USER = "vaus-usuario";
  const local = {}; // caminho no Storage -> endereço do arquivo salvo no aparelho
  let db, entries = []; // um registro por conta e álbum: { key, user, album, tracks }

  const done = req => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
  // só termina quando a gravação foi confirmada (ou falhou, por exemplo sem espaço)
  const write = (store, action) => new Promise((ok, no) => {
    const tx = db.transaction(store, "readwrite");
    action(tx.objectStore(store));
    tx.oncomplete = ok;
    tx.onabort = tx.onerror = () => no(tx.error || new Error("Sem espaço no aparelho"));
  });

  const ready = (async () => {
    const open = indexedDB.open("vaus-offline", 1);
    open.onupgradeneeded = () => { open.result.createObjectStore("files"); open.result.createObjectStore("albums", { keyPath: "key" }); };
    db = await done(open);
    const files = db.transaction("files").objectStore("files");
    const [paths, blobs] = await Promise.all([done(files.getAllKeys()), done(files.getAll())]);
    paths.forEach((p, i) => local[p] = URL.createObjectURL(blobs[i]));
    entries = await done(db.transaction("albums").objectStore("albums").getAll());
  })().catch(() => { db = null; }); // sem armazenamento (ex.: aba anônima): o player segue só online

  const get = (user, id) => entries.find(e => e.user === user && e.album.id === id);
  const paths = e => [e.album.cover_path, ...e.tracks.flatMap(t => [t.path, t.cover_path, t.anim_path])].filter(Boolean);

  async function saveFile(path, url) {
    if (local[path]) return;
    const res = await fetch(url);
    if (!res.ok) throw new Error("Falha no download (" + res.status + ")");
    const blob = await res.blob();
    await write("files", s => s.put(blob, path));
    local[path] = URL.createObjectURL(blob);
  }
  // apaga os arquivos que nenhum álbum baixado usa mais
  async function clean(candidates) {
    const used = new Set(entries.flatMap(paths));
    const old = [...new Set(candidates)].filter(p => local[p] && !used.has(p));
    if (old.length) await write("files", s => old.forEach(p => s.delete(p)));
    old.forEach(p => delete local[p]); // o endereço não é revogado: a música pode estar tocando
    return old;
  }
  // guarda nomes, ordem e notas; só entram as faixas cujo áudio já está no aparelho
  async function save(user, album, tracks) {
    const before = get(user, album.id);
    const entry = { key: user + ":" + album.id, user, album: { ...album }, tracks: tracks.filter(t => local[t.path]) };
    await write("albums", s => s.put(entry));
    entries = entries.filter(e => e.key !== entry.key).concat(entry);
    return before ? clean(paths(before)) : [];
  }
  async function remove(user, id) {
    const entry = get(user, id);
    if (!entry) return [];
    await write("albums", s => s.delete(entry.key));
    entries = entries.filter(e => e !== entry);
    return clean(paths(entry));
  }
  async function clear() {
    if (db) { await write("albums", s => s.clear()); await write("files", s => s.clear()); }
    entries = []; for (const p in local) delete local[p];
  }
  // quem estava logado, para abrir o app sem internet
  const user = () => { try { return JSON.parse(localStorage.getItem(USER)); } catch { return null; } };
  const keepUser = u => { try {
    if (u) localStorage.setItem(USER, JSON.stringify({ id: u.id, email: u.email, is_anonymous: u.is_anonymous, user_metadata: { name: u.user_metadata?.name } }));
    else localStorage.removeItem(USER);
  } catch {} };

  return { ready, local, get, save, saveFile, remove, clear, user, keepUser, available: () => !!db,
    albums: u => entries.filter(e => e.user === u).map(e => ({ ...e.album })) };
})();
