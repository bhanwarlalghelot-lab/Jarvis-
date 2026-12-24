import React, { useState, useEffect, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  Video,
  X,
  Plus,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  LogOut,
  Users,
  Settings2,
  PhoneOff,
  Search,
  AlertTriangle,
  CalendarClock,
  ShieldCheck,
} from 'lucide-react';
import {
  MeetSpace,
  MeetConferenceRecord,
  MeetParticipant,
  MeetAccessType,
  MeetEntryPointAccess,
} from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';
import { soundFX } from '../utils/audioEffects';

interface GoogleMeetPanelProps {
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
  onSpaceCreated?: (space: MeetSpace) => void;
}

interface PendingMutation {
  type: 'update_settings' | 'end_conference';
  spaceName: string;
  meetingCode: string;
  accessType?: MeetAccessType;
  entryPointAccess?: MeetEntryPointAccess;
}

export const GoogleMeetPanel: React.FC<GoogleMeetPanelProps> = ({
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
  onSpaceCreated,
}) => {
  const [conferences, setConferences] = useState<MeetConferenceRecord[]>([]);
  const [loadingConferences, setLoadingConferences] = useState(false);
  const [conferencesError, setConferencesError] = useState<string | null>(null);

  const [creatingSpace, setCreatingSpace] = useState(false);
  const [newAccessType, setNewAccessType] = useState<MeetAccessType>('TRUSTED');
  const [newEntryPoint, setNewEntryPoint] = useState<MeetEntryPointAccess>('ALL');
  const [activeSpace, setActiveSpace] = useState<MeetSpace | null>(null);
  const [spaceError, setSpaceError] = useState<string | null>(null);

  const [lookupCode, setLookupCode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);

  const [editAccessType, setEditAccessType] = useState<MeetAccessType>('TRUSTED');
  const [editEntryPoint, setEditEntryPoint] = useState<MeetEntryPointAccess>('ALL');
  const [mutating, setMutating] = useState(false);
  const [mutationSuccess, setMutationSuccess] = useState<string | null>(null);
  const [pendingMutation, setPendingMutation] = useState<PendingMutation | null>(null);

  const [expandedRecord, setExpandedRecord] = useState<string | null>(null);
  const [participantsByRecord, setParticipantsByRecord] = useState<Record<string, MeetParticipant[]>>({});
  const [loadingParticipants, setLoadingParticipants] = useState<string | null>(null);

  const [copiedUri, setCopiedUri] = useState(false);

  const fetchConferences = useCallback(async () => {
    if (!token) return;
    setLoadingConferences(true);
    setConferencesError(null);
    try {
      const res = await fetch('/api/meet/conferences', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load Google Meet conference records.');
      }
      setConferences(data.conferenceRecords || []);
    } catch (err: any) {
      setConferencesError(err?.message || 'Unable to load conference records.');
    } finally {
      setLoadingConferences(false);
    }
  }, [token, onAuthExpired]);

  useEffect(() => {
    if (isOpen && token && !needsAuth) {
      fetchConferences();
    }
  }, [isOpen, token, needsAuth, fetchConferences]);

  if (!isOpen) return null;

  const handleCreateSpace = async () => {
    if (!token) return;
    setCreatingSpace(true);
    setSpaceError(null);
    setMutationSuccess(null);
    try {
      const res = await fetch('/api/meet/spaces', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          config: {
            accessType: newAccessType,
            entryPointAccess: newEntryPoint,
          },
        }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not create Google Meet space.');
      }
      setActiveSpace(data);
      setEditAccessType(data.config?.accessType || newAccessType);
      setEditEntryPoint(data.config?.entryPointAccess || newEntryPoint);
      soundFX.play('receive');
      onSpaceCreated?.(data);
    } catch (err: any) {
      setSpaceError(err?.message || 'Failed to create Meet space.');
      soundFX.play('error');
    } finally {
      setCreatingSpace(false);
    }
  };

  const handleLookupSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !lookupCode.trim()) return;
    setLookingUp(true);
    setSpaceError(null);
    setMutationSuccess(null);
    try {
      const cleanCode = lookupCode.trim().replace(/^https?:\/\/meet\.google\.com\//i, '').split('?')[0];
      const res = await fetch(`/api/meet/spaces/${encodeURIComponent(cleanCode)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Meeting space not found.');
      }
      setActiveSpace(data);
      setEditAccessType(data.config?.accessType || 'TRUSTED');
      setEditEntryPoint(data.config?.entryPointAccess || 'ALL');
      soundFX.play('receive');
    } catch (err: any) {
      setSpaceError(err?.message || 'Unable to inspect Meet space.');
      soundFX.play('error');
    } finally {
      setLookingUp(false);
    }
  };

  const executeConfirmedMutation = async () => {
    if (!token || !pendingMutation) return;
    setMutating(true);
    setSpaceError(null);
    setMutationSuccess(null);
    const spaceId = pendingMutation.spaceName.replace(/^spaces\//, '');

    try {
      if (pendingMutation.type === 'update_settings') {
        const res = await fetch(`/api/meet/spaces/${encodeURIComponent(spaceId)}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            accessType: pendingMutation.accessType,
            entryPointAccess: pendingMutation.entryPointAccess,
          }),
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to update space settings.');
        }
        setActiveSpace(data);
        setMutationSuccess(`Updated settings for ${data.meetingCode}.`);
      } else if (pendingMutation.type === 'end_conference') {
        const res = await fetch(`/api/meet/spaces/${encodeURIComponent(spaceId)}/end`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to end active conference.');
        }
        setMutationSuccess(`Active conference ended for ${pendingMutation.meetingCode}.`);
        fetchConferences();
      }
      soundFX.play('receive');
    } catch (err: any) {
      setSpaceError(err?.message || 'Operation failed.');
      soundFX.play('error');
    } finally {
      setMutating(false);
      setPendingMutation(null);
    }
  };

  const toggleParticipants = async (recordName: string) => {
    if (expandedRecord === recordName) {
      setExpandedRecord(null);
      return;
    }
    setExpandedRecord(recordName);
    if (participantsByRecord[recordName] || !token) return;

    const recordId = recordName.replace(/^conferenceRecords\//, '');
    setLoadingParticipants(recordName);
    try {
      const res = await fetch(`/api/meet/conferences/${encodeURIComponent(recordId)}/participants`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await res.json();
      if (res.ok) {
        setParticipantsByRecord((prev) => ({
          ...prev,
          [recordName]: data.participants || [],
        }));
      }
    } catch {
      // Handled gracefully
    } finally {
      setLoadingParticipants(null);
    }
  };

  const copyMeetingUri = (uri: string) => {
    navigator.clipboard.writeText(uri);
    setCopiedUri(true);
    soundFX.play('click');
    setTimeout(() => setCopiedUri(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div
        id="google-meet-panel"
        className="w-full max-w-xl bg-gray-950/95 border-l border-cyan-500/40 p-5 sm:p-6 text-cyan-100 flex flex-col h-full shadow-2xl overflow-y-auto relative"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-950/80 border border-emerald-400/40 flex items-center justify-center text-emerald-400">
              <Video className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-tech font-bold text-sm sm:text-base text-cyan-300 tracking-wider">
                GOOGLE MEET COMMAND
              </h2>
              <p className="text-[11px] text-cyan-500/70 font-mono">
                SPACES • SETTINGS • CONFERENCE LOGS
              </p>
            </div>
          </div>

          <button
            id="close-meet-panel-btn"
            onClick={() => {
              soundFX.play('click');
              onClose();
            }}
            className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400 transition-colors"
            title="Close Google Meet panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Loading State */}
        {isCheckingAuth && (
          <div className="flex-1 flex flex-col items-center justify-center py-12 gap-3 text-cyan-400">
            <RefreshCw className="w-7 h-7 animate-spin" />
            <p className="text-xs font-tech tracking-wider">VERIFYING GOOGLE WORKSPACE SESSION...</p>
          </div>
        )}

        {/* Signed-Out Connect Screen */}
        {!isCheckingAuth && needsAuth && (
          <div className="my-auto rounded-2xl bg-gray-900/80 border border-cyan-500/30 p-6 text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-cyan-950 border border-cyan-400/40 flex items-center justify-center mx-auto text-cyan-300">
              <Video className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h3 className="font-tech text-base font-bold text-white tracking-wide">
                Connect Google Meet
              </h3>
              <p className="text-xs text-cyan-200/75 leading-relaxed max-w-sm mx-auto">
                Sign in with your Google account to unlock instant Google Meet space creation,
                live conference history, participant logs, and meeting access controls.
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

        {/* Authenticated Google Meet Workspace */}
        {!isCheckingAuth && !needsAuth && (
          <div className="space-y-6">
            {/* Connected User Bar */}
            <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/30 px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="truncate">
                  <div className="text-xs font-semibold text-emerald-200 truncate">
                    {user?.displayName || user?.email || 'Google Workspace Connected'}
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

            {/* Create New Meet Space */}
            <section className="rounded-2xl bg-gray-900/70 border border-cyan-500/25 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-tech font-bold text-cyan-300 tracking-wider flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-cyan-400" />
                  CREATE INSTANT MEET SPACE
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-tech text-cyan-400/80 mb-1">
                    ACCESS TYPE
                  </label>
                  <select
                    value={newAccessType}
                    onChange={(e) => setNewAccessType(e.target.value as MeetAccessType)}
                    className="w-full rounded-lg bg-gray-950 border border-cyan-500/30 text-xs text-cyan-100 px-2.5 py-2 outline-none focus:border-cyan-400"
                  >
                    <option value="OPEN">Open (Anyone with link)</option>
                    <option value="TRUSTED">Trusted (Workspace & invited)</option>
                    <option value="RESTRICTED">Restricted (Invited only)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-tech text-cyan-400/80 mb-1">
                    ENTRY POINTS
                  </label>
                  <select
                    value={newEntryPoint}
                    onChange={(e) => setNewEntryPoint(e.target.value as MeetEntryPointAccess)}
                    className="w-full rounded-lg bg-gray-950 border border-cyan-500/30 text-xs text-cyan-100 px-2.5 py-2 outline-none focus:border-cyan-400"
                  >
                    <option value="ALL">All entry points</option>
                    <option value="CREATOR_APP_ONLY">Creator app only</option>
                  </select>
                </div>
              </div>

              <button
                id="create-meet-space-btn"
                type="button"
                disabled={creatingSpace}
                onClick={handleCreateSpace}
                className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-gray-950 font-tech font-bold text-xs flex items-center justify-center gap-2 transition-all"
              >
                {creatingSpace ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>INITIALIZING MEET SPACE...</span>
                  </>
                ) : (
                  <>
                    <Video className="w-4 h-4" />
                    <span>CREATE GOOGLE MEET SPACE</span>
                  </>
                )}
              </button>
            </section>

            {/* Inspect Space by Meeting Code */}
            <form
              onSubmit={handleLookupSpace}
              className="rounded-2xl bg-gray-900/50 border border-cyan-500/20 p-3.5 flex items-center gap-2"
            >
              <Search className="w-4 h-4 text-cyan-400 shrink-0" />
              <input
                type="text"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder="Inspect space by code (e.g. abc-defg-hij) or Meet URL"
                className="flex-1 bg-transparent text-xs text-cyan-100 placeholder:text-cyan-500/50 outline-none"
              />
              <button
                type="submit"
                disabled={lookingUp || !lookupCode.trim()}
                className="px-3 py-1.5 rounded-lg bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/40 text-[11px] font-tech text-cyan-300 disabled:opacity-40"
              >
                {lookingUp ? '...' : 'INSPECT'}
              </button>
            </form>

            {spaceError && (
              <div className="rounded-xl bg-red-950/60 border border-red-500/40 p-3 text-xs text-red-200 flex items-center justify-between gap-2">
                <span>{spaceError}</span>
                <button
                  type="button"
                  onClick={() => setSpaceError(null)}
                  className="text-red-300 hover:text-white text-[11px]"
                >
                  Dismiss
                </button>
              </div>
            )}

            {mutationSuccess && (
              <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/40 p-3 text-xs text-emerald-200">
                {mutationSuccess}
              </div>
            )}

            {/* Active / Inspected Space Card */}
            {activeSpace && (
              <section className="rounded-2xl bg-cyan-950/30 border border-cyan-400/40 p-4 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] font-tech text-cyan-400 tracking-wider">
                      MEETING SPACE READY
                    </div>
                    <div className="text-base font-mono font-bold text-white mt-0.5">
                      {activeSpace.meetingCode}
                    </div>
                    <a
                      href={activeSpace.meetingUri}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-cyan-300 hover:text-cyan-200 underline break-all inline-flex items-center gap-1 mt-1"
                    >
                      <span>{activeSpace.meetingUri}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyMeetingUri(activeSpace.meetingUri)}
                      className="px-2.5 py-1.5 rounded-lg bg-gray-900 border border-cyan-500/30 text-xs text-cyan-300 hover:border-cyan-400 flex items-center gap-1"
                    >
                      {copiedUri ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedUri ? 'Copied' : 'Copy'}</span>
                    </button>
                    <a
                      href={activeSpace.meetingUri}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-tech font-bold text-xs flex items-center gap-1"
                    >
                      <span>Join</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {/* Space Settings Controls (Requires Confirmation Modal) */}
                <div className="pt-3 border-t border-cyan-500/20 space-y-2.5">
                  <div className="text-[11px] font-tech text-cyan-300 flex items-center gap-1.5">
                    <Settings2 className="w-3.5 h-3.5 text-cyan-400" />
                    <span>SPACE ACCESS SETTINGS</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={editAccessType}
                      onChange={(e) => setEditAccessType(e.target.value as MeetAccessType)}
                      className="rounded-lg bg-gray-950 border border-cyan-500/30 text-xs text-cyan-100 px-2.5 py-1.5 outline-none"
                    >
                      <option value="OPEN">Open</option>
                      <option value="TRUSTED">Trusted</option>
                      <option value="RESTRICTED">Restricted</option>
                    </select>
                    <select
                      value={editEntryPoint}
                      onChange={(e) => setEditEntryPoint(e.target.value as MeetEntryPointAccess)}
                      className="rounded-lg bg-gray-950 border border-cyan-500/30 text-xs text-cyan-100 px-2.5 py-1.5 outline-none"
                    >
                      <option value="ALL">All entry points</option>
                      <option value="CREATOR_APP_ONLY">Creator app only</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setPendingMutation({
                          type: 'update_settings',
                          spaceName: activeSpace.name,
                          meetingCode: activeSpace.meetingCode,
                          accessType: editAccessType,
                          entryPointAccess: editEntryPoint,
                        })
                      }
                      className="flex-1 py-2 rounded-lg bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/40 text-xs font-tech text-cyan-200 transition-colors"
                    >
                      SAVE SETTINGS
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingMutation({
                          type: 'end_conference',
                          spaceName: activeSpace.name,
                          meetingCode: activeSpace.meetingCode,
                        })
                      }
                      className="px-3 py-2 rounded-lg bg-red-950/70 hover:bg-red-900/80 border border-red-500/40 text-xs font-tech text-red-200 flex items-center gap-1.5 transition-colors"
                    >
                      <PhoneOff className="w-3.5 h-3.5" />
                      <span>END CALL</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Recent Conference Records */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-tech font-bold text-cyan-300 tracking-wider flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-cyan-400" />
                  RECENT CONFERENCE RECORDS
                </h3>
                <button
                  type="button"
                  onClick={fetchConferences}
                  disabled={loadingConferences}
                  className="p-1 rounded hover:bg-cyan-950 text-cyan-400 transition-colors"
                  title="Refresh conference records"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingConferences ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {loadingConferences && (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-16 rounded-xl bg-gray-900/70 border border-cyan-500/15 animate-pulse"
                    />
                  ))}
                </div>
              )}

              {!loadingConferences && conferencesError && (
                <div className="rounded-xl bg-amber-950/50 border border-amber-500/40 p-3 text-xs text-amber-200 flex items-center justify-between gap-2">
                  <span>{conferencesError}</span>
                  <button
                    type="button"
                    onClick={fetchConferences}
                    className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-tech text-[10px]"
                  >
                    RETRY
                  </button>
                </div>
              )}

              {!loadingConferences && !conferencesError && conferences.length === 0 && (
                <div className="rounded-xl bg-gray-900/50 border border-cyan-500/15 p-5 text-center text-xs text-cyan-400/70">
                  No Google Meet conference records found for this account yet.
                </div>
              )}

              {!loadingConferences && !conferencesError && conferences.length > 0 && (
                <div className="space-y-2.5">
                  {conferences.map((rec) => {
                    const isExpanded = expandedRecord === rec.name;
                    const participants = participantsByRecord[rec.name] || [];
                    return (
                      <div
                        key={rec.name}
                        className="rounded-xl bg-gray-900/75 border border-cyan-500/20 p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-mono font-semibold text-cyan-200 truncate">
                              {rec.space ? rec.space.replace('spaces/', 'Space: ') : rec.name}
                            </div>
                            <div className="text-[11px] text-cyan-400/70 mt-0.5">
                              {rec.startTime
                                ? new Date(rec.startTime).toLocaleString()
                                : 'Start time unavailable'}
                              {rec.endTime ? ` — Ended ${new Date(rec.endTime).toLocaleTimeString()}` : ' • Active'}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleParticipants(rec.name)}
                            className="px-2.5 py-1 rounded-lg bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/30 text-[11px] font-tech text-cyan-300 flex items-center gap-1 shrink-0"
                          >
                            <Users className="w-3 h-3" />
                            <span>{isExpanded ? 'Hide' : 'Participants'}</span>
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="pt-2 border-t border-cyan-500/15 space-y-1">
                            {loadingParticipants === rec.name ? (
                              <p className="text-[11px] text-cyan-400/70">Loading participants...</p>
                            ) : participants.length === 0 ? (
                              <p className="text-[11px] text-cyan-400/60">No participant records returned.</p>
                            ) : (
                              participants.map((p) => {
                                const displayName =
                                  p.signedinUser?.displayName ||
                                  p.anonymousUser?.displayName ||
                                  p.phoneUser?.displayName ||
                                  'Participant';
                                return (
                                  <div
                                    key={p.name}
                                    className="text-[11px] text-cyan-100 flex items-center justify-between bg-gray-950/60 rounded px-2 py-1"
                                  >
                                    <span>{displayName}</span>
                                    {p.earliestStartTime && (
                                      <span className="text-[10px] text-cyan-500 font-mono">
                                        {new Date(p.earliestStartTime).toLocaleTimeString([], {
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })}
                                      </span>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* Explicit Confirmation Modal for Mutating Operations */}
        {pendingMutation && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl bg-gray-950 border border-amber-500/50 p-5 space-y-4 shadow-2xl">
              <div className="flex items-center gap-2.5 text-amber-300">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h4 className="font-tech font-bold text-sm tracking-wider">
                  {pendingMutation.type === 'end_conference'
                    ? 'CONFIRM END ACTIVE CONFERENCE'
                    : 'CONFIRM MEET SETTINGS UPDATE'}
                </h4>
              </div>

              <p className="text-xs text-gray-200 leading-relaxed">
                {pendingMutation.type === 'end_conference'
                  ? `Are you sure you want to end the active Google Meet conference in space "${pendingMutation.meetingCode}"? All active participants will be disconnected.`
                  : `Update Google Meet space "${pendingMutation.meetingCode}" access settings to Access Type: ${pendingMutation.accessType} and Entry Points: ${pendingMutation.entryPointAccess}?`}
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
                  className={`px-4 py-2 rounded-xl font-tech font-bold text-xs flex items-center gap-1.5 ${
                    pendingMutation.type === 'end_conference'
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
