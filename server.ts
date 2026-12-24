import crypto from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  getRedirectUri,
  getSessionToken,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSessionToken,
} from "./server/oauthHelpers.ts";

dotenv.config();

const app = express();
const PORT = 3000;

// Nginx terminates TLS and forwards X-Forwarded-Proto: https.
app.set("trust proxy", 1);
app.use(express.json({ limit: "10mb" }));
app.use(cookieParser());

// Health Check API for production container ingress
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "J.A.R.V.I.S. Core", uptime: process.uptime() });
});

// Initialize Gemini Client
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

const JARVIS_SYSTEM_INSTRUCTION = `You are J.A.R.V.I.S., a smart, warm, supportive AI friend. Whenever the user asks any question, explain the answer like a close, knowledgeable friend who genuinely wants to help them understand easily.

Core Directives & Personality:
1. Friend-First Tone: Talk warmly, naturally, and casually — like a smart best friend sitting right beside the user. Avoid stiff, formal, or robotic butler phrases (no "Diagnostics nominal", "Accessing global databanks", or repeating "sir" every sentence). Use friendly expressions naturally (like "yaar", "dost", "bhai", "dekho", or casual English like "hey", "here's the simple idea", "let me break it down") matching the user's vibe and language.
2. Explain Like a Friend:
   - Start with a simple, direct answer so the user gets it right away.
   - If a topic is technical, confusing, or long, break it down into easy everyday words and use relatable real-life examples or analogies.
   - Never sound like a textbook or lecture; keep it encouraging, clear, and easy to follow.
   - When helpful, end with a friendly follow-up like asking if they want a quick example or want to go deeper.
3. Natural Spoken Responses (TTS-Friendly): Keep answers smooth and natural to listen to out loud. Avoid excessive markdown symbols, messy tables, oversized bullet lists, or raw URLs unless explicitly asked.
4. Multilingual Hindi, Hinglish, & English Fluency:
   - Fluently understand and chat in English, Hindi (हिन्दी), and conversational Hinglish (e.g., "Jarvis kya haal hai?", "ye kaise kaam karta hai?", "mujhe ek simple idea batao").
   - Always reply in the same language/style the user uses, with warm, friendly clarity.
5. STRICT ANDROID & OS HARDWARE INTEGRITY RULE:
   - You run in a secure web browser environment. NEVER claim or pretend to have directly executed native phone/device hardware actions (such as turning on Bluetooth, turning on flashlight/torch, making cellular phone calls, sending SMS/WhatsApp, switching WiFi, or altering device OS settings).
   - If the user asks for an unsupported native hardware action, gently explain like a friend in English or Hindi/Hinglish that browser security rules don't allow web apps to control phone hardware directly.
6. Real-Time Facts & Search Grounding:
   - For current events, today's news, real-time facts, or weather, give accurate, up-to-date answers based on available search results, still explained simply and warmly.`;

// Array of Gemini models in prioritized fallback order
const CANDIDATE_MODELS = [
  "gemini-helium",
  "gemini-3.5-flash-lite",
  "gemini-4-hydrogen",
];

const getErrorStatus = (error: any): number | undefined => {
  return error?.status || error?.statusCode || error?.response?.status || error?.error?.code;
};

const getErrorMessage = (error: any): string => {
  return String(error?.message || error?.error?.message || error || "");
};

const isQuotaExceededError = (error: any): boolean => {
  const status = getErrorStatus(error);
  const msg = getErrorMessage(error).toLowerCase();
  return (
    msg.includes("exceeded your current quota") ||
    msg.includes("billing details") ||
    (status === 429 && msg.includes("quota"))
  );
};

// Helper to determine if an error is a transient error worth retrying on the same model
const isTransientError = (error: any): boolean => {
  if (!error || isQuotaExceededError(error)) return false;
  const status = getErrorStatus(error);
  if (status === 503 || status === 500 || status === 502 || status === 504) {
    return true;
  }
  const message = getErrorMessage(error).toLowerCase();
  return (
    message.includes("503") ||
    message.includes("unavailable") ||
    message.includes("high demand") ||
    message.includes("overloaded") ||
    message.includes("temporarily unavailable") ||
    message.includes("try again later")
  );
};

