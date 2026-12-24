// J.A.R.V.I.S. V3 Multi-lingual Command Execution Engine
// Parses natural language voice & text instructions in Hindi (हिन्दी), Hinglish, and English,
// executes safe web/browser actions, and handles unsupported native OS hardware actions gracefully.

import { CommandAction } from '../types';

export interface CommandResult {
  isCommand: boolean;
  handledLocally: boolean;
  replyText: string;
  commandAction?: CommandAction;
  triggerAppAction?:
    | 'clearChat'
    | 'openDiagnostics'
    | 'openSettings'
    | 'stopVoice'
    | 'toggleSearch'
    | 'openMeet'
    | 'createMeet'
    | 'openMaps'
    | 'openContacts'
    | 'openTasks'
    | 'createTask'
    | 'openChat'
    | 'openDrive'
    | 'openSheets'
    | 'openInstagram'
    | 'openPlatforms'
    | 'none';
  forceSearchGrounding?: boolean;
  searchQuery?: string;
  mapQuery?: string;
  contactQuery?: string;
  taskTitle?: string;
  driveQuery?: string;
  whatsappMessage?: string;
}

// Normalize text for fuzzy intent detection
function normalize(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[?,.!:;"'।]/g, '')
    .replace(/\s+/g, ' ');
}

export function processJarvisCommand(input: string): CommandResult {
  const norm = normalize(input);
  const rawTrimmed = input.trim();

  // 1. STOP SPEAKING / CHUP HO JAO / MUTE
  if (
    /^(stop speaking|shut up|be quiet|stop voice|mute|silence|stop audio|chup ho jao|bolna band karo|chup raho|awaz band karo|shant ho jao|band karo bolna|chup|ruko|stop)$/i.test(
      norm
    ) ||
    /^(जार्विस चुप|चुप हो जाओ|बोलना बंद करो|आवाज बंद करो|शांत हो जाओ|रुक जाओ|चुप)$/i.test(norm)
  ) {
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Voice transmission silenced, sir.',
      commandAction: {
        type: 'voice_stop',
        label: 'STOP VOICE TRANSMISSION',
        status: 'executed',
        actionDetails: 'Voice synthesis halted immediately.',
      },
      triggerAppAction: 'stopVoice',
    };
  }

  // 2. TIME / WAQT / SAMAY / DATE
  if (
    /^(what time is it|tell me the time|current time|what is the time|time please|time kya hai|time batao|kya time ho raha hai|kitna baje hai|samay kya hua hai|samay batao|waqt batao|kya time hai)$/i.test(
      norm
    ) ||
    /^(समय बताओ|टाइम बताओ|कितना बजा है|क्या समय हुआ है|टाइम क्या है)$/i.test(norm)
  ) {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const dateStr = now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
    const isHindi = /(samay|waqt|batao|kitna|समय|टाइम)/i.test(norm);

    const reply = isHindi
      ? `सर, अभी का समय ${timeStr} है (${dateStr})। सभी सिस्टम सामान्य रूप से चल रहे हैं।`
      : `The current time is ${timeStr} on ${dateStr}, sir. All systems synchronized.`;

    return {
      isCommand: true,
      handledLocally: true,
      replyText: reply,
      commandAction: {
        type: 'get_time',
        label: 'SYSTEM CLOCK SYNC',
        status: 'executed',
        actionDetails: `${timeStr} • ${dateStr}`,
      },
      triggerAppAction: 'none',
    };
  }

  if (
    /^(today's date|what is today's date|what date is it|what day is today|aaj kaun si date hai|aaj kaun si tarikh hai|aaj ki tarikh|aaj kaun sa din hai|tarikh batao|date batao)$/i.test(
      norm
    ) ||
    /^(आज की तारीख क्या है|तारीख बताओ|आज कौन सा दिन है|आज क्या तारीख है)$/i.test(norm)
  ) {
    const now = new Date();
    const dateStr = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    const isHindi = /(tarikh|aaj|din|तारीख|दिन)/i.test(norm);

    const reply = isHindi
      ? `सर, आज ${dateStr} है।`
      : `Today is ${dateStr}, sir.`;

    return {
      isCommand: true,
      handledLocally: true,
      replyText: reply,
      commandAction: {
        type: 'get_date',
        label: 'CALENDAR SYNC',
        status: 'executed',
        actionDetails: dateStr,
      },
      triggerAppAction: 'none',
    };
  }

  // 3. WEATHER / MAUSAM
  if (
    /^(weather batao|aaj ka mausam|mausam kaisa hai|mausam ki jankari|aaj barish hogi kya|what is the weather|what's the weather|current weather|tell me the weather|weather report|how is the weather|weather report batao)$/i.test(
      norm
    ) ||
    /^(मौसम बताओ|आज का मौसम|मौसम कैसा है|मौसम की जानकारी|आज बारिश होगी क्या)$/i.test(norm)
  ) {
    const weatherUrl = 'https://www.google.com/search?q=weather+today';
    tryOpenUrl(weatherUrl);

    const isHindi = /(mausam|batao|kaisa|barish|मौसम)/i.test(norm);
    const reply = isHindi
      ? 'सर, मैं आपके क्षेत्र के मौसम का लाइव टेलीमेट्री डेटा और Google Weather रिपोर्ट खोल रहा हूँ।'
      : 'Accessing meteorological telemetry, sir. Opening current weather radars for your location.';

    return {
      isCommand: true,
      handledLocally: true,
      replyText: reply,
      commandAction: {
        type: 'open_weather',
        label: 'OPEN WEATHER RADAR',
        status: 'executed',
        url: weatherUrl,
        actionDetails: 'Opened Google Weather telemetry link.',
      },
      triggerAppAction: 'none',
    };
  }

  // 4. GOOGLE SEARCH & LIVE WEB TELEMETRY ("Google par search karo...", "Search on Google...", "Google pe <query> search karo...")
  // Case A: Exact phrase without specific query (e.g. "Google par search karo", "Search on google", "गूगल पर सर्च करो")
  if (
    /^(google (?:par|pe|me|per|mein) search karo|google search karo|search on google|search google|search karo google par|गूगल पर सर्च करो|गूगल पे सर्च करो|गूगल सर्च करो)$/i.test(
      norm
    )
  ) {
    const isHindi = /(karo|par|pe|गूगल)/i.test(norm);
    const reply = isHindi
      ? 'सर, आप क्या सर्च करना चाहते हैं? कृपया अपना विषय या प्रश्न बताएं।'
      : 'Sir, what would you like me to search for? Please state your query.';

    return {
      isCommand: true,
      handledLocally: true,
      replyText: reply,
      commandAction: {
        type: 'google_search',
        label: 'WEB SEARCH READY',
        status: 'info',
        actionDetails: 'Awaiting query from user for live web grounding.',
      },
      triggerAppAction: 'none',
    };
  }

  // Case B: "Google par <query> search karo" or "Google pe <query> search karo"
  const middleQueryMatch =
    norm.match(/^google (?:par|pe|me|per|mein) (.+) (?:search karo|search kijiye|dhoondo|khojo)$/i) ||
    input.match(/^गूगल (?:पर|पे) (.+) (?:सर्च करो|खोजो)$/i);

  // Case C: "Google par search karo <query>", "Search on Google <query>", "Search for <query>", "Search karo <query>"
  const prefixQueryMatch =
    norm.match(/^(?:google (?:par|pe|me|per|mein) search (?:karo|kijiye|kar do)|google search (?:karo|kijiye)?|search (?:on )?google (?:for )?|search karo google par|search for|search karo|dhoondo|khojo)\s*(.+)/i) ||
    input.match(/^(?:गूगल पर सर्च करो|गूगल पे सर्च करो|गूगल सर्च करो|सर्च करो|ढूंढो|खोजो)\s*(.+)/i);

  const matchedQuery = (middleQueryMatch && middleQueryMatch[1]) || (prefixQueryMatch && prefixQueryMatch[1]);

  if (matchedQuery) {
    const query = matchedQuery.trim();
    if (query) {
      // Do NOT open Google or Chrome! Pass query directly to Gemini with search grounding
      return {
        isCommand: false,
        handledLocally: false,
        replyText: '',
        forceSearchGrounding: true,
        searchQuery: query,
        triggerAppAction: 'none',
      };
    }
  }

  // 5. OPEN GOOGLE ("Google kholo", "Open Google")
  if (
    /^(google kholo|open google|google open karo|google chalao|google site kholo|start google)$/i.test(norm) ||
    /^(गूगल खोलो|गूगल ओपन करो|गूगल चलाओ)$/i.test(norm)
  ) {
    const url = 'https://www.google.com';
    tryOpenUrl(url);

    const isHindi = /(kholo|chalao|खोलो)/i.test(norm);
    const reply = isHindi ? 'सर, Google होमपेज खोला जा रहा है।' : 'Opening Google portal, sir.';

    return {
      isCommand: true,
      handledLocally: true,
      replyText: reply,
      commandAction: {
        type: 'open_url',
        label: 'OPEN GOOGLE',
        status: 'executed',
        url,
        actionDetails: 'Navigated to google.com',
      },
      triggerAppAction: 'none',
    };
  }

  // 5b. SPOTIFY ACTIONS (must run BEFORE generic YouTube "play ..." matcher!)
  // Handles typos like "spfoty", "spotfy", "spotifi" and phrases like "open spfoty and play chill music"
  const spotifyWord = '(?:spotify|spfoty|spotfy|spotifi|spoty|spoti)';
  const spotifyPlayMatch =
    norm.match(new RegExp(`^(?:open\\s+)?${spotifyWord}(?:\\s+(?:and|par|pe|per|me|mein))?\\s+(?:play|search(?:\\s+for)?|chalao|bajao|lagao|sunao)\\s+(.+)$`, 'i')) ||
    norm.match(new RegExp(`^(?:play|search(?:\\s+for)?)\\s+(.+?)\\s+(?:on|in)\\s+${spotifyWord}$`, 'i')) ||
    norm.match(new RegExp(`^${spotifyWord}\\s+(?:par|pe|per|me|mein)\\s+(.+?)\\s+(?:chalao|bajao|lagao|play\\s+karo|search\\s+karo)$`, 'i')) ||
    input.match(/(?:स्पॉटिफाई|स्पॉटीफाई)\s*(?:पर|पे)\s*(.+?)\s*(?:चलाओ|बजाओ|सर्च करो)$/i);

  if (spotifyPlayMatch && spotifyPlayMatch[1]) {
    const query = spotifyPlayMatch[1].trim();
    const spotifySearchUrl = `https://open.spotify.com/search/${encodeURIComponent(query)}`;
    tryOpenUrl(spotifySearchUrl);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: `Chalo dost, Spotify par "${query}" khol diya hai! Enjoy karo.`,
      commandAction: {
        type: 'spotify_search',
        label: `SPOTIFY: "${query.slice(0, 24)}${query.length > 24 ? '...' : ''}"`,
        status: 'executed',
        url: spotifySearchUrl,
        actionDetails: `Spotify search opened for "${query}"`,
      },
      triggerAppAction: 'none',
    };
  }

  if (
    new RegExp(`^(?:open|start|launch)?\\s*${spotifyWord}(?:\\s+(?:kholo|khiolo|khlo|khol|open\\s+karo|chalao))?$`, 'i').test(norm) ||
    /^(स्पॉटिफाई खोलो|स्पॉटीफाई खोलो)$/i.test(norm)
  ) {
    const url = 'https://open.spotify.com';
    tryOpenUrl(url);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Spotify khol diya hai dost! Badhiya gaane suno.',
      commandAction: {
        type: 'open_url',
        label: 'OPEN SPOTIFY',
        status: 'executed',
        url,
        actionDetails: 'Opened open.spotify.com',
      },
      triggerAppAction: 'none',
    };
  }

  // 6. YOUTUBE ACTIONS ("YouTube kholo", "YouTube par search karo...", "YouTube par gaana chalao...")
  let youtubeQuery = '';
  
  // A) Prefix search (e.g. "open youtube and search comedy video")
  const ytSearchPrefix = norm.match(/(?:open youtube and search(?: for)?|search youtube for|search on youtube|youtube (?:par|pe|me|mein|per)(?:\s+jakar)? search(?: karo)?)\s+(.+)/i) ||
                         input.match(/(?:यूट्यूब (?:पर|पे)(?:\s+जाकर)? (?:सर्च करो|खोजो))\s*(.+)/i);
  
  if (ytSearchPrefix && ytSearchPrefix[1]) {
    youtubeQuery = ytSearchPrefix[1];
  } else {
    // B) Suffix play (e.g. "YouTube per Ek badhiya Sa gana chala do")
    const ytSuffix = norm.match(/(?:youtube (?:par|pe|per|me|mein)\s*)*(.*?)\s*(?:ko )?(?:gaana chala do|gana chala do|gaana chalao|gana chalao|video chalao|play karo|chalao|bajao|lagao)(?:\s+youtube par)?$/i) ||
                     input.match(/(?:यूट्यूब (?:पर|पे)\s*)*(.*?)\s*(?:गाना चला दो|गाना चलाओ|वीडियो चलाओ)$/i);
    
    if (ytSuffix && ytSuffix[1]) {
      // Remove any lingering "youtube per " from the captured group
      youtubeQuery = ytSuffix[1].replace(/youtube (?:par|pe|per|me|mein)\s*/ig, '').trim();
    } else {
      // C) Prefix play (e.g. "play diljit dosanjh songs")
      const ytPlayPrefix = norm.match(/(?:play(?: on youtube)?|youtube (?:par|pe|me|mein|per)(?:\s+jakar)?(?: play)?|gaana bajao|gaana chalao|gana chalao)\s+(.+)/i) ||
                           input.match(/(?:गाना चलाओ)\s*(.+)/i);
      if (ytPlayPrefix && ytPlayPrefix[1]) {
        youtubeQuery = ytPlayPrefix[1];
      }
    }
  }

  if (youtubeQuery) {
    const query = youtubeQuery.trim();
    // Ignore generic command if it matches "youtube kholo" exactly
    if (!/^(youtube kholo|open youtube|youtube open karo|youtube chalao|start youtube|launch youtube)$/i.test(query)) {
      const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
      tryOpenUrl(ytSearchUrl);

      const isHindi = /(karo|chalao|bajao|do|यूट्यूब|गाना)/i.test(norm);
      const reply = isHindi
        ? `Chalo dost, YouTube par "${query}" chala raha hoon!`
        : `Opening YouTube for "${query}" — enjoy, my friend!`;

      return {
        isCommand: true,
        handledLocally: true,
        replyText: reply,
        commandAction: {
          type: 'youtube_search',
          label: `YOUTUBE: "${query.slice(0, 25)}${query.length > 25 ? '...' : ''}"`,
          status: 'executed',
          url: ytSearchUrl,
          actionDetails: `YouTube search executed for "${query}"`,
        },
        triggerAppAction: 'none',
      };
    }
  }

  if (
    /^(?:youtube|youtbe|utube) (?:kholo|khiolo|khlo|khol|open karo|chalao)|^(?:open|start|launch) (?:youtube|youtbe|utube)$/i.test(norm) ||
    /^(यूट्यूब खोलो|यूट्यूब ओपन करो|यूट्यूब चलाओ)$/i.test(norm)
  ) {
    const url = 'https://www.youtube.com';
    tryOpenUrl(url);

    const isHindi = /(kholo|khiolo|khlo|khol|chalao|खोलो)/i.test(norm);
    const reply = isHindi ? 'Chalo, YouTube khol diya hai!' : 'Opening YouTube for you, my friend!';

    return {
      isCommand: true,
      handledLocally: true,
      replyText: reply,
      commandAction: {
        type: 'open_url',
        label: 'OPEN YOUTUBE',
        status: 'executed',
        url,
        actionDetails: 'Navigated to youtube.com',
      },
      triggerAppAction: 'none',
    };
  }

  // 6b. GOOGLE MEET ("Create a Google Meet", "Open Google Meet", "Google Meet banao")
  if (
    /^(create google meet|create a google meet|create meet|new meeting|start a meet|start google meet|google meet banao|naya meet banao|naya google meet banao|meeting link banao|meet link banao)$/i.test(
      norm
    ) ||
    /^(गूगल मीट बनाओ|नया मीट बनाओ|मीटिंग लिंक बनाओ)$/i.test(norm)
  ) {
    const isHindi = /(banao|naya|बनाओ|नया)/i.test(norm);
    const reply = isHindi
      ? 'सर, नया Google Meet स्पेस तैयार किया जा रहा है।'
      : 'Initializing a new Google Meet space for you, sir.';

    return {
      isCommand: true,
      handledLocally: true,
      replyText: reply,
      commandAction: {
        type: 'create_meet',
        label: 'CREATE GOOGLE MEET',
        status: 'info',
        actionDetails: 'Requesting Google Meet API to provision a meeting space.',
      },
      triggerAppAction: 'createMeet',
    };
  }

  if (
    /^(open google meet|google meet kholo|meet kholo|show my meetings|conference records dikhao|meetings dikhao|google meet open karo)$/i.test(
      norm
    ) ||
    /^(गूगल मीट खोलो|मीट खोलो|मीटिंग दिखाओ)$/i.test(norm)
  ) {
    const isHindi = /(kholo|dikhao|खोलो|दिखाओ)/i.test(norm);
    const reply = isHindi
      ? 'सर, Google Meet कमांड पैनल खोला जा रहा है।'
      : 'Opening Google Meet command panel, sir.';

    return {
      isCommand: true,
      handledLocally: true,
      replyText: reply,
      commandAction: {
        type: 'open_meet',
        label: 'OPEN GOOGLE MEET HUD',
        status: 'executed',
        actionDetails: 'Opened Google Meet panel.',
      },
      triggerAppAction: 'openMeet',
    };
  }

  // 6c. GOOGLE CONTACTS ("Open Contacts", "Find contact Rahul", "Rahul ka number batao")
  const contactSearchMatch =
    norm.match(/(?:find contact|search contact(?:s)?(?: for)?|contact dhoondo|contact khojo|look up contact)\s+(.+)/i) ||
    norm.match(/^(.+?)\s+(?:ka (?:phone |mobile )?number batao|ka contact batao|ka email batao)$/i) ||
    input.match(/(?:कॉन्टैक्ट ढूंढो|कॉन्टैक्ट खोजो)\s+(.+)/i);

  if (contactSearchMatch && contactSearchMatch[1]) {
    const query = contactSearchMatch[1].trim();
    const isHindi = /(dhoondo|khojo|batao|कॉन्टैक्ट)/i.test(norm);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: isHindi
        ? `सर, Google Contacts में "${query}" खोजा जा रहा है।`
        : `Searching Google Contacts for "${query}", sir.`,
      commandAction: {
        type: 'open_contacts',
        label: `CONTACTS: "${query.slice(0, 22)}"`,
        status: 'executed',
        actionDetails: `Opened Google Contacts directory searching "${query}".`,
      },
      triggerAppAction: 'openContacts',
      contactQuery: query,
    };
  }

  if (
    /^(open contacts|contacts kholo|google contacts|open google contacts|show contacts|show my contacts|mere contacts dikhao|contacts dikhao)$/i.test(
      norm
    ) ||
    /^(कॉन्टैक्ट्स खोलो|मेरे कॉन्टैक्ट्स दिखाओ|कॉन्टैक्ट दिखाओ)$/i.test(norm)
  ) {
    const isHindi = /(kholo|dikhao|कॉन्टैक्ट)/i.test(norm);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: isHindi
        ? 'सर, Google Contacts डायरेक्टरी खोली जा रही है।'
        : 'Opening Google Contacts directory, sir.',
      commandAction: {
        type: 'open_contacts',
        label: 'OPEN GOOGLE CONTACTS',
        status: 'executed',
        actionDetails: 'Opened Google Contacts directory HUD.',
      },
      triggerAppAction: 'openContacts',
      contactQuery: '',
    };
  }

  // 6d. GOOGLE TASKS ("Open Google Tasks", "Add task Buy milk", "Tasks kholo")
  const createTaskMatch =
    norm.match(/(?:add task|create task|new task|task add karo|naya task(?: banao)?|add to do|remind me to)\s+(.+)/i) ||
    input.match(/(?:नया टास्क|टास्क जोड़ो)\s+(.+)/i);

  if (createTaskMatch && createTaskMatch[1]) {
    const taskTitle = createTaskMatch[1].trim();
    const isHindi = /(karo|naya|banao|टास्क)/i.test(norm);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: isHindi
        ? `सर, Google Tasks में "${taskTitle}" जोड़ा जा रहा है।`
        : `Adding "${taskTitle}" to Google Tasks, sir.`,
      commandAction: {
        type: 'create_task',
        label: `TASK: "${taskTitle.slice(0, 24)}"`,
        status: 'info',
        actionDetails: `Creating task "${taskTitle}" in Google Tasks.`,
      },
      triggerAppAction: 'createTask',
      taskTitle,
    };
  }

  if (
    /^(open tasks|open google tasks|tasks kholo|google tasks|google tasks kholo|show my tasks|show tasks|to do list kholo|mere tasks dikhao|tasks dikhao)$/i.test(
      norm
    ) ||
    /^(टास्क खोलो|गूगल टास्क खोलो|मेरे टास्क दिखाओ)$/i.test(norm)
  ) {
    const isHindi = /(kholo|dikhao|टास्क)/i.test(norm);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: isHindi
        ? 'सर, Google Tasks कमांड पैनल खोला जा रहा है।'
        : 'Opening Google Tasks command panel, sir.',
      commandAction: {
        type: 'open_tasks',
        label: 'OPEN GOOGLE TASKS',
        status: 'executed',
        actionDetails: 'Opened Google Tasks panel.',
      },
      triggerAppAction: 'openTasks',
    };
  }

  // 6e. GOOGLE CHAT ("Open Google Chat", "Google Chat kholo", "Chat spaces dikhao")
  if (
    /^(open google chat|google chat|google chat kholo|gchat kholo|open chat spaces|chat spaces dikhao|show chat spaces|show my chat spaces)$/i.test(
      norm
    ) ||
    /^(गूगल चैट खोलो|चैट स्पेस दिखाओ)$/i.test(norm)
  ) {
    const isHindi = /(kholo|dikhao|गूगल चैट|चैट)/i.test(norm);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: isHindi
        ? 'सर, Google Chat कमांड पैनल खोला जा रहा है।'
        : 'Opening Google Chat command panel, sir.',
      commandAction: {
        type: 'open_chat',
        label: 'OPEN GOOGLE CHAT',
        status: 'executed',
        actionDetails: 'Opened Google Chat spaces & messaging panel.',
      },
      triggerAppAction: 'openChat',
    };
  }

  // 6f. GOOGLE DRIVE ("Open Google Drive", "Drive kholo", "Search Drive for...")
  const driveSearchMatch =
    norm.match(/(?:search drive(?: for)?|find in drive|drive (?:par|pe|me) (?:dhoondo|khojo|search karo))\s+(.+)/i) ||
    input.match(/(?:ड्राइव पर खोजो|ड्राइव में ढूंढो)\s+(.+)/i);

  if (driveSearchMatch && driveSearchMatch[1]) {
    const query = driveSearchMatch[1].trim();
    const isHindi = /(dhoondo|khojo|karo|ड्राइव)/i.test(norm);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: isHindi
        ? `सर, Google Drive में "${query}" खोजा जा रहा है।`
        : `Searching Google Drive for "${query}", sir.`,
      commandAction: {
        type: 'open_drive',
        label: `DRIVE: "${query.slice(0, 22)}"`,
        status: 'executed',
        actionDetails: `Opened Google Drive searching "${query}".`,
      },
      triggerAppAction: 'openDrive',
      driveQuery: query,
    };
  }

  if (
    /^(open google drive|google drive|google drive kholo|drive kholo|open drive|show my drive files|drive files dikhao|show drive files)$/i.test(
      norm
    ) ||
    /^(गूगल ड्राइव खोलो|ड्राइव खोलो|मेरी ड्राइव फाइल दिखाओ)$/i.test(norm)
  ) {
    const isHindi = /(kholo|dikhao|ड्राइव)/i.test(norm);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: isHindi
        ? 'सर, Google Drive कमांड पैनल खोला जा रहा है।'
        : 'Opening Google Drive vault panel, sir.',
      commandAction: {
        type: 'open_drive',
        label: 'OPEN GOOGLE DRIVE',
        status: 'executed',
        actionDetails: 'Opened Google Drive vault HUD.',
      },
      triggerAppAction: 'openDrive',
      driveQuery: '',
    };
  }

  // 6g. GOOGLE SHEETS ("Open Google Sheets", "Sheets kholo", "Spreadsheets dikhao")
  if (
    /^(open google sheets|google sheets|google sheets kholo|sheets kholo|open sheets|open spreadsheet|spreadsheets dikhao|show my spreadsheets|show sheets)$/i.test(
      norm
    ) ||
    /^(गूगल शीट्स खोलो|शीट्स खोलो|स्प्रेडशीट दिखाओ)$/i.test(norm)
  ) {
    const isHindi = /(kholo|dikhao|शीट्स|स्प्रेडशीट)/i.test(norm);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: isHindi
        ? 'सर, Google Sheets कमांड पैनल खोला जा रहा है।'
        : 'Opening Google Sheets matrix panel, sir.',
      commandAction: {
        type: 'open_sheets',
        label: 'OPEN GOOGLE SHEETS',
        status: 'executed',
        actionDetails: 'Opened Google Sheets matrix HUD.',
      },
      triggerAppAction: 'openSheets',
    };
  }

  // 6h. INSTAGRAM ("Open Instagram", "Instagram kholo", "Show my Instagram")
  if (
    /^(open instagram|instagram|instagram kholo|insta kholo|open insta|instagram open karo|show my instagram|instagram dikhao|show instagram|launch instagram|my instagram feed|instagram feed dikhao)$/i.test(
      norm
    ) ||
    /^(इंस्टाग्राम खोलो|इंस्टा खोलो|मेरा इंस्टाग्राम दिखाओ|इंस्टाग्राम दिखाओ)$/i.test(norm)
  ) {
    const isHindi = /(kholo|dikhao|इंस्टा|इंस्टाग्राम)/i.test(norm);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: isHindi
        ? 'सर, Instagram पैनल खोला जा रहा है।'
        : 'Opening your Instagram uplink panel, sir.',
      commandAction: {
        type: 'open_instagram',
        label: 'OPEN INSTAGRAM',
        status: 'executed',
        actionDetails: 'Opened Instagram profile & media panel.',
      },
      triggerAppAction: 'openInstagram',
    };
  }

  // 6i. MOBILE PLATFORMS HUB, WHATSAPP, FACEBOOK, TELEGRAM, ETC.
  const waMsgMatch =
    norm.match(/^(?:whatsapp (?:par|pe|me) message (?:bhejo|karo)|send whatsapp(?: message)?|whatsapp message)\s+(.+)/i) ||
    input.match(/^(?:वाट्सएप पर मैसेज भेजो|व्हाट्सएप मैसेज भेजो)\s+(.+)/i);

  if (waMsgMatch && waMsgMatch[1]) {
    const msg = waMsgMatch[1].trim();
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Maine WhatsApp message ready kar diya hai! Hub se contact chun kar bas Send daba dena.',
      commandAction: {
        type: 'open_platforms',
        label: 'WHATSAPP COMPOSER READY',
        status: 'executed',
        actionDetails: `Pre-filled WhatsApp message draft: "${msg.slice(0, 40)}"`,
      },
      triggerAppAction: 'openPlatforms',
      whatsappMessage: msg,
    };
  }

  if (
    /^(?:open|start|launch)?\s*(?:whatsapp|watsapp|whatapp|whtsapp|whastapp|wa)(?:\s+(?:kholo|khiolo|khlo|khol|open\s+karo|chalao))?$/i.test(norm) ||
    /^(वाट्सएप खोलो|व्हाट्सएप खोलो)$/i.test(norm)
  ) {
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'WhatsApp quick panel khol diya hai dost! Number ya message daal kar seedhe WhatsApp khol sakte ho.',
      commandAction: {
        type: 'open_platforms',
        label: 'OPEN WHATSAPP HUB',
        status: 'executed',
        url: 'https://web.whatsapp.com',
        actionDetails: 'Opened Platforms Hub with WhatsApp launcher.',
      },
      triggerAppAction: 'openPlatforms',
    };
  }

  if (
    /^(?:open|start|launch)?\s*(?:facebook|facbook|fb)(?:\s+(?:kholo|khiolo|khlo|khol|open\s+karo|chalao))?$/i.test(norm) ||
    /^(फेसबुक खोलो|एफबी खोलो)$/i.test(norm)
  ) {
    const url = 'https://www.facebook.com';
    tryOpenUrl(url);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Chalo, Facebook khol diya hai!',
      commandAction: {
        type: 'open_url',
        label: 'OPEN FACEBOOK',
        status: 'executed',
        url,
        actionDetails: 'Opened facebook.com',
      },
      triggerAppAction: 'none',
    };
  }

  if (/^(open messenger|messenger|messenger kholo|fb messenger kholo)$/i.test(norm)) {
    const url = 'https://www.messenger.com';
    tryOpenUrl(url);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Messenger khol diya hai!',
      commandAction: {
        type: 'open_url',
        label: 'OPEN MESSENGER',
        status: 'executed',
        url,
        actionDetails: 'Opened messenger.com',
      },
      triggerAppAction: 'none',
    };
  }

  if (/^(open telegram|telegram|telegram kholo|open tg)$/i.test(norm)) {
    const url = 'https://web.telegram.org';
    tryOpenUrl(url);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Telegram khol diya hai!',
      commandAction: {
        type: 'open_url',
        label: 'OPEN TELEGRAM',
        status: 'executed',
        url,
        actionDetails: 'Opened web.telegram.org',
      },
      triggerAppAction: 'none',
    };
  }

  if (/^(open linkedin|linkedin|linkedin kholo)$/i.test(norm)) {
    const url = 'https://www.linkedin.com';
    tryOpenUrl(url);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'LinkedIn khol diya hai!',
      commandAction: {
        type: 'open_url',
        label: 'OPEN LINKEDIN',
        status: 'executed',
        url,
        actionDetails: 'Opened linkedin.com',
      },
      triggerAppAction: 'none',
    };
  }

  if (/^(open snapchat|snapchat|snapchat kholo|snap kholo)$/i.test(norm)) {
    const url = 'https://web.snapchat.com';
    tryOpenUrl(url);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Snapchat khol diya hai!',
      commandAction: {
        type: 'open_url',
        label: 'OPEN SNAPCHAT',
        status: 'executed',
        url,
        actionDetails: 'Opened web.snapchat.com',
      },
      triggerAppAction: 'none',
    };
  }

  if (/^(open spotify|spotify|spotify kholo)$/i.test(norm)) {
    const url = 'https://open.spotify.com';
    tryOpenUrl(url);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Spotify khol diya hai! Badhiya gaane suno.',
      commandAction: {
        type: 'open_url',
        label: 'OPEN SPOTIFY',
        status: 'executed',
        url,
        actionDetails: 'Opened open.spotify.com',
      },
      triggerAppAction: 'none',
    };
  }

  if (/^(open gmail|gmail|gmail kholo|open email|email kholo|mail kholo)$/i.test(norm)) {
    const url = 'https://mail.google.com';
    tryOpenUrl(url);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Gmail khol diya hai!',
      commandAction: {
        type: 'open_url',
        label: 'OPEN GMAIL',
        status: 'executed',
        url,
        actionDetails: 'Opened mail.google.com',
      },
      triggerAppAction: 'none',
    };
  }

  if (
    /^(open apps|apps kholo|all apps|platforms|platforms dikhao|open platforms|social hub|apps hub|mere apps dikhao|mobile apps)$/i.test(
      norm
    ) ||
    /^(ऐप्स खोलो|सारे ऐप्स दिखाओ|प्लेटफॉर्म खोलो)$/i.test(norm)
  ) {
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Ye lo dost, tumhare saare connected tools aur social apps ek jagah khol diye!',
      commandAction: {
        type: 'open_platforms',
        label: 'OPEN PLATFORMS HUB',
        status: 'executed',
        actionDetails: 'Opened Mobile Platforms & Apps Hub.',
      },
      triggerAppAction: 'openPlatforms',
    };
  }

  // 7. GOOGLE MAPS / LOCATION / NAVIGATION ("Maps kholo", "Location dikhao")
  const mapsSearchMatch =
    norm.match(/(?:maps (?:par|pe|me) (?:dhoondo|dekho)|navigate to|directions to|rasta dikhao|route to)\s*(.+)/i) ||
    input.match(/(?:मैप्स पर रास्ता दिखाओ|दिशा दिखाओ|रास्ता दिखाओ)\s*(.+)/i);

  if (mapsSearchMatch && mapsSearchMatch[1]) {
    const place = mapsSearchMatch[1].trim();
    const isHindi = /(dhoondo|dekho|rasta|मैप्स|दिशा|रास्ता)/i.test(norm);

    return {
      isCommand: true,
      handledLocally: true,
      replyText: isHindi
        ? `सर, "${place}" के लिए Google Maps HUD खोला जा रहा है।`
        : `Opening Google Maps HUD for "${place}", sir.`,
      commandAction: {
        type: 'open_maps',
        label: `MAPS: "${place.slice(0, 25)}"`,
        status: 'executed',
        actionDetails: `Opened interactive Google Maps HUD searching "${place}".`,
      },
      triggerAppAction: 'openMaps',
      mapQuery: place,
    };
  }

  if (
    /^(maps kholo|open maps|google maps kholo|maps open karo|open google maps|location dikhao|kahan hoon main|open navigation)$/i.test(
      norm
    ) ||
    /^(मैप्स खोलो|गूगल मैप्स खोलो|लोकेशन दिखाओ|नक्शा खोलो)$/i.test(norm)
  ) {
    const isHindi = /(kholo|dikhao|खोलो|दिखाओ)/i.test(norm);
    const reply = isHindi
      ? 'सर, Google Maps उपग्रह नेविगेशन HUD खोला जा रहा है।'
      : 'Initializing interactive Google Maps satellite HUD, sir.';

    return {
      isCommand: true,
      handledLocally: true,
      replyText: reply,
      commandAction: {
        type: 'open_maps',
        label: 'OPEN GOOGLE MAPS HUD',
        status: 'executed',
        actionDetails: 'Launched interactive Google Maps HUD.',
      },
      triggerAppAction: 'openMaps',
      mapQuery: '',
    };
  }

  // 8. WIKIPEDIA ("Wikipedia kholo", "Wikipedia par search karo...")
  const wikiMatch =
    norm.match(/(?:wikipedia (?:par|pe) search karo|search wikipedia for)\s*(.+)/i) ||
    norm.match(/^(?:wikipedia kholo|open wikipedia|wikipedia open karo)$/i);

  if (wikiMatch) {
    const query = wikiMatch[1]?.trim();
    const wikiUrl = query
      ? `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(query)}`
      : 'https://www.wikipedia.org';
    tryOpenUrl(wikiUrl);

    return {
      isCommand: true,
      handledLocally: true,
      replyText: query
        ? `Accessing Wikipedia knowledge archives for "${query}", sir.`
        : 'Accessing Wikipedia global knowledge banks, sir.',
      commandAction: {
        type: 'open_url',
        label: query ? `WIKI: "${query.slice(0, 25)}"` : 'OPEN WIKIPEDIA',
        status: 'executed',
        url: wikiUrl,
        actionDetails: 'Opened Wikipedia archive link.',
      },
      triggerAppAction: 'none',
    };
  }

  // 9. GITHUB / TWITTER / NEWS
  if (/^(github kholo|open github|github open karo)$/i.test(norm)) {
    const url = 'https://github.com';
    tryOpenUrl(url);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Accessing GitHub repositories, sir.',
      commandAction: {
        type: 'open_url',
        label: 'OPEN GITHUB',
        status: 'executed',
        url,
        actionDetails: 'Navigated to github.com',
      },
      triggerAppAction: 'none',
    };
  }

  if (/^(twitter kholo|open twitter|open x|x kholo|x open karo)$/i.test(norm)) {
    const url = 'https://x.com';
    tryOpenUrl(url);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Opening X (Twitter) real-time feed, sir.',
      commandAction: {
        type: 'open_url',
        label: 'OPEN X (TWITTER)',
        status: 'executed',
        url,
        actionDetails: 'Navigated to x.com',
      },
      triggerAppAction: 'none',
    };
  }

  if (/^(news kholo|open news|aaj ki khabar|google news kholo|latest news dikhao)$/i.test(norm)) {
    const url = 'https://news.google.com';
    tryOpenUrl(url);
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Connecting to global news broadcasts, sir.',
      commandAction: {
        type: 'open_url',
        label: 'OPEN GOOGLE NEWS',
        status: 'executed',
        url,
        actionDetails: 'Navigated to news.google.com',
      },
      triggerAppAction: 'none',
    };
  }

  // 10. IN-APP ACTIONS: Clear Chat, Diagnostics, Settings
  if (
    /^(clear chat|chat saaf karo|clear screen|purge memory|reset chat|delete chat|chat clear karo|screen saaf karo)$/i.test(
      norm
    ) ||
    /^(चैट साफ करो|स्क्रीन साफ करो|मेमोरी रीसेट करो)$/i.test(norm)
  ) {
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Communication logs purged. Memory caches refreshed, sir.',
      commandAction: {
        type: 'app_clear',
        label: 'CLEAR CHAT MEMORY',
        status: 'executed',
        actionDetails: 'Purged session message history.',
      },
      triggerAppAction: 'clearChat',
    };
  }

  if (
    /^(diagnostics kholo|run diagnostics|open diagnostics|status dikhao|system status|telemetry kholo|telemetry dikhao)$/i.test(
      norm
    )
  ) {
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Engaging real-time telemetry diagnostics HUD, sir. All subsystems operational.',
      commandAction: {
        type: 'app_diagnostics',
        label: 'OPEN DIAGNOSTICS HUD',
        status: 'executed',
        actionDetails: 'Toggled system diagnostics drawer.',
      },
      triggerAppAction: 'openDiagnostics',
    };
  }

  if (/^(settings kholo|open settings|voice settings kholo|settings open karo)$/i.test(norm)) {
    return {
      isCommand: true,
      handledLocally: true,
      replyText: 'Opening J.A.R.V.I.S. neural configuration and voice synthesizer panel, sir.',
      commandAction: {
        type: 'app_settings',
        label: 'OPEN SETTINGS PANEL',
        status: 'executed',
        actionDetails: 'Launched system settings modal.',
      },
      triggerAppAction: 'openSettings',
    };
  }

  // 11. UNSUPPORTED NATIVE ANDROID SYSTEM HARDWARE ACTIONS
  // (e.g. Bluetooth, Flashlight/Torch, Native Phone Dialer, SMS, Airplane Mode, OS Settings, Volume hardware)
  const isHardwareCommand =
    /(?:bluetooth (?:on|off|chalao|band)|turn (?:on|off) bluetooth|torch (?:jalao|on|off|band)|flashlight (?:on|off|jalao|chalao|band)|turn (?:on|off) flashlight|call (?:karo|lagao|milao)|phone (?:milao|lagao|karo)|make a (?:phone )?call|send (?:a )?(?:sms|text message|whatsapp)|whatsapp (?:message|pe message|bhejo)|airplane mode|flight mode|wifi (?:band|on|off)|phone (?:lock|restart|switch off)|system settings (?:kholo|badlo)|brightness (?:badhao|kam karo)|install app)/i.test(
      norm
    ) ||
    /(?:ब्लूटूथ ऑन|ब्लूटूथ बंद|टॉर्च जलाओ|फ्लैशलाइट ऑन|कॉल करो|फोन मिलाओ|मैसेज भेजो|वाट्सएप मैसेज|वाईफाई बंद|फ़ोन रीस्टार्ट)/i.test(
      norm
    );

  if (isHardwareCommand) {
    const isHindi = /(karo|lagao|jalao|band|milao|bhejo|ब्लूटूथ|टॉर्च|कॉल|मैसेज|फोन)/i.test(norm);
    const reply = isHindi
      ? 'माफ़ कीजिए सर, वेब ब्राउज़र सुरक्षा सैंडबॉक्स (Browser Sandbox Permissions) के कारण मैं आपके फ़ोन के हार्डवेयर (जैसे Bluetooth, Flashlight, Phone Calls, या System Settings) को सीधे नियंत्रित नहीं कर सकता। हालांकि, मैं Google Search, YouTube, Maps, Mausam और वेब क्रियाएँ तुरंत निष्पादित कर सकता हूँ।'
      : 'I apologize, sir. Standard web browser security sandbox policies prevent web applications from directly manipulating native phone hardware (such as Bluetooth, Flashlight/Torch, cellular phone dialing, or OS-level settings). However, I can execute web searches, stream media, pull satellite weather, and navigate online databanks.';

    return {
      isCommand: true,
      handledLocally: true,
      replyText: reply,
      commandAction: {
        type: 'unsupported_hardware',
        label: 'UNSUPPORTED PHONE HARDWARE ACTION',
        status: 'unsupported',
        actionDetails: 'Browser sandbox restrictions prevent direct native Android OS hardware control.',
      },
      triggerAppAction: 'none',
    };
  }

  // Not a specific local command; route to Gemini with full AI comprehension
  return {
    isCommand: false,
    handledLocally: false,
    replyText: '',
    triggerAppAction: 'none',
  };
}

// Safely attempts to open URL in new tab / window
function tryOpenUrl(url: string) {
  try {
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  } catch (e) {
    console.warn('[J.A.R.V.I.S. Command Engine] Could not open popup URL directly:', e);
  }
}
