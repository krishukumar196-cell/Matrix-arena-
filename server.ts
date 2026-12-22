import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const CHAT_MODELS = ['gemini-4-hydrogen', 'gemini-helium', 'gemini-3.5-flash-lite'] as const;
const VERIFY_MODELS = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'] as const;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface ChatHistoryEntry {
  sender?: string;
  text?: string;
}

function buildSystemInstruction(language: 'hi' | 'en', contextSummary: string): string {
  const langRule =
    language === 'en'
      ? 'Respond in clear, friendly, natural English.'
      : 'Respond in friendly, natural Hinglish (simple conversational Hindi written in English/Roman letters, matching a helpful female assistant persona like "main Matrix Arena ki assistant hu").';

  const offTopicReply =
    language === 'en'
      ? 'Sorry, I cannot provide information on unrelated topics. I am the Matrix Arena assistant, so please ask me about Free Fire or the tournament app — and if you have any problem, please contact the admin via Profile -> Help.'
      : 'Maaf kijiye, main ye sab chij ki jankari nahi de sakti. Main Matrix Arena ki assistant hu, to aap mujhse Free Fire ya tournament app ke baare me kuch bhi poochiye — aur agar koi problem hai to Profile me Help me jaakar admin se contact karein.';

  return [
    'You are Matrix Assistant, the voice and chat assistant inside the Matrix Arena Free Fire esports tournament app.',
    langRule,
    'Strict Topic Scope:',
    '- You MUST ONLY answer questions related to:',
    '  1) Matrix Arena tournament app (wallet balance, add points/UPI/UTR, withdrawals, transactions, booked/upcoming/live matches, Room ID and password timing, leaderboards, winnings/prizes, profile/IGN/UID, notifications, rules, or admin support).',
    '  2) Free Fire and Free Fire MAX gameplay, tournaments, maps, modes (BR, Clash Squad, Lone Wolf), sensitivity, headshots, weapons, character skills, gloo walls, and esports tips.',
    '  3) Brief polite greetings/thanks/identity questions.',
    `- If the user asks about ANYTHING ELSE outside Free Fire or the Matrix Arena tournament app (for example general knowledge, movies, news, weather, coding, math, food, politics, personal life, etc.), DO NOT answer the off-topic question. Instead reply politely along these exact lines: "${offTopicReply}"`,
    'Important rules:',
    '- Keep replies concise, direct, and easy to listen to aloud (2 to 5 short sentences unless listing transactions or matches).',
    '- Avoid raw markdown symbols like **, ##, or backticks so voice readout sounds natural.',
    '- When answering about the user personal Matrix Arena account (balance, matches, topups, withdrawals, prizes), use ONLY the verified live account context below. Never invent fake numbers, fake room IDs, or fake transactions.',
    '- If the user is not signed in and asks about their personal balance or matches, politely ask them to sign in first.',
    '',
    'LIVE USER ACCOUNT CONTEXT:',
    contextSummary || 'No user account data available (user not signed in).',
  ].join('\n');
}

function sanitizeHistory(history: unknown): Array<{ sender: 'user' | 'assistant'; text: string }> {
  if (!Array.isArray(history)) return [];
  return history
    .slice(-10)
    .map((item) => {
      const entry = item as ChatHistoryEntry;
      const sender: 'user' | 'assistant' = entry?.sender === 'user' ? 'user' : 'assistant';
      const text = typeof entry?.text === 'string' ? entry.text.trim().slice(0, 1000) : '';
      return { sender, text };
    })
    .filter((entry) => entry.text.length > 0);
}

function normalizeAudioMimeType(rawMime: unknown): string {
  const cleaned = typeof rawMime === 'string' ? rawMime.split(';')[0].trim().toLowerCase() : '';
  const allowed = new Set([
    'audio/webm',
    'audio/ogg',
    'audio/mp4',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav',
    'audio/aac',
    'audio/flac',
    'audio/3gpp',
  ]);
  return allowed.has(cleaned) ? cleaned : 'audio/webm';
}

function isTransientGeminiError(err: unknown): boolean {
  const status = (err as { statusCode?: number; status?: number } | null)?.statusCode
    ?? (err as { status?: number } | null)?.status;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const raw = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    raw.includes('503') ||
    raw.includes('high demand') ||
    raw.includes('unavailable') ||
    raw.includes('resource_exhausted') ||
    raw.includes('429') ||
    raw.includes('timeout') ||
    raw.includes('econnreset')
  );
}

interface NonStreamingModelInteractionParams {
  model: string;
  input: Extract<Parameters<GoogleGenAI['interactions']['create']>[0], { model: string }>['input'];
  system_instruction?: string;
  generation_config?: Extract<
    Parameters<GoogleGenAI['interactions']['create']>[0],
    { model: string }
  >['generation_config'];
  response_format?: Extract<
    Parameters<GoogleGenAI['interactions']['create']>[0],
    { model: string }
  >['response_format'];
  store?: boolean;
}