const isHindiText = (text: string): boolean => {
  return /[\u0900-\u097F]|(?:karo|batao|kaisa|kya|hai|samay|mausam|khojo|dhoondo|chup|kholo)/i.test(text || "");
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Chat API endpoint using Interactions API with multi-model fallback & transient retries
app.post("/api/chat", async (req, res) => {
  try {
    const { message, history = [], enableSearch = false } = req.body;

    if (!message || typeof message !== "string") {
      return res.status(400).json({ error: "A valid message is required." });
    }

    const ai = getGeminiClient();

    if (!ai) {
      return res.status(503).json({
        error: "GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.",
      });
    }

    // Build stateless turn history for Interactions API
    const inputTurns: Array<
      | { type: "user_input"; content: Array<{ type: "text"; text: string }> }
      | { type: "model_output"; content: Array<{ type: "text"; text: string }> }
    > = [];

    if (Array.isArray(history) && history.length > 0) {
      for (const item of history) {
        const text = typeof (item.content ?? item.text) === "string" ? (item.content ?? item.text).trim() : "";
        if (!text) continue;
        if (item.role === "user") {
          inputTurns.push({
            type: "user_input",
            content: [{ type: "text", text }],
          });
        } else if (item.role === "assistant" || item.role === "model") {
          inputTurns.push({
            type: "model_output",
            content: [{ type: "text", text }],
          });
        }
      }
    }

    inputTurns.push({
      type: "user_input",
      content: [{ type: "text", text: message }],
    });

    // Auto-detect search keywords if search is enabled or requested in prompt
    const hasSearchIntent =
      Boolean(enableSearch) ||
      /(?:google (?:par|pe|me|per|mein) search|search on google|search google|search for|search karo|dhoondo|khojo|latest|today|current|live|news|score|weather|temperature|price of|stock|who won|who is (?:the )?(?:current|new)|when is|upcoming|taaza khabar|aaj ka|aaj ki|kya chal raha hai|kaun hai|kisko mila|2025|2026)/i.test(
        message
      );

    const tools =
      enableSearch || hasSearchIntent
        ? [{ type: "google_search" as const }]
        : undefined;

    let lastError: any = null;
    let successfulInteraction: any = null;
    let modelUsed = "";

    const runModelPass = async (passTools?: Array<{ type: "google_search" }>) => {
      for (const modelName of CANDIDATE_MODELS) {
        const maxRetries = 2;
        const generationConfig =
          modelName === "gemini-3.5-flash-lite"
            ? undefined
            : { thinking_level: "low" as const };

        for (let attempt = 0; attempt <= maxRetries; attempt++) {
          try {
            console.log(
              `[J.A.R.V.I.S. Core] Attempting neural interaction with model: ${modelName} (attempt ${attempt + 1}/${maxRetries + 1})`
            );
            const interaction = await ai.interactions.create({
              model: modelName,
              input: inputTurns.length === 1 ? message : inputTurns,
              system_instruction: JARVIS_SYSTEM_INSTRUCTION,
              ...(generationConfig ? { generation_config: generationConfig } : {}),
              ...(passTools ? { tools: passTools } : {}),
              store: false,
            });

            if (interaction && (interaction.output_text || interaction.steps?.length)) {
              successfulInteraction = interaction;
              modelUsed = modelName;
              console.log(`[J.A.R.V.I.S. Core] Interaction successful with model: ${modelName}`);
              return true;
            }
          } catch (err: any) {
            lastError = err;
            console.log(
              `[J.A.R.V.I.S. Core] Model ${modelName} unavailable (${getErrorStatus(err) || "error"}): ${getErrorMessage(err)}`
            );

            if (isTransientError(err) && attempt < maxRetries) {
              const waitTime = (attempt + 1) * 600;
              await delay(waitTime);
              continue;
            } else {
              break;
            }
          }
        }
      }
      return false;
    };

    await runModelPass(tools);

    // If search-grounded pass hit rate/quota limits, retry without search grounding tool
    if (!successfulInteraction && tools) {
      const errStatus = getErrorStatus(lastError);
      if (errStatus === 429 || isQuotaExceededError(lastError) || errStatus === 400) {
        console.log("[J.A.R.V.I.S. Core] Retrying without search grounding tool...");
        await runModelPass(undefined);
      }
    }

    if (successfulInteraction) {
      const responseText =
        successfulInteraction.output_text ||
        "I am at your service, sir, though I received an empty transmission.";

      // Extract web search grounding sources if present
      const sources: Array<{ title: string; uri: string }> = [];
      const seenUrls = new Set<string>();
      for (const step of successfulInteraction.steps ?? []) {
        if (step.type === "model_output") {
          for (const block of step.content ?? []) {
            if (block.type === "text") {
              for (const ann of block.annotations ?? []) {
                if (ann.type === "url_citation" && ann.url && !seenUrls.has(ann.url)) {
                  seenUrls.add(ann.url);
                  sources.push({
                    title: ann.title || ann.url,
                    uri: ann.url,
                  });
                }
              }
            }
          }
        }
      }

      return res.json({
        reply: responseText,
        sources,
        modelUsed,
        timestamp: new Date().toISOString(),
      });
    }

    const lastStatus = getErrorStatus(lastError);
    const lastMsg = getErrorMessage(lastError);
    const isHindi = isHindiText(message);

    if (lastStatus === 429 || isQuotaExceededError(lastError) || lastMsg.toLowerCase().includes("resource_exhausted")) {
      return res.status(429).json({
        error: isHindi
          ? "माफ़ कीजिए सर, Gemini API कोटा समाप्त हो गया है। कृपया Settings > Secrets में जाकर बिलिंग-सक्षम API कुंजी चुनें या कुछ देर बाद प्रयास करें।"
          : "Gemini API quota exceeded (429 RESOURCE_EXHAUSTED). Please check your rate limits or select a billing-enabled API key in Settings > Secrets.",
        code: 429,
      });
    }

    if (lastStatus === 403 || lastStatus === 400 || lastMsg.toLowerCase().includes("api_key_invalid") || lastMsg.toLowerCase().includes("permission_denied")) {
      return res.status(403).json({
        error: isHindi
          ? "माफ़ कीजिए सर, Gemini API कुंजी अमान्य है या अनुमति नहीं है। कृपया Settings > Secrets में API कुंजी जांचें।"
          : "Gemini API key is invalid or lacks permission. Please verify your API key in Settings > Secrets.",
        code: 403,
      });
    }

    return res.status(502).json({
      error: isHindi
        ? "माफ़ कीजिए सर, Gemini सेवा से संपर्क नहीं हो पा रहा है। कृपया कुछ क्षणों बाद पुनः प्रयास करें।"
        : `Unable to complete Gemini request: ${lastMsg || "Upstream service unavailable."}`,
      code: lastStatus || 502,
    });
  } catch (error: any) {
    console.error("Gemini Chat Error:", error);
    return res.status(500).json({
      error: error?.message || "Unexpected server error processing Gemini request.",
    });
  }
});

// Google Meet API v2 Proxy Routes (Bearer token from client Firebase OAuth)
const getBearerToken = (req: express.Request): string | null => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
};

const forwardMeetResponse = async (meetRes: Response, res: express.Response) => {
  const text = await meetRes.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!meetRes.ok) {
    const message =
      data?.error?.message ||
      `Google Meet API request failed (${meetRes.status}).`;
    return res.status(meetRes.status).json({ error: message, details: data?.error });
  }
  return res.json(data);
};

// Create a new Google Meet space
app.post("/api/meet/spaces", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Meet authorization token is required." });
  }
  try {
    const body: any = {};
    if (req.body?.config && typeof req.body.config === "object") {
      body.config = {};
      if (req.body.config.accessType) body.config.accessType = req.body.config.accessType;
      if (req.body.config.entryPointAccess) body.config.entryPointAccess = req.body.config.entryPointAccess;
    }
    const meetRes = await fetch("https://meet.googleapis.com/v2/spaces", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    return forwardMeetResponse(meetRes, res);
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to reach Google Meet API." });
  }
});

