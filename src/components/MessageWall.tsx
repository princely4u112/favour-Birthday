import {useEffect, useState} from 'react';
import {AlertCircle, MessageSquareHeart, RefreshCw, X} from 'lucide-react';
import {MessageCard} from '@/src/components/MessageCard';
import type {BirthdayMessage} from '@/src/types/guestbook';

interface MessageWallProps {
  messages: BirthdayMessage[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function MessageWall({
  messages,
  isLoading,
  error,
  onRetry,
}: MessageWallProps) {
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    author: string;
  } | null>(null);

  useEffect(() => {
    if (!lightboxPhoto) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxPhoto(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxPhoto]);

  return (
    <section
      id="wishes"
      className="mx-auto max-w-6xl border-t border-[#E5DDD0] px-4 py-12 sm:px-6 lg:px-8 lg:py-16"
    >
      <div>
        <p className="text-xs font-medium text-[#974235]">
          Family &amp; Friends <span aria-hidden="true">·</span>{' '}
          <span className="tabular-nums">{messages.length}</span>{' '}
          {messages.length === 1 ? 'Approved Wish' : 'Approved Wishes'}
        </p>
        <h2 className="font-display mt-1.5 text-3xl font-semibold tracking-tight text-[#1E1B18] sm:text-4xl">
          Birthday Message Wall
        </h2>
      </div>

      {/* Loading State */}
      {isLoading && (
        <div
          aria-live="polite"
          className="mt-8 columns-1 gap-6 md:columns-2 lg:columns-3"
        >
          {[1, 2, 3, 4, 5, 6].map((item) => (
            <div
              key={item}
              className="mb-6 break-inside-avoid rounded-2xl border border-[#E5DDD0] bg-[#FFFFFF] p-6"
            >
              <div className="h-4 w-3/4 animate-pulse rounded bg-[#F3EDE3]" />
              <div className="mt-3 h-4 w-full animate-pulse rounded bg-[#F3EDE3]" />
              <div className="mt-2 h-4 w-5/6 animate-pulse rounded bg-[#F3EDE3]" />
              <div className="mt-6 h-3 w-1/3 animate-pulse rounded bg-[#F3EDE3]" />
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {!isLoading && error && (
        <div
          role="alert"
          className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#B45344]/30 bg-[#FFFFFF] p-6 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-[#B45344]"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-semibold text-[#1E1B18]">
                Could not load birthday wishes
              </p>
              <p className="mt-1 text-sm text-[#6E655D]">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-4 py-2 text-xs font-medium text-[#1E1B18] hover:bg-[#F3EDE3] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Try Again</span>
          </button>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && messages.length === 0 && (
        <div className="mt-8 rounded-2xl border border-[#E5DDD0] bg-[#FFFFFF] px-6 py-12 text-center">
          <MessageSquareHeart
            className="mx-auto h-8 w-8 text-[#B45344]"
            aria-hidden="true"
          />
          <h3 className="font-display mt-3 text-xl font-semibold text-[#1E1B18]">
            The guestbook is ready for the first wish
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#6E655D]">
            Be the first family member or friend to leave a note celebrating
            Favour Bassey.
          </p>
        </div>
      )}

      {/* Responsive Masonry Wall */}
      {!isLoading && !error && messages.length > 0 && (
        <div className="mt-8 columns-1 gap-6 md:columns-2 lg:columns-3">
          {messages.map((msg, index) => (
            <MessageCard
              key={msg.id}
              message={msg}
              index={index}
              onPhotoClick={(url, author) => setLightboxPhoto({url, author})}
            />
          ))}
        </div>
      )}

      {/* Message Photo Lightbox */}
      {lightboxPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Photo shared by ${lightboxPhoto.author}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B18]/85 p-4 backdrop-blur-sm"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-[#E5DDD0]/25 bg-[#FBF8F3] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5DDD0] px-5 py-3">
              <p className="font-display text-base font-semibold text-[#1E1B18]">
                Shared by {lightboxPhoto.author}
              </p>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                aria-label="Close photo preview"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] text-[#1E1B18] hover:bg-[#F3EDE3] cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="bg-[#1E1B18]">
              <img
                src={lightboxPhoto.url}
                alt={`Memory shared by ${lightboxPhoto.author}`}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[72vh] w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