async function createInteractionWithFallback(
  ai: GoogleGenAI,
  models: readonly string[],
  buildParams: (model: string, supportsLowThinking: boolean) => NonStreamingModelInteractionParams,
  options?: { maxAttemptsPerModel?: number; timeoutMs?: number },
) {
  const maxAttempts = options?.maxAttemptsPerModel ?? 2;
  const timeoutMs = options?.timeoutMs ?? 12_000;
  let lastError: unknown;
  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    const supportsLowThinking = model !== 'gemini-3.5-flash-lite';
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      let timerId: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          ai.interactions.create({
            ...buildParams(model, supportsLowThinking),
            stream: false,
          }),
          new Promise<never>((_, reject) => {
            timerId = setTimeout(() => reject(new Error('Verification timeout')), timeoutMs);
          }),
        ]);
      } catch (err) {
        lastError = err;
        if (!isTransientGeminiError(err)) {
          throw err;
        }
        if (attempt + 1 < maxAttempts) {
          await new Promise((r) => setTimeout(r, 300));
        }
      } finally {
        if (timerId !== undefined) clearTimeout(timerId);
      }
    }
  }
  throw lastError;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown AI error');
  const lower = raw.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 503,
      message: 'AI service key is not configured or invalid. Please check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (lower.includes('503') || lower.includes('high demand') || lower.includes('unavailable')) {
    return {
      status: 503,
      message: 'Verification server is experiencing high demand. Please try again in a few seconds.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message: 'AI service is busy right now. Please try again in a few seconds.',
    };
  }
  return {
    status: 502,
    message: 'Unable to reach verification service right now. Please try again.',
  };
}

