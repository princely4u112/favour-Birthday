import {useCallback, useEffect, useRef, useState} from 'react';
import {AdminPanel} from '@/src/components/AdminPanel';
import {Hero} from '@/src/components/Hero';
import {MemoryGallery} from '@/src/components/MemoryGallery';
import {MessageForm} from '@/src/components/MessageForm';
import {MessageWall} from '@/src/components/MessageWall';
import {fetchPublicContent} from '@/src/lib/api';
import type {BirthdayMessage, MemoryPhoto} from '@/src/types/guestbook';

const DEFAULT_HERO_PORTRAIT_URL =
  '/src/assets/images/hero_favour_portrait_1797580812082.jpg';

function isAdminLocation(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.pathname === '/admin' ||
    window.location.pathname === '/admin/' ||
    window.location.hash === '#admin'
  );
}

export default function App() {
  const [showAdmin, setShowAdmin] = useState<boolean>(() => isAdminLocation());
  // Admin session token lives strictly in React memory (never persisted in localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [heroPortraitUrl, setHeroPortraitUrl] = useState<string>(
    DEFAULT_HERO_PORTRAIT_URL,
  );
  const [memories, setMemories] = useState<MemoryPhoto[]>([]);
  const [messages, setMessages] = useState<BirthdayMessage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const secretTapCountRef = useRef(0);
  const secretTapTimerRef = useRef<number | null>(null);

  const loadPublicContent = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const content = await fetchPublicContent();
      setHeroPortraitUrl(content.heroPortraitUrl);
      setMemories(content.memories);
      setMessages(content.messages);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to fetch birthday wishes right now.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPublicContent();
  }, [loadPublicContent]);

  const openHiddenAdmin = useCallback(() => {
    window.history.pushState(null, '', '#admin');
    setShowAdmin(true);
  }, []);

  const exitHiddenAdmin = useCallback(() => {
    if (
      window.location.pathname === '/admin' ||
      window.location.pathname === '/admin/'
    ) {
      window.history.pushState(null, '', '/');
    } else if (window.location.hash === '#admin') {
      window.history.pushState(null, '', window.location.pathname);
    }
    setShowAdmin(false);
    loadPublicContent();
  }, [loadPublicContent]);

  useEffect(() => {
    const syncRoute = () => setShowAdmin(isAdminLocation());
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  // Discreet keyboard shortcut: Ctrl+Shift+A / Cmd+Shift+A
  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        openHiddenAdmin();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [openHiddenAdmin]);

  // Discreet triple-tap on the footer name opens the hidden admin screen
  const handleDiscreetFooterTap = () => {
    secretTapCountRef.current += 1;
    if (secretTapTimerRef.current) {
      window.clearTimeout(secretTapTimerRef.current);
    }
    if (secretTapCountRef.current >= 3) {
      secretTapCountRef.current = 0;
      openHiddenAdmin();
      return;
    }
    secretTapTimerRef.current = window.setTimeout(() => {
      secretTapCountRef.current = 0;
    }, 900);
  };

  const scrollToForm = () => {
    const formSection = document.getElementById('leave-message');
    if (formSection) {
      formSection.scrollIntoView({behavior: 'smooth', block: 'start'});
      window.setTimeout(() => {
        nameInputRef.current?.focus({preventScroll: true});
      }, 450);
    }
  };

  const handleMessageSubmitted = useCallback(
    (newMessage?: BirthdayMessage) => {
      if (newMessage && newMessage.is_approved) {
        setMessages((prev) =>
          prev.some((m) => m.id === newMessage.id)
            ? prev
            : [newMessage, ...prev],
        );
      } else {
        loadPublicContent();
      }
    },
    [loadPublicContent],
  );

  if (showAdmin) {
    return (
      <AdminPanel
        token={adminToken}
        onTokenChange={setAdminToken}
        onExit={exitHiddenAdmin}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FBF8F3] text-[#1E1B18]">
      {/* Top Navigation Bar: Strict 3-Zone Contract (no admin links visible) */}
      <header className="sticky top-0 z-30 border-b border-[#E5DDD0] bg-[#FBF8F3]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#celebration"
            className="font-display text-lg font-semibold tracking-tight text-[#1E1B18] whitespace-nowrap shrink-0"
          >
            Favour Bassey
          </a>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-6 text-sm font-medium text-[#6E655D] md:flex"
          >
            <a
              href="#celebration"
              className="transition-colors hover:text-[#1E1B18] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              Celebration
            </a>
            <a
              href="#memories"
              className="transition-colors hover:text-[#1E1B18] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              Memories
            </a>
            <a
              href="#wishes"
              className="transition-colors hover:text-[#1E1B18] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              Message Wall
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={scrollToForm}
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[#B45344] px-4 py-2 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#974235] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B45344] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Leave a Wish
            </button>
          </div>
        </div>
      </header>

      <main>
        <Hero
          portraitUrl={heroPortraitUrl}
          messageCount={messages.length}
          onLeaveMessageClick={scrollToForm}
        />

        <MemoryGallery memories={memories} />

        <MessageWall
          messages={messages}
          isLoading={isLoading}
          error={error}
          onRetry={loadPublicContent}
        />

        <MessageForm
          nameInputRef={nameInputRef}
          onMessageSubmitted={handleMessageSubmitted}
        />
      </main>

      <footer className="border-t border-[#E5DDD0] bg-[#F3EDE3]/60">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-center text-xs text-[#6E655D] sm:flex-row sm:px-6 sm:text-left lg:px-8">
          <p>
            Made with love for{' '}
            <span
              onClick={handleDiscreetFooterTap}
              className="font-medium text-[#1E1B18] select-none"
            >
              Favour Bassey
            </span>{' '}
            <span aria-hidden="true">·</span> 23 December, 2026
          </p>
          <div className="flex items-center gap-5">
            <a
              href="#memories"
              className="transition-colors hover:text-[#1E1B18] whitespace-nowrap shrink-0"
            >
              Memories
            </a>
            <a
              href="#wishes"
              className="transition-colors hover:text-[#1E1B18] whitespace-nowrap shrink-0"
            >
              Wishes
            </a>
            <a
              href="#leave-message"
              className="transition-colors hover:text-[#1E1B18] whitespace-nowrap shrink-0"
            >
              Sign Guestbook
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
