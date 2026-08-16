export interface CommandAction {
  type: string;
  label: string;
  status: 'executed' | 'info' | 'unsupported';
  url?: string;
  actionDetails?: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  sources?: Array<{ title: string; uri: string }>;
  isVoice?: boolean;
  isStreaming?: boolean;
  modelUsed?: string;
  isHighDemand?: boolean;
  commandAction?: CommandAction;
}

export interface VoiceSettings {
  voiceName: string;
  recognitionLang: string; // 'en-IN' (Hinglish/English), 'hi-IN' (Hindi), 'en-US', 'en-GB'
  pitch: number;
  rate: number;
  volume: number;
  autoSpeak: boolean;
  soundEffects: boolean;
  wakeWordEnabled: boolean;
}

export interface SystemTelemetry {
  status: string;
  coreTemperature: string;
  neuralLoad: string;
  latency: string;
  protocol: string;
  memoryIntegrity: string;
  activeModules: string[];
}

export type AssistantState = 'idle' | 'listening' | 'processing' | 'speaking';
