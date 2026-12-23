import confetti from 'canvas-confetti';

const CELEBRATION_COLORS = [
  '#B45344', // muted terracotta
  '#B9913F', // warm antique gold
  '#D4887B', // muted rose
  '#E5D4AA', // champagne gold
  '#FBF8F3', // soft cream
];

export function triggerCelebrationConfetti(): void {
  if (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  confetti({
    particleCount: 65,
    spread: 68,
    origin: {y: 0.65},
    colors: CELEBRATION_COLORS,
    disableForReducedMotion: true,
  });

  setTimeout(() => {
    confetti({
      particleCount: 35,
      angle: 60,
      spread: 50,
      origin: {x: 0.15, y: 0.7},
      colors: CELEBRATION_COLORS,
      disableForReducedMotion: true,
    });
    confetti({
      particleCount: 35,
      angle: 120,
      spread: 50,
      origin: {x: 0.85, y: 0.7},
      colors: CELEBRATION_COLORS,
      disableForReducedMotion: true,
    });
  }, 180);
}
