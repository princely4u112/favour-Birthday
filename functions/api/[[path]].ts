import {createClient, type SupabaseClient} from '@supabase/supabase-js';
import type {BirthdayMessage, MemoryPhoto} from '../../src/types/guestbook.ts';

interface CloudflareEnv {
  VITE_SUPABASE_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  ADMIN_PASSCODE?: string;
  SESSION_SECRET?: string;
}

interface PagesContext {
  request: Request;
  env: CloudflareEnv;
  params: {path?: string | string[]};
}

const DEFAULT_HERO_PORTRAIT_URL =
  '/src/assets/images/hero_favour_portrait_1797580812082.jpg';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_MESSAGE_LENGTH = 800;
const PBKDF2_ITERATIONS = 100_000;

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const revokedTokenIds = new Set<string>();
const loginAttempts = new Map<string, {count: number; resetAt: number}>();
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 8;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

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

function getSupabaseAdmin(env: CloudflareEnv): SupabaseClient | null {
  const url = normalizeSupabaseUrl(env.VITE_SUPABASE_URL || env.SUPABASE_URL);
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: {persistSession: false, autoRefreshToken: false},
  });
}

function getEnvAdminPasscode(env: CloudflareEnv): string | null {
  const value = env.ADMIN_PASSCODE?.trim();
  return value && value.length > 0 ? value : null;
}

function bytesToHex(bytes: Uint8Array<ArrayBuffer>): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(Math.floor(hex.length / 2)));
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array<ArrayBuffer>): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const padded = input
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function timingSafeEqualBytes(
  a: Uint8Array<ArrayBuffer>,
  b: Uint8Array<ArrayBuffer>,
): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function sha256(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const encoded = new Uint8Array(encoder.encode(text));
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return new Uint8Array(digest);
}

async function hmacSha256(
  secret: string,
  message: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const keyBytes = new Uint8Array(encoder.encode(secret));
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    {name: 'HMAC', hash: 'SHA-256'},
    false,
    ['sign'],
  );
  const msgBytes = new Uint8Array(encoder.encode(message));
  const sig = await crypto.subtle.sign('HMAC', key, msgBytes);
  return new Uint8Array(sig);
}

async function deriveSessionSecret(env: CloudflareEnv): Promise<string> {
  const explicit = env.SESSION_SECRET?.trim();
  if (explicit && explicit.length >= 16) return explicit;
  const seed = [
    env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '',
    env.ADMIN_PASSCODE?.trim() || '',
  ]
    .filter(Boolean)
    .join(':');
  const sig = await hmacSha256(
    'favour-bassey-guestbook-session',
    seed || 'unconfigured-runtime',
  );
  return bytesToHex(sig);
}

async function verifyEnvPasscode(
  input: string,
  envPasscode: string,
): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(input), sha256(envPasscode)]);
  return timingSafeEqualBytes(a, b);
}

