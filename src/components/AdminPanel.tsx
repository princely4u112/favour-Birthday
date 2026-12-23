import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Check,
  Eye,
  EyeOff,
  ImagePlus,
  Lock,
  LogOut,
  Pencil,
  RefreshCw,
} from 'lucide-react';
import {EditMemoryModal} from '@/src/components/EditMemoryModal';
import {EditMessageModal} from '@/src/components/EditMessageModal';
import {EditPortraitModal} from '@/src/components/EditPortraitModal';
import {
  adminSetMessageApproval,
  fetchAdminData,
  fetchAdminStatus,
  loginAdmin,
  logoutAdmin,
  setupAdminPassword,
  type AdminDataResponse,
} from '@/src/lib/api';
import type {BirthdayMessage, MemoryPhoto} from '@/src/types/guestbook';

interface AdminPanelProps {
  token: string | null;
  onTokenChange: (token: string | null) => void;
  onExit: () => void;
}

type AdminTab = 'messages' | 'memories' | 'portrait';
type MessageFilter = 'all' | 'pending' | 'approved';

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function AdminPanel({token, onTokenChange, onExit}: AdminPanelProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envManaged, setEnvManaged] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);

  const [data, setData] = useState<AdminDataResponse | null>(null);
  const [isDataLoading, setIsDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('messages');
  const [messageFilter, setMessageFilter] = useState<MessageFilter>('all');

  const [editingMessage, setEditingMessage] = useState<BirthdayMessage | null>(
    null,
  );
  const [editingMemory, setEditingMemory] = useState<MemoryPhoto | 'new' | null>(
    null,
  );
  const [isEditingPortrait, setIsEditingPortrait] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const handleUnauthorized = useCallback(() => {
    onTokenChange(null);
    setData(null);
    setEditingMessage(null);
    setEditingMemory(null);
    setIsEditingPortrait(false);
    setAuthError('Your session expired. Please sign in again.');
  }, [onTokenChange]);

  const showNotice = (text: string) => {
    setActionNotice(text);
    window.setTimeout(() => {
      setActionNotice((current) => (current === text ? null : current));
    }, 3000);
  };

  useEffect(() => {
    let active = true;
    setStatusLoading(true);
    fetchAdminStatus(token)
      .then((status) => {
        if (!active) return;
        setNeedsSetup(status.needsSetup);
        setEnvManaged(status.envPasscodeConfigured);
        if (token && !status.isAuthenticated) {
          onTokenChange(null);
        }
      })
      .catch(() => {
        if (!active) return;
        setAuthError('Could not connect to the admin server.');
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, onTokenChange]);

  const loadDashboard = useCallback(
    async (activeToken: string) => {
      setIsDataLoading(true);
      setDataError(null);
      try {
        const result = await fetchAdminData(activeToken);
        setData(result);
      } catch (err) {
        const status = (err as Error & {status?: number}).status;
        if (status === 401) {
          handleUnauthorized();
          return;
        }
        setDataError(
          err instanceof Error ? err.message : 'Unable to load admin content.',
        );
      } finally {
        setIsDataLoading(false);
      }
    },
    [handleUnauthorized],
  );

  useEffect(() => {
    if (token) {
      loadDashboard(token);
    }
  }, [token, loadDashboard]);

  const handleSetupSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAuthError(null);

    if (passwordInput.trim().length < 8) {
      setAuthError('Please choose a password of at least 8 characters.');
      return;
    }
    if (passwordInput !== confirmPasswordInput) {
      setAuthError('Passwords do not match.');
      return;
    }

    setIsAuthSubmitting(true);
    try {
      const result = await setupAdminPassword(passwordInput.trim());
      if (!result.token) {
        setAuthError(result.error || 'Could not complete setup.');
        return;
      }
      setPasswordInput('');
      setConfirmPasswordInput('');
      setNeedsSetup(false);
      onTokenChange(result.token);
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAuthError(null);

    if (!passwordInput.trim()) {
      setAuthError('Please enter your admin password.');
      return;
    }

    setIsAuthSubmitting(true);
    try {
      const result = await loginAdmin(passwordInput.trim());
      if (!result.token) {
        setAuthError(result.error || 'Incorrect password.');
        return;
      }
      setPasswordInput('');
      onTokenChange(result.token);
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await logoutAdmin(token);
    onTokenChange(null);
    setData(null);
    setAuthError(null);
  };

  const handleToggleApproval = async (msg: BirthdayMessage) => {
    if (!token) return;
    const nextApproved = !msg.is_approved;
    const result = await adminSetMessageApproval(token, msg.id, nextApproved);
    if (result.status === 401) {
      handleUnauthorized();
      return;
    }
    if (!result.message) {
      setDataError(result.error || 'Could not update approval.');
      return;
    }
    setData((prev) =>
      prev
        ? {
            ...prev,
            messages: prev.messages.map((m) =>
              m.id === result.message!.id ? result.message! : m,
            ),
          }
        : prev,
    );
    showNotice(
      nextApproved ? 'Wish approved and published.' : 'Wish hidden from wall.',
    );
  };

  // --- Loading Status Gate ---
  if (statusLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FBF8F3] px-4">
        <p className="text-sm text-[#6E655D]">Checking access…</p>
      </div>
    );
  }

  // --- First-Run Setup / Sign-In Gate ---
  if (!token) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FBF8F3] px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-[#E5DDD0] bg-[#FFFFFF] p-6 sm:p-8">
          <div className="flex items-center gap-2.5 text-[#974235]">
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span className="text-xs font-medium">Private Guestbook Admin</span>
          </div>

          <h1 className="font-display mt-3 text-2xl font-semibold text-[#1E1B18] sm:text-3xl">
            {needsSetup ? 'Create Admin Password' : 'Admin Sign In'}
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-[#6E655D]">
            {needsSetup
              ? 'Set your private password once to unlock editing for birthday wishes, gallery memories, and Mom’s portrait. Only you can access this page.'
              : 'Enter your private password to manage Favour Bassey’s birthday wishes and photographs.'}
          </p>

          {authError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#B45344]/35 bg-[#B45344]/8 px-4 py-3 text-sm text-[#974235]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{authError}</span>
            </div>
          )}

          <form
            onSubmit={needsSetup ? handleSetupSubmit : handleLoginSubmit}
            className="mt-6 space-y-4"
          >
            <div>
              <label
                htmlFor="admin-password"
                className="block text-sm font-medium text-[#1E1B18]"
              >
                {needsSetup ? 'New Password (min 8 characters)' : 'Password'}
              </label>
              <div className="relative mt-1.5">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="block min-h-[44px] w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] py-2.5 pr-11 pl-3.5 text-sm text-[#1E1B18] focus:border-[#B45344] focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#B45344]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#6E655D] hover:text-[#1E1B18] cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {needsSetup && (
              <div>
                <label
                  htmlFor="admin-password-confirm"
                  className="block text-sm font-medium text-[#1E1B18]"
                >
                  Confirm Password
                </label>
                <input
                  id="admin-password-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-3.5 py-2.5 text-sm text-[#1E1B18] focus:border-[#B45344] focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#B45344]/20"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={isAuthSubmitting}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#B45344] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#974235] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {isAuthSubmitting
                ? 'Please wait...'
                : needsSetup
                  ? 'Save Password & Enter'
                  : 'Sign In'}
            </button>
          </form>

          {!envManaged && needsSetup && (
            <p className="mt-4 text-xs leading-relaxed text-[#6E655D]">
              Tip: You can also set an <code className="font-mono">ADMIN_PASSCODE</code>{' '}
              secret in your project environment settings at any time to override
              this password.
            </p>
          )}

          <div className="mt-6 border-t border-[#E5DDD0] pt-4 text-center">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-[#6E655D] transition-colors hover:text-[#1E1B18] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Return to Birthday Guestbook</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- Authenticated Admin Workspace ---
  const allMessages = data?.messages ?? [];
  const pendingCount = allMessages.filter((m) => !m.is_approved).length;
  const approvedCount = allMessages.filter((m) => m.is_approved).length;
  const filteredMessages = allMessages.filter((m) => {
    if (messageFilter === 'pending') return !m.is_approved;
    if (messageFilter === 'approved') return m.is_approved;
    return true;
  });

  const memories = data?.memories ?? [];
  const heroPortraitUrl = data?.heroPortraitUrl ?? '';
  const defaultPortraitUrl = data?.defaultPortraitUrl ?? '';

  return (
    <div className="min-h-screen bg-[#FBF8F3] text-[#1E1B18]">
      <header className="sticky top-0 z-30 border-b border-[#E5DDD0] bg-[#FBF8F3]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="font-display truncate text-lg font-semibold text-[#1E1B18]">
              Favour Bassey
            </span>
            <span aria-hidden="true" className="text-[#D5C9B8]">
              ·
            </span>
            <span className="text-xs font-medium text-[#974235] whitespace-nowrap shrink-0">
              Admin
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1E1B18] transition-colors hover:bg-[#F3EDE3] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>View Guestbook</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#6E655D] transition-colors hover:border-[#B45344]/40 hover:text-[#974235] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1E1B18]">
              Manage Guestbook
            </h1>
            <p className="mt-1 text-sm text-[#6E655D] tabular-nums">
              {approvedCount} published <span aria-hidden="true">·</span>{' '}
              {pendingCount} pending review <span aria-hidden="true">·</span>{' '}
              {memories.length} gallery photos
            </p>
          </div>

          {actionNotice && (
            <div
              role="status"
              className="inline-flex items-center gap-2 rounded-xl border border-[#E5D4AA] bg-[#F3EDE3] px-4 py-2 text-xs font-medium text-[#1E1B18]"
            >
              <Check className="h-3.5 w-3.5 text-[#B45344]" aria-hidden="true" />
              <span>{actionNotice}</span>
            </div>
          )}
        </div>

        {/* Section Tabs */}
        <div className="mt-6 flex items-center gap-1 overflow-x-auto rounded-xl border border-[#E5DDD0] bg-[#F3EDE3]/70 p-1 sm:w-fit">
          {(
            [
              {id: 'messages', label: `Wishes (${allMessages.length})`},
              {id: 'memories', label: `Memories (${memories.length})`},
              {id: 'portrait', label: 'Hero Portrait'},
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#FFFFFF] text-[#1E1B18] shadow-xs'
                  : 'text-[#6E655D] hover:text-[#1E1B18]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {dataError && (
          <div
            role="alert"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B45344]/35 bg-[#FFFFFF] p-4 text-sm text-[#974235]"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{dataError}</span>
            </div>
            <button
              type="button"
              onClick={() => token && loadDashboard(token)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5DDD0] px-3 py-1.5 text-xs font-medium text-[#1E1B18] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {isDataLoading && !data ? (
          <p className="mt-10 text-sm text-[#6E655D]">Loading content…</p>
        ) : null}

        {/* --- Messages Tab --- */}
        {data && activeTab === 'messages' && (
          <section className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] p-1">
                {(
                  [
                    {id: 'all', label: 'All'},
                    {id: 'pending', label: `Pending (${pendingCount})`},
                    {id: 'approved', label: `Approved (${approvedCount})`},
                  ] as const
                ).map((filterOption) => (
                  <button
                    key={filterOption.id}
                    type="button"
                    onClick={() => setMessageFilter(filterOption.id)}
                    className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      messageFilter === filterOption.id
                        ? 'bg-[#F3EDE3] text-[#1E1B18]'
                        : 'text-[#6E655D] hover:text-[#1E1B18]'
                    }`}
                  >
                    {filterOption.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredMessages.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-[#E5DDD0] bg-[#FFFFFF] p-10 text-center text-sm text-[#6E655D]">
                No wishes match this filter yet.
              </div>
            ) : (
              <div className="mt-6 space-y-4">
                {filteredMessages.map((msg) => (
                  <article
                    key={msg.id}
                    className="flex flex-col gap-4 rounded-2xl border border-[#E5DDD0] bg-[#FFFFFF] p-5 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 gap-4">
                      {msg.photo_url && (
                        <img
                          src={msg.photo_url}
                          alt={`Attachment from ${msg.author_name}`}
                          referrerPolicy="no-referrer"
                          className="h-20 w-20 shrink-0 rounded-xl border border-[#E5DDD0] object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6E655D]">
                          <span className="font-display text-base font-semibold text-[#1E1B18]">
                            {msg.author_name}
                          </span>
                          {msg.relationship && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{msg.relationship}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{formatShortDate(msg.created_at)}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              msg.is_approved
                                ? 'font-medium text-[#2E6B47]'
                                : 'font-medium text-[#974235]'
                            }
                          >
                            {msg.is_approved ? 'Published' : 'Pending'}
                          </span>
                        </div>
                        <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-[#1E1B18]">
                          {msg.body}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 sm:flex-col sm:items-stretch">
                      <button
                        type="button"
                        onClick={() => handleToggleApproval(msg)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-3.5 py-2 text-xs font-medium text-[#1E1B18] transition-colors hover:bg-[#F3EDE3] whitespace-nowrap cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{msg.is_approved ? 'Hide' : 'Approve'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingMessage(msg)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1E1B18] transition-colors hover:border-[#B9913F] hover:bg-[#F3EDE3]/60 whitespace-nowrap cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* --- Memories Tab --- */}
        {data && activeTab === 'memories' && (
          <section className="mt-6">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setEditingMemory('new')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#B45344] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#974235] cursor-pointer"
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                <span>Add Memory</span>
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {memories.map((memory) => (
                <article
                  key={memory.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-[#E5DDD0] bg-[#FFFFFF]"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#F3EDE3]">
                    <img
                      src={memory.image_url}
                      alt={memory.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <p className="text-xs text-[#6E655D]">
                        {memory.year} <span aria-hidden="true">·</span>{' '}
                        {memory.location}
                      </p>
                      <h2 className="font-display mt-1 text-lg font-semibold text-[#1E1B18]">
                        {memory.title}
                      </h2>
                      <p className="mt-1 text-sm leading-relaxed text-[#6E655D]">
                        {memory.caption}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingMemory(memory)}
                      className="mt-4 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-3 py-2 text-xs font-medium text-[#1E1B18] transition-colors hover:border-[#B9913F] hover:bg-[#F3EDE3] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit Photo &amp; Caption</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* --- Hero Portrait Tab --- */}
        {data && activeTab === 'portrait' && (
          <section className="mt-6 max-w-xl rounded-2xl border border-[#E5DDD0] bg-[#FFFFFF] p-5 sm:p-6">
            <h2 className="font-display text-xl font-semibold text-[#1E1B18]">
              Featured Hero Portrait
            </h2>
            <p className="mt-1 text-sm text-[#6E655D]">
              This photograph appears at the top of Favour Bassey’s birthday
              guestbook for all visitors.
            </p>
            <div className="mt-5 overflow-hidden rounded-xl border border-[#E5DDD0] bg-[#F3EDE3]">
              <img
                src={heroPortraitUrl}
                alt="Current featured portrait"
                referrerPolicy="no-referrer"
                className="aspect-[3/4] max-h-[420px] w-full object-cover object-top"
              />
            </div>
            <button
              type="button"
              onClick={() => setIsEditingPortrait(true)}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#B45344] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#974235] cursor-pointer"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>Change Featured Portrait</span>
            </button>
          </section>
        )}
      </main>

      {editingMessage && (
        <EditMessageModal
          token={token}
          message={editingMessage}
          onUnauthorized={handleUnauthorized}
          onSaved={(updated) => {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    messages: prev.messages.map((m) =>
                      m.id === updated.id ? updated : m,
                    ),
                  }
                : prev,
            );
            setEditingMessage(null);
            showNotice('Wish updated.');
          }}
          onDeleted={(id) => {
            setData((prev) =>
              prev
                ? {...prev, messages: prev.messages.filter((m) => m.id !== id)}
                : prev,
            );
            setEditingMessage(null);
            showNotice('Wish deleted.');
          }}
          onClose={() => setEditingMessage(null)}
        />
      )}

      {editingMemory !== null && (
        <EditMemoryModal
          token={token}
          memory={editingMemory === 'new' ? null : editingMemory}
          onUnauthorized={handleUnauthorized}
          onSaved={(saved, isNew) => {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    memories: isNew
                      ? [saved, ...prev.memories]
                      : prev.memories.map((m) =>
                          m.id === saved.id ? saved : m,
                        ),
                  }
                : prev,
            );
            setEditingMemory(null);
            showNotice(isNew ? 'Memory added.' : 'Memory updated.');
          }}
          onDeleted={(id) => {
            setData((prev) =>
              prev
                ? {...prev, memories: prev.memories.filter((m) => m.id !== id)}
                : prev,
            );
            setEditingMemory(null);
            showNotice('Memory deleted.');
          }}
          onClose={() => setEditingMemory(null)}
        />
      )}

      {isEditingPortrait && (
        <EditPortraitModal
          token={token}
          currentUrl={heroPortraitUrl}
          isCustom={heroPortraitUrl !== defaultPortraitUrl}
          onUnauthorized={handleUnauthorized}
          onSaved={(nextUrl) => {
            setData((prev) =>
              prev ? {...prev, heroPortraitUrl: nextUrl} : prev,
            );
            setIsEditingPortrait(false);
            showNotice('Featured portrait updated.');
          }}
          onClose={() => setIsEditingPortrait(false)}
        />
      )}
    </div>
  );
}
