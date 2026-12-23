import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {AlertCircle, ImagePlus, RotateCcw, Save, X} from 'lucide-react';
import {adminUpdatePortrait} from '@/src/lib/api';
import {MAX_IMAGE_BYTES} from '@/src/lib/storage';

interface EditPortraitModalProps {
  token: string;
  currentUrl: string;
  isCustom: boolean;
  onSaved: (nextUrl: string) => void;
  onUnauthorized: () => void;
  onClose: () => void;
}

export function EditPortraitModal({
  token,
  currentUrl,
  isCustom,
  onSaved,
  onUnauthorized,
  onClose,
}: EditPortraitModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>(currentUrl);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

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
      if (previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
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

    if (previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }

    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!selectedFile) {
      onClose();
      return;
    }

    setIsSaving(true);
    try {
      const result = await adminUpdatePortrait(token, {photoFile: selectedFile});
      if (result.status === 401) {
        onUnauthorized();
        return;
      }
      if (!result.heroPortraitUrl) {
        setError(result.error || 'Could not update the portrait photo.');
        return;
      }
      onSaved(result.heroPortraitUrl);
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    setError(null);
    setIsSaving(true);
    try {
      const result = await adminUpdatePortrait(token, {reset: true});
      if (result.status === 401) {
        onUnauthorized();
        return;
      }
      if (!result.heroPortraitUrl) {
        setError(result.error || 'Could not reset portrait.');
        return;
      }
      onSaved(result.heroPortraitUrl);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit featured portrait photo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B18]/75 p-4 backdrop-blur-sm"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E5DDD0] bg-[#FBF8F3] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5DDD0] px-5 py-4">
          <h2 className="font-display text-xl font-semibold text-[#1E1B18]">
            Edit Featured Portrait
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close portrait editor"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] text-[#1E1B18] transition-colors hover:bg-[#F3EDE3] cursor-pointer disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-6">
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

          <div className="overflow-hidden rounded-xl border border-[#E5DDD0] bg-[#F3EDE3]">
            <img
              src={previewUrl}
              alt="Featured portrait preview"
              referrerPolicy="no-referrer"
              className="aspect-[3/4] max-h-72 w-full object-cover object-top"
            />
          </div>

          <label
            htmlFor="hero-portrait-upload"
            className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-[#D5C9B8] bg-[#FFFFFF] px-4 py-3 text-sm font-medium text-[#1E1B18] transition-colors hover:border-[#B45344] hover:bg-[#F3EDE3]/50"
          >
            <ImagePlus className="h-4 w-4 text-[#B45344]" aria-hidden="true" />
            <span>
              {selectedFile ? 'Choose a Different Photo' : 'Upload New Photo'}
            </span>
            <input
              ref={fileInputRef}
              id="hero-portrait-upload"
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>

          <p className="text-center text-xs text-[#6E655D]">
            JPG, PNG, or WebP · Max 15 MB
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5DDD0] pt-4">
            {isCustom ? (
              <button
                type="button"
                onClick={handleReset}
                disabled={isSaving}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#6E655D] transition-colors hover:border-[#B45344]/40 hover:text-[#974235] cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset Default</span>
              </button>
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
                disabled={isSaving || !selectedFile}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#B45344] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#974235] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{isSaving ? 'Saving...' : 'Save Photo'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
