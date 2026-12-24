export type NotificationPermissionState = NotificationPermission | 'unsupported';

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermissionState {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function sendBackgroundNotification(
  title: string,
  body: string,
  onlyWhenHidden = true
): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }
  if (onlyWhenHidden && typeof document !== 'undefined' && !document.hidden) {
    return false;
  }

  const trimmedBody = body.length > 160 ? `${body.slice(0, 157)}...` : body;
  const options: NotificationOptions = {
    body: trimmedBody,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: 'jarvis-background-reply',
  };

  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) {
        await registration.showNotification(title, options);
        return true;
      }
    }
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
}

let activeWakeLock: WakeLockSentinelLike | null = null;

export function isWakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

export async function acquireWakeLock(onRelease?: () => void): Promise<boolean> {
  if (!isWakeLockSupported()) return false;
  if (activeWakeLock && !activeWakeLock.released) return true;
  if (typeof document !== 'undefined' && document.hidden) return false;

  try {
    const nav = navigator as Navigator & {
      wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    const sentinel = await nav.wakeLock.request('screen');
    activeWakeLock = sentinel;
    sentinel.addEventListener('release', () => {
      if (activeWakeLock === sentinel) {
        activeWakeLock = null;
      }
      onRelease?.();
    });
    return true;
  } catch {
    return false;
  }
}

export async function releaseWakeLock(): Promise<void> {
  if (!activeWakeLock) return;
  const current = activeWakeLock;
  activeWakeLock = null;
  try {
    await current.release();
  } catch {
    // Ignore errors when releasing an already-released sentinel
  }
}

export function isWakeLockActive(): boolean {
  return Boolean(activeWakeLock && !activeWakeLock.released);
}
