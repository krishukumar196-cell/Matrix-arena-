import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Bot,
  ChevronRight,
  Coins,
  CreditCard,
  Gamepad2,
  Mic,
  MicOff,
  ReceiptText,
  RefreshCw,
  Trophy,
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
  generateAssistantReply,
  getQuickPrompts,
  type AssistantDataSnapshot,
  type AssistantLanguage,
  type AssistantMessage,
  type QuickPromptId,
} from '../lib/assistant';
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

const PROMPT_ICONS: Record<QuickPromptId, React.ComponentType<{ className?: string }>> = {
  balance: Coins,
  transactions: ReceiptText,
  upcoming_matches: Gamepad2,
  withdraw_status: ArrowUpRight,
  winnings: Trophy,
  pending_topups: CreditCard,
};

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
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const voiceHandledRef = useRef(false);
  const finalVoiceSentRef = useRef(false);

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
      () => {
        // Keep assistant read-only resilient
      },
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
      () => {
        // Keep assistant read-only resilient
      },
    );

    return () => {
      unsubRegs();
      unsubResults();
    };
  }, [authReady, user, refreshTick]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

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

  const quickPrompts = useMemo(() => getQuickPrompts(language), [language]);

  const sendQuery = useCallback(
    (rawText: string) => {
      const clean = rawText.trim();
      if (!clean) return;
      setVoiceNotice(null);

      const now = Date.now();
      const userMsg: AssistantMessage = {
        id: `u_${now}_${Math.random().toString(36).slice(2, 7)}`,
        sender: 'user',
        text: clean,
        timestampMs: now,
      };
      const replyText = generateAssistantReply(clean, snapshot, language);
      const botMsg: AssistantMessage = {
        id: `a_${now + 1}_${Math.random().toString(36).slice(2, 7)}`,
        sender: 'assistant',
        text: replyText,
        timestampMs: now + 1,
      };

      setMessages((prev) => [...prev, userMsg, botMsg]);
      setInputText('');
    },
    [snapshot, language],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendQuery(inputText);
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

  const launchRecognition = useCallback(
    (SpeechCtor: SpeechRecognitionConstructor) => {
      const recognition = new SpeechCtor();
      recognition.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      finalVoiceSentRef.current = false;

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
          setInputText(cleaned);
          if (hasFinal && !finalVoiceSentRef.current) {
            finalVoiceSentRef.current = true;
            setListening(false);
            recognition.stop();
            sendQuery(cleaned);
          }
        }
      };

      recognition.onerror = async (event) => {
        const errCode = event?.error || '';
        setListening(false);
        if (errCode === 'aborted') {
          return;
        }
        if (errCode === 'no-speech') {
          setVoiceNotice(
            language === 'hi'
              ? 'Koi awaaz sunai nahi di — Mic dabakar phir se boliye.'
              : 'No speech detected — tap Mic and speak again.',
          );
          return;
        }
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          // Try prompting native browser mic permission if supported
          if (navigator.mediaDevices?.getUserMedia) {
            try {
              const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
              stream.getTracks().forEach((t) => t.stop());
              setVoiceNotice(
                language === 'hi'
                  ? 'Mic permission mil gayi! Ab Mic icon par dubara tap karke boliye.'
                  : 'Microphone enabled! Tap the Mic icon again to speak.',
              );
              return;
            } catch {
              // Permission denied or blocked by browser settings
            }
          }
          setVoiceNotice(
            language === 'hi'
              ? 'Mic permission allow karein (browser ke lock/site settings se) ya sawal type karein.'
              : 'Please allow microphone permission in browser settings or type your question.',
          );
          return;
        }
        if (errCode === 'network') {
          setVoiceNotice(
            language === 'hi'
              ? 'Voice mic ke liye internet connection zaroori hai.'
              : 'Internet connection is required for voice recognition.',
          );
          return;
        }
        setVoiceNotice(
          language === 'hi'
            ? 'Mic sunne me dikkat aayi, kripya dubara Mic tap karein ya type karein.'
            : 'Unable to capture voice input. Tap Mic again or type.',
        );
      };

      recognition.onend = () => {
        setListening(false);
      };

      recognitionRef.current = recognition;
      setListening(true);
      setVoiceNotice(
        language === 'hi' ? 'Sun raha hu... ab boliye' : 'Listening... speak now',
      );
      recognition.start();
    },
    [language, sendQuery],
  );

  const startVoiceInput = useCallback(() => {
    setVoiceNotice(null);
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const speechWindow = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechCtor = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!SpeechCtor) {
      setVoiceNotice(
        language === 'hi'
          ? 'Is browser me voice mic supported nahi hai, kripya type karein.'
          : 'Voice input is not supported in this browser; please type your question.',
      );
      return;
    }

    try {
      launchRecognition(SpeechCtor);
    } catch {
      setListening(false);
      setVoiceNotice(
        language === 'hi'
          ? 'Voice mic start nahi ho paya, kripya dubara tap karein ya type karein.'
          : 'Could not start microphone. Please tap again or type.',
      );
    }
  }, [language, launchRecognition, listening]);

  useEffect(() => {
    const wantVoice = new URLSearchParams(location.search).get('voice') === '1';
    if (wantVoice && !voiceHandledRef.current) {
      voiceHandledRef.current = true;
      setVoiceNotice(
        language === 'hi'
          ? 'Niche Mic button par tap karke apna sawal boliye'
          : 'Tap the Mic button below and speak your question',
      );
    }
  }, [location.search, language]);

  const returnTo = (location.state as { from?: string } | null)?.from || '/profile';

  return (
    <div className="max-w-2xl mx-auto h-[100dvh] md:h-[calc(100vh-8rem)] flex flex-col bg-[#07080A] md:bg-[#0C0E13] md:border md:border-[#242A37] md:rounded-3xl md:overflow-hidden">
      {/* Top Assistant Header */}
      <header className="shrink-0 z-30 bg-[#0C0E13]/95 backdrop-blur-md border-b border-[#251E46] px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={returnTo}
            aria-label="Back to Profile"
            className="w-10 h-10 rounded-full bg-[#191E28] hover:bg-[#232936] active:scale-95 border border-[#31394A] flex items-center justify-center text-white transition-all shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </Link>
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white truncate">
              Matrix Assistant
            </h1>
          </div>
        </div>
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
          <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-[#211C4A] border border-[#374155] px-4 py-3 text-sm leading-relaxed text-slate-100 shadow-sm">
            {language === 'hi' ? (
              <>
                Namaste <span className="font-bold text-[#C6FF2E]">{playerName}</span>! 👋 Main
                Matrix Assistant hu. Apne points, transactions, matches, withdraw status ya app ke
                baare me kuch bhi poochiye.
              </>
            ) : (
              <>
                Hello <span className="font-bold text-[#C6FF2E]">{playerName}</span>! 👋 I am Matrix
                Assistant. Ask me anything about your points, transactions, matches, withdraw status,
                or how the app works.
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

        {/* Quick Suggestion Chips (Interactive prompt buttons matching screenshot) */}
        <div className="pl-10 flex flex-wrap gap-2">
          {quickPrompts.map((prompt) => {
            const Icon = PROMPT_ICONS[prompt.id];
            return (
              <button
                key={prompt.id}
                type="button"
                onClick={() => sendQuery(prompt.query)}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-full bg-[#191536] hover:bg-[#231D4B] border border-[#3B326B] hover:border-[#C6FF2E]/60 text-xs sm:text-[13px] font-medium text-white transition-colors text-left"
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
              <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-gradient-to-r from-[#C6FF2E] to-[#9BE814] text-[#07080A] font-bold px-4 py-2.5 text-sm font-medium shadow-sm whitespace-pre-line">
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
              <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-[#211C4A] border border-[#374155] px-4 py-3 text-sm leading-relaxed text-slate-100 whitespace-pre-line tabular-nums">
                {msg.text}
              </div>
            </div>
          ),
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Bottom Composer Bar */}
      <div className="shrink-0 z-20 bg-[#0C0E13]/96 backdrop-blur-md border-t border-[#251E46] px-3 py-3 space-y-1.5">
        {voiceNotice && (
          <p
            role="status"
            className={`text-[11px] px-2 font-medium ${
              listening ? 'text-emerald-300' : 'text-[#D9FF6E]'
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
            onClick={startVoiceInput}
            aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            className={`w-11 h-11 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
              listening
                ? 'bg-rose-600 border-rose-400 text-white animate-pulse'
                : 'bg-[#191E28] hover:bg-[#222835] border-[#343D50] text-white'
            }`}
          >
            {listening ? (
              <MicOff className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Mic className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={language === 'hi' ? 'Apna sawal likhiye...' : 'Ask your question...'}
            aria-label="Ask Matrix Arena Assistant"
            className="flex-1 min-w-0 h-11 px-4 rounded-full bg-[#181434] border border-[#31394A] focus:border-[#C6FF2E] focus:outline-none text-sm text-white placeholder:text-slate-400"
          />

          <button
            type="submit"
            aria-label="Send message"
            className="w-11 h-11 rounded-full bg-gradient-to-br from-[#C6FF2E] to-[#9BE814] hover:brightness-110 text-[#07080A] font-bold flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(198,255,46,0.35)] transition-all active:scale-95"
          >
            <ChevronRight className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}
