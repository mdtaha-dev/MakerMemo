create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  role text,
  language text not null default 'english' check (language in ('english','hinglish','tamil','kannada','malayalam')),
  tone text not null default 'natural' check (tone in ('natural','professional','casual','technical')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text,
  github_repo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.check_ins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid not null,
  transcript text not null check (char_length(transcript) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);

create table public.evidence (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  check_in_id uuid not null,
  ref text not null,
  type text not null check (type in ('transcript','github_commit','github_readme','screenshot')),
  text text not null,
  source_url text,
  storage_path text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (check_in_id, ref),
  foreign key (check_in_id, user_id) references public.check_ins (id, user_id) on delete cascade
);

create table public.content_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  check_in_id uuid not null,
  platform text not null check (platform in ('linkedin','x')),
  content text not null,
  sentences jsonb not null default '[]',
  facts_used jsonb not null default '[]',
  missing_information jsonb not null default '[]',
  status text not null default 'draft' check (status in ('draft','copied')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (check_in_id, user_id) references public.check_ins (id, user_id) on delete cascade
);

create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

do $$
declare t text; owner_col text;
begin
  foreach t in array array['profiles','projects','check_ins','evidence','content_drafts'] loop
    owner_col := case when t = 'profiles' then 'id' else 'user_id' end;
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy own_rows on public.%I for all to authenticated using ((select auth.uid()) = %I) with check ((select auth.uid()) = %I)', t, owner_col, owner_col);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;