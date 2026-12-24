import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Message, VoiceSettings, AssistantState } from './types';
import { ArcReactor } from './components/ArcReactor';
import { ChatTimeline } from './components/ChatTimeline';
import { ControlDock } from './components/ControlDock';
import { HeaderHUD } from './components/HeaderHUD';
import { SettingsModal } from './components/SettingsModal';
import { TelemetryDrawer } from './components/TelemetryDrawer';
import { voiceSynthesizer, speechRecognizer } from './utils/speech';
import { soundFX } from './utils/audioEffects';
import { processJarvisCommand } from './utils/commandProcessor';
import { AlertCircle, Mic } from 'lucide-react';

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
        content: "Good day, sir. J.A.R.V.I.S. Mark VII is fully online and standing by. How may I be of service?",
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
  const [enableSearch, setEnableSearch] = useState(true);
  const [continuousMode, setContinuousMode] = useState(false);
  const [viewMode, setViewMode] = useState<'split' | 'reactor' | 'chat'>('split');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isTelemetryOpen, setIsTelemetryOpen] = useState(false);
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
      } else {
        const assistantMessage: Message = {
          id: `jarvis-cmd-${Date.now()}`,
          role: 'assistant',
          content: cmdResult.replyText,
          timestamp: new Date().toISOString(),
          commandAction: cmdResult.commandAction,
        };
        setMessages((prev) => [...prev, userMessage, assistantMessage]);
      }

      if (cmdResult.triggerAppAction === 'openDiagnostics') {
        setIsTelemetryOpen(true);
      } else if (cmdResult.triggerAppAction === 'openSettings') {
        setIsSettingsOpen(true);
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

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to process transmission.');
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
      soundFX.play('receive');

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
      console.error('Chat error:', err);
      soundFX.play('error');
      
      const isHindi = /[\u0900-\u097F]|(?:karo|batao|kaisa|kya|hai|samay|mausam|khojo|dhoondo|chup|kholo)/i.test(text.trim());
      const fallbackReply = shouldEnableSearch
        ? (isHindi
            ? 'माफ़ कीजिए सर, इस समय लाइव सर्च उपलब्ध नहीं है।'
            : 'My apologies, sir. Live web search is currently unavailable.')
        : (isHindi
            ? 'माफ़ कीजिए सर, न्यूरल नेटवर्क पर अत्यधिक लोड के कारण प्रतिक्रिया देने में असमर्थ हूँ।'
            : 'Sir, neural processing clusters are temporarily experiencing heavy traffic.');

      const assistantErrorMessage: Message = {
        id: `jarvis-error-${Date.now()}`,
        role: 'assistant',
        content: fallbackReply,
        timestamp: new Date().toISOString(),
        isHighDemand: true,
      };
      setMessages((prev) => [...prev, assistantErrorMessage]);
      
      if (settings.autoSpeak) {
        setState('speaking');
        voiceSynthesizer.speak(fallbackReply, settings, () => {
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
    setMessages([
      {
        id: `init-${Date.now()}`,
        role: 'assistant',
        content: "Memory cache purged. Protocols reset to default parameters, sir.",
        timestamp: new Date().toISOString(),
      },
    ]);
    setState('idle');
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-gray-950 text-cyan-50 font-sans relative overflow-hidden hud-grid">
      {/* Background Holographic Scanline & Radial glow */}
      <div className="absolute inset-0 bg-gradient-to-b from-cyan-950/20 via-transparent to-gray-950/90 pointer-events-none" />
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />

      {/* Top HUD Header */}
      <HeaderHUD
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenTelemetry={() => setIsTelemetryOpen(true)}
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
    </div>
  );
}
