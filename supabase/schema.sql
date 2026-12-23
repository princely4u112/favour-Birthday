-- ============================================================================
-- Favour Bassey — Birthday Guestbook & Admin Panel
-- Complete Supabase SQL Setup Script
-- ============================================================================
-- Run this entire script in:
-- Supabase Dashboard -> SQL Editor -> New query -> Run
--
-- Tables created:
--   1. public.messages       (birthday wishes, published immediately; admin can edit/hide/delete)
--   2. public.memories       (memory gallery photos & captions)
--   3. public.site_settings  (hero portrait URL + server-only admin password hash)
-- Storage bucket created:
--   - birthday-photos        (public read, 15 MB max, images only)
-- ============================================================================

-- Ensure UUID generation is available
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Birthday Wishes Table
-- ----------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  author_name text not null check (char_length(trim(author_name)) > 0 and char_length(author_name) <= 80),
  relationship text check (relationship is null or char_length(relationship) <= 80),
  body text not null check (char_length(trim(body)) > 0 and char_length(body) <= 800),
  photo_url text,
  is_approved boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists messages_approved_created_at_idx
  on public.messages (is_approved, created_at desc);

alter table public.messages enable row level security;

-- Drop old policies if re-running this script
drop policy if exists "Public can view approved birthday messages" on public.messages;
drop policy if exists "Public can submit unapproved birthday messages" on public.messages;
drop policy if exists "Public can submit birthday messages" on public.messages;

-- Guests can only read wishes that are published (is_approved = true)
create policy "Public can view approved birthday messages"
  on public.messages
  for select
  to anon, authenticated
  using (is_approved = true);

-- Guests can submit new wishes which publish immediately (is_approved = true)
create policy "Public can submit birthday messages"
  on public.messages
  for insert
  to anon, authenticated
  with check (is_approved = true);

-- Note: Admin UPDATE/DELETE/APPROVE operations run strictly on your server
-- using SUPABASE_SERVICE_ROLE_KEY (which bypasses RLS safely on the backend).
-- Do NOT grant anon update/delete policies on public.messages.

-- ----------------------------------------------------------------------------
-- 2. Memory Gallery Table
-- ----------------------------------------------------------------------------
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) > 0 and char_length(title) <= 80),
  caption text not null default '' check (char_length(caption) <= 300),
  year text not null default '' check (char_length(year) <= 12),
  location text not null default 'Family Memory' check (char_length(location) <= 60),
  image_url text not null check (char_length(trim(image_url)) > 0),
  created_at timestamptz not null default now()
);

create index if not exists memories_created_at_idx
  on public.memories (created_at desc);

alter table public.memories enable row level security;

drop policy if exists "Public can view gallery memories" on public.memories;

-- Guests can view all gallery memories (read-only)
create policy "Public can view gallery memories"
  on public.memories
  for select
  to anon, authenticated
  using (true);

-- Note: Creating, editing, and deleting gallery memories happens only
-- through your hidden password-protected Admin Panel via SUPABASE_SERVICE_ROLE_KEY.

-- ----------------------------------------------------------------------------
-- 3. Site Settings Table (Hero Portrait + Server-Only Admin Password Hash)
-- ----------------------------------------------------------------------------
create table if not exists public.site_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.site_settings enable row level security;

drop policy if exists "Public can read hero portrait setting" on public.site_settings;

-- Guests can ONLY read the hero portrait URL.
-- The 'admin_auth' password hash row is NEVER readable by the public.
create policy "Public can read hero portrait setting"
  on public.site_settings
  for select
  to anon, authenticated
  using (key = 'hero_portrait_url');

-- ----------------------------------------------------------------------------
-- 4. Public Storage Bucket for Uploaded Photos (15 MB max)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'birthday-photos',
  'birthday-photos',
  true,
  15728640, -- 15 MB
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view birthday photos" on storage.objects;
drop policy if exists "Public can upload birthday photos" on storage.objects;

-- Allow anyone to view uploaded photos
create policy "Public can view birthday photos"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'birthday-photos');

-- Allow guests to upload photos when submitting a wish (bucket limits to 15 MB images)
create policy "Public can upload birthday photos"
  on storage.objects
  for insert
  to anon, authenticated
  with check (bucket_id = 'birthday-photos');
