export interface BirthdayMessage {
  id: string;
  author_name: string;
  relationship: string | null;
  body: string;
  photo_url: string | null;
  is_approved: boolean;
  created_at: string;
  initial_hearts?: number;
}

export interface MemoryPhoto {
  id: string;
  title: string;
  caption: string;
  year: string;
  location: string;
  image_url: string;
}

export interface MessageSubmissionPayload {
  author_name: string;
  relationship: string;
  body: string;
  photoFile: File | null;
}

export interface UpdateMessagePayload {
  author_name: string;
  relationship: string;
  body: string;
  /** Keep existing URL if photoFile is null and removePhoto is false */
  currentPhotoUrl: string | null;
  /** New file to upload/replace the photo */
  photoFile: File | null;
  /** Explicitly clear the existing photo */
  removePhoto: boolean;
}

export interface MessageSubmissionResult {
  success: boolean;
  mode: 'supabase' | 'mock';
  error?: string;
}

export interface UpdateMessageResult {
  success: boolean;
  mode: 'supabase' | 'mock';
  updated?: BirthdayMessage;
  error?: string;
}

export interface DeleteMessageResult {
  success: boolean;
  mode: 'supabase' | 'mock';
  error?: string;
}
