import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {AlertCircle, ImagePlus, Save, Trash2, X} from 'lucide-react';
import {adminDeleteMessage, adminUpdateMessage} from '@/src/lib/api';
import {MAX_IMAGE_BYTES} from '@/src/lib/storage';
import type {BirthdayMessage} from '@/src/types/guestbook';

interface EditMessageModalProps {
  token: string;
  message: BirthdayMessage;
  onSaved: (updated: BirthdayMessage) => void;
  onDeleted: (id: string) => void;
  onUnauthorized: () => void;
  onClose: () => void;
}

const MAX_MESSAGE_LENGTH = 800;

export function EditMessageModal({
  token,
  message,
  onSaved,
  onDeleted,
  onUnauthorized,
  onClose,
}: EditMessageModalProps) {
  const [authorName, setAuthorName] = useState(message.author_name);
  const [relationship, setRelationship] = useState(message.relationship ?? '');
  const [body, setBody] = useState(message.body);
  const [isApproved, setIsApproved] = useState(message.is_approved);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(message.photo_url);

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
    setRemovePhoto(false);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemovePhoto = () => {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setPhotoFile(null);
    setRemovePhoto(true);
    setPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!authorName.trim()) {
      setError('Please enter a sender name.');
      return;
    }

    if (!body.trim()) {
      setError('Please enter a birthday message.');
      return;
    }

    if (body.length > MAX_MESSAGE_LENGTH) {
      setError(`Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`);
      return;
    }

    setIsSaving(true);
    try {
      const result = await adminUpdateMessage(token, message.id, {
        author_name: authorName.trim(),
        relationship: relationship.trim(),
        body: body.trim(),
        is_approved: isApproved,
        photoFile,
        removePhoto,
      });

      if (result.status === 401) {
        onUnauthorized();
        return;
      }

      if (!result.message) {
        setError(result.error || 'Could not save changes to this wish.');
        return;
      }

      onSaved(result.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    setError(null);
    setIsSaving(true);
    try {
      const result = await adminDeleteMessage(token, message.id);
      if (result.status === 401) {
        onUnauthorized();
        return;
      }
      if (!result.success) {
        setError(result.error || 'Could not delete this wish.');
        return;
      }
      onDeleted(message.id);
    } finally {
      setIsSaving(false);
    }
  };

  const remainingChars = MAX_MESSAGE_LENGTH - body.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Edit birthday wish from ${message.author_name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B18]/75 p-4 backdrop-blur-sm"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E5DDD0] bg-[#FBF8F3] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E5DDD0] bg-[#FBF8F3] px-5 py-4">
          <h2 className="font-display text-xl font-semibold text-[#1E1B18]">
            Edit Birthday Wish
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close wish editor"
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-author-name"
                className="block text-sm font-medium text-[#1E1B18]"
              >
                Name <span className="text-[#B45344]">*</span>
              </label>
              <input
                id="edit-author-name"
                type="text"
                required
                maxLength={80}
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#1E1B18] focus:border-[#B45344] focus:outline-none focus:ring-2 focus:ring-[#B45344]/20"
              />
            </div>

            <div>
              <label
                htmlFor="edit-relationship"
                className="block text-sm font-medium text-[#1E1B18]"
              >
                Relationship / City
              </label>
              <input
                id="edit-relationship"
                type="text"
                maxLength={80}
                placeholder="e.g., Sister · Lagos"
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#1E1B18] focus:border-[#B45344] focus:outline-none focus:ring-2 focus:ring-[#B45344]/20"
              />
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="edit-message-body"
                className="block text-sm font-medium text-[#1E1B18]"
              >
                Birthday Message <span className="text-[#B45344]">*</span>
              </label>
              <span
                className={`text-xs tabular-nums ${
                  remainingChars <= 50
                    ? 'font-medium text-[#974235]'
                    : 'text-[#6E655D]'
                }`}
              >
                {body.length} / {MAX_MESSAGE_LENGTH}
              </span>
            </div>
            <textarea
              id="edit-message-body"
              rows={5}
              required
              maxLength={MAX_MESSAGE_LENGTH}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="mt-1.5 block w-full resize-y rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-3 text-sm leading-relaxed text-[#1E1B18] focus:border-[#B45344] focus:outline-none focus:ring-2 focus:ring-[#B45344]/20"
            />
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-4 py-2.5 text-sm text-[#1E1B18]">
            <input
              type="checkbox"
              checked={isApproved}
              onChange={(e) => setIsApproved(e.target.checked)}
              className="h-4 w-4 accent-[#B45344]"
            />
            <span>Visible on the public Birthday Message Wall</span>
          </label>

          <div>
            <span className="block text-sm font-medium text-[#1E1B18]">
              Photo{' '}
              <span className="text-xs font-normal text-[#6E655D]">
                (Optional · Max 15 MB)
              </span>
            </span>

            {previewUrl ? (
              <div className="mt-2 space-y-2">
                <div className="overflow-hidden rounded-xl border border-[#E5DDD0] bg-[#F3EDE3]">
                  <img
                    src={previewUrl}
                    alt="Wish photo preview"
                    referrerPolicy="no-referrer"
                    className="max-h-52 w-full object-cover"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="edit-wish-photo"
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1E1B18] transition-colors hover:border-[#B45344]/50 hover:bg-[#F3EDE3]/60"
                  >
                    <ImagePlus
                      className="h-3.5 w-3.5 text-[#B45344]"
                      aria-hidden="true"
                    />
                    <span>Replace Photo</span>
                    <input
                      ref={fileInputRef}
                      id="edit-wish-photo"
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoChange}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#6E655D] transition-colors hover:border-[#B45344]/40 hover:text-[#974235] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove Photo</span>
                  </button>
                </div>
              </div>
            ) : (
              <label
                htmlFor="edit-wish-photo"
                className="mt-1.5 flex min-h-[64px] cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-[#D5C9B8] bg-[#FFFFFF] px-4 py-3 text-sm text-[#6E655D] transition-colors hover:border-[#B45344] hover:bg-[#F3EDE3]/50"
              >
                <ImagePlus
                  className="h-4 w-4 text-[#B45344]"
                  aria-hidden="true"
                />
                <span>Add a photo to this wish</span>
                <input
                  ref={fileInputRef}
                  id="edit-wish-photo"
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5DDD0] pt-4">
            {confirmingDelete ? (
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
                <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
