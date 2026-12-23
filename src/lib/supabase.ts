import {createClient, type SupabaseClient} from '@supabase/supabase-js';

/**
 * SUPABASE CONFIGURATION
 * ---------------------------------------------------------------------------
 * To connect your own Supabase project:
 * 1. Set the following environment variables in Settings -> Secrets (or .env.local):
 *      VITE_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
 *      VITE_SUPABASE_ANON_KEY="YOUR_PUBLIC_ANON_KEY"
 *      SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVER_ONLY_SERVICE_ROLE_KEY"
 * 2. Run the SQL setup script in README.md to create the `messages` table,
 *    Row Level Security (RLS) policies, and `birthday-photos` storage bucket.
 *
 * All privileged admin edits/deletes are performed strictly on the server
 * via `server.ts` using your server-only admin passcode and session token.
 */
function normalizeSupabaseUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '').trim();
  if (!cleaned || cleaned.includes('your-project-id')) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

const supabaseUrl = normalizeSupabaseUrl(
  import.meta.env.VITE_SUPABASE_URL as string | undefined,
);
const supabaseAnonKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
)
  ?.trim()
  .replace(/^['"]|['"]$/g, '')
  .trim();

const hasValidCredentials =
  Boolean(supabaseUrl && supabaseAnonKey) &&
  !supabaseAnonKey!.includes('your-supabase-anon-key');

export const isSupabaseConfigured = hasValidCredentials;

export const supabase: SupabaseClient | null = hasValidCredentials
  ? createClient(supabaseUrl!, supabaseAnonKey!)
  : null;
