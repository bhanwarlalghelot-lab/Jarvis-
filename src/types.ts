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
  backgroundNotifications?: boolean;
  keepAwake?: boolean;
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

export interface GoogleTaskList {
  id: string;
  title: string;
  updated?: string;
}

export interface GoogleTask {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string;
  completed?: string;
  updated?: string;
}

export interface GoogleChatSpace {
  name: string;
  displayName?: string;
  type?: string;
  spaceType?: 'SPACE' | 'GROUP_CHAT' | 'DIRECT_MESSAGE' | string;
  singleUserBotDm?: boolean;
  threaded?: boolean;
  spaceDetails?: {
    description?: string;
    guidelines?: string;
  };
  spaceUri?: string;
}

export interface GoogleChatMessage {
  name: string;
  sender?: {
    name?: string;
    displayName?: string;
    type?: string;
  };
  createTime?: string;
  lastUpdateTime?: string;
  text?: string;
  formattedText?: string;
  thread?: {
    name?: string;
  };
  emojiReactionSummaries?: Array<{
    emoji?: {
      unicode?: string;
    };
    reactionCount?: number;
  }>;
}

export interface GoogleChatMember {
  name: string;
  state?: string;
  role?: string;
  member?: {
    name?: string;
    displayName?: string;
    type?: string;
  };
}

export interface GoogleDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  createdTime?: string;
  webViewLink?: string;
  webContentLink?: string;
  iconLink?: string;
  starred?: boolean;
  trashed?: boolean;
  parents?: string[];
  owners?: Array<{
    displayName?: string;
    emailAddress?: string;
  }>;
}

export interface GoogleSheetSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface GoogleSheetTab {
  sheetId: number;
  title: string;
  index?: number;
  rowCount?: number;
  columnCount?: number;
}

export interface GoogleSpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheets: GoogleSheetTab[];
}

export interface InstagramProfile {
  id: string;
  username: string;
  accountType?: string;
  mediaCount?: number;
  profilePictureUrl?: string;
}

export interface InstagramMediaItem {
  id: string;
  caption?: string;
  mediaType: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM' | string;
  mediaUrl?: string;
  thumbnailUrl?: string;
  permalink?: string;
  timestamp?: string;
  likeCount?: number;
  commentsCount?: number;
}
