import React from 'react';
import { motion } from 'motion/react';
import { AssistantState } from '../types';
import { Mic, Volume2, Sparkles, Loader2 } from 'lucide-react';

interface ArcReactorProps {
  state: AssistantState;
  audioLevel?: number;
  onToggleVoice: () => void;
  compact?: boolean;
}

export const ArcReactor: React.FC<ArcReactorProps> = ({
  state,
  audioLevel = 0,
  onToggleVoice,
  compact = false,
}) => {
  const sizeClasses = compact ? 'w-24 h-24' : 'w-48 h-48 sm:w-56 sm:h-56';
  const pulseScale = 1 + (state === 'listening' ? audioLevel * 0.35 : state === 'speaking' ? 0.08 : 0.03);

  return (
    <div
      id="jarvis-arc-reactor"
      className="relative flex items-center justify-center cursor-pointer select-none group"
      onClick={onToggleVoice}
      title={
        state === 'listening'
          ? 'Listening... Tap to stop'
          : state === 'speaking'
          ? 'Speaking... Tap to interrupt'
          : state === 'processing'
          ? 'Processing request...'
          : 'Tap to activate voice input'
      }
    >
      {/* Ambient background glow */}
      <div
        className={`absolute rounded-full transition-all duration-700 pointer-events-none ${
          compact ? 'inset-0' : '-inset-6'
        } ${
          state === 'listening'
            ? 'bg-cyan-500/20 blur-xl scale-110'
            : state === 'speaking'
            ? 'bg-cyan-400/25 blur-2xl scale-120'
            : state === 'processing'
            ? 'bg-blue-600/30 blur-2xl animate-pulse'
            : 'bg-cyan-600/10 blur-xl'
        }`}
      />

      {/* Main Container */}
      <motion.div
        animate={{ scale: pulseScale }}
        transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        className={`relative ${sizeClasses} rounded-full flex items-center justify-center`}
      >
        {/* Outer Ring 1 - Segmented Tech Caliper */}
        <div
          className={`absolute inset-0 rounded-full border border-cyan-500/30 ${
            state === 'processing'
              ? 'animate-spin-fast'
              : state === 'speaking'
              ? 'animate-spin-slow'
              : 'animate-spin-slow'
          }`}
          style={{
            borderTopColor: 'rgba(6, 182, 212, 0.8)',
            borderRightColor: 'rgba(6, 182, 212, 0.2)',
            borderBottomColor: 'rgba(6, 182, 212, 0.8)',
            borderLeftColor: 'rgba(6, 182, 212, 0.2)',
          }}
        />

        {/* Outer Ring 2 - Reverse Tech Ring with tick marks */}
        <div
          className={`absolute inset-2 sm:inset-3 rounded-full border border-dashed border-cyan-400/40 ${
            state === 'processing'
              ? 'animate-spin-reverse-slow'
              : 'animate-spin-reverse-slow'
          }`}
        />

        {/* Outer Ring 3 - Fine Measurement Markers */}
        <div className="absolute inset-4 sm:inset-6 rounded-full border border-cyan-500/20 flex items-center justify-center">
          <div className="absolute w-full h-[1px] bg-cyan-500/20" />
          <div className="absolute h-full w-[1px] bg-cyan-500/20" />
          <div className="absolute w-full h-[1px] bg-cyan-500/20 rotate-45" />
          <div className="absolute w-full h-[1px] bg-cyan-500/20 -rotate-45" />
        </div>

        {/* Middle Core Housing */}
        <div
          className={`absolute inset-6 sm:inset-8 rounded-full transition-colors duration-500 flex items-center justify-center backdrop-blur-md ${
            state === 'listening'
              ? 'bg-cyan-950/80 border border-cyan-400 glow-cyan'
              : state === 'speaking'
              ? 'bg-cyan-950/90 border border-cyan-300 glow-cyan'
              : state === 'processing'
              ? 'bg-blue-950/80 border border-blue-400'
              : 'bg-gray-950/80 border border-cyan-500/40 glow-cyan-sm'
          }`}
        >
          {/* Hexagonal / Radial Reactor Prisms */}
          <div className="absolute inset-2 rounded-full border border-cyan-400/30 flex items-center justify-center overflow-hidden">
            {/* Spinning Arc sweep */}
            <div
              className={`absolute inset-0 bg-gradient-to-tr from-transparent via-cyan-400/10 to-transparent ${
                state === 'processing' ? 'animate-spin' : ''
              }`}
            />
          </div>

          {/* Core Center Emblem & Dynamic Icon */}
          <div className="relative z-10 flex flex-col items-center justify-center">
            {state === 'listening' ? (
              <motion.div
                initial={{ scale: 0.8 }}
                animate={{ scale: [1, 1.15, 1] }}
                transition={{ repeat: Infinity, duration: 1 }}
                className="text-cyan-300 flex flex-col items-center"
              >
                <Mic className={compact ? "w-6 h-6" : "w-10 h-10 sm:w-12 sm:h-12"} />
                {!compact && (
                  <span className="mt-1 text-[10px] tracking-widest font-tech font-bold text-cyan-300 uppercase">
                    REC
                  </span>
                )}
              </motion.div>
            ) : state === 'speaking' ? (
              <motion.div
                animate={{ scale: [0.95, 1.05, 0.95] }}
                transition={{ repeat: Infinity, duration: 0.8 }}
                className="text-cyan-200 flex flex-col items-center"
              >
                <Volume2 className={compact ? "w-6 h-6" : "w-10 h-10 sm:w-12 sm:h-12"} />
                {!compact && (
                  <span className="mt-1 text-[10px] tracking-widest font-tech font-bold text-cyan-300 uppercase">
                    VOCAL
                  </span>
                )}
              </motion.div>
            ) : state === 'processing' ? (
              <div className="text-blue-300 flex flex-col items-center">
                <Loader2 className={`${compact ? "w-6 h-6" : "w-10 h-10 sm:w-12 sm:h-12"} animate-spin`} />
                {!compact && (
                  <span className="mt-1 text-[10px] tracking-widest font-tech font-bold text-blue-300 uppercase">
                    SYNC
                  </span>
                )}
              </div>
            ) : (
              <div className="text-cyan-400 flex flex-col items-center group-hover:text-cyan-300 transition-colors">
                <Sparkles className={compact ? "w-6 h-6" : "w-9 h-9 sm:w-11 sm:h-11"} />
                {!compact && (
                  <span className="mt-1 text-[10px] tracking-widest font-tech font-bold text-cyan-400/80 uppercase">
                    ONLINE
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Live Audio Reactive Frequency Waveform Bars around core */}
        {state === 'speaking' && !compact && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            {[...Array(12)].map((_, i) => (
              <motion.div
                key={i}
                className="absolute w-1 bg-cyan-400/70 rounded-full"
                style={{
                  height: `${20 + Math.random() * 30}px`,
                  transform: `rotate(${i * 30}deg) translateY(-85px)`,
                }}
                animate={{
                  height: [
                    `${15 + Math.random() * 20}px`,
                    `${30 + Math.random() * 30}px`,
                    `${15 + Math.random() * 20}px`,
                  ],
                }}
                transition={{
                  repeat: Infinity,
                  duration: 0.4 + (i % 4) * 0.1,
                  ease: 'easeInOut',
                }}
              />
            ))}
          </div>
        )}
      </motion.div>
    </div>
  );
};
