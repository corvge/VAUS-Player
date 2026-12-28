-- Link de álbum vira somente leitura. Rode uma vez no SQL Editor do Supabase.
CREATE OR REPLACE FUNCTION public.share_add_note(p_code text, p_path text, p_at real, p_text text, p_author text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_track uuid;
begin
  select t.id into v_track from public.shares s
  join public.tracks t on t.album_id = s.album_id and (s.kind <> 'track' or t.id::text = s.target::text)
  where s.code::text = p_code and s.kind <> 'album' and t.path = p_path;
  if v_track is null then raise exception 'Link inválido ou desativado'; end if;
  if coalesce(trim(p_text), '') = '' then raise exception 'Escreva a nota'; end if;
  if (select count(*) from public.notes where track_id = v_track) >= 500 then raise exception 'Limite de notas atingido'; end if;
  insert into public.notes(track_id, at, text, author)
  values (v_track, greatest(coalesce(p_at, 0), 0), left(trim(p_text), 4000),
          left(coalesce(nullif(trim(p_author), ''), 'Visitante'), 60));
end $function$;

