import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Platform, StatusBar, AppState } from 'react-native';
import { RefreshCw, CheckCircle2 } from 'lucide-react-native';
import socket from '../lib/socket';

/**
 * Floating top pill indicator shown when Socket.IO loses connection
 * on weak mobile networks and briefly confirms when live sync is restored.
 */
const NetworkStatusBanner: React.FC = () => {
    const [socketConnected, setSocketConnected] = useState<boolean>(Boolean(socket?.connected));
    const [showReconnecting, setShowReconnecting] = useState<boolean>(false);
    const [justRestored, setJustRestored] = useState<boolean>(false);

    const hadDisconnectRef = useRef<boolean>(false);
    const graceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const restoredTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        const startGraceCheck = () => {
            if (graceTimerRef.current) clearTimeout(graceTimerRef.current);
            if (!socket.connected) {
                graceTimerRef.current = setTimeout(() => {
                    if (!socket.connected) {
                        hadDisconnectRef.current = true;
                        setShowReconnecting(true);
                    }
                }, 3000);
            }
        };

        startGraceCheck();

        const handleConnect = () => {
            if (graceTimerRef.current) clearTimeout(graceTimerRef.current);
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

        const appStateSub = AppState.addEventListener('change', (nextState) => {
            if (nextState === 'active') {
                startGraceCheck();
            }
        });

        socket.on('connect', handleConnect);
        socket.on('disconnect', handleDisconnect);
        socket.on('connect_error', handleConnectError);

        return () => {
            appStateSub.remove();
            socket.off('connect', handleConnect);
            socket.off('disconnect', handleDisconnect);
            socket.off('connect_error', handleConnectError);
            if (graceTimerRef.current) clearTimeout(graceTimerRef.current);
            if (restoredTimerRef.current) clearTimeout(restoredTimerRef.current);
        };
    }, []);

    if (!showReconnecting && !justRestored) return null;
    if (showReconnecting && socketConnected) return null;

    const topOffset = Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 6 : 48;

    return (
        <View
            pointerEvents="none"
            style={{
                position: 'absolute',
                top: topOffset,
                left: 16,
                right: 16,
                zIndex: 99999,
                elevation: 999,
                alignItems: 'center',
            }}
        >
            {justRestored ? (
                <View style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: '#059669',
                    paddingHorizontal: 14,
                    paddingVertical: 7,
                    borderRadius: 999,
                    shadowColor: '#000',
                    shadowOpacity: 0.18,
                    shadowRadius: 8,
                    elevation: 6,
                }}>
                    <CheckCircle2 size={14} color="#ffffff" />
                    <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '800' }}>
                        Live sync restored!
                    </Text>
                </View>
            ) : (
                <View style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: '#f59e0b',
                    paddingHorizontal: 14,
                    paddingVertical: 7,
                    borderRadius: 999,
                    shadowColor: '#000',
                    shadowOpacity: 0.18,
                    shadowRadius: 8,
                    elevation: 6,
                }}>
                    <RefreshCw size={14} color="#0f172a" />
                    <Text style={{ color: '#0f172a', fontSize: 11, fontWeight: '800' }}>
                        Weak network — Reconnecting live sync...
                    </Text>
                </View>
            )}
        </View>
    );
};

export default NetworkStatusBanner;
