import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { soundFX } from '../utils/audioEffects';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        id={compact ? 'header-pwa-install-btn' : 'settings-pwa-install-btn'}
        onClick={() => {
          soundFX.play('click');
          install();
        }}
        className={
          compact
            ? 'p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-cyan-950/90 hover:bg-cyan-900 border border-cyan-400/50 text-cyan-200 text-xs font-tech flex items-center gap-1.5 transition-all'
            : 'w-full py-2.5 px-4 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs font-tech tracking-wider flex items-center justify-center gap-2 transition-all'
        }
        title="Install J.A.R.V.I.S. App"
      >
        <Download className="w-3.5 h-3.5 text-cyan-300" />
        <span className={compact ? 'hidden md:inline' : ''}>INSTALL APP</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          id={compact ? 'header-pwa-ios-btn' : 'settings-pwa-ios-btn'}
          onClick={() => {
            soundFX.play('click');
            setShowIOSGuide(true);
          }}
          className={
            compact
              ? 'p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-gray-900/80 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-300 text-xs font-tech flex items-center gap-1.5 transition-all'
              : 'w-full py-2.5 px-4 rounded-xl bg-gray-900 hover:bg-cyan-950 border border-cyan-500/40 text-cyan-200 text-xs font-tech tracking-wider flex items-center justify-center gap-2 transition-all'
          }
          title="Install J.A.R.V.I.S. on iPhone / iPad"
        >
          <Smartphone className="w-3.5 h-3.5 text-cyan-300" />
          <span className={compact ? 'hidden md:inline' : ''}>INSTALL</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl bg-gray-950 border border-cyan-500/40 p-5 text-cyan-50 shadow-2xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-tech text-sm tracking-wider text-cyan-300">
                  INSTALL ON IPHONE / IPAD
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded hover:bg-cyan-950 text-cyan-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-cyan-100/80 leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari toolbar.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.<br />
                3. Tap <strong>Add</strong> to launch J.A.R.V.I.S. as a standalone app.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-cyan-500 hover:bg-cyan-400 text-gray-950 font-tech font-bold text-xs py-2"
              >
                GOT IT
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
