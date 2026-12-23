import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import express from 'express';
import type {NextFunction, Request, Response} from 'express';
import {createClient} from '@supabase/supabase-js';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {BirthdayMessage, MemoryPhoto} from './src/types/guestbook.ts';

const DEFAULT_HERO_PORTRAIT_URL =
  '/src/assets/images/hero_favour_portrait_1797580812082.jpg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Server-side storage paths
const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const CONTENT_FILE = path.resolve(DATA_DIR, 'guestbook-content.json');
const ADMIN_AUTH_FILE = path.resolve(DATA_DIR, 'admin-auth.json');

// Session signing key (never hardcoded, fallback stays strictly in memory)
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_MESSAGE_LENGTH = 800;

// In-memory revoked token IDs and login rate limiter
const revokedTokenIds = new Set<string>();
const loginAttempts = new Map<string, {count: number; resetAt: number}>();
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 8;

// Optional Supabase admin client (used strictly server-side if configured)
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

const supabaseUrl = normalizeSupabaseUrl(process.env.VITE_SUPABASE_URL);
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  .replace(/^['"]|['"]$/g, '')
  .trim();
const hasSupabaseAdmin = Boolean(supabaseUrl && supabaseServiceKey);

const supabaseAdmin: SupabaseClient | null = hasSupabaseAdmin
  ? createClient(supabaseUrl!, supabaseServiceKey!, {
      auth: {persistSession: false, autoRefreshToken: false},
    })
  : null;

interface GuestbookContent {
  heroPortraitUrl: string;
  memories: MemoryPhoto[];
  messages: BirthdayMessage[];
}

interface AdminAuthRecord {
  passwordHash: string;
  createdAt: string;
}

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const SAFE_UPLOAD_FILENAME = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|gif)$/;

function ensureDirectories(): void {
  fs.mkdirSync(UPLOADS_DIR, {recursive: true});
}

function readAdminAuthRecord(): AdminAuthRecord | null {
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
    const raw = fs.readFileSync(ADMIN_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AdminAuthRecord>;
    if (typeof parsed.passwordHash === 'string' && parsed.passwordHash.includes(':')) {
      return {
        passwordHash: parsed.passwordHash,
        createdAt:
          typeof parsed.createdAt === 'string'
            ? parsed.createdAt
            : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeAdminAuthRecordAtomic(record: AdminAuthRecord): boolean {
  ensureDirectories();
  const tempPath = `${ADMIN_AUTH_FILE}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tempPath, JSON.stringify(record, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    // Atomic claim: fails if another request already created the file
    fs.linkSync(tempPath, ADMIN_AUTH_FILE);
    return true;
  } catch (err: unknown) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as {code?: string}).code === 'EEXIST'
    ) {
      return false;
    }
    throw err;
  } finally {
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
  }
}

function getEnvAdminPasscode(): string | null {
  const value = process.env.ADMIN_PASSCODE?.trim();
  return value && value.length > 0 ? value : null;
}

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(plain: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = crypto.scryptSync(plain, salt, expectedBuf.length);
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function verifyEnvPasscode(input: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

function issueSessionToken(): string {
  const payload = {
    role: 'admin',
    jti: crypto.randomUUID(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(
  token: string,
): {valid: boolean; jti?: string} {
  const dotIndex = token.indexOf('.');
  if (dotIndex <= 0) return {valid: false};
  const encodedPayload = token.slice(0, dotIndex);
  const providedSig = token.slice(dotIndex + 1);
  if (!encodedPayload || !providedSig) return {valid: false};

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBufA = Buffer.from(providedSig, 'utf8');
  const sigBufB = Buffer.from(expectedSig, 'utf8');
  if (sigBufA.length !== sigBufB.length) return {valid: false};
  if (!crypto.timingSafeEqual(sigBufA, sigBufB)) return {valid: false};

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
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

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({error: 'Admin sign-in required.'});
    return;
  }
  const verified = verifySessionToken(token);
  if (!verified.valid) {
    res.status(401).json({error: 'Your admin session expired. Please sign in again.'});
    return;
  }
  next();
}

function checkLoginRateLimit(ip: string): {allowed: boolean; retryAfterSec?: number} {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    return {allowed: true};
  }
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

async function readAdminAuthRecordAsync(): Promise<AdminAuthRecord | null> {
  if (supabaseAdmin) {
    try {
      const {data, error} = await supabaseAdmin
        .from('site_settings')
        .select('value, updated_at')
        .eq('key', 'admin_auth')
        .maybeSingle();
      if (!error && data && typeof data.value === 'string' && data.value.includes(':')) {
        return {
          passwordHash: data.value,
          createdAt:
            typeof data.updated_at === 'string'
              ? data.updated_at
              : new Date().toISOString(),
        };
      }
      return null;
    } catch {
      return null;
    }
  }
  return readAdminAuthRecord();
}

async function writeAdminAuthRecordAtomicAsync(
  record: AdminAuthRecord,
): Promise<boolean> {
  if (supabaseAdmin) {
    const existing = await readAdminAuthRecordAsync();
    if (existing) return false;
    const {error} = await supabaseAdmin.from('site_settings').insert({
      key: 'admin_auth',
      value: record.passwordHash,
      updated_at: record.createdAt,
    });
    if (error) {
      if (error.code === '23505') return false;
      throw new Error(error.message);
    }
    return true;
  }
  return writeAdminAuthRecordAtomic(record);
}

function readContent(): GuestbookContent {
  try {
    if (fs.existsSync(CONTENT_FILE)) {
      const raw = fs.readFileSync(CONTENT_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<GuestbookContent>;
      return {
        heroPortraitUrl:
          typeof parsed.heroPortraitUrl === 'string' &&
          parsed.heroPortraitUrl.length > 0
            ? parsed.heroPortraitUrl
            : DEFAULT_HERO_PORTRAIT_URL,
        memories: Array.isArray(parsed.memories) ? parsed.memories : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      };
    }
  } catch {
    // Fall back to empty content when no local file exists yet
  }
  return {
    heroPortraitUrl: DEFAULT_HERO_PORTRAIT_URL,
    memories: [],
    messages: [],
  };
}

function writeContent(content: GuestbookContent): void {
  ensureDirectories();
  const tempPath = `${CONTENT_FILE}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(content, null, 2), 'utf8');
  fs.renameSync(tempPath, CONTENT_FILE);
}

async function fetchHeroPortraitUrl(): Promise<string> {
  if (!supabaseAdmin) {
    return readContent().heroPortraitUrl;
  }
  const {data, error} = await supabaseAdmin
    .from('site_settings')
    .select('value')
    .eq('key', 'hero_portrait_url')
    .maybeSingle();
  if (error || !data || typeof data.value !== 'string' || !data.value.trim()) {
    return DEFAULT_HERO_PORTRAIT_URL;
  }
  return data.value;
}

async function fetchAllMemories(): Promise<MemoryPhoto[]> {
  if (!supabaseAdmin) {
    return readContent().memories;
  }
  const {data, error} = await supabaseAdmin
    .from('memories')
    .select('id, title, caption, year, location, image_url')
    .order('created_at', {ascending: false});
  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as MemoryPhoto[];
}

function isSafeImageMagicBytes(buf: Buffer, mime: string): boolean {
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
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function saveDataUrlImage(dataUrl: string): {url?: string; error?: string} {
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim(),
  );
  if (!match) {
    return {error: 'Invalid image format. Use JPG, PNG, WebP, or GIF.'};
  }
  const mime = match[1];
  const base64Data = match[2];
  const ext = ALLOWED_IMAGE_MIME[mime];
  if (!ext) {
    return {error: 'Unsupported image type.'};
  }

  const buffer = Buffer.from(base64Data, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    return {error: 'Photo must be 15 MB or smaller.'};
  }
  if (!isSafeImageMagicBytes(buffer, mime)) {
    return {error: 'The uploaded file does not appear to be a valid image.'};
  }

  ensureDirectories();
  const filename = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    return {error: 'Invalid upload destination.'};
  }

  fs.writeFileSync(targetPath, buffer);
  return {url: `/api/uploads/${filename}`};
}

async function uploadToSupabaseOrLocal(
  dataUrl: string,
): Promise<{url?: string; error?: string}> {
  if (!supabaseAdmin) {
    return saveDataUrlImage(dataUrl);
  }
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim(),
  );
  if (!match) {
    return {error: 'Invalid image format. Use JPG, PNG, WebP, or GIF.'};
  }
  const mime = match[1];
  const ext = ALLOWED_IMAGE_MIME[mime];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    return {error: 'Photo must be 15 MB or smaller.'};
  }
  if (!isSafeImageMagicBytes(buffer, mime)) {
    return {error: 'The uploaded file does not appear to be a valid image.'};
  }

  const filePath = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const {error} = await supabaseAdmin.storage
    .from('birthday-photos')
    .upload(filePath, buffer, {contentType: mime, upsert: false});
  if (error) {
    return {error: `Photo upload failed: ${error.message}`};
  }
  const {data} = supabaseAdmin.storage
    .from('birthday-photos')
    .getPublicUrl(filePath);
  return {url: data.publicUrl};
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

function sortMessagesNewestFirst(list: BirthdayMessage[]): BirthdayMessage[] {
  return [...list].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
}

async function fetchAllMessages(): Promise<BirthdayMessage[]> {
  if (!supabaseAdmin) {
    return sortMessagesNewestFirst(readContent().messages);
  }
  const {data, error} = await supabaseAdmin
    .from('messages')
    .select('id, author_name, relationship, body, photo_url, is_approved, created_at')
    .order('created_at', {ascending: false});
  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as BirthdayMessage[];
}

function removeUploadedFileIfLocal(photoUrl: string | null | undefined): void {
  if (!photoUrl || !photoUrl.startsWith('/api/uploads/')) return;
  const filename = photoUrl.slice('/api/uploads/'.length);
  if (!SAFE_UPLOAD_FILENAME.test(filename)) return;
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return;
  if (fs.existsSync(resolved)) {
    try {
      fs.unlinkSync(resolved);
    } catch {
      // Ignore cleanup errors
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  const smallJson = express.json({limit: '256kb'});
  const uploadJson = express.json({limit: '25mb'});

  // Serve uploaded photos with strict path confinement
  app.get('/api/uploads/:filename', (req: Request, res: Response) => {
    const filename = req.params.filename;
    if (!SAFE_UPLOAD_FILENAME.test(filename)) {
      res.status(400).json({error: 'Invalid filename.'});
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).json({error: 'Access denied.'});
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).json({error: 'Image not found.'});
      return;
    }
    res.sendFile(resolved);
  });

  // Public read-only content endpoint (never leaks unapproved messages)
  app.get('/api/content', async (_req: Request, res: Response) => {
    try {
      const [heroPortraitUrl, memories, allMessages] = await Promise.all([
        fetchHeroPortraitUrl(),
        fetchAllMemories(),
        fetchAllMessages(),
      ]);
      const approvedMessages = allMessages.filter((msg) => msg.is_approved);
      res.json({
        heroPortraitUrl,
        memories,
        messages: approvedMessages,
        backendMode: supabaseAdmin ? 'supabase' : 'local',
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Unable to load guestbook content.',
      });
    }
  });

  // Public guest wish submission (always enters unapproved for admin moderation)
  app.post('/api/messages', uploadJson, async (req: Request, res: Response) => {
    try {
      const bodyObj = (req.body ?? {}) as Record<string, unknown>;
      const honeypot =
        typeof bodyObj.company_website === 'string'
          ? bodyObj.company_website.trim()
          : '';
      if (honeypot.length > 0) {
        res.status(201).json({success: true});
        return;
      }

      const authorName =
        typeof bodyObj.author_name === 'string' ? bodyObj.author_name.trim() : '';
      const relationship =
        typeof bodyObj.relationship === 'string'
          ? bodyObj.relationship.trim()
          : '';
      const messageBody =
        typeof bodyObj.body === 'string' ? bodyObj.body.trim() : '';
      const photoDataUrl =
        typeof bodyObj.photoDataUrl === 'string'
          ? bodyObj.photoDataUrl
          : null;

      if (!authorName || !messageBody) {
        res
          .status(400)
          .json({error: 'Please enter your name and birthday message.'});
        return;
      }
      if (authorName.length > 80 || relationship.length > 80) {
        res.status(400).json({error: 'Name or relationship is too long.'});
        return;
      }
      if (messageBody.length > MAX_MESSAGE_LENGTH) {
        res.status(400).json({
          error: `Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
        });
        return;
      }

      let uploadedPhotoUrl: string | null = null;
      if (photoDataUrl) {
        const uploaded = await uploadToSupabaseOrLocal(photoDataUrl);
        if (!uploaded.url) {
          res.status(400).json({error: uploaded.error || 'Invalid photo.'});
          return;
        }
        uploadedPhotoUrl = uploaded.url;
      }

      if (supabaseAdmin) {
        const {error} = await supabaseAdmin.from('messages').insert({
          author_name: authorName,
          relationship: relationship || null,
          body: messageBody,
          photo_url: uploadedPhotoUrl,
          is_approved: false,
        });
        if (error) {
          res.status(500).json({error: error.message});
          return;
        }
      } else {
        const content = readContent();
        const newWish: BirthdayMessage = {
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          author_name: authorName,
          relationship: relationship || null,
          body: messageBody,
          photo_url: uploadedPhotoUrl,
          is_approved: false,
          created_at: new Date().toISOString(),
          initial_hearts: 0,
        };
        content.messages = [newWish, ...content.messages];
        writeContent(content);
      }

      res.status(201).json({success: true});
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to save birthday message.',
      });
    }
  });

  // --- Hidden Admin Authentication Routes ---

  app.get('/api/admin/status', async (req: Request, res: Response) => {
    const envPasscodeConfigured = getEnvAdminPasscode() !== null;
    const storedAuth = await readAdminAuthRecordAsync();
    const token = extractBearerToken(req);
    const isAuthenticated = token ? verifySessionToken(token).valid : false;

    res.json({
      envPasscodeConfigured,
      needsSetup: !envPasscodeConfigured && storedAuth === null,
      isAuthenticated,
    });
  });

  // One-time first-run password claim (locks permanently once claimed or if ADMIN_PASSCODE is set)
  app.post('/api/admin/setup', smallJson, async (req: Request, res: Response) => {
    try {
      if (getEnvAdminPasscode() !== null) {
        res.status(403).json({
          error: 'Admin passcode is managed by the server environment.',
        });
        return;
      }
      if ((await readAdminAuthRecordAsync()) !== null) {
        res.status(409).json({
          error: 'Admin password has already been set up. Please sign in.',
        });
        return;
      }

      const password =
        typeof (req.body as Record<string, unknown>)?.password === 'string'
          ? ((req.body as Record<string, unknown>).password as string).trim()
          : '';

      if (password.length < 8) {
        res
          .status(400)
          .json({error: 'Choose an admin password of at least 8 characters.'});
        return;
      }
      if (password.length > 128) {
        res.status(400).json({error: 'Password is too long.'});
        return;
      }

      const created = await writeAdminAuthRecordAtomicAsync({
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
      });

      if (!created) {
        res.status(409).json({
          error: 'Admin password has already been set up. Please sign in.',
        });
        return;
      }

      const token = issueSessionToken();
      res.status(201).json({token});
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Could not complete admin setup.',
      });
    }
  });

  app.post('/api/admin/login', smallJson, async (req: Request, res: Response) => {
    try {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const rate = checkLoginRateLimit(clientIp);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Too many failed attempts. Please wait ${rate.retryAfterSec} seconds.`,
        });
        return;
      }

      const passcode =
        typeof (req.body as Record<string, unknown>)?.passcode === 'string'
          ? ((req.body as Record<string, unknown>).passcode as string).trim()
          : '';

      if (!passcode) {
        res.status(400).json({error: 'Please enter your admin password.'});
        return;
      }

      const envPasscode = getEnvAdminPasscode();
      let isValid = false;

      if (envPasscode) {
        isValid = verifyEnvPasscode(passcode, envPasscode);
      } else {
        const storedAuth = await readAdminAuthRecordAsync();
        if (!storedAuth) {
          res.status(400).json({
            error: 'No admin password has been set yet. Complete setup first.',
          });
          return;
        }
        isValid = verifyPasswordHash(passcode, storedAuth.passwordHash);
      }

      if (!isValid) {
        recordFailedLogin(clientIp);
        res.status(401).json({error: 'Incorrect admin password.'});
        return;
      }

      loginAttempts.delete(clientIp);
      const token = issueSessionToken();
      res.json({token});
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Could not sign in.',
      });
    }
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      const verified = verifySessionToken(token);
      if (verified.jti) {
        revokedTokenIds.add(verified.jti);
      }
    }
    res.json({success: true});
  });

  // --- Protected Admin Content Management Routes ---

  app.get('/api/admin/data', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const [heroPortraitUrl, memories, allMessages] = await Promise.all([
        fetchHeroPortraitUrl(),
        fetchAllMemories(),
        fetchAllMessages(),
      ]);
      res.json({
        heroPortraitUrl,
        defaultPortraitUrl: DEFAULT_HERO_PORTRAIT_URL,
        memories,
        messages: allMessages,
        backendMode: supabaseAdmin ? 'supabase' : 'local',
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Could not load admin data.',
      });
    }
  });

  app.put(
    '/api/admin/portrait',
    requireAdmin,
    uploadJson,
    async (req: Request, res: Response) => {
      try {
        const bodyObj = (req.body ?? {}) as Record<string, unknown>;

        if (bodyObj.reset === true) {
          if (supabaseAdmin) {
            const {error} = await supabaseAdmin
              .from('site_settings')
              .upsert({
                key: 'hero_portrait_url',
                value: DEFAULT_HERO_PORTRAIT_URL,
                updated_at: new Date().toISOString(),
              });
            if (error) {
              res.status(500).json({error: error.message});
              return;
            }
            res.json({heroPortraitUrl: DEFAULT_HERO_PORTRAIT_URL});
            return;
          }
          const content = readContent();
          removeUploadedFileIfLocal(content.heroPortraitUrl);
          content.heroPortraitUrl = DEFAULT_HERO_PORTRAIT_URL;
          writeContent(content);
          res.json({heroPortraitUrl: content.heroPortraitUrl});
          return;
        }

        const photoDataUrl =
          typeof bodyObj.photoDataUrl === 'string'
            ? bodyObj.photoDataUrl
            : null;
        if (!photoDataUrl) {
          res.status(400).json({error: 'Please select a portrait photo.'});
          return;
        }

        const uploaded = await uploadToSupabaseOrLocal(photoDataUrl);
        if (!uploaded.url) {
          res.status(400).json({error: uploaded.error || 'Invalid photo.'});
          return;
        }

        if (supabaseAdmin) {
          const {error} = await supabaseAdmin.from('site_settings').upsert({
            key: 'hero_portrait_url',
            value: uploaded.url,
            updated_at: new Date().toISOString(),
          });
          if (error) {
            res.status(500).json({error: error.message});
            return;
          }
          res.json({heroPortraitUrl: uploaded.url});
          return;
        }

        const content = readContent();
        removeUploadedFileIfLocal(content.heroPortraitUrl);
        content.heroPortraitUrl = uploaded.url;
        writeContent(content);
        res.json({heroPortraitUrl: content.heroPortraitUrl});
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Could not update portrait.',
        });
      }
    },
  );

  app.post(
    '/api/admin/memories',
    requireAdmin,
    uploadJson,
    async (req: Request, res: Response) => {
      try {
        const bodyObj = (req.body ?? {}) as Record<string, unknown>;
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
          res.status(400).json({error: 'Please enter a memory title.'});
          return;
        }
        if (!photoDataUrl) {
          res.status(400).json({error: 'Please choose a photo.'});
          return;
        }

        const uploaded = await uploadToSupabaseOrLocal(photoDataUrl);
        if (!uploaded.url) {
          res.status(400).json({error: uploaded.error || 'Invalid photo.'});
          return;
        }

        if (supabaseAdmin) {
          const {data, error} = await supabaseAdmin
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
            res.status(500).json({error: error?.message || 'Could not save memory.'});
            return;
          }
          res.status(201).json({memory: data});
          return;
        }

        const newMemory: MemoryPhoto = {
          id: `mem-${crypto.randomUUID().slice(0, 8)}`,
          title: title.slice(0, 80),
          caption: caption.slice(0, 300),
          year: (year || String(new Date().getFullYear())).slice(0, 12),
          location: (location || 'Family Memory').slice(0, 60),
          image_url: uploaded.url,
        };

        const content = readContent();
        content.memories = [newMemory, ...content.memories];
        writeContent(content);
        res.status(201).json({memory: newMemory});
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Could not add memory photo.',
        });
      }
    },
  );

  app.put(
    '/api/admin/memories/:id',
    requireAdmin,
    uploadJson,
    async (req: Request, res: Response) => {
      try {
        const memoryId = req.params.id;
        const bodyObj = (req.body ?? {}) as Record<string, unknown>;
        const photoDataUrl =
          typeof bodyObj.photoDataUrl === 'string'
            ? bodyObj.photoDataUrl
            : null;

        if (supabaseAdmin) {
          const {data: existing, error: fetchErr} = await supabaseAdmin
            .from('memories')
            .select('id, title, caption, year, location, image_url')
            .eq('id', memoryId)
            .maybeSingle();
          if (fetchErr || !existing) {
            res.status(404).json({error: 'Memory not found.'});
            return;
          }
          const title =
            typeof bodyObj.title === 'string' ? bodyObj.title.trim() : existing.title;
          if (!title) {
            res.status(400).json({error: 'Please enter a memory title.'});
            return;
          }
          let nextImageUrl = existing.image_url;
          if (photoDataUrl) {
            const uploaded = await uploadToSupabaseOrLocal(photoDataUrl);
            if (!uploaded.url) {
              res.status(400).json({error: uploaded.error || 'Invalid photo.'});
              return;
            }
            nextImageUrl = uploaded.url;
          }
          const {data: updated, error: updateErr} = await supabaseAdmin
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
            res.status(500).json({error: updateErr?.message || 'Could not update memory.'});
            return;
          }
          res.json({memory: updated});
          return;
        }

        const content = readContent();
        const existingIndex = content.memories.findIndex((m) => m.id === memoryId);
        if (existingIndex === -1) {
          res.status(404).json({error: 'Memory not found.'});
          return;
        }

        const existing = content.memories[existingIndex];
        const title =
          typeof bodyObj.title === 'string' ? bodyObj.title.trim() : existing.title;
        const caption =
          typeof bodyObj.caption === 'string'
            ? bodyObj.caption.trim()
            : existing.caption;
        const year =
          typeof bodyObj.year === 'string' ? bodyObj.year.trim() : existing.year;
        const location =
          typeof bodyObj.location === 'string'
            ? bodyObj.location.trim()
            : existing.location;

        if (!title) {
          res.status(400).json({error: 'Please enter a memory title.'});
          return;
        }

        let nextImageUrl = existing.image_url;
        if (photoDataUrl) {
          const uploaded = await uploadToSupabaseOrLocal(photoDataUrl);
          if (!uploaded.url) {
            res.status(400).json({error: uploaded.error || 'Invalid photo.'});
            return;
          }
          removeUploadedFileIfLocal(existing.image_url);
          nextImageUrl = uploaded.url;
        }

        const updated: MemoryPhoto = {
          ...existing,
          title: title.slice(0, 80),
          caption: caption.slice(0, 300),
          year: (year || String(new Date().getFullYear())).slice(0, 12),
          location: (location || 'Family Memory').slice(0, 60),
          image_url: isSafeDisplayUrl(nextImageUrl)
            ? nextImageUrl
            : existing.image_url,
        };

        content.memories[existingIndex] = updated;
        writeContent(content);
        res.json({memory: updated});
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Could not update memory.',
        });
      }
    },
  );

  app.delete(
    '/api/admin/memories/:id',
    requireAdmin,
    async (req: Request, res: Response) => {
      try {
        const memoryId = req.params.id;
        if (supabaseAdmin) {
          const {error} = await supabaseAdmin
            .from('memories')
            .delete()
            .eq('id', memoryId);
          if (error) {
            res.status(500).json({error: error.message});
            return;
          }
          res.json({success: true});
          return;
        }

        const content = readContent();
        const target = content.memories.find((m) => m.id === memoryId);
        if (!target) {
          res.status(404).json({error: 'Memory not found.'});
          return;
        }
        removeUploadedFileIfLocal(target.image_url);
        content.memories = content.memories.filter((m) => m.id !== memoryId);
        writeContent(content);
        res.json({success: true});
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Could not delete memory.',
        });
      }
    },
  );

  app.put(
    '/api/admin/messages/:id',
    requireAdmin,
    uploadJson,
    async (req: Request, res: Response) => {
      try {
        const messageId = req.params.id;
        const bodyObj = (req.body ?? {}) as Record<string, unknown>;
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
          res.status(400).json({error: 'Name and message body are required.'});
          return;
        }
        if (authorName.length > 80 || relationship.length > 80) {
          res.status(400).json({error: 'Name or relationship is too long.'});
          return;
        }
        if (messageBody.length > MAX_MESSAGE_LENGTH) {
          res.status(400).json({
            error: `Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
          });
          return;
        }

        let uploadedPhotoUrl: string | null | undefined;
        if (photoDataUrl) {
          const uploaded = await uploadToSupabaseOrLocal(photoDataUrl);
          if (!uploaded.url) {
            res.status(400).json({error: uploaded.error || 'Invalid photo.'});
            return;
          }
          uploadedPhotoUrl = uploaded.url;
        } else if (removePhoto) {
          uploadedPhotoUrl = null;
        }

        if (supabaseAdmin) {
          const updateFields: Record<string, unknown> = {
            author_name: authorName,
            relationship: relationship || null,
            body: messageBody,
          };
          if (isApproved !== undefined) updateFields.is_approved = isApproved;
          if (uploadedPhotoUrl !== undefined) {
            updateFields.photo_url = uploadedPhotoUrl;
          }

          const {data, error} = await supabaseAdmin
            .from('messages')
            .update(updateFields)
            .eq('id', messageId)
            .select(
              'id, author_name, relationship, body, photo_url, is_approved, created_at',
            )
            .single();

          if (error || !data) {
            res.status(404).json({error: error?.message || 'Wish not found.'});
            return;
          }
          res.json({message: data});
          return;
        }

        const content = readContent();
        const index = content.messages.findIndex((m) => m.id === messageId);
        if (index === -1) {
          res.status(404).json({error: 'Wish not found.'});
          return;
        }
        const existing = content.messages[index];
        if (uploadedPhotoUrl !== undefined) {
          removeUploadedFileIfLocal(existing.photo_url);
        }

        const updated: BirthdayMessage = {
          ...existing,
          author_name: authorName,
          relationship: relationship || null,
          body: messageBody,
          is_approved: isApproved ?? existing.is_approved,
          photo_url:
            uploadedPhotoUrl !== undefined ? uploadedPhotoUrl : existing.photo_url,
        };
        content.messages[index] = updated;
        writeContent(content);
        res.json({message: updated});
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Could not update wish.',
        });
      }
    },
  );

  app.post(
    '/api/admin/messages/:id/approve',
    requireAdmin,
    smallJson,
    async (req: Request, res: Response) => {
      try {
        const messageId = req.params.id;
        const approve =
          typeof (req.body as Record<string, unknown>)?.is_approved === 'boolean'
            ? ((req.body as Record<string, unknown>).is_approved as boolean)
            : true;

        if (supabaseAdmin) {
          const {data, error} = await supabaseAdmin
            .from('messages')
            .update({is_approved: approve})
            .eq('id', messageId)
            .select(
              'id, author_name, relationship, body, photo_url, is_approved, created_at',
            )
            .single();
          if (error || !data) {
            res.status(404).json({error: error?.message || 'Wish not found.'});
            return;
          }
          res.json({message: data});
          return;
        }

        const content = readContent();
        const index = content.messages.findIndex((m) => m.id === messageId);
        if (index === -1) {
          res.status(404).json({error: 'Wish not found.'});
          return;
        }
        content.messages[index] = {
          ...content.messages[index],
          is_approved: approve,
        };
        writeContent(content);
        res.json({message: content.messages[index]});
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Could not update approval status.',
        });
      }
    },
  );

  app.delete(
    '/api/admin/messages/:id',
    requireAdmin,
    async (req: Request, res: Response) => {
      try {
        const messageId = req.params.id;
        if (supabaseAdmin) {
          const {error} = await supabaseAdmin
            .from('messages')
            .delete()
            .eq('id', messageId);
          if (error) {
            res.status(500).json({error: error.message});
            return;
          }
          res.json({success: true});
          return;
        }

        const content = readContent();
        const target = content.messages.find((m) => m.id === messageId);
        if (!target) {
          res.status(404).json({error: 'Wish not found.'});
          return;
        }
        removeUploadedFileIfLocal(target.photo_url);
        content.messages = content.messages.filter((m) => m.id !== messageId);
        writeContent(content);
        res.json({success: true});
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Could not delete wish.',
        });
      }
    },
  );

  // Return JSON 404 for unknown API endpoints
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({error: 'API route not found.'});
  });

  const httpServer = http.createServer(app);

  // Mount Vite middleware in development, static dist in production
  if (!IS_PRODUCTION) {
    // Provide a zero-WebSocket /@vite/client implementation in middleware mode
    // so CSS injection works without opening failing HMR WebSockets to port 24678.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const search = (url.match(/\\?([^#]*)/) || ['', ''])[1];
  const hash = (url.match(/#.*$/) || [''])[0];
  return pathname + '?' + queryToInject + (search ? '&' + search : '') + hash;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Guestbook server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
