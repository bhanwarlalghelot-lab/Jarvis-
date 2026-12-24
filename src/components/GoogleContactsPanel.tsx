import React, { useState, useEffect, useCallback, useRef } from 'react';
import { User } from 'firebase/auth';
import {
  Users,
  X,
  Search,
  RefreshCw,
  LogOut,
  Phone,
  Mail,
  Building2,
  Copy,
  Check,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { GoogleContact } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';
import { soundFX } from '../utils/audioEffects';

interface GoogleContactsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
  user: User | null;
  token: string | null;
  isCheckingAuth: boolean;
  needsAuth: boolean;
  isLoggingIn: boolean;
  authNotice: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onAuthExpired: () => void;
}

export const GoogleContactsPanel: React.FC<GoogleContactsPanelProps> = ({
  isOpen,
  onClose,
  initialQuery = '',
  user,
  token,
  isCheckingAuth,
  needsAuth,
  isLoggingIn,
  authNotice,
  onSignIn,
  onSignOut,
  onAuthExpired,
}) => {
  const [contacts, setContacts] = useState<GoogleContact[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [copiedValue, setCopiedValue] = useState<string | null>(null);

  const lastQueryRef = useRef<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSearchInput(initialQuery);
      lastQueryRef.current = null;
    }
  }, [isOpen, initialQuery]);

  const fetchContacts = useCallback(
    async (queryText: string, pageToken?: string) => {
      if (!token) return;
      if (pageToken) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const params = new URLSearchParams();
        if (queryText.trim()) params.set('q', queryText.trim());
        if (pageToken) params.set('pageToken', pageToken);

        const res = await fetch(`/api/contacts?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (res.status === 401) {
          onAuthExpired();
          return;
        }

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load Google Contacts.');
        }

        const list: GoogleContact[] = Array.isArray(data.contacts) ? data.contacts : [];
        setContacts((prev) => (pageToken ? [...prev, ...list] : list));
        setNextPageToken(data.nextPageToken);
      } catch (err: any) {
        setError(err?.message || 'Unable to fetch Google Contacts.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [token, onAuthExpired]
  );

  // Debounced live fetch when panel opens or search query changes
  useEffect(() => {
    if (!isOpen || !token || needsAuth) return;
    const normalized = searchInput.trim();
    if (lastQueryRef.current === normalized) return;

    const timer = window.setTimeout(() => {
      lastQueryRef.current = normalized;
      void fetchContacts(normalized);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [isOpen, token, needsAuth, searchInput, fetchContacts]);

  if (!isOpen) return null;

  const handleCopy = (val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedValue(val);
    soundFX.play('click');
    setTimeout(() => setCopiedValue(null), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div
        id="google-contacts-panel"
        className="w-full max-w-xl bg-gray-950/95 border-l border-cyan-500/40 p-5 sm:p-6 text-cyan-100 flex flex-col h-full shadow-2xl overflow-y-auto relative"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-950 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-tech font-bold text-sm sm:text-base text-cyan-300 tracking-wider">
                GOOGLE CONTACTS DIRECTORY
              </h2>
              <p className="text-[11px] text-cyan-500/70 font-mono">
                PEOPLE API • SEARCH • PHONE &amp; EMAIL
              </p>
            </div>
          </div>

          <button
            id="close-contacts-panel-btn"
            onClick={() => {
              soundFX.play('click');
              onClose();
            }}
            className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400 transition-colors"
            title="Close Google Contacts panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Loading State */}
        {isCheckingAuth && (
          <div className="flex-1 flex flex-col items-center justify-center py-12 gap-3 text-cyan-400">
            <RefreshCw className="w-7 h-7 animate-spin" />
            <p className="text-xs font-tech tracking-wider">
              VERIFYING GOOGLE CONTACTS SESSION...
            </p>
          </div>
        )}

        {/* Signed-Out Connect Screen */}
        {!isCheckingAuth && needsAuth && (
          <div className="my-auto rounded-2xl bg-gray-900/80 border border-cyan-500/30 p-6 text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-cyan-950 border border-cyan-400/40 flex items-center justify-center mx-auto text-cyan-300">
              <Users className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h3 className="font-tech text-base font-bold text-white tracking-wide">
                Connect Google Contacts
              </h3>
              <p className="text-xs text-cyan-200/75 leading-relaxed max-w-sm mx-auto">
                Sign in with Google to browse and search your saved Google Contacts,
                phone numbers, email addresses, and organizations directly inside J.A.R.V.I.S.
              </p>
            </div>

            <div className="flex justify-center pt-1">
              <GoogleSignInButton onClick={onSignIn} disabled={isLoggingIn} />
            </div>

            {authNotice && (
              <div className="rounded-xl bg-amber-950/60 border border-amber-500/40 p-3 text-xs text-amber-200">
                {authNotice}
              </div>
            )}
          </div>
        )}

        {/* Authenticated Contacts Workspace */}
        {!isCheckingAuth && !needsAuth && (
          <div className="space-y-4 flex-1 flex flex-col">
            {/* Connected User Bar */}
            <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/30 px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="truncate">
                  <div className="text-xs font-semibold text-emerald-200 truncate">
                    {user?.displayName || user?.email || 'Google Contacts Connected'}
                  </div>
                  {user?.email && (
                    <div className="text-[10px] font-mono text-emerald-400/70 truncate">
                      {user.email}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundFX.play('click');
                  onSignOut();
                }}
                className="px-2.5 py-1 rounded-lg bg-gray-900/90 hover:bg-red-950/70 border border-cyan-500/20 hover:border-red-500/40 text-[11px] font-tech text-cyan-300 hover:text-red-300 flex items-center gap-1 shrink-0 transition-colors"
              >
                <LogOut className="w-3 h-3" />
                <span>Sign out</span>
              </button>
            </div>

            {/* Search & Refresh Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                lastQueryRef.current = searchInput.trim();
                void fetchContacts(searchInput.trim());
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="contacts-search-input"
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search contacts by name, phone, or email..."
                  className="w-full rounded-xl bg-gray-900 border border-cyan-500/30 focus:border-cyan-400 text-xs sm:text-sm text-cyan-100 pl-9 pr-3 py-2.5 outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  lastQueryRef.current = searchInput.trim();
                  void fetchContacts(searchInput.trim());
                }}
                disabled={loading}
                title="Refresh contacts"
                className="p-2.5 rounded-xl bg-gray-900 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-400 transition-colors shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </form>

            {/* Error State */}
            {error && (
              <div className="rounded-xl bg-amber-950/60 border border-amber-500/40 p-3 text-xs text-amber-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchContacts(searchInput.trim())}
                  className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-tech text-[10px] shrink-0"
                >
                  RETRY
                </button>
              </div>
            )}

            {/* Loading Skeleton */}
            {loading && (
              <div className="space-y-2.5">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-20 rounded-xl bg-gray-900/70 border border-cyan-500/15 animate-pulse"
                  />
                ))}
              </div>
            )}

            {/* Empty State */}
            {!loading && !error && contacts.length === 0 && (
              <div className="rounded-2xl bg-gray-900/60 border border-cyan-500/20 p-6 text-center text-xs text-cyan-300/75">
                {searchInput.trim()
                  ? `No contacts matched "${searchInput.trim()}".`
                  : 'No saved contacts found in this Google account.'}
              </div>
            )}

            {/* Contacts List */}
            {!loading && contacts.length > 0 && (
              <div className="space-y-2.5 pb-4">
                {contacts.map((c) => {
                  const initials = c.displayName
                    .split(' ')
                    .slice(0, 2)
                    .map((s) => s[0]?.toUpperCase() || '')
                    .join('') || '?';

                  return (
                    <div
                      key={c.resourceName}
                      className="rounded-xl bg-gray-900/75 border border-cyan-500/25 p-3.5 space-y-2.5 hover:border-cyan-400/50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        {c.photoUrl ? (
                          <img
                            src={c.photoUrl}
                            alt={c.displayName}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover border border-cyan-500/40 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-cyan-950 border border-cyan-500/40 flex items-center justify-center font-tech font-bold text-xs text-cyan-300 shrink-0">
                            {initials}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-white truncate">
                            {c.displayName}
                          </div>
                          {c.organizations[0] && (
                            <div className="text-[11px] text-cyan-400/80 flex items-center gap-1 truncate">
                              <Building2 className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {[c.organizations[0].title, c.organizations[0].name]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {(c.phoneNumbers.length > 0 || c.emails.length > 0) && (
                        <div className="pt-2 border-t border-cyan-500/15 space-y-1.5">
                          {c.phoneNumbers.map((p, idx) => (
                            <div
                              key={`${p.value}-${idx}`}
                              className="flex items-center justify-between gap-2 text-xs bg-gray-950/70 rounded-lg px-2.5 py-1.5"
                            >
                              <a
                                href={`tel:${p.value}`}
                                className="flex items-center gap-2 text-cyan-200 hover:text-cyan-100 truncate"
                              >
                                <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                <span className="font-mono truncate">{p.value}</span>
                                {p.type && (
                                  <span className="text-[10px] text-cyan-500 uppercase">
                                    {p.type}
                                  </span>
                                )}
                              </a>
                              <button
                                type="button"
                                onClick={() => handleCopy(p.value)}
                                className="p-1 text-cyan-400 hover:text-cyan-200 shrink-0"
                                title="Copy phone number"
                              >
                                {copiedValue === p.value ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          ))}

                          {c.emails.map((e, idx) => (
                            <div
                              key={`${e.value}-${idx}`}
                              className="flex items-center justify-between gap-2 text-xs bg-gray-950/70 rounded-lg px-2.5 py-1.5"
                            >
                              <a
                                href={`mailto:${e.value}`}
                                className="flex items-center gap-2 text-cyan-200 hover:text-cyan-100 truncate"
                              >
                                <Mail className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                <span className="truncate">{e.value}</span>
                                {e.type && (
                                  <span className="text-[10px] text-cyan-500 uppercase">
                                    {e.type}
                                  </span>
                                )}
                              </a>
                              <button
                                type="button"
                                onClick={() => handleCopy(e.value)}
                                className="p-1 text-cyan-400 hover:text-cyan-200 shrink-0"
                                title="Copy email address"
                              >
                                {copiedValue === e.value ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                {nextPageToken && !searchInput.trim() && (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void fetchContacts('', nextPageToken)}
                    className="w-full py-2.5 rounded-xl bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-500/30 text-xs font-tech text-cyan-300"
                  >
                    {loadingMore ? 'LOADING...' : 'LOAD MORE CONTACTS'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
