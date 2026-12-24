import React, { useState, useEffect, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  HardDrive,
  Folder,
  FileText,
  Star,
  Trash2,
  Edit3,
  Plus,
  FolderPlus,
  Search,
  X,
  RefreshCw,
  LogOut,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  ChevronRight,
  Eye,
  Archive,
} from 'lucide-react';
import { GoogleDriveFile } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';
import { soundFX } from '../utils/audioEffects';

interface GoogleDrivePanelProps {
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

type DriveFilter = 'all' | 'folders' | 'starred';

type PendingDriveMutation =
  | {
      type: 'create_item';
      name: string;
      mimeType: string;
      content: string;
      parentId: string;
    }
  | {
      type: 'rename_item';
      file: GoogleDriveFile;
      nextName: string;
    }
  | {
      type: 'toggle_star';
      file: GoogleDriveFile;
      nextStarred: boolean;
    }
  | {
      type: 'update_content';
      file: GoogleDriveFile;
      content: string;
    }
  | {
      type: 'trash_item';
      file: GoogleDriveFile;
    }
  | {
      type: 'delete_item';
      file: GoogleDriveFile;
    };

const FOLDER_MIME = 'application/vnd.google-apps.folder';

const formatFileSize = (bytesStr?: string) => {
  if (!bytesStr) return '';
  const bytes = Number(bytesStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const getReadableMimeLabel = (mimeType: string) => {
  if (mimeType === FOLDER_MIME) return 'Folder';
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Doc';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheet';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mimeType.startsWith('text/')) return 'Text File';
  if (mimeType === 'application/json') return 'JSON';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('image/')) return 'Image';
  return mimeType.split('/').pop() || 'File';
};

const isPreviewableFile = (mimeType: string) =>
  mimeType.startsWith('text/') ||
  mimeType === 'application/json' ||
  mimeType === 'application/vnd.google-apps.document' ||
  mimeType === 'application/vnd.google-apps.spreadsheet' ||
  mimeType === 'application/vnd.google-apps.presentation';

const isEditableContentMime = (mimeType: string) =>
  mimeType.startsWith('text/') || mimeType === 'application/json';

export const GoogleDrivePanel: React.FC<GoogleDrivePanelProps> = ({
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
  const [files, setFiles] = useState<GoogleDriveFile[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<DriveFilter>('all');
  const [folderStack, setFolderStack] = useState<Array<{ id: string; name: string }>>([]);

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [createMode, setCreateMode] = useState<'none' | 'folder' | 'note'>('none');
  const [newName, setNewName] = useState('');
  const [newContent, setNewContent] = useState('');

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [previewFile, setPreviewFile] = useState<GoogleDriveFile | null>(null);
  const [previewContent, setPreviewContent] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [pendingMutation, setPendingMutation] = useState<PendingDriveMutation | null>(null);
  const [mutating, setMutating] = useState(false);

  const currentFolder = folderStack[folderStack.length - 1] || null;

  useEffect(() => {
    if (isOpen && initialQuery) {
      setSearchQuery(initialQuery);
    }
  }, [isOpen, initialQuery]);

  const fetchFiles = useCallback(
    async (opts?: { pageToken?: string; append?: boolean }) => {
      if (!token) return;
      const append = Boolean(opts?.append);
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({ filter });
        if (searchQuery.trim()) params.set('q', searchQuery.trim());
        if (currentFolder?.id && !searchQuery.trim()) params.set('folderId', currentFolder.id);
        if (opts?.pageToken) params.set('pageToken', opts.pageToken);

        const res = await fetch(`/api/drive/files?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          onAuthExpired();
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load Google Drive files.');
        }
        const loaded: GoogleDriveFile[] = Array.isArray(data.files) ? data.files : [];
        setFiles((prev) => (append ? [...prev, ...loaded] : loaded));
        setNextPageToken(data.nextPageToken || undefined);
      } catch (err: any) {
        setError(err?.message || 'Unable to load Google Drive files.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [token, filter, searchQuery, currentFolder?.id, onAuthExpired]
  );

  useEffect(() => {
    if (isOpen && token && !needsAuth) {
      void fetchFiles();
    }
  }, [isOpen, token, needsAuth, fetchFiles]);

  if (!isOpen) return null;

  const openPreview = async (file: GoogleDriveFile) => {
    if (!token) return;
    setPreviewFile(file);
    setPreviewContent('');
    setLoadingPreview(true);
    setError(null);
    try {
      const params = new URLSearchParams({ mimeType: file.mimeType });
      const res = await fetch(
        `/api/drive/files/${encodeURIComponent(file.id)}/content?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to read file content.');
      }
      setPreviewContent(typeof data.content === 'string' ? data.content : '');
    } catch (err: any) {
      setError(err?.message || 'Failed to preview Drive file.');
      setPreviewFile(null);
    } finally {
      setLoadingPreview(false);
    }
  };

  const executeConfirmedMutation = async () => {
    if (!token || !pendingMutation) return;
    setMutating(true);
    setError(null);

    try {
      if (pendingMutation.type === 'create_item') {
        const res = await fetch('/api/drive/files', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: pendingMutation.name,
            mimeType: pendingMutation.mimeType,
            content: pendingMutation.content,
            parentId: pendingMutation.parentId,
          }),
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const created: GoogleDriveFile & { error?: string } = await res.json();
        if (!res.ok) throw new Error(created.error || 'Failed to create Drive item.');
        setFiles((prev) => [created, ...prev]);
        setCreateMode('none');
        setNewName('');
        setNewContent('');
      } else if (pendingMutation.type === 'rename_item') {
        const res = await fetch(`/api/drive/files/${encodeURIComponent(pendingMutation.file.id)}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ name: pendingMutation.nextName }),
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const updated: GoogleDriveFile & { error?: string } = await res.json();
        if (!res.ok) throw new Error(updated.error || 'Failed to rename file.');
        setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
        setRenamingId(null);
      } else if (pendingMutation.type === 'toggle_star') {
        const res = await fetch(`/api/drive/files/${encodeURIComponent(pendingMutation.file.id)}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ starred: pendingMutation.nextStarred }),
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const updated: GoogleDriveFile & { error?: string } = await res.json();
        if (!res.ok) throw new Error(updated.error || 'Failed to update star status.');
        setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
      } else if (pendingMutation.type === 'update_content') {
        const res = await fetch(`/api/drive/files/${encodeURIComponent(pendingMutation.file.id)}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            content: pendingMutation.content,
            mimeType: pendingMutation.file.mimeType,
          }),
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const updated: GoogleDriveFile & { error?: string } = await res.json();
        if (!res.ok) throw new Error(updated.error || 'Failed to update file content.');
        setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
        setPreviewFile(null);
      } else if (pendingMutation.type === 'trash_item') {
        const res = await fetch(`/api/drive/files/${encodeURIComponent(pendingMutation.file.id)}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ trashed: true }),
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Failed to move file to Trash.');
        setFiles((prev) => prev.filter((f) => f.id !== pendingMutation.file.id));
      } else if (pendingMutation.type === 'delete_item') {
        const res = await fetch(`/api/drive/files/${encodeURIComponent(pendingMutation.file.id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Failed to delete file.');
        setFiles((prev) => prev.filter((f) => f.id !== pendingMutation.file.id));
      }
      soundFX.play('receive');
    } catch (err: any) {
      setError(err?.message || 'Google Drive operation failed.');
      soundFX.play('error');
    } finally {
      setMutating(false);
      setPendingMutation(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div
        id="google-drive-panel"
        className="w-full max-w-2xl bg-gray-950/95 border-l border-cyan-500/40 p-5 sm:p-6 text-cyan-100 flex flex-col h-full shadow-2xl overflow-y-auto relative"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3 mb-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-950 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
              <HardDrive className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-tech font-bold text-sm sm:text-base text-cyan-300 tracking-wider">
                GOOGLE DRIVE VAULT
              </h2>
              <p className="text-[11px] text-cyan-500/70 font-mono">
                FILES • FOLDERS • CLOUD STORAGE
              </p>
            </div>
          </div>

          <button
            id="close-drive-panel-btn"
            onClick={() => {
              soundFX.play('click');
              onClose();
            }}
            className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400 transition-colors"
            title="Close Google Drive panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Loading */}
        {isCheckingAuth && (
          <div className="flex-1 flex flex-col items-center justify-center py-12 gap-3 text-cyan-400">
            <RefreshCw className="w-7 h-7 animate-spin" />
            <p className="text-xs font-tech tracking-wider">
              VERIFYING GOOGLE DRIVE SESSION...
            </p>
          </div>
        )}

        {/* Signed-Out Connect Screen */}
        {!isCheckingAuth && needsAuth && (
          <div className="my-auto rounded-2xl bg-gray-900/80 border border-cyan-500/30 p-6 text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-cyan-950 border border-cyan-400/40 flex items-center justify-center mx-auto text-cyan-300">
              <HardDrive className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h3 className="font-tech text-base font-bold text-white tracking-wide">
                Connect Google Drive
              </h3>
              <p className="text-xs text-cyan-200/75 leading-relaxed max-w-md mx-auto">
                Sign in with Google to search and browse your Drive files, organize folders,
                create or edit text notes, and manage your cloud documents inside J.A.R.V.I.S.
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

        {/* Authenticated Drive Workspace */}
        {!isCheckingAuth && !needsAuth && (
          <div className="space-y-4 flex-1 flex flex-col">
            {/* Connected User Bar */}
            <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/30 px-4 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="truncate">
                  <div className="text-xs font-semibold text-emerald-200 truncate">
                    {user?.displayName || user?.email || 'Google Drive Connected'}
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

            {/* Search & Action Toolbar */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-cyan-400/70 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="gdrive-search-input"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Drive files by name..."
                    className="w-full rounded-xl bg-gray-900 border border-cyan-500/30 focus:border-cyan-400 text-xs text-cyan-100 pl-8 pr-3 py-2 outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void fetchFiles()}
                  disabled={loading}
                  className="p-2 rounded-xl bg-gray-900 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-400"
                  title="Refresh Drive files"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {(['all', 'folders', 'starred'] as DriveFilter[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => {
                        soundFX.play('click');
                        setFilter(f);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-tech border uppercase ${
                        filter === f
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-gray-900 border-cyan-500/20 text-cyan-400/75 hover:border-cyan-400/50'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCreateMode((m) => (m === 'folder' ? 'none' : 'folder'));
                      setNewName('');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-500/35 text-[11px] font-tech text-cyan-300 flex items-center gap-1"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>NEW FOLDER</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreateMode((m) => (m === 'note' ? 'none' : 'note'));
                      setNewName('');
                      setNewContent('');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-[11px] font-tech text-cyan-200 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>NEW NOTE</span>
                  </button>
                </div>
              </div>

              {/* Breadcrumbs */}
              {folderStack.length > 0 && !searchQuery.trim() && (
                <div className="flex flex-wrap items-center gap-1 text-[11px] font-tech text-cyan-300 bg-gray-900/60 border border-cyan-500/20 rounded-lg px-2.5 py-1.5">
                  <button
                    type="button"
                    onClick={() => setFolderStack([])}
                    className="hover:text-white underline"
                  >
                    My Drive
                  </button>
                  {folderStack.map((folder, idx) => (
                    <React.Fragment key={folder.id}>
                      <ChevronRight className="w-3 h-3 text-cyan-500/60" />
                      <button
                        type="button"
                        onClick={() => setFolderStack((prev) => prev.slice(0, idx + 1))}
                        className="hover:text-white truncate max-w-[140px]"
                      >
                        {folder.name}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>

            {/* Create Folder / Text Note Form */}
            {createMode !== 'none' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newName.trim()) return;
                  setPendingMutation({
                    type: 'create_item',
                    name:
                      createMode === 'note' && !newName.includes('.')
                        ? `${newName.trim()}.txt`
                        : newName.trim(),
                    mimeType: createMode === 'folder' ? FOLDER_MIME : 'text/plain',
                    content: createMode === 'note' ? newContent : '',
                    parentId: currentFolder?.id || '',
                  });
                }}
                className="rounded-2xl bg-gray-900/80 border border-cyan-500/30 p-3.5 space-y-2.5"
              >
                <div className="text-[11px] font-tech text-cyan-300">
                  {createMode === 'folder'
                    ? 'CREATE GOOGLE DRIVE FOLDER'
                    : 'CREATE TEXT NOTE IN GOOGLE DRIVE'}
                </div>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={
                    createMode === 'folder' ? 'Folder name...' : 'File name (e.g. jarvis-log.txt)...'
                  }
                  className="w-full rounded-xl bg-gray-950 border border-cyan-500/30 text-xs text-cyan-100 px-3 py-2 outline-none focus:border-cyan-400"
                />
                {createMode === 'note' && (
                  <textarea
                    rows={3}
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    placeholder="Write file contents..."
                    className="w-full rounded-xl bg-gray-950 border border-cyan-500/25 text-xs text-cyan-100 px-3 py-2 outline-none focus:border-cyan-400"
                  />
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCreateMode('none')}
                    className="px-3 py-1.5 rounded-lg bg-gray-800 text-xs text-cyan-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newName.trim()}
                    className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-gray-950 font-tech font-bold text-xs"
                  >
                    {createMode === 'folder' ? 'Create Folder' : 'Save File'}
                  </button>
                </div>
              </form>
            )}

            {/* Preview / Edit Text Modal Inline */}
            {previewFile && (
              <div className="rounded-2xl bg-gray-900/90 border border-cyan-400/40 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-tech text-cyan-300 truncate">
                      {previewFile.name}
                    </div>
                    <div className="text-[10px] font-mono text-cyan-500/70">
                      {getReadableMimeLabel(previewFile.mimeType)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewFile(null)}
                    className="p-1 rounded hover:bg-cyan-950 text-cyan-400"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {loadingPreview ? (
                  <div className="py-6 text-center text-xs text-cyan-400 font-tech">
                    LOADING FILE CONTENT...
                  </div>
                ) : isEditableContentMime(previewFile.mimeType) ? (
                  <div className="space-y-2">
                    <textarea
                      rows={7}
                      value={previewContent}
                      onChange={(e) => setPreviewContent(e.target.value)}
                      className="w-full rounded-xl bg-gray-950 border border-cyan-500/30 text-xs font-mono text-cyan-100 p-3 outline-none focus:border-cyan-400"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPendingMutation({
                            type: 'update_content',
                            file: previewFile,
                            content: previewContent,
                          })
                        }
                        className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-gray-950 font-tech font-bold text-xs"
                      >
                        Save Changes
                      </button>
                    </div>
                  </div>
                ) : (
                  <pre className="max-h-56 overflow-y-auto rounded-xl bg-gray-950 border border-cyan-500/20 p-3 text-xs text-gray-200 whitespace-pre-wrap font-mono">
                    {previewContent || '(Empty document)'}
                  </pre>
                )}
              </div>
            )}

            {/* Error State */}
            {error && (
              <div className="rounded-xl bg-amber-950/60 border border-amber-500/40 p-3 text-xs text-amber-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchFiles()}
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
                    className="h-16 rounded-xl bg-gray-900/70 border border-cyan-500/15 animate-pulse"
                  />
                ))}
              </div>
            )}

            {/* Empty State */}
            {!loading && !error && files.length === 0 && (
              <div className="rounded-2xl bg-gray-900/60 border border-cyan-500/20 p-6 text-center text-xs text-cyan-300/75">
                {searchQuery.trim()
                  ? `No Google Drive files matching "${searchQuery}".`
                  : 'No Google Drive files found in this view.'}
              </div>
            )}

            {/* File List */}
            {!loading && files.length > 0 && (
              <div className="space-y-2 pb-4">
                {files.map((file) => {
                  const isFolder = file.mimeType === FOLDER_MIME;
                  const isRenaming = renamingId === file.id;

                  return (
                    <div
                      key={file.id}
                      className="rounded-xl bg-gray-900/75 border border-cyan-500/25 hover:border-cyan-400/50 p-3 transition-colors"
                    >
                      {isRenaming ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            className="flex-1 rounded-lg bg-gray-950 border border-cyan-500/40 text-xs text-cyan-100 px-2.5 py-1.5 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="px-2.5 py-1 rounded-lg bg-gray-800 text-xs text-cyan-300"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={!renameValue.trim()}
                            onClick={() =>
                              setPendingMutation({
                                type: 'rename_item',
                                file,
                                nextName: renameValue.trim(),
                              })
                            }
                            className="px-3 py-1 rounded-lg bg-cyan-500 text-gray-950 font-tech font-bold text-xs disabled:opacity-40"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <div className="mt-0.5 text-cyan-400 shrink-0">
                              {isFolder ? (
                                <Folder className="w-4 h-4 text-amber-300" />
                              ) : (
                                <FileText className="w-4 h-4 text-cyan-300" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              {isFolder ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSearchQuery('');
                                    setFolderStack((prev) => [
                                      ...prev,
                                      { id: file.id, name: file.name },
                                    ]);
                                  }}
                                  className="text-sm font-medium text-white hover:text-cyan-300 text-left truncate block w-full"
                                >
                                  {file.name}
                                </button>
                              ) : (
                                <div className="text-sm font-medium text-white truncate">
                                  {file.name}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] font-mono text-cyan-400/75">
                                <span>{getReadableMimeLabel(file.mimeType)}</span>
                                {file.size && <span>• {formatFileSize(file.size)}</span>}
                                {file.modifiedTime && (
                                  <span>
                                    • {new Date(file.modifiedTime).toLocaleDateString()}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setPendingMutation({
                                  type: 'toggle_star',
                                  file,
                                  nextStarred: !file.starred,
                                })
                              }
                              className={`p-1.5 rounded-lg hover:bg-cyan-950 ${
                                file.starred ? 'text-amber-300' : 'text-cyan-400/60 hover:text-amber-200'
                              }`}
                              title={file.starred ? 'Remove star' : 'Star file'}
                            >
                              <Star
                                className="w-3.5 h-3.5"
                                fill={file.starred ? 'currentColor' : 'none'}
                              />
                            </button>

                            {isPreviewableFile(file.mimeType) && (
                              <button
                                type="button"
                                onClick={() => void openPreview(file)}
                                className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400/80 hover:text-cyan-200"
                                title="Preview / Edit content"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400/80 hover:text-cyan-200"
                                title="Open in Google Drive"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(file.id);
                                setRenameValue(file.name);
                              }}
                              className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400/80 hover:text-cyan-200"
                              title="Rename"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setPendingMutation({
                                  type: 'trash_item',
                                  file,
                                })
                              }
                              className="p-1.5 rounded-lg hover:bg-amber-950/70 text-cyan-400/70 hover:text-amber-300"
                              title="Move to Trash"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setPendingMutation({
                                  type: 'delete_item',
                                  file,
                                })
                              }
                              className="p-1.5 rounded-lg hover:bg-red-950/70 text-cyan-400/70 hover:text-red-400"
                              title="Delete permanently"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {nextPageToken && (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void fetchFiles({ pageToken: nextPageToken, append: true })}
                    className="w-full py-2 rounded-xl bg-gray-900 hover:bg-cyan-950 border border-cyan-500/30 text-xs font-tech text-cyan-300"
                  >
                    {loadingMore ? 'LOADING MORE...' : 'LOAD MORE FILES'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Mandatory Explicit Confirmation Modal for Mutating / Destructive Operations */}
        {pendingMutation && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl bg-gray-950 border border-amber-500/50 p-5 space-y-4 shadow-2xl">
              <div className="flex items-center gap-2.5 text-amber-300">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h4 className="font-tech font-bold text-sm tracking-wider">
                  {pendingMutation.type === 'delete_item'
                    ? 'CONFIRM PERMANENT DELETE'
                    : pendingMutation.type === 'trash_item'
                    ? 'CONFIRM MOVE TO TRASH'
                    : pendingMutation.type === 'create_item'
                    ? 'CONFIRM CREATE DRIVE ITEM'
                    : pendingMutation.type === 'rename_item'
                    ? 'CONFIRM RENAME FILE'
                    : pendingMutation.type === 'update_content'
                    ? 'CONFIRM UPDATE FILE CONTENT'
                    : 'CONFIRM STAR UPDATE'}
                </h4>
              </div>

              <p className="text-xs text-gray-200 leading-relaxed">
                {pendingMutation.type === 'delete_item' &&
                  `Permanently delete "${pendingMutation.file.name}" from Google Drive? This action cannot be undone.`}
                {pendingMutation.type === 'trash_item' &&
                  `Move "${pendingMutation.file.name}" to Google Drive Trash?`}
                {pendingMutation.type === 'create_item' &&
                  `Create "${pendingMutation.name}" in Google Drive?`}
                {pendingMutation.type === 'rename_item' &&
                  `Rename "${pendingMutation.file.name}" to "${pendingMutation.nextName}"?`}
                {pendingMutation.type === 'update_content' &&
                  `Overwrite the contents of "${pendingMutation.file.name}" in Google Drive?`}
                {pendingMutation.type === 'toggle_star' &&
                  `${pendingMutation.nextStarred ? 'Star' : 'Unstar'} "${pendingMutation.file.name}" in Google Drive?`}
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
                    pendingMutation.type === 'delete_item'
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
