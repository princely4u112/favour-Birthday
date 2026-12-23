# Favour Bassey — Birthday Guestbook

A warm, mobile-first birthday guestbook and memory gallery celebrating **Favour Bassey** ahead of **23 December, 2026**. Built with Vite, React, TypeScript, Tailwind CSS, Express, and Supabase.

## Quick Start

```bash
npm install
npm run dev
```

## Connecting Supabase

1. Create a free project at [supabase.com](https://supabase.com).
2. Add these environment variables in **Settings → Secrets** (or `.env.local` for local dev):

```env
VITE_SUPABASE_URL="https://your-project-id.supabase.co"
VITE_SUPABASE_ANON_KEY="your-supabase-anon-key"
SUPABASE_SERVICE_ROLE_KEY="your-server-only-service-role-key"
ADMIN_PASSCODE="choose-a-strong-admin-password"
```

> Keep `SUPABASE_SERVICE_ROLE_KEY` and `ADMIN_PASSCODE` strictly on the server—never prefix them with `VITE_`.

3. Open **SQL Editor** in your Supabase Dashboard and run the complete script in [`supabase/schema.sql`](./supabase/schema.sql). It creates:
   - `public.messages` (birthday wishes, published immediately; editable/hidable in the Admin Panel)
   - `public.memories` (memory gallery photos and captions)
   - `public.site_settings` (featured hero portrait URL + private server-only `admin_auth` password hash)
   - Row Level Security (RLS) policies on all three tables
   - Public `birthday-photos` storage bucket (15 MB image limit)

## Hidden Admin Panel (Owner Only)

The public guestbook is read-only for visitors and shows no admin buttons or edit links. To manage birthday wishes, gallery photos, and the featured hero portrait:

1. Open `/admin` or `#admin` on your site (or triple-tap **"Favour Bassey"** in the footer, or press `Ctrl+Shift+A` / `Cmd+Shift+A`).
2. Sign in with `ADMIN_PASSCODE` (or, if `ADMIN_PASSCODE` is unset, claim your private admin password once on first visit).
3. All edits, approvals, deletions, and photo uploads are verified server-side and immediately visible to all visitors.
