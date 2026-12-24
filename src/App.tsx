import React, { useState, useEffect, useCallback, useRef } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Message, VoiceSettings, AssistantState, MeetSpace } from './types';
import { ArcReactor } from './components/ArcReactor';
import { ChatTimeline } from './components/ChatTimeline';
import { ControlDock } from './components/ControlDock';
import { HeaderHUD } from './components/HeaderHUD';
import { SettingsModal } from './components/SettingsModal';
import { TelemetryDrawer } from './components/TelemetryDrawer';
import { GoogleMeetPanel } from './components/GoogleMeetPanel';
import { GoogleMapsPanel } from './components/GoogleMapsPanel';
import { GoogleContactsPanel } from './components/GoogleContactsPanel';
import { GoogleTasksPanel } from './components/GoogleTasksPanel';
import { GoogleChatPanel } from './components/GoogleChatPanel';
import { GoogleDrivePanel } from './components/GoogleDrivePanel';
import { GoogleSheetsPanel } from './components/GoogleSheetsPanel';
import { InstagramPanel } from './components/InstagramPanel';
import { PlatformsHubPanel } from './components/PlatformsHubPanel';
import { OfflineIndicator } from './components/OfflineIndicator';
import { voiceSynthesizer, speechRecognizer } from './utils/speech';
import { soundFX } from './utils/audioEffects';
import { processJarvisCommand } from './utils/commandProcessor';
import {
  acquireWakeLock,
  releaseWakeLock,
  sendBackgroundNotification,
} from './utils/backgroundManager';
import { auth, signInWithFirebaseGoogle, signOutFirebase } from './firebase';
import {
  ensureUserProfileAndLoadSettings,
  saveUserSettingsToCloud,
  subscribeUserMessages,
  saveMessageToCloud,
  clearUserMessagesFromCloud,
} from './utils/firestoreSync';
import {
  initMeetAuth,
  googleSignIn,
  getAccessToken,
  clearAccessToken,
  logoutGoogleMeet,
} from './utils/googleMeetAuth';
import { AlertCircle } from 'lucide-react';

const STORAGE_KEY_SETTINGS = 'jarvis_voice_settings_v1';
const STORAGE_KEY_MESSAGES = 'jarvis_chat_history_v1';

const DEFAULT_SETTINGS: VoiceSettings = {
  voiceName: '',
  recognitionLang: 'en-IN',
  pitch: 0.95,
  rate: 1.02,
  volume: 1.0,
  autoSpeak: true,
  soundEffects: true,
  wakeWordEnabled: false,
  backgroundNotifications: false,
  keepAwake: false,
};

