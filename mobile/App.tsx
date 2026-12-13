import React, { useState, useEffect } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, SafeAreaView, AppState, AppStateStatus, ActivityIndicator, BackHandler, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { safeStorage } from './lib/storage';
import socket from './lib/socket';
import LoginScreen from './components/LoginScreen';
import LiveBiddingRoom from './components/LiveBiddingRoom';
import AdminConsoleScreen from './components/AdminConsoleScreen';
import SuperAdminScreen from './components/SuperAdminScreen';
import SpectatorScreen from './components/SpectatorScreen';
import NetworkStatusBanner from './components/NetworkStatusBanner';
import PlayerRegistrationScreen from './components/PlayerRegistrationScreen';
import VideoSplashScreen from './components/VideoSplashScreen';
import { Shield, Award, Users, Eye, UserPlus } from 'lucide-react-native';
import { checkForAppUpdates } from './lib/updateManager';
import { ToastOverlay } from './lib/toast';
import { apiFetch } from './lib/api';
import { ThemeProvider, useAppTheme } from './lib/theme';

const SESSION_STORAGE_KEY = '@dab_cric_auction_active_session_v1';

function AppContent() {
    const { isDark, colors } = useAppTheme();
    const [user, setUser] = useState<any>(null);
    const [currentScreen, setCurrentScreen] = useState<'login' | 'admin' | 'console' | 'bidding' | 'spectator' | 'player_registration'>('login');
    const [activeTournamentId, setActiveTournamentId] = useState<string>('');
    const [prevScreen, setPrevScreen] = useState<'login' | 'admin'>('login');
    const [isRestoringSession, setIsRestoringSession] = useState<boolean>(true);

    // 1. Initial Launch: Check OTA Updates and Restore Last Active Session
    useEffect(() => {
        // Automatically check for OTA updates on app launch
        checkForAppUpdates();

        const restoreSession = async () => {
            try {
                const storedSession = await safeStorage.getItem(SESSION_STORAGE_KEY);
                if (storedSession) {
                    const parsed = JSON.parse(storedSession);
                    if (parsed.user) {
                        setUser(parsed.user);

                        if (parsed.activeTournamentId && parsed.activeTournamentId !== 'tourney_ipl_2026') {
                            setActiveTournamentId(parsed.activeTournamentId);
                        } else if (parsed.user?.tournamentId || parsed.user?.tournament_id) {
                            setActiveTournamentId(parsed.user?.tournamentId || parsed.user?.tournament_id);
                        }

                        if (parsed.prevScreen) {
                            setPrevScreen(parsed.prevScreen);
                        }

                        // Restore screen or determine by user role
                        if (parsed.user.role === 'viewer') {
                            setCurrentScreen('bidding');
                        } else if (parsed.currentScreen && parsed.currentScreen !== 'login') {
                            setCurrentScreen(parsed.currentScreen);
                        } else if (parsed.user.role === 'superadmin') {
                            setCurrentScreen('admin');
                        } else if (parsed.user.role === 'auctioneer') {
                            setCurrentScreen('console');
                        } else if (parsed.user.role === 'team_owner') {
                            setCurrentScreen('bidding');
                        } else {
                            setCurrentScreen('spectator');
                        }
                    }
                }
            } catch (err) {
                console.warn('⚠️ Session restore error:', err);
            } finally {
                setIsRestoringSession(false);
            }
        };

        restoreSession();
    }, []);

    // 2. Persist State whenever User, Screen, or Active Tournament Changes
    useEffect(() => {
        if (!isRestoringSession) {
            const saveState = async () => {
                try {
                    if (user) {
                        await safeStorage.setItem(
                            SESSION_STORAGE_KEY,
                            JSON.stringify({
                                user,
                                currentScreen,
                                activeTournamentId,
                                prevScreen,
                                lastActiveAt: Date.now()
                            })
                        );
                    } else if (currentScreen === 'login') {
                        await Promise.all([
                            safeStorage.removeItem(SESSION_STORAGE_KEY),
                            safeStorage.removeItem('auth_token'),
                            safeStorage.removeItem('auth_user')
                        ]);
                    }
                } catch (e) {
                    console.warn('⚠️ Failed to save session:', e);
                }
            };

            saveState();
        }
    }, [user, currentScreen, activeTournamentId, prevScreen, isRestoringSession]);

    // 3. AppState Listener: Ensure Seamless Resume when Backgrounded / Reopened
    useEffect(() => {
        const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
            if (nextAppState === 'active' && user) {
                // Keep session updated on resume
                safeStorage.setItem(
                    SESSION_STORAGE_KEY,
                    JSON.stringify({
                        user,
                        currentScreen,
                        activeTournamentId,
                        prevScreen,
                        lastActiveAt: Date.now()
                    })
                ).catch(() => { });
            }
        });

        return () => {
            subscription.remove();
        };
    }, [user, currentScreen, activeTournamentId, prevScreen]);

    // Role guard: never allow non-superadmin users onto the admin screen
    useEffect(() => {
        if (user && user.role !== 'superadmin' && currentScreen === 'admin') {
            if (user.role === 'auctioneer') {
                setCurrentScreen('console');
            } else if (user.role === 'team_owner' || user.role === 'viewer') {
                setCurrentScreen('bidding');
            } else {
                setCurrentScreen('spectator');
            }
        }
    }, [user, currentScreen]);

    // Hardware Back Button Protection: Never allow team owner, member, or auctioneer to fall back to admin dashboard
    useEffect(() => {
        const onBackPress = () => {
            if (currentScreen === 'bidding') {
                if (user?.role === 'superadmin') {
                    setCurrentScreen('admin');
                    return true;
                }
                Alert.alert('Logout', 'Are you sure you want to sign out?', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Logout', style: 'destructive', onPress: handleLogout }
                ]);
                return true;
            }
            if (currentScreen === 'console') {
                if (user?.role === 'superadmin') {
                    setCurrentScreen('admin');
                    return true;
                }
                Alert.alert('Logout', 'Are you sure you want to sign out from the Auction Console?', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Logout', style: 'destructive', onPress: handleLogout }
                ]);
                return true;
            }
            if (currentScreen === 'spectator') {
                if (!user) {
                    setCurrentScreen('login');
                    return true;
                }
                if (user.role === 'superadmin') {
                    setCurrentScreen('admin');
                    return true;
                }
                Alert.alert('Logout', 'Are you sure you want to sign out?', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Logout', style: 'destructive', onPress: handleLogout }
                ]);
                return true;
            }
            if (currentScreen === 'player_registration') {
                setCurrentScreen(prevScreen === 'admin' && user?.role !== 'superadmin' ? 'login' : prevScreen);
                return true;
            }
            return false;
        };

        const backHandler = BackHandler.addEventListener('hardwareBackPress', onBackPress);
        return () => backHandler.remove();
    }, [currentScreen, user, prevScreen]);

    // Auto-resolve active tournament ID strictly scoped to the currently logged-in user
    useEffect(() => {
        const resolveActiveTournament = async () => {
            if (!user) return;
            if (!activeTournamentId || activeTournamentId === 'tourney_ipl_2026') {
                try {
                    const uid = user?._id || user?.id || '';
                    const uname = user?.username || '';
                    const res = await apiFetch(`/api/tournaments?userId=${encodeURIComponent(uid)}&username=${encodeURIComponent(uname)}`);
                    if (res.ok) {
                        const tours = await res.json();
                        if (Array.isArray(tours) && tours.length > 0) {
                            const latest = tours[0]._id || tours[0].id;
                            if (latest) setActiveTournamentId(latest);
                        } else {
                            setActiveTournamentId('');
                        }
                    }
                } catch (e) {
                    // ignore
                }
            }
        };
        resolveActiveTournament();
    }, [activeTournamentId, user]);

    const handleLoginSuccess = async (userData: any) => {
        setUser(userData);
        let tId = userData?.tournamentId || userData?.tournament_id || '';
        if (!tId || tId === 'tourney_ipl_2026') {
            try {
                const uid = userData?._id || userData?.id || '';
                const uname = userData?.username || '';
                const res = await apiFetch(`/api/tournaments?userId=${encodeURIComponent(uid)}&username=${encodeURIComponent(uname)}`);
                if (res.ok) {
                    const tours = await res.json();
                    if (Array.isArray(tours) && tours.length > 0) {
                        tId = tours[0]._id || tours[0].id || '';
                    } else {
                        tId = '';
                    }
                }
            } catch {
                tId = '';
            }
        }
        setActiveTournamentId(tId);

        let nextScreen: 'login' | 'admin' | 'console' | 'bidding' | 'spectator' | 'player_registration' = 'spectator';
        if (userData?.role === 'superadmin') {
            nextScreen = 'admin';
        } else if (userData?.role === 'auctioneer') {
            nextScreen = 'console';
        } else if (userData?.role === 'team_owner' || userData?.role === 'viewer') {
            nextScreen = 'bidding';
        }
        setCurrentScreen(nextScreen);
    };

    const handleLogout = async () => {
        try {
            if (socket && socket.connected) {
                socket.disconnect();
            }
        } catch {}
        setUser(null);
        setActiveTournamentId('');
        setPrevScreen('login');
        setCurrentScreen('login');
        try {
            await safeStorage.removeItem(SESSION_STORAGE_KEY);
            await AsyncStorage.multiRemove(['token', 'user']);
        } catch (e) {
            console.warn('⚠️ Logout session removal notice:', e);
        }
    };

    const team = user?.teamId && typeof user.teamId === 'object'
        ? user.teamId
        : {
            _id: user?.teamId || user?.team_id || 'team_default',
            name: user?.teamName || user?.team_name || (user?.username ? `${user.username}'s Team` : 'My Team'),
            shortName: user?.teamShortName || 'MT',
            budget: 100,
            spent: 0
        };

    const canSwitchRoles = user?.role === 'superadmin';

    // Splash Loader while checking persistent storage on cold start
    if (isRestoringSession) {
        return (
            <View style={[styles.container, styles.loadingCenter, { backgroundColor: colors.bg }]}>
                <StatusBar style={isDark ? 'light' : 'dark'} />
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={[styles.loadingText, { color: colors.muted }]}>Resuming Auction Portal...</Text>
            </View>
        );
    }

    return (
        <View style={[styles.container, { backgroundColor: colors.bg }]}>
            <StatusBar style={isDark ? 'light' : 'dark'} />

            {/* Screen Router */}
            {currentScreen === 'login' && (
                <LoginScreen
                    onLoginSuccess={handleLoginSuccess}
                />
            )}

            {currentScreen === 'player_registration' && (
                <PlayerRegistrationScreen
                    tournamentId={activeTournamentId}
                    tournamentName="Dab Cric Auction"
                    onBack={() => setCurrentScreen(prevScreen)}
                    onSuccess={() => setCurrentScreen(prevScreen)}
                />
            )}

            {currentScreen === 'spectator' && (
                <SpectatorScreen
                    tournamentId={activeTournamentId}
                    tournamentName="Dab Cric Auction Live"
                    onGoToLogin={() => setCurrentScreen(user ? (user.role === 'superadmin' ? 'admin' : 'bidding') : 'login')}
                />
            )}

            {currentScreen === 'bidding' && user && (
                <LiveBiddingRoom
                    user={user}
                    team={team}
                    tournamentId={activeTournamentId}
                    onLogout={handleLogout}
                    canSwitchRole={canSwitchRoles}
                    onSwitchRole={() => setCurrentScreen('admin')}
                />
            )}

            {currentScreen === 'console' && user && (
                <AdminConsoleScreen
                    user={user}
                    tournamentId={activeTournamentId}
                    tournamentName="Dab Cric Auction Console"
                    onLogout={handleLogout}
                    canSwitchRole={canSwitchRoles}
                    onSwitchRole={canSwitchRoles ? () => setCurrentScreen('admin') : undefined}
                    onBackToDashboard={canSwitchRoles ? () => setCurrentScreen('admin') : undefined}
                />
            )}

            {currentScreen === 'admin' && user && user.role === 'superadmin' && (
                <SuperAdminScreen
                    user={user}
                    onUpdateUser={(updated: any) => setUser((prev: any) => ({ ...prev, ...updated }))}
                    onSelectTournamentId={(tId: string) => setActiveTournamentId(tId || '')}
                    onLogout={handleLogout}
                    onLaunchConsole={(tId) => {
                        setActiveTournamentId(tId);
                        setCurrentScreen('console');
                    }}
                    onLaunchBiddingRoom={(tId) => {
                        setActiveTournamentId(tId);
                        setCurrentScreen('bidding');
                    }}
                    onOpenSpectator={(tId) => {
                        setActiveTournamentId(tId);
                        setCurrentScreen('spectator');
                    }}
                    onOpenPlayerRegistration={(tId) => {
                        setActiveTournamentId(tId);
                        setPrevScreen('admin');
                        setCurrentScreen('player_registration');
                    }}
                />
            )}

            {/* Super Admin Quick Navigation Bar (When logged in as superadmin) */}
            {user && user.role === 'superadmin' && currentScreen !== 'player_registration' && (
                <SafeAreaView style={[styles.adminNavContainer, { backgroundColor: colors.tabBarBg, borderTopColor: colors.border }]}>
                    <View style={styles.adminNavBar}>
                        <TouchableOpacity
                            style={[styles.adminNavItem, currentScreen === 'admin' && [styles.adminNavItemActive, { backgroundColor: colors.tabActiveBg }]]}
                            onPress={() => setCurrentScreen('admin')}
                        >
                            <Shield size={14} color={currentScreen === 'admin' ? colors.primary : colors.muted} />
                            <Text style={[styles.adminNavText, { color: colors.muted }, currentScreen === 'admin' && { color: colors.primary }]}>Admin</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[styles.adminNavItem, currentScreen === 'console' && [styles.adminNavItemActive, { backgroundColor: colors.tabActiveBg }]]}
                            onPress={() => {
                                if (!activeTournamentId) {
                                    Alert.alert('No Tournament Selected', 'Please create or select one of your tournaments first.');
                                    return;
                                }
                                setCurrentScreen('console');
                            }}
                        >
                            <Award size={14} color={currentScreen === 'console' ? colors.primary : colors.muted} />
                            <Text style={[styles.adminNavText, { color: colors.muted }, currentScreen === 'console' && { color: colors.primary }]}>Console</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[styles.adminNavItem, currentScreen === 'spectator' && [styles.adminNavItemActive, { backgroundColor: colors.tabActiveBg }]]}
                            onPress={() => {
                                if (!activeTournamentId) {
                                    Alert.alert('No Tournament Selected', 'Please create or select one of your tournaments first.');
                                    return;
                                }
                                setCurrentScreen('spectator');
                            }}
                        >
                            <Eye size={14} color={currentScreen === 'spectator' ? colors.primary : colors.muted} />
                            <Text style={[styles.adminNavText, { color: colors.muted }, currentScreen === 'spectator' && { color: colors.primary }]}>Spectator</Text>
                        </TouchableOpacity>
                    </View>
                </SafeAreaView>
            )}

            {/* Global Weak Network / Reconnecting Indicator */}
            <NetworkStatusBanner />

            {/* Global Toast Notifications Overlay */}
            <ToastOverlay />
        </View>
    );
}

