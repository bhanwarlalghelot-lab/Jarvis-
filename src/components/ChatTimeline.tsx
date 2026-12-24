import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import Markdown from 'react-markdown';
import { Message, AssistantState } from '../types';
import { 
  Bot, 
  User, 
  Volume2, 
  VolumeX, 
  Copy, 
  Check, 
  ExternalLink, 
  Sparkles, 
  Cpu, 
  Globe, 
  Mic, 
  ShieldCheck,
  Zap,
  AlertTriangle,
  ArrowUpRight,
  Terminal
} from 'lucide-react';
import { voiceSynthesizer } from '../utils/speech';
import { soundFX } from '../utils/audioEffects';

interface ChatTimelineProps {
  messages: Message[];
  state: AssistantState;
  interimTranscript: string;
  onQuickPrompt: (text: string) => void;
  voiceSettings: any;
  onSpeakText: (text: string) => void;
}

const QUICK_COMMANDS = [
  { label: '🔍 Google Search', prompt: 'Google par search karo AI news' },
  { label: '🎥 Create Meet', prompt: 'Create a Google Meet' },
  { label: '📇 Contacts', prompt: 'Open Contacts' },
  { label: '✅ Tasks', prompt: 'Open Google Tasks' },
  { label: '🗺️ Open Maps', prompt: 'Open Google Maps' },
  { label: '▶️ YouTube Kholo', prompt: 'YouTube kholo' },
  { label: '🌤️ Weather Batao', prompt: 'Weather batao' },
  { label: '⏰ Time Batao', prompt: 'Time batao' },
  { label: '🌐 Google Kholo', prompt: 'Google kholo' },
  { label: '🔇 Stop Voice', prompt: 'Stop speaking' },
  { label: '⚡ Run Diagnostics', prompt: 'Run diagnostics' },
  { label: '🇮🇳 नमस्ते जार्विस', prompt: 'नमस्ते जार्विस, आप कैसे हैं?' },
];

