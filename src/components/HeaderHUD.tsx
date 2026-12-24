import React, { useState, useEffect } from 'react';
import { 
  Activity, 
  Settings, 
  Trash2, 
  SlidersHorizontal, 
  Layers, 
  MessageSquare, 
  Radio, 
  Video,
  MapPin,
  Cloud,
  CloudOff,
  Users,
  CheckSquare,
  MessagesSquare,
  HardDrive,
  Table,
  Instagram,
  Grid,
} from 'lucide-react';
import { soundFX } from '../utils/audioEffects';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderHUDProps {
  onOpenSettings: () => void;
  onOpenTelemetry: () => void;
  onOpenMeet: () => void;
  onOpenMaps: () => void;
  onOpenContacts: () => void;
  onOpenTasks: () => void;
  onOpenChat: () => void;
  onOpenDrive: () => void;
  onOpenSheets: () => void;
  onOpenInstagram: () => void;
  onOpenPlatforms: () => void;
  isMeetConnected: boolean;
  isInstagramConnected: boolean;
  isCloudSynced: boolean;
  cloudUserEmail?: string | null;
  onToggleCloudSync: () => void;
  onClearHistory: () => void;
  viewMode: 'split' | 'reactor' | 'chat';
  onChangeViewMode: (mode: 'split' | 'reactor' | 'chat') => void;
}

