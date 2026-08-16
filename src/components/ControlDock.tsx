import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AssistantState } from '../types';
import { 
  Mic, 
  Send, 
  Volume2, 
  VolumeX, 
  Globe, 
  Radio, 
  Square,
  Languages,
  Sparkles,
  Info
} from 'lucide-react';
import { soundFX } from '../utils/audioEffects';

interface ControlDockProps {
  state: AssistantState;
  onToggleVoice: () => void;
  onSendMessage: (text: string) => void;
  autoSpeak: boolean;
  onToggleAutoSpeak: () => void;
  enableSearch: boolean;
  onToggleSearch: () => void;
  continuousMode: boolean;
  onToggleContinuous: () => void;
  recognitionLang: string;
  onChangeRecognitionLang: (lang: string) => void;
  interimTranscript?: string;
}

const LANGUAGE_OPTIONS = [
  { code: 'en-IN', label: 'Hinglish / EN', flag: '🇮🇳' },
  { code: 'hi-IN', label: 'हिन्दी (Hindi)', flag: '🇮🇳' },
  { code: 'en-US', label: 'English US', flag: '🇺🇸' },
  { code: 'en-GB', label: 'English UK', flag: '🇬🇧' },
];

export const ControlDock: React.FC<ControlDockProps> = ({
  state,
  onToggleVoice,
  onSendMessage,
  autoSpeak,
  onToggleAutoSpeak,
  enableSearch,
  onToggleSearch,
  continuousMode,
  onToggleContinuous,
  recognitionLang,
  onChangeRecognitionLang,
  interimTranscript = '',
}) => {
  const [inputText, setInputText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync interim speech transcript live into the input box while listening
  useEffect(() => {
    if (state === 'listening' && interimTranscript) {
      setInputText(interimTranscript);
    }
  }, [state, interimTranscript]);

  const handleSend = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || state === 'processing') return;

    soundFX.play('send');
    onSendMessage(inputText.trim());
    setInputText('');
  };

  const handleMicClick = () => {
    soundFX.play('click');
    onToggleVoice();
  };

  const currentLangObj = LANGUAGE_OPTIONS.find((l) => l.code === recognitionLang) || LANGUAGE_OPTIONS[0];

  const cycleLanguage = () => {
    soundFX.play('click');
    const currentIndex = LANGUAGE_OPTIONS.findIndex((l) => l.code === recognitionLang);
    const nextIndex = (currentIndex + 1) % LANGUAGE_OPTIONS.length;
    onChangeRecognitionLang(LANGUAGE_OPTIONS[nextIndex].code);
  };

  return (
    <div id="jarvis-control-dock" className="border-t border-cyan-500/20 bg-gray-950/95 backdrop-blur-xl p-3 sm:p-4 pb-4 sm:pb-6 relative z-20">
      <div className="max-w-4xl mx-auto space-y-3">
        {/* Toggle options & Language strip */}
        <div className="flex items-center justify-between text-xs px-1">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 w-full">
            {/* Speech Recognition Language Quick Switch */}
            <button
              id="toggle-speech-language"
              type="button"
              onClick={cycleLanguage}
              title="Click to switch speech recognition language for Hindi, Hinglish, or English"
              className="px-2.5 py-1 rounded-full border border-cyan-500/40 bg-cyan-950/70 text-cyan-300 text-[11px] font-tech flex items-center gap-1.5 transition-all duration-200 hover:border-cyan-400 shrink-0"
            >
              <Languages className="w-3.5 h-3.5 text-cyan-400" />
              <span>{currentLangObj.flag} {currentLangObj.label}</span>
            </button>

            {/* Auto Voice Output Toggle */}
            <button
              id="toggle-vocal-response"
              type="button"
              onClick={() => {
                soundFX.play('click');
                onToggleAutoSpeak();
              }}
              className={`px-2.5 py-1 rounded-full border text-[11px] font-tech flex items-center gap-1.5 transition-all duration-200 shrink-0 ${
                autoSpeak
                  ? 'bg-cyan-950/80 border-cyan-400 text-cyan-300 glow-cyan-sm'
                  : 'bg-gray-900/60 border-gray-700 text-gray-400'
              }`}
            >
              {autoSpeak ? <Volume2 className="w-3 h-3 text-cyan-400" /> : <VolumeX className="w-3 h-3" />}
              <span>VOCAL: {autoSpeak ? 'ON' : 'MUTED'}</span>
            </button>

            {/* Web Search Grounding Toggle */}
            <button
              id="toggle-search-grounding"
              type="button"
              onClick={() => {
                soundFX.play('click');
                onToggleSearch();
              }}
              className={`px-2.5 py-1 rounded-full border text-[11px] font-tech flex items-center gap-1.5 transition-all duration-200 shrink-0 ${
                enableSearch
                  ? 'bg-cyan-950/80 border-cyan-400 text-cyan-300 glow-cyan-sm'
                  : 'bg-gray-900/60 border-gray-700 text-gray-400'
              }`}
            >
              <Globe className="w-3 h-3 text-cyan-400" />
              <span>SEARCH: {enableSearch ? 'LIVE' : 'OFF'}</span>
            </button>

            {/* Continuous / Hands-Free Voice Mode */}
            <button
              id="toggle-continuous-voice"
              type="button"
              onClick={() => {
                soundFX.play('click');
                onToggleContinuous();
              }}
              className={`px-2.5 py-1 rounded-full border text-[11px] font-tech flex items-center gap-1.5 transition-all duration-200 shrink-0 ${
                continuousMode
                  ? 'bg-emerald-950/80 border-emerald-400 text-emerald-300'
                  : 'bg-gray-900/60 border-gray-700 text-gray-400'
              }`}
            >
              <Radio className={`w-3 h-3 ${continuousMode ? 'text-emerald-400 animate-pulse' : ''}`} />
              <span>AUTO-RETRY: {continuousMode ? 'CONTINUOUS' : 'PULSE'}</span>
            </button>
          </div>
        </div>

        {/* Live Listening Banner / Waveform */}
        <AnimatePresence>
          {state === 'listening' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="rounded-xl bg-cyan-950/90 border border-cyan-400/50 p-2 sm:p-2.5 flex items-center justify-between text-xs text-cyan-200 shadow-lg shadow-cyan-950/50"
            >
              <div className="flex items-center gap-2 overflow-hidden">
                <span className="relative flex h-2.5 w-2.5 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-500"></span>
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="font-tech font-bold text-cyan-300 tracking-wider">LISTENING</span>
                  <span className="text-[11px] text-cyan-400/80 font-mono">({currentLangObj.label})</span>
                  <span className="text-cyan-400/60 text-[11px] hidden sm:inline">— Speak in Hindi, Hinglish, or English</span>
                </div>
              </div>

              {/* Animated audio frequency bars */}
              <div className="flex items-center gap-0.5 shrink-0 ml-2">
                {[...Array(6)].map((_, i) => (
                  <span
                    key={i}
                    className="w-1 bg-cyan-400 rounded-full animate-pulse"
                    style={{
                      height: `${10 + ((i * 5) % 16)}px`,
                      animationDelay: `${i * 0.15}s`,
                      animationDuration: '0.6s',
                    }}
                  />
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Primary Input & Microphone Row */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Main Ergonomic Microphone Button */}
          <div className="relative shrink-0">
            {state === 'listening' && (
              <div className="absolute -inset-2 rounded-full bg-cyan-400/30 blur-md animate-ping" />
            )}
            <motion.button
              id="main-mic-button"
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={handleMicClick}
              className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center transition-all duration-300 shadow-lg ${
                state === 'listening'
                  ? 'bg-cyan-500 text-gray-950 shadow-cyan-500/50 glow-cyan'
                  : state === 'speaking'
                  ? 'bg-cyan-800 text-cyan-100 glow-cyan-sm'
                  : state === 'processing'
                  ? 'bg-blue-900 text-blue-300 animate-pulse'
                  : 'bg-gradient-to-br from-cyan-950 to-gray-900 border border-cyan-500/50 text-cyan-400 hover:border-cyan-400 hover:text-cyan-200'
              }`}
              title={
                state === 'listening'
                  ? 'Stop Voice Input'
                  : state === 'speaking'
                  ? 'Interrupt Voice'
                  : 'Start Voice Input (Hindi / Hinglish / English)'
              }
            >
              {state === 'listening' ? (
                <Square className="w-5 h-5 fill-current" />
              ) : state === 'speaking' ? (
                <VolumeX className="w-5 h-5" />
              ) : (
                <Mic className="w-5 h-5 sm:w-6 sm:h-6" />
              )}
            </motion.button>
          </div>

          {/* Text Input Field */}
          <form onSubmit={handleSend} className="flex-1 flex items-center gap-2">
            <div className="relative flex-1">
              <input
                ref={inputRef}
                id="chat-text-input"
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  state === 'listening'
                    ? 'Listening... (Speak in Hindi, Hinglish, or English)'
                    : state === 'speaking'
                    ? 'J.A.R.V.I.S. is speaking...'
                    : 'Ask J.A.R.V.I.S. or dictate in Hindi / English...'
                }
                disabled={state === 'processing'}
                className="w-full bg-gray-900/90 border border-cyan-500/30 focus:border-cyan-400 focus:glow-cyan-sm text-cyan-50 text-sm rounded-xl px-4 py-3 sm:py-3.5 outline-none transition-all placeholder:text-cyan-500/40"
              />
            </div>

            {/* Send Button */}
            <button
              id="send-message-button"
              type="submit"
              disabled={!inputText.trim() || state === 'processing'}
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-cyan-600/30 hover:bg-cyan-500 hover:text-gray-950 border border-cyan-500/50 text-cyan-300 disabled:opacity-40 disabled:hover:bg-cyan-600/30 disabled:hover:text-cyan-300 flex items-center justify-center transition-all shrink-0 active:scale-95"
            >
              <Send className="w-5 h-5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
