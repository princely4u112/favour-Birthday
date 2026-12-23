# Favour Bassey — Birthday Guestbook

A warm, mobile-first birthday guestbook and memory gallery celebrating **Favour Bassey** ahead of **23 December, 2026**. Built with Vite, React, TypeScript, Tailwind CSS, and Supabase (with automatic `mockData` fallback when environment variables are not yet configured).

## Quick Start

```bash
npm install
npm run dev
```

## Connecting Supabase

1. Create a free project at [supabase.com](https://supabase.com).
2. Create a `.env.local` file in the project root using `.env.example` as a guide:

```env
VITE_SUPABASE_URL="https://your-project-id.supabase.co"
VITE_SUPABASE_ANON_KEY="your-supabase-anon-key"
```

3. Open **SQL Editor** in your Supabase Dashboard and run the setup script below.

### Supabase SQL Setup Snippet

```sql
-- 1. Create the birthday guestbook messages table
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  author_name text not null check (char_length(trim(author_name)) > 0),
  relationship text,
  body text not null check (char_length(trim(body)) > 0 and char_length(body) <= 800),
  photo_url text,
  is_approved boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. Enable Row Level Security (RLS)
alter table public.messages enable row level security;

-- Allow anyone to read only approved birthday wishes
create policy "Public can view approved birthday messages"
  on public.messages
  for select
  to anon, authenticated
  using (is_approved = true);

-- Allow anyone to submit a new wish (always enters unapproved for moderation)
create policy "Public can submit unapproved birthday messages"
  on public.messages
  for insert
  to anon, authenticated
  with check (is_approved = false);

-- 3. Create the public storage bucket for optional wish photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'birthday-photos',
  'birthday-photos',
  true,
  5242880, -- 5 MB limit
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

-- Allow public read access to photos in birthday-photos
create policy "Public can view birthday photos"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'birthday-photos');

-- Allow guests to upload photos (5 MB max enforced by bucket & client)
create policy "Public can upload birthday photos"
  on storage.objects
  for insert
  to anon, authenticated
  with check (bucket_id = 'birthday-photos');
```

## Hidden Admin Panel (Owner Only)

The public guestbook is read-only for visitors and shows no admin buttons or edit links. To manage birthday wishes, gallery photos, and the featured hero portrait:

1. Open `/admin` or `#admin` on your site (or triple-tap **"Favour Bassey"** in the footer, or press `Ctrl+Shift+A` / `Cmd+Shift+A`).
2. **First-time password setup**: If `ADMIN_PASSCODE` is not set in your server environment, the hidden admin page lets you claim and save your own password once (hashed securely on the server with `scrypt`).
3. **Environment variable (recommended before sharing)**: Set `ADMIN_PASSCODE` in your hosting environment / Secrets panel. When configured, it always overrides any locally claimed password.

All edits, approvals, deletions, and photo uploads are verified server-side and immediately visible to all visitors.
