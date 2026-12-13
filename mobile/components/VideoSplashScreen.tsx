import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Volume2, VolumeX, SkipForward } from 'lucide-react-native';

const splashVideoSource = require('../assets/splash-video.mp4');

let hasNativeExpoVideo = true;
try {
    const { requireOptionalNativeModule } = require('expo-modules-core');
    hasNativeExpoVideo = Boolean(requireOptionalNativeModule('ExpoVideo'));
} catch {
    hasNativeExpoVideo = false;
}

interface VideoSplashScreenProps {
    onFinish: () => void;
}

function VideoSplashPlayer({ onFinish }: VideoSplashScreenProps) {
    const fadeAnim = useRef(new Animated.Value(1)).current;
    const finishedRef = useRef(false);
    const [isMuted, setIsMuted] = useState(false);

    const player = useVideoPlayer(splashVideoSource, (p) => {
        p.loop = false;
        p.muted = false;
        p.play();
    });

    const dismiss = () => {
        if (finishedRef.current) return;
        finishedRef.current = true;
        try {
            player.pause();
        } catch {
            // ignore
        }
        Animated.timing(fadeAnim, {
            toValue: 0,
            duration: 350,
            useNativeDriver: true,
        }).start(() => {
            onFinish();
        });
    };

    useEffect(() => {
        const sub = player.addListener('playToEnd', () => {
            dismiss();
        });
        const safetyTimer = setTimeout(dismiss, 8500);
        return () => {
            sub?.remove?.();
            clearTimeout(safetyTimer);
        };
    }, [player]);

    const toggleMute = () => {
        const nextMuted = !isMuted;
        setIsMuted(nextMuted);
        player.muted = nextMuted;
    };

    return (
        <Animated.View style={[styles.overlay, { opacity: fadeAnim }]}>
            <VideoView
                player={player}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                nativeControls={false}
            />

            <View style={styles.controlsRow}>
                <TouchableOpacity onPress={toggleMute} activeOpacity={0.8} style={styles.controlBtn}>
                    {isMuted ? <VolumeX size={16} color="#ffffff" /> : <Volume2 size={16} color="#34d399" />}
                    <Text style={styles.controlText}>{isMuted ? 'Sound On' : 'Muted'}</Text>
                </TouchableOpacity>

                <TouchableOpacity onPress={dismiss} activeOpacity={0.8} style={styles.skipBtn}>
                    <Text style={styles.skipText}>Skip</Text>
                    <SkipForward size={15} color="#ffffff" />
                </TouchableOpacity>
            </View>
        </Animated.View>
    );
}

export default function VideoSplashScreen({ onFinish }: VideoSplashScreenProps) {
    useEffect(() => {
        if (!hasNativeExpoVideo) {
            onFinish();
        }
    }, [onFinish]);

    if (!hasNativeExpoVideo) return null;
    return <VideoSplashPlayer onFinish={onFinish} />;
}

const styles = StyleSheet.create({
    overlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 9999,
        backgroundColor: '#000000',
        justifyContent: 'flex-end',
    },
    controlsRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingBottom: 36,
    },
    controlBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'rgba(0,0,0,0.6)',
        borderColor: 'rgba(255,255,255,0.22)',
        borderWidth: 1,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 999,
    },
    controlText: {
        color: '#ffffff',
        fontSize: 12,
        fontWeight: '700',
    },
    skipBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'rgba(255,255,255,0.18)',
        borderColor: 'rgba(255,255,255,0.3)',
        borderWidth: 1,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 999,
    },
    skipText: {
        color: '#ffffff',
        fontSize: 12,
        fontWeight: '800',
    },
});
