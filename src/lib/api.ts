import {fileToOptimizedDataUrl} from '@/src/lib/storage';
import type {BirthdayMessage, MemoryPhoto} from '@/src/types/guestbook';

export interface PublicContentResponse {
  heroPortraitUrl: string;
  memories: MemoryPhoto[];
  messages: BirthdayMessage[];
  backendMode: 'supabase' | 'local';
}

export interface AdminStatusResponse {
  envPasscodeConfigured: boolean;
  needsSetup: boolean;
  isAuthenticated: boolean;
}

export interface AdminDataResponse {
  heroPortraitUrl: string;
  defaultPortraitUrl: string;
  memories: MemoryPhoto[];
  messages: BirthdayMessage[];
  backendMode: 'supabase' | 'local';
}

async function parseJsonSafe<T>(response: Response): Promise<T & {error?: string}> {
  const text = await response.text();
  if (!text) return {} as T & {error?: string};
  try {
    return JSON.parse(text) as T & {error?: string};
  } catch {
    return {} as T & {error?: string};
  }
}

function authHeaders(token: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

// --- Public endpoints ---

export async function fetchPublicContent(): Promise<PublicContentResponse> {
  const res = await fetch('/api/content');
  const data = await parseJsonSafe<PublicContentResponse>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not load guestbook content.');
  }
  return data;
}

export async function submitPublicMessage(payload: {
  author_name: string;
  relationship: string;
  body: string;
  company_website: string;
  photoFile: File | null;
}): Promise<{success: boolean; message?: BirthdayMessage; error?: string}> {
  let photoDataUrl: string | null = null;
  if (payload.photoFile) {
    try {
      photoDataUrl = await fileToOptimizedDataUrl(payload.photoFile);
    } catch (err) {
      return {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Could not process the selected image.',
      };
    }
  }

  const res = await fetch('/api/messages', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      author_name: payload.author_name,
      relationship: payload.relationship,
      body: payload.body,
      company_website: payload.company_website,
      photoDataUrl,
    }),
  });
  const data = await parseJsonSafe<{success?: boolean; message?: BirthdayMessage}>(
    res,
  );
  if (!res.ok) {
    return {success: false, error: data.error || 'Could not send message.'};
  }
  return {success: true, message: data.message};
}

// --- Admin authentication endpoints (Bearer token kept strictly in React memory) ---

export async function fetchAdminStatus(
  token: string | null,
): Promise<AdminStatusResponse> {
  const headers: HeadersInit = token
    ? {Authorization: `Bearer ${token}`}
    : {};
  const res = await fetch('/api/admin/status', {headers});
  const data = await parseJsonSafe<AdminStatusResponse>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not check admin status.');
  }
  return data;
}

export async function setupAdminPassword(
  password: string,
): Promise<{token?: string; error?: string}> {
  const res = await fetch('/api/admin/setup', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({password}),
  });
  const data = await parseJsonSafe<{token?: string}>(res);
  if (!res.ok || !data.token) {
    return {error: data.error || 'Could not set admin password.'};
  }
  return {token: data.token};
}

export async function loginAdmin(
  passcode: string,
): Promise<{token?: string; error?: string}> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({passcode}),
  });
  const data = await parseJsonSafe<{token?: string}>(res);
  if (!res.ok || !data.token) {
    return {error: data.error || 'Incorrect admin password.'};
  }
  return {token: data.token};
}

export async function logoutAdmin(token: string | null): Promise<void> {
  if (!token) return;
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: {Authorization: `Bearer ${token}`},
    });
  } catch {
    // Ignore network error on logout
  }
}

// --- Protected admin CRUD endpoints ---

export async function fetchAdminData(token: string): Promise<AdminDataResponse> {
  const res = await fetch('/api/admin/data', {
    headers: {Authorization: `Bearer ${token}`},
  });
  const data = await parseJsonSafe<AdminDataResponse>(res);
  if (!res.ok) {
    const err = new Error(data.error || 'Could not load admin dashboard.');
    (err as Error & {status?: number}).status = res.status;
    throw err;
  }
  return data;
}

