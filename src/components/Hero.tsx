import {useEffect, useState} from 'react';
import {ArrowDown, HeartHandshake} from 'lucide-react';
import {Countdown} from '@/src/components/Countdown';

interface HeroProps {
  portraitUrl: string;
  messageCount: number;
  onLeaveMessageClick: () => void;
}

export function Hero({
  portraitUrl,
  messageCount,
  onLeaveMessageClick,
}: HeroProps) {
  const [portraitFailed, setPortraitFailed] = useState(false);

  useEffect(() => {
    setPortraitFailed(false);
  }, [portraitUrl]);

  return (
    <section
      id="celebration"
      className="mx-auto max-w-6xl px-4 pt-8 pb-12 sm:px-6 lg:px-8 lg:pt-14 lg:pb-16"
    >
      <div className="grid items-stretch gap-8 lg:grid-cols-12 lg:gap-12">
        {/* Left Column: Editorial Tribute & Primary CTA */}
        <div className="flex flex-col justify-center lg:col-span-7 animate-gentle-rise">
          <p className="text-sm font-medium text-[#974235]">
            Birthday Guestbook <span aria-hidden="true">·</span> 23 December, 2026
          </p>

          <h1 className="font-display mt-4 text-4xl leading-[1.12] font-semibold tracking-tight text-[#1E1B18] text-balance sm:text-5xl lg:text-[3.5rem]">
            Celebrating the Grace &amp; Warmth of{' '}
            <span className="italic font-medium text-[#B45344]">
              Favour Bassey
            </span>
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#6E655D] sm:text-lg">
            For the woman whose open door, steady prayers, and unforgettable
            laughter have shaped our family across continents. Share a favorite
            memory, upload a photograph, and leave a birthday note Mom can
            treasure forever.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onLeaveMessageClick}
              className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-[#B45344] px-6 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#974235] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B45344] active:scale-[0.99] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Leave a Birthday Message</span>
              <ArrowDown className="h-4 w-4" aria-hidden="true" />
            </button>

            <a
              href="#wishes"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-5 py-3 text-sm font-medium text-[#1E1B18] transition-colors duration-150 hover:border-[#B9913F] hover:bg-[#F3EDE3]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B45344] whitespace-nowrap shrink-0"
            >
              Read {messageCount} Wishes
            </a>
          </div>
        </div>

        {/* Right Column: Featured Portrait Frame (read-only for visitors) */}
        <div className="lg:col-span-5 animate-gentle-rise">
          <div className="relative h-full min-h-[340px] overflow-hidden rounded-2xl border border-[#E5DDD0] bg-[#F3EDE3] sm:min-h-[420px]">
            {!portraitFailed ? (
              <img
                src={portraitUrl}
                alt="Warm portrait of Favour Bassey smiling in soft golden window light"
                referrerPolicy="no-referrer"
                onError={() => setPortraitFailed(true)}
                className="h-full w-full object-cover object-top"
              />
            ) : (
              <div className="flex h-full min-h-[340px] flex-col items-center justify-center bg-gradient-to-br from-[#F3EDE3] via-[#FBF8F3] to-[#E5D4AA]/40 p-8 text-center">
                <HeartHandshake
                  className="h-10 w-10 text-[#B45344]"
                  aria-hidden="true"
                />
                <p className="font-display mt-4 text-2xl font-medium text-[#1E1B18]">
                  Favour Bassey
                </p>
                <p className="mt-1 text-sm text-[#6E655D]">
                  Beloved Mother, Sister &amp; Friend
                </p>
              </div>
            )}

            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-5 pt-12 pb-5"
              aria-hidden="true"
            >
              <p className="font-display text-lg font-medium text-white">
                Mom · Favour Bassey
              </p>
              <p className="text-xs text-white/85">
                Forever grateful for your love and guidance
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Full-Width Countdown Row Below Split */}
      <div className="mt-8 lg:mt-10">
        <Countdown />
      </div>
    </section>
  );
}
