import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, SkipForward } from 'lucide-react';

const SPLASH_SESSION_KEY = 'dab_cric_splash_seen_v1';

const getIsPortraitOrMobile = () => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768 || window.innerHeight > window.innerWidth;
};

/**
 * Fullscreen responsive video splash screen on initial session launch:
 * - 16:9 (/splash-desktop.mp4) on desktop / landscape screens
 * - 9:16 (/splash-mobile.mp4) on mobile / portrait screens
 */
export default function VideoSplashScreen() {
    const [visible, setVisible] = useState(() => {
        try {
            return typeof window !== 'undefined' && !window.sessionStorage.getItem(SPLASH_SESSION_KEY);
        } catch {
            return true;
        }
    });
    const [fadingOut, setFadingOut] = useState(false);
    const [isMuted, setIsMuted] = useState(true);
    const [isMobileSrc] = useState(getIsPortraitOrMobile);
    const videoRef = useRef(null);

    const dismiss = () => {
        if (fadingOut) return;
        try {
            window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
        } catch {
            // ignore
        }
        setFadingOut(true);
        setTimeout(() => {
            setVisible(false);
        }, 400);
    };

    useEffect(() => {
        if (!visible) return;
        const safetyTimer = setTimeout(dismiss, 8500);
        const videoEl = videoRef.current;
        if (videoEl) {
            const p = videoEl.play();
            if (p && typeof p.catch === 'function') {
                p.catch(() => {
                    // If autoplay is blocked, dismiss gracefully
                    dismiss();
                });
            }
        }
        return () => clearTimeout(safetyTimer);
    }, [visible]);

    if (!visible) return null;

    const toggleMute = () => {
        const nextMuted = !isMuted;
        setIsMuted(nextMuted);
        if (videoRef.current) {
            videoRef.current.muted = nextMuted;
        }
    };

    return (
        <div
            className={`fixed inset-0 z-[9999] bg-black flex items-center justify-center transition-opacity duration-400 ${
                fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
        >
            <video
                ref={videoRef}
                src={isMobileSrc ? '/splash-mobile.mp4' : '/splash-desktop.mp4'}
                autoPlay
                muted={isMuted}
                playsInline
                preload="auto"
                onEnded={dismiss}
                onError={dismiss}
                className="w-full h-full object-cover"
            />

            {/* Controls Overlay */}
            <div className="absolute inset-x-0 bottom-6 sm:bottom-8 px-5 sm:px-8 flex items-center justify-between pointer-events-none">
                <button
                    type="button"
                    onClick={toggleMute}
                    className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/20 backdrop-blur-md text-xs font-bold transition-all cursor-pointer"
                >
                    {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
                    <span>{isMuted ? 'Sound On' : 'Muted'}</span>
                </button>

                <button
                    type="button"
                    onClick={dismiss}
                    className="pointer-events-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/25 backdrop-blur-md text-xs font-extrabold tracking-wide transition-all cursor-pointer"
                >
                    <span>Skip</span>
                    <SkipForward className="w-3.5 h-3.5" />
                </button>
            </div>
        </div>
    );
}