export async function adminUpdatePortrait(
  token: string,
  payload: {photoFile?: File; reset?: boolean},
): Promise<{heroPortraitUrl?: string; error?: string; status?: number}> {
  let body: Record<string, unknown>;
  if (payload.reset) {
    body = {reset: true};
  } else if (payload.photoFile) {
    try {
      const photoDataUrl = await fileToOptimizedDataUrl(payload.photoFile);
      body = {photoDataUrl};
    } catch (err) {
      return {
        error:
          err instanceof Error
            ? err.message
            : 'Could not process the selected photo.',
      };
    }
  } else {
    return {error: 'Please select a photo.'};
  }

  const res = await fetch('/api/admin/portrait', {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  const data = await parseJsonSafe<{heroPortraitUrl?: string}>(res);
  if (!res.ok || !data.heroPortraitUrl) {
    return {
      error: data.error || 'Could not update portrait photo.',
      status: res.status,
    };
  }
  return {heroPortraitUrl: data.heroPortraitUrl};
}

export async function adminCreateMemory(
  token: string,
  payload: {
    title: string;
    caption: string;
    year: string;
    location: string;
    photoFile: File;
  },
): Promise<{memory?: MemoryPhoto; error?: string; status?: number}> {
  let photoDataUrl: string;
  try {
    photoDataUrl = await fileToOptimizedDataUrl(payload.photoFile);
  } catch (err) {
    return {
      error:
        err instanceof Error
          ? err.message
          : 'Could not process the selected photo.',
    };
  }

  const res = await fetch('/api/admin/memories', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({
      title: payload.title,
      caption: payload.caption,
      year: payload.year,
      location: payload.location,
      photoDataUrl,
    }),
  });
  const data = await parseJsonSafe<{memory?: MemoryPhoto}>(res);
  if (!res.ok || !data.memory) {
    return {error: data.error || 'Could not add memory.', status: res.status};
  }
  return {memory: data.memory};
}

export async function adminUpdateMemory(
  token: string,
  id: string,
  payload: {
    title: string;
    caption: string;
    year: string;
    location: string;
    photoFile: File | null;
  },
): Promise<{memory?: MemoryPhoto; error?: string; status?: number}> {
  let photoDataUrl: string | undefined;
  if (payload.photoFile) {
    try {
      photoDataUrl = await fileToOptimizedDataUrl(payload.photoFile);
    } catch (err) {
      return {
        error:
          err instanceof Error
            ? err.message
            : 'Could not process the selected photo.',
      };
    }
  }

  const res = await fetch(`/api/admin/memories/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify({
      title: payload.title,
      caption: payload.caption,
      year: payload.year,
      location: payload.location,
      ...(photoDataUrl ? {photoDataUrl} : {}),
    }),
  });
  const data = await parseJsonSafe<{memory?: MemoryPhoto}>(res);
  if (!res.ok || !data.memory) {
    return {error: data.error || 'Could not update memory.', status: res.status};
  }
  return {memory: data.memory};
}

export async function adminDeleteMemory(
  token: string,
  id: string,
): Promise<{success: boolean; error?: string; status?: number}> {
  const res = await fetch(`/api/admin/memories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: {Authorization: `Bearer ${token}`},
  });
  const data = await parseJsonSafe<{success?: boolean}>(res);
  if (!res.ok) {
    return {
      success: false,
      error: data.error || 'Could not delete memory.',
      status: res.status,
    };
  }
  return {success: true};
}

export async function adminUpdateMessage(
  token: string,
  id: string,
  payload: {
    author_name: string;
    relationship: string;
    body: string;
    is_approved: boolean;
    photoFile: File | null;
    removePhoto: boolean;
  },
): Promise<{message?: BirthdayMessage; error?: string; status?: number}> {
  let photoDataUrl: string | undefined;
  if (payload.photoFile) {
    try {
      photoDataUrl = await fileToOptimizedDataUrl(payload.photoFile);
    } catch (err) {
      return {
        error:
          err instanceof Error
            ? err.message
            : 'Could not process the selected photo.',
      };
    }
  }

  const res = await fetch(`/api/admin/messages/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify({
      author_name: payload.author_name,
      relationship: payload.relationship,
      body: payload.body,
      is_approved: payload.is_approved,
      removePhoto: payload.removePhoto,
      ...(photoDataUrl ? {photoDataUrl} : {}),
    }),
  });
  const data = await parseJsonSafe<{message?: BirthdayMessage}>(res);
  if (!res.ok || !data.message) {
    return {error: data.error || 'Could not update wish.', status: res.status};
  }
  return {message: data.message};
}

export async function adminSetMessageApproval(
  token: string,
  id: string,
  isApproved: boolean,
): Promise<{message?: BirthdayMessage; error?: string; status?: number}> {
  const res = await fetch(
    `/api/admin/messages/${encodeURIComponent(id)}/approve`,
    {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({is_approved: isApproved}),
    },
  );
  const data = await parseJsonSafe<{message?: BirthdayMessage}>(res);
  if (!res.ok || !data.message) {
    return {
      error: data.error || 'Could not update approval status.',
      status: res.status,
    };
  }
  return {message: data.message};
}

export async function adminDeleteMessage(
  token: string,
  id: string,
): Promise<{success: boolean; error?: string; status?: number}> {
  const res = await fetch(`/api/admin/messages/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: {Authorization: `Bearer ${token}`},
  });
  const data = await parseJsonSafe<{success?: boolean}>(res);
  if (!res.ok) {
    return {
      success: false,
      error: data.error || 'Could not delete wish.',
      status: res.status,
    };
  }
  return {success: true};
}