export const HeaderHUD: React.FC<HeaderHUDProps> = ({
  onOpenSettings,
  onOpenTelemetry,
  onOpenMeet,
  onOpenMaps,
  onOpenContacts,
  onOpenTasks,
  onOpenChat,
  onOpenDrive,
  onOpenSheets,
  onOpenInstagram,
  onOpenPlatforms,
  isMeetConnected,
  isInstagramConnected,
  isCloudSynced,
  cloudUserEmail,
  onToggleCloudSync,
  onClearHistory,
  viewMode,
  onChangeViewMode,
}) => {
  const [timeStr, setTimeStr] = useState('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const time = now.toLocaleTimeString([], { hour12: false });
      const date = now.toISOString().slice(0, 10).replace(/-/g, '.');
      setTimeStr(`${date} // ${time}`);
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <header
      id="jarvis-header-hud"
      className="border-b border-cyan-500/20 bg-gray-950/80 backdrop-blur-md px-3 sm:px-6 py-2.5 flex items-center justify-between z-20"
    >
      {/* Left branding & system status */}
      <div className="flex items-center gap-3">
        <div className="relative">
          <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping absolute inset-0" />
          <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 relative z-10" />
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <h1 className="font-tech font-bold text-sm sm:text-base tracking-widest text-cyan-300 text-glow-cyan">
              J.A.R.V.I.S.
            </h1>
            <span className="text-[10px] font-tech text-cyan-400 px-1.5 py-0.5 rounded bg-cyan-950/80 border border-cyan-400/40">
              V3 • MARK VII
            </span>
          </div>
          <p className="text-[10px] font-mono text-cyan-500/70 hidden xs:block">
            {timeStr}
          </p>
        </div>
      </div>

      {/* Center View Switcher (for mobile & desktop) */}
      <div className="flex items-center rounded-lg bg-gray-900/90 border border-cyan-500/30 p-0.5">
        <button
          id="view-mode-split"
          onClick={() => {
            soundFX.play('click');
            onChangeViewMode('split');
          }}
          className={`px-2 py-1 rounded text-xs font-tech transition-all flex items-center gap-1 ${
            viewMode === 'split'
              ? 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-300'
              : 'text-cyan-400/60 hover:text-cyan-200'
          }`}
          title="Split View"
        >
          <Layers className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">DUAL</span>
        </button>

        <button
          id="view-mode-reactor"
          onClick={() => {
            soundFX.play('click');
            onChangeViewMode('reactor');
          }}
          className={`px-2 py-1 rounded text-xs font-tech transition-all flex items-center gap-1 ${
            viewMode === 'reactor'
              ? 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-300'
              : 'text-cyan-400/60 hover:text-cyan-200'
          }`}
          title="Arc Reactor Core View"
        >
          <Radio className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">CORE</span>
        </button>

        <button
          id="view-mode-chat"
          onClick={() => {
            soundFX.play('click');
            onChangeViewMode('chat');
          }}
          className={`px-2 py-1 rounded text-xs font-tech transition-all flex items-center gap-1 ${
            viewMode === 'chat'
              ? 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-300'
              : 'text-cyan-400/60 hover:text-cyan-200'
          }`}
          title="Chat Timeline View"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">FEED</span>
        </button>
      </div>

      {/* Right Action buttons */}
      <div className="flex items-center gap-1.5">
        {/* Firebase Cloud Sync */}
        <button
          id="cloud-sync-btn"
          onClick={() => {
            soundFX.play('click');
            onToggleCloudSync();
          }}
          className={`p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border text-xs font-tech flex items-center gap-1.5 transition-all ${
            isCloudSynced
              ? 'border-emerald-500/50 text-emerald-300'
              : 'border-cyan-500/30 hover:border-cyan-400 text-cyan-400'
          }`}
          title={
            isCloudSynced
              ? `Cloud Sync Active (${cloudUserEmail || 'Google'}) — Click to sign out`
              : 'Sign in with Google to sync J.A.R.V.I.S. history & settings'
          }
        >
          {isCloudSynced ? (
            <Cloud className="w-4 h-4 text-emerald-400" />
          ) : (
            <CloudOff className="w-4 h-4 text-cyan-400/70" />
          )}
          <span className="hidden md:inline">{isCloudSynced ? 'SYNCED' : 'SYNC'}</span>
        </button>

        {/* Google Maps HUD */}
        <button
          id="open-maps-btn"
          onClick={() => {
            soundFX.play('click');
            onOpenMaps();
          }}
          className="p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border border-cyan-500/30 hover:border-cyan-400 text-cyan-400 text-xs font-tech flex items-center gap-1.5 transition-all"
          title="Google Maps Satellite HUD"
        >
          <MapPin className="w-4 h-4 text-cyan-400" />
          <span className="hidden md:inline">MAPS</span>
        </button>

        {/* Google Meet Command */}
        <button
          id="open-meet-btn"
          onClick={() => {
            soundFX.play('click');
            onOpenMeet();
          }}
          className={`p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border text-xs font-tech flex items-center gap-1.5 transition-all relative ${
            isMeetConnected
              ? 'border-emerald-500/50 text-emerald-300'
              : 'border-cyan-500/30 hover:border-cyan-400 text-cyan-400'
          }`}
          title={isMeetConnected ? 'Google Meet Connected' : 'Connect Google Meet'}
        >
          <Video className={`w-4 h-4 ${isMeetConnected ? 'text-emerald-400' : 'text-cyan-400'}`} />
          <span className="hidden md:inline">MEET</span>
          {isMeetConnected && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          )}
        </button>

        {/* Google Contacts Directory */}
        <button
          id="open-contacts-btn"
          onClick={() => {
            soundFX.play('click');
            onOpenContacts();
          }}
          className={`p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border text-xs font-tech flex items-center gap-1.5 transition-all ${
            isMeetConnected
              ? 'border-emerald-500/50 text-emerald-300'
              : 'border-cyan-500/30 hover:border-cyan-400 text-cyan-400'
          }`}
          title={isMeetConnected ? 'Google Contacts Connected' : 'Connect Google Contacts'}
        >
          <Users className={`w-4 h-4 ${isMeetConnected ? 'text-emerald-400' : 'text-cyan-400'}`} />
          <span className="hidden md:inline">CONTACTS</span>
        </button>

        {/* Google Tasks Command */}
        <button
          id="open-tasks-btn"
          onClick={() => {
            soundFX.play('click');
            onOpenTasks();
          }}
          className={`p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border text-xs font-tech flex items-center gap-1.5 transition-all ${
            isMeetConnected
              ? 'border-emerald-500/50 text-emerald-300'
              : 'border-cyan-500/30 hover:border-cyan-400 text-cyan-400'
          }`}
          title={isMeetConnected ? 'Google Tasks Connected' : 'Connect Google Tasks'}
        >
          <CheckSquare className={`w-4 h-4 ${isMeetConnected ? 'text-emerald-400' : 'text-cyan-400'}`} />
          <span className="hidden md:inline">TASKS</span>
        </button>

        {/* Google Chat Command */}
        <button
          id="open-chat-btn"
          onClick={() => {
            soundFX.play('click');
            onOpenChat();
          }}
          className={`p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border text-xs font-tech flex items-center gap-1.5 transition-all ${
            isMeetConnected
              ? 'border-emerald-500/50 text-emerald-300'
              : 'border-cyan-500/30 hover:border-cyan-400 text-cyan-400'
          }`}
          title={isMeetConnected ? 'Google Chat Connected' : 'Connect Google Chat'}
        >
          <MessagesSquare className={`w-4 h-4 ${isMeetConnected ? 'text-emerald-400' : 'text-cyan-400'}`} />
          <span className="hidden md:inline">CHAT</span>
        </button>

        {/* Google Drive Vault */}
        <button
          id="open-drive-btn"
          onClick={() => {
            soundFX.play('click');
            onOpenDrive();
          }}
          className={`p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border text-xs font-tech flex items-center gap-1.5 transition-all ${
            isMeetConnected
              ? 'border-emerald-500/50 text-emerald-300'
              : 'border-cyan-500/30 hover:border-cyan-400 text-cyan-400'
          }`}
          title={isMeetConnected ? 'Google Drive Connected' : 'Connect Google Drive'}
        >
          <HardDrive className={`w-4 h-4 ${isMeetConnected ? 'text-emerald-400' : 'text-cyan-400'}`} />
          <span className="hidden md:inline">DRIVE</span>
        </button>

        {/* Google Sheets Matrix */}
        <button
          id="open-sheets-btn"
          onClick={() => {
            soundFX.play('click');
            onOpenSheets();
          }}
          className={`p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border text-xs font-tech flex items-center gap-1.5 transition-all ${
            isMeetConnected
              ? 'border-emerald-500/50 text-emerald-300'
              : 'border-cyan-500/30 hover:border-cyan-400 text-cyan-400'
          }`}
          title={isMeetConnected ? 'Google Sheets Connected' : 'Connect Google Sheets'}
        >
          <Table className={`w-4 h-4 ${isMeetConnected ? 'text-emerald-400' : 'text-cyan-400'}`} />
          <span className="hidden md:inline">SHEETS</span>
        </button>

        {/* Instagram Uplink */}
        <button
          id="open-instagram-btn"
          onClick={() => {
            soundFX.play('click');
            onOpenInstagram();
          }}
          className={`p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border text-xs font-tech flex items-center gap-1.5 transition-all ${
            isInstagramConnected
              ? 'border-emerald-500/50 text-emerald-300'
              : 'border-cyan-500/30 hover:border-rose-400/70 text-cyan-400 hover:text-rose-300'
          }`}
          title={isInstagramConnected ? 'Instagram Connected' : 'Connect Instagram'}
        >
          <Instagram className={`w-4 h-4 ${isInstagramConnected ? 'text-emerald-400' : 'text-rose-300'}`} />
          <span className="hidden md:inline">IG</span>
          {isInstagramConnected && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          )}
        </button>

        {/* Mobile Platforms & Apps Hub */}
        <button
          id="open-platforms-btn"
          onClick={() => {
            soundFX.play('click');
            onOpenPlatforms();
          }}
          className="p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border border-cyan-500/30 hover:border-cyan-400 text-cyan-300 text-xs font-tech flex items-center gap-1.5 transition-all"
          title="WhatsApp, Facebook & Mobile Apps Hub"
        >
          <Grid className="w-4 h-4 text-cyan-300" />
          <span className="hidden md:inline">APPS</span>
        </button>

        {/* Telemetry Diagnostics */}
        <button
          id="open-telemetry-btn"
          onClick={() => {
            soundFX.play('click');
            onOpenTelemetry();
          }}
          className="p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border border-cyan-500/30 hover:border-cyan-400 text-cyan-400 text-xs font-tech flex items-center gap-1.5 transition-all"
          title="Telemetry Diagnostics"
        >
          <Activity className="w-4 h-4 text-cyan-400" />
          <span className="hidden md:inline">HUD</span>
        </button>

        {/* Install App (PWA) */}
        <PWAInstallButton compact />

        {/* Settings Modal */}
        <button
          id="open-settings-btn"
          onClick={() => {
            soundFX.play('click');
            onOpenSettings();
          }}
          className="p-1.5 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border border-cyan-500/30 hover:border-cyan-400 text-cyan-400 transition-all"
          title="Voice & System Settings"
        >
          <Settings className="w-4 h-4" />
        </button>

        {/* Clear Messages */}
        <button
          id="clear-chat-btn"
          onClick={() => {
            soundFX.play('click');
            onClearHistory();
          }}
          className="p-1.5 rounded-lg bg-gray-900/80 hover:bg-red-950/60 border border-cyan-500/20 hover:border-red-500/40 text-cyan-400/70 hover:text-red-400 transition-all"
          title="Clear Conversation"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
