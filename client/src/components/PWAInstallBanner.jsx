import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Smartphone, Share, X, Monitor } from 'lucide-react';

const DISMISS_KEY = 'dab_cric_pwa_dismissed_at';
const DISMISS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const isStandaloneMode = () => {
    if (typeof window === 'undefined') return false;
    return (
        window.matchMedia?.('(display-mode: standalone)').matches ||
        window.navigator?.standalone === true
    );
};

const detectPlatform = () => {
    if (typeof navigator === 'undefined') return { isIOS: false, isAndroid: false };
    const ua = navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    return { isIOS, isAndroid };
};

const PWAInstallBanner = () => {
    const [deferredPrompt, setDeferredPrompt] = useState(null);
    const [dismissed, setDismissed] = useState(() => {
        try {
            const ts = Number(localStorage.getItem(DISMISS_KEY) || 0);
            return ts > 0 && Date.now() - ts < DISMISS_TTL_MS;
        } catch {
            return false;
        }
    });
    const [installed, setInstalled] = useState(isStandaloneMode);

    const { isIOS, isAndroid } = detectPlatform();

    useEffect(() => {
        if (installed || dismissed) return;

        const handleBeforeInstall = (e) => {
            e.preventDefault();
            window.__dabCricDeferredPrompt = e;
            setDeferredPrompt(e);
        };

        const handleAppInstalled = () => {
            window.__dabCricDeferredPrompt = null;
            setDeferredPrompt(null);
            setInstalled(true);
        };

        if (window.__dabCricDeferredPrompt) {
            setDeferredPrompt(window.__dabCricDeferredPrompt);
        }

        window.addEventListener('beforeinstallprompt', handleBeforeInstall);
        window.addEventListener('appinstalled', handleAppInstalled);
        return () => {
            window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
            window.removeEventListener('appinstalled', handleAppInstalled);
        };
    }, [installed, dismissed]);

    const handleDismiss = () => {
        setDismissed(true);
        try {
            localStorage.setItem(DISMISS_KEY, String(Date.now()));
        } catch {
            // ignore
        }
    };

    const handleInstallClick = async () => {
        const promptEvent = deferredPrompt || window.__dabCricDeferredPrompt;
        if (!promptEvent) return;
        promptEvent.prompt();
        const choice = await promptEvent.userChoice.catch(() => null);
        if (choice?.outcome === 'accepted') {
            setInstalled(true);
        }
        window.__dabCricDeferredPrompt = null;
        setDeferredPrompt(null);
    };

    if (installed || dismissed) return null;

    // Show on iOS Safari, or on Laptop/Tablet/Android when browser install prompt is ready (or on Android mobile for APK + PWA)
    const shouldShow = isIOS || Boolean(deferredPrompt);
    if (!shouldShow) return null;

    return (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-1.5rem)] max-w-xl animate-in fade-in slide-in-from-top-3 duration-300">
            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-3 sm:p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                    <img
                        src="/logo.png"
                        alt="Dab Cric Auction"
                        className="w-10 h-10 rounded-xl object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-black text-slate-900 truncate">
                            Install Dab Cric Auction
                        </div>
                        {isIOS ? (
                            <p className="text-[11px] text-slate-600 font-semibold leading-snug">
                                Tap <Share className="w-3 h-3 inline text-blue-600 -mt-0.5" /> <strong>Share</strong> → <strong>Add to Home Screen</strong> for app mode
                            </p>
                        ) : isAndroid ? (
                            <p className="text-[11px] text-slate-600 font-semibold truncate">
                                Install Web App or get the full Android APK (v1.4.0)
                            </p>
                        ) : (
                            <p className="text-[11px] text-slate-600 font-semibold truncate">
                                Add to your desktop / tablet for instant full-screen access
                            </p>
                        )}
                    </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    {!isIOS && deferredPrompt && (
                        <button
                            type="button"
                            onClick={handleInstallClick}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[11px] font-black inline-flex items-center gap-1 shadow-xs cursor-pointer active:scale-95 transition-all whitespace-nowrap"
                        >
                            {isAndroid ? <Monitor className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                            <span>Install App</span>
                        </button>
                    )}

                    {isAndroid && (
                        <Link
                            to="/download"
                            onClick={handleDismiss}
                            className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-black inline-flex items-center gap-1 shadow-xs whitespace-nowrap"
                        >
                            <Smartphone className="w-3.5 h-3.5" />
                            <span>APK</span>
                        </Link>
                    )}

                    <button
                        type="button"
                        onClick={handleDismiss}
                        aria-label="Dismiss install prompt"
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            </div>
        </div>
    );
};

export default PWAInstallBanner;
