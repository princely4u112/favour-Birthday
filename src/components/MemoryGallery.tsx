import {useCallback, useEffect, useState} from 'react';
import {ChevronLeft, ChevronRight, Expand, ImageIcon, X} from 'lucide-react';
import type {MemoryPhoto} from '@/src/types/guestbook';

interface MemoryGalleryProps {
  memories: MemoryPhoto[];
}

export function MemoryGallery({memories}: MemoryGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setFailedImages({});
  }, [memories]);

  const activeMemory =
    selectedIndex !== null ? memories[selectedIndex] ?? null : null;

  const closeLightbox = useCallback(() => {
    setSelectedIndex(null);
  }, []);

  const showPrevious = useCallback(() => {
    setSelectedIndex((prev) => {
      if (prev === null || memories.length === 0) return null;
      return (prev - 1 + memories.length) % memories.length;
    });
  }, [memories.length]);

  const showNext = useCallback(() => {
    setSelectedIndex((prev) => {
      if (prev === null || memories.length === 0) return null;
      return (prev + 1) % memories.length;
    });
  }, [memories.length]);

  useEffect(() => {
    if (selectedIndex === null) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeLightbox();
      } else if (event.key === 'ArrowLeft') {
        showPrevious();
      } else if (event.key === 'ArrowRight') {
        showNext();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIndex, closeLightbox, showPrevious, showNext]);

  const markFailed = (id: string) => {
    setFailedImages((prev) => ({...prev, [id]: true}));
  };

  return (
    <section
      id="memories"
      className="mx-auto max-w-6xl border-t border-[#E5DDD0] px-4 py-12 sm:px-6 lg:px-8 lg:py-16"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#974235]">
            Family Archive <span aria-hidden="true">·</span> Cherished Moments
          </p>
          <h2 className="font-display mt-1.5 text-3xl font-semibold tracking-tight text-[#1E1B18] sm:text-4xl">
            Memory Gallery
          </h2>
        </div>
        <p className="max-w-md text-sm leading-relaxed text-[#6E655D]">
          Snapshots from Sunday tables, quiet garden mornings, and milestones
          shared together. Tap any photograph to view it up close.
        </p>
      </div>

      {/* Empty State */}
      {memories.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#E5DDD0] bg-[#FFFFFF] px-6 py-12 text-center">
          <ImageIcon
            className="mx-auto h-8 w-8 text-[#B45344]"
            aria-hidden="true"
          />
          <h3 className="font-display mt-3 text-xl font-semibold text-[#1E1B18]">
            No gallery photos yet
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#6E655D]">
            Cherished family moments will appear here once added.
          </p>
        </div>
      ) : (
        /* Responsive Curated Grid (read-only for visitors) */
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {memories.map((memory, index) => {
          const isFeatured = index === 0;
          const isFailed = failedImages[memory.id];

          return (
            <button
              key={memory.id}
              type="button"
              onClick={() => setSelectedIndex(index)}
              className={`group relative flex flex-col overflow-hidden rounded-2xl border border-[#E5DDD0] bg-[#FFFFFF] text-left transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B45344] cursor-pointer ${
                isFeatured ? 'sm:col-span-2 lg:col-span-2' : ''
              }`}
            >
              <div
                className={`relative w-full overflow-hidden bg-[#F3EDE3] ${
                  isFeatured ? 'aspect-[16/9] sm:aspect-[16/10]' : 'aspect-[4/3]'
                }`}
              >
                {!isFailed ? (
                  <img
                    src={memory.image_url}
                    alt={`${memory.title} — ${memory.location}`}
                    referrerPolicy="no-referrer"
                    onError={() => markFailed(memory.id)}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#F3EDE3] to-[#E5D4AA]/30 p-6 text-center">
                    <ImageIcon
                      className="h-8 w-8 text-[#B45344]"
                      aria-hidden="true"
                    />
                    <span className="font-display mt-2 text-base font-medium text-[#1E1B18]">
                      {memory.title}
                    </span>
                  </div>
                )}

                <span
                  className="absolute right-3 bottom-3 inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-[#1E1B18]/70 px-2.5 py-1.5 text-xs font-medium text-white opacity-90 backdrop-blur-xs transition-opacity group-hover:opacity-100"
                  aria-hidden="true"
                >
                  <Expand className="h-3.5 w-3.5" />
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#6E655D]">
                    <span>{memory.year}</span>
                    <span aria-hidden="true">·</span>
                    <span>{memory.location}</span>
                  </div>
                  <h3 className="font-display mt-1.5 text-lg font-semibold text-[#1E1B18]">
                    {memory.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#6E655D]">
                    {memory.caption}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>
      )}

      {/* Lightbox Modal */}
      {activeMemory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeMemory.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B18]/85 p-4 backdrop-blur-sm"
          onClick={closeLightbox}
        >
          <div
            className="relative w-full max-w-4xl overflow-hidden rounded-2xl border border-[#E5DDD0]/25 bg-[#FBF8F3] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5DDD0] px-4 py-3 sm:px-6">
              <div className="min-w-0 pr-4">
                <p className="truncate text-xs text-[#6E655D]">
                  {activeMemory.year} <span aria-hidden="true">·</span>{' '}
                  {activeMemory.location}
                </p>
                <h3 className="font-display truncate text-lg font-semibold text-[#1E1B18]">
                  {activeMemory.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeLightbox}
                aria-label="Close memory viewer"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] text-[#1E1B18] transition-colors hover:bg-[#F3EDE3] focus-visible:outline-2 focus-visible:outline-[#B45344] shrink-0 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="relative bg-[#1E1B18]">
              {!failedImages[activeMemory.id] ? (
                <img
                  src={activeMemory.image_url}
                  alt={activeMemory.title}
                  referrerPolicy="no-referrer"
                  className="mx-auto max-h-[65vh] w-full object-contain"
                />
              ) : (
                <div className="flex h-64 items-center justify-center text-white/80">
                  {activeMemory.title}
                </div>
              )}

              {memories.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={showPrevious}
                    aria-label="Previous memory"
                    className="absolute top-1/2 left-3 inline-flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-full bg-[#1E1B18]/75 text-white transition-colors hover:bg-[#1E1B18] focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={showNext}
                    aria-label="Next memory"
                    className="absolute top-1/2 right-3 inline-flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-full bg-[#1E1B18]/75 text-white transition-colors hover:bg-[#1E1B18] focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>

            <div className="px-5 py-4 sm:px-6">
              <p className="text-sm leading-relaxed text-[#6E655D]">
                {activeMemory.caption}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