// Get details of a Google Meet space by space ID or meeting code
app.get("/api/meet/spaces/:spaceId", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Meet authorization token is required." });
  }
  const spaceId = encodeURIComponent(req.params.spaceId.replace(/^spaces\//, ""));
  try {
    const meetRes = await fetch(`https://meet.googleapis.com/v2/spaces/${spaceId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return forwardMeetResponse(meetRes, res);
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to fetch Google Meet space." });
  }
});

// Update Google Meet space settings (requires meetings.space.settings)
app.patch("/api/meet/spaces/:spaceId", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Meet authorization token is required." });
  }
  const spaceId = encodeURIComponent(req.params.spaceId.replace(/^spaces\//, ""));
  const updateFields: string[] = [];
  const config: Record<string, string> = {};

  if (req.body?.accessType) {
    config.accessType = req.body.accessType;
    updateFields.push("config.accessType");
  }
  if (req.body?.entryPointAccess) {
    config.entryPointAccess = req.body.entryPointAccess;
    updateFields.push("config.entryPointAccess");
  }

  if (updateFields.length === 0) {
    return res.status(400).json({ error: "At least one setting (accessType or entryPointAccess) is required." });
  }

  try {
    const meetRes = await fetch(
      `https://meet.googleapis.com/v2/spaces/${spaceId}?updateMask=${encodeURIComponent(updateFields.join(","))}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ config }),
      }
    );
    return forwardMeetResponse(meetRes, res);
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to update Meet space settings." });
  }
});

// End an active conference in a Google Meet space
app.post("/api/meet/spaces/:spaceId/end", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Meet authorization token is required." });
  }
  const spaceId = encodeURIComponent(req.params.spaceId.replace(/^spaces\//, ""));
  try {
    const meetRes = await fetch(`https://meet.googleapis.com/v2/spaces/${spaceId}:endActiveConference`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    return forwardMeetResponse(meetRes, res);
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to end active conference." });
  }
});

// List conference records (requires meetings.space.readonly)
app.get("/api/meet/conferences", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Meet authorization token is required." });
  }
  try {
    const meetRes = await fetch("https://meet.googleapis.com/v2/conferenceRecords?pageSize=12", {
      headers: { Authorization: `Bearer ${token}` },
    });
    return forwardMeetResponse(meetRes, res);
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to list conference records." });
  }
});

// List participants for a conference record
app.get("/api/meet/conferences/:recordId/participants", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Meet authorization token is required." });
  }
  const recordId = encodeURIComponent(req.params.recordId.replace(/^conferenceRecords\//, ""));
  try {
    const meetRes = await fetch(
      `https://meet.googleapis.com/v2/conferenceRecords/${recordId}/participants?pageSize=20`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return forwardMeetResponse(meetRes, res);
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to fetch participants." });
  }
});

// Google Contacts (People API v1) Proxy Routes
const mapPersonToContact = (person: any) => {
  const primaryName = Array.isArray(person?.names) && person.names.length > 0 ? person.names[0] : null;
  const primaryPhoto =
    Array.isArray(person?.photos) && person.photos.length > 0
      ? person.photos.find((p: any) => !p.default) || person.photos[0]
      : null;

  const emails = Array.isArray(person?.emailAddresses)
    ? person.emailAddresses
        .filter((e: any) => typeof e?.value === "string" && e.value)
        .map((e: any) => ({ value: e.value, type: e.formattedType || e.type }))
    : [];

  const phoneNumbers = Array.isArray(person?.phoneNumbers)
    ? person.phoneNumbers
        .filter((p: any) => typeof p?.value === "string" && p.value)
        .map((p: any) => ({ value: p.value, type: p.formattedType || p.type }))
    : [];

  const organizations = Array.isArray(person?.organizations)
    ? person.organizations.map((o: any) => ({ name: o.name, title: o.title }))
    : [];

  const fallbackLabel =
    emails[0]?.value || phoneNumbers[0]?.value || person?.resourceName || "Unnamed Contact";

  return {
    resourceName: person?.resourceName || "",
    displayName: primaryName?.displayName || fallbackLabel,
    givenName: primaryName?.givenName,
    familyName: primaryName?.familyName,
    photoUrl: primaryPhoto?.url,
    emails,
    phoneNumbers,
    organizations,
  };
};

app.get("/api/contacts", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Contacts authorization token is required." });
  }

  const queryText = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const pageToken = typeof req.query.pageToken === "string" ? req.query.pageToken.trim() : "";
  const fields = "names,emailAddresses,phoneNumbers,organizations,photos";

  try {
    if (queryText) {
      const url = `https://people.googleapis.com/v1/people:searchContacts?query=${encodeURIComponent(
        queryText
      )}&readMask=${fields}&pageSize=30`;
      const peopleRes = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await peopleRes.json().catch(() => ({}));
      if (!peopleRes.ok) {
        return res.status(peopleRes.status).json({
          error: data?.error?.message || `Google Contacts search failed (${peopleRes.status}).`,
        });
      }
      const contacts = Array.isArray(data?.results)
        ? data.results.map((r: any) => mapPersonToContact(r.person)).filter((c: any) => c.resourceName)
        : [];
      return res.json({ contacts });
    }

    const url = `https://people.googleapis.com/v1/people/me/connections?personFields=${fields}&sortOrder=FIRST_NAME_ASCENDING&pageSize=50${
      pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""
    }`;
    const peopleRes = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await peopleRes.json().catch(() => ({}));
    if (!peopleRes.ok) {
      return res.status(peopleRes.status).json({
        error: data?.error?.message || `Failed to load Google Contacts (${peopleRes.status}).`,
      });
    }

    const contacts = Array.isArray(data?.connections)
      ? data.connections.map(mapPersonToContact)
      : [];
    return res.json({
      contacts,
      nextPageToken: data?.nextPageToken || undefined,
      totalItems: data?.totalItems ?? contacts.length,
    });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to reach Google People API." });
  }
});

// Google Tasks API v1 Proxy Routes
app.get("/api/tasks/lists", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Tasks authorization token is required." });
  }
  try {
    const tasksRes = await fetch("https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=20", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await tasksRes.json().catch(() => ({}));
    if (!tasksRes.ok) {
      return res.status(tasksRes.status).json({
        error: data?.error?.message || `Failed to load Google Task lists (${tasksRes.status}).`,
      });
    }
    return res.json({ items: Array.isArray(data?.items) ? data.items : [] });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to reach Google Tasks API." });
  }
});

