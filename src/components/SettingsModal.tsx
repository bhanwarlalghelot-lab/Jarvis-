import React, { useEffect, useState } from 'react';
import { VoiceSettings } from '../types';
import { voiceSynthesizer } from '../utils/speech';
import { soundFX } from '../utils/audioEffects';
import { X, Volume2, Sliders, Bell, Smartphone, Check, Sun } from 'lucide-react';
import {
  getNotificationPermission,
  requestNotificationPermission,
  isWakeLockSupported,
  sendBackgroundNotification,
  type NotificationPermissionState,
} from '../utils/backgroundManager';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: VoiceSettings;
  onUpdateSettings: (newSettings: VoiceSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
}) => {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [notifPermission, setNotifPermission] = useState<NotificationPermissionState>('default');
  const [testSent, setTestSent] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setVoices(voiceSynthesizer.getVoices());
      setNotifPermission(getNotificationPermission());
      setTestSent(false);
    }
  }, [isOpen]);

  const handleEnableNotifications = async () => {
    soundFX.play('click');
    const result = await requestNotificationPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      onUpdateSettings({ ...settings, backgroundNotifications: true });
    }
  };

  const handleTestNotification = async () => {
    soundFX.play('click');
    const ok = await sendBackgroundNotification(
      'J.A.R.V.I.S. Background Alert',
      'Notifications are active, sir. I will alert you when replies arrive while you switch apps.',
      false
    );
    if (ok) {
      setTestSent(true);
      window.setTimeout(() => setTestSent(false), 2500);
    }
  };

  if (!isOpen) return null;

  const testVoice = () => {
    soundFX.play('click');
    voiceSynthesizer.speak(
      "Hey! Sab bilkul badhiya chal raha hai. Koi bhi sawal ho, bina jhijhak pooch lena, main aasani se samjha dunga!",
      settings
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
      <div
        id="settings-modal-dialog"
        className="w-full max-w-lg rounded-2xl bg-gray-950 border border-cyan-500/40 p-5 sm:p-6 shadow-2xl space-y-5 text-gray-100 max-h-[90vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-cyan-400" />
            <h2 className="font-tech font-bold text-base sm:text-lg text-cyan-300 tracking-wider">
              J.A.R.V.I.S. CONFIGURATION
            </h2>
          </div>
          <button
            id="close-settings-btn"
            onClick={() => {
              soundFX.play('click');
              onClose();
            }}
            className="p-1 rounded-lg hover:bg-cyan-950 text-cyan-400 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Speech Recognition Language */}
        <div className="space-y-2">
          <label className="block text-xs font-tech text-cyan-400 tracking-wider">
            SPEECH RECOGNITION LANGUAGE (VOICE INPUT)
          </label>
          <select
            id="recognition-lang-select"
            value={settings.recognitionLang || 'en-IN'}
            onChange={(e) => onUpdateSettings({ ...settings, recognitionLang: e.target.value })}
            className="w-full rounded-xl bg-gray-900 border border-cyan-500/30 text-cyan-100 text-sm p-3 outline-none focus:border-cyan-400 transition-colors"
          >
            <option value="en-IN">🇮🇳 Hinglish / Indian English (en-IN) - Recommended for Hindi/Hinglish</option>
            <option value="hi-IN">🇮🇳 Pure Hindi (hi-IN) - हिन्दी</option>
            <option value="en-US">🇺🇸 English US (en-US)</option>
            <option value="en-GB">🇬🇧 English UK (en-GB)</option>
          </select>
          <p className="text-[11px] text-cyan-500/70">
            For Hindi & Hinglish commands on Android, select 'Hinglish / Indian English' or 'Pure Hindi'.
          </p>
        </div>

        {/* Voice Selection */}
        <div className="space-y-2">
          <label className="block text-xs font-tech text-cyan-400 tracking-wider">
            SYNTHESIZER VOICE (VOICE OUTPUT)
          </label>
          <select
            id="voice-select-dropdown"
            value={settings.voiceName}
            onChange={(e) => onUpdateSettings({ ...settings, voiceName: e.target.value })}
            className="w-full rounded-xl bg-gray-900 border border-cyan-500/30 text-cyan-100 text-sm p-3 outline-none focus:border-cyan-400 transition-colors"
          >
            <option value="">Default J.A.R.V.I.S. (Auto-Detect British/English)</option>
            {voices.map((v, i) => (
              <option key={i} value={v.name}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-cyan-500/70">
            Select a native voice engine installed on your device or browser.
          </p>
        </div>

        {/* Pitch Slider */}
        <div className="space-y-2">
          <div className="flex justify-between text-xs font-tech text-cyan-300">
            <span>VOICE PITCH</span>
            <span>{settings.pitch.toFixed(2)}x</span>
          </div>
          <input
            id="voice-pitch-slider"
            type="range"
            min="0.6"
            max="1.4"
            step="0.05"
            value={settings.pitch}
            onChange={(e) => onUpdateSettings({ ...settings, pitch: parseFloat(e.target.value) })}
            className="w-full accent-cyan-400 bg-gray-900 h-2 rounded-lg cursor-pointer"
          />
        </div>

        {/* Speed / Rate Slider */}
        <div className="space-y-2">
          <div className="flex justify-between text-xs font-tech text-cyan-300">
            <span>CADENCE RATE</span>
            <span>{settings.rate.toFixed(2)}x</span>
          </div>
          <input
            id="voice-rate-slider"
            type="range"
            min="0.7"
            max="1.4"
            step="0.05"
            value={settings.rate}
            onChange={(e) => onUpdateSettings({ ...settings, rate: parseFloat(e.target.value) })}
            className="w-full accent-cyan-400 bg-gray-900 h-2 rounded-lg cursor-pointer"
          />
        </div>

        {/* Toggle options */}
        <div className="space-y-3 pt-2 border-t border-cyan-500/20">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs font-tech text-cyan-200">AUTOMATIC VOCAL RESPONSES</span>
            <input
              id="auto-speak-checkbox"
              type="checkbox"
              checked={settings.autoSpeak}
              onChange={(e) => onUpdateSettings({ ...settings, autoSpeak: e.target.checked })}
              className="w-4 h-4 accent-cyan-400 rounded cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs font-tech text-cyan-200">HOLOGRAPHIC SOUND FX</span>
            <input
              id="sound-fx-checkbox"
              type="checkbox"
              checked={settings.soundEffects}
              onChange={(e) => {
                const checked = e.target.checked;
                soundFX.setEnabled(checked);
                onUpdateSettings({ ...settings, soundEffects: checked });
              }}
              className="w-4 h-4 accent-cyan-400 rounded cursor-pointer"
            />
          </label>
        </div>

        {/* Background Mode & App Permissions */}
        <div className="space-y-3 pt-3 border-t border-cyan-500/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-tech text-cyan-400 tracking-wider flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" />
              BACKGROUND &amp; APP PERMISSIONS
            </span>
          </div>

          {/* Background Notifications */}
          <div className="rounded-xl bg-gray-900/70 border border-cyan-500/20 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-cyan-300 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-tech text-cyan-100">BACKGROUND ALERTS</p>
                  <p className="text-[11px] text-cyan-400/70">
                    Notify when a reply arrives while using another app or tab.
                  </p>
                </div>
              </div>

              {notifPermission === 'granted' ? (
                <input
                  id="bg-notifications-checkbox"
                  type="checkbox"
                  checked={Boolean(settings.backgroundNotifications)}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, backgroundNotifications: e.target.checked })
                  }
                  className="w-4 h-4 accent-cyan-400 rounded cursor-pointer shrink-0"
                />
              ) : notifPermission === 'unsupported' ? (
                <span className="text-[10px] font-mono text-amber-300 shrink-0">UNSUPPORTED</span>
              ) : notifPermission === 'denied' ? (
                <span className="text-[10px] font-mono text-red-300 shrink-0">BLOCKED</span>
              ) : (
                <button
                  type="button"
                  id="allow-notifications-btn"
                  onClick={handleEnableNotifications}
                  className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-[10px] font-tech tracking-wider shrink-0"
                >
                  ALLOW
                </button>
              )}
            </div>

            {notifPermission === 'granted' && (
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-cyan-500/10">
                <span className="text-emerald-300 font-mono">Permission granted</span>
                <button
                  type="button"
                  onClick={handleTestNotification}
                  className="text-cyan-300 hover:text-cyan-100 underline"
                >
                  {testSent ? 'Test alert sent!' : 'Send test alert'}
                </button>
              </div>
            )}

            {notifPermission === 'denied' && (
              <p className="text-[11px] text-red-300/80">
                Notifications are blocked in your browser site settings. Allow them from the address bar lock icon.
              </p>
            )}
          </div>

          {/* Keep Screen Awake (Wake Lock) */}
          <label className="rounded-xl bg-gray-900/70 border border-cyan-500/20 p-3 flex items-center justify-between gap-2 cursor-pointer">
            <div className="flex items-center gap-2 min-w-0">
              <Sun className="w-4 h-4 text-cyan-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-tech text-cyan-100">KEEP ACTIVE (PREVENT SLEEP)</p>
                <p className="text-[11px] text-cyan-400/70">
                  {isWakeLockSupported()
                    ? 'Stops the screen from dimming during hands-free sessions.'
                    : 'Wake Lock is not supported in this browser.'}
                </p>
              </div>
            </div>
            <input
              id="keep-awake-checkbox"
              type="checkbox"
              disabled={!isWakeLockSupported()}
              checked={Boolean(settings.keepAwake)}
              onChange={(e) => onUpdateSettings({ ...settings, keepAwake: e.target.checked })}
              className="w-4 h-4 accent-cyan-400 rounded cursor-pointer disabled:opacity-40 shrink-0"
            />
          </label>

          {/* Installable App Button */}
          <PWAInstallButton />

          <p className="text-[11px] text-cyan-400/60 leading-relaxed">
            Note: Installing J.A.R.V.I.S. enables offline loading, background reply alerts, and screen wake lock. Browsers cannot keep the microphone continuously active after the app is force-closed or the phone is locked.
          </p>
        </div>

        {/* Test Speech Button */}
        <div className="pt-3 flex gap-3">
          <button
            id="test-voice-btn"
            type="button"
            onClick={testVoice}
            className="flex-1 py-2.5 rounded-xl bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-300 text-xs font-tech flex items-center justify-center gap-2 transition-all active:scale-95"
          >
            <Volume2 className="w-4 h-4" />
            <span>TEST J.A.R.V.I.S. VOICE</span>
          </button>

          <button
            id="save-settings-btn"
            type="button"
            onClick={() => {
              soundFX.play('click');
              onClose();
            }}
            className="px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-gray-950 text-xs font-tech font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95"
          >
            <Check className="w-4 h-4" />
            <span>DONE</span>
          </button>
        </div>
      </div>
    </div>
  );
};
