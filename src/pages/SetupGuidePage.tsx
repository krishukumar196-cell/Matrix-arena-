import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  Database,
  Flame,
  KeyRound,
  ShieldCheck,
  Terminal,
  UserCog,
} from 'lucide-react';
import {
  firebaseConfigSource,
  isFirebaseConfigured,
  resolvedFirebaseConfig,
} from '../lib/firebase';

const ENV_TEMPLATE = `VITE_FIREBASE_API_KEY="YOUR_FIREBASE_API_KEY"
VITE_FIREBASE_AUTH_DOMAIN="your-project.firebaseapp.com"
VITE_FIREBASE_PROJECT_ID="your-project-id"
VITE_FIREBASE_STORAGE_BUCKET="your-project.firebasestorage.app"
VITE_FIREBASE_MESSAGING_SENDER_ID="123456789012"
VITE_FIREBASE_APP_ID="1:123456789012:web:abcdef1234567890"`;

export function SetupGuidePage() {
  const [copiedEnv, setCopiedEnv] = useState(false);

  const handleCopyEnv = async () => {
    try {
      await navigator.clipboard.writeText(ENV_TEMPLATE);
      setCopiedEnv(true);
      window.setTimeout(() => setCopiedEnv(false), 2000);
    } catch {
      // Fallback ignored if clipboard is restricted
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0F19] text-slate-100 px-4 py-8 md:py-12">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#FF5E1A] font-display text-xl font-bold tracking-wide">
              <Flame className="w-5 h-5" aria-hidden="true" />
              <span>MATRIX ARENA</span>
            </div>
            <h1 className="font-display text-3xl md:text-4xl font-bold tracking-wide text-white">
              Firebase Spark Free Plan Setup Guide
            </h1>
            <p className="text-sm text-slate-400 max-w-2xl">
              Runs 100% on the Firebase Spark free tier using Firebase Auth and Cloud Firestore
              only—no Cloud Functions and no Cloud Storage bucket required.
            </p>
          </div>
          {isFirebaseConfigured && (
            <Link
              to="/"
              className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Back to Lobby
            </Link>
          )}
        </div>

        {/* Runtime Status Notice */}
        <div className="bg-[#131A2A] border border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">
              {isFirebaseConfigured
                ? 'Firebase Configuration Active'
                : 'Firebase Environment Variables Missing'}
            </h2>
            <p className="text-sm text-slate-400">
              {isFirebaseConfigured
                ? `Connected to project "${resolvedFirebaseConfig?.projectId}" via ${
                    firebaseConfigSource === 'env'
                      ? 'VITE_FIREBASE_* environment variables'
                      : 'provisioned firebase-applet-config.json'
                  }.`
                : 'Add your VITE_FIREBASE_* keys to a local .env file and restart the dev server to launch the tournament platform.'}
            </p>
          </div>
          <span
            className={`text-xs font-mono font-medium shrink-0 ${
              isFirebaseConfigured ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {isFirebaseConfigured ? 'Connected' : 'Setup Required'}
          </span>
        </div>

        {/* Step 1: .env Config */}
        <section className="bg-[#131A2A] border border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Terminal className="w-5 h-5 text-[#FF5E1A] shrink-0" aria-hidden="true" />
              <h2 className="font-display text-2xl font-bold tracking-wide text-white">
                01. Paste Firebase Web Config into .env
              </h2>
            </div>
            <button
              type="button"
              onClick={handleCopyEnv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A2338] hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors shrink-0"
            >
              {copiedEnv ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Copy Template
                </>
              )}
            </button>
          </div>
          <p className="text-sm text-slate-300">
            In Firebase Console, open <strong>Project Settings → General → Your Apps</strong>,
            register a Web App, copy the SDK config values into a root{' '}
            <code className="font-mono text-amber-400">.env</code> file, and restart Vite.
          </p>
          <pre className="bg-[#0B0F19] border border-slate-800 rounded-xl p-4 text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
            {ENV_TEMPLATE}
          </pre>
        </section>

        {/* Steps 2-4 Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <section className="bg-[#131A2A] border border-slate-800 rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2.5 text-[#F59E0B]">
              <KeyRound className="w-5 h-5 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                02. Enable Authentication
              </h2>
            </div>
            <ol className="list-decimal list-inside space-y-2 text-sm text-slate-300 leading-relaxed">
              <li>
                Open <strong>Build → Authentication → Get started</strong>.
              </li>
              <li>
                In <strong>Sign-in method</strong>, enable <strong>Email/Password</strong> and
                optionally <strong>Google</strong>.
              </li>
              <li>
                Add your production or preview domain under{' '}
                <strong>Settings → Authorized domains</strong>.
              </li>
            </ol>
          </section>

          <section className="bg-[#131A2A] border border-slate-800 rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2.5 text-[#F59E0B]">
              <Database className="w-5 h-5 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                03. Create Cloud Firestore
              </h2>
            </div>
            <ol className="list-decimal list-inside space-y-2 text-sm text-slate-300 leading-relaxed">
              <li>
                Open <strong>Build → Firestore Database → Create database</strong>.
              </li>
              <li>
                Select a low-latency region (e.g. <code className="font-mono">asia-south1</code>{' '}
                Mumbai for India Free Fire players).
              </li>
              <li>Start in production mode so no unauthenticated writes are allowed.</li>
            </ol>
          </section>

          <section className="bg-[#131A2A] border border-slate-800 rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2.5 text-[#F59E0B]">
              <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                04. Paste firestore.rules
              </h2>
            </div>
            <ol className="list-decimal list-inside space-y-2 text-sm text-slate-300 leading-relaxed">
              <li>
                Open the <strong>Rules</strong> tab inside Cloud Firestore.
              </li>
              <li>
                Copy the entire <code className="font-mono text-amber-400">firestore.rules</code>{' '}
                file from this project root and click <strong>Publish</strong>.
              </li>
              <li>
                All 7 collections enforce server-side RBAC, UTR uniqueness, 350 KB proof limits,
                and timed Room ID/Password gating.
              </li>
            </ol>
          </section>

          <section className="bg-[#131A2A] border border-slate-800 rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2.5 text-[#F59E0B]">
              <UserCog className="w-5 h-5 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                05. Promote First Admin User
              </h2>
            </div>
            <ol className="list-decimal list-inside space-y-2 text-sm text-slate-300 leading-relaxed">
              <li>Sign up in the app to auto-create your player profile in Firestore.</li>
              <li>
                In Firebase Console, open <strong>Firestore → Data → users → {'{yourUid}'}</strong>.
              </li>
              <li>
                Change the <code className="font-mono text-amber-400">role</code> field from{' '}
                <code className="font-mono">"player"</code> to{' '}
                <code className="font-mono text-emerald-400">"admin"</code>, then open{' '}
                <code className="font-mono">/admin</code>.
              </li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