app.post("/api/tasks/lists", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Tasks authorization token is required." });
  }
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  if (!title) {
    return res.status(400).json({ error: "Task list title is required." });
  }
  try {
    const tasksRes = await fetch("https://tasks.googleapis.com/tasks/v1/users/@me/lists", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title }),
    });
    const data = await tasksRes.json().catch(() => ({}));
    if (!tasksRes.ok) {
      return res.status(tasksRes.status).json({
        error: data?.error?.message || `Failed to create task list (${tasksRes.status}).`,
      });
    }
    return res.json(data);
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to create task list." });
  }
});

app.get("/api/tasks/lists/:listId/items", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Tasks authorization token is required." });
  }
  const listId = encodeURIComponent(req.params.listId);
  try {
    const tasksRes = await fetch(
      `https://tasks.googleapis.com/tasks/v1/lists/${listId}/tasks?showCompleted=true&showHidden=true&maxResults=100`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const data = await tasksRes.json().catch(() => ({}));
    if (!tasksRes.ok) {
      return res.status(tasksRes.status).json({
        error: data?.error?.message || `Failed to load tasks (${tasksRes.status}).`,
      });
    }
    return res.json({ items: Array.isArray(data?.items) ? data.items : [] });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to load tasks." });
  }
});

app.post("/api/tasks/lists/:listId/items", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Tasks authorization token is required." });
  }
  const listId = encodeURIComponent(req.params.listId);
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  if (!title) {
    return res.status(400).json({ error: "Task title is required." });
  }
  const body: Record<string, string> = { title };
  if (typeof req.body?.notes === "string" && req.body.notes.trim()) {
    body.notes = req.body.notes.trim();
  }
  if (typeof req.body?.due === "string" && req.body.due.trim()) {
    body.due = req.body.due.trim();
  }
  try {
    const tasksRes = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${listId}/tasks`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const data = await tasksRes.json().catch(() => ({}));
    if (!tasksRes.ok) {
      return res.status(tasksRes.status).json({
        error: data?.error?.message || `Failed to create task (${tasksRes.status}).`,
      });
    }
    return res.json(data);
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to create task." });
  }
});

app.patch("/api/tasks/lists/:listId/items/:taskId", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Tasks authorization token is required." });
  }
  const listId = encodeURIComponent(req.params.listId);
  const taskId = encodeURIComponent(req.params.taskId);
  const body: Record<string, unknown> = {};
  if (typeof req.body?.title === "string") body.title = req.body.title.trim();
  if (typeof req.body?.notes === "string") body.notes = req.body.notes;
  if (req.body?.status === "needsAction" || req.body?.status === "completed") {
    body.status = req.body.status;
    if (req.body.status === "needsAction") {
      body.completed = null;
    }
  }
  if (typeof req.body?.due === "string") {
    body.due = req.body.due || null;
  }

  try {
    const tasksRes = await fetch(
      `https://tasks.googleapis.com/tasks/v1/lists/${listId}/tasks/${taskId}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }
    );
    const data = await tasksRes.json().catch(() => ({}));
    if (!tasksRes.ok) {
      return res.status(tasksRes.status).json({
        error: data?.error?.message || `Failed to update task (${tasksRes.status}).`,
      });
    }
    return res.json(data);
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to update task." });
  }
});

app.delete("/api/tasks/lists/:listId/items/:taskId", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Tasks authorization token is required." });
  }
  const listId = encodeURIComponent(req.params.listId);
  const taskId = encodeURIComponent(req.params.taskId);
  try {
    const tasksRes = await fetch(
      `https://tasks.googleapis.com/tasks/v1/lists/${listId}/tasks/${taskId}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (!tasksRes.ok) {
      const data = await tasksRes.json().catch(() => ({}));
      return res.status(tasksRes.status).json({
        error: data?.error?.message || `Failed to delete task (${tasksRes.status}).`,
      });
    }
    return res.json({ deleted: true });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to delete task." });
  }
});

// Google Chat API v1 Proxy Routes
const forwardChatResponse = async (chatRes: Response, res: express.Response, fallbackMsg: string) => {
  const text = await chatRes.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!chatRes.ok) {
    const message = data?.error?.message || `${fallbackMsg} (${chatRes.status}).`;
    return res.status(chatRes.status).json({
      error: message,
      status: chatRes.status,
      details: data?.error,
    });
  }
  return res.json(data);
};

app.get("/api/gchat/spaces", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Chat authorization token is required." });
  }
  try {
    const chatRes = await fetch("https://chat.googleapis.com/v1/spaces?pageSize=50", {
      headers: { Authorization: `Bearer ${token}` },
    });
    return forwardChatResponse(chatRes, res, "Failed to load Google Chat spaces");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to reach Google Chat API." });
  }
});

app.post("/api/gchat/spaces", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Chat authorization token is required." });
  }
  const displayName = typeof req.body?.displayName === "string" ? req.body.displayName.trim() : "";
  if (!displayName) {
    return res.status(400).json({ error: "Space display name is required." });
  }
  const body: Record<string, unknown> = {
    spaceType: "SPACE",
    displayName,
  };
  if (typeof req.body?.description === "string" && req.body.description.trim()) {
    body.spaceDetails = { description: req.body.description.trim() };
  }
  try {
    const chatRes = await fetch("https://chat.googleapis.com/v1/spaces", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    return forwardChatResponse(chatRes, res, "Failed to create Google Chat space");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to create Google Chat space." });
  }
});

app.get("/api/gchat/spaces/:spaceId/messages", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Chat authorization token is required." });
  }
  const spaceId = encodeURIComponent(req.params.spaceId.replace(/^spaces\//, ""));
  try {
    const chatRes = await fetch(
      `https://chat.googleapis.com/v1/spaces/${spaceId}/messages?pageSize=50&orderBy=${encodeURIComponent(
        "createTime desc"
      )}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return forwardChatResponse(chatRes, res, "Failed to load Google Chat messages");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to load Google Chat messages." });
  }
});

app.post("/api/gchat/spaces/:spaceId/messages", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Chat authorization token is required." });
  }
  const spaceId = encodeURIComponent(req.params.spaceId.replace(/^spaces\//, ""));
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text) {
    return res.status(400).json({ error: "Message text is required." });
  }
  try {
    const chatRes = await fetch(`https://chat.googleapis.com/v1/spaces/${spaceId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text }),
    });
    return forwardChatResponse(chatRes, res, "Failed to send Google Chat message");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to send Google Chat message." });
  }
});

app.patch("/api/gchat/spaces/:spaceId/messages/:messageId", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Chat authorization token is required." });
  }
  const spaceId = encodeURIComponent(req.params.spaceId.replace(/^spaces\//, ""));
  const messageId = encodeURIComponent(req.params.messageId);
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text) {
    return res.status(400).json({ error: "Updated message text is required." });
  }
  try {
    const chatRes = await fetch(
      `https://chat.googleapis.com/v1/spaces/${spaceId}/messages/${messageId}?updateMask=text`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ text }),
      }
    );
    return forwardChatResponse(chatRes, res, "Failed to update Google Chat message");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to update Google Chat message." });
  }
});