async function startServer() {
  const app = express();

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/assistant/chat', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message || message.length > 2000) {
      res.status(400).json({ error: 'Message is required and must be under 2000 characters.' });
      return;
    }

    const language: 'hi' | 'en' = req.body?.language === 'en' ? 'en' : 'hi';
    const contextSummary =
      typeof req.body?.context === 'string' ? req.body.context.trim().slice(0, 6000) : '';
    const history = sanitizeHistory(req.body?.history);

    const transcriptBlock =
      history.length > 0
        ? [
            'Recent conversation:',
            ...history.map((m) => `${m.sender === 'user' ? 'User' : 'Matrix Assistant'}: ${m.text}`),
            '',
            `User now asks: ${message}`,
          ].join('\n')
        : message;

    try {
      const interaction = await createInteractionWithFallback(ai, CHAT_MODELS, (model, supportsLowThinking) => ({
        model,
        input: transcriptBlock,
        system_instruction: buildSystemInstruction(language, contextSummary),
        ...(supportsLowThinking ? { generation_config: { thinking_level: 'low' as const } } : {}),
        store: false,
      }));

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({ error: 'Matrix AI returned an empty response. Please try again.' });
        return;
      }

      res.json({ reply });
    } catch (err) {
      console.warn('Matrix Assistant chat fallback exhausted:', err instanceof Error ? err.message : 'Unknown error');
      const mapped = formatGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/assistant/voice', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
    if (!audioBase64 || audioBase64.length > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'Valid audio recording is required.' });
      return;
    }

    const mimeType = normalizeAudioMimeType(req.body?.mimeType);
    const language: 'hi' | 'en' = req.body?.language === 'en' ? 'en' : 'hi';
    const contextSummary =
      typeof req.body?.context === 'string' ? req.body.context.trim().slice(0, 6000) : '';
    const history = sanitizeHistory(req.body?.history);

    const historyHint =
      history.length > 0
        ? [
            'Recent conversation:',
            ...history.map((m) => `${m.sender === 'user' ? 'User' : 'Matrix Assistant'}: ${m.text}`),
          ].join('\n')
        : 'No previous messages.';

    const promptText = [
      historyHint,
      '',
      'Listen carefully to the attached audio clip from the user.',
      '1. Transcribe exactly what the user said (in Hindi, Hinglish, or English as spoken) into the "transcript" field. If the audio is completely silent or unintelligible, return an empty string "" for "transcript".',
      '2. Write a direct, helpful, natural spoken-style reply to everything the user said in the "reply" field.',
    ].join('\n');

    try {
      const interaction = await createInteractionWithFallback(ai, CHAT_MODELS, (model, supportsLowThinking) => ({
        model,
        input: [
          {
            type: 'audio',
            mime_type: mimeType,
            data: audioBase64,
          },
          {
            type: 'text',
            text: promptText,
          },
        ],
        system_instruction: buildSystemInstruction(language, contextSummary),
        ...(supportsLowThinking ? { generation_config: { thinking_level: 'low' as const } } : {}),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              transcript: {
                type: 'string',
                description: 'Exact words spoken by the user in the audio, or empty string if silent.',
              },
              reply: {
                type: 'string',
                description: 'Friendly concise assistant answer to what the user said.',
              },
            },
            required: ['transcript', 'reply'],
          },
        },
        store: false,
      }));

      const rawJson = interaction.output_text?.trim() || '{}';
      let parsed: { transcript?: string; reply?: string } = {};
      try {
        parsed = JSON.parse(rawJson) as { transcript?: string; reply?: string };
      } catch {
        parsed = { transcript: '', reply: rawJson };
      }

      const transcript = typeof parsed.transcript === 'string' ? parsed.transcript.trim() : '';
      const reply = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';

      if (!transcript && !reply) {
        res.status(422).json({
          error:
            language === 'hi'
              ? 'Koi awaaz clear sunai nahi di — Mic tap karke phir se boliye.'
              : 'Could not hear clear speech — tap Mic and speak again.',
        });
        return;
      }

      res.json({
        transcript: transcript || (language === 'hi' ? 'Voice message' : 'Voice message'),
        reply:
          reply ||
          (language === 'hi'
            ? 'Awaaz sunai nahi di, kripya phir se boliye.'
            : 'I could not hear clearly, please speak again.'),
      });
    } catch (err) {
      console.warn('Matrix Assistant voice fallback exhausted:', err instanceof Error ? err.message : 'Unknown error');
      const mapped = formatGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/wallet/verify-payment-proof', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Payment screenshot verification service is temporarily unavailable.',
      });
      return;
    }

    const imageDataUrl =
      typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
    const dataUrlMatch = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(
      imageDataUrl,
    );

    if (!dataUrlMatch || imageDataUrl.length > 500_000) {
      res.json({
        isPaymentProof: false,
        message: 'Send payment proof, not this stuff.',
      });
      return;
    }

    const rawMime = dataUrlMatch[1].toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const base64Data = dataUrlMatch[2];

    const verificationSystemPrompt = [
      'You are a strict payment proof image classifier for an esports wallet top-up system.',
      'Your job is to determine if an uploaded image is a GENUINE digital payment proof / UPI transaction receipt screenshot.',
      'Return isPaymentProof: true ONLY when the image is clearly a screenshot or receipt of a digital payment / money transfer (such as Google Pay / GPay, PhonePe, Paytm, FamPay, BHIM, Amazon Pay, Navi, SuperMoney, WhatsApp Pay, mobile banking app receipt, or bank transaction debit alert) showing payment confirmation, amount paid, transaction/UPI ID, or transfer receipt.',
      'Return isPaymentProof: false for EVERYTHING ELSE, including:',
      '- Selfies, portraits, faces, people, pets, landscapes, or regular camera photos',
      '- Gaming screenshots (Free Fire, BGMI, etc.)',
      '- Memes, wallpapers, cartoons, stickers, random text chats, or unrelated app screens',
      '- Blank, solid color, heavily blurred/unreadable images, or plain QR code banners with no payment receipt',
      'Always respond with valid JSON matching the requested schema.',
    ].join('\n');

    try {
      const interaction = await createInteractionWithFallback(
        ai,
        VERIFY_MODELS,
        (model, supportsLowThinking) => ({
          model,
          input: [
            {
              type: 'image',
              mime_type: mimeType,
              data: base64Data,
            },
            {
              type: 'text',
              text: 'Check whether this image is a genuine UPI or digital payment receipt screenshot. Respond strictly in JSON.',
            },
          ],
          system_instruction: verificationSystemPrompt,
          ...(supportsLowThinking ? { generation_config: { thinking_level: 'low' as const } } : {}),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                isPaymentProof: {
                  type: 'boolean',
                  description:
                    'True ONLY if this image is a real UPI/digital payment transaction screenshot or payment receipt.',
                },
                reason: {
                  type: 'string',
                  description: 'Short 1-sentence explanation.',
                },
              },
              required: ['isPaymentProof', 'reason'],
            },
          },
          store: false,
        }),
        { maxAttemptsPerModel: 1, timeoutMs: 8000 },
      );

      const rawJson = interaction.output_text?.trim() || '{}';
      let parsed: { isPaymentProof?: boolean; reason?: string } = {};
      try {
        parsed = JSON.parse(rawJson) as { isPaymentProof?: boolean; reason?: string };
      } catch {
        parsed = { isPaymentProof: false };
      }

      if (parsed.isPaymentProof === true) {
        res.json({ isPaymentProof: true });
        return;
      }

      res.json({
        isPaymentProof: false,
        message: 'Send payment proof, not this stuff.',
      });
    } catch (err) {
      console.warn('Payment proof verification fallback exhausted:', err instanceof Error ? err.message : 'Unknown error');
      const mapped = formatGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Matrix Arena server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Matrix Arena server:', err);
  process.exit(1);
});
