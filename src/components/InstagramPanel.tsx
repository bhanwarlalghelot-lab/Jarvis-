import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Instagram,
  X,
  RefreshCw,
  LogOut,
  ExternalLink,
  AlertCircle,
  Copy,
  Check,
  Heart,
  MessageCircle,
  Play,
  Layers,
  Image as ImageIcon,
  ShieldCheck,
} from 'lucide-react';
import { InstagramProfile, InstagramMediaItem } from '../types';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';
import { soundFX } from '../utils/audioEffects';

interface InstagramPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onConnectionChange?: (connected: boolean) => void;
}

function getSafeExternalUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function formatDate(timestamp?: string): string {
  if (!timestamp) return '';
  try {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

export const InstagramPanel: React.FC<InstagramPanelProps> = ({
  isOpen,
  onClose,
  onConnectionChange,
}) => {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const [profile, setProfile] = useState<InstagramProfile | null>(null);
  const [media, setMedia] = useState<InstagramMediaItem[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCallback, setCopiedCallback] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const callbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback';

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const fetchAccountData = useCallback(async () => {
    setLoadingData(true);
    setError(null);
    try {
      const [meRes, mediaRes] = await Promise.all([
        fetch('/api/instagram/me', { credentials: 'include' }),
        fetch('/api/instagram/media?limit=24', { credentials: 'include' }),
      ]);

      if (meRes.status === 401 || mediaRes.status === 401) {
        setConnected(false);
        setProfile(null);
        setMedia([]);
        onConnectionChange?.(false);
        setError('Your Instagram session expired. Please reconnect your account.');
        return;
      }

      const meData = await meRes.json().catch(() => ({}));
      if (!meRes.ok) {
        throw new Error(meData?.error || 'Failed to load Instagram profile.');
      }

      const mediaData = await mediaRes.json().catch(() => ({}));
      if (!mediaRes.ok) {
        throw new Error(mediaData?.error || 'Failed to load Instagram media.');
      }

      setProfile(meData as InstagramProfile);
      setMedia(Array.isArray(mediaData?.items) ? (mediaData.items as InstagramMediaItem[]) : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Instagram data.');
    } finally {
      setLoadingData(false);
    }
  }, [onConnectionChange]);

  const checkStatus = useCallback(
    async (loadWhenConnected = true) => {
      setCheckingStatus(true);
      try {
        const res = await fetch('/api/instagram/auth/status', { credentials: 'include' });
        if (!res.ok) throw new Error('Unable to check Instagram connection status.');
        const data = (await res.json()) as { connected?: boolean; configured?: boolean };
        const isConfigured = Boolean(data.configured);
        const isConnected = Boolean(data.connected);
        setConfigured(isConfigured);
        setConnected(isConnected);
        onConnectionChange?.(isConnected);
        if (isConnected && loadWhenConnected) {
          await fetchAccountData();
        } else if (!isConnected) {
          setProfile(null);
          setMedia([]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to check Instagram status.');
      } finally {
        setCheckingStatus(false);
      }
    },
    [fetchAccountData, onConnectionChange]
  );

  // Check status whenever the panel opens
  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    checkStatus(true);
  }, [isOpen, checkStatus]);

  // Listen for OAuth popup completion messages (strict same-origin + popup source check)
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        setConnected(true);
        onConnectionChange?.(true);
        soundFX.play('receive');
        fetchAccountData();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(
          typeof event.data?.error === 'string' && event.data.error
            ? event.data.error
            : 'Instagram authentication failed.'
        );
        soundFX.play('error');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [fetchAccountData, onConnectionChange, stopPolling]);

  const handleConnect = async () => {
    setError(null);
    setConnecting(true);
    soundFX.play('click');
    try {
      const response = await fetch('/api/instagram/auth/url', { credentials: 'include' });
      const data = (await response.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
        configured?: boolean;
      };
      if (!response.ok || !data.url) {
        if (data.configured === false) setConfigured(false);
        throw new Error(data.error || 'Failed to prepare Instagram login.');
      }

      const safeAuthUrl = getSafeExternalUrl(data.url);
      if (!safeAuthUrl) {
        throw new Error('Received an invalid authorization URL.');
      }

      const popup = window.open(safeAuthUrl, 'oauth_popup', 'width=600,height=700');
      if (!popup) {
        setConnecting(false);
        setError('Please allow popups for this site to connect Instagram.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        // Re-check session status in case a COOP header severed window.opener
        try {
          const statusRes = await fetch('/api/instagram/auth/status', { credentials: 'include' });
          if (statusRes.ok) {
            const statusData = (await statusRes.json()) as { connected?: boolean };
            if (statusData.connected) {
              setConnected(true);
              onConnectionChange?.(true);
              soundFX.play('receive');
              await fetchAccountData();
            }
          }
        } catch {
          // Ignore transient status check errors when popup closes manually
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      setError(err instanceof Error ? err.message : 'Unable to connect Instagram.');
      soundFX.play('error');
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    setError(null);
    try {
      const res = await fetch('/api/instagram/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || 'Failed to disconnect Instagram.');
      }
      setConnected(false);
      setProfile(null);
      setMedia([]);
      onConnectionChange?.(false);
      soundFX.play('deactivate');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disconnect Instagram.');
      soundFX.play('error');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleCopyCallback = async () => {
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopiedCallback(true);
      soundFX.play('click');
      window.setTimeout(() => setCopiedCallback(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  if (!isOpen) return null;

  const safeProfileAvatar = getSafeExternalUrl(profile?.profilePictureUrl);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label="Instagram Command Panel"
    >
      <div className="w-full max-w-2xl bg-gray-950 border-l border-cyan-500/30 shadow-2xl shadow-cyan-950/40 flex flex-col h-full">
        {/* Header */}
        <div className="px-5 py-4 border-b border-cyan-500/20 bg-gray-950/95 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-fuchsia-600/25 via-rose-500/25 to-amber-500/25 border border-rose-400/40 flex items-center justify-center shrink-0">
              <Instagram className="w-5 h-5 text-rose-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-tech text-sm sm:text-base font-bold tracking-wider text-cyan-200 truncate">
                  INSTAGRAM UPLINK
                </h2>
                {connected && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-[10px] font-tech text-emerald-300 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    CONNECTED
                  </span>
                )}
              </div>
              <p className="text-[11px] font-mono text-cyan-400/60 truncate">
                Instagram Professional Profile &amp; Media Feed
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {connected && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    soundFX.play('click');
                    fetchAccountData();
                  }}
                  disabled={loadingData}
                  className="p-2 rounded-lg bg-gray-900 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-300 transition-colors disabled:opacity-50"
                  title="Refresh feed"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  disabled={disconnecting}
                  className="px-2.5 py-2 rounded-lg bg-gray-900 hover:bg-red-950/70 border border-cyan-500/30 hover:border-red-500/40 text-cyan-300 hover:text-red-300 text-xs font-tech flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  title="Disconnect Instagram"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">DISCONNECT</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                soundFX.play('click');
                onClose();
              }}
              className="p-2 rounded-lg bg-gray-900 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-300 transition-colors"
              aria-label="Close Instagram panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-lg bg-red-950/60 border border-red-500/40 px-4 py-3 text-xs text-red-200 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p>{error}</p>
                {connected && (
                  <button
                    type="button"
                    onClick={fetchAccountData}
                    className="mt-1.5 text-red-300 underline hover:text-red-100"
                  >
                    Try again
                  </button>
                )}
              </div>
            </div>
          )}

          {checkingStatus ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-cyan-400/70">
              <RefreshCw className="w-6 h-6 animate-spin" />
              <p className="text-xs font-mono">Checking Instagram connection…</p>
            </div>
          ) : !connected ? (
            <div className="space-y-5">
              <div className="rounded-xl bg-gray-900/70 border border-cyan-500/25 p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-fuchsia-500/20 via-rose-500/20 to-amber-500/20 border border-rose-400/30 flex items-center justify-center shrink-0">
                    <Instagram className="w-6 h-6 text-rose-300" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-tech text-base text-cyan-100 tracking-wide">
                      Connect Your Instagram Account
                    </h3>
                    <p className="text-xs text-cyan-200/70 leading-relaxed">
                      Sign in securely with an Instagram Professional (Creator or Business) account
                      to view your profile details and recent posts, reels, and carousels right
                      inside J.A.R.V.I.S.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleConnect}
                    disabled={connecting || !configured}
                    className="px-4 py-2.5 rounded-lg bg-gradient-to-r from-fuchsia-600 via-rose-600 to-amber-500 hover:brightness-110 text-white text-xs font-tech tracking-wider flex items-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {connecting ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Instagram className="w-4 h-4" />
                    )}
                    {connecting ? 'WAITING FOR INSTAGRAM…' : 'CONNECT INSTAGRAM'}
                  </button>

                  <a
                    href="https://www.instagram.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2.5 rounded-lg bg-gray-950 hover:bg-cyan-950/80 border border-cyan-500/30 text-cyan-300 text-xs font-tech tracking-wider flex items-center gap-1.5 transition-colors"
                  >
                    <span>OPEN INSTAGRAM.COM</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="flex items-center gap-2 text-[11px] text-cyan-300/70 pt-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>
                    Tokens stay strictly on the server inside an encrypted browser session cookie.
                  </span>
                </div>
              </div>

              {/* Setup guide shown when credentials are missing (or helpful reference) */}
              <div
                className={`rounded-xl border p-4 space-y-3 text-xs ${
                  configured
                    ? 'bg-gray-900/40 border-cyan-500/15 text-cyan-200/70'
                    : 'bg-amber-950/25 border-amber-500/40 text-amber-100/90'
                }`}
              >
                <p className="font-tech tracking-wider text-[11px] uppercase text-amber-300">
                  {configured
                    ? 'Meta Developer Redirect URI'
                    : 'Setup Required — Add Instagram App Credentials'}
                </p>

                {!configured && (
                  <p className="leading-relaxed text-amber-100/80">
                    Add <code className="font-mono text-amber-200">INSTAGRAM_CLIENT_ID</code> and{' '}
                    <code className="font-mono text-amber-200">INSTAGRAM_CLIENT_SECRET</code> in{' '}
                    <span className="font-semibold">Settings &gt; Secrets</span> from your Meta
                    Developer app&apos;s Instagram API setup, then reload and click Connect
                    Instagram.
                  </p>
                )}

                <div className="space-y-1.5">
                  <span className="text-[11px] font-mono opacity-80 block">
                    OAuth Redirect URI (add in Meta Developer Dashboard):
                  </span>
                  <div className="flex items-center gap-2 bg-gray-950/80 border border-cyan-500/20 rounded-lg px-3 py-2">
                    <code className="font-mono text-[11px] text-cyan-200 break-all flex-1">
                      {callbackUrl}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyCallback}
                      className="p-1.5 rounded bg-gray-900 hover:bg-cyan-950 border border-cyan-500/25 text-cyan-300 shrink-0"
                      title="Copy callback URL"
                    >
                      {copiedCallback ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Profile Card */}
              <div className="rounded-xl bg-gray-900/70 border border-cyan-500/25 p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  {safeProfileAvatar ? (
                    <img
                      src={safeProfileAvatar}
                      alt={profile?.username || 'Instagram profile'}
                      className="w-14 h-14 rounded-full object-cover border border-rose-400/50 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-gradient-to-br from-fuchsia-600/30 via-rose-500/30 to-amber-500/30 border border-rose-400/40 flex items-center justify-center shrink-0">
                      <span className="font-tech text-lg text-rose-200">
                        {(profile?.username || 'I').charAt(0).toUpperCase()}
                      </span>
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="font-tech text-base text-cyan-100 truncate">
                      {profile?.username ? `@${profile.username}` : 'Loading profile…'}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-mono text-cyan-300/70">
                      {profile?.accountType && (
                        <span className="px-1.5 py-0.5 rounded bg-cyan-950/70 border border-cyan-500/25 text-cyan-300">
                          {profile.accountType}
                        </span>
                      )}
                      {typeof profile?.mediaCount === 'number' && (
                        <span>{profile.mediaCount} posts</span>
                      )}
                    </div>
                  </div>
                </div>

                {profile?.username && (
                  <a
                    href={`https://www.instagram.com/${encodeURIComponent(profile.username)}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-gray-950 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-300 text-[11px] font-tech flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <span>PROFILE</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {/* Media Grid */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-tech text-xs tracking-wider text-cyan-300/90 uppercase">
                    Recent Media
                  </h4>
                  <span className="text-[11px] font-mono text-cyan-400/60">
                    {media.length} {media.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                {loadingData ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="aspect-square rounded-lg bg-gray-900/70 border border-cyan-500/15 animate-pulse"
                      />
                    ))}
                  </div>
                ) : media.length === 0 ? (
                  <div className="rounded-xl bg-gray-900/40 border border-cyan-500/20 p-10 text-center space-y-2">
                    <ImageIcon className="w-8 h-8 text-cyan-500/40 mx-auto" />
                    <p className="text-sm font-tech text-cyan-200/80">No posts found yet</p>
                    <p className="text-xs text-cyan-400/60">
                      Publish a photo or reel on Instagram and refresh to see it here.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {media.map((item) => {
                      const safePreview =
                        getSafeExternalUrl(item.thumbnailUrl) || getSafeExternalUrl(item.mediaUrl);
                      const safePermalink = getSafeExternalUrl(item.permalink);
                      const isVideo = item.mediaType === 'VIDEO';
                      const isCarousel = item.mediaType === 'CAROUSEL_ALBUM';

                      const cardContent = (
                        <div className="group relative aspect-square rounded-lg overflow-hidden bg-gray-900 border border-cyan-500/20 hover:border-rose-400/60 transition-all">
                          {safePreview ? (
                            <img
                              src={safePreview}
                              alt={item.caption?.slice(0, 80) || 'Instagram post'}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-cyan-500/40">
                              <ImageIcon className="w-7 h-7" />
                            </div>
                          )}

                          {/* Media type indicator */}
                          {(isVideo || isCarousel) && (
                            <div className="absolute top-2 right-2 w-6 h-6 rounded bg-black/70 border border-white/20 flex items-center justify-center text-white">
                              {isVideo ? (
                                <Play className="w-3 h-3 fill-white" />
                              ) : (
                                <Layers className="w-3 h-3" />
                              )}
                            </div>
                          )}

                          {/* Caption & engagement overlay */}
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-2.5 pt-8">
                            {item.caption && (
                              <p className="text-[11px] text-white/90 line-clamp-2 leading-snug mb-1">
                                {item.caption}
                              </p>
                            )}
                            <div className="flex items-center justify-between text-[10px] font-mono text-white/70">
                              <div className="flex items-center gap-2">
                                {typeof item.likeCount === 'number' && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <Heart className="w-2.5 h-2.5 text-rose-400" />
                                    {item.likeCount}
                                  </span>
                                )}
                                {typeof item.commentsCount === 'number' && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <MessageCircle className="w-2.5 h-2.5 text-cyan-300" />
                                    {item.commentsCount}
                                  </span>
                                )}
                              </div>
                              <span>{formatDate(item.timestamp)}</span>
                            </div>
                          </div>
                        </div>
                      );

                      return safePermalink ? (
                        <a
                          key={item.id}
                          href={safePermalink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block focus:outline-none focus:ring-2 focus:ring-rose-400 rounded-lg"
                        >
                          {cardContent}
                        </a>
                      ) : (
                        <div key={item.id}>{cardContent}</div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