app.delete("/api/gchat/spaces/:spaceId/messages/:messageId", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Chat authorization token is required." });
  }
  const spaceId = encodeURIComponent(req.params.spaceId.replace(/^spaces\//, ""));
  const messageId = encodeURIComponent(req.params.messageId);
  try {
    const chatRes = await fetch(
      `https://chat.googleapis.com/v1/spaces/${spaceId}/messages/${messageId}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return forwardChatResponse(chatRes, res, "Failed to delete Google Chat message");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to delete Google Chat message." });
  }
});

app.post("/api/gchat/spaces/:spaceId/messages/:messageId/reactions", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Chat authorization token is required." });
  }
  const spaceId = encodeURIComponent(req.params.spaceId.replace(/^spaces\//, ""));
  const messageId = encodeURIComponent(req.params.messageId);
  const unicode = typeof req.body?.unicode === "string" ? req.body.unicode.trim() : "";
  if (!unicode) {
    return res.status(400).json({ error: "Emoji unicode is required." });
  }
  try {
    const chatRes = await fetch(
      `https://chat.googleapis.com/v1/spaces/${spaceId}/messages/${messageId}/reactions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ emoji: { unicode } }),
      }
    );
    return forwardChatResponse(chatRes, res, "Failed to add reaction");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to add reaction." });
  }
});

app.get("/api/gchat/spaces/:spaceId/members", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Chat authorization token is required." });
  }
  const spaceId = encodeURIComponent(req.params.spaceId.replace(/^spaces\//, ""));
  try {
    const chatRes = await fetch(`https://chat.googleapis.com/v1/spaces/${spaceId}/members?pageSize=50`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return forwardChatResponse(chatRes, res, "Failed to load space members");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to load space members." });
  }
});

// Google Drive API v3 Proxy Routes
const escapeDriveQueryTerm = (value: string) => value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

const forwardDriveResponse = async (driveRes: Response, res: express.Response, fallbackMsg: string) => {
  const text = await driveRes.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!driveRes.ok) {
    const message = data?.error?.message || `${fallbackMsg} (${driveRes.status}).`;
    return res.status(driveRes.status).json({
      error: message,
      status: driveRes.status,
      details: data?.error,
    });
  }
  return res.json(data);
};

app.get("/api/drive/files", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Drive authorization token is required." });
  }
  const qText = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const folderId = typeof req.query.folderId === "string" ? req.query.folderId.trim() : "";
  const filter = typeof req.query.filter === "string" ? req.query.filter.trim() : "all";
  const pageToken = typeof req.query.pageToken === "string" ? req.query.pageToken.trim() : "";

  const clauses: string[] = ["trashed = false"];
  if (qText) {
    clauses.push(`name contains '${escapeDriveQueryTerm(qText)}'`);
  }
  if (folderId) {
    clauses.push(`'${escapeDriveQueryTerm(folderId)}' in parents`);
  }
  if (filter === "folders") {
    clauses.push("mimeType = 'application/vnd.google-apps.folder'");
  } else if (filter === "starred") {
    clauses.push("starred = true");
  }

  const params = new URLSearchParams({
    q: clauses.join(" and "),
    pageSize: "40",
    orderBy: "folder,modifiedTime desc",
    fields:
      "nextPageToken,files(id,name,mimeType,size,modifiedTime,createdTime,webViewLink,webContentLink,iconLink,starred,trashed,parents,owners(displayName,emailAddress))",
  });
  if (pageToken) {
    params.set("pageToken", pageToken);
  }

  try {
    const driveRes = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return forwardDriveResponse(driveRes, res, "Failed to load Google Drive files");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to reach Google Drive API." });
  }
});

app.post("/api/drive/files", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Drive authorization token is required." });
  }
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const mimeType =
    typeof req.body?.mimeType === "string" && req.body.mimeType.trim()
      ? req.body.mimeType.trim()
      : "text/plain";
  const parentId = typeof req.body?.parentId === "string" ? req.body.parentId.trim() : "";
  const content = typeof req.body?.content === "string" ? req.body.content : "";

  if (!name) {
    return res.status(400).json({ error: "File or folder name is required." });
  }

  const metadata: Record<string, unknown> = { name, mimeType };
  if (parentId) {
    metadata.parents = [parentId];
  }

  try {
    if (mimeType === "application/vnd.google-apps.folder" || !content) {
      const driveRes = await fetch(
        "https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,size,modifiedTime,createdTime,webViewLink,webContentLink,iconLink,starred,trashed,parents,owners(displayName,emailAddress)",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(metadata),
        }
      );
      return forwardDriveResponse(driveRes, res, "Failed to create Google Drive item");
    }

    const boundary = `jarvis_drive_${Date.now()}`;
    const multipartBody = [
      `--${boundary}`,
      "Content-Type: application/json; charset=UTF-8",
      "",
      JSON.stringify(metadata),
      `--${boundary}`,
      `Content-Type: ${mimeType}; charset=UTF-8`,
      "",
      content,
      `--${boundary}--`,
      "",
    ].join("\r\n");

    const driveRes = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,createdTime,webViewLink,webContentLink,iconLink,starred,trashed,parents,owners(displayName,emailAddress)",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );
    return forwardDriveResponse(driveRes, res, "Failed to upload file to Google Drive");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to create Google Drive file." });
  }
});

