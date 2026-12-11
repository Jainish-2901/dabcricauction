import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    Image,
    SafeAreaView,
    StatusBar,
    Alert,
    Platform,
    Modal,
    TextInput
} from 'react-native';
import { Shield, Users, Pause, LogOut, CheckCircle2, AlertCircle, ArrowLeft, Timer, Coffee, Clock, Gavel, X, ChevronRight, Wallet, Radio, Trophy, Layers, Search, User, RotateCcw, Mic } from 'lucide-react-native';
import { safeStorage } from '../lib/storage';
import socket from '../lib/socket';
import { apiFetch } from '../lib/api';
import { getBudgetUnits, getBidIncrement } from '../lib/currency';
import { sortSoldPlayersChronologically, sortUnsoldPlayersChronologically, sortSlotPlayers } from '../lib/playerOrder';
import { useAppTheme, useThemedStyles } from '../lib/theme';
import { checkTeamCityLock } from '../lib/cityLimit';
import { toast } from '../lib/toast';
import SafeImage from './SafeImage';
import { useVoiceChat } from '../hooks/useVoiceChat';
import VoiceChatPanel from './voice/VoiceChatPanel';
import PlayerBidHistoryModal from './PlayerBidHistoryModal';

export interface Player {
    _id: string;
    name: string;
    category: string;
    basePrice: number;
    currentBid?: number;
    currentLeadTeamId?: any;
    image?: string;
    soldPrice?: number;
    sold_price?: number;
    soldToTeamId?: any;
    soldToTeamName?: string;
    battingStyle?: string;
    bowlingStyle?: string;
    city?: string;
    status?: string;
    slotId?: string;
    isCaptain?: boolean;
    isOwnerCaptain?: boolean;
    stats?: {
        matches: number;
        runs: number;
        wickets: number;
        economy?: string | number;
        city?: string;
    };
    [key: string]: any;
}

export interface TeamData {
    _id: string;
    name: string;
    shortName?: string;
    budget: number;
    spent: number;
    logo?: string;
    isOwnerCaptain?: boolean;
    captainName?: string;
    captainPhoto?: string;
    captainPrice?: number;
    category?: string;
    battingStyle?: string;
    bowlingStyle?: string;
    players?: string[];
    [key: string]: any;
}

export interface LiveBiddingRoomProps {
    user?: any;
    team: TeamData;
    tournamentId: string;
    onLogout: () => void;
    onSwitchRole?: () => void;
    canSwitchRole?: boolean;
}

