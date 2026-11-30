import { io } from 'socket.io-client';
import { AppState, AppStateStatus } from 'react-native';
import { getApiUrl } from './api';

const getSocketUrl = (): string => {
    const envSocket = process.env.EXPO_PUBLIC_SOCKET_URL;
    if (envSocket) return envSocket.replace(/\/$/, '');
    const apiUrl = getApiUrl();
    if (apiUrl) return apiUrl.replace(/\/$/, '');
    return 'https://dabcricauction.onrender.com';
};

export const socketTargetUrl = getSocketUrl();
console.log('[Socket] Initializing Socket.IO with target:', socketTargetUrl);

export const socket = io(socketTargetUrl, {
    autoConnect: false,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 20000
});

socket.on('connect', () => {
    console.log('[Socket] Successfully connected with ID:', socket.id);
});

socket.on('connect_error', (err: any) => {
    console.warn('[Socket] Connection error:', err?.message || err);
});

socket.on('disconnect', (reason: string) => {
    console.log('[Socket] Disconnected. Reason:', reason);
});

// Smart Keep-Alive: Only ping backend if socket is actively connected (during active bidding room)
setInterval(async () => {
    try {
        if (socket && socket.connected) {
            const url = `${getApiUrl().replace(/\/$/, '')}/api/health`;
            await fetch(url).catch(() => {});
        }
    } catch {
        // ignore
    }
}, 8 * 60 * 1000);

// Auto Reconnect when App comes back to foreground
AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
    if (nextAppState === 'active') {
        const url = getApiUrl();
        if (url && !socket.connected) {
            console.log('[Socket] App became active, reconnecting...');
            socket.connect();
        }
    }
});

export default socket;
