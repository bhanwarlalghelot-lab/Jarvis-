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
  "gemini-3.5-flash-lite",
  "gemini-3.7-flash",
];

// Helper to determine if an error is a retryable / high-demand error
const isRetryableError = (error: any): boolean => {
  if (!error) return false;
  const status = error.status || error.statusCode || error.response?.status;
  if (status === 503 || status === 429 || status === 500 || status === 502 || status === 504) {
    return true;
  }
  const message = (error.message || "").toLowerCase();
  return (
    message.includes("503") ||
    message.includes("429") ||
    message.includes("unavailable") ||
    message.includes("high demand") ||
    message.includes("resource exhausted") ||
    message.includes("overloaded") ||
    message.includes("rate limit") ||
    message.includes("quota") ||
    message.includes("temporarily unavailable") ||
    message.includes("try again later")
  );
};

const isHindiText = (text: string): boolean => {
  return /[\u0900-\u097F]|(?:karo|batao|kaisa|kya|hai|samay|mausam|khojo|dhoondo|chup|kholo)/i.test(text || "");
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Chat API endpoint with automatic multi-model fallback & retries
app.post("/api/chat", async (req, res) => {
  try {
    const { message, history = [], enableSearch = false } = req.body;

    if (!message || typeof message !== "string") {
      return res.status(400).json({ error: "A valid message is required." });
    }

    const ai = getGeminiClient();

    if (!ai) {
      const isHindi = isHindiText(message);
      const reply = isHindi
        ? "माफ़ कीजिए सर, GEMINI_API_KEY कॉन्फ़िगर नहीं है। कृपया पर्यावरण चर (Environment Variables) में अपनी API Key दर्ज करें। तब तक मेरे लोकल कमांड्स (जैसे समय, मौसम, यूट्यूब, मैप्स, और सेटिंग्स) पूरी तरह सक्रिय हैं।"
        : "My apologies, sir. GEMINI_API_KEY is not configured in the environment. Please set your API key to enable full neural network access. Meanwhile, my local systems for time, weather, YouTube, maps, and diagnostics remain fully operational.";
      return res.json({
        reply,
        sources: [],
        modelUsed: "offline-mode",
        timestamp: new Date().toISOString(),
      });
    }

    // Convert history format to Gemini format if provided
    const formattedContents = [];

    if (Array.isArray(history) && history.length > 0) {
      for (const item of history) {
        if (item.role === "user" || item.role === "assistant" || item.role === "model") {
          formattedContents.push({
            role: item.role === "assistant" ? "model" : "user",
            parts: [{ text: item.content || item.text || "" }],
          });
        }
      }
    }

    // Add current user prompt
    formattedContents.push({
      role: "user",
      parts: [{ text: message }],
    });

    const config: any = {
      systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
      temperature: 0.7,
    };

    // Auto-detect search keywords if search is enabled or requested in prompt
    const hasSearchIntent =
      Boolean(enableSearch) ||
      /(?:google (?:par|pe|me|per|mein) search|search on google|search google|search for|search karo|dhoondo|khojo|latest|today|current|live|news|score|weather|temperature|price of|stock|who won|who is (?:the )?(?:current|new)|when is|upcoming|taaza khabar|aaj ka|aaj ki|kya chal raha hai|kaun hai|kisko mila|2025|2026)/i.test(
        message
      );

    if (enableSearch || hasSearchIntent) {
      config.tools = [{ googleSearch: {} }];
    }

    let lastError: any = null;
    let successfulResponse: any = null;
    let modelUsed = "";

    // Iterate through candidate models with fallback
    for (const modelName of CANDIDATE_MODELS) {
      const maxRetries = 2;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          console.log(`[J.A.R.V.I.S. Core] Attempting neural generation with model: ${modelName} (attempt ${attempt + 1}/${maxRetries + 1})`);
          const response = await ai.models.generateContent({
            model: modelName,
            contents: formattedContents,
            config,
          });

          if (response && (response.text || response.candidates?.length)) {
            successfulResponse = response;
            modelUsed = modelName;
            console.log(`[J.A.R.V.I.S. Core] Generation successful with model: ${modelName}`);
            break;
          }
        } catch (err: any) {
          lastError = err;
          console.warn(`[J.A.R.V.I.S. Core] Model ${modelName} encountered error:`, err?.message || err);

          if (isRetryableError(err) && attempt < maxRetries) {
            const waitTime = (attempt + 1) * 600;
            console.log(`[J.A.R.V.I.S. Core] Transient error detected. Retrying in ${waitTime}ms...`);
            await delay(waitTime);
            continue;
          } else {
            // Move to next fallback model immediately if non-retryable or retries exhausted
            break;
          }
        }
      }

      if (successfulResponse) {
        break;
      }
    }

    // If models succeeded
    if (successfulResponse) {
      const responseText =
        successfulResponse.text || "I am at your service, sir, though I received an empty transmission.";

      // Extract web search grounding sources if present
      const sources: Array<{ title: string; uri: string }> = [];
      const groundingChunks = successfulResponse.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (groundingChunks && Array.isArray(groundingChunks)) {
        for (const chunk of groundingChunks) {
          if (chunk.web?.uri) {
            sources.push({
              title: chunk.web.title || chunk.web.uri,
              uri: chunk.web.uri,
            });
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

    // If ALL models failed, deliver a concise, polite J.A.R.V.I.S. response stating live search is unavailable
    console.error("[J.A.R.V.I.S. Core] All Gemini model fallbacks exhausted. Last error:", lastError?.message || lastError);
    const isHindi = isHindiText(message);
    const fallbackReply = (enableSearch || hasSearchIntent)
      ? (isHindi
          ? "माफ़ कीजिए सर, इस समय लाइव सर्च उपलब्ध नहीं है। मैं रीयल-टाइम डेटा पुनर्प्राप्त करने में असमर्थ हूँ।"
          : "My apologies, sir. Live search is currently unavailable. I am unable to retrieve real-time search datalinks at this moment.")
      : (isHindi
          ? "माफ़ कीजिए सर, सर्वर पर अत्यधिक लोड के कारण प्रतिक्रिया देने में असमर्थ हूँ। कृपया कुछ क्षणों बाद पुनः प्रयास करें।"
          : "My apologies, sir. Global neural processing clusters are temporarily experiencing high demand. Please try your inquiry again in a moment.");

    return res.json({
      reply: fallbackReply,
      sources: [],
      modelUsed: "live-search-unavailable",
      isHighDemand: true,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("Gemini Chat Error:", error);
    const userMsg = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const isHindi = isHindiText(userMsg);
    const errReply = isHindi
      ? "माफ़ कीजिए सर, इस समय लाइव सर्च और न्यूरल नेटवर्क उपलब्ध नहीं है। कृपया थोड़ी देर बाद प्रयास करें।"
      : "My apologies, sir. Live search is currently unavailable due to network traffic. Please try your inquiry again in a moment.";

    return res.status(200).json({
      reply: errReply,
      sources: [],
      modelUsed: "live-search-unavailable",
      isHighDemand: true,
      timestamp: new Date().toISOString(),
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
