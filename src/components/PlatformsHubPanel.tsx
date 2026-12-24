import React, { useState, useEffect } from 'react';
import {
  X,
  Grid,
  ExternalLink,
  MessageCircle,
  Send,
  Phone,
  Mail,
  MessageSquare,
  Share2,
  ShieldAlert,
  Instagram,
  Video,
  MapPin,
  Users,
  CheckSquare,
  HardDrive,
  Table,
  MessagesSquare,
  Music,
  Globe,
  Check,
} from 'lucide-react';
import { soundFX } from '../utils/audioEffects';

interface PlatformsHubPanelProps {
  isOpen: boolean;
  onClose: () => void;
  initialWhatsAppMessage?: string;
  onOpenInApp: (panel: 'instagram' | 'maps' | 'meet' | 'contacts' | 'tasks' | 'chat' | 'drive' | 'sheets') => void;
}

interface ExternalPlatform {
  id: string;
  name: string;
  subtitle: string;
  url: string;
  accent: string;
  badge?: string;
}

const SOCIAL_PLATFORMS: ExternalPlatform[] = [
  {
    id: 'facebook',
    name: 'Facebook',
    subtitle: 'Open feed & profile',
    url: 'https://www.facebook.com',
    accent: 'border-blue-500/40 hover:border-blue-400 text-blue-300',
  },
  {
    id: 'messenger',
    name: 'Messenger',
    subtitle: 'Facebook chats',
    url: 'https://www.messenger.com',
    accent: 'border-sky-500/40 hover:border-sky-400 text-sky-300',
  },
  {
    id: 'telegram',
    name: 'Telegram',
    subtitle: 'Web & mobile link',
    url: 'https://web.telegram.org',
    accent: 'border-cyan-500/40 hover:border-cyan-300 text-cyan-300',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    subtitle: 'Videos & music',
    url: 'https://www.youtube.com',
    accent: 'border-red-500/40 hover:border-red-400 text-red-300',
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    subtitle: 'Live updates',
    url: 'https://x.com',
    accent: 'border-gray-500/50 hover:border-gray-300 text-gray-200',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    subtitle: 'Network & jobs',
    url: 'https://www.linkedin.com',
    accent: 'border-blue-400/40 hover:border-blue-300 text-blue-200',
  },
  {
    id: 'snapchat',
    name: 'Snapchat',
    subtitle: 'Snap Web',
    url: 'https://web.snapchat.com',
    accent: 'border-yellow-500/40 hover:border-yellow-300 text-yellow-200',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    subtitle: 'Music & podcasts',
    url: 'https://open.spotify.com',
    accent: 'border-emerald-500/40 hover:border-emerald-400 text-emerald-300',
  },
  {
    id: 'gmail',
    name: 'Gmail',
    subtitle: 'Email inbox',
    url: 'https://mail.google.com',
    accent: 'border-rose-500/40 hover:border-rose-400 text-rose-300',
  },
];

function sanitizeDigits(value: string): string {
  return value.replace(/[^\d]/g, '');
}

