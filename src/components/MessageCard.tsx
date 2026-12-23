import {useEffect, useState} from 'react';
import {Heart, ImageIcon} from 'lucide-react';
import type {BirthdayMessage} from '@/src/types/guestbook';

interface MessageCardProps {
  message: BirthdayMessage;
  index: number;
  onPhotoClick?: (photoUrl: string, authorName: string) => void;
}

const HEARTS_STORAGE_KEY = 'favour_bassey_guestbook_hearts_v1';

function readStoredHearts(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(HEARTS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function writeStoredHeart(messageId: string, liked: boolean): void {
  try {
    const current = readStoredHearts();
    current[messageId] = liked;
    window.localStorage.setItem(HEARTS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function formatMessageDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function MessageCard({message, index, onPhotoClick}: MessageCardProps) {
  const [hasLiked, setHasLiked] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    const stored = readStoredHearts();
    if (stored[message.id]) {
      setHasLiked(true);
    }
  }, [message.id]);

  useEffect(() => {
    setPhotoFailed(false);
  }, [message.photo_url]);

  const baseCount = message.initial_hearts ?? 0;
  const displayCount = baseCount + (hasLiked ? 1 : 0);

  const toggleHeart = () => {
    const nextState = !hasLiked;
    setHasLiked(nextState);
    writeStoredHeart(message.id, nextState);
  };

  const formattedDate = formatMessageDate(message.created_at);
  const delayMs = Math.min(index * 45, 270);

  return (
    <article
      style={{animationDelay: `${delayMs}ms`}}
      className="animate-gentle-rise mb-6 break-inside-avoid rounded-2xl border border-[#E5DDD0] bg-[#FFFFFF] p-5 sm:p-6"
    >
      {message.photo_url && (
        <div className="mb-4 overflow-hidden rounded-xl border border-[#E5DDD0]/70 bg-[#F3EDE3]">
          {!photoFailed ? (
            <button
              type="button"
              onClick={() =>
                onPhotoClick?.(message.photo_url!, message.author_name)
              }
              aria-label={`View photo shared by ${message.author_name}`}
              className="block w-full cursor-pointer overflow-hidden focus-visible:outline-2 focus-visible:outline-[#B45344]"
            >
              <img
                src={message.photo_url}
                alt={`Birthday photo shared by ${message.author_name}`}
                referrerPolicy="no-referrer"
                onError={() => setPhotoFailed(true)}
                className="max-h-64 w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
              />
            </button>
          ) : (
            <div className="flex h-36 flex-col items-center justify-center bg-gradient-to-br from-[#F3EDE3] to-[#E5D4AA]/30 px-4 text-center">
              <ImageIcon
                className="h-6 w-6 text-[#B45344]"
                aria-hidden="true"
              />
              <span className="mt-1.5 text-xs text-[#6E655D]">
                Shared memory from {message.author_name}
              </span>
            </div>
          )}
        </div>
      )}

      <p className="text-[15px] leading-[1.65] whitespace-pre-line text-[#1E1B18]">
        {message.body}
      </p>

      <footer className="mt-5 flex items-center justify-between gap-3 border-t border-[#E5DDD0]/80 pt-4">
        <div className="min-w-0">
          <h3 className="font-display truncate text-base font-semibold text-[#1E1B18]">
            {message.author_name}
          </h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#6E655D]">
            {message.relationship && (
              <>
                <span className="truncate">{message.relationship}</span>
                {formattedDate && <span aria-hidden="true">·</span>}
              </>
            )}
            {formattedDate && <span>{formattedDate}</span>}
          </div>
        </div>

        <button
          type="button"
          onClick={toggleHeart}
          aria-pressed={hasLiked}
          aria-label={
            hasLiked
              ? `Remove heart from ${message.author_name}'s message`
              : `Send heart to ${message.author_name}'s message`
          }
          className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B45344] shrink-0 cursor-pointer ${
            hasLiked
              ? 'border-[#B45344]/40 bg-[#B45344]/10 text-[#974235]'
              : 'border-[#E5DDD0] bg-[#FBF8F3] text-[#6E655D] hover:border-[#B45344]/30 hover:text-[#1E1B18]'
          }`}
        >
          <Heart
            className={`h-4 w-4 transition-transform duration-150 ${
              hasLiked ? 'scale-110 fill-[#B45344] text-[#B45344]' : ''
            }`}
            aria-hidden="true"
          />
          {displayCount > 0 && (
            <span className="tabular-nums">{displayCount}</span>
          )}
        </button>
      </footer>
    </article>
  );
}