async function hashPasswordPbkdf2(plain: string): Promise<string> {
  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(encoder.encode(plain)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  const hashBytes = new Uint8Array(derivedBits);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(hashBytes)}`;
}

async function verifyStoredPassword(
  plain: string,
  storedHash: string,
): Promise<boolean> {
  if (!storedHash.startsWith('pbkdf2$')) {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 4) return false;
  const iterations = Number(parts[1]);
  const saltHex = parts[2];
  const expectedHex = parts[3];
  if (!Number.isFinite(iterations) || iterations < 10_000 || !saltHex || !expectedHex) {
    return false;
  }
  const salt = hexToBytes(saltHex);
  const expected = hexToBytes(expectedHex);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(encoder.encode(plain)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    expected.length * 8,
  );
  return timingSafeEqualBytes(new Uint8Array(derivedBits), expected);
}

async function issueSessionToken(env: CloudflareEnv): Promise<string> {
  const payload = {
    role: 'admin',
    jti: crypto.randomUUID(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encodedPayload = bytesToBase64Url(
    new Uint8Array(encoder.encode(JSON.stringify(payload))),
  );
  const secret = await deriveSessionSecret(env);
  const sig = await hmacSha256(secret, encodedPayload);
  return `${encodedPayload}.${bytesToBase64Url(sig)}`;
}

async function verifySessionToken(
  env: CloudflareEnv,
  token: string,
): Promise<{valid: boolean; jti?: string}> {
  const dotIndex = token.indexOf('.');
  if (dotIndex <= 0) return {valid: false};
  const encodedPayload = token.slice(0, dotIndex);
  const providedSigB64 = token.slice(dotIndex + 1);
  if (!encodedPayload || !providedSigB64) return {valid: false};

  try {
    const secret = await deriveSessionSecret(env);
    const expectedSig = await hmacSha256(secret, encodedPayload);
    const providedSig = base64UrlToBytes(providedSigB64);
    if (!timingSafeEqualBytes(providedSig, expectedSig)) {
      return {valid: false};
    }

    const payload = JSON.parse(
      decoder.decode(base64UrlToBytes(encodedPayload)),
    ) as {role?: string; jti?: string; exp?: number};
    if (payload.role !== 'admin') return {valid: false};
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      return {valid: false};
    }
    if (typeof payload.jti !== 'string' || revokedTokenIds.has(payload.jti)) {
      return {valid: false};
    }
    return {valid: true, jti: payload.jti};
  } catch {
    return {valid: false};
  }
}

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

async function requireAdmin(
  request: Request,
  env: CloudflareEnv,
): Promise<Response | null> {
  const token = extractBearerToken(request);
  if (!token) {
    return jsonResponse({error: 'Admin sign-in required.'}, 401);
  }
  const verified = await verifySessionToken(env, token);
  if (!verified.valid) {
    return jsonResponse(
      {error: 'Your admin session expired. Please sign in again.'},
      401,
    );
  }
  return null;
}

function checkLoginRateLimit(
  ip: string,
): {allowed: boolean; retryAfterSec?: number} {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) return {allowed: true};
  if (entry.count >= RATE_LIMIT_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((entry.resetAt - now) / 1000),
    };
  }
  return {allowed: true};
}

function recordFailedLogin(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, {count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS});
    return;
  }
  entry.count += 1;
}

function isSafeImageMagicBytes(
  buf: Uint8Array<ArrayBuffer>,
  mime: string,
): boolean {
  if (buf.length < 12) return false;
  if (mime === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (mime === 'image/gif') {
    return (
      buf[0] === 0x47 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46 &&
      buf[3] === 0x38
    );
  }
  if (mime === 'image/webp') {
    const riff = String.fromCharCode(buf[0], buf[1], buf[2], buf[3]);
    const webp = String.fromCharCode(buf[8], buf[9], buf[10], buf[11]);
    return riff === 'RIFF' && webp === 'WEBP';
  }
  return false;
}

function isSafeDisplayUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/src/') || trimmed.startsWith('/api/uploads/')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function uploadToSupabase(
  supabase: SupabaseClient,
  dataUrl: string,
): Promise<{url?: string; error?: string}> {
  const match =
    /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(
      dataUrl.trim(),
    );
  if (!match) {
    return {error: 'Invalid image format. Use JPG, PNG, WebP, or GIF.'};
  }
  const mime = match[1];
  const ext = ALLOWED_IMAGE_MIME[mime];
  if (!ext) return {error: 'Unsupported image type.'};

  const binary = atob(match[2]);
  const buffer = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    buffer[i] = binary.charCodeAt(i);
  }

  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    return {error: 'Photo must be 15 MB or smaller.'};
  }
  if (!isSafeImageMagicBytes(buffer, mime)) {
    return {error: 'The uploaded file does not appear to be a valid image.'};
  }

  const filePath = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const {error} = await supabase.storage
    .from('birthday-photos')
    .upload(filePath, buffer, {contentType: mime, upsert: false});
  if (error) {
    return {error: `Photo upload failed: ${error.message}`};
  }
  const {data} = supabase.storage
    .from('birthday-photos')
    .getPublicUrl(filePath);
  return {url: data.publicUrl};
}

async function fetchHeroPortraitUrl(supabase: SupabaseClient): Promise<string> {
  const {data, error} = await supabase
    .from('site_settings')
    .select('value')
    .eq('key', 'hero_portrait_url')
    .maybeSingle();
  if (error || !data || typeof data.value !== 'string' || !data.value.trim()) {
    return DEFAULT_HERO_PORTRAIT_URL;
  }
  return data.value;
}

async function fetchAllMemories(
  supabase: SupabaseClient,
): Promise<MemoryPhoto[]> {
  const {data, error} = await supabase
    .from('memories')
    .select('id, title, caption, year, location, image_url')
    .order('created_at', {ascending: false});
  if (error) throw new Error(error.message);
  return (data ?? []) as MemoryPhoto[];
}

async function fetchAllMessages(
  supabase: SupabaseClient,
): Promise<BirthdayMessage[]> {
  const {data, error} = await supabase
    .from('messages')
    .select(
      'id, author_name, relationship, body, photo_url, is_approved, created_at',
    )
    .order('created_at', {ascending: false});
  if (error) throw new Error(error.message);
  return (data ?? []) as BirthdayMessage[];
}

async function readStoredAdminHash(
  supabase: SupabaseClient | null,
): Promise<string | null> {
  if (!supabase) return null;
  try {
    const {data, error} = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'admin_auth')
      .maybeSingle();
    if (!error && data && typeof data.value === 'string' && data.value.length > 0) {
      return data.value;
    }
    return null;
  } catch {
    return null;
  }
}

async function readJsonBody(
  request: Request,
): Promise<Record<string, unknown>> {
  try {
    const parsed = await request.json();
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const {request, env, params} = context;
  const method = request.method.toUpperCase();
  const rawSegments = Array.isArray(params.path)
    ? params.path
    : typeof params.path === 'string' && params.path.length > 0
      ? params.path.split('/')
      : [];
  const route = rawSegments.join('/');
  const supabase = getSupabaseAdmin(env);

  try {
    // GET /api/content
    if (method === 'GET' && route === 'content') {
      if (!supabase) {
        return jsonResponse({
          heroPortraitUrl: DEFAULT_HERO_PORTRAIT_URL,
          memories: [],
          messages: [],
          backendMode: 'local',
        });
      }
      const [heroPortraitUrl, memories, allMessages] = await Promise.all([
        fetchHeroPortraitUrl(supabase),
        fetchAllMemories(supabase),
        fetchAllMessages(supabase),
      ]);
      return jsonResponse({
        heroPortraitUrl,
        memories,
        messages: allMessages.filter((msg) => msg.is_approved),
        backendMode: 'supabase',
      });
    }

    // POST /api/messages
    if (method === 'POST' && route === 'messages') {
      const bodyObj = await readJsonBody(request);
      const honeypot =
        typeof bodyObj.company_website === 'string'
          ? bodyObj.company_website.trim()
          : '';
      if (honeypot.length > 0) {
        return jsonResponse({success: true}, 201);
      }

      if (!supabase) {
        return jsonResponse(
          {
            error:
              'Supabase environment variables are not configured on Cloudflare Pages yet.',
          },
          500,
        );
      }

      const authorName =
        typeof bodyObj.author_name === 'string'
          ? bodyObj.author_name.trim()
          : '';
      const relationship =
        typeof bodyObj.relationship === 'string'
          ? bodyObj.relationship.trim()
          : '';
      const messageBody =
        typeof bodyObj.body === 'string' ? bodyObj.body.trim() : '';
      const photoDataUrl =
        typeof bodyObj.photoDataUrl === 'string' ? bodyObj.photoDataUrl : null;

      if (!authorName || !messageBody) {
        return jsonResponse(
          {error: 'Please enter your name and birthday message.'},
          400,
        );
      }
      if (authorName.length > 80 || relationship.length > 80) {
        return jsonResponse({error: 'Name or relationship is too long.'}, 400);
      }
      if (messageBody.length > MAX_MESSAGE_LENGTH) {
        return jsonResponse(
          {error: `Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.`},
          400,
        );
      }

      let uploadedPhotoUrl: string | null = null;
      if (photoDataUrl) {
        const uploaded = await uploadToSupabase(supabase, photoDataUrl);
        if (!uploaded.url) {
          return jsonResponse({error: uploaded.error || 'Invalid photo.'}, 400);
        }
        uploadedPhotoUrl = uploaded.url;
      }

      const {data, error} = await supabase
        .from('messages')
        .insert({
          author_name: authorName,
          relationship: relationship || null,
          body: messageBody,
          photo_url: uploadedPhotoUrl,
          is_approved: true,
        })
        .select(
          'id, author_name, relationship, body, photo_url, is_approved, created_at',
        )
        .single();
      if (error || !data) {
        return jsonResponse(
          {error: error?.message || 'Unable to save birthday message.'},
          500,
        );
      }
      return jsonResponse({success: true, message: data}, 201);
    }

    // GET /api/admin/status
    if (method === 'GET' && route === 'admin/status') {
      const envPasscodeConfigured = getEnvAdminPasscode(env) !== null;
      const storedHash = await readStoredAdminHash(supabase);
      const token = extractBearerToken(request);
      const isAuthenticated = token
        ? (await verifySessionToken(env, token)).valid
        : false;
      return jsonResponse({
        envPasscodeConfigured,
        needsSetup: !envPasscodeConfigured && storedHash === null,
        isAuthenticated,
      });
    }

    // POST /api/admin/setup
    if (method === 'POST' && route === 'admin/setup') {
      if (getEnvAdminPasscode(env) !== null) {
        return jsonResponse(
          {error: 'Admin passcode is managed by the server environment.'},
          403,
        );
      }
      if (!supabase) {
        return jsonResponse(
          {error: 'Please configure Supabase environment variables first.'},
          500,
        );
      }
      const existing = await readStoredAdminHash(supabase);
      if (existing !== null) {
        return jsonResponse(
          {error: 'Admin password has already been set up. Please sign in.'},
          409,
        );
      }

      const bodyObj = await readJsonBody(request);
      const password =
        typeof bodyObj.password === 'string' ? bodyObj.password.trim() : '';
      if (password.length < 8) {
        return jsonResponse(
          {error: 'Choose an admin password of at least 8 characters.'},
          400,
        );
      }
      if (password.length > 128) {
        return jsonResponse({error: 'Password is too long.'}, 400);
      }

      const passwordHash = await hashPasswordPbkdf2(password);
      const {error} = await supabase.from('site_settings').insert({
        key: 'admin_auth',
        value: passwordHash,
        updated_at: new Date().toISOString(),
      });
      if (error) {
        if (error.code === '23505') {
          return jsonResponse(
            {error: 'Admin password has already been set up. Please sign in.'},
            409,
          );
        }
        return jsonResponse({error: error.message}, 500);
      }

      const token = await issueSessionToken(env);
      return jsonResponse({token}, 201);
    }

    // POST /api/admin/login
    if (method === 'POST' && route === 'admin/login') {
      const clientIp =
        request.headers.get('cf-connecting-ip') ||
        request.headers.get('x-forwarded-for') ||
        'unknown';
      const rate = checkLoginRateLimit(clientIp);
      if (!rate.allowed) {
        return jsonResponse(
          {
            error: `Too many failed attempts. Please wait ${rate.retryAfterSec} seconds.`,
          },
          429,
        );
      }

      const bodyObj = await readJsonBody(request);
      const passcode =
        typeof bodyObj.passcode === 'string' ? bodyObj.passcode.trim() : '';
      if (!passcode) {
        return jsonResponse({error: 'Please enter your admin password.'}, 400);
      }

      const envPasscode = getEnvAdminPasscode(env);
      let isValid = false;
      if (envPasscode) {
        isValid = await verifyEnvPasscode(passcode, envPasscode);
      } else {
        const storedHash = await readStoredAdminHash(supabase);
        if (!storedHash) {
          return jsonResponse(
            {
              error:
                'No admin password has been set yet. Complete setup first.',
            },
            400,
          );
        }
        isValid = await verifyStoredPassword(passcode, storedHash);
      }

      if (!isValid) {
        recordFailedLogin(clientIp);
        return jsonResponse({error: 'Incorrect admin password.'}, 401);
      }

      loginAttempts.delete(clientIp);
      const token = await issueSessionToken(env);
      return jsonResponse({token});
    }

    // POST /api/admin/logout
    if (method === 'POST' && route === 'admin/logout') {
      const token = extractBearerToken(request);
      if (token) {
        const verified = await verifySessionToken(env, token);
        if (verified.jti) revokedTokenIds.add(verified.jti);
      }
      return jsonResponse({success: true});
    }

    // Protected admin routes
    if (route.startsWith('admin/')) {
      const authError = await requireAdmin(request, env);
      if (authError) return authError;

      if (!supabase) {
        return jsonResponse(
          {
            error:
              'Supabase environment variables are not configured on Cloudflare Pages.',
          },
          500,
        );
      }

      // GET /api/admin/data
      if (method === 'GET' && route === 'admin/data') {
        const [heroPortraitUrl, memories, allMessages] = await Promise.all([
          fetchHeroPortraitUrl(supabase),
          fetchAllMemories(supabase),
          fetchAllMessages(supabase),
        ]);
        return jsonResponse({
          heroPortraitUrl,
          defaultPortraitUrl: DEFAULT_HERO_PORTRAIT_URL,
          memories,
          messages: allMessages,
          backendMode: 'supabase',
        });
      }

      // PUT /api/admin/portrait
      if (method === 'PUT' && route === 'admin/portrait') {
        const bodyObj = await readJsonBody(request);
        if (bodyObj.reset === true) {
          const {error} = await supabase.from('site_settings').upsert({
            key: 'hero_portrait_url',
            value: DEFAULT_HERO_PORTRAIT_URL,
            updated_at: new Date().toISOString(),
          });
          if (error) return jsonResponse({error: error.message}, 500);
          return jsonResponse({heroPortraitUrl: DEFAULT_HERO_PORTRAIT_URL});
        }

        const photoDataUrl =
          typeof bodyObj.photoDataUrl === 'string'
            ? bodyObj.photoDataUrl
            : null;
        if (!photoDataUrl) {
          return jsonResponse({error: 'Please select a portrait photo.'}, 400);
        }

        const uploaded = await uploadToSupabase(supabase, photoDataUrl);
        if (!uploaded.url) {
          return jsonResponse({error: uploaded.error || 'Invalid photo.'}, 400);
        }

        const {error} = await supabase.from('site_settings').upsert({
          key: 'hero_portrait_url',
          value: uploaded.url,
          updated_at: new Date().toISOString(),
        });
        if (error) return jsonResponse({error: error.message}, 500);
        return jsonResponse({heroPortraitUrl: uploaded.url});
      }

      // POST /api/admin/memories
      if (method === 'POST' && route === 'admin/memories') {
        const bodyObj = await readJsonBody(request);
        const title =
          typeof bodyObj.title === 'string' ? bodyObj.title.trim() : '';
        const caption =
          typeof bodyObj.caption === 'string' ? bodyObj.caption.trim() : '';
        const year =
          typeof bodyObj.year === 'string' ? bodyObj.year.trim() : '';
        const location =
          typeof bodyObj.location === 'string' ? bodyObj.location.trim() : '';
        const photoDataUrl =
          typeof bodyObj.photoDataUrl === 'string'
            ? bodyObj.photoDataUrl
            : null;

        if (!title) {
          return jsonResponse({error: 'Please enter a memory title.'}, 400);
        }
        if (!photoDataUrl) {
          return jsonResponse({error: 'Please choose a photo.'}, 400);
        }

        const uploaded = await uploadToSupabase(supabase, photoDataUrl);
        if (!uploaded.url) {
          return jsonResponse({error: uploaded.error || 'Invalid photo.'}, 400);
        }

        const {data, error} = await supabase
          .from('memories')
          .insert({
            title: title.slice(0, 80),
            caption: caption.slice(0, 300),
            year: (year || String(new Date().getFullYear())).slice(0, 12),
            location: (location || 'Family Memory').slice(0, 60),
            image_url: uploaded.url,
          })
          .select('id, title, caption, year, location, image_url')
          .single();

        if (error || !data) {
          return jsonResponse(
            {error: error?.message || 'Could not save memory.'},
            500,
          );
        }
        return jsonResponse({memory: data}, 201);
      }

      // PUT / DELETE /api/admin/memories/:id
      if (rawSegments.length === 3 && rawSegments[1] === 'memories') {
        const memoryId = decodeURIComponent(rawSegments[2]);

        if (method === 'PUT') {
          const bodyObj = await readJsonBody(request);
          const photoDataUrl =
            typeof bodyObj.photoDataUrl === 'string'
              ? bodyObj.photoDataUrl
              : null;

          const {data: existing, error: fetchErr} = await supabase
            .from('memories')
            .select('id, title, caption, year, location, image_url')
            .eq('id', memoryId)
            .maybeSingle();
          if (fetchErr || !existing) {
            return jsonResponse({error: 'Memory not found.'}, 404);
          }

          const title =
            typeof bodyObj.title === 'string'
              ? bodyObj.title.trim()
              : existing.title;
          if (!title) {
            return jsonResponse({error: 'Please enter a memory title.'}, 400);
          }

          let nextImageUrl = existing.image_url;
          if (photoDataUrl) {
            const uploaded = await uploadToSupabase(supabase, photoDataUrl);
            if (!uploaded.url) {
              return jsonResponse(
                {error: uploaded.error || 'Invalid photo.'},
                400,
              );
            }
            nextImageUrl = uploaded.url;
          }

          const {data: updated, error: updateErr} = await supabase
            .from('memories')
            .update({
              title: title.slice(0, 80),
              caption: (typeof bodyObj.caption === 'string'
                ? bodyObj.caption.trim()
                : existing.caption
              ).slice(0, 300),
              year: (typeof bodyObj.year === 'string'
                ? bodyObj.year.trim()
                : existing.year
              ).slice(0, 12),
              location: (typeof bodyObj.location === 'string'
                ? bodyObj.location.trim()
                : existing.location
              ).slice(0, 60),
              image_url: isSafeDisplayUrl(nextImageUrl)
                ? nextImageUrl
                : existing.image_url,
            })
            .eq('id', memoryId)
            .select('id, title, caption, year, location, image_url')
            .single();

          if (updateErr || !updated) {
            return jsonResponse(
              {error: updateErr?.message || 'Could not update memory.'},
              500,
            );
          }
          return jsonResponse({memory: updated});
        }

        if (method === 'DELETE') {
          const {error} = await supabase
            .from('memories')
            .delete()
            .eq('id', memoryId);
          if (error) return jsonResponse({error: error.message}, 500);
          return jsonResponse({success: true});
        }
      }

      // PUT / DELETE /api/admin/messages/:id
      if (rawSegments.length === 3 && rawSegments[1] === 'messages') {
        const messageId = decodeURIComponent(rawSegments[2]);

        if (method === 'PUT') {
          const bodyObj = await readJsonBody(request);
          const authorName =
            typeof bodyObj.author_name === 'string'
              ? bodyObj.author_name.trim()
              : '';
          const relationship =
            typeof bodyObj.relationship === 'string'
              ? bodyObj.relationship.trim()
              : '';
          const messageBody =
            typeof bodyObj.body === 'string' ? bodyObj.body.trim() : '';
          const isApproved =
            typeof bodyObj.is_approved === 'boolean'
              ? bodyObj.is_approved
              : undefined;
          const removePhoto = bodyObj.removePhoto === true;
          const photoDataUrl =
            typeof bodyObj.photoDataUrl === 'string'
              ? bodyObj.photoDataUrl
              : null;

          if (!authorName || !messageBody) {
            return jsonResponse(
              {error: 'Name and message body are required.'},
              400,
            );
          }
          if (authorName.length > 80 || relationship.length > 80) {
            return jsonResponse(
              {error: 'Name or relationship is too long.'},
              400,
            );
          }
          if (messageBody.length > MAX_MESSAGE_LENGTH) {
            return jsonResponse(
              {
                error: `Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
              },
              400,
            );
          }

          let uploadedPhotoUrl: string | null | undefined;
          if (photoDataUrl) {
            const uploaded = await uploadToSupabase(supabase, photoDataUrl);
            if (!uploaded.url) {
              return jsonResponse(
                {error: uploaded.error || 'Invalid photo.'},
                400,
              );
            }
            uploadedPhotoUrl = uploaded.url;
          } else if (removePhoto) {
            uploadedPhotoUrl = null;
          }

          const updateFields: Record<string, unknown> = {
            author_name: authorName,
            relationship: relationship || null,
            body: messageBody,
          };
          if (isApproved !== undefined) updateFields.is_approved = isApproved;
          if (uploadedPhotoUrl !== undefined) {
            updateFields.photo_url = uploadedPhotoUrl;
          }

          const {data, error} = await supabase
            .from('messages')
            .update(updateFields)
            .eq('id', messageId)
            .select(
              'id, author_name, relationship, body, photo_url, is_approved, created_at',
            )
            .single();

          if (error || !data) {
            return jsonResponse(
              {error: error?.message || 'Wish not found.'},
              404,
            );
          }
          return jsonResponse({message: data});
        }

        if (method === 'DELETE') {
          const {error} = await supabase
            .from('messages')
            .delete()
            .eq('id', messageId);
          if (error) return jsonResponse({error: error.message}, 500);
          return jsonResponse({success: true});
        }
      }

      // POST /api/admin/messages/:id/approve
      if (
        method === 'POST' &&
        rawSegments.length === 4 &&
        rawSegments[1] === 'messages' &&
        rawSegments[3] === 'approve'
      ) {
        const messageId = decodeURIComponent(rawSegments[2]);
        const bodyObj = await readJsonBody(request);
        const approve =
          typeof bodyObj.is_approved === 'boolean' ? bodyObj.is_approved : true;

        const {data, error} = await supabase
          .from('messages')
          .update({is_approved: approve})
          .eq('id', messageId)
          .select(
            'id, author_name, relationship, body, photo_url, is_approved, created_at',
          )
          .single();

        if (error || !data) {
          return jsonResponse(
            {error: error?.message || 'Wish not found.'},
            404,
          );
        }
        return jsonResponse({message: data});
      }
    }

    return jsonResponse({error: 'API route not found.'}, 404);
  } catch (err) {
    return jsonResponse(
      {
        error:
          err instanceof Error
            ? err.message
            : 'An unexpected server error occurred.',
      },
      500,
    );
  }
}