export const PlatformsHubPanel: React.FC<PlatformsHubPanelProps> = ({
  isOpen,
  onClose,
  initialWhatsAppMessage = '',
  onOpenInApp,
}) => {
  const [waPhone, setWaPhone] = useState('');
  const [waMessage, setWaMessage] = useState(initialWhatsAppMessage);
  const [dialTarget, setDialTarget] = useState('');
  const [shareText, setShareText] = useState('');
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && initialWhatsAppMessage) {
      setWaMessage(initialWhatsAppMessage);
    }
  }, [isOpen, initialWhatsAppMessage]);

  if (!isOpen) return null;

  const cleanWaPhone = sanitizeDigits(waPhone);
  const waHref = (() => {
    const params = waMessage.trim() ? `?text=${encodeURIComponent(waMessage.trim())}` : '';
    return cleanWaPhone ? `https://wa.me/${cleanWaPhone}${params}` : `https://wa.me/${params}`;
  })();

  const cleanDial = dialTarget.replace(/[^\d+*#]/g, '');
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleNativeShare = async () => {
    const text = shareText.trim() || waMessage.trim() || 'Sent from J.A.R.V.I.S.';
    soundFX.play('click');
    if (canShare) {
      try {
        await navigator.share({ text });
        setShareStatus('Shared!');
        window.setTimeout(() => setShareStatus(null), 2000);
        return;
      } catch {
        // User cancelled or share sheet dismissed
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setShareStatus('Copied text! Paste it in any app.');
      window.setTimeout(() => setShareStatus(null), 2500);
    } catch {
      setShareStatus('Sharing not supported in this browser.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile Platforms Hub"
    >
      <div className="w-full max-w-2xl bg-gray-950 border-l border-cyan-500/30 shadow-2xl shadow-cyan-950/40 flex flex-col h-full">
        {/* Header */}
        <div className="px-5 py-4 border-b border-cyan-500/20 bg-gray-950/95 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-cyan-950/90 border border-cyan-400/40 flex items-center justify-center shrink-0">
              <Grid className="w-5 h-5 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-tech text-sm sm:text-base font-bold tracking-wider text-cyan-200 truncate">
                PLATFORMS &amp; APPS HUB
              </h2>
              <p className="text-[11px] font-mono text-cyan-400/60 truncate">
                WhatsApp, Facebook, Share Sheet &amp; Connected Tools
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundFX.play('click');
              onClose();
            }}
            className="p-2 rounded-lg bg-gray-900 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-300 transition-colors"
            aria-label="Close platforms hub"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Honest Browser Permission Explanation */}
          <div className="rounded-xl bg-amber-950/25 border border-amber-500/35 px-4 py-3 text-xs text-amber-100/90 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Web browsers aur PWAs ko phone ke sabhi apps ke private chats ya messages padhne ki
              direct permission OS nahi deta. Yahan se aap <strong>WhatsApp</strong>,{' '}
              <strong>Facebook</strong>, <strong>Call/SMS</strong> aur baaki apps ko official
              links aur Share menu se turant khol aur message bhej sakte ho.
            </p>
          </div>

          {/* WhatsApp Quick Launcher & Message Composer */}
          <section className="rounded-xl bg-gray-900/70 border border-emerald-500/30 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageCircle className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="font-tech text-sm tracking-wider text-emerald-200">WHATSAPP</h3>
                  <p className="text-[11px] text-emerald-300/70">
                    Number daal kar direct chat ya message kholo
                  </p>
                </div>
              </div>
              <a
                href="https://web.whatsapp.com"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded-lg bg-gray-950 hover:bg-emerald-950/70 border border-emerald-500/35 text-emerald-300 text-[10px] font-tech flex items-center gap-1"
              >
                <span>WEB</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5">
              <input
                type="tel"
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                placeholder="Phone (e.g. 919876543210)"
                className="rounded-lg bg-gray-950 border border-emerald-500/25 focus:border-emerald-400 outline-none px-3 py-2 text-xs text-cyan-50 placeholder:text-cyan-500/40"
              />
              <input
                type="text"
                value={waMessage}
                onChange={(e) => setWaMessage(e.target.value)}
                placeholder="Message (optional)…"
                className="rounded-lg bg-gray-950 border border-emerald-500/25 focus:border-emerald-400 outline-none px-3 py-2 text-xs text-cyan-50 placeholder:text-cyan-500/40"
              />
            </div>

            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => soundFX.play('click')}
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-tech font-bold tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{cleanWaPhone ? 'OPEN WHATSAPP CHAT' : 'CHOOSE CONTACT IN WHATSAPP'}</span>
            </a>
          </section>

          {/* Connected In-App Modules */}
          <section className="space-y-2.5">
            <h3 className="font-tech text-xs tracking-wider text-cyan-300/90 uppercase">
              Connected Inside J.A.R.V.I.S.
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { id: 'instagram' as const, label: 'Instagram', icon: Instagram, color: 'text-rose-300' },
                { id: 'maps' as const, label: 'Maps', icon: MapPin, color: 'text-cyan-300' },
                { id: 'meet' as const, label: 'Meet', icon: Video, color: 'text-emerald-300' },
                { id: 'contacts' as const, label: 'Contacts', icon: Users, color: 'text-sky-300' },
                { id: 'tasks' as const, label: 'Tasks', icon: CheckSquare, color: 'text-amber-300' },
                { id: 'chat' as const, label: 'G-Chat', icon: MessagesSquare, color: 'text-teal-300' },
                { id: 'drive' as const, label: 'Drive', icon: HardDrive, color: 'text-indigo-300' },
                { id: 'sheets' as const, label: 'Sheets', icon: Table, color: 'text-lime-300' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      soundFX.play('click');
                      onClose();
                      onOpenInApp(item.id);
                    }}
                    className="rounded-xl bg-gray-900/70 hover:bg-cyan-950/70 border border-cyan-500/25 hover:border-cyan-400/60 p-3 flex flex-col items-center gap-1.5 transition-all"
                  >
                    <Icon className={`w-5 h-5 ${item.color}`} />
                    <span className="text-xs font-tech text-cyan-100">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Mobile Social & Utility Platforms */}
          <section className="space-y-2.5">
            <h3 className="font-tech text-xs tracking-wider text-cyan-300/90 uppercase">
              Social &amp; Mobile Apps (Quick Launch)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {SOCIAL_PLATFORMS.map((platform) => (
                <a
                  key={platform.id}
                  href={platform.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => soundFX.play('click')}
                  className={`rounded-xl bg-gray-900/65 hover:bg-gray-900 border p-3 flex items-center justify-between gap-2 transition-all ${platform.accent}`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {platform.id === 'spotify' ? (
                        <Music className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Globe className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <p className="text-xs font-tech truncate">{platform.name}</p>
                    </div>
                    <p className="text-[10px] text-cyan-200/60 truncate mt-0.5">
                      {platform.subtitle}
                    </p>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-70" />
                </a>
              ))}
            </div>
          </section>

          {/* Phone Call / SMS / Email Quick Links */}
          <section className="rounded-xl bg-gray-900/65 border border-cyan-500/20 p-4 space-y-3">
            <h3 className="font-tech text-xs tracking-wider text-cyan-300/90 uppercase">
              Phone Dialer, SMS &amp; Email
            </h3>
            <input
              type="text"
              value={dialTarget}
              onChange={(e) => setDialTarget(e.target.value)}
              placeholder="Phone number or email address…"
              className="w-full rounded-lg bg-gray-950 border border-cyan-500/25 focus:border-cyan-400 outline-none px-3 py-2 text-xs text-cyan-50 placeholder:text-cyan-500/40"
            />
            <div className="grid grid-cols-3 gap-2">
              <a
                href={cleanDial ? `tel:${cleanDial}` : 'tel:'}
                className="py-2 rounded-lg bg-gray-950 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-200 text-xs font-tech flex items-center justify-center gap-1.5"
              >
                <Phone className="w-3.5 h-3.5 text-emerald-300" />
                <span>CALL</span>
              </a>
              <a
                href={cleanDial ? `sms:${cleanDial}` : 'sms:'}
                className="py-2 rounded-lg bg-gray-950 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-200 text-xs font-tech flex items-center justify-center gap-1.5"
              >
                <MessageSquare className="w-3.5 h-3.5 text-sky-300" />
                <span>SMS</span>
              </a>
              <a
                href={dialTarget.includes('@') ? `mailto:${encodeURIComponent(dialTarget.trim())}` : 'mailto:'}
                className="py-2 rounded-lg bg-gray-950 hover:bg-cyan-950 border border-cyan-500/30 text-cyan-200 text-xs font-tech flex items-center justify-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5 text-rose-300" />
                <span>EMAIL</span>
              </a>
            </div>
          </section>

          {/* Universal Mobile Share Sheet */}
          <section className="rounded-xl bg-gray-900/65 border border-cyan-500/20 p-4 space-y-2.5">
            <h3 className="font-tech text-xs tracking-wider text-cyan-300/90 uppercase">
              Share to Any Installed Mobile App
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={shareText}
                onChange={(e) => setShareText(e.target.value)}
                placeholder="Type text to share on WhatsApp, Facebook, Telegram…"
                className="flex-1 rounded-lg bg-gray-950 border border-cyan-500/25 focus:border-cyan-400 outline-none px-3 py-2 text-xs text-cyan-50 placeholder:text-cyan-500/40"
              />
              <button
                type="button"
                onClick={handleNativeShare}
                className="px-3.5 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-tech flex items-center gap-1.5 shrink-0"
              >
                {shareStatus === 'Shared!' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
                <span>{canShare ? 'SHARE' : 'COPY'}</span>
              </button>
            </div>
            {shareStatus && (
              <p className="text-[11px] font-mono text-emerald-300">{shareStatus}</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