export default function App() {
    const [showSplash, setShowSplash] = useState(true);
    return (
        <ThemeProvider>
            <View style={{ flex: 1 }}>
                <AppContent />
                {showSplash && <VideoSplashScreen onFinish={() => setShowSplash(false)} />}
            </View>
        </ThemeProvider>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#f8fafc',
    },
    loadingCenter: {
        justifyContent: 'center',
        alignItems: 'center',
    },
    loadingText: {
        marginTop: 12,
        fontSize: 13,
        fontWeight: '700',
        color: '#64748b',
    },
    adminNavContainer: {
        backgroundColor: '#ffffff',
        borderTopWidth: 1,
        borderTopColor: '#e2e8f0',
    },
    adminNavBar: {
        flexDirection: 'row',
        paddingVertical: 6,
        paddingHorizontal: 8,
        justifyContent: 'space-around',
    },
    adminNavItem: {
        alignItems: 'center',
        paddingVertical: 4,
        paddingHorizontal: 12,
        borderRadius: 8,
    },
    adminNavItemActive: {
        backgroundColor: '#eff6ff',
    },
    adminNavText: {
        fontSize: 10,
        fontWeight: '700',
        color: '#64748b',
        marginTop: 2,
    },
    adminNavTextActive: {
        color: '#2563eb',
    },
});