export const LiveBiddingRoom: React.FC<LiveBiddingRoomProps> = ({
    user,
    team,
    tournamentId,
    onLogout,
    onSwitchRole,
    canSwitchRole = false
}) => {
    const { isDark, colors } = useAppTheme();
    const styles = useThemedStyles(rawStyles);
    const [teamData, setTeamData] = useState<TeamData>(team);
    const [currentPlayer, setCurrentPlayer] = useState<Player | null>(null);
    const [passedTeams, setPassedTeams] = useState<any[]>([]);
    const [totalTeamsCount, setTotalTeamsCount] = useState<number>(0);
    const [currentBid, setCurrentBid] = useState<number>(0);
    const [leadTeam, setLeadTeam] = useState<any>(null);
    const [biddingState, setBiddingState] = useState<'active' | 'paused' | 'break' | 'stopped'>('active');
    const [tournament, setTournament] = useState<any>(null);
    const { largeUnit, smallUnit, formatAmount, formatPrice, formatPriceParts, formatBid, isKtoL, formatSlotBasePrices } = getBudgetUnits(tournament);
    const [slots, setSlots] = useState<any[]>([]);
    const [countdownTimer, setCountdownTimer] = useState<{ timeLeft: number } | null>(null);
    const [squad, setSquad] = useState<Player[]>([]);
    const [allPlayers, setAllPlayers] = useState<Player[]>([]);
    const [otherTeams, setOtherTeams] = useState<TeamData[]>([]);
    const [viewingTeam, setViewingTeam] = useState<TeamData | null>(null);
    const [bidHistoryPlayer, setBidHistoryPlayer] = useState<any | null>(null);
    const [activeTab, setActiveTab] = useState<'auction' | 'squad' | 'slots' | 'teams' | 'unsold' | 'voice'>('auction');
    const [currentUser, setCurrentUser] = useState<any>(user || null);

    useEffect(() => {
        if (user) {
            setCurrentUser(user);
            return;
        }
        safeStorage.getItem('@dab_cric_auction_active_session_v1').then((str) => {
            if (str) {
                try {
                    const parsed = JSON.parse(str);
                    if (parsed?.user) setCurrentUser(parsed.user);
                } catch {
                    // ignore
                }
            }
        }).catch(() => {});
    }, [user]);

    const resolvedUser = user || currentUser;
    const isViewer = (resolvedUser?.role || '').toLowerCase() === 'viewer';
    const isVoiceModerator = ['superadmin', 'admin', 'auctioneer'].includes((resolvedUser?.role || '').toLowerCase());
    const voice = useVoiceChat({ tournamentId, user: resolvedUser });
    const [slotMobileSearch, setSlotMobileSearch] = useState('');
    const [selectedSlotMobile, setSelectedSlotMobile] = useState<string>('all');
    const [notice, setNotice] = useState<string | null>(null);
    const [bidLogs, setBidLogs] = useState<any[]>([]);
    const [announcementModal, setAnnouncementModal] = useState<{ type: 'sold' | 'unsold'; player: any; team?: any; price?: number } | null>(null);
    const lastBidTime = useRef(0);

    const remainingPurse = ((Number(teamData.budget) || 0) - (Number(teamData.spent) || 0)).toFixed(2);
    const isLeading = leadTeam?._id === team._id || leadTeam === team._id;
    const dynamicInc = getBidIncrement(currentBid, tournament?.bidIncrementRules, tournament?.budgetScale);
    const nextBidAmount = !leadTeam ? Number(currentBid || currentPlayer?.basePrice || 10) : (Number(currentBid || 0) + dynamicInc);
    const unsoldPlayers = sortUnsoldPlayersChronologically(allPlayers.filter(p => p.status === 'unsold'));

    const formatInc = (inc: number) => {
        if (inc >= 100) {
            const large = (inc / 100).toFixed(inc % 100 === 0 ? 0 : 2);
            return `+₹${large} ${largeUnit}`;
        }
        return `+₹${inc} ${smallUnit}`;
    };

    useEffect(() => {
        if (announcementModal) {
            const timer = setTimeout(() => {
                setAnnouncementModal(null);
            }, 5500);
            return () => clearTimeout(timer);
        }
    }, [announcementModal]);

    const fetchBidsForPlayer = async (pId: string) => {
        if (!pId || !tournamentId) return;
        try {
            const res = await apiFetch(`/api/tournaments/${tournamentId}/bids?playerId=${pId}`);
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data) && data.length > 0) {
                    setBidLogs(data.map(b => ({
                        team: { name: b.teamName, _id: b.teamId, logo: b.teamLogo, shortName: b.teamShortName },
                        amount: b.bidAmount,
                        time: new Date(b.createdAt)
                    })));
                }
            }
        } catch (e) {
            // ignore
        }
    };

    useEffect(() => {
        socket.connect();
        
        const handleConnect = () => {
            socket.emit('join_auction', { tournamentId, user });
            fetchTournament();
        };
        socket.on('connect', handleConnect);
        if (socket.connected) {
            handleConnect();
        }

        socket.on('new_player', (player: Player) => {
            setCurrentPlayer(player);
            setCurrentBid(player.basePrice || 20);
            setLeadTeam(null);
            setBidLogs([]);
            setPassedTeams([]);
            if (player?._id) {
                fetchBidsForPlayer(player._id);
            }
            showNotice(`New Player: ${player.name}`);
        });

        const handleOwnerPassUpdate = (data: any) => {
            if (Array.isArray(data?.passedTeams)) {
                setPassedTeams(data.passedTeams);
            }
            if (data?.totalTeams !== undefined) {
                setTotalTeamsCount(Number(data.totalTeams) || 0);
            }
        };
        socket.on('owner_passes_updated', handleOwnerPassUpdate);
        socket.on('owner_pass_update', handleOwnerPassUpdate);
        socket.on('auction_state', handleOwnerPassUpdate);

        socket.on('bid_update', (data: { amount: number; team: any; timestamp?: string }) => {
            setCurrentBid(data.amount);
            setLeadTeam(data.team);
            setBidLogs(prev => [{
                team: data.team,
                amount: data.amount,
                time: data.timestamp ? new Date(data.timestamp) : new Date()
            }, ...prev]);
        });

        socket.on('bidding_state_changed', ({ state }: { state: 'active' | 'paused' | 'break' | 'stopped' }) => {
            setBiddingState(state);
            showNotice(`Auction Bidding ${state.toUpperCase()}`);
        });

        socket.on('slot_changed', (data: any) => {
            if (data?.tournament) setTournament((prev: any) => ({ ...prev, ...data.tournament }));
            if (data?.activeSlotId !== undefined) {
                setTournament((prev: any) => ({ ...prev, activeSlotId: data.activeSlotId }));
            }
        });

        socket.on('auction_status_changed', (data: any) => {
            if (data?.tournament) setTournament((prev: any) => ({ ...prev, ...data.tournament }));
            if (data?.biddingState) setBiddingState(data.biddingState);
        });

        socket.on('timer_tick', (data: { timeLeft: number }) => {
            setCountdownTimer(data);
        });

        socket.on('timer_cancelled', (data?: any) => {
            setCountdownTimer(null);
            if (data?.reason === 'new_bid') {
                showNotice(`Timer cancelled by new bid: ${formatPrice(data.amount)}!`);
            } else {
                showNotice('Timer cancelled.');
            }
        });

        socket.on('timer_completed', () => {
            setCountdownTimer(null);
        });

        socket.on('player_sold', (data: { player: Player; team: TeamData }) => {
            setCountdownTimer(null);
            if (data?.team) {
                setOtherTeams(prev => prev.map(t => (t._id === data.team._id || (t as any).id === data.team._id) ? { ...t, ...data.team } : t));
                if (data.team._id === team._id) {
                    setTeamData(prev => ({ ...prev, ...data.team }));
                    setSquad(prev => [...prev, data.player]);
                }
            }
            if (data?.player) {
                setAllPlayers(prev => {
                    const exists = prev.some(p => p._id === data.player._id || (p as any).id === data.player._id);
                    if (exists) return prev.map(p => (p._id === data.player._id || (p as any).id === data.player._id) ? { ...p, ...data.player } : p);
                    return [...prev, data.player];
                });
                setAnnouncementModal({
                    type: 'sold',
                    player: data.player,
                    team: data.team,
                    price: data.player.soldPrice || data.player.sold_price || data.player.currentBid || 0
                });
            }
            fetchTournament();
            setCurrentPlayer(null);
            setLeadTeam(null);
            setPassedTeams([]);
        });

        socket.on('player_unsold', (data?: { player?: Player }) => {
            setCountdownTimer(null);
            const unsoldP = data?.player || currentPlayer;
            if (unsoldP) {
                setAllPlayers(prev => {
                    const exists = prev.some(p => p._id === unsoldP._id || (p as any).id === unsoldP._id);
                    if (exists) return prev.map(p => (p._id === unsoldP._id || (p as any).id === unsoldP._id) ? { ...p, status: 'unsold' } : p);
                    return [...prev, { ...unsoldP, status: 'unsold' }];
                });
                setAnnouncementModal({
                    type: 'unsold',
                    player: unsoldP
                });
            }
            fetchTournament();
            setCurrentPlayer(null);
            setLeadTeam(null);
            setPassedTeams([]);
            showNotice('Player marked as Unsold.');
        });

        socket.on('team_updated', (data: { team: any }) => {
            if (data?.team) {
                setOtherTeams(prev => prev.map(t => (t._id === data.team._id || (t as any).id === data.team._id) ? { ...t, ...data.team } : t));
                if (data.team._id === team._id) {
                    setTeamData(prev => ({ ...prev, ...data.team }));
                }
            }
        });

        socket.on('sale_rolled_back', (data: { player: Player; leadTeam?: any; refundedTeamId: string; refundedAmount: number }) => {
            if (data.refundedTeamId === team._id) {
                setTeamData(prev => ({
                    ...prev,
                    spent: Math.max(0, (prev.spent || 0) - (data.refundedAmount || 0))
                }));
                setSquad(prev => prev.filter(p => p._id !== data.player._id));
            }
            if (data.player) {
                setCurrentPlayer(data.player);
                setCurrentBid(data.player.currentBid || data.player.basePrice);
                setLeadTeam(data.leadTeam || data.player.currentLeadTeamId || null);
                if (data.player._id) fetchBidsForPlayer(data.player._id);
            }
            setPassedTeams([]);
            fetchTournament();
            toast.info('Sale Rolled Back', `Sale reverted! Bidding reopened on ${data.player?.name} at current bid.`);
        });

        socket.on('bid_undone', (data: { currentBid: number; leadTeam: any; bids?: any[]; message?: string }) => {
            setCurrentBid(data.currentBid);
            setLeadTeam(data.leadTeam);
            setCountdownTimer(null);
            if (Array.isArray(data.bids)) {
                setBidLogs(data.bids.map((b: any) => ({
                    team: { name: b.teamName, _id: b.teamId, logo: b.teamLogo, shortName: b.teamShortName },
                    amount: b.bidAmount,
                    time: new Date(b.createdAt),
                    playerId: b.playerId
                })));
            } else {
                setBidLogs(prev => prev.slice(1));
            }
            showNotice(data.message || 'Previous bid erased by Auctioneer.');
        });

        socket.on('unsold_reopened_to_slot', (data: any) => {
            if (data?.players) {
                setAllPlayers(prev => prev.map(p => {
                    const match = data.players.find((rp: any) => rp._id === p._id || rp.id === p._id);
                    return match ? { ...p, ...match } : p;
                }));
            }
            showNotice(`📢 Re-Auction Round: ${data?.reopenedCount || ''} unsold players brought into slot!`);
        });

        socket.on('auction_ended', () => {
            setTournament((prev: any) => ({ ...prev, status: 'completed' }));
            setBiddingState('stopped');
            setCountdownTimer(null);
            showNotice('🏆 AUCTION OFFICIALLY CONCLUDED!');
        });

        socket.on('player_released_to_pending', (data: any) => {
            fetchTournament();
            if (data?.message) toast.info('Notice', data.message);
        });

        return () => {
            socket.off('new_player');
            socket.off('bid_update');
            socket.off('bidding_state_changed');
            socket.off('slot_changed');
            socket.off('auction_status_changed');
            socket.off('timer_tick');
            socket.off('timer_cancelled');
            socket.off('timer_completed');
            socket.off('player_sold');
            socket.off('player_unsold');
            socket.off('sale_rolled_back');
            socket.off('bid_undone');
            socket.off('unsold_reopened_to_slot');
            socket.off('auction_ended');
            socket.off('player_released_to_pending');
            socket.off('owner_passes_updated');
            socket.off('owner_pass_update');
            socket.off('auction_state');
            socket.off('connect', handleConnect);
            socket.disconnect();
        };
    }, [tournamentId, team._id]);

    // CRITICAL: Always load data immediately when tournamentId changes,
    // don't wait for socket.connect()!
    useEffect(() => {
        if (tournamentId) {
            fetchTournament();
        }
    }, [tournamentId, team._id]);

    const fetchTournament = async () => {
        try {
            const [tRes, sRes, pRes, teamRes] = await Promise.all([
                apiFetch(`/api/tournaments/${tournamentId}`).then(r => r.json()).catch(() => null),
                apiFetch(`/api/tournaments/${tournamentId}/slots`).then(r => r.json()).catch(() => []),
                apiFetch(`/api/players/${tournamentId}`).then(r => r.json()).catch(() => []),
                apiFetch(`/api/teams/${tournamentId}`).then(r => r.json()).catch(() => [])
            ]);

            const tourneyObj = tRes?.tournament || tRes;
            if (tourneyObj && (tourneyObj._id || tourneyObj.id)) {
                setTournament(tourneyObj);
                if (tourneyObj.biddingState) {
                    setBiddingState(tourneyObj.biddingState);
                } else if (tourneyObj.status === 'live') {
                    setBiddingState('active');
                }
            }

            // Sync all players and my squad (OUTSIDE tournament if-check)
            const playerList = Array.isArray(pRes) ? pRes : [];
            setAllPlayers(playerList);

            const currentTeamObj = teamData || team;
            const myTeamId = team?._id || (team as any)?.id || teamData?._id;
            const acquired = sortSoldPlayersChronologically(
                playerList.filter((p: any) => {
                    const soldId = typeof p.soldToTeamId === 'object' && p.soldToTeamId ? (p.soldToTeamId._id || p.soldToTeamId.id) : p.soldToTeamId;
                    return soldId && (soldId === myTeamId || soldId === team?._id || soldId === teamData?._id) && p.status === 'sold';
                }),
                currentTeamObj
            );
            let captainPlayer = acquired.find((p: any) => p.isCaptain || String(p._id || '').startsWith('pl_cap_') || String(p._id || '').startsWith('owner_cap_'));

            if (!captainPlayer && (currentTeamObj?.isOwnerCaptain || (currentTeamObj as any)?.captainName)) {
                captainPlayer = {
                    _id: `owner_cap_${myTeamId}`,
                    name: currentTeamObj.captainName || `${currentTeamObj.name} Captain`,
                    image: currentTeamObj.captainPhoto || '',
                    category: 'Captain (All-Rounder)',
                    battingStyle: 'Right-Hand Bat',
                    bowlingStyle: 'Right-Arm Medium',
                    basePrice: Number(currentTeamObj.captainPrice) || 0,
                    soldPrice: Number(currentTeamObj.captainPrice) || 0,
                    sold_price: Number(currentTeamObj.captainPrice) || 0,
                    status: 'sold',
                    isCaptain: true,
                    soldToTeamId: myTeamId,
                    soldToTeamName: currentTeamObj.name
                };
            }

            let fullSquad = acquired;
            if (captainPlayer) {
                const capPrice = Number(currentTeamObj?.captainPrice) || Number(captainPlayer.soldPrice) || Number(captainPlayer.basePrice) || 0;
                const updatedCap = {
                    ...captainPlayer,
                    basePrice: capPrice,
                    soldPrice: capPrice,
                    sold_price: capPrice,
                    isCaptain: true
                };
                fullSquad = [updatedCap, ...acquired.filter((p: any) => p._id !== captainPlayer._id)];
            }
            setSquad(fullSquad);

            // Sync current bidding player
            let active = null;
            if (tourneyObj?.currentBiddingPlayerId) {
                active = playerList.find((p: any) => (p._id && p._id === tourneyObj.currentBiddingPlayerId) || (p.id && p.id === tourneyObj.currentBiddingPlayerId));
            }
            if (!active) {
                active = playerList.find((p: any) => p.status === 'bidding');
            }
            if (active) {
                setCurrentPlayer(active);
                setCurrentBid(active.currentBid || active.basePrice);
                if (active.currentLeadTeamId) {
                    setLeadTeam(active.currentLeadTeamId);
                }
                fetchBidsForPlayer(active._id || active.id);
            }

            if (Array.isArray(sRes)) {
                setSlots(sRes);
            }
            if (Array.isArray(teamRes)) {
                const currentTeam = teamRes.find((t: any) => (t._id && t._id === myTeamId) || (t.id && t.id === myTeamId));
                if (currentTeam) setTeamData(prev => ({ ...prev, ...currentTeam }));
                setOtherTeams(teamRes.filter((t: any) => t._id !== myTeamId && t.id !== myTeamId));
            }
        } catch (err) {
            console.error('Error fetching tournament/slots:', err);
        }
    };

    const showNotice = (msg: string) => {
        setNotice(msg);
        setTimeout(() => setNotice(null), 3500);
    };

    const handlePlaceBid = (increment?: number) => {
        if (biddingState === 'break') {
            toast.info('On Break', 'Auction is currently on a short break. It will resume shortly.');
            return;
        }

        if (biddingState === 'paused') {
            toast.warning('Paused', 'Bidding is currently paused by the auctioneer.');
            return;
        }

        if (!currentPlayer) {
            toast.warning('No Player', 'No player is currently on stage for bidding.');
            return;
        }

        if ((tournament?.status === 'upcoming' || biddingState === 'stopped') && !currentPlayer) {
            toast.info('Upcoming', 'Auction has not officially started yet!');
            return;
        }

        if (tournament && squad.length >= (tournament.squadSizeLimit || 25)) {
            toast.error('Squad Full', `Max squad limit of ${tournament.squadSizeLimit || 25} players reached.`);
            return;
        }

        const dynamicInc = getBidIncrement(currentBid, tournament?.bidIncrementRules, tournament?.budgetScale);
        let newBid: number;
        if (!leadTeam) {
            newBid = Number(currentBid || currentPlayer.basePrice || 10);
        } else {
            newBid = Number(currentBid || 0) + Number(increment || dynamicInc);
        }

        const remainingPurseLakhs = Math.max(0, ((Number(teamData.budget) || 0) - (Number(teamData.spent) || 0)) * 100);

        if (newBid > remainingPurseLakhs) {
            toast.error('Insufficient Budget', `Remaining purse is ₹${((Number(teamData.budget) || 0) - (Number(teamData.spent) || 0)).toFixed(2)} ${largeUnit} (₹${remainingPurseLakhs.toFixed(0)} ${smallUnit}).`);
            return;
        }

        const now = Date.now();
        if (now - lastBidTime.current < 500) return;
        lastBidTime.current = now;

        socket.emit('place_bid', {
            playerId: currentPlayer._id,
            tournamentId,
            bidAmount: newBid,
            teamId: team._id
        });
    };

    return (
        <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]}>
            <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

            {/* Header: Team & Purse Overview */}
            <View style={styles.header}>
                <View style={styles.teamInfo}>
                    <View style={styles.teamLogoBadge}>
                        <SafeImage
                            uri={isViewer ? tournament?.logo : teamData.logo}
                            style={{ width: '100%', height: '100%', resizeMode: 'contain' }}
                            fallback={
                                <Text style={styles.teamLogoText}>
                                    {isViewer
                                        ? (resolvedUser?.name || resolvedUser?.username || 'MB').substring(0, 2).toUpperCase()
                                        : (teamData.shortName || teamData.name.substring(0, 2))}
                                </Text>
                            }
                            previewable={true}
                            previewTitle={isViewer ? (tournament?.name || 'Member View') : teamData.name}
                        />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.teamName} numberOfLines={1}>
                            {isViewer ? (resolvedUser?.name || resolvedUser?.username || 'Auction Member') : teamData.name}
                        </Text>
                        <Text style={styles.teamSub} numberOfLines={1}>
                            {isViewer ? `${tournament?.name || 'Dab Cric Auction'} • Member` : 'Dab Cric Auction • Owner Room'}
                        </Text>
                    </View>
                </View>

                <View style={styles.headerRight}>
                    {isViewer ? (
                        <View style={[styles.purseBadge, { backgroundColor: '#ecfdf5', borderColor: '#a7f3d0', paddingHorizontal: 7, paddingVertical: 3 }]}>
                            <Text style={[styles.purseLabel, { color: '#047857', fontSize: 7.5 }]}>MEMBER</Text>
                            <Text style={[styles.purseAmount, { color: '#059669', fontSize: 10 }]}>View+Voice</Text>
                        </View>
                    ) : (
                        <View style={styles.purseBadge}>
                            <Text style={styles.purseLabel}>PURSE LEFT</Text>
                            <Text style={styles.purseAmount}>₹ {Number((Number(remainingPurse) || 0).toFixed(2))} <Text style={styles.purseUnit}>{largeUnit}</Text></Text>
                        </View>
                    )}
                    <TouchableOpacity 
                        onPress={() => {
                            fetchTournament();
                            toast.success('Refreshed', 'Auction state updated!');
                        }} 
                        style={[styles.iconButton, { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' }]}
                        accessibilityLabel="Refresh Data"
                    >
                        <RotateCcw size={16} color="#2563eb" />
                    </TouchableOpacity>
                    {canSwitchRole && onSwitchRole && (
                        <TouchableOpacity onPress={onSwitchRole} style={styles.iconButton}>
                            <Shield size={16} color="#2563eb" />
                        </TouchableOpacity>
                    )}
                    <TouchableOpacity onPress={onLogout} style={styles.iconButton}>
                        <LogOut size={16} color="#64748b" />
                    </TouchableOpacity>
                </View>
            </View>

            {/* In-App Notice Banner */}
            {notice && (
                <View style={styles.noticeBanner}>
                    <CheckCircle2 size={14} color="#16a34a" />
                    <Text style={styles.noticeText}>{notice}</Text>
                </View>
            )}

            {/* Final Call 10s Countdown Banner */}
            {countdownTimer && (
                <View style={styles.countdownBanner}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Timer size={16} color="#ffffff" />
                        <Text style={styles.countdownBannerText}>FINAL CALL! HAMMER FALLS IN:</Text>
                    </View>
                    <View style={styles.countdownSecBox}>
                        <Text style={styles.countdownSecText}>{countdownTimer.timeLeft}s</Text>
                    </View>
                </View>
            )}

            {activeTab === 'auction' ? (
                <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                    {tournament?.status === 'completed' ? (
                        <View style={[styles.card, { alignItems: 'center', paddingVertical: 28 }]}>
                            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: '#f3e8ff', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
                                <Trophy size={32} color="#7e22ce" />
                            </View>
                            <View style={{ backgroundColor: '#f3e8ff', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, marginBottom: 8 }}>
                                <Text style={{ fontSize: 10, fontWeight: '900', color: '#7e22ce', textTransform: 'uppercase' }}>🏆 AUCTION OFFICIALLY COMPLETED</Text>
                            </View>
                            <Text style={{ fontSize: 16, fontWeight: '900', color: '#1e1b4b', textAlign: 'center', marginBottom: 4 }}>
                                AUCTION OFFICIALLY COMPLETED
                            </Text>
                            <Text style={{ fontSize: 12, color: '#64748b', textAlign: 'center', paddingHorizontal: 16, marginBottom: 16, lineHeight: 18 }}>
                                All bidding rounds have finished for {tournament?.name || 'this tournament'}. Final rosters are locked!
                            </Text>
                            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
                                <View style={{ flex: 1, backgroundColor: '#f8fafc', padding: 10, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: '#e2e8f0' }}>
                                    <Text style={{ fontSize: 9, fontWeight: '900', color: '#64748b', textTransform: 'uppercase' }}>Sold</Text>
                                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#16a34a', marginTop: 2 }}>
                                        {allPlayers.filter(p => p.status === 'sold').length}
                                    </Text>
                                </View>
                                <View style={{ flex: 1, backgroundColor: '#f8fafc', padding: 10, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: '#e2e8f0' }}>
                                    <Text style={{ fontSize: 9, fontWeight: '900', color: '#64748b', textTransform: 'uppercase' }}>Unsold</Text>
                                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#dc2626', marginTop: 2 }}>
                                        {allPlayers.filter(p => p.status === 'unsold').length}
                                    </Text>
                                </View>
                                <View style={{ flex: 1, backgroundColor: '#f8fafc', padding: 10, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: '#e2e8f0' }}>
                                    <Text style={{ fontSize: 9, fontWeight: '900', color: '#64748b', textTransform: 'uppercase' }}>Teams</Text>
                                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#2563eb', marginTop: 2 }}>
                                        {otherTeams.length + 1}
                                    </Text>
                                </View>
                            </View>
                        </View>
                    ) : (tournament?.status === 'upcoming' || (biddingState === 'stopped' && !currentPlayer)) ? (
                        <View style={[styles.card, { alignItems: 'center', paddingVertical: 28 }]}>
                            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: '#eff6ff', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
                                <Clock size={32} color="#2563eb" />
                            </View>
                            <View style={{ backgroundColor: '#fef3c7', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, marginBottom: 8 }}>
                                <Text style={{ fontSize: 10, fontWeight: '900', color: '#92400e', textTransform: 'uppercase' }}>Standby Screen</Text>
                            </View>
                            <Text style={{ fontSize: 16, fontWeight: '900', color: '#0f172a', textAlign: 'center', marginBottom: 4 }}>
                                AUCTION HAS NOT STARTED YET
                            </Text>
                            <Text style={{ fontSize: 12, color: '#64748b', textAlign: 'center', paddingHorizontal: 16, marginBottom: 16, lineHeight: 18 }}>
                                The live auction for {tournament?.name || 'this tournament'} will begin shortly. Teams and officials are assembling. Please stay tuned!
                            </Text>
                        </View>
                    ) : (biddingState === 'break') ? (
                        <View style={[styles.card, { alignItems: 'center', paddingVertical: 28 }]}>
                            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: '#eff6ff', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
                                <Coffee size={32} color="#1d4ed8" />
                            </View>
                            <View style={{ backgroundColor: '#fef3c7', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, marginBottom: 8 }}>
                                <Text style={{ fontSize: 10, fontWeight: '900', color: '#92400e', textTransform: 'uppercase' }}>Break in Progress</Text>
                            </View>
                            <Text style={{ fontSize: 16, fontWeight: '900', color: '#0f172a', textAlign: 'center', marginBottom: 4 }}>
                                AUCTION IS ON A SHORT BREAK
                            </Text>
                            <Text style={{ fontSize: 12, color: '#64748b', textAlign: 'center', paddingHorizontal: 16, marginBottom: 16, lineHeight: 18 }}>
                                Please wait for a while. The auction will resume shortly after the break!
                            </Text>
                        </View>
                    ) : currentPlayer ? (
                        <View style={styles.card}>
                            {/* In-Card Paused Notification */}
                            {biddingState === 'paused' && (
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#fef3c7', borderWidth: 1, borderColor: '#fde68a', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, marginBottom: 12 }}>
                                    <Pause size={14} color="#d97706" />
                                    <Text style={{ fontSize: 11, fontWeight: '900', color: '#92400e' }}>AUCTION BIDDING IS CURRENTLY PAUSED BY AUCTIONEER</Text>
                                </View>
                            )}
                            {/* Player Header & Avatar */}
                            <View style={styles.playerHero}>
                                <View style={styles.avatarContainer}>
                                    <SafeImage
                                        uri={currentPlayer.image}
                                        style={styles.avatar}
                                        previewable={true}
                                        previewTitle={currentPlayer.name}
                                        fallback={
                                            <View style={styles.avatarFallback}>
                                                <Users size={36} color="#94a3b8" />
                                            </View>
                                        }
                                    />
                                </View>
                                <Text style={styles.playerName}>{currentPlayer.name}</Text>
                                <View style={styles.badgeRow}>
                                    {slots.find(s => s._id === tournament?.activeSlotId) && (
                                        <View style={[styles.categoryBadge, { backgroundColor: '#f3e8ff' }]}>
                                            <Text style={[styles.categoryBadgeText, { color: '#7e22ce' }]}>
                                                Set: {slots.find(s => s._id === tournament?.activeSlotId)?.name}
                                            </Text>
                                        </View>
                                    )}
                                    <View style={styles.categoryBadge}>
                                        <Text style={styles.categoryBadgeText}>{currentPlayer.category}</Text>
                                    </View>
                                    <View style={styles.basePriceBadge}>
                                        <Text style={styles.basePriceText}>Base: {formatPrice(currentPlayer.basePrice)}</Text>
                                    </View>
                                    {(currentPlayer.city || currentPlayer.stats?.city) ? (
                                        <View style={styles.basePriceBadge}>
                                            <Text style={styles.basePriceText}>📍 {currentPlayer.city || currentPlayer.stats?.city}</Text>
                                        </View>
                                    ) : null}
                                </View>

                                {/* Cricket Stats */}
                                {currentPlayer.stats && (
                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 8, padding: 8, backgroundColor: '#f8fafc', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0' }}>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>M: {currentPlayer.stats.matches || 0}</Text>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>•</Text>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>R: {currentPlayer.stats.runs || 0}</Text>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>•</Text>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>W: {currentPlayer.stats.wickets || 0}</Text>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>•</Text>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>Econ: {(currentPlayer.stats as any).economy || (currentPlayer as any).economy || '-'}</Text>
                                    </View>
                                )}
                            </View>

                            {/* Current Highest Bid Section */}
                            <View style={[styles.bidDisplay, isLeading ? styles.bidDisplayLeading : styles.bidDisplayStandard]}>
                                <Text style={styles.bidDisplayLabel}>CURRENT HIGHEST BID</Text>
                                {(() => {
                                    const { amount, unit } = formatPriceParts(currentBid);
                                    return (
                                        <Text style={[styles.bidAmount, isLeading ? styles.bidAmountLeading : styles.bidAmountStandard]}>
                                            ₹ {amount} <Text style={styles.bidUnit}>{unit}</Text>
                                        </Text>
                                    );
                                })()}
                                {leadTeam ? (
                                    <View style={styles.leaderRow}>
                                        <View style={[styles.leaderDot, isLeading && styles.leaderDotActive]} />
                                        <Text style={[styles.leaderText, isLeading && styles.leaderTextActive]}>
                                            {isLeading ? 'You are leading this bid!' : `Leader: ${leadTeam.name || 'Opponent'}`}
                                        </Text>
                                    </View>
                                ) : (
                                    <Text style={styles.awaitingText}>Awaiting opening bid...</Text>
                                )}
                                <View style={{ marginTop: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: isDark ? '#1e293b' : '#ffffff', borderWidth: 1, borderColor: colors.border }}>
                                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                                        Next Min Increment: <Text style={{ color: '#2563eb', fontWeight: '900' }}>+₹{formatAmount(dynamicInc)}</Text> (Rule Configured)
                                    </Text>
                                </View>
                            </View>

                            {/* Quick Bid Action Buttons (Hidden for View-Only Members) */}
                            {isViewer ? (
                                <TouchableOpacity
                                    style={{
                                        marginTop: 10,
                                        backgroundColor: voice.isJoined ? '#ecfdf5' : '#eff6ff',
                                        borderWidth: 1,
                                        borderColor: voice.isJoined ? '#a7f3d0' : '#bfdbfe',
                                        borderRadius: 14,
                                        paddingVertical: 12,
                                        paddingHorizontal: 14,
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        justifyContent: 'space-between'
                                    }}
                                    onPress={() => setActiveTab('voice')}
                                    activeOpacity={0.8}
                                >
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ fontSize: 12, fontWeight: '900', color: voice.isJoined ? '#047857' : '#1d4ed8' }}>
                                            {voice.isJoined ? '🎙️ Voice Room Connected' : '🎙️ Member View + Live Voice'}
                                        </Text>
                                        <Text style={{ fontSize: 11, fontWeight: '600', color: '#475569', marginTop: 2 }}>
                                            Tap to open Live Audio Voice Room &amp; Raise Hand
                                        </Text>
                                    </View>
                                    <ChevronRight size={18} color={voice.isJoined ? '#059669' : '#2563eb'} />
                                </TouchableOpacity>
                            ) : (
                                <View style={styles.biddingActions}>
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                        <Text style={styles.actionsTitle}>DYNAMIC BID INCREMENT</Text>
                                        <Text style={styles.slabInfoText}>Admin Slab: {formatInc(dynamicInc)}</Text>
                                    </View>

                                    {/* Main Hammer Bid Button + Pass Button */}
                                    {(() => {
                                        const hasPassed = passedTeams.some((pt: any) => String(pt.teamId) === String(teamData._id));
                                        const totalOwners = totalTeamsCount || (otherTeams.length + 1);
                                        const cityLock = checkTeamCityLock({
                                            team: teamData,
                                            players: allPlayers,
                                            player: currentPlayer,
                                            tournament
                                        });
                                        const handleOwnerPass = () => {
                                            if (!currentPlayer?._id || !teamData?._id || isLeading || hasPassed || biddingState !== 'active') return;
                                            socket.emit('owner_pass_player', {
                                                tournamentId,
                                                playerId: currentPlayer._id,
                                                teamId: teamData._id,
                                                ownerName: resolvedUser?.name || resolvedUser?.username || ''
                                            });
                                        };
                                        return (
                                            <>
                                                {cityLock.locked && (
                                                    <View style={{ marginBottom: 10, padding: 12, borderRadius: 12, backgroundColor: '#fff1f2', borderWidth: 1, borderColor: '#fecdd3' }}>
                                                        <Text style={{ fontSize: 10, fontWeight: '900', color: '#be123c', textTransform: 'uppercase' }}>
                                                            🔒 City Limit Locked ({cityLock.city}: {cityLock.count}/{cityLock.limit})
                                                        </Text>
                                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#881337', marginTop: 2 }}>
                                                            {cityLock.city} ના {cityLock.count} players તમારા squad માં already add થઈ ગયા છે, એટલે આ player પર bid કરી શકાશે નહીં.
                                                        </Text>
                                                    </View>
                                                )}

                                                <TouchableOpacity
                                                    style={[
                                                        styles.hammerMainButton,
                                                        isLeading && styles.hammerMainButtonLeading,
                                                        (cityLock.locked || biddingState !== 'active') && styles.hammerMainButtonDisabled
                                                    ]}
                                                    onPress={() => handlePlaceBid()}
                                                    disabled={isLeading || cityLock.locked || biddingState !== 'active'}
                                                    activeOpacity={0.85}
                                                >
                                                    <View style={styles.hammerIconCircle}>
                                                        <Gavel size={22} color={isLeading ? '#15803d' : '#ffffff'} />
                                                    </View>
                                                    <View style={styles.hammerTextCol}>
                                                        <Text style={[styles.hammerSubText, isLeading && styles.hammerSubTextLeading]}>
                                                            {cityLock.locked ? `🔒 CITY LIMIT LOCKED (${cityLock.city})` : isLeading ? 'YOU HOLD WINNING BID' : !leadTeam ? 'OPEN AT BASE PRICE' : 'SMASH HAMMER TO BID'}
                                                        </Text>
                                                        <Text style={[styles.hammerMainText, isLeading && styles.hammerMainTextLeading]}>
                                                            {cityLock.locked ? `Bid Locked (${cityLock.count}/${cityLock.limit} ${cityLock.city})` : isLeading ? `Leading at ${formatPrice(currentBid)}` : !leadTeam ? `HAMMER OPENING: ${formatPrice(nextBidAmount)}` : `HAMMER BID: ${formatPrice(nextBidAmount)}`}
                                                        </Text>
                                                    </View>
                                                    {!isLeading && !cityLock.locked && (
                                                        <View style={styles.hammerIncCol}>
                                                            <Text style={styles.hammerIncLabel}>{!leadTeam ? 'Opening' : 'Slab'}</Text>
                                                            <Text style={styles.hammerIncVal}>{!leadTeam ? 'Base' : formatInc(dynamicInc)}</Text>
                                                        </View>
                                                    )}
                                                </TouchableOpacity>

                                                {!isLeading && biddingState === 'active' && (
                                                    hasPassed ? (
                                                        <View style={{ marginTop: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', alignItems: 'center' }}>
                                                            <Text style={{ fontSize: 12, fontWeight: '900', color: '#b45309' }}>
                                                                ✓ You Passed ({passedTeams.length}/{totalOwners} Owners Passed)
                                                            </Text>
                                                        </View>
                                                    ) : (
                                                        <TouchableOpacity
                                                            onPress={handleOwnerPass}
                                                            activeOpacity={0.8}
                                                            style={{ marginTop: 8, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border, alignItems: 'center' }}
                                                        >
                                                            <Text style={{ fontSize: 12, fontWeight: '900', color: colors.text }}>
                                                                ⏭️ Pass Player ({passedTeams.length}/{totalOwners} Passed)
                                                            </Text>
                                                        </TouchableOpacity>
                                                    )
                                                )}
                                            </>
                                        );
                                    })()}
                                </View>
                            )}
                        </View>
                    ) : (
                        <View style={styles.emptyStage}>
                            <View style={styles.emptyIconCircle}>
                                <Users size={40} color="#94a3b8" />
                            </View>
                            <Text style={styles.emptyTitle}>Stage is Quiet</Text>
                            <Text style={styles.emptySubtitle}>
                                The auctioneer is preparing the next player. The live card will appear automatically.
                            </Text>
                        </View>
                    )}

                    {/* Active Player City Limit Locked Teams (Shown to Owner & Member View) */}
                    {currentPlayer && (() => {
                        const allViewTeams = [teamData, ...otherTeams].filter((t: any) => t && t._id && t._id !== 'viewer_team');
                        const lockedTeams = allViewTeams
                            .map((t: any) => ({ team: t, lock: checkTeamCityLock({ team: t, players: allPlayers, player: currentPlayer, tournament }) }))
                            .filter((x: any) => x.lock.locked);
                        if (lockedTeams.length === 0) return null;
                        return (
                            <View style={[styles.card, { marginTop: 12, backgroundColor: isDark ? '#2a1215' : '#fff1f2', borderColor: isDark ? '#9f1239' : '#fecdd3' }]}>
                                <View style={styles.sectionHeaderRow}>
                                    <Text style={[styles.sectionTitle, { color: isDark ? '#fda4af' : '#be123c' }]}>
                                        🔒 City Limit Locked ({lockedTeams[0].lock.city})
                                    </Text>
                                    <Text style={{ fontSize: 11, fontWeight: '900', color: isDark ? '#fda4af' : '#be123c' }}>
                                        Max {lockedTeams[0].lock.limit} / Team
                                    </Text>
                                </View>
                                <View style={{ gap: 6 }}>
                                    {lockedTeams.map(({ team: t, lock }: any, i: number) => (
                                        <Text key={t._id || i} style={{ fontSize: 11, fontWeight: '700', color: isDark ? '#fecdd3' : '#881337' }}>
                                            • {t.name}{t.captainName ? ` (${t.captainName})` : ''}: {lock.count}/{lock.limit} players from {lock.city}
                                        </Text>
                                    ))}
                                </View>
                            </View>
                        );
                    })()}

                    {/* Active Player Owner Pass Log (Shown to Owner & Member View) */}
                    {currentPlayer && (
                        <View style={[styles.card, { marginTop: 12, backgroundColor: isDark ? '#1c1917' : '#fffbeb', borderColor: isDark ? '#78350f' : '#fde68a' }]}>
                            <View style={styles.sectionHeaderRow}>
                                <Text style={[styles.sectionTitle, { color: isDark ? '#fbbf24' : '#92400e' }]}>
                                    ⏭️ Owner Pass Log
                                </Text>
                                <Text style={{ fontSize: 11, fontWeight: '900', color: isDark ? '#fbbf24' : '#b45309' }}>
                                    {passedTeams.length} / {totalTeamsCount || (otherTeams.length + 1)} Passed
                                </Text>
                            </View>
                            {passedTeams.length === 0 ? (
                                <Text style={{ fontSize: 11, color: isDark ? '#d6d3d1' : '#92400e', fontStyle: 'italic' }}>
                                    No owners passed on {currentPlayer.name} yet.
                                </Text>
                            ) : (
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                                    {passedTeams.map((pt: any, i: number) => (
                                        <View
                                            key={pt.teamId || i}
                                            style={{
                                                paddingHorizontal: 10,
                                                paddingVertical: 5,
                                                borderRadius: 10,
                                                backgroundColor: colors.card,
                                                borderWidth: 1,
                                                borderColor: isDark ? '#78350f' : '#fcd34d'
                                            }}
                                        >
                                            <Text style={{ fontSize: 11, fontWeight: '800', color: colors.text }}>
                                                #{i + 1} {pt.ownerName ? `${pt.teamName} (${pt.ownerName})` : pt.teamName}
                                            </Text>
                                        </View>
                                    ))}
                                </View>
                            )}
                        </View>
                    )}

                    {/* Live Bid Stream Card */}
                    <View style={[styles.card, { marginTop: 12 }]}>
                        <View style={styles.sectionHeaderRow}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Radio size={16} color="#e11d48" />
                                <Text style={styles.sectionTitle}>Live Bid Activity</Text>
                            </View>
                            <Text style={styles.sectionSub}>
                                {bidLogs.length} {bidLogs.length === 1 ? 'bid' : 'bids'}
                            </Text>
                        </View>

                        {bidLogs.length === 0 ? (
                            <View style={{ paddingVertical: 14, alignItems: 'center' }}>
                                <Text style={{ fontSize: 11, color: '#94a3b8', fontStyle: 'italic' }}>
                                    No bids placed on current player yet.
                                </Text>
                            </View>
                        ) : (
                            <View style={{ gap: 8, marginTop: 4 }}>
                                {bidLogs.slice(0, 8).map((b, i) => {
                                    const isMyTeam = b.team?._id === team._id;
                                    return (
                                        <View
                                            key={i}
                                            style={{
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                padding: 8,
                                                borderRadius: 10,
                                                backgroundColor: isMyTeam ? '#eff6ff' : '#f8fafc',
                                                borderWidth: 1,
                                                borderColor: isMyTeam ? '#bfdbfe' : '#e2e8f0'
                                            }}
                                        >
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                                <View
                                                    style={{
                                                        width: 28,
                                                        height: 28,
                                                        borderRadius: 6,
                                                        backgroundColor: '#ffffff',
                                                        borderWidth: 1,
                                                        borderColor: '#e2e8f0',
                                                        alignItems: 'center',
                                                        justifyContent: 'center'
                                                    }}
                                                >
                                                    <Text style={{ fontSize: 9, fontWeight: '900', color: '#1e293b' }}>
                                                        {b.team?.shortName || b.team?.name?.substring(0, 2) || 'TM'}
                                                    </Text>
                                                </View>
                                                <View>
                                                    <Text style={{ fontSize: 11, fontWeight: '800', color: isMyTeam ? '#1d4ed8' : '#0f172a' }}>
                                                        {b.team?.name || 'Bidder'} {isMyTeam ? '👑 (You)' : ''}
                                                    </Text>
                                                    <Text style={{ fontSize: 9, color: '#94a3b8' }}>
                                                        {b.time ? (typeof b.time.toLocaleTimeString === 'function' ? b.time.toLocaleTimeString() : new Date(b.time).toLocaleTimeString()) : ''}
                                                    </Text>
                                                </View>
                                            </View>
                                            <Text style={{ fontSize: 11, fontWeight: '900', color: '#16a34a' }}>
                                                {formatPrice(b.amount)}
                                            </Text>
                                        </View>
                                    );
                                })}
                            </View>
                        )}
                    </View>

                    {/* Competitor Purses Quick Section on Live Tab */}
                    {otherTeams.length > 0 && (
                        <View style={[styles.card, { marginTop: 12 }]}>
                            <View style={styles.sectionHeaderRow}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <Wallet size={16} color="#16a34a" />
                                    <Text style={styles.sectionTitle}>Competitor Purses</Text>
                                </View>
                                <Text style={styles.sectionSub}>Tap team to view squad</Text>
                            </View>

                            <View style={styles.competitorList}>
                                {otherTeams.map(t => {
                                    const tPlayers = allPlayers.filter(p => p.soldToTeamId === t._id || p.soldToTeamId === (t as any).id);
                                    const hasCap = t.isOwnerCaptain && !tPlayers.some(p => p.isCaptain || String(p._id || '').startsWith('pl_cap_') || String(p._id || '').startsWith('owner_cap_'));
                                    const squadCount = tPlayers.length + (hasCap ? 1 : 0);
                                    return (
                                        <TouchableOpacity
                                            key={t._id}
                                            style={styles.competitorRow}
                                            onPress={() => setViewingTeam(t)}
                                            activeOpacity={0.7}
                                        >
                                            <View style={styles.competitorLeft}>
                                                <View style={styles.competitorLogoBadge}>
                                                    <SafeImage
                                                        uri={t.logo}
                                                        style={{ width: '100%', height: '100%', resizeMode: 'contain' }}
                                                        fallback={
                                                            <Text style={styles.competitorLogoText}>
                                                                {t.shortName?.substring(0, 3) || t.name.substring(0, 2)}
                                                            </Text>
                                                        }
                                                        previewable={true}
                                                        previewTitle={t.name}
                                                    />
                                                </View>
                                                <View style={{ flex: 1, minWidth: 0 }}>
                                                    <Text style={styles.competitorName} numberOfLines={1}>{t.name}</Text>
                                                    <Text style={styles.competitorSquadCount} numberOfLines={1}>
                                                        {squadCount} {squadCount === 1 ? 'player' : 'players'} • Tap squad
                                                    </Text>
                                                </View>
                                            </View>

                                            <View style={styles.competitorRight}>
                                                <View style={styles.competitorPursePill}>
                                                    <Text style={styles.competitorPurseText}>₹{Number(((Number(t.budget) || 0) - (Number(t.spent) || 0)).toFixed(2))} {largeUnit}</Text>
                                                </View>
                                                <ChevronRight size={16} color="#94a3b8" />
                                            </View>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>
                    )}
                </ScrollView>
            ) : activeTab === 'squad' ? (
                /* Squad Tab */
                <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                    <View style={styles.card}>
                        <View style={styles.squadHeader}>
                            <View>
                                <Text style={styles.squadTitle}>Acquired Squad ({squad.length} / {tournament?.squadSizeLimit || 25})</Text>
                                <Text style={{ fontSize: 11, color: '#64748b', fontWeight: '600', marginTop: 2 }}>
                                    Full Acquisition Ledger & Balance Statement
                                </Text>
                            </View>
                            <View style={{ backgroundColor: '#ecfdf5', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: '#a7f3d0' }}>
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#065f46' }}>
                                    Remaining: ₹{Math.max(0, (Number(teamData.budget) || 100) - (Number(teamData.spent) || 0)).toFixed(2)} {largeUnit}
                                </Text>
                            </View>
                        </View>

                        {/* Excel-like Table Header */}
                        <View style={styles.excelTableHeader}>
                            <Text style={[styles.excelColHeader, { width: 24 }]}>#</Text>
                            <Text style={[styles.excelColHeader, { flex: 1 }]}>PLAYER & ROLE</Text>
                            <Text style={[styles.excelColHeader, { width: 75, textAlign: 'right' }]}>BASE</Text>
                            <Text style={[styles.excelColHeader, { width: 85, textAlign: 'right' }]}>SOLD</Text>
                        </View>

                        {squad.length === 0 ? (
                            <View style={styles.emptySquad}>
                                <Text style={styles.emptySquadText}>No players acquired yet in this auction.</Text>
                            </View>
                        ) : (
                            squad.map((player, idx) => (
                                <View key={player._id || idx} style={styles.excelTableRow}>
                                    <Text style={styles.excelIndexText}>{idx + 1}</Text>
                                    <View style={{ width: 28, height: 28, borderRadius: 6, overflow: 'hidden', backgroundColor: '#f1f5f9', marginHorizontal: 4, justifyContent: 'center', alignItems: 'center' }}>
                                        <SafeImage
                                            uri={player.image}
                                            style={{ width: '100%', height: '100%' }}
                                            previewable={true}
                                            previewTitle={player.name}
                                            fallback={<User size={14} color="#94a3b8" />}
                                        />
                                    </View>
                                    <View style={{ flex: 1, paddingHorizontal: 4 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                            <Text style={styles.excelPlayerName} numberOfLines={1}>{player.name}</Text>
                                            {player.isCaptain && (
                                                <View style={{ backgroundColor: '#fef3c7', paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4 }}>
                                                    <Text style={{ fontSize: 8, fontWeight: '900', color: '#92400e' }}>👑 C</Text>
                                                </View>
                                            )}
                                        </View>
                                        <Text style={styles.excelPlayerCategory}>{player.category}</Text>
                                    </View>
                                    <Text style={styles.excelBasePriceText}>{formatPrice(player.basePrice || 0)}</Text>
                                    <Text style={styles.excelSoldPriceText}>{formatPrice(player.soldPrice || player.sold_price || player.currentBid || player.basePrice || 0)}</Text>
                                </View>
                            ))
                        )}

                        {/* Excel Sheet Financial Balance Statement Footer */}
                        {squad.length > 0 && (() => {
                            const totalBase = squad.reduce((sum, p) => sum + (Number(p.basePrice) || 0), 0);
                            const totalSold = squad.reduce((sum, p) => sum + (Number(p.soldPrice || p.sold_price || p.currentBid || p.basePrice) || 0), 0);
                            const budgetLarge = Number(teamData.budget) || 100;
                            const spentLarge = Number(teamData.spent) || 0;
                            const remainingLarge = Math.max(0, budgetLarge - spentLarge).toFixed(2);

                            return (
                                <View style={styles.excelFooterCard}>
                                    <View style={styles.excelFooterRow}>
                                        <Text style={styles.excelFooterLabel}>TOTAL SQUAD VALUE ({squad.length} PLAYERS):</Text>
                                        <View style={{ flexDirection: 'row', gap: 10 }}>
                                            <Text style={styles.excelFooterSub}>Base: {formatPrice(totalBase)}</Text>
                                            <Text style={styles.excelFooterTotalSold}>Sold: {formatPrice(totalSold)}</Text>
                                        </View>
                                    </View>

                                    <View style={styles.excelBalanceStrip}>
                                        <View style={styles.excelBalanceItem}>
                                            <Text style={styles.excelBalanceTag}>TOTAL BUDGET</Text>
                                            <Text style={styles.excelBalanceVal}>₹{budgetLarge} {largeUnit}</Text>
                                        </View>
                                        <View style={styles.excelBalanceItem}>
                                            <Text style={styles.excelBalanceTag}>TOTAL SPENT</Text>
                                            <Text style={[styles.excelBalanceVal, { color: '#dc2626' }]}>₹{spentLarge.toFixed(2)} {largeUnit}</Text>
                                        </View>
                                        <View style={[styles.excelBalanceItem, styles.excelBalanceHighlight]}>
                                            <Text style={[styles.excelBalanceTag, { color: '#166534' }]}>REMAINING</Text>
                                            <Text style={[styles.excelBalanceVal, { color: '#15803d', fontWeight: '900' }]}>₹{remainingLarge} {largeUnit}</Text>
                                        </View>
                                    </View>
                                </View>
                            );
                        })()}
                    </View>
                </ScrollView>
            ) : activeTab === 'slots' ? (
                /* Slots Tab */
                <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                    <View style={styles.card}>
                        <View style={styles.squadHeader}>
                            <View>
                                <Text style={styles.squadTitle}>Slots / Sets Wise Players</Text>
                                <Text style={{ fontSize: 11, color: '#64748b', fontWeight: '600', marginTop: 2 }}>
                                    Upcoming auction slots and players list
                                </Text>
                            </View>
                            <View style={{ backgroundColor: '#f3e8ff', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 }}>
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#7e22ce' }}>
                                    {slots.length} Slots
                                </Text>
                            </View>
                        </View>

                        {/* Search in Slots */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 12 }}>
                            <Search size={14} color="#94a3b8" />
                            <TextInput
                                placeholder="Search players in slots..."
                                placeholderTextColor="#94a3b8"
                                value={slotMobileSearch}
                                onChangeText={setSlotMobileSearch}
                                style={{ flex: 1, fontSize: 12, marginLeft: 6, color: '#0f172a', padding: 0 }}
                            />
                        </View>

                        {/* Horizontal Slot Chips */}
                        {slots.length > 0 && (
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
                                <TouchableOpacity
                                    onPress={() => setSelectedSlotMobile('all')}
                                    style={[{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#f1f5f9', marginRight: 6 }, selectedSlotMobile === 'all' && { backgroundColor: '#7e22ce' }]}
                                >
                                    <Text style={[{ fontSize: 11, fontWeight: '800', color: '#475569' }, selectedSlotMobile === 'all' && { color: '#ffffff' }]}>
                                        All Slots ({slots.length})
                                    </Text>
                                </TouchableOpacity>
                                {slots.map(s => {
                                    const isActive = tournament?.activeSlotId === s._id;
                                    const isSel = selectedSlotMobile === s._id;
                                    return (
                                        <TouchableOpacity
                                            key={s._id}
                                            onPress={() => setSelectedSlotMobile(s._id)}
                                            style={[{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#f1f5f9', marginRight: 6 }, isSel && { backgroundColor: '#7e22ce' }]}
                                        >
                                            <Text style={[{ fontSize: 11, fontWeight: '800', color: '#475569' }, isSel && { color: '#ffffff' }]}>
                                                {isActive ? '🔥 ' : ''}{s.name}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>
                        )}

                        {/* Slot Cards List */}
                        {(() => {
                            const filtered = selectedSlotMobile === 'all' ? slots : slots.filter(s => s._id === selectedSlotMobile);
                            const q = slotMobileSearch.trim().toLowerCase();

                            if (slots.length === 0) {
                                return (
                                    <View style={styles.emptySquad}>
                                        <Text style={styles.emptySquadText}>No custom slots configured for this tournament.</Text>
                                    </View>
                                );
                            }

                            return filtered.map(slot => {
                                const isUnsoldSlot = slot.isDefaultUnsold || slot.slotType === 'unsold';
                                const isActive = tournament?.activeSlotId === slot._id;
                                let sPlayers = sortSlotPlayers(allPlayers.filter(p =>
                                    p.slotId === slot._id ||
                                    (p as any).originalSlotId === slot._id ||
                                    (isUnsoldSlot && (p.slotId === slot._id || p.status === 'unsold'))
                                ));
                                if (q) {
                                    sPlayers = sPlayers.filter(p => p.name?.toLowerCase().includes(q) || p.category?.toLowerCase().includes(q));
                                }

                                const sSold = sPlayers.filter(p => p.status === 'sold');
                                const sPending = sPlayers.filter(p => p.status === 'pending' || (isUnsoldSlot && p.status === 'unsold'));

                                return (
                                    <View key={slot._id} style={{ marginBottom: 16, borderWidth: 1, borderColor: isActive ? '#c084fc' : '#e2e8f0', borderRadius: 14, overflow: 'hidden', backgroundColor: '#ffffff' }}>
                                        {/* Slot Header */}
                                        <View style={{ padding: 10, backgroundColor: isActive ? '#f3e8ff' : '#f8fafc', borderBottomWidth: 1, borderColor: isActive ? '#d8b4fe' : '#e2e8f0', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                                                <View style={{ width: 26, height: 26, borderRadius: 6, backgroundColor: isActive ? '#7e22ce' : '#cbd5e1', justifyContent: 'center', alignItems: 'center', marginRight: 8 }}>
                                                    <Text style={{ fontSize: 11, fontWeight: '900', color: isActive ? '#ffffff' : '#334155' }}>
                                                        {isUnsoldSlot ? '🔄' : (slot.order || slot.name?.substring(0, 2))}
                                                    </Text>
                                                </View>
                                                <View style={{ flex: 1 }}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                                        <Text style={{ fontSize: 13, fontWeight: '800', color: '#0f172a' }} numberOfLines={1}>{slot.name}</Text>
                                                        {isActive && (
                                                            <View style={{ backgroundColor: '#7e22ce', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 }}>
                                                                <Text style={{ fontSize: 8, fontWeight: '900', color: '#ffffff' }}>ACTIVE</Text>
                                                            </View>
                                                        )}
                                                    </View>
                                                    <Text style={{ fontSize: 10, color: '#64748b', marginTop: 1 }}>
                                                        Base: {formatSlotBasePrices(slot, sPlayers)} • {sPlayers.length} total • {sPending.length} upcoming
                                                    </Text>
                                                </View>
                                            </View>
                                        </View>

                                        {/* Slot Players */}
                                        {sPlayers.length === 0 ? (
                                            <View style={{ padding: 14, alignItems: 'center' }}>
                                                <Text style={{ fontSize: 11, color: '#94a3b8', fontStyle: 'italic' }}>No players found in this slot.</Text>
                                            </View>
                                        ) : (
                                            sPlayers.map((player, pIdx) => {
                                                const isCur = currentPlayer?._id === player._id;
                                                const buyer = otherTeams.find(t => t._id === player.soldToTeamId) || (teamData._id === player.soldToTeamId ? teamData : null);

                                                return (
                                                    <View key={player._id || pIdx} style={{ flexDirection: 'row', alignItems: 'center', padding: 10, borderBottomWidth: 1, borderColor: '#f1f5f9', backgroundColor: isCur ? '#faf5ff' : '#ffffff' }}>
                                                        <Text style={{ width: 20, fontSize: 11, color: '#94a3b8', fontWeight: 'bold' }}>{pIdx + 1}</Text>
                                                        <View style={{ width: 34, height: 34, borderRadius: 8, overflow: 'hidden', backgroundColor: '#f1f5f9', marginRight: 8, justifyContent: 'center', alignItems: 'center' }}>
                                                            <SafeImage
                                                                uri={player.image}
                                                                style={{ width: '100%', height: '100%' }}
                                                                previewable={true}
                                                                previewTitle={player.name}
                                                                fallback={<User size={16} color="#94a3b8" />}
                                                            />
                                                        </View>
                                                        <View style={{ flex: 1, marginRight: 6 }}>
                                                            <Text style={{ fontSize: 13, fontWeight: '800', color: '#0f172a' }} numberOfLines={1}>{player.name}</Text>
                                                            <Text style={{ fontSize: 10, color: '#64748b' }}>
                                                                {player.category} {player.battingStyle ? `• ${player.battingStyle}` : ''}
                                                            </Text>
                                                        </View>
                                                        <View style={{ alignItems: 'flex-end' }}>
                                                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569' }}>{formatPrice(player.basePrice || slot.basePrice || 0)}</Text>
                                                            {player.status === 'sold' ? (
                                                                <Text style={{ fontSize: 10, fontWeight: '800', color: '#16a34a' }}>
                                                                    SOLD: {formatPrice(player.soldPrice || player.sold_price || player.currentBid || 0)} {buyer?.shortName ? `(${buyer.shortName})` : ''}
                                                                </Text>
                                                            ) : isCur ? (
                                                                <Text style={{ fontSize: 10, fontWeight: '900', color: '#7e22ce' }}>LIVE NOW</Text>
                                                            ) : player.status === 'unsold' ? (
                                                                <Text style={{ fontSize: 10, fontWeight: '700', color: '#d97706' }}>UNSOLD</Text>
                                                            ) : (
                                                                <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748b' }}>UPCOMING</Text>
                                                            )}
                                                        </View>
                                                    </View>
                                                );
                                            })
                                        )}
                                    </View>
                                );
                            });
                        })()}
                    </View>
                </ScrollView>
            ) : activeTab === 'teams' ? (
                /* Competitors Tab */
                <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                    <View style={styles.card}>
                        <View style={styles.squadHeader}>
                            <Text style={styles.squadTitle}>Competitor Teams ({otherTeams.length})</Text>
                            <Text style={styles.sectionSub}>Tap any team to inspect squad</Text>
                        </View>

                        <View style={styles.competitorList}>
                            {otherTeams.map(t => {
                                const tPlayers = allPlayers.filter(p => p.soldToTeamId === t._id || p.soldToTeamId === (t as any).id);
                                const hasCap = (t as any).isOwnerCaptain || (t as any).captainName;
                                const squadCount = tPlayers.length + (hasCap ? 1 : 0);
                                return (
                                    <TouchableOpacity
                                        key={t._id}
                                        style={styles.competitorRow}
                                        onPress={() => setViewingTeam(t)}
                                        activeOpacity={0.7}
                                    >
                                        <View style={styles.competitorLeft}>
                                            <View style={[styles.competitorLogoBadge, { overflow: 'hidden' }]}>
                                                <SafeImage
                                                    uri={t.logo}
                                                    style={{ width: '100%', height: '100%', resizeMode: 'contain' }}
                                                    fallback={
                                                        <Text style={styles.competitorLogoText}>
                                                            {t.shortName?.substring(0, 3) || t.name.substring(0, 2)}
                                                        </Text>
                                                    }
                                                    previewable={true}
                                                    previewTitle={t.name}
                                                />
                                            </View>
                                            <View>
                                                <Text style={styles.competitorName}>{t.name}</Text>
                                                <Text style={styles.competitorSquadCount}>
                                                    {squadCount} acquired • Purse: ₹{Number(((Number(t.budget) || 0) - (Number(t.spent) || 0)).toFixed(2))} {largeUnit}
                                                </Text>
                                            </View>
                                        </View>

                                        <View style={styles.competitorRight}>
                                            <View style={styles.competitorPursePill}>
                                                <Text style={styles.competitorPurseText}>View Squad</Text>
                                            </View>
                                            <ChevronRight size={16} color="#94a3b8" />
                                        </View>
                                    </TouchableOpacity>
                                );
                            })}
                            {otherTeams.length === 0 && (
                                <View style={styles.emptySquad}>
                                    <Text style={styles.emptySquadText}>No competitor teams found.</Text>
                                </View>
                            )}
                        </View>
                    </View>
                </ScrollView>
            ) : activeTab === 'unsold' ? (
                /* Unsold Tab */
                <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                    <View style={styles.card}>
                        <View style={styles.squadHeader}>
                            <Text style={styles.squadTitle}>Unsold Players Pool ({unsoldPlayers.length})</Text>
                            <Text style={styles.sectionSub}>Eligible for Re-Auction round</Text>
                        </View>

                        {unsoldPlayers.length === 0 ? (
                            <View style={styles.emptySquad}>
                                <Text style={styles.emptySquadText}>No unsold players yet in this auction.</Text>
                            </View>
                        ) : (
                            unsoldPlayers.map((player, idx) => (
                                <View key={player._id || idx} style={styles.squadRow}>
                                    <View style={styles.squadIndex}>
                                        <Text style={styles.squadIndexText}>{idx + 1}</Text>
                                    </View>
                                    <View style={{ width: 34, height: 34, borderRadius: 8, overflow: 'hidden', backgroundColor: '#f1f5f9', marginRight: 8, justifyContent: 'center', alignItems: 'center' }}>
                                        <SafeImage
                                            uri={player.image}
                                            style={{ width: '100%', height: '100%' }}
                                            previewable={true}
                                            previewTitle={player.name}
                                            fallback={<User size={16} color="#94a3b8" />}
                                        />
                                    </View>
                                    <View style={styles.squadInfo}>
                                        <Text style={styles.squadName}>{player.name}</Text>
                                        <Text style={styles.squadCategory}>
                                            {player.category} {player.battingStyle ? `• ${player.battingStyle}` : ''}
                                        </Text>
                                    </View>
                                    <View style={{ alignItems: 'flex-end' }}>
                                        <Text style={[styles.squadPrice, { color: '#0f172a' }]}>Base: {formatPrice(player.basePrice)}</Text>
                                        <Text style={{ fontSize: 10, color: '#d97706', fontWeight: 'bold' }}>Unsold</Text>
                                    </View>
                                </View>
                            ))
                        )}
                    </View>
                </ScrollView>
            ) : (
                /* Voice Room Tab */
                <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                    <VoiceChatPanel voice={voice} isModerator={isVoiceModerator} />
                </ScrollView>
            )}

            {/* Competitor Team Purchased Squad Modal */}
            <Modal
                visible={!!viewingTeam}
                transparent={true}
                animationType="slide"
                onRequestClose={() => setViewingTeam(null)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        {viewingTeam && (
                            <>
                                <View style={styles.modalHeader}>
                                    <View style={styles.modalTeamRow}>
                                        <View style={styles.modalTeamLogo}>
                                            <SafeImage
                                                uri={viewingTeam.logo}
                                                style={{ width: '100%', height: '100%', resizeMode: 'contain' }}
                                                fallback={
                                                    <Text style={styles.modalTeamLogoText}>
                                                        {viewingTeam.shortName || viewingTeam.name.substring(0, 2)}
                                                    </Text>
                                                }
                                                previewable={true}
                                                previewTitle={viewingTeam.name}
                                            />
                                        </View>
                                        <View style={{ flex: 1, marginLeft: 10 }}>
                                            <Text style={styles.modalTeamName}>{viewingTeam.name}</Text>
                                            <Text style={styles.modalTeamSub}>
                                                Purse: ₹{Number(((Number(viewingTeam.budget) || 0) - (Number(viewingTeam.spent) || 0)).toFixed(2))} {largeUnit} • Spent: ₹{Number((Number(viewingTeam.spent) || 0).toFixed(2))} {largeUnit}
                                            </Text>
                                        </View>
                                    </View>
                                    <TouchableOpacity
                                        onPress={() => setViewingTeam(null)}
                                        style={styles.modalCloseBtn}
                                    >
                                        <X size={20} color="#64748b" />
                                    </TouchableOpacity>
                                </View>

                                {(() => {
                                    const rawBought = sortSoldPlayersChronologically(
                                        allPlayers.filter(p => {
                                            const soldId = typeof p.soldToTeamId === 'object' && p.soldToTeamId ? (p.soldToTeamId._id || p.soldToTeamId.id) : p.soldToTeamId;
                                            return soldId && (soldId === viewingTeam._id || soldId === (viewingTeam as any).id) && p.status === 'sold';
                                        }),
                                        viewingTeam
                                    );

                                    let captainPlayer = rawBought.find((p: any) => p.isCaptain || String(p._id || '').startsWith('pl_cap_') || String(p._id || '').startsWith('owner_cap_'));

                                    if (!captainPlayer && (viewingTeam.isOwnerCaptain || (viewingTeam as any).captainName)) {
                                        captainPlayer = {
                                            _id: `owner_cap_${viewingTeam._id}`,
                                            name: viewingTeam.captainName || `${viewingTeam.name} Captain`,
                                            image: viewingTeam.captainPhoto || '',
                                            category: 'Captain (All-Rounder)',
                                            battingStyle: 'Right-Hand Bat',
                                            bowlingStyle: 'Right-Arm Medium',
                                            basePrice: Number(viewingTeam.captainPrice) || 0,
                                            soldPrice: Number(viewingTeam.captainPrice) || 0,
                                            sold_price: Number(viewingTeam.captainPrice) || 0,
                                            status: 'sold',
                                            isCaptain: true,
                                            soldToTeamId: viewingTeam._id,
                                            soldToTeamName: viewingTeam.name
                                        };
                                    }

                                    let teamPlayers = rawBought;
                                    if (captainPlayer) {
                                        const capPrice = Number(viewingTeam.captainPrice) || Number(captainPlayer.soldPrice) || Number(captainPlayer.basePrice) || 0;
                                        const updatedCap = {
                                            ...captainPlayer,
                                            basePrice: capPrice,
                                            soldPrice: capPrice,
                                            sold_price: capPrice,
                                            isCaptain: true
                                        };
                                        teamPlayers = [updatedCap, ...rawBought.filter((p: any) => p._id !== captainPlayer._id)];
                                    }

                                    return (
                                        <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
                                            <View style={styles.modalStatsBar}>
                                                <Text style={styles.modalStatsText}>
                                                    Acquired: <Text style={styles.modalStatsBold}>{teamPlayers.length}</Text> / {tournament?.squadSizeLimit || 25}
                                                </Text>
                                                <Text style={styles.modalStatsText}>
                                                    Total Spent: <Text style={styles.modalStatsBold}>{formatPrice(teamPlayers.reduce((acc, p) => acc + (Number(p.soldPrice || p.sold_price || p.currentBid || p.basePrice) || 0), 0))}</Text>
                                                </Text>
                                            </View>

                                            {teamPlayers.length === 0 ? (
                                                <View style={styles.modalEmpty}>
                                                    <Users size={36} color="#94a3b8" />
                                                    <Text style={styles.modalEmptyTitle}>No Players Purchased Yet</Text>
                                                    <Text style={styles.modalEmptySub}>
                                                        {viewingTeam.name} has not won any bids in this auction yet.
                                                    </Text>
                                                </View>
                                            ) : (
                                                teamPlayers.map((p, idx) => (
                                                    <TouchableOpacity
                                                        key={p._id || idx}
                                                        activeOpacity={p.status === 'sold' && !p.isCaptain ? 0.7 : 1}
                                                        onPress={() => p.status === 'sold' && !p.isCaptain && setBidHistoryPlayer(p)}
                                                        style={[styles.modalPlayerRow, p.isCaptain && { backgroundColor: '#fffbeb', borderColor: '#fde68a' }]}
                                                    >
                                                        <View style={styles.modalPlayerIndex}>
                                                            <Text style={styles.modalPlayerIndexText}>{idx + 1}</Text>
                                                        </View>
                                                        <View style={styles.modalPlayerInfo}>
                                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                                                <Text style={styles.modalPlayerName}>{p.name}</Text>
                                                                {p.isCaptain && (
                                                                    <View style={{ backgroundColor: '#fef3c7', paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4 }}>
                                                                        <Text style={{ fontSize: 8, fontWeight: '900', color: '#92400e' }}>👑 C</Text>
                                                                    </View>
                                                                )}
                                                            </View>
                                                            <Text style={styles.modalPlayerCategory}>
                                                                {p.category} {p.battingStyle ? `• ${p.battingStyle}` : ''}
                                                            </Text>
                                                        </View>
                                                        <View style={styles.modalPlayerPrice}>
                                                            <Text style={styles.modalPlayerPriceText}>{formatPrice(p.soldPrice || p.sold_price || p.currentBid || p.basePrice)}</Text>
                                                            <Text style={styles.modalPlayerBasePrice}>{p.isCaptain ? 'Retention Fee' : `Base: ${formatPrice(p.basePrice)}`}</Text>
                                                        </View>
                                                    </TouchableOpacity>
                                                ))
                                            )}
                                        </ScrollView>
                                    );
                                })()}

                                <View style={styles.modalFooter}>
                                    <TouchableOpacity
                                        style={styles.modalDoneBtn}
                                        onPress={() => setViewingTeam(null)}
                                    >
                                        <Text style={styles.modalDoneBtnText}>Close</Text>
                                    </TouchableOpacity>
                                </View>
                            </>
                        )}
                    </View>
                </View>
            </Modal>

            {/* Real-Time Sold / Unsold Announcement Pop-Up Modal */}
            <Modal
                visible={!!announcementModal}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setAnnouncementModal(null)}
            >
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalCard, { maxHeight: 420, alignItems: 'center', padding: 24 }]}>
                        {announcementModal && (
                            <>
                                <View style={{
                                    paddingHorizontal: 16,
                                    paddingVertical: 6,
                                    borderRadius: 20,
                                    backgroundColor: announcementModal.type === 'sold' ? '#dcfce7' : '#fef3c7',
                                    borderWidth: 1,
                                    borderColor: announcementModal.type === 'sold' ? '#86efac' : '#fde68a',
                                    marginBottom: 16
                                }}>
                                    <Text style={{
                                        fontSize: 14,
                                        fontWeight: '900',
                                        color: announcementModal.type === 'sold' ? '#15803d' : '#b45309',
                                        textTransform: 'uppercase'
                                    }}>
                                        {announcementModal.type === 'sold' ? '🎉 SOLD!' : '⚠️ UNSOLD'}
                                    </Text>
                                </View>

                                <SafeImage
                                    uri={announcementModal.player?.image}
                                    style={{ width: 88, height: 88, borderRadius: 16, marginBottom: 12 }}
                                    previewable={true}
                                    previewTitle={announcementModal.player?.name}
                                    fallback={
                                        <View style={{ width: 88, height: 88, borderRadius: 16, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
                                            <Users size={36} color="#94a3b8" />
                                        </View>
                                    }
                                />

                                <Text style={{ fontSize: 20, fontWeight: '900', color: '#0f172a', textAlign: 'center', marginBottom: 4 }}>
                                    {announcementModal.player?.name}
                                </Text>
                                <Text style={{ fontSize: 12, fontWeight: '700', color: '#64748b', textTransform: 'uppercase', marginBottom: 16 }}>
                                    {announcementModal.player?.category} • Base {formatPrice(announcementModal.player?.basePrice)}
                                </Text>

                                {announcementModal.type === 'sold' ? (
                                    <View style={{ width: '100%', padding: 14, backgroundColor: '#f0fdf4', borderRadius: 16, borderWidth: 1, borderColor: '#bbf7d0', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, marginRight: 8 }}>
                                            <SafeImage
                                                uri={announcementModal.team?.logo}
                                                style={{ width: 34, height: 34, borderRadius: 8, resizeMode: 'contain', backgroundColor: '#ffffff' }}
                                                previewable={true}
                                                previewTitle={announcementModal.team?.name || 'Winner Team'}
                                            />
                                            <View style={{ flex: 1 }}>
                                                <Text style={{ fontSize: 10, fontWeight: '800', color: '#16a34a', textTransform: 'uppercase' }}>Sold To</Text>
                                                <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a' }} numberOfLines={1}>{announcementModal.team?.name || 'Winner'}</Text>
                                            </View>
                                        </View>
                                        <View style={{ alignItems: 'flex-end' }}>
                                            <Text style={{ fontSize: 10, fontWeight: '800', color: '#64748b', textTransform: 'uppercase' }}>Sold Price</Text>
                                            <Text style={{ fontSize: 18, fontWeight: '900', color: '#15803d' }}>
                                                ₹{formatAmount(announcementModal.price)}
                                            </Text>
                                        </View>
                                    </View>
                                ) : (
                                    <View style={{ width: '100%', padding: 12, backgroundColor: '#fffbeb', borderRadius: 14, borderWidth: 1, borderColor: '#fef3c7', marginBottom: 16 }}>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#b45309', textAlign: 'center' }}>
                                            No bids received. Player moved to Unsold Pool and will be eligible for Re-Auction.
                                        </Text>
                                    </View>
                                )}

                                <TouchableOpacity
                                    onPress={() => setAnnouncementModal(null)}
                                    style={{ paddingHorizontal: 24, paddingVertical: 10, backgroundColor: '#0f172a', borderRadius: 12 }}
                                >
                                    <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '800' }}>Dismiss</Text>
                                </TouchableOpacity>
                            </>
                        )}
                    </View>
                </View>
            </Modal>
            {/* Bottom Navigation Bar */}
            <View style={{
                flexDirection: 'row',
                backgroundColor: colors.tabBarBg,
                borderTopWidth: 1,
                borderTopColor: colors.border,
                paddingHorizontal: 6,
                paddingTop: 6,
                paddingBottom: Platform.OS === 'ios' ? 16 : 8,
                gap: 2,
            }}>
                <TouchableOpacity
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: activeTab === 'auction' ? colors.tabActiveBg : 'transparent',
                    }}
                    onPress={() => setActiveTab('auction')}
                >
                    <Gavel size={17} color={activeTab === 'auction' ? '#2563eb' : colors.textMuted} />
                    <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'auction' ? '#2563eb' : colors.textMuted }} numberOfLines={1}>
                        Live
                    </Text>
                </TouchableOpacity>

                {!isViewer && (
                    <TouchableOpacity
                        style={{
                            flex: 1,
                            alignItems: 'center',
                            justifyContent: 'center',
                            paddingVertical: 6,
                            borderRadius: 12,
                            backgroundColor: activeTab === 'squad' ? colors.tabActiveBg : 'transparent',
                        }}
                        onPress={() => setActiveTab('squad')}
                    >
                        <Users size={17} color={activeTab === 'squad' ? '#2563eb' : colors.textMuted} />
                        <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'squad' ? '#2563eb' : colors.textMuted }} numberOfLines={1}>
                            Squad ({squad.length})
                        </Text>
                    </TouchableOpacity>
                )}

                <TouchableOpacity
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: activeTab === 'slots' ? (isDark ? '#2e1065' : '#f3e8ff') : 'transparent',
                    }}
                    onPress={() => setActiveTab('slots')}
                >
                    <Layers size={17} color={activeTab === 'slots' ? '#7c3aed' : colors.textMuted} />
                    <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'slots' ? '#7c3aed' : colors.textMuted }} numberOfLines={1}>
                        Slots ({slots.length})
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: activeTab === 'teams' ? colors.tabActiveBg : 'transparent',
                    }}
                    onPress={() => setActiveTab('teams')}
                >
                    <Shield size={17} color={activeTab === 'teams' ? '#2563eb' : colors.textMuted} />
                    <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'teams' ? '#2563eb' : colors.textMuted }} numberOfLines={1}>
                        Teams ({otherTeams.length})
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: activeTab === 'unsold' ? (isDark ? '#451a03' : '#fef3c7') : 'transparent',
                    }}
                    onPress={() => setActiveTab('unsold')}
                >
                    <RotateCcw size={17} color={activeTab === 'unsold' ? '#d97706' : colors.textMuted} />
                    <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'unsold' ? '#d97706' : colors.textMuted }} numberOfLines={1}>
                        Unsold ({unsoldPlayers.length})
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: activeTab === 'voice' ? (isDark ? '#064e3b' : '#ecfdf5') : 'transparent',
                        position: 'relative',
                    }}
                    onPress={() => setActiveTab('voice')}
                >
                    {voice.isJoined && (
                        <View style={{ position: 'absolute', top: 4, right: 10, width: 6, height: 6, borderRadius: 3, backgroundColor: '#10b981' }} />
                    )}
                    <Mic size={17} color={activeTab === 'voice' ? '#059669' : voice.isJoined ? '#059669' : colors.textMuted} />
                    <Text style={{ fontSize: 10, fontWeight: '800', marginTop: 3, color: activeTab === 'voice' ? '#059669' : voice.isJoined ? '#059669' : colors.textMuted }} numberOfLines={1}>
                        Voice{voice.participants.length > 0 ? ` (${voice.participants.length})` : ''}
                    </Text>
                </TouchableOpacity>
            </View>
            <PlayerBidHistoryModal
                visible={!!bidHistoryPlayer}
                player={bidHistoryPlayer}
                tournamentId={tournamentId}
                tournament={tournament}
                teams={[teamData, ...otherTeams]}
                onClose={() => setBidHistoryPlayer(null)}
            />
        </SafeAreaView>
    );
};

