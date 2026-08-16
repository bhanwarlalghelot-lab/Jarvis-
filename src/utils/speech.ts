// Web Speech API Voice Synthesis & Speech Recognition Engine for J.A.R.V.I.S.
import { VoiceSettings } from '../types';

export class VoiceSynthesizer {
  private synth: SpeechSynthesis | null = null;
  private currentUtterance: SpeechSynthesisUtterance | null = null;
  private voices: SpeechSynthesisVoice[] = [];
  private onStateChange?: (speaking: boolean) => void;

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.synth = window.speechSynthesis;
      this.loadVoices();
      if (this.synth.onvoiceschanged !== undefined) {
        this.synth.onvoiceschanged = () => this.loadVoices();
      }
    }
  }

  public setListener(onStateChange: (speaking: boolean) => void) {
    this.onStateChange = onStateChange;
  }

  public loadVoices(): SpeechSynthesisVoice[] {
    if (!this.synth) return [];
    this.voices = this.synth.getVoices();
    return this.voices;
  }

  public getVoices(): SpeechSynthesisVoice[] {
    if (this.voices.length === 0 && this.synth) {
      this.voices = this.synth.getVoices();
    }
    return this.voices;
  }

  public getJarvisVoice(preferredVoiceName?: string, langPreference?: string): SpeechSynthesisVoice | null {
    const all = this.getVoices();
    if (all.length === 0) return null;

    if (preferredVoiceName) {
      const match = all.find((v) => v.name === preferredVoiceName);
      if (match) return match;
    }

    // If Hindi is selected
    if (langPreference === 'hi-IN') {
      const hindiVoice = all.find((v) => v.lang === 'hi-IN' || v.lang.startsWith('hi'));
      if (hindiVoice) return hindiVoice;
    }

    // Attempt to find British English or smooth male voices reminiscent of JARVIS
    const ukMale = all.find((v) => 
      (v.lang === 'en-GB' || v.lang.startsWith('en_GB')) && 
      (v.name.toLowerCase().includes('male') || v.name.toLowerCase().includes('daniel') || v.name.toLowerCase().includes('george') || v.name.toLowerCase().includes('arthur'))
    );
    if (ukMale) return ukMale;

    const ukAny = all.find((v) => v.lang === 'en-GB' || v.lang.startsWith('en_GB'));
    if (ukAny) return ukAny;

    const indianVoice = all.find((v) => v.lang === 'en-IN' || v.lang.startsWith('en_IN'));
    if (indianVoice) return indianVoice;

    const englishMale = all.find((v) => 
      v.lang.startsWith('en') && 
      (v.name.toLowerCase().includes('male') || v.name.toLowerCase().includes('guy') || v.name.toLowerCase().includes('david') || v.name.toLowerCase().includes('james'))
    );
    if (englishMale) return englishMale;

    const naturalEn = all.find((v) => v.lang.startsWith('en') && (v.name.includes('Natural') || v.name.includes('Google')));
    if (naturalEn) return naturalEn;

    const anyEn = all.find((v) => v.lang.startsWith('en'));
    return anyEn || all[0] || null;
  }

  public speak(text: string, settings: VoiceSettings, onEndCallback?: () => void) {
    if (!this.synth) {
      onEndCallback?.();
      return;
    }

    this.stop();

    // Clean text of markdown characters for smoother speech output
    const cleanText = text
      .replace(/```[\s\S]*?```/g, 'Code block omitted.')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/[*#_~>]/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/https?:\/\/\S+/g, 'link')
      .trim();

    if (!cleanText) {
      onEndCallback?.();
      return;
    }

    try {
      const utterance = new SpeechSynthesisUtterance(cleanText);
      const voice = this.getJarvisVoice(settings.voiceName, settings.recognitionLang);
      if (voice) {
        utterance.voice = voice;
      }

      utterance.pitch = settings.pitch || 0.95;
      utterance.rate = settings.rate || 1.02;
      utterance.volume = settings.volume !== undefined ? settings.volume : 1;

      utterance.onstart = () => {
        this.onStateChange?.(true);
      };

      utterance.onend = () => {
        this.currentUtterance = null;
        this.onStateChange?.(false);
        onEndCallback?.();
      };

      utterance.onerror = (e) => {
        console.warn("Speech synthesis error:", e);
        this.currentUtterance = null;
        this.onStateChange?.(false);
        onEndCallback?.();
      };

      this.currentUtterance = utterance;
      
      // On mobile browsers (especially Android Chrome/Safari), resume is required
      if (this.synth.paused) {
        this.synth.resume();
      }

      this.synth.speak(utterance);
    } catch (err) {
      console.warn("TTS Error:", err);
      this.onStateChange?.(false);
      onEndCallback?.();
    }
  }

  public stop() {
    if (this.synth) {
      try {
        this.synth.cancel();
      } catch (_) {}
      this.currentUtterance = null;
      this.onStateChange?.(false);
    }
  }

  public isSpeaking(): boolean {
    return this.synth ? this.synth.speaking : false;
  }
}

