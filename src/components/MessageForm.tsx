import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type RefObject,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Send,
  Trash2,
} from 'lucide-react';
import {triggerCelebrationConfetti} from '@/src/lib/confetti';
import {submitPublicMessage} from '@/src/lib/api';
import type {BirthdayMessage} from '@/src/types/guestbook';

interface MessageFormProps {
  nameInputRef?: RefObject<HTMLInputElement | null>;
  onMessageSubmitted?: (message?: BirthdayMessage) => void;
}

const MAX_MESSAGE_LENGTH = 800;
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

export function MessageForm({
  nameInputRef,
  onMessageSubmitted,
}: MessageFormProps) {
  const [authorName, setAuthorName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [body, setBody] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
    };
  }, [photoPreviewUrl]);

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setFormError('Please select a valid image file (JPG, PNG, or WebP).');
      event.target.value = '';
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setFormError(
        'That photo exceeds the 15 MB limit. Please choose a smaller image.',
      );
      event.target.value = '';
      return;
    }

    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }

    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
  };

  const clearPhoto = () => {
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const resetForm = () => {
    setAuthorName('');
    setRelationship('');
    setBody('');
    setHoneypot('');
    setFormError(null);
    clearPhoto();
    setIsSubmitted(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    // Honeypot spam protection: silently pretend success without persisting
    if (honeypot.trim().length > 0) {
      setIsSubmitted(true);
      return;
    }

    if (!authorName.trim()) {
      setFormError('Please enter your name so Mom knows who the wish is from.');
      return;
    }

    if (!body.trim()) {
      setFormError('Please write a birthday message before submitting.');
      return;
    }

    if (body.length > MAX_MESSAGE_LENGTH) {
      setFormError(
        `Please shorten your message to ${MAX_MESSAGE_LENGTH} characters or fewer.`,
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await submitPublicMessage({
        author_name: authorName,
        relationship,
        body,
        company_website: honeypot,
        photoFile,
      });

      if (!result.success) {
        setFormError(result.error || 'Could not send your message right now.');
        return;
      }

      setIsSubmitted(true);
      onMessageSubmitted?.(result.message);
      triggerCelebrationConfetti();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while sending your wish.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const remainingChars = MAX_MESSAGE_LENGTH - body.length;

  return (
    <section
      id="leave-message"
      className="mx-auto max-w-6xl border-t border-[#E5DDD0] px-4 py-12 sm:px-6 lg:px-8 lg:py-16"
    >
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
        {/* Left Context Column */}
        <div className="lg:col-span-5">
          <p className="text-xs font-medium text-[#974235]">
            Sign the Guestbook
          </p>
          <h2 className="font-display mt-1.5 text-3xl font-semibold tracking-tight text-[#1E1B18] sm:text-4xl">
            Leave a Birthday Wish for Mom
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-[#6E655D] sm:text-base">
            Whether it is a favorite memory, a blessing, or a short hello from
            afar, your note will become part of a permanent birthday keepsake
            for Favour Bassey.
          </p>

          <div className="mt-6 space-y-3 border-t border-[#E5DDD0] pt-5 text-sm text-[#6E655D]">
            <p>
              <strong className="font-medium text-[#1E1B18]">
                Include a photo:
              </strong>{' '}
              Optionally attach a family picture or throwback snapshot (up to
              15 MB).
            </p>
            <p>
              <strong className="font-medium text-[#1E1B18]">
                Live right away:
              </strong>{' '}
              Your wish appears immediately on the birthday message wall as soon
              as you send it.
            </p>
          </div>
        </div>

        {/* Right Form Card */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-[#E5DDD0] bg-[#FFFFFF] p-5 sm:p-8">
            {isSubmitted ? (
              <div className="py-6 text-center animate-gentle-rise">
                <CheckCircle2
                  className="mx-auto h-11 w-11 text-[#B45344]"
                  aria-hidden="true"
                />
                <h3 className="font-display mt-4 text-2xl font-semibold text-[#1E1B18]">
                  Thank You for Celebrating Mom
                </h3>
                <p className="mx-auto mt-2.5 max-w-md text-sm leading-relaxed text-[#6E655D]">
                  Your birthday wish for Favour Bassey is now live on the
                  message wall.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <a
                    href="#wishes"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#B45344] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#974235] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B45344]"
                  >
                    View on Message Wall
                  </a>
                  <button
                    type="button"
                    onClick={resetForm}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-5 py-2.5 text-sm font-medium text-[#1E1B18] transition-colors hover:border-[#B9913F] hover:bg-[#F3EDE3] focus-visible:outline-2 focus-visible:outline-[#B45344] cursor-pointer"
                  >
                    Write Another Wish
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                {/* Hidden Honeypot Field for Basic Spam Protection */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden opacity-0"
                >
                  <label htmlFor="guestbook-website">
                    Leave this field empty
                  </label>
                  <input
                    id="guestbook-website"
                    name="company_website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-[#B45344]/35 bg-[#B45344]/8 px-4 py-3 text-sm text-[#974235]"
                  >
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="author_name"
                      className="block text-sm font-medium text-[#1E1B18]"
                    >
                      Your Name <span className="text-[#B45344]">*</span>
                    </label>
                    <input
                      ref={nameInputRef}
                      id="author_name"
                      name="author_name"
                      type="text"
                      required
                      maxLength={80}
                      placeholder="e.g., Iniobong Bassey"
                      value={authorName}
                      onChange={(e) => setAuthorName(e.target.value)}
                      className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-3.5 py-2.5 text-sm text-[#1E1B18] placeholder:text-[#6E655D]/60 focus:border-[#B45344] focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#B45344]/20"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="relationship"
                      className="block text-sm font-medium text-[#1E1B18]"
                    >
                      Relationship / City{' '}
                      <span className="text-xs font-normal text-[#6E655D]">
                        (Optional)
                      </span>
                    </label>
                    <input
                      id="relationship"
                      name="relationship"
                      type="text"
                      maxLength={80}
                      placeholder="e.g., Sister · Lagos"
                      value={relationship}
                      onChange={(e) => setRelationship(e.target.value)}
                      className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-3.5 py-2.5 text-sm text-[#1E1B18] placeholder:text-[#6E655D]/60 focus:border-[#B45344] focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#B45344]/20"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <label
                      htmlFor="message_body"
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
                    id="message_body"
                    name="body"
                    required
                    rows={5}
                    maxLength={MAX_MESSAGE_LENGTH}
                    placeholder="Share a memory, prayer, or birthday wish for Mom..."
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    className="mt-1.5 block w-full resize-y rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-3.5 py-3 text-sm leading-relaxed text-[#1E1B18] placeholder:text-[#6E655D]/60 focus:border-[#B45344] focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#B45344]/20"
                  />
                </div>

                {/* Optional Photo Upload */}
                <div>
                  <span className="block text-sm font-medium text-[#1E1B18]">
                    Add a Photo{' '}
                    <span className="text-xs font-normal text-[#6E655D]">
                      (Optional · Max 15 MB)
                    </span>
                  </span>

                  {!photoPreviewUrl ? (
                    <label
                      htmlFor="wish_photo"
                      className="mt-1.5 flex min-h-[76px] cursor-pointer items-center justify-center gap-3 rounded-xl border border-dashed border-[#D5C9B8] bg-[#FBF8F3] px-4 py-4 text-center transition-colors hover:border-[#B45344] hover:bg-[#F3EDE3]/50"
                    >
                      <ImagePlus
                        className="h-5 w-5 shrink-0 text-[#B45344]"
                        aria-hidden="true"
                      />
                      <span className="text-sm text-[#6E655D]">
                        Tap to choose a photo from your device
                      </span>
                      <input
                        ref={fileInputRef}
                        id="wish_photo"
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoChange}
                        className="sr-only"
                      />
                    </label>
                  ) : (
                    <div className="mt-2 flex items-center justify-between gap-4 rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] p-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <img
                          src={photoPreviewUrl}
                          alt="Selected photo preview"
                          className="h-16 w-16 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#1E1B18]">
                            {photoFile?.name}
                          </p>
                          <p className="text-xs text-[#6E655D] tabular-nums">
                            {photoFile
                              ? `${(photoFile.size / (1024 * 1024)).toFixed(2)} MB`
                              : ''}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={clearPhoto}
                        aria-label="Remove selected photo"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] text-[#6E655D] transition-colors hover:border-[#B45344]/40 hover:text-[#974235] shrink-0 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#B45344] px-6 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#974235] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B45344] disabled:cursor-not-allowed disabled:opacity-65 cursor-pointer sm:w-auto"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {isSubmitting
                        ? 'Sending Birthday Wish...'
                        : 'Send Birthday Wish'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