const rawStyles: any = {
    container: {
        flex: 1,
        backgroundColor: '#f8fafc',
        paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 12,
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 10,
        gap: 8,
        backgroundColor: '#ffffff',
        borderBottomWidth: 1,
        borderBottomColor: '#e2e8f0',
        elevation: 2,
    },
    teamInfo: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        flex: 1,
        minWidth: 0,
    },
    teamLogoBadge: {
        width: 38,
        height: 38,
        borderRadius: 10,
        backgroundColor: '#2563eb',
        justifyContent: 'center',
        alignItems: 'center',
    },
    teamLogoText: {
        color: '#ffffff',
        fontSize: 13,
        fontWeight: '900',
    },
    teamName: {
        fontSize: 14,
        fontWeight: '800',
        color: '#0f172a',
    },
    teamSub: {
        fontSize: 11,
        color: '#64748b',
        fontWeight: '600',
    },
    headerRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        flexShrink: 0,
    },
    purseBadge: {
        backgroundColor: '#f0fdf4',
        borderWidth: 1,
        borderColor: '#bbf7d0',
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 4,
        alignItems: 'flex-end',
    },
    purseLabel: {
        fontSize: 8,
        fontWeight: '800',
        color: '#16a34a',
        letterSpacing: 0.5,
    },
    purseAmount: {
        fontSize: 13,
        fontWeight: '900',
        color: '#15803d',
    },
    purseUnit: {
        fontSize: 10,
        color: '#16a34a',
        fontWeight: '600',
    },
    iconButton: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: '#f1f5f9',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#e2e8f0',
    },
    tabBar: {
        flexDirection: 'row',
        backgroundColor: '#ffffff',
        borderBottomWidth: 1,
        borderBottomColor: '#e2e8f0',
        paddingHorizontal: 16,
    },
    tabItem: {
        flex: 1,
        paddingVertical: 12,
        alignItems: 'center',
        borderBottomWidth: 2,
        borderBottomColor: 'transparent',
    },
    activeTabItem: {
        borderBottomColor: '#2563eb',
    },
    tabText: {
        fontSize: 13,
        fontWeight: '700',
        color: '#64748b',
    },
    activeTabText: {
        color: '#2563eb',
    },
    noticeBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#f0fdf4',
        borderBottomWidth: 1,
        borderBottomColor: '#bbf7d0',
        paddingVertical: 6,
    },
    noticeText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#15803d',
    },
    pausedBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#fef3c7',
        borderBottomWidth: 1,
        borderBottomColor: '#fde68a',
        paddingVertical: 6,
    },
    pausedText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#b45309',
        letterSpacing: 0.5,
    },
    upcomingBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#f1f5f9',
        borderBottomWidth: 1,
        borderBottomColor: '#cbd5e1',
        paddingVertical: 8,
    },
    upcomingText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#475569',
        letterSpacing: 0.5,
    },
    breakBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#eff6ff',
        borderBottomWidth: 1,
        borderBottomColor: '#bfdbfe',
        paddingVertical: 8,
    },
    breakText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#1d4ed8',
        letterSpacing: 0.5,
    },
    countdownBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#dc2626',
        paddingHorizontal: 16,
        paddingVertical: 10,
    },
    countdownBannerText: {
        fontSize: 11,
        fontWeight: '900',
        color: '#ffffff',
        letterSpacing: 0.5,
    },
    countdownSecBox: {
        backgroundColor: '#ffffff',
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 6,
    },
    countdownSecText: {
        fontSize: 14,
        fontWeight: '900',
        color: '#dc2626',
    },
    slabInfoText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#2563eb',
    },
    scrollContent: {
        padding: 16,
    },
    card: {
        backgroundColor: '#ffffff',
        borderRadius: 20,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        padding: 20,
        shadowColor: '#64748b',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 2,
    },
    playerHero: {
        alignItems: 'center',
        marginBottom: 20,
    },
    avatarContainer: {
        width: 110,
        height: 110,
        borderRadius: 22,
        backgroundColor: '#f1f5f9',
        borderWidth: 2,
        borderColor: '#e2e8f0',
        overflow: 'hidden',
        marginBottom: 12,
    },
    avatar: {
        width: '100%',
        height: '100%',
    },
    avatarFallback: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    playerName: {
        fontSize: 22,
        fontWeight: '900',
        color: '#0f172a',
        marginBottom: 6,
        textAlign: 'center',
    },
    badgeRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 6,
    },
    categoryBadge: {
        backgroundColor: '#f1f5f9',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 4,
    },
    categoryBadgeText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#475569',
    },
    basePriceBadge: {
        backgroundColor: '#eff6ff',
        borderWidth: 1,
        borderColor: '#bfdbfe',
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 4,
    },
    basePriceText: {
        fontSize: 11,
        fontWeight: '800',
        color: '#1d4ed8',
    },
    bidDisplay: {
        borderRadius: 16,
        padding: 16,
        alignItems: 'center',
        marginBottom: 20,
        borderWidth: 1,
    },
    bidDisplayStandard: {
        backgroundColor: '#f8fafc',
        borderColor: '#e2e8f0',
    },
    bidDisplayLeading: {
        backgroundColor: '#f0fdf4',
        borderColor: '#86efac',
    },
    bidDisplayLabel: {
        fontSize: 10,
        fontWeight: '800',
        color: '#64748b',
        letterSpacing: 1,
        marginBottom: 4,
    },
    bidAmount: {
        fontSize: 42,
        fontWeight: '900',
    },
    bidAmountStandard: {
        color: '#0f172a',
    },
    bidAmountLeading: {
        color: '#15803d',
    },
    bidUnit: {
        fontSize: 20,
        fontWeight: '700',
        color: '#64748b',
    },
    leaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 6,
    },
    leaderDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: '#94a3b8',
    },
    leaderDotActive: {
        backgroundColor: '#16a34a',
    },
    leaderText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#475569',
    },
    leaderTextActive: {
        color: '#15803d',
    },
    awaitingText: {
        fontSize: 11,
        fontWeight: '600',
        color: '#94a3b8',
        marginTop: 4,
    },
    biddingActions: {
        borderTopWidth: 1,
        borderTopColor: '#f1f5f9',
        paddingTop: 16,
    },
    actionsTitle: {
        fontSize: 10,
        fontWeight: '800',
        color: '#64748b',
        letterSpacing: 0.8,
        marginBottom: 10,
        textAlign: 'center',
    },
    hammerMainButton: {
        backgroundColor: '#2563eb',
        borderRadius: 16,
        paddingVertical: 14,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 10,
        elevation: 3,
        shadowColor: '#2563eb',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 6,
    },
    hammerMainButtonLeading: {
        backgroundColor: '#f0fdf4',
        borderWidth: 1.5,
        borderColor: '#86efac',
        shadowColor: '#16a34a',
    },
    hammerMainButtonDisabled: {
        backgroundColor: '#e2e8f0',
        elevation: 0,
        shadowOpacity: 0,
    },
    hammerIconCircle: {
        width: 38,
        height: 38,
        borderRadius: 10,
        backgroundColor: 'rgba(255,255,255,0.2)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    hammerTextCol: {
        flex: 1,
        marginLeft: 12,
    },
    hammerSubText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#bfdbfe',
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },
    hammerSubTextLeading: {
        color: '#16a34a',
    },
    hammerMainText: {
        fontSize: 16,
        fontWeight: '900',
        color: '#ffffff',
    },
    hammerMainTextLeading: {
        color: '#15803d',
    },
    hammerIncCol: {
        alignItems: 'flex-end',
        borderLeftWidth: 1,
        borderLeftColor: 'rgba(255,255,255,0.25)',
        paddingLeft: 10,
    },
    hammerIncLabel: {
        fontSize: 9,
        fontWeight: '700',
        color: '#bfdbfe',
        textTransform: 'uppercase',
    },
    hammerIncVal: {
        fontSize: 13,
        fontWeight: '900',
        color: '#fef08a',
    },
    bidButtonsRow: {
        flexDirection: 'row',
        gap: 8,
    },
    bidButton: {
        flex: 1,
        borderRadius: 14,
        paddingVertical: 12,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
    },
    bidButtonSecondary: {
        backgroundColor: '#f8fafc',
        borderColor: '#cbd5e1',
    },
    bidButtonPrimary: {
        backgroundColor: '#2563eb',
        borderColor: '#1d4ed8',
    },
    bidButtonAccent: {
        backgroundColor: '#16a34a',
        borderColor: '#15803d',
    },
    bidButtonSmall: {
        fontSize: 11,
        fontWeight: '700',
        color: '#475569',
    },
    bidButtonCalc: {
        fontSize: 13,
        fontWeight: '900',
        color: '#0f172a',
    },
    bidButtonSmallPrimary: {
        fontSize: 11,
        fontWeight: '700',
        color: '#bfdbfe',
    },
    bidButtonCalcPrimary: {
        fontSize: 13,
        fontWeight: '900',
        color: '#ffffff',
    },
    bidButtonSmallAccent: {
        fontSize: 11,
        fontWeight: '700',
        color: '#bbf7d0',
    },
    bidButtonCalcAccent: {
        fontSize: 13,
        fontWeight: '900',
        color: '#ffffff',
    },
    emptyStage: {
        alignItems: 'center',
        paddingVertical: 60,
    },
    emptyIconCircle: {
        width: 72,
        height: 72,
        borderRadius: 24,
        backgroundColor: '#e2e8f0',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 16,
    },
    emptyTitle: {
        fontSize: 18,
        fontWeight: '800',
        color: '#334155',
        marginBottom: 6,
    },
    emptySubtitle: {
        fontSize: 12,
        color: '#64748b',
        textAlign: 'center',
        maxWidth: 260,
        lineHeight: 18,
    },
    squadHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 16,
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
    },
    squadTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: '#0f172a',
    },
    squadSpent: {
        fontSize: 12,
        fontWeight: '700',
        color: '#16a34a',
    },
    emptySquad: {
        paddingVertical: 32,
        alignItems: 'center',
    },
    emptySquadText: {
        fontSize: 12,
        color: '#94a3b8',
        fontWeight: '500',
    },
    squadRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
    },
    squadIndex: {
        width: 24,
        alignItems: 'center',
    },
    squadIndexText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#94a3b8',
    },
    squadInfo: {
        flex: 1,
        paddingHorizontal: 10,
    },
    squadName: {
        fontSize: 13,
        fontWeight: '800',
        color: '#0f172a',
    },
    squadCategory: {
        fontSize: 11,
        color: '#64748b',
    },
    squadPrice: {
        paddingLeft: 10,
    },
    squadPriceText: {
        fontSize: 13,
        fontWeight: '900',
        color: '#15803d',
    },
    excelTableHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#f1f5f9',
        paddingVertical: 8,
        paddingHorizontal: 8,
        borderRadius: 8,
        marginBottom: 6,
    },
    excelColHeader: {
        fontSize: 10,
        fontWeight: '900',
        color: '#475569',
        letterSpacing: 0.5,
    },
    excelTableRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        paddingHorizontal: 8,
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
    },
    excelIndexText: {
        width: 24,
        fontSize: 11,
        fontWeight: '700',
        color: '#94a3b8',
    },
    excelPlayerName: {
        fontSize: 13,
        fontWeight: '800',
        color: '#0f172a',
    },
    excelPlayerCategory: {
        fontSize: 11,
        color: '#64748b',
        fontWeight: '600',
        marginTop: 1,
    },
    excelBasePriceText: {
        width: 75,
        fontSize: 11,
        fontWeight: '700',
        color: '#64748b',
        textAlign: 'right',
    },
    excelSoldPriceText: {
        width: 85,
        fontSize: 12,
        fontWeight: '900',
        color: '#15803d',
        textAlign: 'right',
    },
    excelFooterCard: {
        backgroundColor: '#f8fafc',
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: '#cbd5e1',
        padding: 12,
        marginTop: 16,
    },
    excelFooterRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottomWidth: 1,
        borderBottomColor: '#e2e8f0',
        paddingBottom: 8,
        marginBottom: 10,
    },
    excelFooterLabel: {
        fontSize: 10,
        fontWeight: '900',
        color: '#334155',
    },
    excelFooterSub: {
        fontSize: 11,
        fontWeight: '700',
        color: '#64748b',
    },
    excelFooterTotalSold: {
        fontSize: 12,
        fontWeight: '900',
        color: '#047857',
    },
    excelBalanceStrip: {
        flexDirection: 'row',
        gap: 6,
    },
    excelBalanceItem: {
        flex: 1,
        backgroundColor: '#ffffff',
        padding: 8,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#e2e8f0',
    },
    excelBalanceHighlight: {
        backgroundColor: '#f0fdf4',
        borderColor: '#86efac',
    },
    excelBalanceTag: {
        fontSize: 8,
        fontWeight: '900',
        color: '#64748b',
        letterSpacing: 0.5,
    },
    excelBalanceVal: {
        fontSize: 11,
        fontWeight: '800',
        color: '#0f172a',
        marginTop: 2,
    },
    sectionHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
        paddingBottom: 8,
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
    },
    sectionTitle: {
        fontSize: 14,
        fontWeight: '800',
        color: '#0f172a',
    },
    sectionSub: {
        fontSize: 10,
        fontWeight: '600',
        color: '#94a3b8',
    },
    competitorList: {
        gap: 8,
    },
    competitorRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: '#f8fafc',
        borderRadius: 14,
        padding: 10,
        borderWidth: 1,
        borderColor: '#e2e8f0',
    },
    competitorLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        flex: 1,
    },
    competitorLogoBadge: {
        width: 32,
        height: 32,
        borderRadius: 8,
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#cbd5e1',
        justifyContent: 'center',
        alignItems: 'center',
    },
    competitorLogoText: {
        fontSize: 11,
        fontWeight: '800',
        color: '#334155',
        textTransform: 'uppercase',
    },
    competitorName: {
        fontSize: 12,
        fontWeight: '800',
        color: '#0f172a',
    },
    competitorSquadCount: {
        fontSize: 10,
        color: '#64748b',
        fontWeight: '600',
        marginTop: 2,
    },
    competitorRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    competitorPursePill: {
        backgroundColor: '#f0fdf4',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: '#bbf7d0',
    },
    competitorPurseText: {
        fontSize: 11,
        fontWeight: '800',
        color: '#15803d',
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        justifyContent: 'flex-end',
    },
    modalCard: {
        backgroundColor: '#ffffff',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        maxHeight: '85%',
        paddingBottom: 24,
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
        backgroundColor: '#f8fafc',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
    },
    modalTeamRow: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
    },
    modalTeamLogo: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: '#2563eb',
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalTeamLogoText: {
        color: '#ffffff',
        fontSize: 14,
        fontWeight: '900',
    },
    modalTeamName: {
        fontSize: 15,
        fontWeight: '800',
        color: '#0f172a',
    },
    modalTeamSub: {
        fontSize: 11,
        color: '#64748b',
        fontWeight: '600',
        marginTop: 2,
    },
    modalCloseBtn: {
        padding: 6,
        borderRadius: 10,
        backgroundColor: '#f1f5f9',
    },
    modalScroll: {
        paddingHorizontal: 16,
        paddingTop: 12,
    },
    modalStatsBar: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: '#f8fafc',
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        marginBottom: 12,
    },
    modalStatsText: {
        fontSize: 11,
        fontWeight: '600',
        color: '#64748b',
    },
    modalStatsBold: {
        fontWeight: '900',
        color: '#0f172a',
    },
    modalEmpty: {
        alignItems: 'center',
        paddingVertical: 40,
    },
    modalEmptyTitle: {
        fontSize: 14,
        fontWeight: '800',
        color: '#334155',
        marginTop: 8,
    },
    modalEmptySub: {
        fontSize: 11,
        color: '#94a3b8',
        marginTop: 4,
        textAlign: 'center',
    },
    modalPlayerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
    },
    modalPlayerIndex: {
        width: 24,
        alignItems: 'center',
    },
    modalPlayerIndexText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#94a3b8',
    },
    modalPlayerInfo: {
        flex: 1,
        paddingHorizontal: 10,
    },
    modalPlayerName: {
        fontSize: 13,
        fontWeight: '800',
        color: '#0f172a',
    },
    modalPlayerCategory: {
        fontSize: 11,
        color: '#64748b',
        marginTop: 1,
    },
    modalPlayerPrice: {
        alignItems: 'flex-end',
    },
    modalPlayerPriceText: {
        fontSize: 13,
        fontWeight: '900',
        color: '#15803d',
    },
    modalPlayerBasePrice: {
        fontSize: 9,
        color: '#94a3b8',
    },
    modalFooter: {
        paddingHorizontal: 16,
        paddingTop: 12,
    },
    modalDoneBtn: {
        backgroundColor: '#0f172a',
        borderRadius: 14,
        paddingVertical: 12,
        alignItems: 'center',
    },
    modalDoneBtnText: {
        color: '#ffffff',
        fontSize: 13,
        fontWeight: '800',
    },
};

export default LiveBiddingRoom;