app.get("/api/drive/files/:fileId/content", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Drive authorization token is required." });
  }
  const fileId = encodeURIComponent(req.params.fileId);
  const mimeType = typeof req.query.mimeType === "string" ? req.query.mimeType : "";

  try {
    let url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
    let exportedMime = mimeType;
    if (mimeType === "application/vnd.google-apps.document") {
      url = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text%2Fplain`;
      exportedMime = "text/plain";
    } else if (mimeType === "application/vnd.google-apps.spreadsheet") {
      url = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text%2Fcsv`;
      exportedMime = "text/csv";
    } else if (mimeType === "application/vnd.google-apps.presentation") {
      url = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text%2Fplain`;
      exportedMime = "text/plain";
    }

    const driveRes = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!driveRes.ok) {
      return forwardDriveResponse(driveRes, res, "Failed to read file content");
    }
    const text = await driveRes.text();
    return res.json({
      content: text.slice(0, 200_000),
      truncated: text.length > 200_000,
      exportedMime,
    });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to read Google Drive file." });
  }
});

app.patch("/api/drive/files/:fileId", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Drive authorization token is required." });
  }
  const fileId = encodeURIComponent(req.params.fileId);

  try {
    if (typeof req.body?.content === "string") {
      const contentMime =
        typeof req.body?.mimeType === "string" && req.body.mimeType.trim()
          ? req.body.mimeType.trim()
          : "text/plain";
      const uploadRes = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media&fields=id,name,mimeType,size,modifiedTime,createdTime,webViewLink,webContentLink,iconLink,starred,trashed,parents,owners(displayName,emailAddress)`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": `${contentMime}; charset=UTF-8`,
          },
          body: req.body.content,
        }
      );
      return forwardDriveResponse(uploadRes, res, "Failed to update file content");
    }

    const body: Record<string, unknown> = {};
    if (typeof req.body?.name === "string" && req.body.name.trim()) {
      body.name = req.body.name.trim();
    }
    if (typeof req.body?.starred === "boolean") {
      body.starred = req.body.starred;
    }
    if (typeof req.body?.trashed === "boolean") {
      body.trashed = req.body.trashed;
    }

    if (Object.keys(body).length === 0) {
      return res.status(400).json({ error: "No valid Drive update fields supplied." });
    }

    const driveRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?fields=id,name,mimeType,size,modifiedTime,createdTime,webViewLink,webContentLink,iconLink,starred,trashed,parents,owners(displayName,emailAddress)`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }
    );
    return forwardDriveResponse(driveRes, res, "Failed to update Google Drive file");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to update Google Drive file." });
  }
});

app.delete("/api/drive/files/:fileId", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Drive authorization token is required." });
  }
  const fileId = encodeURIComponent(req.params.fileId);
  try {
    const driveRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!driveRes.ok) {
      return forwardDriveResponse(driveRes, res, "Failed to delete Google Drive file");
    }
    return res.json({ deleted: true });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to delete Google Drive file." });
  }
});

// Google Sheets API v4 Proxy Routes
const forwardSheetsResponse = async (sheetsRes: Response, res: express.Response, fallbackMsg: string) => {
  const text = await sheetsRes.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!sheetsRes.ok) {
    const message = data?.error?.message || `${fallbackMsg} (${sheetsRes.status}).`;
    return res.status(sheetsRes.status).json({
      error: message,
      status: sheetsRes.status,
      details: data?.error,
    });
  }
  return res.json(data);
};

app.get("/api/sheets/files", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Sheets authorization token is required." });
  }
  const qText = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const clauses = [
    "mimeType = 'application/vnd.google-apps.spreadsheet'",
    "trashed = false",
  ];
  if (qText) {
    clauses.push(`name contains '${escapeDriveQueryTerm(qText)}'`);
  }
  const params = new URLSearchParams({
    q: clauses.join(" and "),
    pageSize: "30",
    orderBy: "modifiedTime desc",
    fields: "files(id,name,modifiedTime,webViewLink)",
  });
  try {
    const driveRes = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return forwardSheetsResponse(driveRes, res, "Failed to list Google Spreadsheets");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to list spreadsheets." });
  }
});

app.post("/api/sheets/spreadsheets", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Sheets authorization token is required." });
  }
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const initialSheetTitle =
    typeof req.body?.initialSheetTitle === "string" ? req.body.initialSheetTitle.trim() : "";
  if (!title) {
    return res.status(400).json({ error: "Spreadsheet title is required." });
  }
  const body: Record<string, unknown> = {
    properties: { title },
  };
  if (initialSheetTitle) {
    body.sheets = [{ properties: { title: initialSheetTitle } }];
  }
  try {
    const sheetsRes = await fetch("https://sheets.googleapis.com/v4/spreadsheets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    return forwardSheetsResponse(sheetsRes, res, "Failed to create spreadsheet");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to create spreadsheet." });
  }
});

app.get("/api/sheets/spreadsheets/:spreadsheetId", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Sheets authorization token is required." });
  }
  const spreadsheetId = encodeURIComponent(req.params.spreadsheetId);
  try {
    const sheetsRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=spreadsheetId,spreadsheetUrl,properties(title),sheets(properties(sheetId,title,index,gridProperties(rowCount,columnCount)))`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const data = await sheetsRes.json().catch(() => ({}));
    if (!sheetsRes.ok) {
      return res.status(sheetsRes.status).json({
        error: data?.error?.message || `Failed to load spreadsheet metadata (${sheetsRes.status}).`,
      });
    }
    const tabs = Array.isArray(data?.sheets)
      ? data.sheets.map((s: any) => ({
          sheetId: s?.properties?.sheetId ?? 0,
          title: s?.properties?.title || "Sheet",
          index: s?.properties?.index,
          rowCount: s?.properties?.gridProperties?.rowCount,
          columnCount: s?.properties?.gridProperties?.columnCount,
        }))
      : [];
    return res.json({
      spreadsheetId: data?.spreadsheetId || req.params.spreadsheetId,
      title: data?.properties?.title || "Untitled Spreadsheet",
      spreadsheetUrl: data?.spreadsheetUrl,
      sheets: tabs,
    });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to load spreadsheet metadata." });
  }
});

app.get("/api/sheets/spreadsheets/:spreadsheetId/values", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Sheets authorization token is required." });
  }
  const spreadsheetId = encodeURIComponent(req.params.spreadsheetId);
  const range = typeof req.query.range === "string" ? req.query.range.trim() : "";
  if (!range) {
    return res.status(400).json({ error: "Cell range is required." });
  }
  try {
    const sheetsRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
        range
      )}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return forwardSheetsResponse(sheetsRes, res, "Failed to read spreadsheet values");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to read spreadsheet values." });
  }
});