export default function App() {
  const [messages, setMessages] = useState<Message[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_MESSAGES);
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return [
      {
        id: 'init-1',
        role: 'assistant',
        content: "Hey! Kaise ho? Main J.A.R.V.I.S. hoon — kuch bhi poocho, aasaan shabdon me ek dost ki tarah samjhaunga. Batao aaj kis baat pe help chahiye?",
        timestamp: new Date().toISOString(),
      },
    ];
  });

  const [settings, setSettings] = useState<VoiceSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    } catch (_) {}
    return DEFAULT_SETTINGS;
  });

  const [state, setState] = useState<AssistantState>('idle');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [enableSearch, setEnableSearch] = useState(false);
  const [continuousMode, setContinuousMode] = useState(false);
  const [viewMode, setViewMode] = useState<'split' | 'reactor' | 'chat'>('split');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isTelemetryOpen, setIsTelemetryOpen] = useState(false);
  const [isMeetOpen, setIsMeetOpen] = useState(false);
  const [isMapsOpen, setIsMapsOpen] = useState(false);
  const [isContactsOpen, setIsContactsOpen] = useState(false);
  const [isTasksOpen, setIsTasksOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isDriveOpen, setIsDriveOpen] = useState(false);
  const [isSheetsOpen, setIsSheetsOpen] = useState(false);
  const [isInstagramOpen, setIsInstagramOpen] = useState(false);
  const [isInstagramConnected, setIsInstagramConnected] = useState(false);
  const [isPlatformsOpen, setIsPlatformsOpen] = useState(false);
  const [whatsAppDraftMessage, setWhatsAppDraftMessage] = useState('');
  const [mapsInitialQuery, setMapsInitialQuery] = useState('');
  const [contactsInitialQuery, setContactsInitialQuery] = useState('');
  const [driveInitialQuery, setDriveInitialQuery] = useState('');
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const [meetUser, setMeetUser] = useState<User | null>(null);
  const [meetToken, setMeetToken] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const cloudHydratedUidRef = useRef<string | null>(null);
  const lastSavedSettingsJsonRef = useRef<string>('');
  const settingsRef = useRef<VoiceSettings>(settings);
  settingsRef.current = settings;

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Save history to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_MESSAGES, JSON.stringify(messages.slice(-30)));
    } catch (_) {}
  }, [messages]);

  // Save settings to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    } catch (_) {}
    soundFX.setEnabled(settings.soundEffects);
  }, [settings]);

  // Keep Screen Awake (Wake Lock) lifecycle with visibilitychange re-acquisition
  useEffect(() => {
    if (!settings.keepAwake) {
      releaseWakeLock();
      return;
    }

    acquireWakeLock();
    const handleVisibilityChange = () => {
      if (!document.hidden && settingsRef.current.keepAwake) {
        acquireWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      releaseWakeLock();
    };
  }, [settings.keepAwake]);

  // Firebase Auth readiness gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        cloudHydratedUidRef.current = null;
        lastSavedSettingsJsonRef.current = '';
      }
    });
    return () => unsub();
  }, []);

  // Hydrate cloud settings and subscribe to Firestore messages when authenticated
  const firebaseUid = firebaseUser?.uid;
  useEffect(() => {
    if (!authReady || !firebaseUid || !firebaseUser) return;

    let cancelled = false;
    ensureUserProfileAndLoadSettings(firebaseUser, settingsRef.current)
      .then((cloudSettings) => {
        if (cancelled) return;
        lastSavedSettingsJsonRef.current = JSON.stringify(cloudSettings);
        cloudHydratedUidRef.current = firebaseUid;
        setSettings(cloudSettings);
      })
      .catch((err) => {
        console.error('Failed to load Firestore profile:', err);
      });

    const unsubMessages = subscribeUserMessages(
      firebaseUid,
      (cloudMessages) => {
        if (cloudMessages.length > 0) {
          setMessages(cloudMessages);
        }
      },
      (err) => {
        console.error('Firestore message listener error:', err);
      }
    );

    return () => {
      cancelled = true;
      unsubMessages();
    };
  }, [authReady, firebaseUid, firebaseUser]);

  // Debounced settings sync to Firestore (>= 1s, skip no-op writes)
  useEffect(() => {
    if (!authReady || !firebaseUid || cloudHydratedUidRef.current !== firebaseUid) {
      return;
    }
    const serialized = JSON.stringify(settings);
    if (serialized === lastSavedSettingsJsonRef.current) return;

    const timer = window.setTimeout(() => {
      lastSavedSettingsJsonRef.current = serialized;
      saveUserSettingsToCloud(firebaseUid, settings).catch((err) => {
        console.error('Failed to sync settings to Firestore:', err);
      });
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [authReady, firebaseUid, settings]);

  const persistCloudMessage = useCallback(
    (msg: Message) => {
      if (!authReady || !firebaseUid || cloudHydratedUidRef.current !== firebaseUid) return;
      saveMessageToCloud(firebaseUid, msg).catch((err) => {
        console.error('Failed to save message to Firestore:', err);
      });
    },
    [authReady, firebaseUid]
  );

  const handleToggleCloudSync = async () => {
    if (firebaseUser) {
      try {
        clearAccessToken();
        setMeetUser(null);
        setMeetToken(null);
        setNeedsAuth(true);
        await signOutFirebase();
        soundFX.play('deactivate');
      } catch (err: any) {
        setErrorMessage(err?.message || 'Failed to sign out of cloud sync.');
      }
      return;
    }

    try {
      await signInWithFirebaseGoogle();
      soundFX.play('receive');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Google sign-in was cancelled or blocked.');
      soundFX.play('error');
    }
  };

  // Hook speech synthesizer state changes
  useEffect(() => {
    voiceSynthesizer.setListener((speaking) => {
      setState((prev) => {
        if (speaking) return 'speaking';
        if (prev === 'speaking') return 'idle';
        return prev;
      });
    });
  }, []);

  // Check speech recognition support on mount
  useEffect(() => {
    if (!speechRecognizer.isSupported()) {
      setErrorMessage("Speech recognition is not supported in this browser. Please open in Google Chrome on Android or desktop, or type your commands below.");
    }
  }, []);

  // Google Maps Platform two-tier quota exceeded banner listener
  useEffect(() => {
    const handleQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
  }, []);

  // Check Instagram OAuth session status on mount
  useEffect(() => {
    fetch('/api/instagram/auth/status', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.connected === 'boolean') {
          setIsInstagramConnected(data.connected);
        }
      })
      .catch(() => {
        // Ignore transient status check failure on initial load
      });
  }, []);

  // Initialize Google Meet Firebase Auth session listener
  useEffect(() => {
    const unsubscribe = initMeetAuth(
      (user, token) => {
        setMeetUser(user);
        setMeetToken(token);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        setAuthNotice(null);
      },
      () => {
        setMeetUser(null);
        setMeetToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleMeetSignIn = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const res = await googleSignIn();
      if (res) {
        setMeetUser(res.user);
        setMeetToken(res.accessToken);
        setNeedsAuth(false);
        soundFX.play('receive');
      }
    } catch (err: any) {
      console.error('Google Meet sign-in error:', err);
      setAuthNotice(err?.message || 'Google sign-in was cancelled or blocked. Please try again.');
      soundFX.play('error');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleMeetSignOut = async () => {
    try {
      await logoutGoogleMeet();
      setMeetUser(null);
      setMeetToken(null);
      setNeedsAuth(true);
      setAuthNotice(null);
    } catch (err) {
      console.error('Google Meet sign-out error:', err);
    }
  };

  const handleMeetAuthExpired = useCallback(() => {
    clearAccessToken();
    setMeetToken(null);
    setNeedsAuth(true);
    setAuthNotice('Your Google Meet session expired. Please sign in again to continue.');
  }, []);

  // Send message to Gemini server API or execute local browser commands
  const handleSendMessage = async (text: string, isVoice: boolean = false) => {
    if (!text.trim() || state === 'processing') return;

    // Stop speaking if currently speaking
    voiceSynthesizer.stop();

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text.trim(),
      timestamp: new Date().toISOString(),
      isVoice,
    };

    setErrorMessage(null);

    // Check if the input is a local command (Hindi, Hinglish, or English)
    const cmdResult = processJarvisCommand(text.trim());

    if (cmdResult.isCommand && cmdResult.handledLocally) {
      // Handle Google Meet Space creation command via authenticated API
      if (cmdResult.triggerAppAction === 'createMeet') {
        const activeToken = getAccessToken();
        if (!activeToken) {
          const authPromptMsg: Message = {
            id: `jarvis-cmd-${Date.now()}`,
            role: 'assistant',
            content: 'Please sign in with Google in the Google Meet panel so I can create a Meet space for you, sir.',
            timestamp: new Date().toISOString(),
            commandAction: {
              type: 'create_meet',
              label: 'GOOGLE SIGN-IN REQUIRED',
              status: 'info',
              actionDetails: 'Opened Google Meet panel for authentication.',
            },
          };
          setMessages((prev) => [...prev, userMessage, authPromptMsg]);
          persistCloudMessage(userMessage);
          persistCloudMessage(authPromptMsg);
          setIsMeetOpen(true);
          soundFX.play('receive');
          if (settings.autoSpeak) {
            setState('speaking');
            voiceSynthesizer.speak(authPromptMsg.content, settings, () => setState('idle'));
          }
          return;
        }

        setMessages((prev) => [...prev, userMessage]);
        persistCloudMessage(userMessage);
        setState('processing');
        try {
          const res = await fetch('/api/meet/spaces', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${activeToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              config: { accessType: 'TRUSTED', entryPointAccess: 'ALL' },
            }),
          });
          if (res.status === 401) {
            handleMeetAuthExpired();
            setIsMeetOpen(true);
            throw new Error('Your Google Meet session expired. Please sign in again in the Google Meet panel.');
          }
          const data: MeetSpace & { error?: string } = await res.json();
          if (!res.ok) {
            throw new Error(data.error || 'Failed to create Google Meet space.');
          }
          const createdMsg: Message = {
            id: `jarvis-meet-${Date.now()}`,
            role: 'assistant',
            content: `Google Meet space initialized, sir. Meeting code: **${data.meetingCode}**.\n\nLink: ${data.meetingUri}`,
            timestamp: new Date().toISOString(),
            commandAction: {
              type: 'create_meet',
              label: `MEET: ${data.meetingCode}`,
              status: 'executed',
              url: data.meetingUri,
              actionDetails: 'Google Meet space created and ready to join.',
            },
          };
          setMessages((prev) => [...prev, createdMsg]);
          persistCloudMessage(createdMsg);
          soundFX.play('receive');
          if (settings.autoSpeak) {
            setState('speaking');
            voiceSynthesizer.speak(
              `Google Meet space ready, sir. Your meeting code is ${data.meetingCode}.`,
              settings,
              () => {
                setState('idle');
                if (continuousMode) startListening();
              }
            );
          } else {
            setState('idle');
          }
        } catch (err: any) {
          const errMsg = err?.message || 'Unable to create Google Meet space.';
          const meetErrMsg: Message = {
            id: `jarvis-meet-err-${Date.now()}`,
            role: 'assistant',
            content: errMsg,
            timestamp: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, meetErrMsg]);
          persistCloudMessage(meetErrMsg);
          soundFX.play('error');
          setState('idle');
        }
        return;
      }

      // Handle Google Tasks creation command via authenticated API
      if (cmdResult.triggerAppAction === 'createTask' && cmdResult.taskTitle) {
        const activeToken = getAccessToken();
        if (!activeToken) {
          const authPromptMsg: Message = {
            id: `jarvis-cmd-${Date.now()}`,
            role: 'assistant',
            content: 'Please sign in with Google in the Google Tasks panel so I can add that task for you, sir.',
            timestamp: new Date().toISOString(),
            commandAction: {
              type: 'create_task',
              label: 'GOOGLE SIGN-IN REQUIRED',
              status: 'info',
              actionDetails: 'Opened Google Tasks panel for authentication.',
            },
          };
          setMessages((prev) => [...prev, userMessage, authPromptMsg]);
          persistCloudMessage(userMessage);
          persistCloudMessage(authPromptMsg);
          setIsTasksOpen(true);
          soundFX.play('receive');
          if (settings.autoSpeak) {
            setState('speaking');
            voiceSynthesizer.speak(authPromptMsg.content, settings, () => setState('idle'));
          }
          return;
        }

        setMessages((prev) => [...prev, userMessage]);
        persistCloudMessage(userMessage);
        setState('processing');
        try {
          const res = await fetch('/api/tasks/lists/%40default/items', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${activeToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ title: cmdResult.taskTitle }),
          });
          if (res.status === 401) {
            handleMeetAuthExpired();
            setIsTasksOpen(true);
            throw new Error('Your Google Tasks session expired. Please sign in again in the Google Tasks panel.');
          }
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || 'Failed to add task.');
          }
          const createdMsg: Message = {
            id: `jarvis-task-${Date.now()}`,
            role: 'assistant',
            content: `Added **"${data.title}"** to your Google Tasks list, sir.`,
            timestamp: new Date().toISOString(),
            commandAction: {
              type: 'create_task',
              label: `TASK ADDED: ${String(data.title || cmdResult.taskTitle).slice(0, 24)}`,
              status: 'executed',
              actionDetails: 'Task created in Google Tasks.',
            },
          };
          setMessages((prev) => [...prev, createdMsg]);
          persistCloudMessage(createdMsg);
          soundFX.play('receive');
          if (settings.autoSpeak) {
            setState('speaking');
            voiceSynthesizer.speak(
              `Added ${data.title} to your Google Tasks, sir.`,
              settings,
              () => {
                setState('idle');
                if (continuousMode) startListening();
              }
            );
          } else {
            setState('idle');
          }
        } catch (err: any) {
          const errMsg = err?.message || 'Unable to add Google Task.';
          const taskErrMsg: Message = {
            id: `jarvis-task-err-${Date.now()}`,
            role: 'assistant',
            content: errMsg,
            timestamp: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, taskErrMsg]);
          persistCloudMessage(taskErrMsg);
          soundFX.play('error');
          setState('idle');
        }
        return;
      }

      // Execute any in-app trigger actions
      if (cmdResult.triggerAppAction === 'clearChat') {
        const resetMsg: Message = {
          id: `jarvis-cmd-${Date.now()}`,
          role: 'assistant',
          content: cmdResult.replyText,
          timestamp: new Date().toISOString(),
          commandAction: cmdResult.commandAction,
        };
        setMessages([resetMsg]);
        if (firebaseUid) {
          clearUserMessagesFromCloud(firebaseUid)
            .then(() => persistCloudMessage(resetMsg))
            .catch((err) => console.error('Failed to clear Firestore messages:', err));
        }
      } else {
        const assistantMessage: Message = {
          id: `jarvis-cmd-${Date.now()}`,
          role: 'assistant',
          content: cmdResult.replyText,
          timestamp: new Date().toISOString(),
          commandAction: cmdResult.commandAction,
        };
        setMessages((prev) => [...prev, userMessage, assistantMessage]);
        persistCloudMessage(userMessage);
        persistCloudMessage(assistantMessage);
      }

      if (cmdResult.triggerAppAction === 'openDiagnostics') {
        setIsTelemetryOpen(true);
      } else if (cmdResult.triggerAppAction === 'openSettings') {
        setIsSettingsOpen(true);
      } else if (cmdResult.triggerAppAction === 'openMeet') {
        setIsMeetOpen(true);
      } else if (cmdResult.triggerAppAction === 'openMaps') {
        setMapsInitialQuery(cmdResult.mapQuery || '');
        setIsMapsOpen(true);
      } else if (cmdResult.triggerAppAction === 'openContacts') {
        setContactsInitialQuery(cmdResult.contactQuery || '');
        setIsContactsOpen(true);
      } else if (cmdResult.triggerAppAction === 'openTasks') {
        setIsTasksOpen(true);
      } else if (cmdResult.triggerAppAction === 'openChat') {
        setIsChatOpen(true);
      } else if (cmdResult.triggerAppAction === 'openDrive') {
        setDriveInitialQuery(cmdResult.driveQuery || '');
        setIsDriveOpen(true);
      } else if (cmdResult.triggerAppAction === 'openSheets') {
        setIsSheetsOpen(true);
      } else if (cmdResult.triggerAppAction === 'openInstagram') {
        setIsInstagramOpen(true);
      } else if (cmdResult.triggerAppAction === 'openPlatforms') {
        setWhatsAppDraftMessage(cmdResult.whatsappMessage || '');
        setIsPlatformsOpen(true);
      }

      soundFX.play(cmdResult.commandAction?.status === 'unsupported' ? 'error' : 'receive');

      if (cmdResult.triggerAppAction === 'stopVoice') {
        setState('idle');
        return;
      }

      // Auto-vocalize response if enabled
      if (settings.autoSpeak) {
        setState('speaking');
        voiceSynthesizer.speak(cmdResult.replyText, settings, () => {
          setState('idle');
          if (continuousMode) {
            startListening();
          }
        });
      } else {
        setState('idle');
      }
      return;
    }

    // Transmission flow to Gemini core
    setMessages((prev) => [...prev, userMessage]);
    persistCloudMessage(userMessage);
    setState('processing');

    const shouldEnableSearch = Boolean(enableSearch || cmdResult.forceSearchGrounding);

    try {
      // Build conversation history for context
      const historyPayload = messages.slice(-10).map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text.trim(),
          history: historyPayload,
          enableSearch: shouldEnableSearch,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const apiErrorText =
          typeof data?.error === 'string' && data.error.trim()
            ? data.error
            : 'Unable to complete Gemini request right now. Please try again shortly.';

        soundFX.play('error');
        setErrorMessage(apiErrorText);

        const assistantErrorMessage: Message = {
          id: `jarvis-error-${Date.now()}`,
          role: 'assistant',
          content: apiErrorText,
          timestamp: new Date().toISOString(),
          isHighDemand: true,
        };
        setMessages((prev) => [...prev, assistantErrorMessage]);
        persistCloudMessage(assistantErrorMessage);

        if (settings.autoSpeak) {
          setState('speaking');
          voiceSynthesizer.speak(apiErrorText, settings, () => {
            setState('idle');
            if (continuousMode) {
              startListening();
            }
          });
        } else {
          setState('idle');
        }
        return;
      }

      const assistantMessage: Message = {
        id: `jarvis-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        timestamp: data.timestamp || new Date().toISOString(),
        sources: data.sources,
        modelUsed: data.modelUsed,
        isHighDemand: data.isHighDemand,
      };

      setMessages((prev) => [...prev, assistantMessage]);
      persistCloudMessage(assistantMessage);
      soundFX.play('receive');

      // Send background notification if user switched tabs/apps while waiting
      if (settings.backgroundNotifications && document.hidden) {
        sendBackgroundNotification('J.A.R.V.I.S.', data.reply, true);
      }

      // Auto-vocalize response if enabled
      if (settings.autoSpeak) {
        setState('speaking');
        voiceSynthesizer.speak(data.reply, settings, () => {
          setState('idle');
          // If continuous hands-free voice is enabled, resume listening!
          if (continuousMode) {
            startListening();
          }
        });
      } else {
        setState('idle');
      }
    } catch (err: any) {
      console.warn('Chat network warning:', err?.message || err);
      soundFX.play('error');

      const errorText =
        err?.message && err.message !== 'Failed to fetch'
          ? err.message
          : 'Unable to reach J.A.R.V.I.S. core service. Please verify your network connection and API configuration.';

      setErrorMessage(errorText);

      const assistantErrorMessage: Message = {
        id: `jarvis-error-${Date.now()}`,
        role: 'assistant',
        content: errorText,
        timestamp: new Date().toISOString(),
        isHighDemand: true,
      };
      setMessages((prev) => [...prev, assistantErrorMessage]);
      persistCloudMessage(assistantErrorMessage);

      if (settings.autoSpeak) {
        setState('speaking');
        voiceSynthesizer.speak(errorText, settings, () => {
          setState('idle');
          if (continuousMode) {
            startListening();
          }
        });
      } else {
        setState('idle');
      }
    }
  };

  // Start voice recognition
  const startListening = useCallback(() => {
    // If speaking, interrupt
    voiceSynthesizer.stop();
    soundFX.play('activate');
    setInterimTranscript('');
    setErrorMessage(null);

    speechRecognizer.start(
      {
        onStart: () => {
          setState('listening');
        },
        onResult: (transcript, isFinal) => {
          setInterimTranscript(transcript);
          if (isFinal) {
            speechRecognizer.stop();
            // Short delay so user sees final recognized text before dispatch
            setTimeout(() => {
              setInterimTranscript('');
              handleSendMessage(transcript, true);
            }, 100);
          }
        },
        onError: (err) => {
          setErrorMessage(err);
          setState('idle');
          soundFX.play('error');
        },
        onEnd: () => {
          setInterimTranscript('');
          setState((prev) => (prev === 'listening' ? 'idle' : prev));
        },
      },
      continuousMode,
      settings.recognitionLang || 'en-IN'
    );
  }, [continuousMode, handleSendMessage, settings]);

  // Toggle voice recognition / interruption
  const handleToggleVoice = () => {
    if (state === 'speaking') {
      voiceSynthesizer.stop();
      setState('idle');
      soundFX.play('deactivate');
    } else if (state === 'listening') {
      speechRecognizer.stop();
      setState('idle');
      soundFX.play('deactivate');
    } else {
      startListening();
    }
  };

  const handleSpeakText = (text: string) => {
    voiceSynthesizer.speak(text, settings, () => {
      setState('idle');
    });
  };

  const handleClearHistory = () => {
    voiceSynthesizer.stop();
    speechRecognizer.stop();
    const resetMsg: Message = {
      id: `init-${Date.now()}`,
      role: 'assistant',
      content: "Chat bilkul saaf kar diya! Chalo fresh start karte hain — batao ab kya baat karni hai?",
      timestamp: new Date().toISOString(),
    };
    setMessages([resetMsg]);
    if (firebaseUid) {
      clearUserMessagesFromCloud(firebaseUid)
        .then(() => persistCloudMessage(resetMsg))
        .catch((err) => console.error('Failed to clear Firestore messages:', err));
    }
    setState('idle');
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-gray-950 text-cyan-50 font-sans relative overflow-hidden hud-grid">
      {/* Google Maps Platform Demo Key Quota Banner */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Background Holographic Scanline & Radial glow */}
      <div className="absolute inset-0 bg-gradient-to-b from-cyan-950/20 via-transparent to-gray-950/90 pointer-events-none" />
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />

      {/* Top HUD Header */}
      <HeaderHUD
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenTelemetry={() => setIsTelemetryOpen(true)}
        onOpenMeet={() => setIsMeetOpen(true)}
        onOpenMaps={() => {
          setMapsInitialQuery('');
          setIsMapsOpen(true);
        }}
        onOpenContacts={() => {
          setContactsInitialQuery('');
          setIsContactsOpen(true);
        }}
        onOpenTasks={() => setIsTasksOpen(true)}
        onOpenChat={() => setIsChatOpen(true)}
        onOpenDrive={() => {
          setDriveInitialQuery('');
          setIsDriveOpen(true);
        }}
        onOpenSheets={() => setIsSheetsOpen(true)}
        onOpenInstagram={() => setIsInstagramOpen(true)}
        onOpenPlatforms={() => {
          setWhatsAppDraftMessage('');
          setIsPlatformsOpen(true);
        }}
        isMeetConnected={!needsAuth && Boolean(meetToken)}
        isInstagramConnected={isInstagramConnected}
        isCloudSynced={Boolean(firebaseUser)}
        cloudUserEmail={firebaseUser?.email}
        onToggleCloudSync={handleToggleCloudSync}
        onClearHistory={handleClearHistory}
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
      />

      {/* Error notification banner */}
      {errorMessage && (
        <div className="bg-red-950/80 border-b border-red-500/40 px-4 py-2 text-xs text-red-200 flex items-center justify-between z-30 animate-fadeIn">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            onClick={() => setErrorMessage(null)}
            className="text-red-400 hover:text-red-200 text-xs px-2 py-0.5"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col md:flex-row overflow-hidden relative z-10">
        {/* Arc Reactor Core Section (Visible in Split or Reactor view) */}
        {(viewMode === 'split' || viewMode === 'reactor') && (
          <section
            aria-label="JARVIS Core Status"
            className={`flex flex-col items-center justify-center p-4 sm:p-6 transition-all duration-300 relative ${
              viewMode === 'reactor'
                ? 'flex-1'
                : 'border-b md:border-b-0 md:border-r border-cyan-500/20 md:w-[320px] lg:w-[380px] shrink-0 bg-gray-950/50 backdrop-blur-sm'
            }`}
          >
            {/* Ambient status label */}
            <div className="mb-4 text-center">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-950/70 border border-cyan-500/30 text-[11px] font-tech text-cyan-300">
                <span
                  className={`w-2 h-2 rounded-full ${
                    state === 'listening'
                      ? 'bg-cyan-400 animate-ping'
                      : state === 'speaking'
                      ? 'bg-cyan-300 animate-pulse'
                      : state === 'processing'
                      ? 'bg-blue-400 animate-spin'
                      : 'bg-emerald-400'
                  }`}
                />
                CORE STATUS: {state.toUpperCase()}
              </div>
            </div>

            {/* Central Arc Reactor Interactive Element */}
            <ArcReactor
              state={state}
              audioLevel={audioLevel}
              onToggleVoice={handleToggleVoice}
              compact={viewMode === 'split' && window.innerWidth < 768}
            />

            {/* Sub-status and quick voice prompt info */}
            <div className="mt-4 text-center max-w-xs">
              <p className="text-xs font-tech text-cyan-400/80 tracking-wider">
                {state === 'listening'
                  ? 'LISTENING TO VOCAL TRANSMISSION...'
                  : state === 'speaking'
                  ? 'TRANSMITTING VOCAL AUDIO...'
                  : state === 'processing'
                  ? 'SYNTHESIZING NEURAL PATTERNS...'
                  : 'TAP CORE OR MIC FOR VOICE TRANSMISSION'}
              </p>
            </div>
          </section>
        )}

        {/* Chat Timeline Section (Visible in Split or Chat view) */}
        {(viewMode === 'split' || viewMode === 'chat') && (
          <section
            aria-label="Conversation Timeline"
            className="flex-1 flex flex-col overflow-hidden bg-gray-950/30"
          >
            <ChatTimeline
              messages={messages}
              state={state}
              interimTranscript={interimTranscript}
              onQuickPrompt={(text) => handleSendMessage(text, false)}
              voiceSettings={settings}
              onSpeakText={handleSpeakText}
            />
          </section>
        )}
      </main>

      {/* Bottom Control Dock */}
      <ControlDock
        state={state}
        onToggleVoice={handleToggleVoice}
        onSendMessage={(text) => handleSendMessage(text, false)}
        autoSpeak={settings.autoSpeak}
        onToggleAutoSpeak={() =>
          setSettings((prev) => ({ ...prev, autoSpeak: !prev.autoSpeak }))
        }
        enableSearch={enableSearch}
        onToggleSearch={() => setEnableSearch((prev) => !prev)}
        continuousMode={continuousMode}
        onToggleContinuous={() => setContinuousMode((prev) => !prev)}
        recognitionLang={settings.recognitionLang || 'en-IN'}
        onChangeRecognitionLang={(lang) => {
          setSettings((prev) => ({ ...prev, recognitionLang: lang }));
          speechRecognizer.setLanguage(lang);
        }}
        interimTranscript={interimTranscript}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={setSettings}
      />

      {/* Telemetry Drawer */}
      <TelemetryDrawer
        isOpen={isTelemetryOpen}
        onClose={() => setIsTelemetryOpen(false)}
        onRunDiagnosticCommand={(cmd) => handleSendMessage(cmd, false)}
      />

      {/* Google Meet Command Panel */}
      <GoogleMeetPanel
        isOpen={isMeetOpen}
        onClose={() => setIsMeetOpen(false)}
        user={meetUser}
        token={meetToken}
        isCheckingAuth={isCheckingAuth}
        needsAuth={needsAuth}
        isLoggingIn={isLoggingIn}
        authNotice={authNotice}
        onSignIn={handleMeetSignIn}
        onSignOut={handleMeetSignOut}
        onAuthExpired={handleMeetAuthExpired}
        onSpaceCreated={(space) => {
          const msg: Message = {
            id: `jarvis-meet-${Date.now()}`,
            role: 'assistant',
            content: `Google Meet space created: **${space.meetingCode}**.\n\nJoin link: ${space.meetingUri}`,
            timestamp: new Date().toISOString(),
            commandAction: {
              type: 'create_meet',
              label: `MEET: ${space.meetingCode}`,
              status: 'executed',
              url: space.meetingUri,
              actionDetails: 'Google Meet space provisioned from Meet HUD.',
            },
          };
          setMessages((prev) => [...prev, msg]);
          persistCloudMessage(msg);
        }}
      />

      {/* Google Maps Satellite HUD Panel */}
      <GoogleMapsPanel
        isOpen={isMapsOpen}
        onClose={() => setIsMapsOpen(false)}
        initialQuery={mapsInitialQuery}
      />

      {/* Google Contacts Directory Panel */}
      <GoogleContactsPanel
        isOpen={isContactsOpen}
        onClose={() => setIsContactsOpen(false)}
        initialQuery={contactsInitialQuery}
        user={meetUser}
        token={meetToken}
        isCheckingAuth={isCheckingAuth}
        needsAuth={needsAuth}
        isLoggingIn={isLoggingIn}
        authNotice={authNotice}
        onSignIn={handleMeetSignIn}
        onSignOut={handleMeetSignOut}
        onAuthExpired={handleMeetAuthExpired}
      />

      {/* Google Tasks Command Panel */}
      <GoogleTasksPanel
        isOpen={isTasksOpen}
        onClose={() => setIsTasksOpen(false)}
        user={meetUser}
        token={meetToken}
        isCheckingAuth={isCheckingAuth}
        needsAuth={needsAuth}
        isLoggingIn={isLoggingIn}
        authNotice={authNotice}
        onSignIn={handleMeetSignIn}
        onSignOut={handleMeetSignOut}
        onAuthExpired={handleMeetAuthExpired}
      />

      {/* Google Chat Command Panel */}
      <GoogleChatPanel
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
        user={meetUser}
        token={meetToken}
        isCheckingAuth={isCheckingAuth}
        needsAuth={needsAuth}
        isLoggingIn={isLoggingIn}
        authNotice={authNotice}
        onSignIn={handleMeetSignIn}
        onSignOut={handleMeetSignOut}
        onAuthExpired={handleMeetAuthExpired}
      />

      {/* Google Drive Vault Panel */}
      <GoogleDrivePanel
        isOpen={isDriveOpen}
        onClose={() => setIsDriveOpen(false)}
        initialQuery={driveInitialQuery}
        user={meetUser}
        token={meetToken}
        isCheckingAuth={isCheckingAuth}
        needsAuth={needsAuth}
        isLoggingIn={isLoggingIn}
        authNotice={authNotice}
        onSignIn={handleMeetSignIn}
        onSignOut={handleMeetSignOut}
        onAuthExpired={handleMeetAuthExpired}
      />

      {/* Google Sheets Matrix Panel */}
      <GoogleSheetsPanel
        isOpen={isSheetsOpen}
        onClose={() => setIsSheetsOpen(false)}
        user={meetUser}
        token={meetToken}
        isCheckingAuth={isCheckingAuth}
        needsAuth={needsAuth}
        isLoggingIn={isLoggingIn}
        authNotice={authNotice}
        onSignIn={handleMeetSignIn}
        onSignOut={handleMeetSignOut}
        onAuthExpired={handleMeetAuthExpired}
      />

      {/* Instagram Uplink Panel */}
      <InstagramPanel
        isOpen={isInstagramOpen}
        onClose={() => setIsInstagramOpen(false)}
        onConnectionChange={setIsInstagramConnected}
      />

      {/* Mobile Platforms & Social Apps Hub */}
      <PlatformsHubPanel
        isOpen={isPlatformsOpen}
        onClose={() => setIsPlatformsOpen(false)}
        initialWhatsAppMessage={whatsAppDraftMessage}
        onOpenInApp={(panel) => {
          if (panel === 'instagram') setIsInstagramOpen(true);
          else if (panel === 'maps') setIsMapsOpen(true);
          else if (panel === 'meet') setIsMeetOpen(true);
          else if (panel === 'contacts') setIsContactsOpen(true);
          else if (panel === 'tasks') setIsTasksOpen(true);
          else if (panel === 'chat') setIsChatOpen(true);
          else if (panel === 'drive') setIsDriveOpen(true);
          else if (panel === 'sheets') setIsSheetsOpen(true);
        }}
      />

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />
    </div>
  );
}
