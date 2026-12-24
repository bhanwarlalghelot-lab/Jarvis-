import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Message, VoiceSettings } from '../types';

const ALLOWED_LOCALES = new Set(['en-IN', 'hi-IN', 'en-US', 'en-GB']);
const ALLOWED_STATUSES = new Set(['executed', 'info', 'unsupported']);

function clamp(val: number, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || Number.isNaN(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || `msg-${Date.now()}`;
}

function sanitizeSettingsPayload(uid: string, settings: VoiceSettings, displayName?: string | null) {
  const recognitionLang = ALLOWED_LOCALES.has(settings.recognitionLang)
    ? settings.recognitionLang
    : 'en-IN';
  const payload: Record<string, unknown> = {
    ownerId: uid,
    voiceName: String(settings.voiceName || '').slice(0, 160),
    recognitionLang,
    pitch: clamp(settings.pitch, 0.5, 2.0, 0.95),
    rate: clamp(settings.rate, 0.5, 2.0, 1.02),
    volume: clamp(settings.volume, 0.0, 1.0, 1.0),
    autoSpeak: Boolean(settings.autoSpeak),
    soundEffects: Boolean(settings.soundEffects),
    wakeWordEnabled: Boolean(settings.wakeWordEnabled),
  };
  if (displayName) {
    payload.displayName = String(displayName).slice(0, 120);
  }
  return payload;
}

export async function ensureUserProfileAndLoadSettings(
  user: User,
  fallbackSettings: VoiceSettings
): Promise<VoiceSettings> {
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const initialPayload = {
        ...sanitizeSettingsPayload(user.uid, fallbackSettings, user.displayName),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, initialPayload);
      return fallbackSettings;
    }

    const data = snap.data();
    return {
      voiceName: typeof data.voiceName === 'string' ? data.voiceName : fallbackSettings.voiceName,
      recognitionLang: ALLOWED_LOCALES.has(data.recognitionLang)
        ? data.recognitionLang
        : fallbackSettings.recognitionLang,
      pitch: clamp(data.pitch, 0.5, 2.0, fallbackSettings.pitch),
      rate: clamp(data.rate, 0.5, 2.0, fallbackSettings.rate),
      volume: clamp(data.volume, 0.0, 1.0, fallbackSettings.volume),
      autoSpeak: typeof data.autoSpeak === 'boolean' ? data.autoSpeak : fallbackSettings.autoSpeak,
      soundEffects:
        typeof data.soundEffects === 'boolean' ? data.soundEffects : fallbackSettings.soundEffects,
      wakeWordEnabled:
        typeof data.wakeWordEnabled === 'boolean'
          ? data.wakeWordEnabled
          : fallbackSettings.wakeWordEnabled,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserSettingsToCloud(
  uid: string,
  settings: VoiceSettings
): Promise<void> {
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  try {
    const payload = sanitizeSettingsPayload(uid, settings);
    delete payload.ownerId;
    await updateDoc(userRef, {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserMessages(
  uid: string,
  onMessages: (messages: Message[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/messages`;
  const q = query(
    collection(db, 'users', uid, 'messages'),
    where('ownerId', '==', uid),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Message[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          role: data.role === 'user' ? 'user' : 'assistant',
          content: typeof data.content === 'string' ? data.content : '',
          timestamp: typeof data.timestamp === 'string' ? data.timestamp : new Date().toISOString(),
          isVoice: typeof data.isVoice === 'boolean' ? data.isVoice : undefined,
          modelUsed: typeof data.modelUsed === 'string' ? data.modelUsed : undefined,
          isHighDemand: typeof data.isHighDemand === 'boolean' ? data.isHighDemand : undefined,
          sources: Array.isArray(data.sources) ? data.sources : undefined,
          commandAction: data.commandAction || undefined,
        };
      });
      items.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      onMessages(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveMessageToCloud(uid: string, msg: Message): Promise<void> {
  const docId = sanitizeId(msg.id);
  const path = `users/${uid}/messages/${docId}`;
  const msgRef = doc(db, 'users', uid, 'messages', docId);

  const content = String(msg.content || '').trim().slice(0, 16000) || '...';
  const payload: Record<string, unknown> = {
    ownerId: uid,
    role: msg.role === 'user' ? 'user' : 'assistant',
    content,
    timestamp: String(msg.timestamp || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
  };

  if (typeof msg.isVoice === 'boolean') {
    payload.isVoice = msg.isVoice;
  }
  if (msg.modelUsed) {
    payload.modelUsed = String(msg.modelUsed).slice(0, 80);
  }
  if (typeof msg.isHighDemand === 'boolean') {
    payload.isHighDemand = msg.isHighDemand;
  }
  if (Array.isArray(msg.sources) && msg.sources.length > 0) {
    payload.sources = msg.sources.slice(0, 10).map((s) => ({
      title: String(s.title || 'Source').slice(0, 200),
      uri: String(s.uri || '').slice(0, 500),
    }));
  }
  if (msg.commandAction) {
    const ca: Record<string, unknown> = {
      type: String(msg.commandAction.type || 'action').slice(0, 64),
      label: String(msg.commandAction.label || 'ACTION').slice(0, 120),
      status: ALLOWED_STATUSES.has(msg.commandAction.status)
        ? msg.commandAction.status
        : 'info',
    };
    if (msg.commandAction.url) {
      ca.url = String(msg.commandAction.url).slice(0, 500);
    }
    if (msg.commandAction.actionDetails) {
      ca.actionDetails = String(msg.commandAction.actionDetails).slice(0, 500);
    }
    payload.commandAction = ca;
  }

  try {
    await setDoc(msgRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clearUserMessagesFromCloud(uid: string): Promise<void> {
  const path = `users/${uid}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'messages'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
