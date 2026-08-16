import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { SystemTelemetry } from '../types';
import { soundFX } from '../utils/audioEffects';
import { 
  Activity, 
  Cpu, 
  HardDrive, 
  Zap, 
  ShieldCheck, 
  Wifi, 
  X, 
  Terminal, 
  RotateCw 
} from 'lucide-react';

interface TelemetryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onRunDiagnosticCommand: (cmd: string) => void;
}

export const TelemetryDrawer: React.FC<TelemetryDrawerProps> = ({
  isOpen,
  onClose,
  onRunDiagnosticCommand,
}) => {
  const [telemetry, setTelemetry] = useState<SystemTelemetry>({
    status: 'ONLINE',
    coreTemperature: '42.8 °C',
    neuralLoad: '24%',
    latency: '28ms',
    protocol: 'MARK-VII SECURE',
    memoryIntegrity: '99.98%',
    activeModules: ['VoiceSynthesizer', 'AcousticAnalyzer', 'QuantumCore', 'SearchGrounding'],
  });

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/system-status');
      if (res.ok) {
        const data = await res.json();
        setTelemetry(data);
      }
    } catch (e) {
      // Keep existing simulated state
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchStatus();
      const timer = setInterval(fetchStatus, 3000);
      return () => clearInterval(timer);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs animate-fadeIn">
      <motion.div
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', damping: 25, stiffness: 300 }}
        id="telemetry-drawer-panel"
        className="w-full max-w-md bg-gray-950/95 border-l border-cyan-500/40 p-5 sm:p-6 text-cyan-100 flex flex-col h-full shadow-2xl overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3 mb-4">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-cyan-400 animate-pulse" />
            <h2 className="font-tech font-bold text-base text-cyan-300 tracking-wider">
              TELEMETRY & DIAGNOSTICS
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              id="refresh-telemetry-btn"
              onClick={() => {
                soundFX.play('click');
                fetchStatus();
              }}
              className="p-1 rounded hover:bg-cyan-950 text-cyan-400 transition-colors"
              title="Refresh telemetry"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              id="close-telemetry-btn"
              onClick={() => {
                soundFX.play('click');
                onClose();
              }}
              className="p-1 rounded hover:bg-cyan-950 text-cyan-400 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Primary Status Card */}
        <div className="rounded-xl bg-cyan-950/40 border border-cyan-500/30 p-4 mb-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-tech">
            <span className="text-cyan-400/80">OVERALL PROTOCOL</span>
            <span className="text-emerald-400 font-bold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" /> {telemetry.protocol}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs font-tech">
            <span className="text-cyan-400/80">CORE MATRIX STATUS</span>
            <span className="text-cyan-300 font-bold">{telemetry.status}</span>
          </div>
        </div>

        {/* Grid Metrics */}
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="rounded-xl bg-gray-900/80 border border-cyan-500/20 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-cyan-400/70 font-tech">
              <Cpu className="w-3.5 h-3.5 text-cyan-400" />
              <span>NEURAL LOAD</span>
            </div>
            <div className="text-lg font-tech font-bold text-cyan-300">{telemetry.neuralLoad}</div>
            <div className="w-full bg-gray-800 h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-cyan-400 h-full rounded-full transition-all duration-500"
                style={{ width: telemetry.neuralLoad }}
              />
            </div>
          </div>

          <div className="rounded-xl bg-gray-900/80 border border-cyan-500/20 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-cyan-400/70 font-tech">
              <Zap className="w-3.5 h-3.5 text-cyan-400" />
              <span>CORE TEMP</span>
            </div>
            <div className="text-lg font-tech font-bold text-cyan-300">{telemetry.coreTemperature}</div>
            <div className="text-[10px] text-emerald-400 font-tech">NOMINAL RATING</div>
          </div>

          <div className="rounded-xl bg-gray-900/80 border border-cyan-500/20 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-cyan-400/70 font-tech">
              <Wifi className="w-3.5 h-3.5 text-cyan-400" />
              <span>NEURAL LATENCY</span>
            </div>
            <div className="text-lg font-tech font-bold text-cyan-300">{telemetry.latency}</div>
            <div className="text-[10px] text-cyan-400/60 font-tech">DIRECT QUANTUM LINK</div>
          </div>

          <div className="rounded-xl bg-gray-900/80 border border-cyan-500/20 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-cyan-400/70 font-tech">
              <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
              <span>INTEGRITY</span>
            </div>
            <div className="text-lg font-tech font-bold text-cyan-300">{telemetry.memoryIntegrity}</div>
            <div className="text-[10px] text-emerald-400 font-tech">ZERO SECTOR FAULTS</div>
          </div>
        </div>

        {/* Active Submodules */}
        <div className="space-y-2 mb-5">
          <span className="text-xs font-tech text-cyan-400 tracking-wider">ACTIVE SUBSYSTEMS</span>
          <div className="flex flex-wrap gap-1.5">
            {telemetry.activeModules.map((mod, idx) => (
              <span
                key={idx}
                className="px-2.5 py-1 rounded bg-cyan-950/70 border border-cyan-500/30 text-[11px] font-mono text-cyan-300"
              >
                ● {mod}
              </span>
            ))}
          </div>
        </div>

        {/* Diagnostic Command Shortcuts */}
        <div className="mt-auto pt-4 border-t border-cyan-500/20 space-y-2">
          <span className="text-xs font-tech text-cyan-400 tracking-wider flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5" /> EXECUTE PROTOCOL
          </span>
          <div className="grid grid-cols-1 gap-2">
            <button
              id="diag-full-sweep-btn"
              onClick={() => {
                soundFX.play('click');
                onClose();
                onRunDiagnosticCommand('Run an in-depth security and neural processor diagnostics sweep.');
              }}
              className="px-3 py-2 rounded-lg bg-gray-900 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-300 text-xs font-tech text-left flex items-center justify-between transition-colors"
            >
              <span>Full Diagnostic Sweep</span>
              <span className="text-cyan-500 text-[10px]">EXECUTE</span>
            </button>
            <button
              id="diag-grounding-btn"
              onClick={() => {
                soundFX.play('click');
                onClose();
                onRunDiagnosticCommand('Calibrate global live search grounding and satellite datalinks.');
              }}
              className="px-3 py-2 rounded-lg bg-gray-900 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-300 text-xs font-tech text-left flex items-center justify-between transition-colors"
            >
              <span>Calibrate Live Data Grounding</span>
              <span className="text-cyan-500 text-[10px]">EXECUTE</span>
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