export const voiceSynthesizer = new VoiceSynthesizer();

export interface SpeechRecognitionHandlers {
  onResult: (transcript: string, isFinal: boolean) => void;
  onError: (error: string) => void;
  onStart: () => void;
  onEnd: () => void;
}

export class SpeechRecognizer {
  private recognition: any = null;
  private isListening: boolean = false;
  private shouldBeListening: boolean = false;
  private currentHandlers: SpeechRecognitionHandlers | null = null;
  private continuous: boolean = false;
  private currentLanguage: string = 'en-IN';
  private accumulatedTranscript: string = '';
  private lastInterimTranscript: string = '';
  private restartTimeout: any = null;
  private retryCount: number = 0;
  private maxRetries: number = 5;

  constructor() {
    this.initRecognition();
  }

  private initRecognition(): boolean {
    if (typeof window === 'undefined') return false;

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      return false;
    }

    try {
      this.recognition = new SpeechRec();
      this.recognition.continuous = false; // Note: Setting false works more reliably across all Android Chrome builds
      this.recognition.interimResults = true;
      this.recognition.maxAlternatives = 1;
      this.recognition.lang = this.currentLanguage;

      this.bindEvents();
      return true;
    } catch (e) {
      console.error("Failed to initialize SpeechRecognition:", e);
      return false;
    }
  }

  private bindEvents() {
    if (!this.recognition) return;

    this.recognition.onstart = () => {
      console.log("[J.A.R.V.I.S. SpeechRecognizer] Recognition started in language:", this.recognition.lang);
      this.isListening = true;
      this.retryCount = 0;
      this.currentHandlers?.onStart();
    };

    this.recognition.onresult = (event: any) => {
      let interim = '';
      let final = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const item = event.results[i];
        if (item.isFinal) {
          final += item[0].transcript;
        } else {
          interim += item[0].transcript;
        }
      }

      if (final) {
        this.accumulatedTranscript += (this.accumulatedTranscript ? ' ' : '') + final;
        this.lastInterimTranscript = '';
        console.log("[J.A.R.V.I.S. SpeechRecognizer] Final text captured:", this.accumulatedTranscript);
        this.currentHandlers?.onResult(this.accumulatedTranscript, true);
        this.accumulatedTranscript = '';
      } else if (interim) {
        this.lastInterimTranscript = interim;
        const currentFull = (this.accumulatedTranscript ? this.accumulatedTranscript + ' ' : '') + interim;
        this.currentHandlers?.onResult(currentFull, false);
      }
    };

    this.recognition.onerror = (event: any) => {
      console.warn("[J.A.R.V.I.S. SpeechRecognizer] Recognition error:", event.error);
      
      if (event.error === 'no-speech') {
        // If user paused or silence, we will handle in onend
        return;
      }

      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        this.shouldBeListening = false;
        this.isListening = false;
        this.currentHandlers?.onError(
          "Microphone permission is required. Please tap the lock/info icon in your browser address bar and allow Microphone access."
        );
        return;
      }

      if (event.error === 'network') {
        this.currentHandlers?.onError(
          "Voice recognition requires active internet connection on Android. Please verify your connection."
        );
        return;
      }

      if (event.error === 'aborted') {
        // Aborted usually happens when user clicks stop or new session starts
        return;
      }

      this.currentHandlers?.onError(`Speech recognition issue: ${event.error}`);
    };

    this.recognition.onend = () => {
      console.log("[J.A.R.V.I.S. SpeechRecognizer] Recognition ended. Should be listening:", this.shouldBeListening);
      this.isListening = false;

      // If we have an accumulated or interim transcript that wasn't dispatched as final, dispatch it now
      const pendingText = this.accumulatedTranscript || this.lastInterimTranscript;
      if (pendingText && pendingText.trim()) {
        console.log("[J.A.R.V.I.S. SpeechRecognizer] Dispatching pending speech on end:", pendingText);
        this.currentHandlers?.onResult(pendingText.trim(), true);
        this.accumulatedTranscript = '';
        this.lastInterimTranscript = '';
      }

      // If user wants continuous / hands-free mode or if recognition stopped prematurely
      if (this.shouldBeListening) {
        if (this.retryCount < this.maxRetries) {
          this.retryCount++;
          console.log(`[J.A.R.V.I.S. SpeechRecognizer] Auto-restarting recognition (attempt ${this.retryCount})...`);
          clearTimeout(this.restartTimeout);
          this.restartTimeout = setTimeout(() => {
            if (this.shouldBeListening && !this.isListening) {
              this.safeStart();
            }
          }, 300);
          return;
        } else {
          console.warn("[J.A.R.V.I.S. SpeechRecognizer] Max retries reached, resetting.");
          this.shouldBeListening = false;
        }
      }

      this.currentHandlers?.onEnd();
    };
  }

  public isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  }

  public async requestMicrophonePermission(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return true; // Let SpeechRecognition attempt directly
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Immediately stop track so we don't hold the microphone hardware lock on Android
      stream.getTracks().forEach((track) => track.stop());
      return true;
    } catch (e: any) {
      console.warn("Microphone permission test error:", e);
      return false;
    }
  }

  public async start(
    handlers: SpeechRecognitionHandlers,
    continuous: boolean = false,
    lang: string = 'en-IN'
  ) {
    if (!this.isSupported()) {
      handlers.onError(
        "Speech recognition is not supported in this browser. Please open on Google Chrome on Android or desktop."
      );
      return;
    }

    this.stop();
    this.currentHandlers = handlers;
    this.continuous = continuous;
    this.shouldBeListening = true;
    this.currentLanguage = lang || 'en-IN';
    this.accumulatedTranscript = '';
    this.lastInterimTranscript = '';
    this.retryCount = 0;

    // Ensure speech recognition instance is ready with desired language
    if (!this.recognition) {
      this.initRecognition();
    }
    if (this.recognition) {
      this.recognition.lang = this.currentLanguage;
    }

    // Try requesting permission first if possible (non-blocking for hardware)
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const hasPerm = await this.requestMicrophonePermission();
        if (!hasPerm) {
          handlers.onError("Microphone permission was denied. Please allow microphone permissions in Android Chrome.");
          this.shouldBeListening = false;
          return;
        }
      }
    } catch (_) {}

    this.safeStart();
  }

  private safeStart() {
    if (!this.recognition) {
      this.initRecognition();
    }

    if (!this.recognition) {
      this.currentHandlers?.onError("Could not initialize Speech Recognition engine.");
      return;
    }

    try {
      this.recognition.lang = this.currentLanguage;
      this.recognition.start();
    } catch (e: any) {
      console.warn("[J.A.R.V.I.S. SpeechRecognizer] safeStart exception:", e);
      if (e.name === 'InvalidStateError' || e.message?.includes('already started')) {
        // Recognition is already active
        this.isListening = true;
      } else {
        // Retry once after brief delay
        setTimeout(() => {
          if (this.shouldBeListening && !this.isListening) {
            try {
              this.recognition?.start();
            } catch (err) {
              console.error("[J.A.R.V.I.S. SpeechRecognizer] Retry start failed:", err);
            }
          }
        }, 300);
      }
    }
  }

  public stop() {
    this.shouldBeListening = false;
    clearTimeout(this.restartTimeout);
    if (this.recognition && this.isListening) {
      try {
        this.recognition.stop();
      } catch (_) {}
    }
    this.isListening = false;
  }

  public getActive(): boolean {
    return this.isListening;
  }

  public setLanguage(lang: string) {
    this.currentLanguage = lang;
    if (this.recognition) {
      this.recognition.lang = lang;
    }
  }
}

export const speechRecognizer = new SpeechRecognizer();
