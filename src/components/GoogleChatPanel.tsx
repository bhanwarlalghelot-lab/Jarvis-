import React, { useState, useEffect, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  MessagesSquare,
  Send,
  Plus,
  Trash2,
  Edit3,
  X,
  RefreshCw,
  LogOut,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  Users,
  SmilePlus,
  ExternalLink,
  Hash,
} from 'lucide-react';
import { GoogleChatSpace, GoogleChatMessage, GoogleChatMember } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';
import { soundFX } from '../utils/audioEffects';

const CHAT_CONSOLE_CONFIG_URL =
  'https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=gen-lang-client-0920009990';

const QUICK_REACTIONS = ['👍', '🚀', '✅', '👏', '❤️'];

interface GoogleChatPanelProps {
  isOpen: boolean;
  onClose: () => void;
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

type PendingChatMutation =
  | {
      type: 'create_space';
      displayName: string;
      description: string;
    }
  | {
      type: 'send_message';
      spaceName: string;
      spaceLabel: string;
      text: string;
    }
  | {
      type: 'update_message';
      spaceName: string;
      message: GoogleChatMessage;
      text: string;
    }
  | {
      type: 'delete_message';
      spaceName: string;
      message: GoogleChatMessage;
    }
  | {
      type: 'add_reaction';
      spaceName: string;
      message: GoogleChatMessage;
      unicode: string;
    };

const extractSpaceId = (name: string) => name.replace(/^spaces\//, '');
const extractMessageId = (name: string) => name.split('/messages/').pop() || name;

const getSpaceDisplayLabel = (space?: GoogleChatSpace | null) => {
  if (!space) return 'Space';
  if (space.displayName) return space.displayName;
  if (space.spaceType === 'DIRECT_MESSAGE') return 'Direct Message';
  if (space.spaceType === 'GROUP_CHAT') return 'Group Chat';
  return extractSpaceId(space.name);
};

export const GoogleChatPanel: React.FC<GoogleChatPanelProps> = ({
  isOpen,
  onClose,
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
  const [spaces, setSpaces] = useState<GoogleChatSpace[]>([]);
  const [activeSpaceName, setActiveSpaceName] = useState<string>('');
  const [messages, setMessages] = useState<GoogleChatMessage[]>([]);
  const [members, setMembers] = useState<GoogleChatMember[]>([]);
  const [showMembers, setShowMembers] = useState(false);

  const [loadingSpaces, setLoadingSpaces] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  const [showCreateSpace, setShowCreateSpace] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState('');
  const [newSpaceDesc, setNewSpaceDesc] = useState('');

  const [draftMessage, setDraftMessage] = useState('');
  const [editingMsgName, setEditingMsgName] = useState<string | null>(null);
  const [editMsgText, setEditMsgText] = useState('');

  const [pendingMutation, setPendingMutation] = useState<PendingChatMutation | null>(null);
  const [mutating, setMutating] = useState(false);

  const fetchSpaces = useCallback(async () => {
    if (!token) return;
    setLoadingSpaces(true);
    setError(null);
    setErrorStatus(null);
    try {
      const res = await fetch('/api/gchat/spaces', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setErrorStatus(res.status);
        throw new Error(data.error || 'Failed to load Google Chat spaces.');
      }
      const list: GoogleChatSpace[] = Array.isArray(data.spaces) ? data.spaces : [];
      setSpaces(list);
      setActiveSpaceName((prev) => {
        if (prev && list.some((s) => s.name === prev)) return prev;
        return list[0]?.name || '';
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to load Google Chat spaces.');
    } finally {
      setLoadingSpaces(false);
    }
  }, [token, onAuthExpired]);

  const fetchMessages = useCallback(
    async (spaceName: string) => {
      if (!token || !spaceName) return;
      setLoadingMessages(true);
      setError(null);
      setErrorStatus(null);
      try {
        const spaceId = encodeURIComponent(extractSpaceId(spaceName));
        const res = await fetch(`/api/gchat/spaces/${spaceId}/messages`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          onAuthExpired();
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          setErrorStatus(res.status);
          throw new Error(data.error || 'Failed to load messages.');
        }
        const list: GoogleChatMessage[] = Array.isArray(data.messages) ? data.messages : [];
        // API returns newest first when ordered by createTime desc; display chronologically
        setMessages([...list].reverse());
      } catch (err: any) {
        setError(err?.message || 'Unable to load space messages.');
      } finally {
        setLoadingMessages(false);
      }
    },
    [token, onAuthExpired]
  );

  const fetchMembers = useCallback(
    async (spaceName: string) => {
      if (!token || !spaceName) return;
      setLoadingMembers(true);
      try {
        const spaceId = encodeURIComponent(extractSpaceId(spaceName));
        const res = await fetch(`/api/gchat/spaces/${spaceId}/members`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          onAuthExpired();
          return;
        }
        const data = await res.json();
        if (res.ok) {
          setMembers(Array.isArray(data.memberships) ? data.memberships : []);
        }
      } catch {
        // Non-blocking member list fetch
      } finally {
        setLoadingMembers(false);
      }
    },
    [token, onAuthExpired]
  );

  useEffect(() => {
    if (isOpen && token && !needsAuth) {
      void fetchSpaces();
    }
  }, [isOpen, token, needsAuth, fetchSpaces]);

  useEffect(() => {
    if (isOpen && token && !needsAuth && activeSpaceName) {
      void fetchMessages(activeSpaceName);
      if (showMembers) {
        void fetchMembers(activeSpaceName);
      }
    }
  }, [isOpen, token, needsAuth, activeSpaceName, showMembers, fetchMessages, fetchMembers]);

  if (!isOpen) return null;

  const activeSpace = spaces.find((s) => s.name === activeSpaceName) || null;
  const isChatConfigError =
    errorStatus === 404 ||
    (error ? /chat app not found|configure the app|hangouts-chat/i.test(error) : false);

  const executeConfirmedMutation = async () => {
    if (!token || !pendingMutation) return;
    setMutating(true);
    setError(null);
    setErrorStatus(null);

    try {
      if (pendingMutation.type === 'create_space') {
        const res = await fetch('/api/gchat/spaces', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            displayName: pendingMutation.displayName,
            description: pendingMutation.description,
          }),
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const created: GoogleChatSpace & { error?: string } = await res.json();
        if (!res.ok) {
          setErrorStatus(res.status);
          throw new Error(created.error || 'Failed to create Google Chat space.');
        }
        setSpaces((prev) => [created, ...prev]);
        setActiveSpaceName(created.name);
        setNewSpaceName('');
        setNewSpaceDesc('');
        setShowCreateSpace(false);
      } else if (pendingMutation.type === 'send_message') {
        const spaceId = encodeURIComponent(extractSpaceId(pendingMutation.spaceName));
        const res = await fetch(`/api/gchat/spaces/${spaceId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ text: pendingMutation.text }),
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const created: GoogleChatMessage & { error?: string } = await res.json();
        if (!res.ok) {
          setErrorStatus(res.status);
          throw new Error(created.error || 'Failed to send Google Chat message.');
        }
        setMessages((prev) => [...prev, created]);
        setDraftMessage('');
      } else if (pendingMutation.type === 'update_message') {
        const spaceId = encodeURIComponent(extractSpaceId(pendingMutation.spaceName));
        const messageId = encodeURIComponent(extractMessageId(pendingMutation.message.name));
        const res = await fetch(`/api/gchat/spaces/${spaceId}/messages/${messageId}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ text: pendingMutation.text }),
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const updated: GoogleChatMessage & { error?: string } = await res.json();
        if (!res.ok) {
          setErrorStatus(res.status);
          throw new Error(updated.error || 'Failed to update Google Chat message.');
        }
        setMessages((prev) =>
          prev.map((m) => (m.name === updated.name ? updated : m))
        );
        setEditingMsgName(null);
      } else if (pendingMutation.type === 'delete_message') {
        const spaceId = encodeURIComponent(extractSpaceId(pendingMutation.spaceName));
        const messageId = encodeURIComponent(extractMessageId(pendingMutation.message.name));
        const res = await fetch(`/api/gchat/spaces/${spaceId}/messages/${messageId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorStatus(res.status);
          throw new Error(data.error || 'Failed to delete Google Chat message.');
        }
        setMessages((prev) => prev.filter((m) => m.name !== pendingMutation.message.name));
      } else if (pendingMutation.type === 'add_reaction') {
        const spaceId = encodeURIComponent(extractSpaceId(pendingMutation.spaceName));
        const messageId = encodeURIComponent(extractMessageId(pendingMutation.message.name));
        const res = await fetch(`/api/gchat/spaces/${spaceId}/messages/${messageId}/reactions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ unicode: pendingMutation.unicode }),
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorStatus(res.status);
          throw new Error(data.error || 'Failed to add reaction.');
        }
        await fetchMessages(pendingMutation.spaceName);
      }
      soundFX.play('receive');
    } catch (err: any) {
      setError(err?.message || 'Google Chat operation failed.');
      soundFX.play('error');
    } finally {
      setMutating(false);
      setPendingMutation(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div
        id="google-chat-panel"
        className="w-full max-w-2xl bg-gray-950/95 border-l border-cyan-500/40 p-5 sm:p-6 text-cyan-100 flex flex-col h-full shadow-2xl overflow-hidden relative"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3 mb-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-950 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
              <MessagesSquare className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-tech font-bold text-sm sm:text-base text-cyan-300 tracking-wider">
                GOOGLE CHAT COMMAND
              </h2>
              <p className="text-[11px] text-cyan-500/70 font-mono">
                SPACES • MESSAGES • WORKSPACE COMMS
              </p>
            </div>
          </div>

          <button
            id="close-chat-panel-btn"
            onClick={() => {
              soundFX.play('click');
              onClose();
            }}
            className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400 transition-colors"
            title="Close Google Chat panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Loading State */}
        {isCheckingAuth && (
          <div className="flex-1 flex flex-col items-center justify-center py-12 gap-3 text-cyan-400">
            <RefreshCw className="w-7 h-7 animate-spin" />
            <p className="text-xs font-tech tracking-wider">
              VERIFYING GOOGLE CHAT SESSION...
            </p>
          </div>
        )}

        {/* Signed-Out Connect Screen */}
        {!isCheckingAuth && needsAuth && (
          <div className="my-auto rounded-2xl bg-gray-900/80 border border-cyan-500/30 p-6 text-center space-y-5 overflow-y-auto">
            <div className="w-12 h-12 rounded-2xl bg-cyan-950 border border-cyan-400/40 flex items-center justify-center mx-auto text-cyan-300">
              <MessagesSquare className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h3 className="font-tech text-base font-bold text-white tracking-wide">
                Connect Google Chat
              </h3>
              <p className="text-xs text-cyan-200/75 leading-relaxed max-w-md mx-auto">
                Sign in with your Google Workspace account to browse spaces, read messages,
                send replies, and collaborate directly from J.A.R.V.I.S.
              </p>
              <p className="text-[11px] text-amber-300/85 bg-amber-950/40 border border-amber-500/30 rounded-xl px-3 py-2 max-w-md mx-auto">
                Note: Calling the Google Chat API requires a Business or Enterprise Google Workspace
                account and a configured Chat app in Google Cloud Console.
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

        {/* Authenticated Chat Workspace */}
        {!isCheckingAuth && !needsAuth && (
          <div className="flex-1 flex flex-col min-h-0 space-y-3">
            {/* Connected User Bar */}
            <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/30 px-4 py-2 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="truncate">
                  <div className="text-xs font-semibold text-emerald-200 truncate">
                    {user?.displayName || user?.email || 'Google Chat Connected'}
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

            {/* Spaces Selector + Controls */}
            <div className="space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-tech text-cyan-400 tracking-wider">
                  CHAT SPACES
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowCreateSpace((v) => !v)}
                    className="px-2.5 py-1 rounded-lg bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-500/35 text-[10px] font-tech text-cyan-300 flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>NEW SPACE</span>
                  </button>
                  {activeSpaceName && (
                    <button
                      type="button"
                      onClick={() => setShowMembers((v) => !v)}
                      className={`px-2.5 py-1 rounded-lg border text-[10px] font-tech flex items-center gap-1 ${
                        showMembers
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-gray-900 border-cyan-500/25 text-cyan-400 hover:border-cyan-400/50'
                      }`}
                    >
                      <Users className="w-3 h-3" />
                      <span>MEMBERS</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      void fetchSpaces();
                      if (activeSpaceName) void fetchMessages(activeSpaceName);
                    }}
                    disabled={loadingSpaces || loadingMessages}
                    className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400"
                    title="Refresh Google Chat"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingSpaces || loadingMessages ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>
              </div>

              {showCreateSpace && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newSpaceName.trim()) return;
                    setPendingMutation({
                      type: 'create_space',
                      displayName: newSpaceName.trim(),
                      description: newSpaceDesc.trim(),
                    });
                  }}
                  className="rounded-xl bg-gray-900/90 border border-cyan-500/30 p-3 space-y-2"
                >
                  <input
                    type="text"
                    value={newSpaceName}
                    onChange={(e) => setNewSpaceName(e.target.value)}
                    placeholder="New space name (e.g. Stark Engineering)..."
                    className="w-full rounded-lg bg-gray-950 border border-cyan-500/30 text-xs text-cyan-100 px-3 py-1.5 outline-none focus:border-cyan-400"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newSpaceDesc}
                      onChange={(e) => setNewSpaceDesc(e.target.value)}
                      placeholder="Description (optional)"
                      className="flex-1 rounded-lg bg-gray-950 border border-cyan-500/25 text-xs text-cyan-100 px-3 py-1.5 outline-none focus:border-cyan-400"
                    />
                    <button
                      type="submit"
                      disabled={!newSpaceName.trim()}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-gray-950 font-tech font-bold text-xs shrink-0"
                    >
                      CREATE
                    </button>
                  </div>
                </form>
              )}

              {spaces.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {spaces.map((space) => (
                    <button
                      key={space.name}
                      type="button"
                      onClick={() => {
                        soundFX.play('click');
                        setActiveSpaceName(space.name);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-tech border flex items-center gap-1 transition-all ${
                        space.name === activeSpaceName
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-gray-900 border-cyan-500/20 text-cyan-400/75 hover:border-cyan-400/50'
                      }`}
                    >
                      <Hash className="w-3 h-3 shrink-0" />
                      <span className="truncate max-w-[160px]">{getSpaceDisplayLabel(space)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Members Strip */}
            {showMembers && activeSpaceName && (
              <div className="rounded-xl bg-gray-900/75 border border-cyan-500/25 p-3 shrink-0">
                <div className="text-[10px] font-tech text-cyan-400 mb-2">
                  SPACE MEMBERS {loadingMembers ? '(LOADING...)' : `(${members.length})`}
                </div>
                {!loadingMembers && members.length === 0 ? (
                  <p className="text-xs text-cyan-300/70">No member records visible.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                    {members.map((m) => (
                      <span
                        key={m.name}
                        className="px-2 py-0.5 rounded bg-gray-950 border border-cyan-500/20 text-[11px] text-cyan-200"
                      >
                        {m.member?.displayName || m.member?.name || m.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Error State (including Chat App 404 configuration guidance) */}
            {error && (
              <div className="rounded-xl bg-amber-950/60 border border-amber-500/45 p-3.5 text-xs text-amber-100 space-y-2 shrink-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-medium text-amber-100">{error}</p>
                      {isChatConfigError && (
                        <p className="text-[11px] text-amber-200/85 leading-relaxed">
                          Google Chat requires a Business or Enterprise Google Workspace account AND
                          one-time Chat app configuration (App name, Avatar URL, and Description) in
                          Google Cloud Console before API requests succeed.
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => (activeSpaceName ? void fetchMessages(activeSpaceName) : void fetchSpaces())}
                    className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-tech text-[10px] shrink-0"
                  >
                    RETRY
                  </button>
                </div>
                {isChatConfigError && (
                  <a
                    href={CHAT_CONSOLE_CONFIG_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-[11px] font-tech text-amber-100 transition-colors"
                  >
                    <span>Configure Google Chat App in Cloud Console</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

            {/* Loading Skeleton */}
            {(loadingSpaces || loadingMessages) && (
              <div className="flex-1 space-y-2.5 overflow-y-auto">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-20 rounded-xl bg-gray-900/70 border border-cyan-500/15 animate-pulse"
                  />
                ))}
              </div>
            )}

            {/* Empty State */}
            {!loadingSpaces && !loadingMessages && !error && spaces.length === 0 && (
              <div className="flex-1 flex items-center justify-center">
                <div className="rounded-2xl bg-gray-900/60 border border-cyan-500/20 p-6 text-center text-xs text-cyan-300/75 max-w-sm">
                  No Google Chat spaces found for this Google Workspace account yet. Create a space
                  above or ensure your Workspace account has access to Google Chat.
                </div>
              </div>
            )}

            {/* Messages Feed */}
            {!loadingSpaces && !loadingMessages && activeSpaceName && (
              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-0">
                {!error && messages.length === 0 ? (
                  <div className="rounded-2xl bg-gray-900/60 border border-cyan-500/20 p-6 text-center text-xs text-cyan-300/75">
                    No messages in "{getSpaceDisplayLabel(activeSpace)}" yet. Send the first message below.
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isEditing = editingMsgName === msg.name;
                    const senderLabel =
                      msg.sender?.displayName ||
                      (msg.sender?.type === 'BOT' ? 'Chat App' : 'Workspace User');
                    return (
                      <div
                        key={msg.name}
                        className="rounded-xl bg-gray-900/75 border border-cyan-500/20 hover:border-cyan-400/40 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-semibold text-cyan-300 truncate">
                              {senderLabel}
                            </span>
                            {msg.createTime && (
                              <span className="text-[10px] font-mono text-cyan-500/70 shrink-0">
                                {new Date(msg.createTime).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsgName(msg.name);
                                setEditMsgText(msg.text || '');
                              }}
                              className="p-1 rounded hover:bg-cyan-950 text-cyan-400/75 hover:text-cyan-200"
                              title="Edit message"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingMutation({
                                  type: 'delete_message',
                                  spaceName: activeSpaceName,
                                  message: msg,
                                })
                              }
                              className="p-1 rounded hover:bg-red-950/70 text-cyan-400/70 hover:text-red-400"
                              title="Delete message"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isEditing ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={editMsgText}
                              onChange={(e) => setEditMsgText(e.target.value)}
                              className="w-full rounded-lg bg-gray-950 border border-cyan-500/40 text-xs text-cyan-100 px-2.5 py-1.5 outline-none"
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingMsgName(null)}
                                className="px-2.5 py-1 rounded-lg bg-gray-800 text-xs text-cyan-300"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={!editMsgText.trim()}
                                onClick={() =>
                                  setPendingMutation({
                                    type: 'update_message',
                                    spaceName: activeSpaceName,
                                    message: msg,
                                    text: editMsgText.trim(),
                                  })
                                }
                                className="px-3 py-1 rounded-lg bg-cyan-500 text-gray-950 font-tech font-bold text-xs disabled:opacity-40"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs sm:text-sm text-gray-100 whitespace-pre-wrap break-words">
                            {msg.text || msg.formattedText || '(Attachment or card message)'}
                          </p>
                        )}

                        {/* Reactions */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {msg.emojiReactionSummaries?.map((r, idx) => (
                            <span
                              key={`${msg.name}-rx-${idx}`}
                              className="px-1.5 py-0.5 rounded bg-cyan-950/70 border border-cyan-500/30 text-[11px]"
                            >
                              {r.emoji?.unicode} {r.reactionCount ?? 1}
                            </span>
                          ))}
                          <div className="flex items-center gap-0.5 ml-auto">
                            <SmilePlus className="w-3 h-3 text-cyan-500/60 mr-1" />
                            {QUICK_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() =>
                                  setPendingMutation({
                                    type: 'add_reaction',
                                    spaceName: activeSpaceName,
                                    message: msg,
                                    unicode: emoji,
                                  })
                                }
                                className="px-1.5 py-0.5 rounded hover:bg-cyan-950 text-xs transition-colors"
                                title={`React with ${emoji}`}
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Message Composer */}
            {activeSpaceName && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!draftMessage.trim()) return;
                  setPendingMutation({
                    type: 'send_message',
                    spaceName: activeSpaceName,
                    spaceLabel: getSpaceDisplayLabel(activeSpace),
                    text: draftMessage.trim(),
                  });
                }}
                className="flex items-center gap-2 pt-2 border-t border-cyan-500/20 shrink-0"
              >
                <input
                  id="gchat-message-input"
                  type="text"
                  value={draftMessage}
                  onChange={(e) => setDraftMessage(e.target.value)}
                  placeholder={`Message #${getSpaceDisplayLabel(activeSpace)}...`}
                  className="flex-1 rounded-xl bg-gray-900 border border-cyan-500/30 focus:border-cyan-400 text-xs sm:text-sm text-cyan-100 px-3.5 py-2.5 outline-none"
                />
                <button
                  id="gchat-send-btn"
                  type="submit"
                  disabled={!draftMessage.trim()}
                  className="px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-gray-950 font-tech font-bold text-xs flex items-center gap-1.5 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>SEND</span>
                </button>
              </form>
            )}
          </div>
        )}

        {/* Mandatory Confirmation Modal for All Mutating / Destructive Actions */}
        {pendingMutation && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl bg-gray-950 border border-amber-500/50 p-5 space-y-4 shadow-2xl">
              <div className="flex items-center gap-2.5 text-amber-300">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h4 className="font-tech font-bold text-sm tracking-wider">
                  {pendingMutation.type === 'delete_message'
                    ? 'CONFIRM DELETE MESSAGE'
                    : pendingMutation.type === 'send_message'
                    ? 'CONFIRM SEND CHAT MESSAGE'
                    : pendingMutation.type === 'update_message'
                    ? 'CONFIRM EDIT CHAT MESSAGE'
                    : pendingMutation.type === 'create_space'
                    ? 'CONFIRM CREATE CHAT SPACE'
                    : 'CONFIRM ADD REACTION'}
                </h4>
              </div>

              <p className="text-xs text-gray-200 leading-relaxed">
                {pendingMutation.type === 'delete_message' &&
                  `Delete message "${(pendingMutation.message.text || '').slice(0, 80)}" from Google Chat? This action cannot be undone.`}
                {pendingMutation.type === 'send_message' &&
                  `Send message "${pendingMutation.text}" to Google Chat space "${pendingMutation.spaceLabel}"?`}
                {pendingMutation.type === 'update_message' &&
                  `Update this Google Chat message to "${pendingMutation.text}"?`}
                {pendingMutation.type === 'create_space' &&
                  `Create new Google Chat space "${pendingMutation.displayName}"?`}
                {pendingMutation.type === 'add_reaction' &&
                  `Add ${pendingMutation.unicode} reaction to message "${(pendingMutation.message.text || '').slice(0, 60)}"?`}
              </p>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => setPendingMutation(null)}
                  className="px-4 py-2 rounded-xl bg-gray-900 hover:bg-gray-800 border border-cyan-500/30 text-xs font-tech text-cyan-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={executeConfirmedMutation}
                  className={`px-4 py-2 rounded-xl font-tech font-bold text-xs ${
                    pendingMutation.type === 'delete_message'
                      ? 'bg-red-500 hover:bg-red-400 text-white'
                      : 'bg-cyan-500 hover:bg-cyan-400 text-gray-950'
                  }`}
                >
                  {mutating ? 'Processing...' : 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
