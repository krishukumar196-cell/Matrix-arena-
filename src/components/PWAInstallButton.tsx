import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Share, ShieldCheck, Smartphone, X } from 'lucide-react';
import { useAppDistribution } from '../hooks/useAppDistribution';
import { useAuth } from '../hooks/useAuth';

interface PWAInstallButtonProps {
  variant?: 'hero' | 'compact';
  className?: string;
}

export function PWAInstallButton({
  variant = 'hero',
  className = '',
}: PWAInstallButtonProps) {
  const { isIOS, isInstalled, isInstallable, installPWA, apkConfig, hasApkUrl } =
    useAppDistribution();
  const { isAdmin } = useAuth();
  const [showModal, setShowModal] = useState(false);
  const [installingWebApp, setInstallingWebApp] = useState(false);

  // Already running inside installed Android APK / iOS Home Screen app
  if (isInstalled) {
    return null;
  }

  const label = isIOS
    ? 'Add to Home Screen'
    : hasApkUrl
      ? `Download APK (v${apkConfig.versionName})`
      : 'Download Android APK';

  const buttonClasses =
    variant === 'hero'
      ? `inline-flex items-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#131A2A]/95 hover:bg-[#1A2338] border border-slate-700 text-slate-100 text-sm font-semibold whitespace-nowrap transition-colors ${className}`
      : `inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#131A2A] hover:bg-[#1A2338] border border-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap transition-colors ${className}`;

  const handleInstallWebFallback = async () => {
    setInstallingWebApp(true);
    try {
      const accepted = await installPWA();
      if (accepted) setShowModal(false);
    } finally {
      setInstallingWebApp(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setShowModal(true)}
        className={buttonClasses}
      >
        {isIOS ? (
          <Share className="w-4 h-4 text-[#F59E0B] shrink-0" aria-hidden="true" />
        ) : (
          <Download className="w-4 h-4 text-[#F59E0B] shrink-0" aria-hidden="true" />
        )}
        <span>{label}</span>
      </button>

      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-download-modal-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md bg-[#131A2A] border border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-[#FF5E1A] shrink-0" aria-hidden="true" />
                <h2
                  id="app-download-modal-title"
                  className="font-display text-2xl font-bold tracking-wide text-white"
                >
                  {isIOS ? 'Add Matrix Arena to iPhone' : 'Download Matrix Arena APK'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close download modal"
                onClick={() => setShowModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[#1A2338]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {isIOS ? (
              <>
                <p className="text-sm text-slate-300 leading-relaxed">
                  iPhone &amp; iPad users can add Matrix Arena directly to the Home Screen from
                  Safari—no App Store download required.
                </p>
                <ol className="space-y-2.5 text-sm text-slate-200 bg-[#0B0F19] border border-slate-800 rounded-xl p-4">
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-[#F59E0B] font-bold">1.</span>
                    <span>
                      Tap the{' '}
                      <strong className="inline-flex items-center gap-1">
                        Share <Share className="w-3.5 h-3.5 inline" aria-hidden="true" />
                      </strong>{' '}
                      button in the Safari toolbar.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-[#F59E0B] font-bold">2.</span>
                    <span>
                      Scroll down and select <strong>Add to Home Screen</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-[#F59E0B] font-bold">3.</span>
                    <span>
                      Tap <strong>Add</strong>, then open Matrix Arena from your Home Screen and
                      Sign In.
                    </span>
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="w-full min-h-[46px] rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold transition-colors"
                >
                  Done
                </button>
              </>
            ) : hasApkUrl ? (
              <>
                <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2">
                  <span>Android Official Build</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#F59E0B]">v{apkConfig.versionName}</span>
                  {apkConfig.fileSizeMb && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{apkConfig.fileSizeMb}</span>
                    </>
                  )}
                </div>

                {apkConfig.releaseNotes && (
                  <p className="text-xs text-slate-400 leading-relaxed">{apkConfig.releaseNotes}</p>
                )}

                <a
                  href={apkConfig.apkUrl}
                  download="MatrixArena.apk"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  Download MatrixArena.apk
                </a>

                <ol className="space-y-2 text-xs text-slate-300 bg-[#0B0F19] border border-slate-800 rounded-xl p-4">
                  <li>
                    <strong className="text-white">1.</strong> Tap{' '}
                    <strong>Download MatrixArena.apk</strong> above.
                  </li>
                  <li>
                    <strong className="text-white">2.</strong> Open the downloaded file and allow{' '}
                    <strong>Install unknown apps</strong> if Android prompts you.
                  </li>
                  <li>
                    <strong className="text-white">3.</strong> Launch <strong>Matrix Arena</strong>{' '}
                    from your app drawer and Sign In to book tournament slots.
                  </li>
                </ol>
              </>
            ) : (
              <>
                <p className="text-sm text-slate-300 leading-relaxed">
                  The organizer has not uploaded the signed Android <code className="font-mono text-amber-400">.apk</code>{' '}
                  link yet.
                </p>

                <div className="space-y-3 bg-[#0B0F19] border border-slate-800 rounded-xl p-4 text-xs text-slate-300 leading-relaxed">
                  <p>
                    <strong className="text-white">For Admins:</strong> Open{' '}
                    <strong>Admin Panel → Android APK</strong> to generate a real signed{' '}
                    <code className="font-mono text-amber-400">MatrixArena.apk</code> via PWABuilder
                    and paste its download URL.
                  </p>
                  <p>
                    <strong className="text-white">For Players:</strong> You can install Matrix
                    Arena directly on Android Chrome right now or continue in browser.
                  </p>
                </div>

                <div className="flex flex-col gap-2.5">
                  {isInstallable && (
                    <button
                      type="button"
                      onClick={handleInstallWebFallback}
                      disabled={installingWebApp}
                      className="w-full min-h-[46px] rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                      {installingWebApp ? 'Installing...' : 'Install Instantly via Chrome'}
                    </button>
                  )}

                  {isAdmin && (
                    <Link
                      to="/admin"
                      onClick={() => setShowModal(false)}
                      className="w-full min-h-[44px] rounded-xl bg-[#1A2338] hover:bg-slate-700 border border-slate-700 text-amber-300 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      Upload APK Link in Admin Panel
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="w-full min-h-[44px] rounded-xl bg-[#0B0F19] border border-slate-700 text-slate-300 hover:text-white text-sm font-medium transition-colors"
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
