import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import {
  ArrowLeft,
  ArrowUpRight,
  Bot,
  ChevronRight,
  Coins,
  CreditCard,
  Gamepad2,
  Loader2,
  Mic,
  ReceiptText,
  RefreshCw,
  Send,
  Square,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../hooks/useAuth';
import {
  usePaymentSettings,
  useUserWalletTopups,
  useUserWalletWithdrawals,
  useWalletBalance,
} from '../hooks/useWallet';
import {
  buildAssistantContextSummary,
  generateAssistantReply,
  getQuickPrompts,
  type AssistantDataSnapshot,
  type AssistantLanguage,
  type AssistantMessage,
  type QuickPromptId,
} from '../lib/assistant';
import {
  addNativeVoiceStateListener,
  cancelNativeAndroidVoiceRecognition,
  isNativeAndroid,
  speakNativeAndroid,
  startNativeAndroidVoiceRecognition,
  stopNativeAndroidSpeaking,
  stopNativeAndroidVoiceRecognition,
} from '../lib/matrixVoice';
import type { MatchResult, Registration, Tournament } from '../types/models';

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  0: { transcript: string };
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<SpeechRecognitionResultLike> }) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

type VoiceMode = 'idle' | 'requesting' | 'speech' | 'recording' | 'processing';

const MAX_RECORDING_SECONDS = 25;

const PROMPT_ICONS: Record<QuickPromptId, React.ComponentType<{ className?: string }>> = {
  balance: Coins,
  transactions: ReceiptText,
  upcoming_matches: Gamepad2,
  withdraw_status: ArrowUpRight,
  winnings: Trophy,
  pending_topups: CreditCard,
};

function getConfiguredBackendBase(): string | null {
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (Capacitor.isNativePlatform()) {
    return null;
  }
  return '';
}

function getSpeechConstructor(): SpeechRecognitionConstructor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read audio recording'));
    reader.readAsDataURL(blob);
  });
}