export const ChatTimeline: React.FC<ChatTimelineProps> = ({
  messages,
  state,
  interimTranscript,
  onQuickPrompt,
  voiceSettings,
  onSpeakText,
}) => {
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, interimTranscript, state]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    soundFX.play('click');
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div id="chat-timeline-container" className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-4">
      {/* Welcome / Initial banner if empty messages */}
      {messages.length === 0 && (
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="my-auto text-center py-6 px-4"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-950/60 border border-cyan-500/30 text-cyan-400 text-xs font-tech tracking-wider mb-4">
            <ShieldCheck className="w-3.5 h-3.5" /> MARK-VII NEURAL CORE ONLINE
          </div>
          <h2 className="text-xl sm:text-2xl font-display font-bold text-white tracking-wide mb-2">
            HOW MAY I ASSIST YOU TODAY, SIR?
          </h2>
          <p className="text-sm text-cyan-200/70 max-w-md mx-auto mb-6">
            J.A.R.V.I.S. is primed for natural voice interaction, code synthesis, scientific analysis, and contextual intelligence.
          </p>

          {/* Quick command buttons */}
          <div className="flex flex-wrap justify-center gap-2 max-w-lg mx-auto">
            {QUICK_COMMANDS.map((cmd, idx) => (
              <button
                key={idx}
                id={`quick-cmd-${idx}`}
                onClick={() => {
                  soundFX.play('click');
                  onQuickPrompt(cmd.prompt);
                }}
                className="px-3 py-1.5 rounded-lg bg-gray-900/80 hover:bg-cyan-950/70 border border-cyan-500/20 hover:border-cyan-400/50 text-cyan-300 text-xs font-medium transition-all duration-200 flex items-center gap-1.5 active:scale-95 text-left"
              >
                <Zap className="w-3 h-3 text-cyan-400 shrink-0" />
                <span>{cmd.label}</span>
              </button>
            ))}
          </div>
        </motion.div>
      )}

      {/* Message List */}
      <AnimatePresence initial={false}>
        {messages.map((msg) => {
          const isAssistant = msg.role === 'assistant';

          return (
            <motion.div
              key={msg.id}
              id={`msg-${msg.id}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className={`flex gap-2 sm:gap-3 ${isAssistant ? 'justify-start' : 'justify-end'}`}
            >
              {/* Assistant Avatar */}
              {isAssistant && (
                <div className="w-8 h-8 rounded-lg bg-cyan-950/80 border border-cyan-500/50 flex items-center justify-center text-cyan-400 shrink-0 shadow-sm mt-1">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              {/* Message Bubble */}
              <div
                className={`max-w-[88%] sm:max-w-[80%] rounded-2xl p-3.5 sm:p-4 text-sm transition-all ${
                  isAssistant
                    ? 'bg-gray-900/85 border border-cyan-500/25 text-gray-100 shadow-lg'
                    : 'bg-cyan-950/70 border border-cyan-400/40 text-cyan-50 shadow-md ml-auto'
                }`}
              >
                {/* Header Tag */}
                <div className="flex items-center justify-between gap-2 mb-1.5 pb-1 border-b border-cyan-500/10 text-[11px] font-tech text-cyan-400/70">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold tracking-wider flex items-center gap-1">
                      {isAssistant ? (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                          J.A.R.V.I.S.
                        </>
                      ) : (
                        <>
                          <User className="w-3 h-3 text-cyan-300" />
                          USER {msg.isVoice ? '• VOICE TRANSMISSION' : ''}
                        </>
                      )}
                    </span>
                    {isAssistant && msg.modelUsed && msg.modelUsed !== 'fallback-notice' && (
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-cyan-950/60 border border-cyan-500/30 text-cyan-300 font-mono">
                        {msg.modelUsed.replace('gemini-', '')}
                      </span>
                    )}
                    {msg.isHighDemand && (
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-950/80 border border-amber-500/40 text-amber-300 font-mono">
                        HIGH DEMAND FALLBACK
                      </span>
                    )}
                    {msg.commandAction && (
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-bold flex items-center gap-1 border ${
                          msg.commandAction.status === 'executed'
                            ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                            : msg.commandAction.status === 'unsupported'
                            ? 'bg-amber-950/90 border-amber-500/50 text-amber-300'
                            : 'bg-cyan-950/80 border-cyan-500/40 text-cyan-300'
                        }`}
                      >
                        {msg.commandAction.status === 'executed' ? (
                          <Zap className="w-2.5 h-2.5 text-emerald-400" />
                        ) : (
                          <AlertTriangle className="w-2.5 h-2.5 text-amber-400" />
                        )}
                        {msg.commandAction.status === 'executed' ? 'COMMAND EXECUTED' : 'RESTRICTED OS ACTION'}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-cyan-400/50 shrink-0">
                    {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>

                {/* Command Action Highlight Box */}
                {msg.commandAction && (
                  <div
                    className={`my-2 p-2.5 rounded-xl border text-xs font-mono flex flex-col gap-1.5 ${
                      msg.commandAction.status === 'executed'
                        ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-200'
                        : 'bg-amber-950/30 border-amber-500/30 text-amber-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold flex items-center gap-1.5 text-xs">
                        <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                        {msg.commandAction.label}
                      </span>
                      {msg.commandAction.url && (
                        <a
                          href={msg.commandAction.url}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500 hover:text-gray-950 text-cyan-300 border border-cyan-400/40 flex items-center gap-1 transition-all text-[11px] font-sans font-semibold shrink-0"
                        >
                          <span>Open Link</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    {msg.commandAction.actionDetails && (
                      <p className="text-[11px] opacity-80">{msg.commandAction.actionDetails}</p>
                    )}
                  </div>
                )}

                {/* Markdown content */}
                <div className="prose prose-invert prose-cyan max-w-none text-sm leading-relaxed overflow-x-auto">
                  <Markdown
                    components={{
                      p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                      code: ({ className, children, ...props }) => {
                        const isInline = !className;
                        return isInline ? (
                          <code className="px-1.5 py-0.5 rounded bg-black/50 text-cyan-300 font-mono text-xs border border-cyan-500/20" {...props}>
                            {children}
                          </code>
                        ) : (
                          <div className="relative my-2 rounded-lg bg-black/80 border border-cyan-500/30 p-3 font-mono text-xs text-cyan-100 overflow-x-auto">
                            <code {...props}>{children}</code>
                          </div>
                        );
                      },
                      ul: ({ children }) => <ul className="list-disc pl-4 space-y-1 my-2">{children}</ul>,
                      ol: ({ children }) => <ol className="list-decimal pl-4 space-y-1 my-2">{children}</ol>,
                      li: ({ children }) => <li className="text-gray-200">{children}</li>,
                      strong: ({ children }) => <strong className="font-bold text-cyan-300">{children}</strong>,
                      h1: ({ children }) => <h1 className="text-base font-bold text-cyan-200 mt-2 mb-1">{children}</h1>,
                      h2: ({ children }) => <h2 className="text-sm font-bold text-cyan-200 mt-2 mb-1">{children}</h2>,
                      h3: ({ children }) => <h3 className="text-xs font-bold text-cyan-300 mt-1 mb-0.5">{children}</h3>,
                      blockquote: ({ children }) => (
                        <blockquote className="border-l-2 border-cyan-400 pl-3 italic text-cyan-200/80 my-2">
                          {children}
                        </blockquote>
                      ),
                    }}
                  >
                    {msg.content}
                  </Markdown>
                </div>

                {/* Grounding web search sources */}
                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-cyan-500/15 flex flex-wrap gap-1.5 items-center">
                    <span className="text-[10px] font-tech text-cyan-400/60 flex items-center gap-1">
                      <Globe className="w-3 h-3" /> INTEL SOURCES:
                    </span>
                    {msg.sources.map((src, sIdx) => (
                      <a
                        key={sIdx}
                        href={src.uri}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-cyan-300 bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-500/30 rounded px-2 py-0.5 transition-colors"
                      >
                        <span className="max-w-[140px] truncate">{src.title}</span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                      </a>
                    ))}
                  </div>
                )}

                {/* Assistant bottom actions: Speak, Copy */}
                {isAssistant && (
                  <div className="mt-2.5 pt-2 border-t border-cyan-500/10 flex items-center justify-end gap-2 text-xs text-cyan-400/70">
                    <button
                      id={`speak-msg-${msg.id}`}
                      onClick={() => {
                        soundFX.play('click');
                        onSpeakText(msg.content);
                      }}
                      className="p-1 rounded hover:bg-cyan-950/70 hover:text-cyan-300 transition-colors flex items-center gap-1 text-[11px]"
                      title="Vocalize this response"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Speak</span>
                    </button>
                    <button
                      id={`copy-msg-${msg.id}`}
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="p-1 rounded hover:bg-cyan-950/70 hover:text-cyan-300 transition-colors flex items-center gap-1 text-[11px]"
                      title="Copy response"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* User Avatar */}
              {!isAssistant && (
                <div className="w-8 h-8 rounded-lg bg-gray-900 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0 shadow-sm mt-1">
                  <User className="w-4 h-4" />
                </div>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>

      {/* Live Interim Speech Recognition Bubble */}
      {interimTranscript && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex justify-end gap-2"
        >
          <div className="max-w-[85%] rounded-2xl p-3.5 bg-cyan-950/80 border border-cyan-400 glow-cyan text-cyan-200 text-sm shadow-md animate-pulse">
            <div className="flex items-center gap-1.5 text-[11px] font-tech text-cyan-400 font-semibold mb-1">
              <Mic className="w-3 h-3 text-cyan-400 animate-bounce" /> LIVE VOICE CAPTURE...
            </div>
            <p className="italic text-cyan-100">{interimTranscript}</p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-cyan-900 border border-cyan-400 flex items-center justify-center text-cyan-300 shrink-0 mt-1">
            <Mic className="w-4 h-4" />
          </div>
        </motion.div>
      )}

      {/* Thinking / Neural Processing Indicator */}
      {state === 'processing' && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex gap-2 sm:gap-3 justify-start"
        >
          <div className="w-8 h-8 rounded-lg bg-blue-950 border border-blue-400 flex items-center justify-center text-blue-300 shrink-0">
            <Cpu className="w-4 h-4 animate-spin" />
          </div>
          <div className="rounded-2xl px-4 py-3 bg-gray-900/90 border border-blue-400/40 text-blue-200 text-xs font-tech flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping" />
            SYNTHESIZING NEURAL RESPONSE...
          </div>
        </motion.div>
      )}

      <div ref={scrollEndRef} className="h-1" />
    </div>
  );
};
