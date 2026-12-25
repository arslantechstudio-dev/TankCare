import React, { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { COPY } from '../lib/i18n';
import { isSafeHttpUrl } from '../lib/schedule';
import type { Language } from '../types';

interface InstallProps {
  lang: Language;
  variant?: 'button' | 'compact';
}

const CONFIGURED_APK_URL = (() => {
  const raw = (import.meta.env.VITE_APK_URL as string | undefined)?.trim() || '';
  return isSafeHttpUrl(raw) ? raw : '';
})();

export const PWAInstallButton: React.FC<InstallProps> = ({ lang, variant = 'button' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [isAndroid, setIsAndroid] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showAndroidModal, setShowAndroidModal] = useState(false);
  const t = COPY[lang];

  useEffect(() => {
    const ua = window.navigator.userAgent.toLowerCase();
    setIsAndroid(/android/.test(ua));
  }, []);

  if (isInstalled) return null;

  const btnClasses =
    variant === 'compact'
      ? 'inline-flex min-h-[44px] items-center gap-1.5 px-2.5 text-xs font-semibold text-[#0B4F5C] hover:text-[#073842] transition-colors whitespace-nowrap shrink-0'
      : 'inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#DCE4E6] bg-white px-4 py-2 text-sm font-semibold text-[#111C20] hover:bg-[#E8F2F4] transition-colors whitespace-nowrap shrink-0';

  // Android: always show "Download APK" button
  if (isAndroid) {
    if (CONFIGURED_APK_URL) {
      return (
        <a
          href={CONFIGURED_APK_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={btnClasses}
        >
          <Download className="h-4 w-4 text-[#0B4F5C] shrink-0" aria-hidden="true" />
          <span>{t.downloadApk}</span>
        </a>
      );
    }

    return (
      <>
        <button
          type="button"
          onClick={() => setShowAndroidModal(true)}
          className={btnClasses}
        >
          <Download className="h-4 w-4 text-[#0B4F5C] shrink-0" aria-hidden="true" />
          <span>{t.downloadApk}</span>
        </button>

        {showAndroidModal && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-3xl bg-white p-6 border border-[#DCE4E6]">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#DCE4E6] sm:hidden" />
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-heading text-lg font-bold text-[#111C20]">
                  {t.androidApkModalTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAndroidModal(false)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#516167] hover:bg-[#F6F8F8]"
                  aria-label={t.close}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="mt-3 text-sm text-[#516167] leading-relaxed">
                {t.androidApkModalDesc}
              </p>
              <ol className="mt-3 space-y-1.5 text-sm text-[#111C20]">
                <li>1. {t.androidInstallStep1}</li>
                <li>2. {t.androidInstallStep2}</li>
              </ol>
              <div className="mt-5 space-y-2.5">
                {isInstallable && (
                  <button
                    type="button"
                    onClick={async () => {
                      await install();
                      setShowAndroidModal(false);
                    }}
                    className="w-full min-h-[46px] rounded-xl bg-[#0B4F5C] text-sm font-semibold text-white hover:bg-[#073842] transition-colors"
                  >
                    {t.installApp}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowAndroidModal(false)}
                  className="w-full min-h-[44px] rounded-xl border border-[#DCE4E6] bg-white text-sm font-semibold text-[#111C20] hover:bg-[#F6F8F8] transition-colors"
                >
                  {t.close}
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  // iPhone / iPad: show "Add to Home Screen" instructions button
  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={btnClasses}
        >
          <Smartphone className="h-4 w-4 text-[#0B4F5C] shrink-0" aria-hidden="true" />
          <span>{t.addToHomeScreen}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-3xl bg-white p-6 border border-[#DCE4E6]">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#DCE4E6] sm:hidden" />
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-heading text-lg font-bold text-[#111C20]">
                  {t.installIosTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#516167] hover:bg-[#F6F8F8]"
                  aria-label={t.close}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-2 text-sm text-[#516167] leading-relaxed">
                <li>1. {t.installIosStep1}</li>
                <li>2. {t.installIosStep2}</li>
                <li>3. {t.installIosStep3}</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full min-h-[44px] rounded-xl bg-[#0B4F5C] text-sm font-semibold text-white hover:bg-[#073842] transition-colors"
              >
                {t.close}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  // Desktop Chromium / other browsers with native install prompt
  if (isInstallable) {
    return (
      <button type="button" onClick={install} className={btnClasses}>
        <Download className="h-4 w-4 text-[#0B4F5C] shrink-0" aria-hidden="true" />
        <span>{t.installApp}</span>
      </button>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC<{ lang: Language }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 md:bottom-4 start-4 end-4 md:end-auto z-50 flex items-center gap-2 rounded-xl bg-[#111C20] px-4 py-3 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
      <span>{COPY[lang].offlineBanner}</span>
    </div>
  );
};