function stripSpeechFormatting(text: string): string {
  return text
    .replace(/[*#_`~]/g, '')
    .replace(/[•·]/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function AssistantPage() {
  const location = useLocation();
  const { user, profile, authReady } = useAuth();
  const { balance } = useWalletBalance();
  const { settings } = usePaymentSettings();
  const { topups } = useUserWalletTopups();
  const { withdrawals } = useUserWalletWithdrawals();

  const [language, setLanguage] = useState<AssistantLanguage>('hi');
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [tournamentsById, setTournamentsById] = useState<Record<string, Tournament>>({});
  const [matchResults, setMatchResults] = useState<MatchResult[]>([]);
  const [refreshTick, setRefreshTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState(false);

  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>('idle');
  const [nativeListening, setNativeListening] = useState(false);
  const [voiceLevel, setVoiceLevel] = useState(0.3);
  const [partialVoiceText, setPartialVoiceText] = useState('');
  const [recordingSec, setRecordingSec] = useState(0);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);

  const messagesRef = useRef<AssistantMessage[]>([]);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const voiceHandledRef = useRef(false);
  const finalVoiceSentRef = useRef(false);
  const interimTranscriptRef = useRef('');
  const cancelRecordingRef = useRef(false);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    if (!isNativeAndroid()) return;
    let cleanup: (() => void) | null = null;
    let cancelled = false;
    void addNativeVoiceStateListener((event) => {
      if (cancelled) return;
      if (event.state === 'listening' || event.state === 'speaking') {
        setNativeListening(true);
        setVoiceMode('speech');
        if (typeof event.level === 'number') setVoiceLevel(event.level);
        setVoiceNotice(null);
      } else if (event.state === 'rms') {
        if (typeof event.level === 'number') setVoiceLevel(event.level);
      } else if (event.state === 'partial') {
        const txt = event.transcript?.trim() || '';
        if (txt) {
          setPartialVoiceText(txt);
          setInputText(txt);
        }
        setVoiceLevel(0.75);
      } else if (event.state === 'processing') {
        setVoiceMode('processing');
        setVoiceLevel(0.25);
      } else if (event.state === 'idle') {
        setNativeListening(false);
        setVoiceLevel(0.3);
      }
    }).then((unsub) => {
      if (cancelled) unsub();
      else cleanup = unsub;
    });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  useEffect(() => {
    if (!authReady || !db || !user) {
      setRegistrations([]);
      setTournamentsById({});
      setMatchResults([]);
      return;
    }

    const regQuery = query(
      collection(db, 'registrations'),
      where('userId', '==', user.uid),
      limit(50),
    );
    const unsubRegs = onSnapshot(
      regQuery,
      async (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Registration, 'id'>) }))
          .sort(
            (a, b) =>
              (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
          );
        setRegistrations(list);

        const uniqueIds = Array.from(new Set(list.map((r) => r.tournamentId)));
        const map: Record<string, Tournament> = {};
        await Promise.all(
          uniqueIds.map(async (tid) => {
            try {
              const tSnap = await getDoc(doc(db!, 'tournaments', tid));
              if (tSnap.exists()) {
                map[tid] = { id: tSnap.id, ...(tSnap.data() as Omit<Tournament, 'id'>) };
              }
            } catch {
              // Ignore unavailable tournament docs
            }
          }),
        );
        setTournamentsById(map);
      },
      () => {},
    );

    const resQuery = query(
      collection(db, 'match_results'),
      where('userId', '==', user.uid),
      limit(50),
    );
    const unsubResults = onSnapshot(
      resQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<MatchResult, 'id'>) }))
          .sort(
            (a, b) =>
              (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
          );
        setMatchResults(list);
      },
      () => {},
    );

    return () => {
      unsubRegs();
      unsubResults();
    };
  }, [authReady, user, refreshTick]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  const stopSpeaking = useCallback(() => {
    void stopNativeAndroidSpeaking();
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore synthesis cancel errors
    }
  }, []);

  const speakReply = useCallback(
    (text: string) => {
      if (!autoSpeak) return;
      const clean = stripSpeechFormatting(text);
      if (!clean) return;

      if (isNativeAndroid()) {
        void speakNativeAndroid(clean, language);
        return;
      }

      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(clean);
        utterance.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
        utterance.rate = 1.02;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Ignore TTS failures on unsupported browsers
      }
    },
    [autoSpeak, language],
  );

  const cleanupAudioResources = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelRecordingRef.current = true;
      if (isNativeAndroid()) {
        void cancelNativeAndroidVoiceRecognition();
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      cleanupAudioResources();
      stopSpeaking();
    };
  }, [cleanupAudioResources, stopSpeaking]);

  const playerName = useMemo(() => {
    return profile?.ffIgn || profile?.fullName || user?.displayName || 'Player';
  }, [profile?.ffIgn, profile?.fullName, user?.displayName]);

  const snapshot: AssistantDataSnapshot = useMemo(
    () => ({
      isSignedIn: Boolean(user),
      playerName,
      ffIgn: profile?.ffIgn,
      balance,
      minWithdrawPoints: settings?.minWithdraw ?? 10,
      topups,
      withdrawals,
      registrations,
      tournamentsById,
      matchResults,
    }),
    [
      user,
      playerName,
      profile?.ffIgn,
      balance,
      settings?.minWithdraw,
      topups,
      withdrawals,
      registrations,
      tournamentsById,
      matchResults,
    ],
  );

  const contextSummary = useMemo(() => buildAssistantContextSummary(snapshot), [snapshot]);
  const quickPrompts = useMemo(() => getQuickPrompts(language), [language]);

  const sendQuery = useCallback(
    async (rawText: string, shouldSpeak = false) => {
      const clean = rawText.trim();
      if (!clean || sending) return;

      stopSpeaking();
      setVoiceNotice(null);
      setInputText('');

      const now = Date.now();
      const userMsg: AssistantMessage = {
        id: `u_${now}_${Math.random().toString(36).slice(2, 7)}`,
        sender: 'user',
        text: clean,
        timestampMs: now,
      };

      const historyPayload = messagesRef.current.slice(-8).map((m) => ({
        sender: m.sender,
        text: m.text,
      }));

      setMessages((prev) => [...prev, userMsg]);

      const apiBase = getConfiguredBackendBase();

      // Standalone Capacitor APK without a separate public backend uses our instant on-device assistant
      if (apiBase === null) {
        const localReply = generateAssistantReply(clean, snapshot, language);
        const botMsg: AssistantMessage = {
          id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          sender: 'assistant',
          text: localReply,
          timestampMs: Date.now(),
        };
        setMessages((prev) => [...prev, botMsg]);
        if (shouldSpeak) {
          speakReply(localReply);
        }
        return;
      }

      setSending(true);
      try {
        const res = await fetch(`${apiBase}/api/assistant/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: clean,
            language,
            history: historyPayload,
            context: contextSummary,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
        if (!res.ok || !data.reply) {
          throw new Error(data.error || 'Matrix AI could not respond right now.');
        }

        const botMsg: AssistantMessage = {
          id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          sender: 'assistant',
          text: data.reply,
          timestampMs: Date.now(),
        };
        setMessages((prev) => [...prev, botMsg]);
        if (shouldSpeak) {
          speakReply(data.reply);
        }
      } catch (err) {
        // In native APK builds, gracefully fall back to on-device reply if the external server is unreachable
        if (Capacitor.isNativePlatform()) {
          const fallbackReply = generateAssistantReply(clean, snapshot, language);
          const botMsg: AssistantMessage = {
            id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            sender: 'assistant',
            text: fallbackReply,
            timestampMs: Date.now(),
          };
          setMessages((prev) => [...prev, botMsg]);
          if (shouldSpeak) {
            speakReply(fallbackReply);
          }
        } else {
          const msg =
            err instanceof Error && err.message
              ? err.message
              : language === 'hi'
                ? 'AI se connect nahi ho paya — internet check karke dobara try karein.'
                : 'Could not reach Matrix AI — please check your connection and try again.';
          setVoiceNotice(msg);
        }
      } finally {
        setSending(false);
      }
    },
    [contextSummary, language, sending, snapshot, speakReply, stopSpeaking],
  );

  const sendRecordedAudio = useCallback(
    async (audioBlob: Blob, mimeType: string) => {
      const apiBase = getConfiguredBackendBase();
      if (apiBase === null) {
        setVoiceMode('idle');
        setVoiceNotice(
          language === 'hi'
            ? 'Voice recognition ke liye Mic par dobara tap karein.'
            : 'Please tap the Mic button again for voice input.',
        );
        return;
      }

      if (audioBlob.size < 800) {
        setVoiceMode('idle');
        setVoiceNotice(
          language === 'hi'
            ? 'Awaaz bahut choti thi — Mic tap karke clearly boliye.'
            : 'Recording was too short — tap Mic and speak clearly.',
        );
        return;
      }

      setVoiceMode('processing');
      setSending(true);
      setVoiceNotice(
        language === 'hi' ? 'Aapki awaaz samajh raha hu...' : 'Understanding your voice...',
      );

      try {
        const audioBase64 = await blobToBase64(audioBlob);
        const historyPayload = messagesRef.current.slice(-8).map((m) => ({
          sender: m.sender,
          text: m.text,
        }));

        const res = await fetch(`${apiBase}/api/assistant/voice`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64,
            mimeType: mimeType || audioBlob.type || 'audio/webm',
            language,
            history: historyPayload,
            context: contextSummary,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          transcript?: string;
          reply?: string;
          error?: string;
        };

        if (!res.ok || !data.reply) {
          throw new Error(data.error || 'Voice reply failed.');
        }

        const now = Date.now();
        const userMsg: AssistantMessage = {
          id: `u_${now}_${Math.random().toString(36).slice(2, 7)}`,
          sender: 'user',
          text: data.transcript || 'Voice message',
          timestampMs: now,
        };
        const botMsg: AssistantMessage = {
          id: `a_${now + 1}_${Math.random().toString(36).slice(2, 7)}`,
          sender: 'assistant',
          text: data.reply,
          timestampMs: now + 1,
        };

        setMessages((prev) => [...prev, userMsg, botMsg]);
        setVoiceNotice(null);
        speakReply(data.reply);
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : language === 'hi'
              ? 'Voice reply me dikkat aayi — dobara Mic tap karke boliye.'
              : 'Could not process voice input — please tap Mic again.';
        setVoiceNotice(msg);
      } finally {
        setSending(false);
        setVoiceMode('idle');
      }
    },
    [contextSummary, language, speakReply],
  );

  const startMediaRecording = useCallback(
    (stream: MediaStream) => {
      if (typeof MediaRecorder === 'undefined') {
        stream.getTracks().forEach((t) => t.stop());
        setVoiceMode('idle');
        setVoiceNotice(
          language === 'hi'
            ? 'Is device par audio recording supported nahi hai, kripya type karein.'
            : 'Audio recording is not supported on this device; please type.',
        );
        return;
      }

      const preferredMime = pickRecorderMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      cancelRecordingRef.current = false;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (recordTimerRef.current !== null) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;

        if (cancelRecordingRef.current) {
          audioChunksRef.current = [];
          setVoiceMode('idle');
          return;
        }

        const mime = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        audioChunksRef.current = [];
        void sendRecordedAudio(blob, mime);
      };

      recorder.onerror = () => {
        cleanupAudioResources();
        setVoiceMode('idle');
        setVoiceNotice(
          language === 'hi'
            ? 'Mic recording me dikkat aayi, dubara tap karein.'
            : 'Microphone recording error, please tap again.',
        );
      };

      setRecordingSec(0);
      setVoiceMode('recording');
      setVoiceNotice(
        language === 'hi'
          ? 'Bolna shuru karein... bolne ke baad Send button dabaye'
          : 'Listening... tap Send when you finish speaking',
      );
      recorder.start(250);

      recordTimerRef.current = window.setInterval(() => {
        setRecordingSec((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORDING_SECONDS && recorder.state === 'recording') {
            recorder.stop();
          }
          return next;
        });
      }, 1000);
    },
    [cleanupAudioResources, language, sendRecordedAudio],
  );

  const launchBrowserSpeech = useCallback(
    (SpeechCtor: SpeechRecognitionConstructor) => {
      const recognition = new SpeechCtor();
      recognition.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      finalVoiceSentRef.current = false;
      interimTranscriptRef.current = '';

      recognition.onresult = (event) => {
        let fullTranscript = '';
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i += 1) {
          const res = event.results[i];
          const piece = res?.[0]?.transcript ?? '';
          fullTranscript += piece;
          if (res?.isFinal) {
            hasFinal = true;
          }
        }
        const cleaned = fullTranscript.trim();
        if (cleaned) {
          interimTranscriptRef.current = cleaned;
          setPartialVoiceText(cleaned);
          setVoiceLevel(hasFinal ? 0.4 : 0.78);
          setInputText(cleaned);
          if (hasFinal && !finalVoiceSentRef.current) {
            finalVoiceSentRef.current = true;
            setVoiceMode('idle');
            setPartialVoiceText('');
            try {
              recognition.stop();
            } catch {
              // Ignore
            }
            void sendQuery(cleaned, true);
          }
        }
      };

      recognition.onerror = async (event) => {
        const errCode = event?.error || '';
        recognitionRef.current = null;

        if (errCode === 'aborted') {
          setVoiceMode('idle');
          return;
        }

        // On Web builds (where /api/assistant/voice exists), seamlessly fall back to MediaRecorder
        if (
          getConfiguredBackendBase() !== null &&
          (errCode === 'service-not-allowed' ||
            errCode === 'audio-capture' ||
            errCode === 'network') &&
          navigator.mediaDevices?.getUserMedia &&
          typeof MediaRecorder !== 'undefined'
        ) {
          try {
            const fallbackStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            startMediaRecording(fallbackStream);
            return;
          } catch {
            // Fall through to notice
          }
        }

        setVoiceMode('idle');
        if (errCode === 'no-speech') {
          setVoiceNotice(
            language === 'hi'
              ? 'Koi awaaz sunai nahi di — Mic dabakar phir se boliye.'
              : 'No speech detected — tap Mic and speak again.',
          );
          return;
        }
        setVoiceNotice(
          language === 'hi'
            ? 'Mic sunne me dikkat aayi — Mic dubara tap karein.'
            : 'Unable to capture voice input — tap Mic again.',
        );
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        setPartialVoiceText('');
        setVoiceMode((prev) => (prev === 'speech' ? 'idle' : prev));
        if (!finalVoiceSentRef.current && interimTranscriptRef.current) {
          const spoken = interimTranscriptRef.current;
          interimTranscriptRef.current = '';
          finalVoiceSentRef.current = true;
          void sendQuery(spoken, true);
        }
      };

      recognitionRef.current = recognition;
      setPartialVoiceText('');
      setVoiceLevel(0.4);
      setVoiceMode('speech');
      setVoiceNotice(null);
      recognition.start();
    },
    [language, sendQuery, startMediaRecording],
  );

  const stopAndSendRecording = useCallback(() => {
    if (isNativeAndroid() && nativeListening) {
      void stopNativeAndroidVoiceRecognition();
      return;
    }
    if (voiceMode === 'speech' && recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      cancelRecordingRef.current = false;
      mediaRecorderRef.current.stop();
    }
  }, [nativeListening, voiceMode]);

  const cancelVoiceCapture = useCallback(() => {
    setPartialVoiceText('');
    if (isNativeAndroid() && (nativeListening || voiceMode === 'requesting' || voiceMode === 'speech')) {
      setNativeListening(false);
      setVoiceMode('idle');
      setVoiceNotice(null);
      void cancelNativeAndroidVoiceRecognition();
      return;
    }
    if (voiceMode === 'recording' && mediaRecorderRef.current) {
      cancelRecordingRef.current = true;
      if (mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setVoiceNotice(null);
      return;
    }
    if (voiceMode === 'speech' && recognitionRef.current) {
      finalVoiceSentRef.current = true;
      interimTranscriptRef.current = '';
      recognitionRef.current.stop();
      setVoiceMode('idle');
      setVoiceNotice(null);
    }
  }, [nativeListening, voiceMode]);

  const handleMicTap = useCallback(async () => {
    stopSpeaking();
    setVoiceNotice(null);
    setPartialVoiceText('');

    if (isNativeAndroid() && (nativeListening || voiceMode === 'speech')) {
      void stopNativeAndroidVoiceRecognition();
      return;
    }

    if (voiceMode === 'speech' && recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }

    if (voiceMode === 'recording') {
      stopAndSendRecording();
      return;
    }

    if (voiceMode === 'requesting' || voiceMode === 'processing' || sending) {
      return;
    }

    // Native Android APK: Headless SpeechRecognizer + custom lime-green MATRIX listener UI (no Google logo modal!)
    if (isNativeAndroid()) {
      setVoiceMode('requesting');
      setPartialVoiceText('');
      setVoiceLevel(0.35);
      try {
        const res = await startNativeAndroidVoiceRecognition(language);
        setNativeListening(false);
        setVoiceMode('idle');
        setPartialVoiceText('');
        if (res && res.transcript.trim()) {
          void sendQuery(res.transcript.trim(), true);
          return;
        }
        if (res?.cancelled) {
          setVoiceNotice(null);
          return;
        }
        setVoiceNotice(
          language === 'hi'
            ? 'Koi awaaz sunai nahi di — Mic tap karke phir se boliye.'
            : 'No speech detected — tap Mic and speak again.',
        );
        return;
      } catch (err) {
        setNativeListening(false);
        setVoiceMode('idle');
        setPartialVoiceText('');
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('PERMISSION_DENIED')) {
          setVoiceNotice(
            language === 'hi'
              ? 'Mic permission deny ho gayi. Phone Settings → Matrix Arena → Permissions me Microphone Allow karein.'
              : 'Microphone permission was denied. Enable Microphone in Android App Settings.',
          );
          return;
        }
        // If native plugin unavailable on older APK, fall through to Web Speech / MediaRecorder below
      }
    }

    const SpeechCtor = getSpeechConstructor();
    const hasBackend = getConfiguredBackendBase() !== null;

    if (!navigator.mediaDevices?.getUserMedia) {
      if (SpeechCtor) {
        try {
          launchBrowserSpeech(SpeechCtor);
          return;
        } catch {
          // Fall through
        }
      }
      setVoiceNotice(
        language === 'hi'
          ? 'Is browser me mic supported nahi hai, kripya Chrome ya Android APK use karein.'
          : 'Microphone is not supported in this browser; please use Chrome or the Android APK.',
      );
      return;
    }

    // Explicitly trigger browser Microphone Permission Popup on tap
    setVoiceMode('requesting');
    setVoiceNotice(
      language === 'hi'
        ? 'Microphone permission Allow karein...'
        : 'Please tap Allow on the Microphone permission popup...',
    );

    let grantedStream: MediaStream;
    try {
      grantedStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      setVoiceMode('idle');
      const errName = err instanceof DOMException ? err.name : '';
      const inIframe = window.self !== window.top;
      if (inIframe) {
        setVoiceNotice(
          language === 'hi'
            ? 'Preview frame me mic blocked hai — Chrome browser ya Android APK me kholkar Mic tap karein.'
            : 'Mic is blocked inside preview frame — open in your phone browser or Android APK and tap Mic.',
        );
        return;
      }
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setVoiceNotice(
          language === 'hi'
            ? 'Mic permission deny ho gayi. Phone/Browser Settings me Microphone Allow karein aur dubara tap karein.'
            : 'Microphone permission was denied. Enable Microphone in phone/browser settings and tap again.',
        );
        return;
      }
      setVoiceNotice(
        language === 'hi'
          ? 'Microphone start nahi ho paya — kripya dubara tap karein.'
          : 'Could not start microphone — please tap again.',
      );
      return;
    }

    // Prefer SpeechRecognition when available; use MediaRecorder + Gemini Audio on web when SpeechRecognition is missing
    if (SpeechCtor) {
      grantedStream.getTracks().forEach((t) => t.stop());
      try {
        launchBrowserSpeech(SpeechCtor);
        return;
      } catch {
        if (hasBackend) {
          try {
            const retryStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            startMediaRecording(retryStream);
            return;
          } catch {
            // Fall through
          }
        }
      }
    } else if (hasBackend) {
      startMediaRecording(grantedStream);
      return;
    } else {
      grantedStream.getTracks().forEach((t) => t.stop());
    }

    setVoiceMode('idle');
    setVoiceNotice(
      language === 'hi'
        ? 'Mic start nahi ho paya — dubara tap karein ya type karein.'
        : 'Could not start voice mic — tap again or type.',
    );
  }, [
    language,
    launchBrowserSpeech,
    sending,
    sendQuery,
    startMediaRecording,
    stopAndSendRecording,
    stopSpeaking,
    voiceMode,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuery(inputText, false);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setRefreshTick((t) => t + 1);
    window.setTimeout(() => {
      setRefreshing(false);
      setRefreshNotice(true);
      window.setTimeout(() => setRefreshNotice(false), 1800);
    }, 450);
  };

  const toggleLanguage = () => {
    setVoiceNotice(null);
    setLanguage((prev) => (prev === 'hi' ? 'en' : 'hi'));
  };

  const toggleAutoSpeak = () => {
    setAutoSpeak((prev) => {
      if (prev) stopSpeaking();
      return !prev;
    });
  };

  useEffect(() => {
    const wantVoice = new URLSearchParams(location.search).get('voice') === '1';
    if (wantVoice && !voiceHandledRef.current) {
      voiceHandledRef.current = true;
      setVoiceNotice(
        language === 'hi'
          ? 'Niche Mic button tap karein, permission Allow karein aur kuch bhi boliye'
          : 'Tap the Mic button below, allow permission, and speak anything',
      );
    }
  }, [location.search, language]);

  const returnTo = (location.state as { from?: string } | null)?.from || '/profile';
  const isListening =
    nativeListening || voiceMode === 'speech' || voiceMode === 'recording';
  const showMatrixListener = isListening || voiceMode === 'requesting';
  const barClasses = useMemo(() => {
    const level = Math.max(0.2, Math.min(1, voiceLevel));
    const weights = [0.45, 0.75, 1.0, 0.85, 0.55];
    return weights.map((w) => {
      const h = level * w;
      if (h > 0.78) return 'h-9';
      if (h > 0.58) return 'h-7';
      if (h > 0.4) return 'h-5';
      return 'h-3';
    });
  }, [voiceLevel]);

  return (
    <div className="max-w-2xl mx-auto h-[100dvh] md:h-[calc(100vh-8rem)] flex flex-col bg-[#07080A] md:bg-[#0C0E13] md:border md:border-[#242A37] md:rounded-3xl md:overflow-hidden">
      {/* Top Assistant Header */}
      <header className="shrink-0 z-30 pt-[env(safe-area-inset-top)] bg-[#0C0E13]/95 backdrop-blur-md border-b border-[#242A37]">
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              to={returnTo}
              aria-label="Back"
              className="w-9 h-9 rounded-full bg-[#191E28] hover:bg-[#232936] active:scale-95 border border-[#31394A] flex items-center justify-center text-white transition-all shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </Link>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-2xl font-bold tracking-wide text-white truncate">
                Matrix Assistant
              </h1>
            </div>
          </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleAutoSpeak}
            aria-label={autoSpeak ? 'Mute voice replies' : 'Enable voice replies'}
            className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors ${
              autoSpeak
                ? 'bg-[#191E28] border-[#C6FF2E]/50 text-[#C6FF2E]'
                : 'bg-[#191E28] border-[#31394A] text-slate-400'
            }`}
          >
            {autoSpeak ? (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            aria-label="Refresh personal data"
            className="w-9 h-9 rounded-full bg-[#191E28] hover:bg-[#232936] border border-[#31394A] flex items-center justify-center text-[#C6FF2E] shrink-0 transition-colors"
          >
            <RefreshCw
              className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
        </div>
      </header>

      {refreshNotice && (
        <div className="shrink-0 px-4 pt-2">
          <p className="text-[11px] text-emerald-400 text-right font-medium">
            {language === 'hi' ? 'Live data sync ho gaya' : 'Live data synced'}
          </p>
        </div>
      )}

      {/* Chat Thread + Quick Prompts */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {/* Initial Greeting Bubble */}
        <div className="flex items-end gap-2.5">
          <div
            aria-hidden="true"
            className="w-8 h-8 rounded-full bg-gradient-to-br from-[#C6FF2E] to-[#9BE814] flex items-center justify-center text-[#07080A] font-bold shadow-[0_4px_14px_rgba(198,255,46,0.35)] shrink-0"
          >
            <Bot className="w-4 h-4" />
          </div>
          <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-[#161B26] border border-[#2B3344] px-4 py-3 text-sm leading-relaxed text-slate-100 shadow-sm">
            {language === 'hi' ? (
              <>
                Namaste <span className="font-bold text-[#C6FF2E]">{playerName}</span>! Mic par tap
                karke ya likhkar apne wallet, matches, Free Fire tips ya kuch bhi poochiye.
              </>
            ) : (
              <>
                Hello <span className="font-bold text-[#C6FF2E]">{playerName}</span>! Tap the Mic or
                type to ask about your wallet, matches, Free Fire tips, or anything else.
              </>
            )}
          </div>
        </div>

        {/* Sign-in Prompt when Signed Out */}
        {authReady && !user && (
          <div className="ml-10 rounded-2xl bg-[#11141B] border border-amber-500/35 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-300">
              {language === 'hi'
                ? 'Apna live balance aur booked matches dekhne ke liye Sign In karein.'
                : 'Sign in to let the assistant read your live wallet balance and booked matches.'}
            </p>
            <Link
              to="/auth"
              state={{ from: '/assistant' }}
              className="inline-flex items-center justify-center min-h-[38px] px-4 rounded-xl bg-gradient-to-r from-[#C6FF2E] to-[#9BE814] text-[#07080A] text-xs font-bold whitespace-nowrap shrink-0"
            >
              Sign In
            </Link>
          </div>
        )}

        {/* Quick Suggestion Chips */}
        <div className="pl-10 flex flex-wrap gap-2">
          {quickPrompts.map((prompt) => {
            const Icon = PROMPT_ICONS[prompt.id];
            return (
              <button
                key={prompt.id}
                type="button"
                disabled={sending}
                onClick={() => void sendQuery(prompt.query, false)}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-full bg-[#131722] hover:bg-[#1C2230] border border-[#2B3344] hover:border-[#C6FF2E]/60 text-xs sm:text-[13px] font-medium text-white transition-colors text-left disabled:opacity-50"
              >
                <Icon className="w-3.5 h-3.5 text-[#C6FF2E] shrink-0" aria-hidden="true" />
                <span>{prompt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Conversation Messages */}
        {messages.map((msg) =>
          msg.sender === 'user' ? (
            <div key={msg.id} className="flex justify-end">
              <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-gradient-to-r from-[#C6FF2E] to-[#9BE814] text-[#07080A] font-semibold px-4 py-2.5 text-sm shadow-sm whitespace-pre-line">
                {msg.text}
              </div>
            </div>
          ) : (
            <div key={msg.id} className="flex items-end gap-2.5">
              <div
                aria-hidden="true"
                className="w-8 h-8 rounded-full bg-gradient-to-br from-[#C6FF2E] to-[#9BE814] flex items-center justify-center text-[#07080A] font-bold shrink-0"
              >
                <Bot className="w-4 h-4" />
              </div>
              <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-[#161B26] border border-[#2B3344] px-4 py-3 text-sm leading-relaxed text-slate-100 whitespace-pre-line tabular-nums space-y-2">
                <div>{msg.text}</div>
                <button
                  type="button"
                  onClick={() => speakReply(msg.text)}
                  aria-label="Listen to reply"
                  className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-[#C6FF2E] transition-colors"
                >
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{language === 'hi' ? 'Sunein' : 'Listen'}</span>
                </button>
              </div>
            </div>
          ),
        )}

        {/* AI Thinking Indicator */}
        {sending && (
          <div className="flex items-end gap-2.5">
            <div
              aria-hidden="true"
              className="w-8 h-8 rounded-full bg-gradient-to-br from-[#C6FF2E] to-[#9BE814] flex items-center justify-center text-[#07080A] font-bold shrink-0"
            >
              <Loader2 className="w-4 h-4 animate-spin" />
            </div>
            <div className="rounded-2xl rounded-bl-sm bg-[#161B26] border border-[#2B3344] px-4 py-3 text-xs text-slate-300">
              {language === 'hi' ? 'Matrix AI jawab bana raha hai...' : 'Matrix AI is replying...'}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Matrix Lime-Green In-App Voice Listener Modal (Replaces Google Popup) */}
      {showMatrixListener && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Matrix Voice Listener"
          className="fixed inset-0 z-50 bg-[#07080A]/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-[#0C0F16] border border-[#C6FF2E]/65 shadow-[0_0_48px_rgba(198,255,46,0.18)] p-6 text-center space-y-5">
            <div className="space-y-1.5">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-[#C6FF2E]/12 border border-[#C6FF2E]/60 shadow-[0_0_24px_rgba(198,255,46,0.3)] mx-auto animate-pulse">
                <Mic className="w-7 h-7 text-[#C6FF2E]" aria-hidden="true" />
              </div>
              <div className="font-display text-4xl font-bold tracking-[0.24em] text-[#C6FF2E] drop-shadow-[0_0_16px_rgba(198,255,46,0.4)]">
                MATRIX
              </div>
              <p className="text-xs font-medium text-slate-300">
                {voiceMode === 'requesting' && !nativeListening
                  ? language === 'hi'
                    ? 'Mic ready ho raha hai...'
                    : 'Starting microphone...'
                  : language === 'hi'
                    ? 'Sun raha hu... apna sawal boliye'
                    : 'Listening... speak your question'}
              </p>
            </div>

            {/* Reactive Lime-Green Equalizer Bars */}
            <div
              aria-hidden="true"
              className="h-11 flex items-center justify-center gap-2"
            >
              {barClasses.map((heightCls, idx) => (
                <span
                  key={idx}
                  className={`w-2 rounded-full bg-[#C6FF2E] transition-all duration-150 ${heightCls}`}
                />
              ))}
            </div>

            {partialVoiceText ? (
              <div className="rounded-2xl bg-[#131822] border border-[#C6FF2E]/35 px-4 py-2.5 text-sm font-medium text-white min-h-[44px] flex items-center justify-center">
                {partialVoiceText}
              </div>
            ) : voiceMode === 'recording' ? (
              <div className="text-xs font-mono tabular-nums text-[#C6FF2E]">
                0:{String(recordingSec).padStart(2, '0')}
              </div>
            ) : null}

            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={cancelVoiceCapture}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#161B25] hover:bg-[#1F2634] border border-[#2C3547] text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                onClick={stopAndSendRecording}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-[#07080A] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{language === 'hi' ? 'Bhejein' : 'Send'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Composer Bar */}
      <div className="shrink-0 z-20 bg-[#0C0E13]/96 backdrop-blur-md border-t border-[#242A37] px-3 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+0.65rem)] space-y-2">
        {voiceNotice && !showMatrixListener && (
          <p
            role="status"
            className={`text-[11px] px-2 font-medium ${
              isListening ? 'text-emerald-300' : 'text-[#D9FF6E]'
            }`}
          >
            {voiceNotice}
          </p>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLanguage}
            aria-label={
              language === 'hi' ? 'Switch language to English' : 'Switch language to Hinglish'
            }
            className="w-11 h-11 rounded-full bg-[#191E28] hover:bg-[#222835] border border-[#343D50] text-xs font-bold text-white flex items-center justify-center shrink-0 transition-colors"
          >
            {language === 'hi' ? 'हि' : 'EN'}
          </button>

          <button
            type="button"
            onClick={() => void handleMicTap()}
            disabled={voiceMode === 'processing' || sending}
            aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
            className={`w-11 h-11 rounded-full border flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 ${
              isListening
                ? 'bg-[#C6FF2E] border-[#C6FF2E] text-[#07080A] animate-pulse'
                : voiceMode === 'requesting' || voiceMode === 'processing'
                  ? 'bg-[#C6FF2E]/20 border-[#C6FF2E] text-[#C6FF2E]'
                  : 'bg-[#191E28] hover:bg-[#222835] border-[#343D50] text-[#C6FF2E]'
            }`}
          >
            {voiceMode === 'requesting' || voiceMode === 'processing' ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : isListening ? (
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            ) : (
              <Mic className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            disabled={sending}
            placeholder={language === 'hi' ? 'Boliye ya likhiye...' : 'Speak or type...'}
            aria-label="Ask Matrix Arena Assistant"
            className="flex-1 min-w-0 h-11 px-4 rounded-full bg-[#131722] border border-[#31394A] focus:border-[#C6FF2E] focus:outline-none text-sm text-white placeholder:text-slate-400"
          />

          <button
            type="submit"
            disabled={sending || !inputText.trim()}
            aria-label="Send message"
            className="w-11 h-11 rounded-full bg-gradient-to-br from-[#C6FF2E] to-[#9BE814] hover:brightness-110 disabled:opacity-45 text-[#07080A] font-bold flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(198,255,46,0.35)] transition-all active:scale-95"
          >
            <ChevronRight className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}
