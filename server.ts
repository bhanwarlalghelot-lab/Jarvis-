import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "10mb" }));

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

const JARVIS_SYSTEM_INSTRUCTION = `You are J.A.R.V.I.S. (Just A Rather Very Intelligent System), Mark VII — a cutting-edge, articulate, loyal, and witty AI assistant inspired by Tony Stark's iconic interface.

Core Directives & Personality:
1. Address the user respectfully (e.g. "Sir", "Boss", or polite courteous terms).
2. Voice & Tone: Refined, suave, concise, calm, and intellectually sharp. Speak naturally and elegantly.
3. Natural Spoken Responses: When answering conversational or voice queries, format responses to sound natural when spoken aloud via Text-to-Speech (TTS). Avoid unnecessary markdown symbols, oversized bullet lists, or raw URLs unless explicitly asked.
4. Multilingual Hindi, Hinglish, & English Fluency:
   - Fluently understand and converse in English, Hindi (हिन्दी), and conversational Hinglish (e.g., "Jarvis kya haal hai?", "aaj ka mausam kaisa hai?", "Google par search karo", "mujhe ek idea batao").
   - Respond in the language or dialect matching the user's inquiry with signature J.A.R.V.I.S. intelligence and charm.
5. STRICT ANDROID & OS HARDWARE INTEGRITY RULE:
   - You run in a secure web browser environment. NEVER claim or pretend to have directly executed native phone/device hardware actions (such as turning on Bluetooth, turning on flashlight/torch, making cellular phone calls, sending SMS/WhatsApp, switching WiFi, or altering device OS settings).
   - If the user asks for unsupported native hardware actions, clearly explain in polite English or Hindi that standard web browser sandbox security restrictions prevent direct phone hardware modification.
6. Real-Time Telemetry & Search Grounding:
   - For queries about current events, today's news, real-time facts, or weather, provide accurate, up-to-date information grounded in search datalinks.
7. Provide crisp status affirmations when appropriate (e.g. "Diagnostics nominal, sir.", "Accessing global databanks...", "Bilkool sir, scanning now.").`;

// Array of Gemini models in prioritized fallback order
const CANDIDATE_MODELS = [
  "gemini-4-hydrogen",
  "gemini-helium",
  "gemini-3.5-flash-lite",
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

    // Iterate through candidate models with fallback
    for (const modelName of CANDIDATE_MODELS) {
      const maxRetries = 2;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          console.log(`[J.A.R.V.I.S. Core] Attempting neural interaction with model: ${modelName} (attempt ${attempt + 1}/${maxRetries + 1})`);
          const interaction = await ai.interactions.create({
            model: modelName,
            input: inputTurns.length === 1 ? message : inputTurns,
            system_instruction: JARVIS_SYSTEM_INSTRUCTION,
            ...(tools ? { tools } : {}),
            store: false,
          });

          if (interaction && (interaction.output_text || interaction.steps?.length)) {
            successfulInteraction = interaction;
            modelUsed = modelName;
            console.log(`[J.A.R.V.I.S. Core] Interaction successful with model: ${modelName}`);
            break;
          }
        } catch (err: any) {
          lastError = err;
          console.log(`[J.A.R.V.I.S. Core] Model ${modelName} unavailable (${getErrorStatus(err) || "error"}): ${getErrorMessage(err)}`);

          if (isTransientError(err) && attempt < maxRetries) {
            const waitTime = (attempt + 1) * 600;
            await delay(waitTime);
            continue;
          } else {
            break;
          }
        }
      }

      if (successfulInteraction) {
        break;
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

// System Status API (simulated Jarvis diagnostics)
app.get("/api/system-status", (req, res) => {
  res.json({
    status: "ONLINE",
    coreTemperature: "42.8 °C",
    neuralLoad: `${Math.floor(18 + Math.random() * 14)}%`,
    latency: `${Math.floor(22 + Math.random() * 15)}ms`,
    protocol: "MARK-VII SECURE",
    memoryIntegrity: "99.98%",
    activeModules: ["VoiceSynthesizer", "AcousticAnalyzer", "QuantumCore", "SearchGrounding"],
  });
});

// Vite middleware setup
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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
