import {useEffect, useRef, useState} from 'react';
import {triggerCelebrationConfetti} from '@/src/lib/confetti';

interface TimeRemaining {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isBirthdayArrived: boolean;
}

// Target date: 23 December, 2026 at midnight local time
const TARGET_BIRTHDAY = new Date(2026, 11, 23, 0, 0, 0).getTime();

function calculateTimeRemaining(): TimeRemaining {
  const now = Date.now();
  const diff = TARGET_BIRTHDAY - now;

  if (diff <= 0) {
    return {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isBirthdayArrived: true,
    };
  }

  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    days,
    hours,
    minutes,
    seconds,
    isBirthdayArrived: false,
  };
}

function padTwo(value: number): string {
  return String(value).padStart(2, '0');
}

export function Countdown() {
  const [timeLeft, setTimeLeft] = useState<TimeRemaining>(() =>
    calculateTimeRemaining(),
  );
  const hasCelebratedRef = useRef(false);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setTimeLeft(calculateTimeRemaining());
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (timeLeft.isBirthdayArrived && !hasCelebratedRef.current) {
      hasCelebratedRef.current = true;
      triggerCelebrationConfetti();
    }
  }, [timeLeft.isBirthdayArrived]);

  if (timeLeft.isBirthdayArrived) {
    return (
      <div className="rounded-2xl border border-[#E5D4AA] bg-[#F3EDE3]/80 px-6 py-7 text-center sm:px-10">
        <p className="text-xs font-medium tracking-wide text-[#974235]">
          23 December, 2026
        </p>
        <p className="font-display mt-2 text-3xl font-semibold text-[#1E1B18] sm:text-4xl">
          Happy Birthday, Mom!
        </p>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-[#6E655D]">
          Today we celebrate Favour Bassey—her warmth, wisdom, and a lifetime of
          love shared across every generation.
        </p>
      </div>
    );
  }

  const units = [
    {label: 'Days', value: String(timeLeft.days)},
    {label: 'Hours', value: padTwo(timeLeft.hours)},
    {label: 'Minutes', value: padTwo(timeLeft.minutes)},
    {label: 'Seconds', value: padTwo(timeLeft.seconds)},
  ];

  return (
    <div
      aria-label="Countdown to Favour Bassey's birthday on 23 December 2026"
      className="rounded-2xl border border-[#E5DDD0] bg-[#FFFFFF]/80 px-5 py-6 sm:px-8 sm:py-7"
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-medium text-[#974235]">
            Counting down to 23 December, 2026
          </p>
          <p className="font-display mt-1 text-xl font-medium text-[#1E1B18] sm:text-2xl">
            Every day brings us closer to celebrating Mom
          </p>
        </div>

        <div className="grid grid-cols-4 divide-x divide-[#E5DDD0] rounded-xl border border-[#E5DDD0] bg-[#FBF8F3]">
          {units.map((unit) => (
            <div
              key={unit.label}
              className="px-2.5 py-3 text-center sm:px-5 sm:py-3.5"
            >
              <span className="font-display block text-2xl font-semibold tracking-tight text-[#1E1B18] tabular-nums sm:text-3xl">
                {unit.value}
              </span>
              <span className="mt-1 block text-xs font-medium text-[#6E655D]">
                {unit.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
