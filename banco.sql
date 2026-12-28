-- VAUS: cole tudo no SQL Editor do Supabase e toque em Run (uma vez, em projeto novo).
create table public.albums(
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid(),
  name text not null check (char_length(name) between 1 and 120),
  cover_path text,
  code text not null unique default replace(gen_random_uuid()::text,'-',''),
  created timestamptz not null default now());
create table public.members(
  album_id uuid not null references public.albums on delete cascade,
  user_id uuid not null,
  name text not null check (char_length(name) between 1 and 60),
  primary key(album_id,user_id));
create table public.tracks(
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.albums on delete cascade,
  name text not null, path text not null, cover_path text,
  created timestamptz not null default now());
create table public.notes(
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.tracks on delete cascade,
  at real not null default 0, text text not null check (char_length(text) <= 4000),
  author text not null default '', done boolean not null default false,
  created timestamptz not null default now());
create table public.projects(
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.albums on delete cascade,
  name text not null, daw text not null default 'Outro', note text not null default '',
  created timestamptz not null default now());
create table public.versions(
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects on delete cascade,
  path text not null, size bigint not null, author text not null default '',
  created timestamptz not null default now());

create function public.is_member(a uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists(select 1 from public.members where album_id = a and user_id = auth.uid()) $$;

create function public.create_album(album_name text, who text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a uuid;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta'; end if;
  insert into public.albums(owner,name) values(auth.uid(), album_name) returning id into a;
  insert into public.members values(a, auth.uid(), who);
  return a;
end $$;

create function public.join_album(invite text, who text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a uuid;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta'; end if;
  select id into a from public.albums where code = invite;
  if a is null then raise exception 'Convite inválido'; end if;
  insert into public.members values(a, auth.uid(), who) on conflict do nothing;
  return a;
end $$;

alter table public.albums enable row level security;
alter table public.members enable row level security;
alter table public.tracks enable row level security;
alter table public.notes enable row level security;
alter table public.projects enable row level security;
alter table public.versions enable row level security;

create policy a_ver on public.albums for select to authenticated using (public.is_member(id));
create policy a_mudar on public.albums for update to authenticated using (public.is_member(id)) with check (public.is_member(id));
create policy a_apagar on public.albums for delete to authenticated using (owner = auth.uid());
create policy m_ver on public.members for select to authenticated using (public.is_member(album_id));
create policy m_sair on public.members for delete to authenticated
  using (user_id = auth.uid() or exists(select 1 from public.albums a where a.id = album_id and a.owner = auth.uid()));
create policy t_tudo on public.tracks for all to authenticated using (public.is_member(album_id)) with check (public.is_member(album_id));
create policy p_tudo on public.projects for all to authenticated using (public.is_member(album_id)) with check (public.is_member(album_id));
create policy n_tudo on public.notes for all to authenticated
  using (exists(select 1 from public.tracks t where t.id = track_id))
  with check (exists(select 1 from public.tracks t where t.id = track_id));
create policy v_tudo on public.versions for all to authenticated
  using (exists(select 1 from public.projects p where p.id = project_id))
  with check (exists(select 1 from public.projects p where p.id = project_id));

revoke all on public.albums, public.members, public.tracks, public.notes, public.projects, public.versions from anon, authenticated;
grant select, delete on public.albums to authenticated;
grant update(name, cover_path) on public.albums to authenticated;
grant select, delete on public.members to authenticated;
grant select, insert, delete on public.tracks, public.notes, public.projects, public.versions to authenticated;
grant update(name, cover_path) on public.tracks to authenticated;
grant update(done) on public.notes to authenticated;
grant update(name, daw, note) on public.projects to authenticated;
revoke execute on function public.create_album(text,text), public.join_album(text,text), public.is_member(uuid) from public, anon;
grant execute on function public.create_album(text,text), public.join_album(text,text), public.is_member(uuid) to authenticated;

-- ---------- capa animada e links públicos ----------
alter table public.tracks add column anim_path text;
grant update(anim_path) on public.tracks to authenticated;

create table public.shares(
  code text primary key default replace(gen_random_uuid()::text,'-',''),
  kind text not null check (kind in ('album','track','project')),
  target uuid not null unique,
  album_id uuid not null references public.albums on delete cascade);
alter table public.shares enable row level security;

create policy s_ver on public.shares for select to authenticated using (public.is_member(album_id));
create policy s_apagar on public.shares for delete to authenticated using (public.is_member(album_id));
create policy s_criar on public.shares for insert to authenticated with check (
  public.is_member(album_id) and (
    (kind = 'album' and target = album_id)
    or (kind = 'track' and exists(select 1 from public.tracks t where t.id = shares.target and t.album_id = shares.album_id))
    or (kind = 'project' and exists(select 1 from public.projects p where p.id = shares.target and p.album_id = shares.album_id))));

revoke all on public.shares from anon, authenticated;
grant select, delete on public.shares to authenticated;
grant insert(kind, target, album_id) on public.shares to authenticated;

-- notas de quem abre o link público (sem conta)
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
  where s.code::text = p_code and t.path = p_path;
  if v_track is null then raise exception 'Link inválido ou desativado'; end if;
  if coalesce(trim(p_text), '') = '' then raise exception 'Escreva a nota'; end if;
  if (select count(*) from public.notes where track_id = v_track) >= 500 then raise exception 'Limite de notas atingido'; end if;
  insert into public.notes(track_id, at, text, author)
  values (v_track, greatest(coalesce(p_at, 0), 0), left(trim(p_text), 4000),
          left(coalesce(nullif(trim(p_author), ''), 'Visitante'), 60));
end $function$;

CREATE OR REPLACE FUNCTION public.share_notes(p_code text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_object_agg(t.path, coalesce((
    select jsonb_agg(jsonb_build_object('at', n.at, 'text', n.text, 'author', n.author, 'done', n.done) order by n.at, n.created)
    from public.notes n where n.track_id = t.id), '[]'::jsonb)), '{}'::jsonb)
  from public.shares s
  join public.tracks t on t.album_id = s.album_id and (s.kind <> 'track' or t.id::text = s.target::text)
  where s.code::text = p_code
$function$;
grant execute on function public.share_notes(text), public.share_add_note(text,text,real,text,text) to anon, authenticated;

insert into storage.buckets(id, name, public, file_size_limit) values('vaus','vaus',false,52428800);
create policy vaus_ver on storage.objects for select to authenticated
  using (bucket_id = 'vaus' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy vaus_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'vaus' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy vaus_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'vaus' and public.is_member(((storage.foldername(name))[1])::uuid));
