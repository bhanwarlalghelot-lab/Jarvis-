import React, { useState, useEffect, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  CheckSquare,
  Square,
  CheckCircle2,
  Plus,
  Trash2,
  Edit3,
  X,
  RefreshCw,
  LogOut,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  Calendar,
  ListTodo,
} from 'lucide-react';
import { GoogleTaskList, GoogleTask } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';
import { soundFX } from '../utils/audioEffects';

interface GoogleTasksPanelProps {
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

type PendingTaskMutation =
  | {
      type: 'toggle_status';
      listId: string;
      task: GoogleTask;
      nextStatus: 'needsAction' | 'completed';
    }
  | {
      type: 'update_task';
      listId: string;
      task: GoogleTask;
      title: string;
      notes: string;
      due: string;
    }
  | {
      type: 'delete_task';
      listId: string;
      task: GoogleTask;
    };

export const GoogleTasksPanel: React.FC<GoogleTasksPanelProps> = ({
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
  const [taskLists, setTaskLists] = useState<GoogleTaskList[]>([]);
  const [activeListId, setActiveListId] = useState<string>('');
  const [tasks, setTasks] = useState<GoogleTask[]>([]);

  const [loadingLists, setLoadingLists] = useState(false);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newListTitle, setNewListTitle] = useState('');
  const [creatingList, setCreatingList] = useState(false);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskNotes, setNewTaskNotes] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editDue, setEditDue] = useState('');

  const [pendingMutation, setPendingMutation] = useState<PendingTaskMutation | null>(null);
  const [mutating, setMutating] = useState(false);

  const fetchTaskLists = useCallback(async () => {
    if (!token) return;
    setLoadingLists(true);
    setError(null);
    try {
      const res = await fetch('/api/tasks/lists', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load Google Task lists.');
      }
      const lists: GoogleTaskList[] = Array.isArray(data.items) ? data.items : [];
      setTaskLists(lists);
      setActiveListId((prev) => {
        if (prev && lists.some((l) => l.id === prev)) return prev;
        return lists[0]?.id || '';
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to load task lists.');
    } finally {
      setLoadingLists(false);
    }
  }, [token, onAuthExpired]);

  const fetchTasks = useCallback(
    async (listId: string) => {
      if (!token || !listId) return;
      setLoadingTasks(true);
      setError(null);
      try {
        const res = await fetch(`/api/tasks/lists/${encodeURIComponent(listId)}/items`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          onAuthExpired();
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load tasks.');
        }
        setTasks(Array.isArray(data.items) ? data.items : []);
      } catch (err: any) {
        setError(err?.message || 'Unable to load tasks.');
      } finally {
        setLoadingTasks(false);
      }
    },
    [token, onAuthExpired]
  );

  useEffect(() => {
    if (isOpen && token && !needsAuth) {
      void fetchTaskLists();
    }
  }, [isOpen, token, needsAuth, fetchTaskLists]);

  useEffect(() => {
    if (isOpen && token && !needsAuth && activeListId) {
      void fetchTasks(activeListId);
    }
  }, [isOpen, token, needsAuth, activeListId, fetchTasks]);

  if (!isOpen) return null;

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newListTitle.trim()) return;
    setCreatingList(true);
    setError(null);
    try {
      const res = await fetch('/api/tasks/lists', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title: newListTitle.trim() }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not create task list.');
      }
      setNewListTitle('');
      setTaskLists((prev) => [...prev, data]);
      setActiveListId(data.id);
      soundFX.play('receive');
    } catch (err: any) {
      setError(err?.message || 'Failed to create task list.');
      soundFX.play('error');
    } finally {
      setCreatingList(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !activeListId || !newTaskTitle.trim()) return;
    setCreatingTask(true);
    setError(null);
    try {
      const payload: Record<string, string> = { title: newTaskTitle.trim() };
      if (newTaskNotes.trim()) payload.notes = newTaskNotes.trim();
      if (newTaskDue) payload.due = `${newTaskDue}T00:00:00.000Z`;

      const res = await fetch(`/api/tasks/lists/${encodeURIComponent(activeListId)}/items`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not create task.');
      }
      setNewTaskTitle('');
      setNewTaskNotes('');
      setNewTaskDue('');
      setTasks((prev) => [data, ...prev]);
      soundFX.play('receive');
    } catch (err: any) {
      setError(err?.message || 'Failed to create task.');
      soundFX.play('error');
    } finally {
      setCreatingTask(false);
    }
  };

  const startEditingTask = (task: GoogleTask) => {
    setEditingTaskId(task.id);
    setEditTitle(task.title);
    setEditNotes(task.notes || '');
    setEditDue(task.due ? task.due.slice(0, 10) : '');
  };

  const executeConfirmedMutation = async () => {
    if (!token || !pendingMutation) return;
    setMutating(true);
    setError(null);

    try {
      if (pendingMutation.type === 'toggle_status') {
        const res = await fetch(
          `/api/tasks/lists/${encodeURIComponent(pendingMutation.listId)}/items/${encodeURIComponent(
            pendingMutation.task.id
          )}`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ status: pendingMutation.nextStatus }),
          }
        );
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const updated = await res.json();
        if (!res.ok) throw new Error(updated.error || 'Failed to update task status.');
        setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      } else if (pendingMutation.type === 'update_task') {
        const res = await fetch(
          `/api/tasks/lists/${encodeURIComponent(pendingMutation.listId)}/items/${encodeURIComponent(
            pendingMutation.task.id
          )}`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              title: pendingMutation.title,
              notes: pendingMutation.notes,
              due: pendingMutation.due ? `${pendingMutation.due}T00:00:00.000Z` : '',
            }),
          }
        );
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const updated = await res.json();
        if (!res.ok) throw new Error(updated.error || 'Failed to update task.');
        setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        setEditingTaskId(null);
      } else if (pendingMutation.type === 'delete_task') {
        const res = await fetch(
          `/api/tasks/lists/${encodeURIComponent(pendingMutation.listId)}/items/${encodeURIComponent(
            pendingMutation.task.id
          )}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (res.status === 401) {
          setPendingMutation(null);
          onAuthExpired();
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Failed to delete task.');
        setTasks((prev) => prev.filter((t) => t.id !== pendingMutation.task.id));
      }
      soundFX.play('receive');
    } catch (err: any) {
      setError(err?.message || 'Task operation failed.');
      soundFX.play('error');
    } finally {
      setMutating(false);
      setPendingMutation(null);
    }
  };

  const activeList = taskLists.find((l) => l.id === activeListId);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div
        id="google-tasks-panel"
        className="w-full max-w-xl bg-gray-950/95 border-l border-cyan-500/40 p-5 sm:p-6 text-cyan-100 flex flex-col h-full shadow-2xl overflow-y-auto relative"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-950 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
              <CheckSquare className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-tech font-bold text-sm sm:text-base text-cyan-300 tracking-wider">
                GOOGLE TASKS COMMAND
              </h2>
              <p className="text-[11px] text-cyan-500/70 font-mono">
                LISTS • DEADLINES • TO-DO SYNC
              </p>
            </div>
          </div>

          <button
            id="close-tasks-panel-btn"
            onClick={() => {
              soundFX.play('click');
              onClose();
            }}
            className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400 transition-colors"
            title="Close Google Tasks panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Loading State */}
        {isCheckingAuth && (
          <div className="flex-1 flex flex-col items-center justify-center py-12 gap-3 text-cyan-400">
            <RefreshCw className="w-7 h-7 animate-spin" />
            <p className="text-xs font-tech tracking-wider">
              VERIFYING GOOGLE TASKS SESSION...
            </p>
          </div>
        )}

        {/* Signed-Out Connect Screen */}
        {!isCheckingAuth && needsAuth && (
          <div className="my-auto rounded-2xl bg-gray-900/80 border border-cyan-500/30 p-6 text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-cyan-950 border border-cyan-400/40 flex items-center justify-center mx-auto text-cyan-300">
              <ListTodo className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h3 className="font-tech text-base font-bold text-white tracking-wide">
                Connect Google Tasks
              </h3>
              <p className="text-xs text-cyan-200/75 leading-relaxed max-w-sm mx-auto">
                Sign in with Google to view your task lists, create tasks with due dates,
                mark items complete, and manage your daily checklist inside J.A.R.V.I.S.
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

        {/* Authenticated Tasks Workspace */}
        {!isCheckingAuth && !needsAuth && (
          <div className="space-y-4 flex-1 flex flex-col">
            {/* Connected User Bar */}
            <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/30 px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="truncate">
                  <div className="text-xs font-semibold text-emerald-200 truncate">
                    {user?.displayName || user?.email || 'Google Tasks Connected'}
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

            {/* Task Lists Selector + Create List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-tech text-cyan-400 tracking-wider">
                  TASK LISTS
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void fetchTaskLists();
                    if (activeListId) void fetchTasks(activeListId);
                  }}
                  disabled={loadingLists || loadingTasks}
                  className="p-1 rounded hover:bg-cyan-950 text-cyan-400"
                  title="Refresh task lists"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingLists || loadingTasks ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {taskLists.map((list) => (
                  <button
                    key={list.id}
                    type="button"
                    onClick={() => {
                      soundFX.play('click');
                      setActiveListId(list.id);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-tech border transition-all ${
                      list.id === activeListId
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-gray-900 border-cyan-500/20 text-cyan-400/75 hover:border-cyan-400/50'
                    }`}
                  >
                    {list.title}
                  </button>
                ))}
              </div>

              <form onSubmit={handleCreateList} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={newListTitle}
                  onChange={(e) => setNewListTitle(e.target.value)}
                  placeholder="New list name..."
                  className="flex-1 rounded-lg bg-gray-900 border border-cyan-500/25 focus:border-cyan-400 text-xs text-cyan-100 px-3 py-1.5 outline-none"
                />
                <button
                  type="submit"
                  disabled={creatingList || !newListTitle.trim()}
                  className="px-3 py-1.5 rounded-lg bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/40 text-[11px] font-tech text-cyan-300 disabled:opacity-40 flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>{creatingList ? '...' : 'NEW LIST'}</span>
                </button>
              </form>
            </div>

            {/* Add Task Form */}
            {activeListId && (
              <form
                onSubmit={handleCreateTask}
                className="rounded-2xl bg-gray-900/70 border border-cyan-500/25 p-3.5 space-y-2.5"
              >
                <div className="text-[11px] font-tech text-cyan-300 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-cyan-400" />
                  <span>ADD TASK TO {activeList?.title.toUpperCase() || 'LIST'}</span>
                </div>

                <input
                  id="new-task-title-input"
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="What needs to be done?"
                  className="w-full rounded-xl bg-gray-950 border border-cyan-500/30 focus:border-cyan-400 text-xs sm:text-sm text-cyan-100 px-3 py-2 outline-none"
                />

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newTaskNotes}
                    onChange={(e) => setNewTaskNotes(e.target.value)}
                    placeholder="Notes (optional)"
                    className="flex-1 rounded-xl bg-gray-950 border border-cyan-500/25 text-xs text-cyan-100 px-3 py-2 outline-none focus:border-cyan-400"
                  />
                  <input
                    type="date"
                    value={newTaskDue}
                    onChange={(e) => setNewTaskDue(e.target.value)}
                    className="rounded-xl bg-gray-950 border border-cyan-500/25 text-xs text-cyan-100 px-3 py-2 outline-none focus:border-cyan-400"
                  />
                  <button
                    id="create-task-submit-btn"
                    type="submit"
                    disabled={creatingTask || !newTaskTitle.trim()}
                    className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-gray-950 font-tech font-bold text-xs shrink-0"
                  >
                    {creatingTask ? 'ADDING...' : 'ADD TASK'}
                  </button>
                </div>
              </form>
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
                  onClick={() => (activeListId ? void fetchTasks(activeListId) : void fetchTaskLists())}
                  className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-tech text-[10px] shrink-0"
                >
                  RETRY
                </button>
              </div>
            )}

            {/* Loading Skeleton */}
            {(loadingLists || loadingTasks) && (
              <div className="space-y-2.5">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-16 rounded-xl bg-gray-900/70 border border-cyan-500/15 animate-pulse"
                  />
                ))}
              </div>
            )}

            {/* Empty State */}
            {!loadingLists && !loadingTasks && !error && tasks.length === 0 && (
              <div className="rounded-2xl bg-gray-900/60 border border-cyan-500/20 p-6 text-center text-xs text-cyan-300/75">
                {activeListId
                  ? `No tasks in "${activeList?.title || 'this list'}" yet.`
                  : 'No Google Task lists found for this account.'}
              </div>
            )}

            {/* Task List */}
            {!loadingLists && !loadingTasks && tasks.length > 0 && (
              <div className="space-y-2.5 pb-4">
                {tasks.map((task) => {
                  const isCompleted = task.status === 'completed';
                  const isEditing = editingTaskId === task.id;

                  return (
                    <div
                      key={task.id}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isCompleted
                          ? 'bg-gray-900/40 border-emerald-500/20 opacity-75'
                          : 'bg-gray-900/75 border-cyan-500/25 hover:border-cyan-400/50'
                      }`}
                    >
                      {isEditing ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="w-full rounded-lg bg-gray-950 border border-cyan-500/40 text-xs text-cyan-100 px-2.5 py-1.5 outline-none"
                          />
                          <input
                            type="text"
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            placeholder="Notes"
                            className="w-full rounded-lg bg-gray-950 border border-cyan-500/25 text-xs text-cyan-100 px-2.5 py-1.5 outline-none"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="date"
                              value={editDue}
                              onChange={(e) => setEditDue(e.target.value)}
                              className="rounded-lg bg-gray-950 border border-cyan-500/25 text-xs text-cyan-100 px-2.5 py-1 outline-none"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingTaskId(null)}
                                className="px-2.5 py-1 rounded-lg bg-gray-800 text-xs text-cyan-300"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={!editTitle.trim()}
                                onClick={() =>
                                  setPendingMutation({
                                    type: 'update_task',
                                    listId: activeListId,
                                    task,
                                    title: editTitle.trim(),
                                    notes: editNotes,
                                    due: editDue,
                                  })
                                }
                                className="px-3 py-1 rounded-lg bg-cyan-500 text-gray-950 font-tech font-bold text-xs disabled:opacity-40"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() =>
                                setPendingMutation({
                                  type: 'toggle_status',
                                  listId: activeListId,
                                  task,
                                  nextStatus: isCompleted ? 'needsAction' : 'completed',
                                })
                              }
                              className="mt-0.5 text-cyan-400 hover:text-emerald-400 shrink-0"
                              title={isCompleted ? 'Mark as incomplete' : 'Mark as completed'}
                            >
                              {isCompleted ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>

                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-sm font-medium break-words ${
                                  isCompleted ? 'line-through text-cyan-300/60' : 'text-white'
                                }`}
                              >
                                {task.title}
                              </div>
                              {task.notes && (
                                <p className="text-xs text-cyan-200/70 mt-1 break-words">
                                  {task.notes}
                                </p>
                              )}
                              {task.due && (
                                <div className="inline-flex items-center gap-1 mt-1.5 text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950/70 border border-cyan-500/30 text-cyan-300">
                                  <Calendar className="w-3 h-3" />
                                  <span>Due: {new Date(task.due).toLocaleDateString()}</span>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditingTask(task)}
                              className="p-1.5 rounded-lg hover:bg-cyan-950 text-cyan-400/80 hover:text-cyan-200"
                              title="Edit task"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingMutation({
                                  type: 'delete_task',
                                  listId: activeListId,
                                  task,
                                })
                              }
                              className="p-1.5 rounded-lg hover:bg-red-950/70 text-cyan-400/70 hover:text-red-400"
                              title="Delete task"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Explicit Confirmation Modal for Mutating / Destructive Operations */}
        {pendingMutation && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl bg-gray-950 border border-amber-500/50 p-5 space-y-4 shadow-2xl">
              <div className="flex items-center gap-2.5 text-amber-300">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h4 className="font-tech font-bold text-sm tracking-wider">
                  {pendingMutation.type === 'delete_task'
                    ? 'CONFIRM DELETE TASK'
                    : pendingMutation.type === 'toggle_status'
                    ? 'CONFIRM TASK STATUS CHANGE'
                    : 'CONFIRM TASK UPDATE'}
                </h4>
              </div>

              <p className="text-xs text-gray-200 leading-relaxed">
                {pendingMutation.type === 'delete_task' &&
                  `Delete task "${pendingMutation.task.title}" from "${activeList?.title || 'Google Tasks'}"? This action cannot be undone.`}
                {pendingMutation.type === 'toggle_status' &&
                  `Mark task "${pendingMutation.task.title}" as ${
                    pendingMutation.nextStatus === 'completed' ? 'completed' : 'incomplete'
                  }?`}
                {pendingMutation.type === 'update_task' &&
                  `Update task "${pendingMutation.task.title}" to "${pendingMutation.title}"?`}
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
                    pendingMutation.type === 'delete_task'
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
