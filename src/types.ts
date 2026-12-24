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

export type MeetAccessType = 'ACCESS_TYPE_UNSPECIFIED' | 'OPEN' | 'TRUSTED' | 'RESTRICTED';
export type MeetEntryPointAccess = 'ENTRY_POINT_ACCESS_UNSPECIFIED' | 'ALL' | 'CREATOR_APP_ONLY';

export interface MeetSpace {
  name: string;
  meetingUri: string;
  meetingCode: string;
  config?: {
    accessType?: MeetAccessType;
    entryPointAccess?: MeetEntryPointAccess;
  };
  activeConference?: {
    conferenceRecord?: string;
  };
}

export interface MeetConferenceRecord {
  name: string;
  startTime?: string;
  endTime?: string;
  expireTime?: string;
  space?: string;
}

export interface MeetParticipant {
  name: string;
  earliestStartTime?: string;
  latestEndTime?: string;
  signedinUser?: {
    user?: string;
    displayName?: string;
  };
  anonymousUser?: {
    displayName?: string;
  };
  phoneUser?: {
    displayName?: string;
  };
}

export interface GoogleContact {
  resourceName: string;
  displayName: string;
  givenName?: string;
  familyName?: string;
  photoUrl?: string;
  emails: Array<{ value: string; type?: string }>;
  phoneNumbers: Array<{ value: string; type?: string }>;
  organizations: Array<{ name?: string; title?: string }>;
}

