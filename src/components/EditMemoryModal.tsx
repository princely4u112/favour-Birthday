import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {AlertCircle, ImagePlus, Save, Trash2, X} from 'lucide-react';
import {
  adminCreateMemory,
  adminDeleteMemory,
  adminUpdateMemory,
} from '@/src/lib/api';
import {MAX_IMAGE_BYTES} from '@/src/lib/storage';
import type {MemoryPhoto} from '@/src/types/guestbook';

interface EditMemoryModalProps {
  token: string;
  memory: MemoryPhoto | null;
  onSaved: (memory: MemoryPhoto, isNew: boolean) => void;
  onDeleted: (id: string) => void;
  onUnauthorized: () => void;
  onClose: () => void;
}

export function EditMemoryModal({
  token,
  memory,
  onSaved,
  onDeleted,
  onUnauthorized,
  onClose,
}: EditMemoryModalProps) {
  const isNew = memory === null;

  const [title, setTitle] = useState(memory?.title ?? '');
  const [caption, setCaption] = useState(memory?.caption ?? '');
  const [year, setYear] = useState(
    memory?.year ?? String(new Date().getFullYear()),
  );
  const [location, setLocation] = useState(memory?.location ?? '');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(
    memory?.image_url ?? null,
  );

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, isSaving]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please choose a valid image file (JPG, PNG, or WebP).');
      event.target.value = '';
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setError('Photo must be 15 MB or smaller.');
      event.target.value = '';
      return;
    }

    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }

    setPhotoFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Please enter a title for this memory.');
      return;
    }

    if (isNew && !photoFile) {
      setError('Please choose a photo for this memory.');
      return;
    }

    setIsSaving(true);
    try {
      if (isNew) {
        const result = await adminCreateMemory(token, {
          title: title.trim(),
          caption: caption.trim(),
          year: year.trim(),
          location: location.trim(),
          photoFile: photoFile!,
        });
        if (result.status === 401) {
          onUnauthorized();
          return;
        }
        if (!result.memory) {
          setError(result.error || 'Could not add memory.');
          return;
        }
        onSaved(result.memory, true);
      } else {
        const result = await adminUpdateMemory(token, memory.id, {
          title: title.trim(),
          caption: caption.trim(),
          year: year.trim(),
          location: location.trim(),
          photoFile,
        });
        if (result.status === 401) {
          onUnauthorized();
          return;
        }
        if (!result.memory) {
          setError(result.error || 'Could not update memory.');
          return;
        }
        onSaved(result.memory, false);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!memory) return;
    setError(null);
    setIsSaving(true);
    try {
      const result = await adminDeleteMemory(token, memory.id);
      if (result.status === 401) {
        onUnauthorized();
        return;
      }
      if (!result.success) {
        setError(result.error || 'Could not delete memory.');
        return;
      }
      onDeleted(memory.id);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isNew ? 'Add memory photo' : 'Edit memory photo'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B18]/75 p-4 backdrop-blur-sm"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E5DDD0] bg-[#FBF8F3] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E5DDD0] bg-[#FBF8F3] px-5 py-4">
          <h2 className="font-display text-xl font-semibold text-[#1E1B18]">
            {isNew ? 'Add Memory Photo' : 'Edit Memory Photo'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close memory editor"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] text-[#1E1B18] transition-colors hover:bg-[#F3EDE3] cursor-pointer disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4 p-5 sm:p-6">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-[#B45344]/35 bg-[#B45344]/8 px-4 py-3 text-sm text-[#974235]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          <div>
            <span className="block text-sm font-medium text-[#1E1B18]">
              Photograph <span className="text-[#B45344]">*</span>
            </span>
            {previewUrl && (
              <div className="mt-2 overflow-hidden rounded-xl border border-[#E5DDD0] bg-[#F3EDE3]">
                <img
                  src={previewUrl}
                  alt="Memory preview"
                  referrerPolicy="no-referrer"
                  className="aspect-[16/10] w-full object-cover"
                />
              </div>
            )}
            <label
              htmlFor="memory-photo-upload"
              className="mt-2 flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#D5C9B8] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#1E1B18] transition-colors hover:border-[#B45344] hover:bg-[#F3EDE3]/50"
            >
              <ImagePlus className="h-4 w-4 text-[#B45344]" aria-hidden="true" />
              <span>{previewUrl ? 'Replace Photo' : 'Choose a Photo'}</span>
              <input
                ref={fileInputRef}
                id="memory-photo-upload"
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="sr-only"
              />
            </label>
          </div>

          <div>
            <label
              htmlFor="memory-title"
              className="block text-sm font-medium text-[#1E1B18]"
            >
              Title <span className="text-[#B45344]">*</span>
            </label>
            <input
              id="memory-title"
              type="text"
              required
              maxLength={80}
              placeholder="e.g., Sunday Table & Shared Stories"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#1E1B18] focus:border-[#B45344] focus:outline-none focus:ring-2 focus:ring-[#B45344]/20"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="memory-year"
                className="block text-sm font-medium text-[#1E1B18]"
              >
                Year
              </label>
              <input
                id="memory-year"
                type="text"
                maxLength={12}
                placeholder="e.g., 2026"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#1E1B18] focus:border-[#B45344] focus:outline-none focus:ring-2 focus:ring-[#B45344]/20"
              />
            </div>

            <div>
              <label
                htmlFor="memory-location"
                className="block text-sm font-medium text-[#1E1B18]"
              >
                Location
              </label>
              <input
                id="memory-location"
                type="text"
                maxLength={60}
                placeholder="e.g., Calabar & Lagos"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#1E1B18] focus:border-[#B45344] focus:outline-none focus:ring-2 focus:ring-[#B45344]/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="memory-caption"
              className="block text-sm font-medium text-[#1E1B18]"
            >
              Caption
            </label>
            <textarea
              id="memory-caption"
              rows={3}
              maxLength={300}
              placeholder="Write a short note about this moment..."
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="mt-1.5 block w-full resize-y rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2.5 text-sm leading-relaxed text-[#1E1B18] focus:border-[#B45344] focus:outline-none focus:ring-2 focus:ring-[#B45344]/20"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5DDD0] pt-4">
            {!isNew ? (
              confirmingDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isSaving}
                    className="inline-flex min-h-[40px] items-center rounded-xl bg-[#974235] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#7f362b] cursor-pointer disabled:opacity-50"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={isSaving}
                    className="inline-flex min-h-[40px] items-center rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#6E655D] cursor-pointer"
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  disabled={isSaving}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#6E655D] transition-colors hover:border-[#B45344]/40 hover:text-[#974235] cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1E1B18] transition-colors hover:bg-[#F3EDE3] cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#B45344] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#974235] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSaving ? 'Saving...' : isNew ? 'Add Memory' : 'Save Changes'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