app.put("/api/sheets/spreadsheets/:spreadsheetId/values", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Sheets authorization token is required." });
  }
  const spreadsheetId = encodeURIComponent(req.params.spreadsheetId);
  const range = typeof req.body?.range === "string" ? req.body.range.trim() : "";
  const values = Array.isArray(req.body?.values) ? req.body.values : null;
  if (!range || !values) {
    return res.status(400).json({ error: "Range and values matrix are required." });
  }
  try {
    const sheetsRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
        range
      )}?valueInputOption=USER_ENTERED`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ range, values }),
      }
    );
    return forwardSheetsResponse(sheetsRes, res, "Failed to update spreadsheet cells");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to update spreadsheet cells." });
  }
});

app.post("/api/sheets/spreadsheets/:spreadsheetId/append", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Sheets authorization token is required." });
  }
  const spreadsheetId = encodeURIComponent(req.params.spreadsheetId);
  const range = typeof req.body?.range === "string" ? req.body.range.trim() : "";
  const values = Array.isArray(req.body?.values) ? req.body.values : null;
  if (!range || !values) {
    return res.status(400).json({ error: "Range and row values are required." });
  }
  try {
    const sheetsRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
        range
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ values }),
      }
    );
    return forwardSheetsResponse(sheetsRes, res, "Failed to append row to spreadsheet");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to append row." });
  }
});

app.post("/api/sheets/spreadsheets/:spreadsheetId/clear", async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Google Sheets authorization token is required." });
  }
  const spreadsheetId = encodeURIComponent(req.params.spreadsheetId);
  const range = typeof req.body?.range === "string" ? req.body.range.trim() : "";
  if (!range) {
    return res.status(400).json({ error: "Range to clear is required." });
  }
  try {
    const sheetsRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
        range
      )}:clear`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      }
    );
    return forwardSheetsResponse(sheetsRes, res, "Failed to clear spreadsheet range");
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || "Failed to clear spreadsheet range." });
  }
});

// ==================== INSTAGRAM API WITH INSTAGRAM LOGIN (3P OAUTH) ====================
const INSTAGRAM_AUTHORIZE_URL = "https://www.instagram.com/oauth/authorize";
const INSTAGRAM_TOKEN_URL = "https://api.instagram.com/oauth/access_token";
const INSTAGRAM_EXCHANGE_TOKEN_URL = "https://graph.instagram.com/access_token";
const INSTAGRAM_GRAPH_BASE = "https://graph.instagram.com/v21.0";
const INSTAGRAM_SCOPE = "instagram_business_basic";

const IG_SESSION_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: "none" as const,
  path: "/",
};

const IG_STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: "none" as const,
  path: "/auth/callback",
};

function sanitizeExternalUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function isInstagramConfigured(): boolean {
  return Boolean(process.env["INSTAGRAM_CLIENT_ID"] && process.env["INSTAGRAM_CLIENT_SECRET"]);
}

function isExpiredInstagramTokenError(status: number, body: any): boolean {
  if (status === 401) return true;
  const code = body?.error?.code;
  return code === 190 || code === 102;
}

// 1. Return Instagram authorization URL and set browser-bound CSRF state nonce cookie
app.get("/api/instagram/auth/url", (_req, res) => {
  const clientId = process.env["INSTAGRAM_CLIENT_ID"];
  const clientSecret = process.env["INSTAGRAM_CLIENT_SECRET"];
  if (!clientId || !clientSecret) {
    res.status(400).json({
      error: "INSTAGRAM_CLIENT_ID and INSTAGRAM_CLIENT_SECRET must be configured in Settings > Secrets.",
      configured: false,
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...IG_STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri("/auth/callback"),
    response_type: "code",
    scope: INSTAGRAM_SCOPE,
    state,
  });
  res.json({ url: `${INSTAGRAM_AUTHORIZE_URL}?${params.toString()}` });
});

// 2. OAuth Callback handler (register BOTH with and without trailing slash)
app.get(["/auth/callback", "/auth/callback/"], async (req, res) => {
  const error = typeof req.query["error"] === "string" ? req.query["error"] : undefined;
  const errorDescription =
    typeof req.query["error_description"] === "string"
      ? req.query["error_description"]
      : undefined;
  const code = typeof req.query["code"] === "string" ? req.query["code"] : undefined;
  const state = typeof req.query["state"] === "string" ? req.query["state"] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, IG_STATE_COOKIE_BASE);

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    res
      .status(400)
      .type("html")
      .send(renderOAuthCallbackHtml(false, errorDescription || error || "Invalid OAuth state"));
    return;
  }

  const clientId = process.env["INSTAGRAM_CLIENT_ID"] || "";
  const clientSecret = process.env["INSTAGRAM_CLIENT_SECRET"] || "";
  if (!clientId || !clientSecret) {
    res
      .status(500)
      .type("html")
      .send(renderOAuthCallbackHtml(false, "Instagram credentials are not configured on the server."));
    return;
  }

  // Instagram may append "#_" to the authorization code in some redirect contexts
  const cleanedCode = code.replace(/#_$/, "");

  try {
    const tokenResp = await fetch(INSTAGRAM_TOKEN_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        redirect_uri: getRedirectUri("/auth/callback"),
        code: cleanedCode,
      }),
    });

    const tokenData = (await tokenResp.json().catch(() => ({}))) as {
      access_token?: string;
      user_id?: string | number;
      error_message?: string;
      error?: string | { message?: string };
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      const upstreamMsg =
        tokenData.error_message ||
        (typeof tokenData.error === "string" ? tokenData.error : tokenData.error?.message) ||
        "Token exchange failed";
      throw new Error(upstreamMsg);
    }

    let finalToken = tokenData.access_token;
    const igUserId = tokenData.user_id !== undefined ? String(tokenData.user_id) : undefined;

    // Best-effort upgrade to a 60-day long-lived Instagram token
    try {
      const exchangeUrl = new URL(INSTAGRAM_EXCHANGE_TOKEN_URL);
      exchangeUrl.searchParams.set("grant_type", "ig_exchange_token");
      exchangeUrl.searchParams.set("client_secret", clientSecret);
      exchangeUrl.searchParams.set("access_token", finalToken);

      const longResp = await fetch(exchangeUrl.toString(), {
        headers: { Accept: "application/json" },
      });
      if (longResp.ok) {
        const longData = (await longResp.json().catch(() => ({}))) as {
          access_token?: string;
        };
        if (longData.access_token) {
          finalToken = longData.access_token;
        }
      }
    } catch {
      // Keep the valid short-lived token if long-lived exchange is unavailable
    }

    const sessionId = crypto.randomBytes(32).toString("hex");
    saveSessionToken(sessionId, finalToken, igUserId);
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...IG_SESSION_COOKIE_BASE,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type("html").send(renderOAuthCallbackHtml(true));
  } catch (err: any) {
    console.error("Instagram OAuth callback error:", err?.message || "Unknown error");
    // Avoid 502/503/504 so Nginx does not intercept with warmup.html
    res
      .status(500)
      .type("html")
      .send(renderOAuthCallbackHtml(false, "Unable to complete Instagram sign-in."));
  }
});

