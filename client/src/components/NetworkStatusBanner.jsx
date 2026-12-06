import React, { useEffect, useRef, useState } from 'react';
import { WifiOff, RefreshCw, CheckCircle2 } from 'lucide-react';
import socket from '../socket';

/**
 * Displays a non-intrusive top status pill when the browser goes offline
 * or when the real-time Socket.IO connection drops / is reconnecting.
 */
const NetworkStatusBanner = () => {
    const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
    const [socketConnected, setSocketConnected] = useState(() => Boolean(socket?.connected));
    const [showReconnecting, setShowReconnecting] = useState(false);
    const [justRestored, setJustRestored] = useState(false);

    const hadDisconnectRef = useRef(false);
    const initialGraceTimerRef = useRef(null);
    const restoredTimerRef = useRef(null);

    useEffect(() => {
        const handleOnline = () => setIsOnline(true);
        const handleOffline = () => {
            setIsOnline(false);
            hadDisconnectRef.current = true;
            setShowReconnecting(true);
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        // Give initial socket handshake 3s before warning on slow first load
        if (!socket.connected) {
            initialGraceTimerRef.current = setTimeout(() => {
                if (!socket.connected) {
                    hadDisconnectRef.current = true;
                    setShowReconnecting(true);
                }
            }, 3000);
        }

        const handleConnect = () => {
            if (initialGraceTimerRef.current) clearTimeout(initialGraceTimerRef.current);
            setSocketConnected(true);
            setShowReconnecting(false);

            if (hadDisconnectRef.current) {
                hadDisconnectRef.current = false;
                setJustRestored(true);
                if (restoredTimerRef.current) clearTimeout(restoredTimerRef.current);
                restoredTimerRef.current = setTimeout(() => setJustRestored(false), 2600);
            }
        };

        const handleDisconnect = () => {
            setSocketConnected(false);
            hadDisconnectRef.current = true;
            setJustRestored(false);
            setShowReconnecting(true);
        };

        const handleConnectError = () => {
            setSocketConnected(false);
            if (hadDisconnectRef.current) {
                setShowReconnecting(true);
            }
        };

        socket.on('connect', handleConnect);
        socket.on('disconnect', handleDisconnect);
        socket.on('connect_error', handleConnectError);

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
            socket.off('connect', handleConnect);
            socket.off('disconnect', handleDisconnect);
            socket.off('connect_error', handleConnectError);
            if (initialGraceTimerRef.current) clearTimeout(initialGraceTimerRef.current);
            if (restoredTimerRef.current) clearTimeout(restoredTimerRef.current);
        };
    }, []);

    if (!isOnline) {
        return (
            <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[70] pointer-events-none px-3 w-full max-w-md flex justify-center">
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-rose-600 text-white text-xs font-extrabold shadow-lg border border-rose-400/50">
                    <WifiOff className="w-3.5 h-3.5 shrink-0" />
                    <span>Offline — Check your internet connection</span>
                </div>
            </div>
        );
    }

    if (showReconnecting && !socketConnected) {
        return (
            <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[70] pointer-events-none px-3 w-full max-w-md flex justify-center">
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-amber-500 text-slate-950 text-xs font-extrabold shadow-lg border border-amber-300">
                    <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
                    <span>Weak network — Reconnecting live sync...</span>
                </div>
            </div>
        );
    }

    if (justRestored) {
        return (
            <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[70] pointer-events-none px-3 w-full max-w-md flex justify-center">
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-emerald-600 text-white text-xs font-extrabold shadow-lg border border-emerald-400/50">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Live sync restored!</span>
                </div>
            </div>
        );
    }

    return null;
};

export default NetworkStatusBanner;
