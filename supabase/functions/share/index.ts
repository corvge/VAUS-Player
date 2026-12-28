// Edge Function "share": entrega o conteúdo dos links públicos (usada pelo s.html).
// Ao recriar no Supabase: nome "share" e verificação de JWT desligada.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const { code } = await req.json().catch(() => ({}));
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: s } = await db.from("shares").select("*").eq("code", String(code)).maybeSingle();
  if (!s) return reply({ error: "Link inválido ou desativado" }, 404);

  if (s.kind === "project") {
    const { data: p } = await db.from("projects").select("name, daw, note").eq("id", s.target).maybeSingle();
    return p ? reply({ title: p.name, project: p, tracks: [] }) : reply({ error: "Projeto removido" }, 404);
  }
  const { data: album } = await db.from("albums").select("name, cover_path").eq("id", s.album_id).single();
  const query = db.from("tracks").select("name, path, cover_path, notes(at, text, author, done)").eq("album_id", s.album_id).order("created");
  const { data: list } = await (s.kind === "track" ? query.eq("id", s.target) : query);
  if (!album || !list?.length && s.kind === "track") return reply({ error: "Conteúdo removido" }, 404);

  const sign = async (path: string | null) => path ? (await db.storage.from("vaus").createSignedUrl(path, 21600)).data?.signedUrl : null;
  const tracks = await Promise.all((list || []).map(async (t) => ({ name: t.name, notes: t.notes, url: await sign(t.path) })));
  return reply({
    title: s.kind === "track" ? list![0].name : album.name,
    cover: await sign((s.kind === "track" && list![0].cover_path) || album.cover_path),
    tracks,
  });
});