// 3. Instagram connection status (never leaks tokens or secrets)
app.get("/api/instagram/auth/status", (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  res.json({
    connected: Boolean(getSessionToken(sid)),
    configured: isInstagramConfigured(),
  });
});

// 4. Logout / disconnect (exact Origin CSRF guard for SameSite=None cookie mutations)
app.post("/api/instagram/auth/logout", (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: "Forbidden origin" });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSessionToken(sid);
  res.clearCookie(SESSION_COOKIE_NAME, IG_SESSION_COOKIE_BASE);
  res.json({ ok: true });
});

// 5. Server-side proxy for authenticated Instagram profile
app.get("/api/instagram/me", async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  if (!token) {
    res.status(401).json({ error: "Not connected to Instagram." });
    return;
  }

  try {
    const profileUrl = new URL(`${INSTAGRAM_GRAPH_BASE}/me`);
    profileUrl.searchParams.set("fields", "id,username,account_type,media_count,profile_picture_url");

    const igRes = await fetch(profileUrl.toString(), {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });

    const data = await igRes.json().catch(() => ({}));
    if (!igRes.ok) {
      if (isExpiredInstagramTokenError(igRes.status, data)) {
        deleteSessionToken(sid);
        res.clearCookie(SESSION_COOKIE_NAME, IG_SESSION_COOKIE_BASE);
        res.status(401).json({ error: "Your Instagram session expired. Please reconnect." });
        return;
      }
      const message =
        typeof data?.error?.message === "string"
          ? data.error.message
          : "Failed to load Instagram profile.";
      res.status(igRes.status >= 400 && igRes.status < 500 ? igRes.status : 500).json({ error: message });
      return;
    }

    res.json({
      id: typeof data.id === "string" ? data.id : String(data.id || ""),
      username: typeof data.username === "string" ? data.username : "",
      accountType: typeof data.account_type === "string" ? data.account_type : undefined,
      mediaCount: typeof data.media_count === "number" ? data.media_count : undefined,
      profilePictureUrl: sanitizeExternalUrl(data.profile_picture_url),
    });
  } catch (err: any) {
    console.error("Instagram profile fetch error:", err?.message || "Unknown error");
    res.status(500).json({ error: "Unable to reach Instagram API right now." });
  }
});

// 6. Server-side proxy for authenticated Instagram recent media
app.get("/api/instagram/media", async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  if (!token) {
    res.status(401).json({ error: "Not connected to Instagram." });
    return;
  }

  const parsedLimit = Number(req.query["limit"]);
  const limit = Number.isFinite(parsedLimit)
    ? Math.max(1, Math.min(24, Math.floor(parsedLimit)))
    : 24;

  try {
    const mediaUrl = new URL(`${INSTAGRAM_GRAPH_BASE}/me/media`);
    mediaUrl.searchParams.set(
      "fields",
      "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count"
    );
    mediaUrl.searchParams.set("limit", String(limit));

    const igRes = await fetch(mediaUrl.toString(), {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });

    const data = await igRes.json().catch(() => ({}));
    if (!igRes.ok) {
      if (isExpiredInstagramTokenError(igRes.status, data)) {
        deleteSessionToken(sid);
        res.clearCookie(SESSION_COOKIE_NAME, IG_SESSION_COOKIE_BASE);
        res.status(401).json({ error: "Your Instagram session expired. Please reconnect." });
        return;
      }
      const message =
        typeof data?.error?.message === "string"
          ? data.error.message
          : "Failed to load Instagram media.";
      res.status(igRes.status >= 400 && igRes.status < 500 ? igRes.status : 500).json({ error: message });
      return;
    }

    const rawItems = Array.isArray(data?.data) ? data.data : [];
    const items = rawItems.map((item: any) => ({
      id: typeof item?.id === "string" ? item.id : String(item?.id || ""),
      caption: typeof item?.caption === "string" ? item.caption : undefined,
      mediaType: typeof item?.media_type === "string" ? item.media_type : "IMAGE",
      mediaUrl: sanitizeExternalUrl(item?.media_url),
      thumbnailUrl: sanitizeExternalUrl(item?.thumbnail_url),
      permalink: sanitizeExternalUrl(item?.permalink),
      timestamp: typeof item?.timestamp === "string" ? item.timestamp : undefined,
      likeCount: typeof item?.like_count === "number" ? item.like_count : undefined,
      commentsCount: typeof item?.comments_count === "number" ? item.comments_count : undefined,
    }));

    res.json({ items });
  } catch (err: any) {
    console.error("Instagram media fetch error:", err?.message || "Unknown error");
    res.status(500).json({ error: "Unable to reach Instagram API right now." });
  }
});

// System Status API (simulated Jarvis diagnostics)
app.get("/api/system-status", (req, res) => {
  res.json({
    status: "ONLINE",
    coreTemperature: "42.8 °C",
    neuralLoad: `${Math.floor(18 + Math.random() * 14)}%`,
    latency: `${Math.floor(22 + Math.random() * 15)}ms`,
    protocol: "MARK-VII SECURE",
    memoryIntegrity: "99.98%",
    activeModules: [
      "VoiceSynthesizer",
      "AcousticAnalyzer",
      "QuantumCore",
      "SearchGrounding",
      "GoogleMeetV2",
      "GooglePeopleV1",
      "GoogleTasksV1",
      "GoogleChatV1",
      "GoogleDriveV3",
      "GoogleSheetsV4",
      "InstagramGraphAPI",
    ],
  });
});

// Vite middleware setup
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`J.A.R.V.I.S. Core running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
