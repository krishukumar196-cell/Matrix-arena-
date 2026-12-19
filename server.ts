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
const MODEL_NAME = 'gemini-4-hydrogen';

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

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown AI error');
  const lower = raw.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 503,
      message: 'AI service key is not configured or invalid. Please check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message: 'AI assistant is busy right now. Please try again in a few seconds.',
    };
  }
  return {
    status: 502,
    message: 'Unable to reach Matrix AI right now. Please try again.',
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
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: transcriptBlock,
        system_instruction: buildSystemInstruction(language, contextSummary),
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({ error: 'Matrix AI returned an empty response. Please try again.' });
        return;
      }

      res.json({ reply });
    } catch (err) {
      console.error('Matrix Assistant chat error:', err);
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
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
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
        generation_config: {
          thinking_level: 'low',
        },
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
      });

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
      console.error('Matrix Assistant voice error:', err);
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
