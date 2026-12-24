import React, { useState, useEffect, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  Table,
  Plus,
  Search,
  X,
  RefreshCw,
  LogOut,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  Eraser,
  ArrowLeft,
  Save,
} from 'lucide-react';
import { GoogleSheetSummary, GoogleSpreadsheetMeta } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';
import { soundFX } from '../utils/audioEffects';

interface GoogleSheetsPanelProps {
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

type PendingSheetsMutation =
  | {
      type: 'create_spreadsheet';
      title: string;
      initialSheetTitle: string;
    }
  | {
      type: 'update_cell';
      spreadsheetId: string;
      sheetTitle: string;
      a1Cell: string;
      value: string;
      rowIndex: number;
      colIndex: number;
    }
  | {
      type: 'append_row';
      spreadsheetId: string;
      sheetTitle: string;
      rowValues: string[];
    }
  | {
      type: 'clear_range';
      spreadsheetId: string;
      sheetTitle: string;
      range: string;
    };

const formatSheetRange = (sheetTitle: string, a1Span = 'A1:Z50') => {
  const escaped = sheetTitle.replace(/'/g, "''");
  return `'${escaped}'!${a1Span}`;
};

const toColumnLetters = (colIndex: number): string => {
  let n = colIndex + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
};

export const GoogleSheetsPanel: React.FC<GoogleSheetsPanelProps> = ({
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
  const [spreadsheets, setSpreadsheets] = useState<GoogleSheetSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingList, setLoadingList] = useState(false);

  const [activeMeta, setActiveMeta] = useState<GoogleSpreadsheetMeta | null>(null);
  const [activeTabTitle, setActiveTabTitle] = useState<string>('');
  const [gridRows, setGridRows] = useState<string[][]>([]);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newInitialTab, setNewInitialTab] = useState('');

  const [editingCell, setEditingCell] = useState<{ row: number; col: number } | null>(null);
  const [editCellValue, setEditCellValue] = useState('');
  const [appendRowInput, setAppendRowInput] = useState('');

  const [pendingMutation, setPendingMutation] = useState<PendingSheetsMutation | null>(null);
  const [mutating, setMutating] = useState(false);

  const fetchSpreadsheets = useCallback(async () => {
    if (!token) return;
    setLoadingList(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      const res = await fetch(`/api/sheets/files?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load spreadsheets.');
      setSpreadsheets(Array.isArray(data.files) ? data.files : []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load Google Spreadsheets.');
    } finally {
      setLoadingList(false);
    }
  }, [token, searchQuery, onAuthExpired]);

  const fetchTabValues = useCallback(
    async (spreadsheetId: string, sheetTitle: string) => {
      if (!token || !spreadsheetId || !sheetTitle) return;
      setLoadingSheet(true);
      setError(null);
      try {
        const range = formatSheetRange(sheetTitle, 'A1:Z50');
        const res = await fetch(
          `/api/sheets/spreadsheets/${encodeURIComponent(spreadsheetId)}/values?range=${encodeURIComponent(
            range
          )}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (res.status === 401) {
          onAuthExpired();
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load sheet values.');
        const rows: string[][] = Array.isArray(data.values)
          ? data.values.map((r: any[]) => r.map((c) => (c == null ? '' : String(c))))
          : [];
        setGridRows(rows);
      } catch (err: any) {
        setError(err?.message || 'Unable to read sheet values.');
      } finally {
        setLoadingSheet(false);
      }
    },
    [token, onAuthExpired]
  );

  const openSpreadsheet = useCallback(
    async (spreadsheetId: string) => {
      if (!token) return;
      setLoadingSheet(true);
      setError(null);
      setEditingCell(null);
      try {
        const res = await fetch(
          `/api/sheets/spreadsheets/${encodeURIComponent(spreadsheetId)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (res.status === 401) {
          onAuthExpired();
          return;
        }
        const meta: GoogleSpreadsheetMeta & { error?: string } = await res.json();
        if (!res.ok) throw new Error(meta.error || 'Failed to load spreadsheet metadata.');
        setActiveMeta(meta);
        const firstTab = meta.sheets[0]?.title || '';
        setActiveTabTitle(firstTab);
        if (firstTab) {
          await fetchTabValues(meta.spreadsheetId, firstTab);
        } else {
          setGridRows([]);
        }
      } catch (err: any) {
        setError(err?.message || 'Unable to open spreadsheet.');
      } finally {
        setLoadingSheet(false);
      }
    },
    [token, onAuthExpired, fetchTabValues]
  );

  useEffect(() => {
    if (isOpen && token && !needsAuth && !activeMeta) {
      void fetchSpreadsheets();
    }
  }, [isOpen, token, needsAuth, activeMeta, fetchSpreadsheets]);

  if (!isOpen) return null;

  const maxCols = Math.max(
    4,
    gridRows.reduce((max, row) => Math.max(max, row.length), 0)
  );

  const executeConfirmedMutation = async () => {
    if (!token || !pendingMutation) return;
    setMutating(true);
    setError(null);

    try {
      if (pendingMutation.type === 'create_spreadsheet') {
        const res = await fetch('/api/sheets/spreadsheets', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            title: pendingMutation.title,
            initialSheetTitle: pendingMutation.initialSheetTitle,
          }),
        });
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const created = await res.json();
        if (!res.ok) throw new Error(created.error || 'Failed to create spreadsheet.');
        setShowCreateForm(false);
        setNewTitle('');
        setNewInitialTab('');
        await fetchSpreadsheets();
        if (created.spreadsheetId) {
          await openSpreadsheet(created.spreadsheetId);
        }
      } else if (pendingMutation.type === 'update_cell') {
        const range = formatSheetRange(pendingMutation.sheetTitle, pendingMutation.a1Cell);
        const res = await fetch(
          `/api/sheets/spreadsheets/${encodeURIComponent(pendingMutation.spreadsheetId)}/values`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              range,
              values: [[pendingMutation.value]],
            }),
          }
        );
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update cell.');
        setEditingCell(null);
        await fetchTabValues(pendingMutation.spreadsheetId, pendingMutation.sheetTitle);
      } else if (pendingMutation.type === 'append_row') {
        const range = formatSheetRange(pendingMutation.sheetTitle, 'A1');
        const res = await fetch(
          `/api/sheets/spreadsheets/${encodeURIComponent(pendingMutation.spreadsheetId)}/append`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              range,
              values: [pendingMutation.rowValues],
            }),
          }
        );
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to append row.');
        setAppendRowInput('');
        await fetchTabValues(pendingMutation.spreadsheetId, pendingMutation.sheetTitle);
      } else if (pendingMutation.type === 'clear_range') {
        const res = await fetch(
          `/api/sheets/spreadsheets/${encodeURIComponent(pendingMutation.spreadsheetId)}/clear`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ range: pendingMutation.range }),
          }
        );
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to clear sheet range.');
        await fetchTabValues(pendingMutation.spreadsheetId, pendingMutation.sheetTitle);
      }
      soundFX.play('receive');
    } catch (err: any) {
      setError(err?.message || 'Google Sheets operation failed.');
      soundFX.play('error');
    } finally {
      setMutating(false);
      setPendingMutation(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div
        id="google-sheets-panel"
        className="w-full max-w-3xl bg-gray-950/95 border-l border-cyan-500/40 p-5 sm:p-6 text-cyan-100 flex flex-col h-full shadow-2xl overflow-y-auto relative"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3 mb-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-950 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
              <Table className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-tech font-bold text-sm sm:text-base text-cyan-300 tracking-wider">
                GOOGLE SHEETS MATRIX
              </h2>
              <p className="text-[11px] text-cyan-500/70 font-mono">
                SPREADSHEETS • LIVE CELLS • DATA GRID
              </p>
            </div>
          </div>

          <button
            id="close-sheets-panel-btn"
            onClick={() => {
              soundFX.play('click');
              onClose();
            }}
            className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400 transition-colors"
            title="Close Google Sheets panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Loading */}
        {isCheckingAuth && (
          <div className="flex-1 flex flex-col items-center justify-center py-12 gap-3 text-cyan-400">
            <RefreshCw className="w-7 h-7 animate-spin" />
            <p className="text-xs font-tech tracking-wider">
              VERIFYING GOOGLE SHEETS SESSION...
            </p>
          </div>
        )}

        {/* Signed-Out Connect Screen */}
        {!isCheckingAuth && needsAuth && (
          <div className="my-auto rounded-2xl bg-gray-900/80 border border-cyan-500/30 p-6 text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-cyan-950 border border-cyan-400/40 flex items-center justify-center mx-auto text-cyan-300">
              <Table className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h3 className="font-tech text-base font-bold text-white tracking-wide">
                Connect Google Sheets
              </h3>
              <p className="text-xs text-cyan-200/75 leading-relaxed max-w-md mx-auto">
                Sign in with Google to view your spreadsheets, switch tabs dynamically,
                edit cell values, append rows, and create new sheets from J.A.R.V.I.S.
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

        {/* Authenticated Sheets Workspace */}
        {!isCheckingAuth && !needsAuth && (
          <div className="space-y-4 flex-1 flex flex-col">
            {/* Connected User Bar */}
            <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/30 px-4 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="truncate">
                  <div className="text-xs font-semibold text-emerald-200 truncate">
                    {user?.displayName || user?.email || 'Google Sheets Connected'}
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

            {/* Error State */}
            {error && (
              <div className="rounded-xl bg-amber-950/60 border border-amber-500/40 p-3 text-xs text-amber-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    activeMeta && activeTabTitle
                      ? void fetchTabValues(activeMeta.spreadsheetId, activeTabTitle)
                      : void fetchSpreadsheets()
                  }
                  className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-tech text-[10px] shrink-0"
                >
                  RETRY
                </button>
              </div>
            )}

            {/* Spreadsheet Picker View */}
            {!activeMeta && (
              <div className="space-y-3 flex-1 flex flex-col">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-cyan-400/70 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="gsheets-search-input"
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search Google Spreadsheets..."
                      className="w-full rounded-xl bg-gray-900 border border-cyan-500/30 focus:border-cyan-400 text-xs text-cyan-100 pl-8 pr-3 py-2 outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateForm((v) => !v)}
                    className="px-3 py-2 rounded-xl bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/40 text-xs font-tech text-cyan-300 flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>NEW SHEET</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void fetchSpreadsheets()}
                    disabled={loadingList}
                    className="p-2 rounded-xl bg-gray-900 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-400"
                    title="Refresh spreadsheets"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingList ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {showCreateForm && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newTitle.trim()) return;
                      setPendingMutation({
                        type: 'create_spreadsheet',
                        title: newTitle.trim(),
                        initialSheetTitle: newInitialTab.trim(),
                      });
                    }}
                    className="rounded-2xl bg-gray-900/80 border border-cyan-500/30 p-3.5 space-y-2.5"
                  >
                    <div className="text-[11px] font-tech text-cyan-300">
                      CREATE NEW GOOGLE SPREADSHEET
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="Spreadsheet title..."
                        className="flex-1 rounded-xl bg-gray-950 border border-cyan-500/30 text-xs text-cyan-100 px-3 py-2 outline-none focus:border-cyan-400"
                      />
                      <input
                        type="text"
                        value={newInitialTab}
                        onChange={(e) => setNewInitialTab(e.target.value)}
                        placeholder="First tab name (optional)"
                        className="sm:w-48 rounded-xl bg-gray-950 border border-cyan-500/25 text-xs text-cyan-100 px-3 py-2 outline-none focus:border-cyan-400"
                      />
                      <button
                        type="submit"
                        disabled={!newTitle.trim()}
                        className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-gray-950 font-tech font-bold text-xs shrink-0"
                      >
                        CREATE
                      </button>
                    </div>
                  </form>
                )}

                {loadingList && (
                  <div className="space-y-2.5">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-14 rounded-xl bg-gray-900/70 border border-cyan-500/15 animate-pulse"
                      />
                    ))}
                  </div>
                )}

                {!loadingList && !error && spreadsheets.length === 0 && (
                  <div className="rounded-2xl bg-gray-900/60 border border-cyan-500/20 p-6 text-center text-xs text-cyan-300/75">
                    {searchQuery.trim()
                      ? `No Google Spreadsheets matching "${searchQuery}".`
                      : 'No Google Spreadsheets found in your Google Drive.'}
                  </div>
                )}

                {!loadingList && spreadsheets.length > 0 && (
                  <div className="space-y-2 pb-4">
                    {spreadsheets.map((sheet) => (
                      <div
                        key={sheet.id}
                        className="rounded-xl bg-gray-900/75 border border-cyan-500/25 hover:border-cyan-400/50 p-3 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => void openSpreadsheet(sheet.id)}
                          className="text-left min-w-0 flex-1"
                        >
                          <div className="text-sm font-medium text-white hover:text-cyan-300 truncate">
                            {sheet.name}
                          </div>
                          {sheet.modifiedTime && (
                            <div className="text-[10px] font-mono text-cyan-400/70 mt-0.5">
                              Modified {new Date(sheet.modifiedTime).toLocaleString()}
                            </div>
                          )}
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void openSpreadsheet(sheet.id)}
                            className="px-3 py-1.5 rounded-lg bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/40 text-[11px] font-tech text-cyan-200"
                          >
                            OPEN
                          </button>
                          {sheet.webViewLink && (
                            <a
                              href={sheet.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400"
                              title="Open in Google Sheets"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Active Spreadsheet Grid View */}
            {activeMeta && (
              <div className="space-y-3 flex-1 flex flex-col min-h-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMeta(null);
                        setActiveTabTitle('');
                        setGridRows([]);
                        setEditingCell(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-gray-900 hover:bg-cyan-950 border border-cyan-500/30 text-xs font-tech text-cyan-300 flex items-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>ALL SHEETS</span>
                    </button>
                    <h3 className="text-sm font-semibold text-white truncate">
                      {activeMeta.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {activeTabTitle && (
                      <button
                        type="button"
                        onClick={() =>
                          setPendingMutation({
                            type: 'clear_range',
                            spreadsheetId: activeMeta.spreadsheetId,
                            sheetTitle: activeTabTitle,
                            range: formatSheetRange(activeTabTitle, 'A1:Z50'),
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-red-950/50 hover:bg-red-900/60 border border-red-500/35 text-[10px] font-tech text-red-200 flex items-center gap-1"
                        title="Clear A1:Z50 in current tab"
                      >
                        <Eraser className="w-3 h-3" />
                        <span>CLEAR</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        activeTabTitle &&
                        void fetchTabValues(activeMeta.spreadsheetId, activeTabTitle)
                      }
                      disabled={loadingSheet}
                      className="p-1.5 rounded-lg bg-gray-900 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-400"
                      title="Refresh sheet values"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingSheet ? 'animate-spin' : ''}`} />
                    </button>
                    {activeMeta.spreadsheetUrl && (
                      <a
                        href={activeMeta.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg bg-gray-900 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-400"
                        title="Open in Google Sheets"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Sheet Tabs (Fetched from Metadata, Never Hardcoded) */}
                <div className="flex flex-wrap gap-1.5">
                  {activeMeta.sheets.map((tab) => (
                    <button
                      key={tab.sheetId}
                      type="button"
                      onClick={() => {
                        soundFX.play('click');
                        setActiveTabTitle(tab.title);
                        setEditingCell(null);
                        void fetchTabValues(activeMeta.spreadsheetId, tab.title);
                      }}
                      className={`px-3 py-1 rounded-lg text-xs font-tech border transition-all ${
                        tab.title === activeTabTitle
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-gray-900 border-cyan-500/20 text-cyan-400/75 hover:border-cyan-400/50'
                      }`}
                    >
                      {tab.title}
                    </button>
                  ))}
                </div>

                {/* Append Row Form */}
                {activeTabTitle && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!appendRowInput.trim()) return;
                      const values = appendRowInput.split(',').map((v) => v.trim());
                      setPendingMutation({
                        type: 'append_row',
                        spreadsheetId: activeMeta.spreadsheetId,
                        sheetTitle: activeTabTitle,
                        rowValues: values,
                      });
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      id="gsheets-append-input"
                      type="text"
                      value={appendRowInput}
                      onChange={(e) => setAppendRowInput(e.target.value)}
                      placeholder="Append row (comma-separated values, e.g. Task, Owner, Done)..."
                      className="flex-1 rounded-xl bg-gray-900 border border-cyan-500/30 focus:border-cyan-400 text-xs text-cyan-100 px-3 py-2 outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!appendRowInput.trim()}
                      className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-gray-950 font-tech font-bold text-xs shrink-0"
                    >
                      APPEND ROW
                    </button>
                  </form>
                )}

                {/* Cell Edit Bar */}
                {editingCell && activeTabTitle && (
                  <div className="rounded-xl bg-cyan-950/50 border border-cyan-400/40 p-2.5 flex items-center gap-2">
                    <span className="text-[11px] font-mono text-cyan-300 px-2 py-1 rounded bg-gray-950 border border-cyan-500/30 shrink-0">
                      {toColumnLetters(editingCell.col)}
                      {editingCell.row + 1}
                    </span>
                    <input
                      type="text"
                      value={editCellValue}
                      onChange={(e) => setEditCellValue(e.target.value)}
                      className="flex-1 rounded-lg bg-gray-950 border border-cyan-500/40 text-xs text-cyan-100 px-2.5 py-1.5 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setEditingCell(null)}
                      className="px-2.5 py-1 rounded-lg bg-gray-800 text-xs text-cyan-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingMutation({
                          type: 'update_cell',
                          spreadsheetId: activeMeta.spreadsheetId,
                          sheetTitle: activeTabTitle,
                          a1Cell: `${toColumnLetters(editingCell.col)}${editingCell.row + 1}`,
                          value: editCellValue,
                          rowIndex: editingCell.row,
                          colIndex: editingCell.col,
                        })
                      }
                      className="px-3 py-1 rounded-lg bg-cyan-500 text-gray-950 font-tech font-bold text-xs flex items-center gap-1"
                    >
                      <Save className="w-3 h-3" />
                      <span>Save</span>
                    </button>
                  </div>
                )}

                {/* Grid Display */}
                {loadingSheet ? (
                  <div className="space-y-2">
                    {[1, 2, 3, 4].map((i) => (
                      <div
                        key={i}
                        className="h-10 rounded-lg bg-gray-900/70 border border-cyan-500/15 animate-pulse"
                      />
                    ))}
                  </div>
                ) : gridRows.length === 0 ? (
                  <div className="rounded-2xl bg-gray-900/60 border border-cyan-500/20 p-6 text-center text-xs text-cyan-300/75">
                    Tab "{activeTabTitle}" currently has no cell values in A1:Z50. Append a row
                    above to add data.
                  </div>
                ) : (
                  <div className="flex-1 overflow-auto rounded-xl border border-cyan-500/25 bg-gray-900/60 min-h-0">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-gray-950/90 border-b border-cyan-500/30">
                          <th className="px-2 py-1.5 text-[10px] font-mono text-cyan-500/70 border-r border-cyan-500/20 w-10">
                            #
                          </th>
                          {Array.from({ length: maxCols }).map((_, cIdx) => (
                            <th
                              key={cIdx}
                              className="px-2.5 py-1.5 text-left text-[10px] font-mono text-cyan-400 border-r border-cyan-500/20 min-w-[100px]"
                            >
                              {toColumnLetters(cIdx)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {gridRows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={`border-b border-cyan-500/15 ${
                              rIdx === 0 ? 'bg-cyan-950/30 font-semibold' : 'hover:bg-cyan-950/20'
                            }`}
                          >
                            <td className="px-2 py-1.5 text-[10px] font-mono text-cyan-500/70 border-r border-cyan-500/20 text-center">
                              {rIdx + 1}
                            </td>
                            {Array.from({ length: maxCols }).map((_, cIdx) => {
                              const val = row[cIdx] ?? '';
                              const isSelected =
                                editingCell?.row === rIdx && editingCell?.col === cIdx;
                              return (
                                <td
                                  key={cIdx}
                                  onClick={() => {
                                    setEditingCell({ row: rIdx, col: cIdx });
                                    setEditCellValue(val);
                                  }}
                                  className={`px-2.5 py-1.5 border-r border-cyan-500/15 cursor-pointer max-w-[220px] truncate ${
                                    isSelected
                                      ? 'bg-cyan-500/25 text-white'
                                      : 'text-gray-100'
                                  }`}
                                  title="Click to edit cell"
                                >
                                  {val}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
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
                  {pendingMutation.type === 'clear_range'
                    ? 'CONFIRM CLEAR SHEET RANGE'
                    : pendingMutation.type === 'create_spreadsheet'
                    ? 'CONFIRM CREATE SPREADSHEET'
                    : pendingMutation.type === 'append_row'
                    ? 'CONFIRM APPEND ROW'
                    : 'CONFIRM UPDATE CELL'}
                </h4>
              </div>

              <p className="text-xs text-gray-200 leading-relaxed">
                {pendingMutation.type === 'clear_range' &&
                  `Clear all cell values in ${pendingMutation.range}? This action cannot be undone.`}
                {pendingMutation.type === 'create_spreadsheet' &&
                  `Create new Google Spreadsheet "${pendingMutation.title}"?`}
                {pendingMutation.type === 'append_row' &&
                  `Append row [${pendingMutation.rowValues.join(', ')}] to tab "${pendingMutation.sheetTitle}"?`}
                {pendingMutation.type === 'update_cell' &&
                  `Update cell ${pendingMutation.a1Cell} in tab "${pendingMutation.sheetTitle}" to "${pendingMutation.value}"?`}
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
                    pendingMutation.type === 'clear_range'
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
