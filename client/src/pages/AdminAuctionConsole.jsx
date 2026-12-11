import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
    Gavel, ArrowRight, User, Users, CheckCircle2, AlertCircle,
    Pause, Play, RotateCcw, Shuffle, Undo2, ArrowLeft, Timer, Coffee, Sparkles, TrendingUp, Layers, X, Flag, Trophy, Crown, FileText, Search, Download, LogOut, Mic, Shield, Eye
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import socket from '../socket';
import { getBudgetUnits, getBidIncrement } from '../utils/currency';
import SafeImage from '../components/SafeImage';
import { exportTournamentSummaryCSVClient, exportTournamentPlayersCSVClient } from '../utils/csvExport';
import { exportTournamentSummaryExcel, exportTournamentSummaryPDF } from '../utils/reportExporter';
import { sortSoldPlayersChronologically, sortUnsoldPlayersChronologically, sortSlotPlayers } from '../utils/playerOrder';
import { useVoiceChat } from '../hooks/useVoiceChat';
import VoiceChatPanel from '../components/voice/VoiceChatPanel';
import SuperAdminMobileSwitcher from '../components/SuperAdminMobileSwitcher';
import SpectatorAnalyticsModal from '../components/SpectatorAnalyticsModal';
import PlayerBidHistoryModal from '../components/PlayerBidHistoryModal';
import { checkTeamCityLock } from '../utils/cityLimit';

const AdminAuctionConsole = () => {
    const { user, logout } = useAuth();
    const isViewer = (user?.role || '').toLowerCase() === 'viewer';
    const { tournamentId } = useParams();
    const navigate = useNavigate();

    const [tournament, setTournament] = useState(null);
    const { largeUnit, smallUnit, formatAmount, formatPrice, formatPriceParts, formatBid, formatSlotBasePrices } = getBudgetUnits(tournament);
    const [allTournaments, setAllTournaments] = useState([]);
    const [bidHistoryPlayer, setBidHistoryPlayer] = useState(null);
    const [players, setPlayers] = useState([]);
    const [teams, setTeams] = useState([]);
    const [slots, setSlots] = useState([]);
    const [showViewsAnalytics, setShowViewsAnalytics] = useState(false);
    const [activeSlotId, setActiveSlotId] = useState(null);
    const [slotDrawMode, setSlotDrawMode] = useState('order'); // 'order' | 'random'
    const [showSlotSelectModal, setShowSlotSelectModal] = useState(false);
    const [slotModalContext, setSlotModalContext] = useState('start'); // 'start' | 'resume' | 'manual' | 'completed'
    const [onlyActiveSlotInQueue, setOnlyActiveSlotInQueue] = useState(false);

    const [currentPlayer, setCurrentPlayer] = useState(null);
    const [currentBid, setCurrentBid] = useState(0);
    const [winningTeam, setWinningTeam] = useState(null);
    const [sidebarTab, setSidebarTab] = useState('teams');
    const [bidLogs, setBidLogs] = useState([]);
    const [passedTeams, setPassedTeams] = useState([]);
    const [totalTeamsCount, setTotalTeamsCount] = useState(0);
    const [playerFilter, setPlayerFilter] = useState('all');
    const [notice, setNotice] = useState(null);
    const [biddingState, setBiddingState] = useState('active');
    const [lastSoldPlayer, setLastSoldPlayer] = useState(null);
    const [adminPrice, setAdminPrice] = useState('');
    const [viewingTeam, setViewingTeam] = useState(null);
    const [countdownTimer, setCountdownTimer] = useState(null);
    const [announcementModal, setAnnouncementModal] = useState(null);
    const [slotConsoleSearch, setSlotConsoleSearch] = useState('');
    const [showDirectSellModal, setShowDirectSellModal] = useState(false);
    const [directSellTargetPlayer, setDirectSellTargetPlayer] = useState(null);
    const [directSellTeamId, setDirectSellTeamId] = useState('');
    const [directSellPrice, setDirectSellPrice] = useState('');
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [tournamentCredentials, setTournamentCredentials] = useState([]);
    const [roomActiveUsers, setRoomActiveUsers] = useState([]);
    const [mobileNav, setMobileNav] = useState('stage'); // 'stage' | 'teams' | 'players' | 'slots' | 'voice'

    const voice = useVoiceChat({ tournamentId, user });

    const currentPlayerRef = React.useRef(null);
    useEffect(() => {
        currentPlayerRef.current = currentPlayer;
    }, [currentPlayer]);

    useEffect(() => {
        if (announcementModal) {
            const timer = setTimeout(() => {
                setAnnouncementModal(null);
            }, 5500);
            return () => clearTimeout(timer);
        }
    }, [announcementModal]);

    useEffect(() => {
        fetchData();

        const handleConnect = () => {
            socket.emit('join_auction', { tournamentId, user });
            socket.emit('get_room_presence', { tournamentId });
            fetchData();
        };
        socket.on('connect', handleConnect);
        if (socket.connected) {
            handleConnect();
        }

        socket.on('room_presence_updated', (data) => {
            if (!data?.tournamentId || String(data.tournamentId) === String(tournamentId)) {
                setRoomActiveUsers(Array.isArray(data?.activeUsers) ? data.activeUsers : []);
            }
        });

        socket.on('bid_update', (data) => {
            setCurrentBid(data.amount);
            setWinningTeam(data.team);
            setBidLogs(prev => [{
                team: data.team,
                amount: data.amount,
                time: data.timestamp ? new Date(data.timestamp) : new Date(),
                playerId: data.playerId
            }, ...prev]);
        });

        socket.on('player_sold', (data) => {
            fetchData();
            if (data?.team) {
                setTeams(prev => prev.map(t => (t._id === data.team._id || t.id === data.team._id) ? { ...t, ...data.team } : t));
            }
            if (data?.player) {
                setPlayers(prev => prev.map(p => (p._id === data.player._id || p.id === data.player._id) ? { ...p, ...data.player } : p));
                setLastSoldPlayer(data.player);
                setAnnouncementModal({
                    type: 'sold',
                    player: data.player,
                    team: data.team,
                    price: data.player.soldPrice || data.player.sold_price || data.player.currentBid || 0
                });
            }
            setCountdownTimer(null);
            setPassedTeams([]);
            showNotice('success', `🔨 ${data?.player?.name || 'Player'} SOLD to ${data?.team?.name || 'Winner'} for ${formatPrice(data?.player?.soldPrice || data?.player?.sold_price || data?.player?.currentBid || 0)}!`);
            nextPlayer();
        });

        socket.on('player_unsold', (data) => {
            fetchData();
            const unsoldPlayer = data?.player || currentPlayer;
            if (unsoldPlayer) {
                setPlayers(prev => prev.map(p => (p._id === unsoldPlayer._id || p.id === unsoldPlayer._id) ? { ...p, status: 'unsold' } : p));
                setAnnouncementModal({
                    type: 'unsold',
                    player: unsoldPlayer
                });
            }
            setCountdownTimer(null);
            setPassedTeams([]);
            showNotice('info', data?.autoUnsoldByAllPass
                ? `All owners passed! ${unsoldPlayer?.name || 'Player'} automatically marked Unsold.`
                : `${unsoldPlayer?.name || 'Player'} marked as Unsold.`);
            nextPlayer();
        });

        socket.on('bidding_state_changed', ({ state }) => {
            setBiddingState(state);
            showNotice('info', `Bidding ${state.toUpperCase()}`);
        });

        const handleOwnerPassUpdate = (data) => {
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

        socket.on('tournament_views_updated', (data) => {
            if (data?.tournamentId === String(tournamentId) && data.viewsCount !== undefined) {
                setTournament(prev => prev ? { ...prev, viewsCount: data.viewsCount } : prev);
            }
        });

        socket.on('live_viewers_updated', (data) => {
            if (data?.tournamentId === String(tournamentId) && data.liveViewers !== undefined) {
                setTournament(prev => prev ? { ...prev, liveViewers: data.liveViewers } : prev);
            }
        });

        socket.on('team_updated', (data) => {
            if (data?.team) {
                setTeams(prev => prev.map(t => (t._id === data.team._id || t.id === data.team._id) ? { ...t, ...data.team } : t));
            }
        });

        socket.on('slot_changed', (data) => {
            setActiveSlotId(data.activeSlotId || null);
            if (data?.slotDrawMode) {
                setSlotDrawMode(data.slotDrawMode);
            }
            if (data?.tournament) {
                setTournament(prev => ({
                    ...prev,
                    ...data.tournament,
                    activeSlotId: data.activeSlotId || null,
                    slotDrawMode: data.slotDrawMode || data.tournament.slotDrawMode || prev.slotDrawMode || 'order'
                }));
                if (data.tournament.slotDrawMode) {
                    setSlotDrawMode(data.tournament.slotDrawMode);
                }
            }
        });

        socket.on('bid_undone', (data) => {
            setCurrentBid(data.currentBid);
            setWinningTeam(data.leadTeam);
            setCountdownTimer(null);
            if (Array.isArray(data.bids)) {
                setBidLogs(data.bids.map(b => ({
                    team: { name: b.teamName, _id: b.teamId, logo: b.teamLogo, shortName: b.teamShortName },
                    amount: b.bidAmount,
                    time: new Date(b.createdAt),
                    playerId: b.playerId,
                    bidId: b._id
                })));
            } else {
                setBidLogs(prev => prev.slice(1));
            }
            showNotice('info', data.message || 'Last bid was undone by Auctioneer.');
        });

        socket.on('sale_rolled_back', (data) => {
            fetchData();
            if (data?.player) {
                setCurrentPlayer(data.player);
                setCurrentBid(data.player.currentBid || data.player.basePrice);
                const leadId = data.player.currentLeadTeamId;
                const resolvedLead = data.leadTeam || (leadId ? teams.find(t => String(t._id || t.id) === String(leadId)) : null);
                setWinningTeam(resolvedLead || null);
                if (data.player._id) fetchBidsForPlayer(data.player._id);
            }
            setPassedTeams([]);
            setLastSoldPlayer(null);
            showNotice('info', `Sale rolled back! Bidding reopened on ${data?.player?.name || 'Player'} at current bid.`);
        });

        // 10-Second Timer Listeners
        socket.on('timer_tick', (data) => {
            setCountdownTimer(data);
        });

        socket.on('timer_cancelled', (data) => {
            setCountdownTimer(null);
            if (data?.reason === 'new_bid') {
                showNotice('info', `⚡ New bid placed (${formatPrice(data.amount)})! 10s timer cancelled.`);
            } else {
                showNotice('info', 'Countdown timer cancelled by Admin.');
            }
        });

        socket.on('timer_completed', (data) => {
            setCountdownTimer(null);
            if (data?.outcome === 'sold') {
                showNotice('success', `⏱️ Time Expired! ${data?.player?.name || 'Player'} SOLD!`);
            } else {
                showNotice('info', `⏱️ Time Expired! Marked Unsold.`);
            }
        });

        socket.on('auction_status_changed', (data) => {
            if (data?.tournament) {
                setTournament(prev => ({ ...prev, ...data.tournament }));
                if (data.tournament.activeSlotId !== undefined) {
                    setActiveSlotId(data.tournament.activeSlotId || null);
                }
            }
            if (data?.biddingState) {
                setBiddingState(data.biddingState);
            }
        });

        socket.on('unsold_reopened_to_slot', (data) => {
            if (data?.players) {
                setPlayers(prev => prev.map(p => {
                    const match = data.players.find(rp => rp._id === p._id || rp.id === p._id);
                    return match ? { ...p, ...match } : p;
                }));
            }
            if (data?.unsoldSlot) {
                setActiveSlotId(data.unsoldSlot._id);
            }
            showNotice('info', `📢 All ${data?.reopenedCount || ''} unsold players brought into Re-Auction slot!`);
        });

        socket.on('player_passed', (data) => {
            const passedP = data?.player;
            if (passedP) {
                setPlayers(prev => prev.map(p => (p._id === passedP._id || p.id === passedP._id) ? { ...p, status: 'passed', currentLeadTeamId: null } : p));
            }
        });

        socket.on('passed_reopened', (data) => {
            if (data?.players) {
                setPlayers(prev => prev.map(p => {
                    const match = data.players.find(rp => rp._id === p._id || rp.id === p._id);
                    return match ? { ...p, ...match } : p;
                }));
            }
            showNotice('success', `🔄 Brought ${data?.reopenedCount || ''} passed players back into pending auction queue!`);
        });

        socket.on('player_released_to_pending', (data) => {
            if (data?.player) {
                setPlayers(prev => prev.map(p => (p._id === data.player._id || p.id === data.player._id) ? { ...p, ...data.player } : p));
            }
            if (data?.team) {
                setTeams(prev => prev.map(t => (t._id === data.team._id || t.id === data.team._id) ? { ...t, ...data.team } : t));
                setViewingTeam(prev => (prev && (prev._id === data.team._id || prev.id === data.team._id)) ? { ...prev, ...data.team } : prev);
            }
            showNotice('info', data.message || 'Player released to Pending list.');
        });

        return () => {
            socket.off('bid_update');
            socket.off('player_sold');
            socket.off('player_unsold');
            socket.off('bidding_state_changed');
            socket.off('owner_passes_updated');
            socket.off('tournament_views_updated');
            socket.off('live_viewers_updated');
            socket.off('slot_changed');
            socket.off('bid_undone');
            socket.off('sale_rolled_back');
            socket.off('player_released_to_pending');
            socket.off('timer_tick');
            socket.off('timer_cancelled');
            socket.off('timer_completed');
            socket.off('auction_status_changed');
            socket.off('team_updated');
            socket.off('unsold_reopened_to_slot');
            socket.off('player_passed');
            socket.off('passed_reopened');
            socket.off('room_presence_updated');
            socket.off('connect', handleConnect);
        };
    }, [tournamentId]);

    const showNotice = (type, text) => {
        setNotice({ type, text });
        setTimeout(() => setNotice(null), 4000);
    };

    const fetchData = async (isManualRefresh = false) => {
        if (isManualRefresh) setIsRefreshing(true);
        try {
            const [tRes, pRes, teamRes, sRes, allTRes, credRes] = await Promise.all([
                axios.get(`/api/tournaments/${tournamentId}`),
                axios.get(`/api/players/${tournamentId}`),
                axios.get(`/api/teams/${tournamentId}`),
                axios.get(`/api/tournaments/${tournamentId}/slots`).catch(() => ({ data: [] })),
                axios.get('/api/tournaments').catch(() => ({ data: [] })),
                axios.get(`/api/tournaments/${tournamentId}/credentials`).catch(() => ({ data: null }))
            ]);

            if (credRes?.data) {
                const cData = credRes.data;
                if (Array.isArray(cData.credentials)) {
                    setTournamentCredentials(cData.credentials);
                } else if (Array.isArray(cData)) {
                    setTournamentCredentials(cData);
                } else {
                    const list = [];
                    if (cData.auctioneer) {
                        list.push({
                            _id: cData.auctioneer.userId || 'auc_default',
                            username: cData.auctioneer.username,
                            role: 'auctioneer',
                            teamName: 'Official Auctioneer'
                        });
                    }
                    if (Array.isArray(cData.teams)) {
                        cData.teams.forEach(t => {
                            if (t.ownerCredentials?.username) {
                                list.push({
                                    _id: t.ownerCredentials.userId || t._id,
                                    username: t.ownerCredentials.username,
                                    role: 'team_owner',
                                    teamId: t._id,
                                    teamName: t.name,
                                    captainName: t.captainName
                                });
                            }
                        });
                    }
                    setTournamentCredentials(list);
                }
            }

            const tourneyData = tRes.data || {};
            const playersList = Array.isArray(pRes.data) ? pRes.data : [];
            const teamsList = Array.isArray(teamRes.data) ? teamRes.data : [];
            const slotList = Array.isArray(sRes.data) ? sRes.data : [];

            setTournament(tourneyData);
            setPlayers(playersList);
            setTeams(teamsList);
            setSlots(slotList);

            if (tourneyData.biddingState) setBiddingState(tourneyData.biddingState);
            if (tourneyData.slotDrawMode) setSlotDrawMode(tourneyData.slotDrawMode);

            const initialSlotId = tourneyData.activeSlotId || (slotList.length > 0 ? slotList[0]._id : null);
            setActiveSlotId(initialSlotId);

            if (Array.isArray(allTRes.data)) setAllTournaments(allTRes.data);

            // 1. Check if there is already an active bidding player on the server
            const activePlayerOnServer = (tourneyData.currentBiddingPlayerId && playersList.find(p => p._id === tourneyData.currentBiddingPlayerId || p.id === tourneyData.currentBiddingPlayerId))
                || playersList.find(p => p.status === 'bidding');

            if (activePlayerOnServer) {
                // Restore active server bidding player without overriding or re-emitting select_player
                setCurrentPlayer(activePlayerOnServer);
                setCurrentBid(activePlayerOnServer.currentBid || activePlayerOnServer.basePrice || 20);
                const lead = activePlayerOnServer.currentLeadTeamId ? teamsList.find(t => t._id === activePlayerOnServer.currentLeadTeamId || t.id === activePlayerOnServer.currentLeadTeamId) : null;
                setWinningTeam(lead || null);
                if (activePlayerOnServer._id) fetchBidsForPlayer(activePlayerOnServer._id);
            } else if (currentPlayerRef.current) {
                // If local state already had a player selected, refresh its live state without changing player
                const refreshedCurrent = playersList.find(p => p._id === currentPlayerRef.current._id || p.id === currentPlayerRef.current._id);
                if (refreshedCurrent && refreshedCurrent.status !== 'sold' && refreshedCurrent.status !== 'unsold') {
                    setCurrentPlayer(refreshedCurrent);
                    if (refreshedCurrent.currentBid) setCurrentBid(refreshedCurrent.currentBid);
                    if (refreshedCurrent.currentLeadTeamId) {
                        const lead = teamsList.find(t => t._id === refreshedCurrent.currentLeadTeamId || t.id === refreshedCurrent.currentLeadTeamId);
                        setWinningTeam(lead || null);
                    }
                }
            }
            // CRITICAL: If no player is actively bidding, DO NOT automatically call selectPlayer(pending)
            // on background fetch or reconnect! Doing so caused unexpected auto-switching of players!

            if (isManualRefresh) {
                showNotice('success', 'Auction data refreshed successfully!');
            }
        } catch (err) {
            console.error('Error fetching auction data:', err);
            if (isManualRefresh) {
                showNotice('error', 'Failed to refresh auction data: ' + err.message);
            }
        } finally {
            if (isManualRefresh) setIsRefreshing(false);
        }
    };

    const handleBringAllUnsoldToSlot = async () => {
        // 1. Immediate optimistic local state update (zero lag or failure)
        const targetSlotId = `slot_unsold_${tournamentId}`;
        const targetSlot = slots.find(s => s._id === targetSlotId || s.isDefaultUnsold || s.slotType === 'unsold') || {
            _id: targetSlotId,
            tournamentId,
            name: 'Unsold Players (Re-Auction)',
            role: 'Re-Auction',
            basePrice: 20,
            order: 999,
            isDefaultUnsold: true,
            slotType: 'unsold'
        };

        const updatedLocal = players.map(p => {
            if (p.status === 'unsold' || p.slotId === targetSlot._id) {
                return {
                    ...p,
                    status: 'pending',
                    slotId: targetSlot._id,
                    isReAuction: true,
                    currentBid: p.basePrice || 20,
                    currentLeadTeamId: null,
                    soldToTeamId: null,
                    soldPrice: null
                };
            }
            return p;
        });

        setPlayers(updatedLocal);
        setActiveSlotId(targetSlot._id);
        setTournament(prev => ({ ...prev, activeSlotId: targetSlot._id, biddingState: 'active' }));
        setShowSlotSelectModal(false);

        const firstUnsold = updatedLocal.find(p => p.slotId === targetSlot._id && p.status === 'pending');
        if (firstUnsold) {
            selectPlayer(firstUnsold);
        }

        // 2. Broadcast via socket with acknowledgment
        socket.emit('bring_unsold_to_auction', { tournamentId }, (res) => {
            if (res?.success && res.players) {
                setPlayers(prev => prev.map(p => {
                    const match = res.players.find(rp => rp._id === p._id || rp.id === p._id);
                    return match ? { ...p, ...match } : p;
                }));
            }
        });

        // 3. Fallback background sync
        try {
            await axios.post(`/api/tournaments/${tournamentId}/slots/reopen-unsold`).catch(() =>
                axios.post(`/api/tournaments/${tournamentId}/reopen-unsold`)
            );
        } catch (e) {
            console.log("REST fallback notice:", e?.message);
        }

        showNotice('success', `🎉 Brought all unsold players into Re-Auction slot!`);
    };

    const handleStartOfficialAuctionClick = () => {
        if (slots.length > 0) {
            setSlotModalContext('start');
            setShowSlotSelectModal(true);
        } else {
            handleConfirmStartOfficialAuction(null);
        }
    };

    const handleConfirmStartOfficialAuction = async (selectedSlotId, modeToUse = slotDrawMode) => {
        const slotObj = slots.find(s => s._id === selectedSlotId);
        if (slotObj && (slotObj.isDefaultUnsold || slotObj.slotType === 'unsold')) {
            await handleBringAllUnsoldToSlot();
            try {
                await axios.put(`/api/tournaments/${tournamentId}`, {
                    status: 'live',
                    biddingState: 'active',
                    slotDrawMode: modeToUse
                });
            } catch (e) { }
            socket.emit('start_auction', { tournamentId, activeSlotId: selectedSlotId, slotDrawMode: modeToUse });
            setTournament(prev => ({ ...prev, status: 'live', biddingState: 'active', slotDrawMode: modeToUse }));
            setBiddingState('active');
            setSlotDrawMode(modeToUse);
            return;
        }

        try {
            await axios.put(`/api/tournaments/${tournamentId}`, {
                status: 'live',
                biddingState: 'active',
                activeSlotId: selectedSlotId || null,
                slotDrawMode: modeToUse
            });
        } catch (e) {
            console.error("Error updating tournament status:", e);
        }

        socket.emit('start_auction', { tournamentId, activeSlotId: selectedSlotId, slotDrawMode: modeToUse });
        setTournament(prev => ({
            ...prev,
            status: 'live',
            biddingState: 'active',
            activeSlotId: selectedSlotId || null,
            slotDrawMode: modeToUse
        }));
        setBiddingState('active');
        setActiveSlotId(selectedSlotId || null);
        setSlotDrawMode(modeToUse);
        setShowSlotSelectModal(false);

        // Pick first pending player from this slot onto the stage according to draw mode
        const pool = selectedSlotId
            ? players.filter(p => p.slotId === selectedSlotId && p.status === 'pending')
            : players.filter(p => p.status === 'pending');
        if (pool.length > 0) {
            if (modeToUse === 'random') {
                const picked = pool[Math.floor(Math.random() * pool.length)];
                selectPlayer(picked);
            } else {
                const sorted = [...pool].sort((a, b) => (Number(a.order || 0) - Number(b.order || 0)));
                selectPlayer(sorted[0]);
            }
        }

        showNotice('success', `🚀 Official Auction LIVE! Active Slot: ${slotObj ? slotObj.name : 'All Players'} (${modeToUse === 'random' ? '🎲 Random in Slot' : '🔢 Order-wise'})`);
    };

    const handleSelectSlot = async (slotId, autoSelectFirst = true, modeToUse = slotDrawMode) => {
        const slotObj = slots.find(s => s._id === slotId);
        if (slotObj && (slotObj.isDefaultUnsold || slotObj.slotType === 'unsold')) {
            await handleBringAllUnsoldToSlot();
            return;
        }

        try {
            await axios.put(`/api/tournaments/${tournamentId}`, {
                activeSlotId: slotId || null,
                slotDrawMode: modeToUse
            });
        } catch (e) {
            console.error("Error setting active slot:", e);
        }

        socket.emit('set_active_slot', { tournamentId, slotId: slotId || null, slotDrawMode: modeToUse });
        setActiveSlotId(slotId || null);
        setSlotDrawMode(modeToUse);
        setTournament(prev => ({ ...prev, activeSlotId: slotId || null, slotDrawMode: modeToUse }));
        setShowSlotSelectModal(false);

        showNotice('success', `Active Slot set to: ${slotObj ? slotObj.name : 'All Players'} (${modeToUse === 'random' ? '🎲 Random in Slot' : '🔢 Order-wise'})`);

        if (autoSelectFirst) {
            const pool = slotId
                ? players.filter(p => p.slotId === slotId && p.status === 'pending')
                : players.filter(p => p.status === 'pending');
            if (pool.length > 0) {
                if (modeToUse === 'random') {
                    const picked = pool[Math.floor(Math.random() * pool.length)];
                    selectPlayer(picked);
                } else {
                    const sorted = [...pool].sort((a, b) => (Number(a.order || 0) - Number(b.order || 0)));
                    selectPlayer(sorted[0]);
                }
            }
        }
    };

    const handleResumeWithSlot = async (slotId) => {
        if (slotId !== undefined && slotId !== activeSlotId) {
            await handleSelectSlot(slotId, true, slotDrawMode);
        }
        handleToggleBiddingState('active');
        setShowSlotSelectModal(false);
    };

    const handleTrigger10sTimer = () => {
        if (!currentPlayer) {
            showNotice('error', 'Select a player to trigger 10s countdown!');
            return;
        }
        socket.emit('trigger_final_countdown', { tournamentId, playerId: currentPlayer._id });
        showNotice('info', '⏱️ 10-Second Final Call Started! (Going Once, Going Twice...)');
    };

    const handleCancelTimer = () => {
        socket.emit('cancel_final_countdown', { tournamentId });
        setCountdownTimer(null);
        showNotice('info', 'Countdown timer cancelled.');
    };

    const fetchBidsForPlayer = async (pId) => {
        if (!pId || !tournamentId) return;
        try {
            const res = await axios.get(`/api/tournaments/${tournamentId}/bids?playerId=${pId}`);
            if (Array.isArray(res.data) && res.data.length > 0) {
                setBidLogs(res.data.map(b => ({
                    team: { name: b.teamName, _id: b.teamId, logo: b.teamLogo, shortName: b.teamShortName },
                    amount: b.bidAmount,
                    time: new Date(b.createdAt),
                    playerId: b.playerId
                })));
            }
        } catch (e) {
            console.warn('Could not fetch bids:', e);
        }
    };

    const selectPlayer = (player) => {
        if (isViewer) return;
        setCurrentPlayer(player);
        setCurrentBid(player.basePrice || 20);
        setWinningTeam(null);
        setAdminPrice('');
        setBidLogs([]);
        if (player?._id) {
            fetchBidsForPlayer(player._id);
        }
        socket.emit('select_player', { tournamentId, playerId: player._id });
    };

    const handleToggleBiddingState = async (newState) => {
        setBiddingState(newState);
        try {
            const statusUpdate = newState === 'stopped' ? 'upcoming' : (newState === 'paused' || newState === 'break') ? 'paused' : 'live';
            await axios.put(`/api/tournaments/${tournamentId}`, {
                biddingState: newState,
                status: statusUpdate
            });
        } catch (e) {
            console.error("Error toggling state via API:", e);
        }
        socket.emit('set_bidding_state', { tournamentId, state: newState });
    };

    const handleUndoLastBid = () => {
        if (!currentPlayer) return;
        socket.emit('undo_last_bid', { tournamentId, playerId: currentPlayer._id });
    };

    const getMostRecentSoldPlayer = (list = []) => {
        const soldNonCaptains = list.filter(
            p => p.status === 'sold' && !p.isCaptain && !String(p._id || '').startsWith('pl_cap_') && !String(p._id || '').startsWith('owner_cap_')
        );
        const pool = soldNonCaptains.length > 0 ? soldNonCaptains : list.filter(p => p.status === 'sold');
        if (pool.length === 0) return null;
        return [...pool].sort((a, b) => {
            const aTime = new Date(a?.soldAt || a?.stats?.soldAt || a?.updatedAt || 0).getTime();
            const bTime = new Date(b?.soldAt || b?.stats?.soldAt || b?.updatedAt || 0).getTime();
            return bTime - aTime;
        })[0] || null;
    };

    const handleRollbackLastSale = () => {
        const playerToRollback = lastSoldPlayer || getMostRecentSoldPlayer(players);
        if (!playerToRollback) {
            showNotice('error', 'No recent sold player to rollback');
            return;
        }

        if (window.confirm(`Are you sure you want to rollback the sale of ${playerToRollback.name}? This will refund the team purse and reopen bidding.`)) {
            socket.emit('rollback_sale', { tournamentId, playerId: playerToRollback._id });
        }
    };

    const handleReleasePlayerToPending = (player, team) => {
        if (!player || !team) return;
        const soldAmt = player.soldPrice || player.sold_price || player.currentBid || player.basePrice || 0;
        const formattedPrice = formatPrice(soldAmt);
        if (window.confirm(`Are you sure you want to remove ${player.name} from ${team.name} and return them to the Unsold pool without an exchange?\n\nPurse ${formattedPrice} will be refunded to ${team.name}.`)) {
            socket.emit('release_player_to_pending', {
                tournamentId,
                playerId: player._id,
                teamId: team._id,
                targetStatus: 'unsold'
            });
        }
    };

    const handleEndAuction = async () => {
        if (!window.confirm('Are you sure you want to officially END and COMPLETE this auction? Bidding will be concluded and the tournament will be marked as Completed.')) {
            return;
        }

        try {
            await axios.put(`/api/tournaments/${tournamentId}`, {
                status: 'completed',
                biddingState: 'stopped'
            });
        } catch (e) {
            console.error("Error updating tournament status to completed:", e);
        }

        socket.emit('end_auction', { tournamentId });
        socket.emit('set_bidding_state', { tournamentId, state: 'stopped' });
        setTournament(prev => ({ ...prev, status: 'completed', biddingState: 'stopped' }));
        setBiddingState('stopped');
        showNotice('success', '🏆 Auction officially completed and concluded!');
    };

    const handleReopenAuction = async () => {
        if (!window.confirm('Do you want to re-open this completed auction and resume live bidding?')) {
            return;
        }
        await handleToggleBiddingState('active');
        showNotice('info', 'Auction re-opened for live bidding.');
    };

    const handlePickRandomPlayer = (category = null) => {
        let pool = activeSlotId
            ? players.filter(p => p.slotId === activeSlotId && p.status === 'pending')
            : players.filter(p => p.status === 'pending');

        if (category) {
            pool = pool.filter(p => p.category?.toLowerCase() === category.toLowerCase());
        }

        if (pool.length === 0) {
            const currentSlotObj = slots.find(s => s._id === activeSlotId);
            showNotice('info', `No pending players found in ${category ? `${category} (` + (currentSlotObj?.name || 'current pool') + `)` : (currentSlotObj?.name || 'current pool')}`);
            return;
        }

        const randomIndex = Math.floor(Math.random() * pool.length);
        const selected = pool[randomIndex];
        selectPlayer(selected);
        showNotice('success', `Selected: ${selected.name} (${selected.category})`);
    };

    const handleSellAtCurrentBid = () => {
        if (!currentPlayer || !winningTeam) {
            showNotice('error', 'No active bid to sell!');
            return;
        }
        socket.emit('sell_player', {
            playerId: currentPlayer._id,
            tournamentId,
            teamId: winningTeam._id,
            soldPrice: currentBid
        });
    };

    const handleAdminSell = async (teamId) => {
        if (isViewer) return;
        if (!currentPlayer) return;
        if (!adminPrice || Number(adminPrice) < currentPlayer.basePrice) {
            showNotice('error', `Price must be at least the base price (${formatPrice(currentPlayer.basePrice)})`);
            return;
        }

        socket.emit('place_bid', {
            playerId: currentPlayer._id,
            tournamentId,
            bidAmount: Number(adminPrice),
            teamId
        });

        setTimeout(() => {
            socket.emit('sell_player', {
                playerId: currentPlayer._id,
                tournamentId
            });
        }, 300);
    };

    const handleOpenDirectSellModal = (playerToSell = null) => {
        try {
            const target = playerToSell || currentPlayer;
            if (!target) {
                showNotice('error', 'Please select a player to sell.');
                return;
            }
            const validTeams = Array.isArray(teams) ? teams : [];
            setDirectSellTargetPlayer(target);
            setDirectSellPrice(String(target.basePrice ?? 20));
            setDirectSellTeamId(winningTeam?._id || winningTeam?.id || (validTeams[0]?._id || validTeams[0]?.id || ''));
            setShowDirectSellModal(true);
        } catch (err) {
            console.error('Error opening direct sell modal:', err);
            showNotice('error', 'Could not open Direct Sell modal: ' + err.message);
        }
    };

    const handleConfirmDirectSell = (e) => {
        if (e) e.preventDefault();
        try {
            if (!directSellTargetPlayer || !directSellTeamId) {
                showNotice('error', 'Please select a destination team.');
                return;
            }
            const priceNum = Number(directSellPrice);
            if (isNaN(priceNum) || priceNum < 0) {
                showNotice('error', 'Please enter a valid price.');
                return;
            }

            const validTeams = Array.isArray(teams) ? teams : [];
            const team = validTeams.find(t => t._id === directSellTeamId || t.id === directSellTeamId);
            const remainingPurse = Number(((Number(team?.budget) || 100) - (Number(team?.spent) || 0)).toFixed(2));
            const priceInLarge = Number((priceNum / 100).toFixed(2));
            if (team && priceInLarge > remainingPurse) {
                showNotice('error', `Insufficient purse! ${team.name} only has ₹${remainingPurse} ${largeUnit} remaining.`);
                return;
            }

            const targetPlayerId = directSellTargetPlayer._id || directSellTargetPlayer.id;
            const onSuccess = (resData) => {
                if (resData?.team) {
                    setTeams(prev => prev.map(t => (t._id === resData.team._id || t.id === resData.team._id) ? { ...t, ...resData.team } : t));
                }
                if (resData?.player) {
                    setPlayers(prev => prev.map(p => (p._id === resData.player._id || p.id === resData.player._id) ? { ...p, ...resData.player } : p));
                }
                showNotice('success', `Directly sold ${directSellTargetPlayer.name} to ${team?.name} for ${formatPrice(priceNum)}!`);
                setShowDirectSellModal(false);
                setDirectSellTargetPlayer(null);
                fetchData();
            };

            if (socket.connected) {
                socket.emit('manual_sell_player', {
                    tournamentId,
                    playerId: targetPlayerId,
                    teamId: directSellTeamId,
                    soldPrice: priceNum
                }, (res) => {
                    if (res?.success) {
                        onSuccess(res);
                    } else if (res?.error) {
                        showNotice('error', res.error);
                    }
                });
            } else {
                axios.post(`/api/players/${targetPlayerId}/manual-assign`, {
                    tournamentId,
                    teamId: directSellTeamId,
                    soldPrice: priceNum
                }).then((resp) => {
                    onSuccess(resp.data);
                }).catch((err) => {
                    showNotice('error', err.response?.data?.message || err.message || 'Direct sell failed.');
                });
            }
        } catch (err) {
            console.error('Error confirming direct sell:', err);
            showNotice('error', 'Direct sell failed: ' + err.message);
        }
    };

    const handleAdminTeamBid = (team, e) => {
        if (e) e.stopPropagation();
        if (!currentPlayer) {
            showNotice('error', 'Select a player to bid on!');
            return;
        }
        const dynamicInc = getBidIncrement(currentBid, tournament?.bidIncrementRules, tournament?.budgetScale);
        let nextBid;
        if (!winningTeam) {
            nextBid = Number(currentBid || currentPlayer.basePrice || 10);
        } else {
            nextBid = Number(currentBid || 0) + dynamicInc;
        }

        const remainingPurseLakhs = Math.max(0, ((Number(team.budget) || 0) - (Number(team.spent) || 0)) * 100);
        if (nextBid > remainingPurseLakhs) {
            showNotice('error', `${team.name} has insufficient budget!`);
            return;
        }

        socket.emit('place_bid', {
            playerId: currentPlayer._id,
            tournamentId,
            bidAmount: nextBid,
            teamId: team._id
        });
        showNotice('success', `Bid of ₹${formatAmount(nextBid)} placed for ${team.name}!`);
    };

    const handleUnsold = () => {
        if (!currentPlayer) return;
        socket.emit('mark_unsold', { playerId: currentPlayer._id, tournamentId });
        nextPlayer();
    };

    const handlePassAndNext = () => {
        if (currentPlayer && currentPlayer.status !== 'sold' && currentPlayer.status !== 'unsold') {
            socket.emit('pass_player', { playerId: currentPlayer._id, tournamentId });
            setPlayers(prev => prev.map(p => p._id === currentPlayer._id ? { ...p, status: 'passed', currentLeadTeamId: null } : p));
        }
        nextPlayer();
    };

    const handleBringPassedToAuction = () => {
        if (passedPlayers.length === 0) return;
        socket.emit('reopen_passed_to_auction', { tournamentId }, (res) => {
            if (res?.success) {
                fetchData();
                showNotice('success', `🔄 Brought ${res.reopenedCount || passedPlayers.length} passed players back to pending queue!`);
            }
        });
        setPlayers(prev => prev.map(p => (
            (p.status === 'passed' || (p.status === 'bidding' && p._id !== currentPlayer?._id))
                ? { ...p, status: 'pending', currentLeadTeamId: null, currentBid: p.basePrice || 0 }
                : p
        )));
    };

    const nextPlayer = () => {
        let pool = activeSlotId
            ? players.filter(p => p.slotId === activeSlotId && p.status === 'pending' && p._id !== currentPlayer?._id)
            : players.filter(p => p.status === 'pending' && p._id !== currentPlayer?._id);

        if (pool.length > 0) {
            if (slotDrawMode === 'random') {
                const picked = pool[Math.floor(Math.random() * pool.length)];
                selectPlayer(picked);
            } else {
                const sorted = [...pool].sort((a, b) => (Number(a.order || 0) - Number(b.order || 0)));
                selectPlayer(sorted[0]);
            }
        } else {
            setCurrentPlayer(null);
            setWinningTeam(null);
            if (activeSlotId) {
                const currentSlotObj = slots.find(s => s._id === activeSlotId);
                const otherSlotsWithPending = slots.filter(s => s._id !== activeSlotId && (
                    players.some(p => p.slotId === s._id && p.status === 'pending') ||
                    ((s.isDefaultUnsold || s.slotType === 'unsold') && players.some(p => p.status === 'unsold'))
                ));
                setSlotModalContext('completed');
                setShowSlotSelectModal(true);
                if (otherSlotsWithPending.length > 0) {
                    showNotice('info', `🎉 Slot "${currentSlotObj?.name || 'Current'}" completed! Please choose the next slot and order mode.`);
                } else {
                    showNotice('info', `🎉 All players in slot "${currentSlotObj?.name || 'Current'}" concluded! No other unauctioned slots.`);
                }
            } else {
                showNotice('info', 'No more pending players in this tournament.');
            }
        }
    };

    const passedPlayers = players.filter(p => p.status === 'passed' || (p.status === 'bidding' && p._id !== currentPlayer?._id));
    const remainingPlayers = players.filter(p => p.status !== 'sold');

    const rawFilteredPlayers = players.filter(p => {
        if (onlyActiveSlotInQueue && activeSlotId && p.slotId !== activeSlotId) return false;
        if (playerFilter === 'all') return true;
        if (playerFilter === 'remaining') return p.status !== 'sold';
        if (playerFilter === 'passed') return p.status === 'passed' || (p.status === 'bidding' && p._id !== currentPlayer?._id);
        return p.status === playerFilter;
    });
    const filteredPlayers = playerFilter === 'sold'
        ? sortSoldPlayersChronologically(rawFilteredPlayers)
        : (playerFilter === 'unsold' ? sortUnsoldPlayersChronologically(rawFilteredPlayers) : rawFilteredPlayers);

    const unsoldPlayers = sortUnsoldPlayersChronologically(players.filter(p => p.status === 'unsold'));
    const dynamicInc = getBidIncrement(currentBid, tournament?.bidIncrementRules, tournament?.budgetScale);
    const nextAdminBidAmount = !winningTeam ? Number(currentBid || currentPlayer?.basePrice || 10) : (Number(currentBid || 0) + dynamicInc);

    const activeSlotObj = slots.find(s => s._id === activeSlotId);
    const slotPlayers = activeSlotId ? players.filter(p => p.slotId === activeSlotId) : players;
    const slotPendingCount = slotPlayers.filter(p => p.status === 'pending').length;
    const slotTotalCount = slotPlayers.length;
    const slotCompletedCount = slotPlayers.filter(p => p.status === 'sold' || p.status === 'unsold').length;

    if (!tournament) {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-800">
                <div className="flex items-center gap-3">
                    <span className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                    <span className="font-semibold text-sm">Loading Auction Console...</span>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900 font-sans p-3 pb-24 md:p-6 md:pb-6">
            {/* Header */}
            <header className="flex flex-wrap justify-between items-center gap-3 md:gap-4 mb-4 md:mb-5 bg-white p-3 md:p-4 rounded-2xl border border-slate-200 shadow-sm">
                <div className="flex items-center gap-2.5 md:gap-4 min-w-0 flex-1">
                    {!isViewer && (
                        <button
                            onClick={() => navigate(user?.role === 'auctioneer' ? '/auctioneer/dashboard' : '/admin')}
                            className="p-2 sm:px-3.5 sm:py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 rounded-xl font-extrabold text-xs flex items-center gap-2 transition-all shrink-0"
                            title="Back to Dashboard"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            <span className="hidden sm:inline">Back to Dashboard</span>
                        </button>
                    )}

                    <img src="/logo.png" alt="Dab Cric Auction" className="w-9 h-9 md:w-10 md:h-10 rounded-xl object-contain bg-white border border-slate-200 p-0.5 shadow-sm shrink-0" />
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="text-sm sm:text-lg font-black text-slate-900 truncate">
                                {tournament.name} <span className="hidden sm:inline text-blue-600 font-extrabold text-sm">— {isViewer ? 'Live Member View' : 'Dab Cric Auction Console'}</span>
                            </h1>

                            {!isViewer && allTournaments.length > 1 && (
                                <select
                                    value={tournamentId}
                                    onChange={(e) => navigate(`/admin/console/${e.target.value}`)}
                                    className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-bold text-slate-800 focus:outline-none cursor-pointer"
                                    title="Switch Tournament Console"
                                >
                                    {allTournaments.map(t => (
                                        <option key={t._id} value={t._id}>Switch: {t.name}</option>
                                    ))}
                                </select>
                            )}
                        </div>

                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className={`w-2.5 h-2.5 rounded-full ${biddingState === 'active' ? 'bg-emerald-500 animate-pulse' :
                                    biddingState === 'paused' ? 'bg-amber-500' :
                                        biddingState === 'break' ? 'bg-purple-500' : 'bg-rose-500'
                                }`} />
                            <span className="text-xs uppercase font-bold tracking-wider text-slate-600">
                                Bidding {biddingState}
                            </span>
                            {!isViewer ? (
                                <button
                                    type="button"
                                    onClick={() => setShowViewsAnalytics(true)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-[10px] font-bold text-slate-700 hover:text-blue-700 transition-colors cursor-pointer"
                                    title="Click to view Spectator Device & Location Analytics"
                                >
                                    <Eye className="w-3 h-3 text-slate-500" />
                                    {Number(tournament?.viewsCount || 0).toLocaleString()} Views
                                </button>
                            ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700" title="Total Spectator Views">
                                    <Eye className="w-3 h-3 text-slate-500" />
                                    {Number(tournament?.viewsCount || 0).toLocaleString()} Views
                                </span>
                            )}
                            {!isViewer && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700" title="Currently Watching Live">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    {Number(tournament?.liveViewers || 0)} Watching
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                {/* Mobile Quick Icon Actions (Refresh) */}
                <div className="flex lg:hidden items-center gap-1.5 shrink-0">
                    <button
                        onClick={() => fetchData(true)}
                        disabled={isRefreshing}
                        className="p-2 bg-blue-50 border border-blue-200 text-blue-700 rounded-xl transition-all disabled:opacity-60"
                        title="Refresh Data"
                    >
                        <RotateCcw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                        onClick={() => {
                            voice.leaveVoiceRoom();
                            logout();
                            navigate('/login');
                        }}
                        className="p-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl transition-all"
                        title="Logout"
                    >
                        <LogOut className="w-4 h-4" />
                    </button>
                </div>

                {/* Mobile 3-Column Master Controls: Pause/Resume | Break | End (Same as App) */}
                {!isViewer && (
                    <div className="w-full lg:hidden space-y-2 pt-1 border-t border-slate-100">
                        <div className="grid grid-cols-3 gap-2">
                            <button
                                onClick={() => handleToggleBiddingState(biddingState === 'active' ? 'paused' : 'active')}
                                className={`py-2 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border transition-all ${biddingState === 'active'
                                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                    }`}
                            >
                                {biddingState === 'active' ? (
                                    <>
                                        <Pause className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                        <span>Pause</span>
                                    </>
                                ) : (
                                    <>
                                        <Play className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                        <span>Resume</span>
                                    </>
                                )}
                            </button>

                            <button
                                onClick={() => handleToggleBiddingState(biddingState === 'break' ? 'active' : 'break')}
                                className={`py-2 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border transition-all ${biddingState === 'break'
                                        ? 'bg-purple-600 border-purple-600 text-white'
                                        : 'bg-slate-50 border-slate-200 text-slate-700'
                                    }`}
                            >
                                <Coffee className="w-3.5 h-3.5 shrink-0" />
                                <span>{biddingState === 'break' ? 'End Break' : 'Break'}</span>
                            </button>

                            <button
                                onClick={handleEndAuction}
                                className="py-2 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 bg-rose-50 border border-rose-200 text-rose-700 transition-all"
                            >
                                <Flag className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                <span>End</span>
                            </button>
                        </div>

                        {biddingState !== 'active' && slots.length > 0 && (
                            <button
                                onClick={() => {
                                    setSlotModalContext('resume');
                                    setShowSlotSelectModal(true);
                                }}
                                className="w-full py-2 px-3 bg-purple-50 border border-purple-200 text-purple-800 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
                            >
                                <Layers className="w-3.5 h-3.5 text-purple-600" />
                                <span>Choose Slot & Resume</span>
                            </button>
                        )}
                    </div>
                )}

                <div className="hidden lg:flex items-center gap-2.5 flex-wrap">
                    {/* Master State Controls: Pause / Break / Resume */}
                    {!isViewer && (biddingState === 'active' ? (
                        <>
                            <button
                                onClick={() => handleToggleBiddingState('paused')}
                                className="px-3.5 py-2 bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm"
                                title="Pause bidding temporarily"
                            >
                                <Pause className="w-3.5 h-3.5 text-amber-600" /> Pause
                            </button>
                            <button
                                onClick={() => handleToggleBiddingState('break')}
                                className="px-3.5 py-2 bg-purple-50 border border-purple-200 text-purple-800 hover:bg-purple-100 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm"
                                title="Put auction on a short break (public screen will show on break)"
                            >
                                <Coffee className="w-3.5 h-3.5 text-purple-600" /> Take Break
                            </button>
                        </>
                    ) : (
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => handleToggleBiddingState('active')}
                                className="px-4 py-2 bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all shadow-sm"
                            >
                                <Play className="w-3.5 h-3.5" /> Resume Bidding
                            </button>
                            {slots.length > 0 && (
                                <button
                                    onClick={() => {
                                        setSlotModalContext('resume');
                                        setShowSlotSelectModal(true);
                                    }}
                                    className="px-3.5 py-2 bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm"
                                    title="Select a different slot before resuming"
                                >
                                    <Layers className="w-3.5 h-3.5 text-purple-600" /> Choose Slot & Resume
                                </button>
                            )}
                        </div>
                    ))}

                    {/* Rollback Last Sale Action */}
                    {!isViewer && (
                        <button
                            onClick={handleRollbackLastSale}
                            className="px-3.5 py-2 bg-slate-100 border border-slate-200 text-slate-700 hover:bg-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm"
                            title="Revert the last completed player sale and reopen bidding"
                        >
                            <RotateCcw className="w-3.5 h-3.5 text-slate-600" /> Rollback Sale
                        </button>
                    )}

                    {/* In-Page Refresh Data Button */}
                    <button
                        onClick={() => fetchData(true)}
                        disabled={isRefreshing}
                        className="px-3.5 py-2 bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer disabled:opacity-60"
                        title="Refresh auction data safely without browser reload"
                    >
                        <RotateCcw className={`w-3.5 h-3.5 text-blue-600 ${isRefreshing ? 'animate-spin' : ''}`} />
                        <span>{isRefreshing ? 'Refreshing...' : 'Refresh Data'}</span>
                    </button>

                    {/* Final End Auction Button */}
                    {!isViewer ? (
                        <button
                            onClick={handleEndAuction}
                            className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition-all"
                            title="Officially finish and conclude this auction (marks tournament as Completed)"
                        >
                            <Flag className="w-3.5 h-3.5" /> End Auction
                        </button>
                    ) : (
                        <>
                            <span className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-black">
                                🎙️ Member ({user?.name || user?.username})
                            </span>
                            <button
                                onClick={() => {
                                    voice.leaveVoiceRoom();
                                    logout();
                                    navigate('/login');
                                }}
                                className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                                title="Sign Out"
                            >
                                <LogOut className="w-3.5 h-3.5" /> Logout
                            </button>
                        </>
                    )}

                    {notice && (
                        <div className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border shadow-sm ${notice.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' :
                                notice.type === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' :
                                    'bg-blue-50 border-blue-200 text-blue-800'
                            }`}>
                            {notice.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                            {notice.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-600" />}
                            {notice.text}
                        </div>
                    )}
                </div>
            </header>

            {/* Auction Completed Banner */}
            {tournament.status === 'completed' ? (
                <div className="mb-6 p-6 bg-gradient-to-r from-purple-900 via-indigo-950 to-slate-900 text-white rounded-3xl shadow-xl flex flex-col md:flex-row items-center justify-between gap-6 border-2 border-purple-500/40">
                    <div>
                        <div className="flex items-center gap-2 text-amber-400 text-xs font-black uppercase tracking-widest mb-1.5">
                            <Crown className="w-4 h-4 text-amber-400" /> OFFICIAL AUCTION CONCLUDED
                        </div>
                        <h2 className="text-xl font-black text-white">🏆 Auction is Officially Completed!</h2>
                        <p className="text-xs text-slate-300 mt-1 max-w-xl leading-relaxed">
                            All auction bidding rounds have concluded. You can review squads, download the complete summary CSV, or reopen if additional bidding is required.
                        </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <button
                            onClick={() => exportTournamentSummaryExcel({ tournament, teams, players })}
                            className="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                            <Download className="w-4 h-4" /> Summary Excel
                        </button>
                        <button
                            onClick={() => exportTournamentSummaryPDF({ tournament, teams, players })}
                            className="px-3.5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-black rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                            <FileText className="w-4 h-4" /> Summary PDF
                        </button>
                        <button
                            onClick={() => exportTournamentSummaryCSVClient(tournamentId, { tournament, teams, players })}
                            className="px-3.5 py-2.5 bg-white/10 hover:bg-white/20 text-white text-xs font-black rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer border border-white/20"
                        >
                            <FileText className="w-4 h-4" /> Summary CSV
                        </button>
                        {!isViewer && (
                            <button
                                onClick={handleReopenAuction}
                                className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-xl transition-all border border-white/20"
                            >
                                🔄 Reopen Live Auction
                            </button>
                        )}
                    </div>
                </div>
            ) : (!tournament.status || tournament.status === 'upcoming' || tournament.status === 'inactive' || biddingState === 'stopped') && (
                <div className="mb-6 p-6 bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white rounded-3xl shadow-xl flex flex-col md:flex-row items-center justify-between gap-6 border-2 border-blue-500/30">
                    <div>
                        <div className="flex items-center gap-2 text-amber-400 text-xs font-black uppercase tracking-widest mb-1.5">
                            <AlertCircle className="w-4 h-4" /> AUCTION HAS NOT OFFICIALLY STARTED
                        </div>
                        <h2 className="text-xl font-black text-white">
                            {isViewer ? 'Waiting for Organizer to Start the Live Auction' : 'Ready to begin the official live auction?'}
                        </h2>
                        <p className="text-xs text-slate-300 mt-1 max-w-xl leading-relaxed">
                            {isViewer
                                ? 'The auction has not started yet. You can already join the Live Voice Room on the right panel!'
                                : 'Click below to select the opening slot and begin live bidding. Until started, public and owner screens display the standby notice.'}
                        </p>
                    </div>
                    {!isViewer && (
                        <div className="flex items-center gap-3 shrink-0">
                            <button
                                onClick={() => navigate(user?.role === 'auctioneer' ? '/auctioneer/dashboard' : '/admin')}
                                className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-xl transition-all"
                            >
                                Back to Dashboard
                            </button>
                            <button
                                onClick={handleStartOfficialAuctionClick}
                                className="px-6 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black rounded-xl shadow-lg shadow-emerald-500/30 transition-all flex items-center gap-2 cursor-pointer active:scale-95"
                            >
                                <Play className="w-4 h-4 fill-slate-950" /> Start Official Auction
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Active Slot / Set Control Bar */}
            <div className="bg-gradient-to-r from-purple-50 via-indigo-50 to-blue-50 border border-purple-200 rounded-2xl p-4 mb-5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-xs">
                        <Layers className="w-5 h-5" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="text-[10px] font-black uppercase tracking-wider text-purple-700 bg-purple-100 px-2 py-0.5 rounded-md">
                                ACTIVE AUCTION SLOT / SET
                            </span>
                            {activeSlotObj && (
                                <span className="text-xs font-black text-slate-800">
                                    {(activeSlotObj.isDefaultUnsold || activeSlotObj.slotType === 'unsold' || activeSlotObj.basePrice == null)
                                        ? `Base Price: Per Player • ${activeSlotObj.role}`
                                        : `Base Price: ₹${activeSlotObj.basePrice} ${smallUnit} • ${activeSlotObj.role}`}
                                </span>
                            )}
                        </div>
                        <h3 className="text-sm font-black text-slate-900 mt-0.5 flex items-center gap-2">
                            <span>{activeSlotObj ? activeSlotObj.name : 'All Pending Players (No Slot Filter)'}</span>
                            <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${slotDrawMode === 'random' ? 'bg-purple-100 text-purple-700 border border-purple-200' : 'bg-indigo-100 text-indigo-700 border border-indigo-200'}`}>
                                {slotDrawMode === 'random' ? '🎲 Random in Slot' : '🔢 Order-wise'}
                            </span>
                        </h3>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    {activeSlotObj && (
                        <div className="text-right hidden sm:block">
                            <span className="text-[10px] font-bold text-slate-500 uppercase block">Slot Progress</span>
                            <span className="text-xs font-black text-slate-800">
                                {slotCompletedCount} / {slotTotalCount} Completed
                                {slotPendingCount > 0 ? (
                                    <span className="text-emerald-700 ml-1.5 font-bold">({slotPendingCount} Pending)</span>
                                ) : (
                                    <span className="text-amber-700 ml-1.5 font-bold">(All Done!)</span>
                                )}
                            </span>
                        </div>
                    )}

                    {!isViewer && (
                        <>
                            <button
                                onClick={handleBringAllUnsoldToSlot}
                                className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition-all active:scale-95 cursor-pointer ${unsoldPlayers.length > 0
                                        ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-amber-500/20'
                                        : 'bg-white hover:bg-amber-50 text-amber-800 border border-amber-300'
                                    }`}
                                title="Bring all unsold players into the Re-Auction slot together"
                            >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Re-Auction Unsold ({unsoldPlayers.length})</span>
                            </button>

                            <button
                                onClick={() => {
                                    setSlotModalContext('manual');
                                    setShowSlotSelectModal(true);
                                }}
                                className="px-3.5 py-2 bg-white hover:bg-slate-50 text-purple-900 border border-purple-300 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition-all active:scale-95 cursor-pointer"
                            >
                                <Layers className="w-3.5 h-3.5 text-purple-600" />
                                <span>Select / Switch Slot</span>
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Quick Random Slot Draw (Admin/Auctioneer only) */}
            {!isViewer && (
                <div className="bg-white border border-slate-200 rounded-2xl px-5 py-3 mb-5 flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm">
                    <div className="flex items-center gap-2 text-slate-700">
                        <Shuffle className="w-4 h-4 text-blue-600" />
                        <span className="font-extrabold uppercase tracking-wider text-[11px] text-slate-700">Category Random Draw:</span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        <button
                            onClick={() => handlePickRandomPlayer()}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold transition-all text-xs"
                        >
                            Any Pending
                        </button>
                        <button
                            onClick={() => handlePickRandomPlayer('Batsman')}
                            className="px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 rounded-lg font-bold transition-all text-xs"
                        >
                            Random Batsman
                        </button>
                        <button
                            onClick={() => handlePickRandomPlayer('Bowler')}
                            className="px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 rounded-lg font-bold transition-all text-xs"
                        >
                            Random Bowler
                        </button>
                        <button
                            onClick={() => handlePickRandomPlayer('All-Rounder')}
                            className="px-3 py-1.5 bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100 rounded-lg font-bold transition-all text-xs"
                        >
                            Random All-Rounder
                        </button>
                        <button
                            onClick={() => handlePickRandomPlayer('Wicket Keeper')}
                            className="px-3 py-1.5 bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 rounded-lg font-bold transition-all text-xs"
                        >
                            Random Wicket Keeper
                        </button>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:h-[calc(100vh-190px)]">
                {/* Center Stage */}
                <div className={`lg:col-span-8 flex-col gap-4 ${mobileNav === 'stage' ? 'flex' : 'hidden lg:flex'}`}>
                    <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-8 flex-1 flex flex-col items-center justify-center relative overflow-hidden shadow-sm">
                        {/* Paused Overlay Banner */}
                        {biddingState === 'paused' && (
                            <div className="absolute top-4 left-4 z-20 flex items-center gap-2 px-3.5 py-1.5 bg-amber-100 border border-amber-300 text-amber-900 rounded-full text-xs font-black animate-pulse">
                                <Pause className="w-3.5 h-3.5 text-amber-700" /> Bidding Paused by Auctioneer
                            </div>
                        )}

                        {currentPlayer ? (
                            <>
                                <div className="w-24 h-24 sm:w-36 sm:h-36 rounded-2xl border-2 border-slate-200 overflow-hidden mb-3 sm:mb-4 shadow-sm relative bg-slate-50">
                                    <SafeImage
                                        src={currentPlayer.image}
                                        alt={currentPlayer.name}
                                        previewable={true}
                                        previewTitle={currentPlayer.name}
                                        className="w-full h-full object-cover"
                                        fallback={
                                            <div className="w-full h-full flex items-center justify-center text-slate-400">
                                                <User className="w-16 h-16" />
                                            </div>
                                        }
                                    />
                                </div>

                                <h2 className="text-[17px] sm:text-3xl md:text-4xl font-black mb-2 text-slate-900 text-center leading-snug">{currentPlayer.name}</h2>
                                <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
                                    <span className="px-3 py-1 bg-slate-100 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-700 border border-slate-200">
                                        {currentPlayer.category}
                                    </span>
                                    <span className="px-3 py-1 bg-blue-50 rounded-xl text-xs font-bold text-blue-700 border border-blue-200">
                                        Base: {formatPrice(currentPlayer.basePrice)}
                                    </span>
                                    <span className="px-3 py-1 bg-slate-50 rounded-xl text-xs font-semibold text-slate-600 border border-slate-200">
                                        🏏 {currentPlayer.battingStyle || 'Right-Hand Bat'}
                                    </span>
                                    <span className="px-3 py-1 bg-slate-50 rounded-xl text-xs font-semibold text-slate-600 border border-slate-200">
                                        ⚾ {currentPlayer.bowlingStyle || 'Right-Arm'}
                                    </span>
                                    {(currentPlayer.city || currentPlayer.stats?.city) && (
                                        <span className="px-3 py-1 bg-indigo-50 rounded-xl text-xs font-bold text-indigo-700 border border-indigo-200">
                                            📍 {currentPlayer.city || currentPlayer.stats?.city}
                                        </span>
                                    )}
                                </div>

                                {/* Cricket Career Stats Bar */}
                                {currentPlayer.stats && (
                                    <>
                                        <div className="grid grid-cols-4 gap-1.5 w-full bg-slate-50 p-2 rounded-xl border border-slate-200 mb-3 sm:hidden">
                                            <div className="bg-white border border-slate-200 rounded-lg py-1.5 px-1 text-center">
                                                <span className="block text-[9px] font-bold text-slate-400 uppercase">M</span>
                                                <span className="text-xs font-black text-slate-800">{currentPlayer.stats.matches || 0}</span>
                                            </div>
                                            <div className="bg-white border border-slate-200 rounded-lg py-1.5 px-1 text-center">
                                                <span className="block text-[9px] font-bold text-slate-400 uppercase">Runs</span>
                                                <span className="text-xs font-black text-slate-800">{currentPlayer.stats.runs || 0}</span>
                                            </div>
                                            <div className="bg-white border border-slate-200 rounded-lg py-1.5 px-1 text-center">
                                                <span className="block text-[9px] font-bold text-slate-400 uppercase">Wkts</span>
                                                <span className="text-xs font-black text-slate-800">{currentPlayer.stats.wickets || 0}</span>
                                            </div>
                                            <div className="bg-white border border-slate-200 rounded-lg py-1.5 px-1 text-center">
                                                <span className="block text-[9px] font-bold text-slate-400 uppercase">Econ</span>
                                                <span className="text-xs font-black text-slate-800">{currentPlayer.stats.economy || currentPlayer.economy || '-'}</span>
                                            </div>
                                        </div>
                                        <div className="hidden sm:flex flex-wrap items-center justify-center gap-2 text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200 mb-5 max-w-lg w-full">
                                            <span className="font-extrabold text-slate-400 text-[10px] uppercase mr-1">Career Stats:</span>
                                            <span className="px-2 py-0.5 bg-white border border-slate-200 rounded-md font-bold text-slate-700">Matches: {currentPlayer.stats.matches || 0}</span>
                                            <span className="px-2 py-0.5 bg-white border border-slate-200 rounded-md font-bold text-slate-700">Runs: {currentPlayer.stats.runs || 0}</span>
                                            <span className="px-2 py-0.5 bg-white border border-slate-200 rounded-md font-bold text-slate-700">Wickets: {currentPlayer.stats.wickets || 0}</span>
                                            <span className="px-2 py-0.5 bg-white border border-slate-200 rounded-md font-bold text-slate-700">Econ: {currentPlayer.stats.economy || currentPlayer.economy || '-'}</span>
                                            {currentPlayer.cricHeroesProfileUrl && (
                                                <a
                                                    href={currentPlayer.cricHeroesProfileUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-blue-600 hover:text-blue-800 font-bold text-[11px] underline ml-auto"
                                                >
                                                    CricHeroes ↗
                                                </a>
                                            )}
                                        </div>
                                    </>
                                )}

                                {/* Bidding Display */}
                                <div className="text-center p-4 sm:p-6 bg-slate-50 rounded-2xl w-full max-w-md border border-slate-200 shadow-inner relative">
                                    <div className="text-[11px] sm:text-xs text-slate-500 uppercase tracking-widest font-black mb-1">Current Bid</div>
                                    <div className={`text-4xl sm:text-6xl font-black tabular-nums tracking-tight ${currentBid > currentPlayer.basePrice ? 'text-emerald-600' : 'text-slate-800'}`}>
                                        {(() => {
                                            const { amount, unit } = formatPriceParts(currentBid);
                                            return (
                                                <>
                                                    ₹{amount} <span className="text-2xl font-bold text-slate-500">{unit}</span>
                                                </>
                                            );
                                        })()}
                                    </div>
                                    {winningTeam ? (
                                        <div className="mt-3 text-sm font-black text-emerald-700 flex items-center justify-center gap-1.5">
                                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                            Leading Bidder: {winningTeam.name}
                                        </div>
                                    ) : (
                                        <div className="mt-3 text-xs text-slate-500 font-medium">Awaiting opening bid...</div>
                                    )}

                                    {/* 10-Second Countdown Active Box */}
                                    {countdownTimer?.status === 'running' && (
                                        <div className="mt-4 p-4 bg-gradient-to-r from-amber-50 to-orange-50 border-2 border-amber-400 rounded-2xl animate-pulse shadow-sm">
                                            <div className="flex items-center justify-center gap-2 text-amber-900 font-black text-xs uppercase tracking-wider">
                                                <Timer className="w-4 h-4 text-amber-600 animate-spin" />
                                                <span>GOING ONCE... GOING TWICE...</span>
                                            </div>
                                            <div className="text-5xl font-black text-amber-600 my-1 tabular-nums">{countdownTimer.timeLeft}s</div>
                                            <p className="text-[11px] text-amber-900 font-extrabold">
                                                {winningTeam ? `Auto-selling to ${winningTeam.name} at ${formatPrice(currentBid)} if no higher bid!` : 'Will be marked unsold if no bids!'}
                                            </p>
                                            <button
                                                onClick={handleCancelTimer}
                                                className="mt-2 text-[10px] px-3 py-1 bg-white hover:bg-rose-50 text-rose-700 font-bold rounded-lg border border-rose-200 transition-colors inline-block shadow-2xs"
                                            >
                                                Cancel Countdown
                                            </button>
                                        </div>
                                    )}

                                    {/* Dynamic Increment Indicator */}
                                    <div className="mt-3 text-[11px] font-bold text-slate-500 bg-white/70 py-1.5 px-3 rounded-xl border border-slate-200/80 inline-flex items-center gap-1.5">
                                        <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                                        <span>Next Min Increment: <strong className="text-blue-700 font-black">+₹{formatAmount(getBidIncrement(currentBid, tournament?.bidIncrementRules, tournament?.budgetScale))}</strong> (Rule Configured)</span>
                                    </div>

                                    {/* Quick Undo Last Bid Button */}
                                    {!isViewer && (currentBid > currentPlayer.basePrice || winningTeam || bidLogs.length > 0) && (
                                        <button
                                            onClick={handleUndoLastBid}
                                            className="mt-3 text-xs text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 py-1 px-3 rounded-lg font-bold flex items-center justify-center gap-1.5 mx-auto transition-all shadow-xs"
                                            title="Erase only the most recent bid and continue from the previous bid"
                                        >
                                            <Undo2 className="w-3.5 h-3.5" /> Erase Last Bid (Undo Recent)
                                        </button>
                                    )}
                                </div>
                            </>
                        ) : (
                            <div className="text-center py-12">
                                <Users className="w-16 h-16 text-slate-300 mx-auto mb-3" />
                                <h3 className="text-xl font-bold text-slate-700 mb-1">No Active Player</h3>
                                <p className="text-xs text-slate-500 mb-4">
                                    {isViewer ? 'Waiting for the auctioneer to bring the next player to stage.' : 'Pick a random category above or select from the queue.'}
                                </p>
                                {!isViewer && (
                                    <button
                                        onClick={nextPlayer}
                                        className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm"
                                    >
                                        Select Next Available Player
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Stage Action Controls (Admin / Auctioneer Only) */}
                    {!isViewer && (
                        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:gap-3 justify-between items-stretch sm:items-center shadow-sm">
                            {/* 10-Second Timer Trigger (Full-width first on mobile like App) */}
                            <button
                                onClick={countdownTimer ? handleCancelTimer : handleTrigger10sTimer}
                                disabled={!currentPlayer}
                                className={`sm:order-2 w-full sm:w-auto justify-center px-5 py-3 sm:py-2.5 rounded-xl font-black text-xs shadow-sm transition-all flex items-center gap-2 ${countdownTimer
                                        ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
                                        : 'bg-amber-500 hover:bg-amber-600 text-white'
                                    }`}
                                title="Trigger 10s countdown. Sells player to lead team automatically if no one bids!"
                            >
                                <Timer className="w-4 h-4" />
                                <span>{countdownTimer ? `Cancel 10s Timer (${countdownTimer.timeLeft}s)` : '⏱️ Trigger Final Call (10s Timer)'}</span>
                            </button>

                            <div className="grid grid-cols-2 sm:contents gap-2">
                                <button
                                    onClick={handleUnsold}
                                    disabled={!currentPlayer}
                                    className="sm:order-1 px-4 sm:px-5 py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 rounded-xl font-bold text-xs transition-all text-center"
                                >
                                    Mark Unsold
                                </button>

                                <button
                                    onClick={handlePassAndNext}
                                    className="sm:order-4 px-4 sm:px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs shadow-sm transition-all flex items-center justify-center gap-1.5"
                                >
                                    Pass / Next <ArrowRight className="w-4 h-4" />
                                </button>
                            </div>

                            {tournament?.auctionType === 'owner_driven' ? (
                                <div className="sm:order-3 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                                    <button
                                        onClick={handleSellAtCurrentBid}
                                        disabled={!currentPlayer || !winningTeam}
                                        className="w-full sm:w-auto justify-center px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-xl font-bold shadow-sm transition-all flex items-center gap-2 text-xs cursor-pointer"
                                    >
                                        <Gavel className="w-4 h-4" /> Hammer Sold to ({winningTeam?.shortName || winningTeam?.name || 'Leader'})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleOpenDirectSellModal(currentPlayer)}
                                        disabled={!currentPlayer}
                                        className="w-full sm:w-auto justify-center px-4 py-2.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white rounded-xl font-bold shadow-sm transition-all flex items-center gap-1.5 text-xs cursor-pointer"
                                        title="Directly sell/assign this player to any team at an entered custom price"
                                    >
                                        <Gavel className="w-3.5 h-3.5" /> Direct Sell to Team...
                                    </button>
                                </div>
                            ) : (
                                <div className="sm:order-3 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                                    <input
                                        type="number"
                                        placeholder={`Final Price (${smallUnit})`}
                                        className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-slate-900 text-xs w-full sm:w-36 focus:border-blue-600 focus:outline-none"
                                        value={adminPrice}
                                        onChange={e => setAdminPrice(e.target.value)}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => handleOpenDirectSellModal(currentPlayer)}
                                        disabled={!currentPlayer}
                                        className="w-full sm:w-auto justify-center px-4 py-2.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white rounded-xl font-bold shadow-sm transition-all flex items-center gap-1.5 text-xs cursor-pointer"
                                        title="Directly sell/assign this player to any team at custom price"
                                    >
                                        <Gavel className="w-3.5 h-3.5" /> Direct Sell to Team...
                                    </button>
                                    <span className="text-[11px] text-slate-500 hidden sm:inline">or select a team in sidebar</span>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Mobile App-Style Stage Stack: Live Owner Pass Log, City Limit Lock, Live Bids, Connected Teams, Player Pool Status */}
                    <div className="lg:hidden space-y-4">
                        {/* Active Player City Limit Locked Teams (Auctioneer & Member) */}
                        {currentPlayer && (() => {
                            const lockedTeams = (Array.isArray(teams) ? teams : [])
                                .map(t => ({ team: t, lock: checkTeamCityLock({ team: t, players, player: currentPlayer, tournament }) }))
                                .filter(x => x.lock.locked);
                            if (lockedTeams.length === 0) return null;
                            return (
                                <div className="bg-rose-50/80 border border-rose-200 rounded-2xl p-4 shadow-sm">
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="text-xs font-black text-rose-900">
                                            🔒 City Limit Locked ({lockedTeams[0].lock.city})
                                        </span>
                                        <span className="text-[11px] font-black text-rose-800 bg-rose-100 px-2 py-0.5 rounded-full border border-rose-300">
                                            Max {lockedTeams[0].lock.limit} / Team
                                        </span>
                                    </div>
                                    <div className="space-y-1">
                                        {lockedTeams.map(({ team: t, lock }, idx) => (
                                            <div key={t._id || idx} className="text-[11px] font-bold text-rose-900 bg-white/80 border border-rose-200 rounded-xl px-2.5 py-1.5">
                                                • {t.name}{t.captainName ? ` (${t.captainName})` : ''}: {lock.count}/{lock.limit} players from {lock.city} (Cannot bid)
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            );
                        })()}

                        {/* Active Player Owner Pass Log (Auctioneer & Member) */}
                        {currentPlayer && (
                            <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 shadow-sm">
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs font-black text-amber-900 flex items-center gap-1.5">
                                        <span>⏭️ Owner Pass Log ({currentPlayer.name})</span>
                                    </span>
                                    <span className="text-[11px] font-black text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300">
                                        {passedTeams.length} / {totalTeamsCount || teams.length} Passed
                                    </span>
                                </div>
                                {passedTeams.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5">
                                        {passedTeams.map((pt, i) => (
                                            <span key={pt.teamId || i} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-amber-200 text-[11px] font-bold text-slate-800">
                                                <span className="font-black text-amber-700">#{i + 1}</span>
                                                <span>{pt.ownerName ? `${pt.teamName} (${pt.ownerName})` : pt.teamName}</span>
                                            </span>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-[11px] text-amber-800/80 italic">No owners have passed on this player yet.</p>
                                )}
                            </div>
                        )}

                        {/* Live Bids Stream */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                            <div className="flex items-center justify-between mb-2.5">
                                <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                                    <TrendingUp className="w-4 h-4 text-rose-500" />
                                    Live Bids Stream
                                </span>
                                <span className="text-[11px] font-bold text-slate-400">{bidLogs.length} bids</span>
                            </div>
                            {bidLogs.length > 0 ? (
                                <div className="space-y-2 max-h-44 overflow-y-auto">
                                    {bidLogs.slice(0, 6).map((log, i) => (
                                        <div key={i} className={`flex items-center justify-between p-2.5 rounded-xl border text-xs ${i === 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-100'}`}>
                                            <span className="font-bold text-slate-800 truncate">{log.teamName || 'Team'}</span>
                                            <span className="font-black text-emerald-700 tabular-nums shrink-0">{formatPrice(log.amount)}</span>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-xs text-slate-400 italic text-center py-3">No bids placed on current player yet.</p>
                            )}
                        </div>

                        {/* Connected Teams */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                                    <Users className="w-4 h-4 text-blue-600" />
                                    Connected Teams ({teams.length})
                                </span>
                                <button
                                    type="button"
                                    onClick={() => { setMobileNav('teams'); setSidebarTab('teams'); }}
                                    className="text-[11px] font-extrabold text-blue-600"
                                >
                                    View All →
                                </button>
                            </div>
                            <div className="space-y-2">
                                {teams.map(team => {
                                    const boughtCount = players.filter(p => (p.soldToTeamId === team._id || p.soldToTeamId === team.id) && !p.isCaptain).length + (team.isOwnerCaptain ? 1 : 0);
                                    const remPurse = Math.max(0, (Number(team.budget) || 0) - (Number(team.spent) || 0));
                                    return (
                                        <button
                                            key={team._id}
                                            type="button"
                                            onClick={() => setViewingTeam(team)}
                                            className="w-full p-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 rounded-xl flex items-center justify-between gap-2.5 text-left transition-all"
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                                                    <SafeImage
                                                        src={team.logo}
                                                        alt={team.name}
                                                        className="w-full h-full object-cover"
                                                        fallback={<span className="text-[10px] font-black text-slate-500">{team.shortName || team.name?.substring(0, 2)}</span>}
                                                    />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-xs font-extrabold text-slate-900 truncate">{team.name}</p>
                                                    <p className="text-[10px] text-slate-500 font-medium">{boughtCount} players • Tap squad</p>
                                                </div>
                                            </div>
                                            <span className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg text-[11px] font-black tabular-nums shrink-0">
                                                ₹{remPurse.toFixed(2)} {largeUnit}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Player Pool Status */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                                    <Users className="w-4 h-4 text-indigo-600" />
                                    Player Pool Status ({players.length})
                                </span>
                                <button
                                    type="button"
                                    onClick={() => { setMobileNav('players'); setSidebarTab('players'); }}
                                    className="text-[11px] font-extrabold text-blue-600"
                                >
                                    View List →
                                </button>
                            </div>
                            <div className="grid grid-cols-4 gap-2">
                                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
                                    <div className="text-base font-black text-slate-900">{players.filter(p => !p.status || p.status === 'pending').length}</div>
                                    <div className="text-[9px] font-extrabold text-slate-500 uppercase">Pending</div>
                                </div>
                                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-center">
                                    <div className="text-base font-black text-amber-700">{players.filter(p => p.status === 'passed').length}</div>
                                    <div className="text-[9px] font-extrabold text-amber-700 uppercase">Passed</div>
                                </div>
                                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-center">
                                    <div className="text-base font-black text-rose-700">{unsoldPlayers.length}</div>
                                    <div className="text-[9px] font-extrabold text-rose-700 uppercase">Unsold</div>
                                </div>
                                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
                                    <div className="text-base font-black text-emerald-700">{players.filter(p => p.status === 'sold').length}</div>
                                    <div className="text-[9px] font-extrabold text-emerald-700 uppercase">Sold</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Sidebar: Teams & Player Queue Tabs */}
                <div className={`lg:col-span-4 bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 flex-col overflow-hidden shadow-sm ${mobileNav !== 'stage' ? 'flex' : 'hidden lg:flex'}`}>
                    {/* Tab Selector (Desktop only — Mobile uses bottom navigation bar) */}
                    <div className="hidden lg:flex p-1 bg-slate-100 rounded-xl mb-4 gap-1 overflow-x-auto">
                        <button
                            onClick={() => setSidebarTab('teams')}
                            className={`flex-1 py-2 px-2 text-xs font-bold rounded-lg transition-all shrink-0 ${sidebarTab === 'teams' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                                }`}
                        >
                            Teams ({teams.length})
                        </button>
                        <button
                            onClick={() => setSidebarTab('players')}
                            className={`flex-1 py-2 px-2 text-xs font-bold rounded-lg transition-all shrink-0 ${sidebarTab === 'players' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                                }`}
                        >
                            Queue ({filteredPlayers.length})
                        </button>
                        <button
                            onClick={() => setSidebarTab('slots')}
                            className={`flex-1 py-2 px-2 text-xs font-bold rounded-lg transition-all shrink-0 ${sidebarTab === 'slots' ? 'bg-white text-purple-700 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                                }`}
                        >
                            Slots ({slots.length})
                        </button>
                        <button
                            onClick={() => setSidebarTab('unsold')}
                            className={`flex-1 py-2 px-2 text-xs font-bold rounded-lg transition-all shrink-0 ${sidebarTab === 'unsold' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                                }`}
                        >
                            Unsold ({unsoldPlayers.length})
                        </button>
                        <button
                            onClick={() => setSidebarTab('bids')}
                            className={`flex-1 py-2 px-2 text-xs font-bold rounded-lg transition-all shrink-0 ${sidebarTab === 'bids' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                                }`}
                        >
                            Bids ({bidLogs.length})
                        </button>
                        <button
                            onClick={() => setSidebarTab('voice')}
                            className={`flex-1 py-2 px-2 text-xs font-bold rounded-lg transition-all shrink-0 flex items-center justify-center gap-1 ${sidebarTab === 'voice' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                                }`}
                        >
                            {voice.isJoined && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />}
                            🎙️ Voice {voice.participants.length > 0 ? `(${voice.participants.length})` : ''}
                        </button>
                        {!isViewer && (() => {
                            const isCredOnline = (cred) => roomActiveUsers.some(u =>
                                (cred._id && u.userId && String(u.userId) === String(cred._id)) ||
                                (cred.username && u.username && String(u.username).toLowerCase() === String(cred.username).toLowerCase())
                            );
                            const joinedCount = tournamentCredentials.filter(isCredOnline).length;
                            return (
                                <button
                                    onClick={() => {
                                        setSidebarTab('attendance');
                                        socket.emit('get_room_presence', { tournamentId });
                                    }}
                                    className={`flex-1 py-2 px-2 text-xs font-bold rounded-lg transition-all shrink-0 flex items-center justify-center gap-1 ${sidebarTab === 'attendance' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                >
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                    Logins ({joinedCount}/{tournamentCredentials.length})
                                </button>
                            );
                        })()}
                    </div>

                    {/* Tab 1: Teams List */}
                    {sidebarTab === 'teams' && (
                        <div className="space-y-2.5 overflow-y-auto flex-1 pr-1">
                            <p className="text-[11px] text-slate-500 font-medium mb-1">
                                {isViewer
                                    ? 'Tournament teams and remaining purses (click to view squad):'
                                    : tournament.auctionType === 'admin_driven' && adminPrice
                                        ? 'Click a team to force-sell the player at the specified price:'
                                        : 'Connected tournament teams and purses (1-click to bid for a team):'}
                            </p>

                            {teams.map(team => {
                                const remaining = ((Number(team.budget) || 0) - (Number(team.spent) || 0)).toFixed(2);
                                const isLeader = winningTeam?._id === team._id;
                                const teamSquad = players.filter(p => (p.soldToTeamId === team._id || p.soldToTeamId === team.id || (team.players && team.players.includes(p._id))) && p.status === 'sold');
                                const hasCapInPlayers = teamSquad.some(p => p.isCaptain || String(p._id || '').startsWith('pl_cap_') || String(p._id || '').startsWith('owner_cap_'));
                                const totalSquadCount = teamSquad.length + (team.isOwnerCaptain && !hasCapInPlayers ? 1 : 0);

                                return (
                                    <div
                                        key={team._id}
                                        onClick={() => {
                                            if (!isViewer && tournament.auctionType === 'admin_driven' && adminPrice) {
                                                handleAdminSell(team._id);
                                            } else {
                                                setViewingTeam(team);
                                            }
                                        }}
                                        className={`w-full flex items-center justify-between p-3 rounded-2xl border text-left transition-all cursor-pointer ${isLeader
                                                ? 'border-emerald-300 bg-emerald-50/80 shadow-2xs'
                                                : 'hover:border-blue-400 hover:bg-blue-50/60 border-slate-200 bg-slate-50 shadow-2xs'
                                            }`}
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center font-black text-xs uppercase border border-slate-200 text-slate-700 shadow-2xs overflow-hidden shrink-0">
                                                <SafeImage
                                                    src={team.logo}
                                                    alt={team.name}
                                                    className="w-full h-full object-cover"
                                                    fallback={team.shortName || team.name?.substring(0, 2)}
                                                    previewable={true}
                                                    previewTitle={team.name}
                                                />
                                            </div>
                                            <div>
                                                <div className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                                                    {team.name}
                                                    {isLeader && <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-black">Leading</span>}
                                                </div>
                                                <div className="text-[11px] text-slate-500 font-medium flex items-center gap-2 mt-0.5">
                                                    <span>Purse: <strong className="text-emerald-700 font-bold">₹{remaining} {largeUnit}</strong></span>
                                                    <span>•</span>
                                                    <span className="text-blue-600 font-bold">{totalSquadCount} {totalSquadCount === 1 ? 'player' : 'players'}</span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="text-right shrink-0">
                                            {!isViewer && tournament.auctionType === 'admin_driven' && adminPrice ? (
                                                <span className="text-[10px] font-bold px-2.5 py-1 bg-blue-600 text-white rounded-lg shadow-2xs">
                                                    Sell {formatPrice(adminPrice)}
                                                </span>
                                            ) : (
                                                <div className="flex items-center gap-1.5">
                                                    {!isViewer && currentPlayer && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => handleAdminTeamBid(team, e)}
                                                            disabled={winningTeam?._id === team._id}
                                                            className={`px-2.5 py-1 text-xs font-black rounded-lg transition-all shadow-xs ${winningTeam?._id === team._id
                                                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 cursor-default'
                                                                    : 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer active:scale-95'
                                                                }`}
                                                            title={`Register bid of ₹${formatAmount(nextAdminBidAmount)} for ${team.name}`}
                                                        >
                                                            {winningTeam?._id === team._id ? '✓ Leader' : `+Bid ₹${formatAmount(nextAdminBidAmount)}`}
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={(e) => { e.stopPropagation(); setViewingTeam(team); }}
                                                        className="text-[11px] font-bold text-slate-500 hover:text-blue-600 bg-white hover:bg-slate-100 px-2 py-1 rounded-lg border border-slate-200 transition-colors cursor-pointer"
                                                        title="View Squad"
                                                    >
                                                        Squad ↗
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Tab 2: Player Queue */}
                    {sidebarTab === 'players' && (
                        <div className="flex flex-col flex-1 overflow-hidden">
                            {/* Filter Chips & Slot Toggle */}
                            <div className="space-y-2 mb-3">
                                {activeSlotObj && (
                                    <button
                                        onClick={() => setOnlyActiveSlotInQueue(!onlyActiveSlotInQueue)}
                                        className={`w-full py-1.5 px-3 rounded-lg text-xs font-black flex items-center justify-between transition-all border ${onlyActiveSlotInQueue
                                                ? 'bg-purple-50 text-purple-800 border-purple-300'
                                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                            }`}
                                    >
                                        <span className="flex items-center gap-1.5">
                                            <Layers className="w-3.5 h-3.5 text-purple-600" />
                                            <span>Current Slot Only ({activeSlotObj.name})</span>
                                        </span>
                                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${onlyActiveSlotInQueue ? 'bg-purple-600 text-white' : 'bg-slate-200 text-slate-700'
                                            }`}>
                                            {onlyActiveSlotInQueue ? 'Active' : 'Show All'}
                                        </span>
                                    </button>
                                )}

                                <div className="flex gap-1 overflow-x-auto pb-1 text-xs">
                                    {[
                                        { id: 'all', label: `All (${players.length})` },
                                        { id: 'remaining', label: `Remaining (${remainingPlayers.length})` },
                                        { id: 'pending', label: `Pending (${players.filter(p => p.status === 'pending').length})` },
                                        { id: 'passed', label: `Passed (${passedPlayers.length})` },
                                        { id: 'unsold', label: `Unsold (${unsoldPlayers.length})` },
                                        { id: 'sold', label: `Sold (${players.filter(p => p.status === 'sold').length})` }
                                    ].map(f => (
                                        <button
                                            key={f.id}
                                            onClick={() => setPlayerFilter(f.id)}
                                            className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all shrink-0 cursor-pointer ${playerFilter === f.id
                                                    ? 'bg-blue-600 text-white shadow-xs'
                                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                                }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>

                                {!isViewer && passedPlayers.length > 0 && (playerFilter === 'passed' || playerFilter === 'remaining' || playerFilter === 'all') && (
                                    <button
                                        onClick={handleBringPassedToAuction}
                                        className="w-full py-2 px-3 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white rounded-xl font-black text-xs shadow-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-98"
                                    >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                        <span>🔄 Bring All Passed ({passedPlayers.length}) Back to Auction</span>
                                    </button>
                                )}
                            </div>

                            {/* Players List */}
                            <div className="space-y-2 overflow-y-auto flex-1 pr-1">
                                {filteredPlayers.length === 0 ? (
                                    <div className="text-xs text-slate-400 text-center py-8">No players found</div>
                                ) : (
                                    filteredPlayers.map(p => {
                                        const isCurrent = currentPlayer?._id === p._id;
                                        const isSold = p.status === 'sold' || p.isCaptain || Boolean(p.soldToTeamId);
                                        const isPassed = !isSold && (p.status === 'passed' || (p.status === 'bidding' && !isCurrent));

                                        return (
                                            <div
                                                key={p._id}
                                                onClick={() => {
                                                    if (p.status === 'sold' && !p.isCaptain) {
                                                        setBidHistoryPlayer(p);
                                                    } else if (!isViewer && !isSold) {
                                                        selectPlayer(p);
                                                    }
                                                }}
                                                title={p.status === 'sold' && !p.isCaptain ? 'Click to view top competing teams & bid history' : undefined}
                                                className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-all ${isCurrent
                                                        ? 'border-blue-400 bg-blue-50'
                                                        : isSold
                                                            ? 'border-slate-200 bg-slate-50/90 hover:border-emerald-300 hover:bg-emerald-50/40 cursor-pointer'
                                                            : isViewer
                                                                ? 'border-slate-200 bg-white shadow-2xs'
                                                                : 'border-slate-200 bg-white hover:border-blue-300 cursor-pointer shadow-2xs'
                                                    }`}
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                    <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-600 border border-slate-200 shrink-0 overflow-hidden">
                                                        <SafeImage
                                                            src={p.image}
                                                            alt={p.name}
                                                            previewable={true}
                                                            previewTitle={p.name}
                                                            className="w-full h-full object-cover"
                                                            fallback={p.name.substring(0, 1)}
                                                        />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <div className="text-xs font-bold text-slate-900 truncate">{p.name}</div>
                                                        <div className="text-[11px] truncate">
                                                            {isSold ? (
                                                                <span className="text-emerald-700 font-bold">
                                                                    {p.category} • Sold {formatPrice(p.soldPrice || p.sold_price || p.currentBid || p.basePrice)}
                                                                </span>
                                                            ) : (
                                                                <span className="text-slate-500">
                                                                    {p.category} • Base {formatPrice(p.basePrice)}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    {!isViewer && !isSold && !isCurrent && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    selectPlayer(p);
                                                                    showNotice('info', `Brought ${p.name} to Live Stage!`);
                                                                }}
                                                                className="px-2 py-1 bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 rounded-lg text-[10px] font-black transition-all cursor-pointer"
                                                                title="Bring player directly to Live Bidding Stage"
                                                            >
                                                                {isPassed || p.status === 'unsold' ? 'Re-Auction' : 'Auction'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleOpenDirectSellModal(p);
                                                                }}
                                                                className="px-2 py-1 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 rounded-lg text-[10px] font-black transition-all cursor-pointer"
                                                                title="Directly sell/assign this pending player to team"
                                                            >
                                                                Direct Sell
                                                            </button>
                                                        </>
                                                    )}
                                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${isCurrent
                                                            ? 'bg-blue-600 text-white'
                                                            : p.status === 'sold'
                                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                                : p.status === 'unsold'
                                                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                                                    : isPassed
                                                                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                                                        : 'bg-slate-100 text-slate-600'
                                                        }`}>
                                                        {isCurrent ? 'LIVE' : isPassed ? 'PASSED' : p.status === 'sold' ? `SOLD (${formatPrice(p.soldPrice || p.sold_price || p.currentBid || p.basePrice)})` : p.status}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    )}

                    {/* Tab: Slots / Sets List for Auctioneer */}
                    {sidebarTab === 'slots' && (
                        <div className="flex flex-col flex-1 overflow-hidden space-y-3">
                            {/* Search & Active Slot Switcher Quick Button */}
                            <div className="space-y-2">
                                <div className="relative">
                                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        placeholder="Search players across slots..."
                                        value={slotConsoleSearch}
                                        onChange={(e) => setSlotConsoleSearch(e.target.value)}
                                        className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                                    />
                                </div>
                                {!isViewer ? (
                                    <button
                                        onClick={() => { setSlotModalContext('switch'); setShowSlotModal(true); }}
                                        className="w-full py-1.5 px-3 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-black flex items-center justify-between transition-all cursor-pointer"
                                    >
                                        <span className="flex items-center gap-1.5">
                                            <Layers className="w-3.5 h-3.5" />
                                            <span>Current: {activeSlotObj?.name || 'All Players Queue'}</span>
                                        </span>
                                        <span className="text-[10px] bg-purple-600 text-white px-1.5 py-0.5 rounded font-black">
                                            Switch Slot ⚙️
                                        </span>
                                    </button>
                                ) : (
                                    <div className="w-full py-1.5 px-3 bg-purple-50 text-purple-800 border border-purple-200 rounded-xl text-xs font-black flex items-center gap-1.5">
                                        <Layers className="w-3.5 h-3.5" />
                                        <span>Active Slot: {activeSlotObj?.name || 'All Players Queue'}</span>
                                    </div>
                                )}
                            </div>

                            {/* Slot Cards List */}
                            <div className="space-y-3 overflow-y-auto flex-1 pr-1">
                                {slots.length === 0 ? (
                                    <div className="text-xs text-slate-400 text-center py-8 italic">
                                        No custom slots created for this tournament.
                                    </div>
                                ) : (
                                    slots.map(slot => {
                                        const isUnsoldSlot = slot.isDefaultUnsold || slot.slotType === 'unsold';
                                        const isCurrent = activeSlotId === slot._id;
                                        let sPlayers = sortSlotPlayers(players.filter(p =>
                                            p.slotId === slot._id ||
                                            p.originalSlotId === slot._id ||
                                            (isUnsoldSlot && (p.slotId === slot._id || p.status === 'unsold'))
                                        ));

                                        const q = slotConsoleSearch.trim().toLowerCase();
                                        if (q) {
                                            sPlayers = sPlayers.filter(p =>
                                                p.name?.toLowerCase().includes(q) ||
                                                p.category?.toLowerCase().includes(q)
                                            );
                                        }

                                        const sSold = sPlayers.filter(p => p.status === 'sold');
                                        const sPending = sPlayers.filter(p => p.status === 'pending' || (isUnsoldSlot && p.status === 'unsold'));

                                        return (
                                            <div
                                                key={slot._id}
                                                className={`rounded-2xl border transition-all overflow-hidden ${isCurrent
                                                        ? 'border-purple-400 bg-purple-50/30 shadow-xs'
                                                        : 'border-slate-200 bg-white'
                                                    }`}
                                            >
                                                {/* Slot Header */}
                                                <div className={`p-2.5 border-b flex items-center justify-between gap-2 ${isCurrent ? 'bg-purple-100/70 border-purple-200' : 'bg-slate-50 border-slate-100'
                                                    }`}>
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <div className={`w-6 h-6 rounded-lg flex items-center justify-center font-black text-[10px] shrink-0 ${isCurrent ? 'bg-purple-600 text-white' : 'bg-slate-200 text-slate-700'
                                                            }`}>
                                                            {isUnsoldSlot ? '🔄' : (slot.order || slot.name.substring(0, 2))}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="font-extrabold text-xs text-slate-900 truncate">{slot.name}</span>
                                                                {isCurrent && (
                                                                    <span className="px-1.5 py-0.5 bg-purple-600 text-white rounded text-[9px] font-black uppercase">Active</span>
                                                                )}
                                                            </div>
                                                            <span className="text-[10px] text-slate-500 font-semibold block">
                                                                {sPlayers.length} Players • {sPending.length} Upcoming • {sSold.length} Sold
                                                            </span>
                                                        </div>
                                                    </div>

                                                    {!isViewer && !isCurrent && (
                                                        <button
                                                            onClick={() => handleSelectSlot(slot._id)}
                                                            className="text-[10px] font-black px-2 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-all shrink-0 cursor-pointer active:scale-95"
                                                        >
                                                            Set Active
                                                        </button>
                                                    )}
                                                </div>

                                                {/* Player List */}
                                                <div className="divide-y divide-slate-100 p-1.5 space-y-1">
                                                    {sPlayers.length === 0 ? (
                                                        <div className="text-[11px] text-slate-400 text-center py-2 italic">
                                                            No players in this slot
                                                        </div>
                                                    ) : (
                                                        sPlayers.map(p => {
                                                            const isCur = currentPlayer?._id === p._id;
                                                            return (
                                                                <div
                                                                    key={p._id}
                                                                    className={`p-2 rounded-xl flex items-center justify-between gap-2 transition-all ${isCur ? 'bg-purple-100/60 border border-purple-300' : 'hover:bg-slate-50'
                                                                        }`}
                                                                >
                                                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                                                        <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-600 border border-slate-200 shrink-0 overflow-hidden">
                                                                            <SafeImage
                                                                                src={p.image}
                                                                                alt={p.name}
                                                                                previewable={true}
                                                                                previewTitle={p.name}
                                                                                className="w-full h-full object-cover"
                                                                                fallback={p.name.substring(0, 1)}
                                                                            />
                                                                        </div>
                                                                        <div className="min-w-0">
                                                                            <div className="text-xs font-bold text-slate-900 truncate">{p.name}</div>
                                                                            <div className="text-[10px] text-slate-500 truncate">
                                                                                {p.category} • {formatPrice(p.basePrice || slot.basePrice || 0)}
                                                                            </div>
                                                                        </div>
                                                                    </div>

                                                                    <div className="shrink-0 flex items-center gap-1.5">
                                                                        {isCur ? (
                                                                            <span className="px-2 py-0.5 bg-purple-600 text-white rounded-lg text-[10px] font-black uppercase animate-pulse">
                                                                                Live
                                                                            </span>
                                                                        ) : (p.status === 'sold' || p.isCaptain || Boolean(p.soldToTeamId)) ? (
                                                                            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-lg text-[10px] font-black">
                                                                                Sold {formatPrice(p.soldPrice || p.sold_price || p.currentBid || p.basePrice)}
                                                                            </span>
                                                                        ) : !isViewer ? (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => selectPlayer(p)}
                                                                                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-black transition-all cursor-pointer active:scale-95 shadow-2xs"
                                                                                title="Bring to auction stage now"
                                                                            >
                                                                                Auction ➔
                                                                            </button>
                                                                        ) : (
                                                                            <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-lg text-[10px] font-bold">
                                                                                Pending
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    )}

                    {/* Tab 3: Unsold Players Pool */}
                    {sidebarTab === 'unsold' && (
                        <div className="flex flex-col flex-1 overflow-hidden">
                            <div className="p-2 mb-2 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-xs font-bold flex items-center justify-between">
                                <span>Unsold Pool ({unsoldPlayers.length})</span>
                                <span className="text-[10px] text-amber-700">Ready for Re-Auction</span>
                            </div>

                            {!isViewer && unsoldPlayers.length > 0 && (
                                <button
                                    onClick={handleBringAllUnsoldToSlot}
                                    className="w-full mb-3 py-2 px-3 bg-linear-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white rounded-xl font-black text-xs shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95"
                                >
                                    <Sparkles className="w-4 h-4" />
                                    <span>⚡ Bring All ({unsoldPlayers.length}) to Re-Auction Slot</span>
                                </button>
                            )}

                            <div className="space-y-2 overflow-y-auto flex-1 pr-1">
                                {unsoldPlayers.length === 0 ? (
                                    <div className="text-xs text-slate-400 text-center py-12 italic">
                                        No unsold players in this auction yet.
                                    </div>
                                ) : (
                                    unsoldPlayers.map(p => (
                                        <div
                                            key={p._id}
                                            className="p-3 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shadow-2xs hover:border-slate-300 transition-all"
                                        >
                                            <div className="flex items-center gap-2.5">
                                                <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                                                    <SafeImage
                                                        src={p.image}
                                                        alt={p.name}
                                                        previewable={true}
                                                        previewTitle={p.name}
                                                        className="w-full h-full object-cover grayscale"
                                                        fallback={<User className="w-5 h-5 text-slate-400" />}
                                                    />
                                                </div>
                                                <div>
                                                    <div className="text-xs font-bold text-slate-900">{p.name}</div>
                                                    <div className="text-[10px] text-slate-500">
                                                        {p.category} • Base {formatPrice(p.basePrice)}
                                                    </div>
                                                </div>
                                            </div>

                                            {!isViewer && (
                                                <button
                                                    type="button"
                                                    onClick={() => selectPlayer(p)}
                                                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black transition-all shadow-xs flex items-center gap-1 active:scale-95 cursor-pointer"
                                                    title="Bring back to auction stage"
                                                >
                                                    <RotateCcw className="w-3.5 h-3.5" /> Re-Auction
                                                </button>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    )}

                    {/* Tab 4: Live Bids Log Feed */}
                    {sidebarTab === 'bids' && (
                        <div className="flex flex-col flex-1 overflow-hidden">
                            <div className="p-2 mb-2 bg-blue-50 rounded-xl border border-blue-200 text-blue-900 text-xs font-bold flex items-center justify-between">
                                <span className="flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse" />
                                    Live Bids Log ({bidLogs.length})
                                </span>
                                <span className="text-[10px] text-blue-700">Real-time Stream</span>
                            </div>

                            <div className="space-y-2 overflow-y-auto flex-1 pr-1">
                                {bidLogs.length === 0 ? (
                                    <div className="text-xs text-slate-400 text-center py-12 italic">
                                        No bids recorded for current player yet.
                                    </div>
                                ) : (
                                    bidLogs.map((b, i) => (
                                        <div
                                            key={i}
                                            className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shadow-2xs hover:border-blue-300 transition-all"
                                        >
                                            <div className="flex items-center gap-2">
                                                <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-xs font-black text-slate-700 overflow-hidden shadow-2xs">
                                                    <SafeImage
                                                        src={b.team?.logo}
                                                        alt={b.team?.name || 'Team'}
                                                        className="w-full h-full object-cover"
                                                        fallback={b.team?.shortName || b.team?.name?.substring(0, 2) || 'TM'}
                                                        previewable={true}
                                                        previewTitle={b.team?.name || 'Team'}
                                                    />
                                                </div>
                                                <div>
                                                    <span className="font-extrabold text-slate-900 text-xs block leading-tight">
                                                        {b.team?.name || 'Bidder'}
                                                    </span>
                                                    <span className="text-[10px] text-slate-400 font-semibold">
                                                        {b.time ? (typeof b.time.toLocaleTimeString === 'function' ? b.time.toLocaleTimeString() : new Date(b.time).toLocaleTimeString()) : ''}
                                                    </span>
                                                </div>
                                            </div>
                                            <span className="font-black text-emerald-700 text-xs px-2 py-0.5 bg-emerald-50 rounded-lg border border-emerald-200">
                                                {formatPrice(b.amount)}
                                            </span>
                                        </div>
                                    ))
                                )}
                            </div>

                            {currentPlayer && (() => {
                                const lockedTeams = (Array.isArray(teams) ? teams : [])
                                    .map(t => ({ team: t, lock: checkTeamCityLock({ team: t, players, player: currentPlayer, tournament }) }))
                                    .filter(x => x.lock.locked);
                                if (lockedTeams.length === 0) return null;
                                return (
                                    <div className="mt-3 pt-3 border-t border-slate-200">
                                        <div className="flex items-center justify-between mb-2">
                                            <span className="text-[11px] font-black uppercase tracking-wider text-rose-800">
                                                🔒 City Limit Locked ({lockedTeams[0].lock.city})
                                            </span>
                                            <span className="text-[10px] font-black text-rose-800 bg-rose-100 px-2 py-0.5 rounded-full border border-rose-300">
                                                Max {lockedTeams[0].lock.limit}
                                            </span>
                                        </div>
                                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                                            {lockedTeams.map(({ team: t, lock }, idx) => (
                                                <div key={t._id || idx} className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-bold text-rose-900">
                                                    {t.name}{t.captainName ? ` (${t.captainName})` : ''}: {lock.count}/{lock.limit} from {lock.city}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })()}

                            {currentPlayer && (
                                <div className="mt-3 pt-3 border-t border-slate-200">
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="text-[11px] font-black uppercase tracking-wider text-amber-900">
                                            ⏭️ Active Player Owner Passes
                                        </span>
                                        <span className="text-[10px] font-black text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300">
                                            {passedTeams.length} / {totalTeamsCount || teams.length}
                                        </span>
                                    </div>
                                    {passedTeams.length === 0 ? (
                                        <p className="text-[11px] text-slate-400 italic">No owners passed on {currentPlayer.name} yet.</p>
                                    ) : (
                                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                                            {passedTeams.map((pt, idx) => (
                                                <div key={pt.teamId || idx} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs gap-2">
                                                    <span className="font-bold text-slate-800 truncate">
                                                        #{idx + 1} {pt.ownerName ? `${pt.teamName} (${pt.ownerName})` : pt.teamName}
                                                    </span>
                                                    <span className="text-[10px] font-bold text-amber-700 shrink-0">
                                                        {pt.passedAt ? new Date(pt.passedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Passed'}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Tab 5: Live Voice Room */}
                    {sidebarTab === 'voice' && (
                        <div className="overflow-y-auto flex-1 pr-1">
                            <VoiceChatPanel voice={voice} isModerator={!isViewer} />
                        </div>
                    )}

                    {/* Tab 6: Credential Attendance Log (Joined vs Pending) */}
                    {sidebarTab === 'attendance' && !isViewer && (() => {
                        const findActiveMatch = (cred) => roomActiveUsers.find(u =>
                            (cred._id && u.userId && String(u.userId) === String(cred._id)) ||
                            (cred.username && u.username && String(u.username).toLowerCase() === String(cred.username).toLowerCase())
                        );
                        const joinedCreds = tournamentCredentials.filter(c => Boolean(findActiveMatch(c)));
                        const pendingCreds = tournamentCredentials.filter(c => !findActiveMatch(c));
                        const getRoleLabel = (role) => role === 'auctioneer' ? 'Auctioneer' : role === 'viewer' ? 'Member' : 'Owner';

                        return (
                            <div className="space-y-3 overflow-y-auto flex-1 pr-1">
                                <div className="grid grid-cols-3 gap-2">
                                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
                                        <div className="text-base font-black text-slate-900">{tournamentCredentials.length}</div>
                                        <div className="text-[10px] font-bold uppercase text-slate-500">Total</div>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
                                        <div className="text-base font-black text-emerald-700">{joinedCreds.length}</div>
                                        <div className="text-[10px] font-bold uppercase text-emerald-700">Joined</div>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-center">
                                        <div className="text-base font-black text-amber-700">{pendingCreds.length}</div>
                                        <div className="text-[10px] font-bold uppercase text-amber-700">Pending</div>
                                    </div>
                                </div>

                                <div>
                                    <h4 className="text-[11px] font-black uppercase tracking-wider text-emerald-700 mb-1.5 flex items-center gap-1.5">
                                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                        Joined in Auction Room ({joinedCreds.length})
                                    </h4>
                                    {joinedCreds.length === 0 ? (
                                        <p className="text-[11px] text-slate-400 italic py-2">No credentialed users joined yet.</p>
                                    ) : (
                                        <div className="space-y-1.5">
                                            {joinedCreds.map(cred => {
                                                const match = findActiveMatch(cred);
                                                return (
                                                    <div key={cred._id || cred.username} className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200 flex items-center justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <div className="text-xs font-bold text-slate-900 truncate">
                                                                {cred.teamName || cred.name || cred.username}
                                                            </div>
                                                            <div className="text-[10px] text-slate-500 font-semibold truncate">
                                                                @{cred.username} • {getRoleLabel(cred.role)}
                                                            </div>
                                                        </div>
                                                        <span className="px-2 py-0.5 bg-emerald-600 text-white rounded-md text-[10px] font-black shrink-0">
                                                            ONLINE{match?.joinedAt ? ` • ${new Date(match.joinedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>

                                <div>
                                    <h4 className="text-[11px] font-black uppercase tracking-wider text-amber-700 mb-1.5">
                                        Pending / Not Joined ({pendingCreds.length})
                                    </h4>
                                    {pendingCreds.length === 0 ? (
                                        <p className="text-[11px] text-emerald-600 font-bold py-2">All credentialed users have joined!</p>
                                    ) : (
                                        <div className="space-y-1.5">
                                            {pendingCreds.map(cred => (
                                                <div key={cred._id || cred.username} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <div className="text-xs font-bold text-slate-800 truncate">
                                                            {cred.teamName || cred.name || cred.username}
                                                        </div>
                                                        <div className="text-[10px] text-slate-500 font-semibold truncate">
                                                            @{cred.username} • {getRoleLabel(cred.role)}
                                                        </div>
                                                    </div>
                                                    <span className="px-2 py-0.5 bg-slate-200 text-slate-700 rounded-md text-[10px] font-black shrink-0">
                                                        PENDING
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })()}
                </div>
            </div>

            {/* Slot Selection Modal */}
            {showSlotSelectModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-200">
                    <div className="bg-white rounded-3xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        {/* Header */}
                        <div className="p-6 bg-gradient-to-r from-purple-700 via-indigo-700 to-blue-700 text-white flex justify-between items-center">
                            <div>
                                <span className="px-2.5 py-0.5 bg-white/20 rounded-md text-[10px] font-black tracking-widest uppercase mb-1 inline-block">
                                    AUCTIONEER SLOT SELECTION
                                </span>
                                <h2 className="text-xl font-black text-white">
                                    {slotModalContext === 'start' ? '🚀 Select Starting Slot to Begin Auction' :
                                        slotModalContext === 'completed' ? '🎉 Slot Complete! Select Next Slot' :
                                            slotModalContext === 'resume' ? '☕ Select Slot & Resume Bidding' :
                                                '🎯 Switch Active Auction Slot'}
                                </h2>
                                <p className="text-xs text-purple-100 mt-1">
                                    {slotModalContext === 'start' ? 'Select which set of players will open the bidding. The stage will automatically load the first player in this slot.' :
                                        slotModalContext === 'completed' ? 'All players in the previous slot have been auctioned. Pick the next slot from the remaining unauctioned sets.' :
                                            'Players from this slot will be called up for live bidding.'}
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowSlotSelectModal(false)}
                                className="p-2 bg-white/10 hover:bg-white/20 rounded-xl text-white transition-colors cursor-pointer shrink-0 ml-3"
                                title="Close Modal"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Slots List */}
                        <div className="p-6 overflow-y-auto space-y-3 flex-1">
                            {/* Slot Draw Mode Selection (Order-wise vs Random) */}
                            <div className="p-4 bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-200/80 rounded-2xl mb-2">
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-[11px] font-black uppercase text-indigo-950 tracking-wider">
                                        Player Selection Mode in Slot (આ સ્લોટ માટે પ્લેયર ક્રમ)
                                    </span>
                                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${slotDrawMode === 'random' ? 'bg-purple-100 text-purple-800' : 'bg-indigo-100 text-indigo-800'}`}>
                                        {slotDrawMode === 'random' ? '🎲 Random in Slot Active' : '🔢 Order-wise (1,2,3..) Active'}
                                    </span>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setSlotDrawMode('order')}
                                        className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center gap-3 ${slotDrawMode === 'order'
                                                ? 'border-indigo-600 bg-indigo-600 text-white shadow-md'
                                                : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300'
                                            }`}
                                    >
                                        <span className="text-xl">🔢</span>
                                        <div>
                                            <div className="font-black text-xs">Order-wise (ક્રમ અનુસાર)</div>
                                            <div className={`text-[10px] ${slotDrawMode === 'order' ? 'text-indigo-100' : 'text-slate-500'}`}>
                                                1st, 2nd, 3rd player in defined slot order
                                            </div>
                                        </div>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setSlotDrawMode('random')}
                                        className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center gap-3 ${slotDrawMode === 'random'
                                                ? 'border-purple-600 bg-purple-600 text-white shadow-md'
                                                : 'border-slate-200 bg-white text-slate-700 hover:border-purple-300'
                                            }`}
                                    >
                                        <span className="text-xl">🎲</span>
                                        <div>
                                            <div className="font-black text-xs">Random in Slot (રેન્ડમ ડ્રો)</div>
                                            <div className={`text-[10px] ${slotDrawMode === 'random' ? 'text-purple-100' : 'text-slate-500'}`}>
                                                Draw pending players randomly from this slot
                                            </div>
                                        </div>
                                    </button>
                                </div>
                            </div>

                            {slots.length === 0 ? (
                                <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-2xl">
                                    <Layers className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                                    <h4 className="text-sm font-bold text-slate-700">No Custom Slots Created Yet</h4>
                                    <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">
                                        You have not created any custom slots/sets for this tournament yet. You can auction all pending players in the general queue.
                                    </p>
                                    <button
                                        onClick={() => {
                                            if (slotModalContext === 'start') {
                                                handleConfirmStartOfficialAuction(null);
                                            } else {
                                                handleSelectSlot(null);
                                            }
                                        }}
                                        className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-sm cursor-pointer"
                                    >
                                        Auction All Pending Players
                                    </button>
                                </div>
                            ) : (
                                <>
                                    {/* Dedicated Re-Auction Unsold Card */}
                                    <div className={`p-4 rounded-2xl border-2 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-3 ${activeSlotId?.startsWith('slot_unsold')
                                            ? 'border-amber-500 bg-amber-100/70 shadow-sm'
                                            : 'border-amber-300 bg-amber-50/70 hover:border-amber-400 shadow-2xs'
                                        }`}>
                                        <div className="flex items-center gap-3.5">
                                            <div className="w-11 h-11 rounded-xl bg-amber-500 text-white flex items-center justify-center font-black text-base shrink-0 shadow-xs">
                                                🔄
                                            </div>
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <h4 className="font-black text-slate-900 text-sm">Unsold Players (Re-Auction Round)</h4>
                                                    <span className="px-2 py-0.5 bg-amber-600 text-white rounded text-[10px] font-black uppercase">
                                                        Default Re-Auction Slot
                                                    </span>
                                                    {activeSlotId?.startsWith('slot_unsold') && (
                                                        <span className="px-2 py-0.5 bg-emerald-600 text-white rounded text-[10px] font-black uppercase">
                                                            Active Now
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 mt-1 text-xs flex-wrap">
                                                    <span className="text-amber-900 font-extrabold bg-amber-100 px-2 py-0.5 rounded">
                                                        {unsoldPlayers.length} Unsold Players Available
                                                    </span>
                                                    <span className="text-slate-400">•</span>
                                                    <span className="text-slate-600 font-semibold">Brings all unsold players into auction together</span>
                                                </div>
                                            </div>
                                        </div>

                                        <button
                                            onClick={handleBringAllUnsoldToSlot}
                                            className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black shadow-sm transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 self-end sm:self-center shrink-0"
                                        >
                                            <RotateCcw className="w-3.5 h-3.5" />
                                            <span>
                                                {slotModalContext === 'start' ? 'Start with Re-Auction' : 'Activate Unsold Re-Auction'} ({unsoldPlayers.length})
                                            </span>
                                        </button>
                                    </div>

                                    <p className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider mt-4 mb-2">
                                        Custom Slots / Sets ({slots.filter(s => !s.isDefaultUnsold && s.slotType !== 'unsold').length})
                                    </p>

                                    {slots.map(slot => {
                                        const isUnsoldSlot = slot.isDefaultUnsold || slot.slotType === 'unsold';
                                        const sPlayers = players.filter(p => p.slotId === slot._id);
                                        const sPending = isUnsoldSlot
                                            ? players.filter(p => p.status === 'unsold' || (p.slotId === slot._id && p.status === 'pending'))
                                            : sPlayers.filter(p => p.status === 'pending');
                                        const sSold = sPlayers.filter(p => p.status === 'sold');
                                        const isCurrent = activeSlotId === slot._id;
                                        const isFinished = isUnsoldSlot ? sPending.length === 0 : (sPlayers.length > 0 && sPending.length === 0);

                                        return (
                                            <div
                                                key={slot._id}
                                                className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${isCurrent
                                                        ? isUnsoldSlot ? 'border-amber-500 bg-amber-50/70 shadow-sm' : 'border-purple-500 bg-purple-50/70 shadow-sm'
                                                        : isFinished
                                                            ? 'border-slate-200 bg-slate-50/60 opacity-60'
                                                            : isUnsoldSlot
                                                                ? 'border-amber-300 bg-amber-50/40 hover:border-amber-400 shadow-2xs'
                                                                : 'border-slate-200 bg-white hover:border-purple-300 shadow-2xs'
                                                    }`}
                                            >
                                                <div className="flex items-center gap-3.5">
                                                    <div className={`w-11 h-11 rounded-xl flex items-center justify-center font-black text-sm shrink-0 shadow-xs ${isCurrent
                                                            ? isUnsoldSlot ? 'bg-amber-600 text-white' : 'bg-purple-600 text-white'
                                                            : isFinished
                                                                ? 'bg-slate-200 text-slate-500'
                                                                : isUnsoldSlot
                                                                    ? 'bg-amber-100 border border-amber-300 text-amber-800'
                                                                    : 'bg-indigo-50 border border-indigo-200 text-indigo-700'
                                                        }`}>
                                                        {isUnsoldSlot ? '🔄' : (slot.order || slot.name.substring(0, 2))}
                                                    </div>

                                                    <div>
                                                        <div className="flex items-center gap-2">
                                                            <h4 className="font-black text-slate-900 text-sm">{slot.name}</h4>
                                                            {isUnsoldSlot && (
                                                                <span className="px-2 py-0.5 bg-amber-500 text-white rounded text-[10px] font-black uppercase">
                                                                    Default Re-Auction
                                                                </span>
                                                            )}
                                                            {isCurrent && (
                                                                <span className="px-2 py-0.5 bg-purple-600 text-white rounded text-[10px] font-black uppercase">
                                                                    Active
                                                                </span>
                                                            )}
                                                            {isFinished && (
                                                                <span className="px-2 py-0.5 bg-slate-200 text-slate-600 rounded text-[10px] font-black uppercase">
                                                                    {isUnsoldSlot ? 'No Unsold' : 'Completed'}
                                                                </span>
                                                            )}
                                                        </div>

                                                        <div className="flex items-center gap-2 mt-1 text-xs flex-wrap">
                                                            <span className={`font-bold px-2 py-0.5 rounded ${isUnsoldSlot ? 'text-amber-800 bg-amber-100' : 'text-purple-700 bg-purple-100/70'}`}>
                                                                Base: {formatSlotBasePrices(slot, sPlayers)}
                                                            </span>
                                                            <span className="text-slate-500">•</span>
                                                            <span className="text-slate-600 font-semibold">{slot.role}</span>
                                                            <span className="text-slate-500">•</span>
                                                            <span className={`font-bold ${isUnsoldSlot ? 'text-amber-700' : 'text-emerald-700'}`}>
                                                                {sPending.length} {isUnsoldSlot ? 'Unsold Waiting' : 'Pending'}
                                                            </span>
                                                            {!isUnsoldSlot && <span className="text-slate-400">({sSold.length} Sold)</span>}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-2 self-end sm:self-center">
                                                    <button
                                                        onClick={() => {
                                                            if (slotModalContext === 'start') {
                                                                handleConfirmStartOfficialAuction(slot._id, slotDrawMode);
                                                            } else if (slotModalContext === 'resume') {
                                                                handleResumeWithSlot(slot._id);
                                                            } else {
                                                                handleSelectSlot(slot._id, true, slotDrawMode);
                                                            }
                                                        }}
                                                        disabled={isFinished && sPending.length === 0}
                                                        className={`px-4 py-2 rounded-xl text-xs font-black shadow-xs transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 ${isCurrent
                                                                ? isUnsoldSlot ? 'bg-amber-700 text-white hover:bg-amber-800' : 'bg-purple-700 text-white hover:bg-purple-800'
                                                                : isFinished
                                                                    ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                                                    : isUnsoldSlot
                                                                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                                                        : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                                            }`}
                                                    >
                                                        <Play className="w-3.5 h-3.5" />
                                                        <span>
                                                            {slotModalContext === 'start'
                                                                ? (isUnsoldSlot ? 'Start Re-Auction Slot' : 'Start with this Slot')
                                                                : isCurrent
                                                                    ? 'Continue Slot'
                                                                    : (isUnsoldSlot ? 'Bring All to Auction Slot' : 'Activate this Slot')}
                                                        </span>
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}

                                    {/* Option to clear slot filter */}
                                    <div className="pt-2 border-t border-slate-100 flex justify-between items-center">
                                        <span className="text-xs text-slate-500 font-medium">Or auction all unslotted & general pool players:</span>
                                        <button
                                            onClick={() => {
                                                if (slotModalContext === 'start') {
                                                    handleConfirmStartOfficialAuction(null);
                                                } else if (slotModalContext === 'resume') {
                                                    handleResumeWithSlot(null);
                                                } else {
                                                    handleSelectSlot(null);
                                                }
                                            }}
                                            className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                                        >
                                            Auction All Players (No Slot)
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>

                        {/* Footer */}
                        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center text-xs">
                            <span className="text-slate-500">
                                Total {players.length} players registered in tournament
                            </span>
                            <button
                                type="button"
                                onClick={() => setShowSlotSelectModal(false)}
                                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl font-bold transition-all cursor-pointer"
                            >
                                Cancel / Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Team Purchased Squad Modal for Auctioneer */}
            {viewingTeam && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
                    onClick={() => setViewingTeam(null)}
                >
                    <div
                        className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Modal Header */}
                        <div className="p-4 sm:p-6 border-b border-slate-100 flex items-start sm:items-center justify-between gap-3 bg-slate-50/70">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white font-black flex items-center justify-center text-lg shadow-xs uppercase overflow-hidden shrink-0">
                                    <SafeImage
                                        src={viewingTeam.logo}
                                        alt={viewingTeam.name}
                                        className="w-full h-full object-cover"
                                        fallback={viewingTeam.shortName || viewingTeam.name?.substring(0, 2)}
                                        previewable={true}
                                        previewTitle={viewingTeam.name}
                                    />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <h3 className="text-base sm:text-xl font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                                        <span className="truncate">{viewingTeam.name}</span>
                                        {viewingTeam.shortName && (
                                            <span className="text-[10px] sm:text-xs px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-extrabold uppercase shrink-0">
                                                {viewingTeam.shortName}
                                            </span>
                                        )}
                                    </h3>
                                    <p className="text-[11px] sm:text-xs text-slate-500 font-medium mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                        <span className="whitespace-nowrap">Purse Left: <strong className="text-emerald-700 font-black">₹{Number(((Number(viewingTeam.budget) || 0) - (Number(viewingTeam.spent) || 0)).toFixed(2))} {largeUnit}</strong></span>
                                        <span className="whitespace-nowrap">• Spent: ₹{viewingTeam.spent || 0} {largeUnit}</span>
                                    </p>
                                </div>
                            </div>

                            <button
                                onClick={() => setViewingTeam(null)}
                                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                                title="Close"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Modal Content - Player List */}
                        <div className="p-5 md:p-6 overflow-y-auto flex-1 space-y-4">
                            {(() => {
                                const rawBought = sortSoldPlayersChronologically(
                                    players.filter(p => (p.soldToTeamId === viewingTeam._id || p.soldToTeamId === viewingTeam.id || (viewingTeam.players && viewingTeam.players.includes(p._id))) && p.status === 'sold'),
                                    viewingTeam
                                );
                                let captainPlayer = rawBought.find(p => p.isCaptain || String(p._id || '').startsWith('pl_cap_') || String(p._id || '').startsWith('owner_cap_'));

                                if (!captainPlayer && viewingTeam.isOwnerCaptain) {
                                    captainPlayer = {
                                        _id: `owner_cap_${viewingTeam._id}`,
                                        name: viewingTeam.captainName || `${viewingTeam.name} Captain`,
                                        image: viewingTeam.captainPhoto || '',
                                        category: 'Captain (All-Rounder)',
                                        battingStyle: 'Right-Hand Bat',
                                        basePrice: Number(viewingTeam.captainPrice) || 0,
                                        soldPrice: Number(viewingTeam.captainPrice) || 0,
                                        sold_price: Number(viewingTeam.captainPrice) || 0,
                                        status: 'sold',
                                        isCaptain: true
                                    };
                                }

                                let teamSquad = rawBought;
                                if (captainPlayer) {
                                    const capPrice = Number(viewingTeam.captainPrice) || Number(captainPlayer.soldPrice) || Number(captainPlayer.basePrice) || 0;
                                    const updatedCap = {
                                        ...captainPlayer,
                                        basePrice: capPrice,
                                        soldPrice: capPrice,
                                        sold_price: capPrice,
                                        isCaptain: true
                                    };
                                    teamSquad = [updatedCap, ...rawBought.filter(p => p._id !== captainPlayer._id)];
                                }

                                return (
                                    <>
                                        <div className="flex flex-wrap justify-between items-center bg-slate-50 p-3 rounded-2xl border border-slate-200 gap-2">
                                            <span className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                                                <Users className="w-4 h-4 text-blue-600" />
                                                Acquired Players: <strong className="text-slate-900 font-black">{teamSquad.length}</strong> / {tournament?.squadSizeLimit || 25}
                                            </span>
                                            <span className="text-xs font-bold text-slate-600">
                                                Total Spent: <strong className="text-emerald-700 font-black">{formatPrice(teamSquad.reduce((acc, p) => acc + (Number(p.soldPrice || p.sold_price || p.currentBid || p.basePrice) || 0), 0))}</strong>
                                            </span>
                                        </div>

                                        {teamSquad.length > 0 ? (
                                            <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-2xs">
                                                {teamSquad.map((p, idx) => (
                                                    <div
                                                        key={p._id || idx}
                                                        onClick={() => p.status === 'sold' && !p.isCaptain && setBidHistoryPlayer(p)}
                                                        title={p.status === 'sold' && !p.isCaptain ? 'Click to view top competing teams & bid history' : undefined}
                                                        className={`p-3 sm:p-3.5 hover:bg-slate-50/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${p.isCaptain ? 'bg-amber-50/40' : 'cursor-pointer'}`}
                                                    >
                                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                                            <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                                                                <SafeImage
                                                                    src={p.image}
                                                                    alt={p.name}
                                                                    previewable={true}
                                                                    previewTitle={p.name}
                                                                    className="w-full h-full object-cover"
                                                                    fallback={<User className="w-5 h-5 text-slate-400" />}
                                                                />
                                                            </div>
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                                    <h4 className="text-sm font-bold text-slate-900 leading-snug truncate">{p.name}</h4>
                                                                    {p.isCaptain && (
                                                                        <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 text-[9px] font-black rounded border border-amber-300 shrink-0 whitespace-nowrap">👑 CAPTAIN</span>
                                                                    )}
                                                                </div>
                                                                <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                                                    <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                                                                        {p.category}
                                                                    </span>
                                                                    {p.battingStyle && (
                                                                        <span className="text-[10px] text-slate-400 hidden sm:inline">
                                                                            🏏 {p.battingStyle}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center justify-between sm:justify-end gap-2.5 pl-13 sm:pl-0 shrink-0">
                                                            <div className="text-left sm:text-right shrink-0">
                                                                <div className="text-sm font-black text-slate-900 tabular-nums">
                                                                    {formatPrice(p.soldPrice || p.sold_price || p.currentBid || p.basePrice || 0)}
                                                                </div>
                                                                <div className="text-[10px] text-slate-400 whitespace-nowrap">
                                                                    {p.isCaptain ? 'Retention Fee' : `Base: ${formatPrice(p.basePrice || 0)}`}
                                                                </div>
                                                            </div>
                                                            {!isViewer && !p.isCaptain && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleReleasePlayerToPending(p, viewingTeam)}
                                                                    title="Remove from team and return to Unsold pool without exchange"
                                                                    className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 hover:text-rose-800 border border-rose-200 transition-all flex items-center gap-1 text-[11px] font-bold cursor-pointer active:scale-95 shadow-2xs whitespace-nowrap shrink-0"
                                                                >
                                                                    <RotateCcw className="w-3 h-3 shrink-0" />
                                                                    <span>To Unsold</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <div className="text-center py-12 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                                                <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                                                <p className="text-sm font-bold text-slate-700">No Players Purchased Yet</p>
                                                <p className="text-xs text-slate-400 mt-0.5">{viewingTeam.name} has not won any bids in this auction yet.</p>
                                            </div>
                                        )}
                                    </>
                                );
                            })()}
                        </div>

                        {/* Modal Footer */}
                        <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
                            <button
                                onClick={() => setViewingTeam(null)}
                                className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs active:scale-95"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Real-time Sold / Unsold Announcement Pop-Up Modal */}
            {announcementModal && (
                <div
                    className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
                    onClick={() => setAnnouncementModal(null)}
                >
                    <div
                        className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden animate-in zoom-in-95 duration-200 relative text-center"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="h-1.5 w-full bg-slate-100 overflow-hidden">
                            <div className={`h-full ${announcementModal.type === 'sold' ? 'bg-emerald-500' : 'bg-amber-500'} animate-pulse`} />
                        </div>

                        <button
                            onClick={() => setAnnouncementModal(null)}
                            className="absolute top-4 right-4 p-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 transition-colors cursor-pointer z-10"
                        >
                            <X className="w-4 h-4" />
                        </button>

                        <div className="p-6 md:p-8">
                            {announcementModal.type === 'sold' ? (
                                <>
                                    <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 font-black text-sm uppercase tracking-wider mb-4 animate-bounce">
                                        <Sparkles className="w-4 h-4 text-emerald-600" />
                                        🎉 SOLD!
                                    </div>

                                    {/* Player image */}
                                    <div className="w-28 h-28 mx-auto rounded-2xl border-4 border-emerald-200 overflow-hidden shadow-md bg-slate-100 mb-3">
                                        <SafeImage
                                            src={announcementModal.player?.image}
                                            alt={announcementModal.player?.name}
                                            previewable={true}
                                            previewTitle={announcementModal.player?.name}
                                            className="w-full h-full object-cover"
                                            fallback={
                                                <div className="w-full h-full flex items-center justify-center text-slate-400">
                                                    <User className="w-12 h-12" />
                                                </div>
                                            }
                                        />
                                    </div>

                                    <h3 className="text-2xl font-black text-slate-900">{announcementModal.player?.name}</h3>
                                    <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mt-0.5">
                                        {announcementModal.player?.category} • Base {formatPrice(announcementModal.player?.basePrice)}
                                    </p>

                                    {/* Winning Team & Price Card */}
                                    <div className="mt-5 p-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 flex items-center justify-between">
                                        <div className="flex items-center gap-3 text-left">
                                            <div className="w-12 h-12 rounded-xl bg-white border border-emerald-200 flex items-center justify-center text-slate-800 font-black text-sm shadow-2xs overflow-hidden shrink-0">
                                                <SafeImage
                                                    src={announcementModal.team?.logo}
                                                    alt={announcementModal.team?.name}
                                                    className="w-full h-full object-cover"
                                                    fallback={announcementModal.team?.shortName || announcementModal.team?.name?.substring(0, 2)}
                                                    previewable={true}
                                                    previewTitle={announcementModal.team?.name || 'Winner Team'}
                                                />
                                            </div>
                                            <div>
                                                <span className="text-[10px] font-extrabold uppercase text-emerald-700 tracking-wider block">Sold To</span>
                                                <span className="text-sm font-black text-slate-900 block">{announcementModal.team?.name || 'Winning Team'}</span>
                                            </div>
                                        </div>

                                        <div className="text-right">
                                            <span className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider block">Sold Price</span>
                                            <span className="text-xl font-black text-emerald-700 tabular-nums">
                                                ₹{formatAmount(announcementModal.price)}
                                            </span>
                                        </div>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-black text-sm uppercase tracking-wider mb-4">
                                        <AlertCircle className="w-4 h-4 text-amber-600" />
                                        ⚠️ UNSOLD
                                    </div>

                                    <div className="w-24 h-24 mx-auto rounded-2xl border-4 border-amber-200 overflow-hidden shadow-md bg-slate-100 mb-3">
                                        <SafeImage
                                            src={announcementModal.player?.image}
                                            alt={announcementModal.player?.name}
                                            previewable={true}
                                            previewTitle={announcementModal.player?.name}
                                            className="w-full h-full object-cover grayscale"
                                            fallback={
                                                <div className="w-full h-full flex items-center justify-center text-slate-400">
                                                    <User className="w-10 h-10" />
                                                </div>
                                            }
                                        />
                                    </div>

                                    <h3 className="text-2xl font-black text-slate-900">{announcementModal.player?.name}</h3>
                                    <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mt-0.5">
                                        {announcementModal.player?.category} • Base {formatPrice(announcementModal.player?.basePrice)}
                                    </p>

                                    <div className="mt-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
                                        No bids received. Player moved to Unsold Pool and can be re-auctioned from the Unsold tab!
                                    </div>
                                </>
                            )}
                        </div>

                        <div className="p-3 bg-slate-50 border-t border-slate-100 text-center">
                            <button
                                onClick={() => setAnnouncementModal(null)}
                                className="text-xs font-bold text-slate-600 hover:text-slate-900 px-4 py-1.5 rounded-lg hover:bg-slate-200 transition-colors"
                            >
                                Dismiss
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Direct Sell Player to Team Modal */}
            {showDirectSellModal && directSellTargetPlayer && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
                    <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-100 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                        {/* Header */}
                        <div className="px-6 py-5 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center">
                                    <Gavel className="w-5 h-5 text-white" />
                                </div>
                                <div>
                                    <h3 className="font-black text-sm tracking-tight">Direct Sell to Team</h3>
                                    <p className="text-[11px] text-emerald-100 font-semibold">Assign player with custom price</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => { setShowDirectSellModal(false); setDirectSellTargetPlayer(null); }}
                                className="p-1 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Body Form */}
                        <form onSubmit={handleConfirmDirectSell} className="p-6 space-y-4">
                            {/* Player Brief */}
                            <div className="flex items-center gap-3.5 p-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl">
                                <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-white border border-slate-200 flex items-center justify-center">
                                    <SafeImage
                                        src={directSellTargetPlayer.image}
                                        alt={directSellTargetPlayer.name}
                                        previewable={true}
                                        previewTitle={directSellTargetPlayer.name}
                                        className="w-full h-full object-cover"
                                        fallback={<User className="w-6 h-6 text-slate-400" />}
                                    />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h4 className="font-black text-slate-900 text-sm truncate">{directSellTargetPlayer.name}</h4>
                                    <div className="text-xs text-slate-500 font-bold mt-0.5">
                                        {directSellTargetPlayer.category} • Base: <span className="text-blue-700 font-black">{formatPrice(directSellTargetPlayer.basePrice || 0)}</span>
                                    </div>
                                    <div className="text-[11px] text-slate-400 font-medium">
                                        {directSellTargetPlayer.battingStyle || 'Right-Hand Bat'}
                                    </div>
                                </div>
                            </div>

                            {/* Team Selection */}
                            <div>
                                <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1.5">
                                    Assign To Team <span className="text-rose-500">*</span>
                                </label>
                                <select
                                    value={directSellTeamId}
                                    onChange={(e) => setDirectSellTeamId(e.target.value)}
                                    required
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-emerald-500"
                                >
                                    <option value="" disabled>-- Select Destination Team --</option>
                                    {(Array.isArray(teams) ? teams : []).map(t => {
                                        const remaining = ((Number(t.budget) || 100) - (Number(t.spent) || 0)).toFixed(2);
                                        const maxLimit = tournament?.squadSizeLimit || 25;
                                        const teamIdVal = t._id || t.id;
                                        const tPlayers = (Array.isArray(players) ? players : []).filter(p => (p.soldToTeamId === teamIdVal || (t.players && t.players.includes(p._id))) && p.status === 'sold');
                                        const hasCap = t.isOwnerCaptain && !tPlayers.some(p => p.isCaptain || String(p._id || '').startsWith('pl_cap_') || String(p._id || '').startsWith('owner_cap_'));
                                        const squadCount = tPlayers.length + (hasCap ? 1 : 0);
                                        return (
                                            <option key={teamIdVal} value={teamIdVal}>
                                                {t.name} (Purse: ₹{remaining} {largeUnit} • Squad: {squadCount}/{maxLimit})
                                            </option>
                                        );
                                    })}
                                </select>
                            </div>

                            {/* Sold Price Input */}
                            <div>
                                <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1.5">
                                    Sold Price ({smallUnit}) <span className="text-rose-500">*</span>
                                </label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        min="0"
                                        step="any"
                                        value={directSellPrice}
                                        onChange={(e) => setDirectSellPrice(e.target.value)}
                                        required
                                        placeholder={`Enter price in ${smallUnit}`}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-black text-slate-900 focus:outline-none focus:border-emerald-500"
                                    />
                                    <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-extrabold text-slate-400 pointer-events-none">
                                        {smallUnit}
                                    </div>
                                </div>
                                {directSellPrice !== '' && !isNaN(Number(directSellPrice)) && (
                                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-bold text-slate-500 bg-emerald-50/60 border border-emerald-100 rounded-lg px-2.5 py-1">
                                        <span>Display Value:</span>
                                        <span className="font-black text-emerald-800 text-xs">
                                            {formatPrice(Number(directSellPrice))}
                                        </span>
                                    </div>
                                )}
                            </div>

                            {/* Submit / Cancel Buttons */}
                            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => { setShowDirectSellModal(false); setDirectSellTargetPlayer(null); }}
                                    className="px-4 py-2 text-xs font-extrabold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={!directSellTeamId}
                                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black rounded-xl shadow-md shadow-emerald-600/20 transition-all flex items-center gap-1.5 cursor-pointer"
                                >
                                    <Check className="w-3.5 h-3.5" />
                                    Confirm Sale
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Mobile App-Like Bottom Navigation Bar (All Tabs: Stage, Teams, Players, Slots, Unsold, Bids, Logins for Auctioneer, Voice) */}
            <nav className={`lg:hidden fixed left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-1.5 pt-1.5 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] ${(user?.role || '').toLowerCase() === 'superadmin' ? 'bottom-[48px] pb-1.5' : 'bottom-0 pb-[max(0.5rem,env(safe-area-inset-bottom))]'}`}>
                <div className={`grid ${isViewer ? 'grid-cols-7' : 'grid-cols-8'} gap-0.5 max-w-lg mx-auto`}>
                    <button
                        type="button"
                        onClick={() => setMobileNav('stage')}
                        className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all ${mobileNav === 'stage' ? 'text-blue-600 bg-blue-50/80' : 'text-slate-500'
                            }`}
                    >
                        <Gavel className="w-4 h-4 shrink-0" />
                        <span className="text-[8.5px] sm:text-[9px] font-extrabold mt-0.5 truncate max-w-full">{isViewer ? 'Live' : 'Stage'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setMobileNav('teams');
                            setSidebarTab('teams');
                        }}
                        className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all ${mobileNav === 'teams' ? 'text-blue-600 bg-blue-50/80' : 'text-slate-500'
                            }`}
                    >
                        <Shield className="w-4 h-4 shrink-0" />
                        <span className="text-[8.5px] sm:text-[9px] font-extrabold mt-0.5 truncate max-w-full">Teams</span>
                    </button>

                    {!isViewer && (
                        <button
                            type="button"
                            onClick={() => {
                                setMobileNav('players');
                                setSidebarTab('players');
                            }}
                            className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all ${mobileNav === 'players' ? 'text-blue-600 bg-blue-50/80' : 'text-slate-500'
                                }`}
                        >
                            <Users className="w-4 h-4 shrink-0" />
                            <span className="text-[8.5px] sm:text-[9px] font-extrabold mt-0.5 truncate max-w-full">Players</span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => {
                            setMobileNav('slots');
                            setSidebarTab('slots');
                        }}
                        className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all ${mobileNav === 'slots' ? 'text-purple-600 bg-purple-50/80' : 'text-slate-500'
                            }`}
                    >
                        <Layers className="w-4 h-4 shrink-0" />
                        <span className="text-[8.5px] sm:text-[9px] font-extrabold mt-0.5 truncate max-w-full">Slots</span>
                    </button>

                    {isViewer && (
                        <button
                            type="button"
                            onClick={() => {
                                setMobileNav('players');
                                setSidebarTab('players');
                                setPlayerFilter('sold');
                                setOnlyActiveSlotInQueue(false);
                            }}
                            className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all ${mobileNav === 'players' ? 'text-emerald-600 bg-emerald-50/80' : 'text-slate-500'
                                }`}
                        >
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span className="text-[8.5px] sm:text-[9px] font-extrabold mt-0.5 truncate max-w-full">Sold</span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => {
                            setMobileNav('unsold');
                            setSidebarTab('unsold');
                        }}
                        className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all ${mobileNav === 'unsold' ? 'text-amber-600 bg-amber-50/80' : 'text-slate-500'
                            }`}
                    >
                        <RotateCcw className="w-4 h-4 shrink-0" />
                        <span className="text-[8.5px] sm:text-[9px] font-extrabold mt-0.5 truncate max-w-full">Unsold</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setMobileNav('bids');
                            setSidebarTab('bids');
                        }}
                        className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all ${mobileNav === 'bids' ? 'text-blue-600 bg-blue-50/80' : 'text-slate-500'
                            }`}
                    >
                        <TrendingUp className="w-4 h-4 shrink-0" />
                        <span className="text-[8.5px] sm:text-[9px] font-extrabold mt-0.5 truncate max-w-full">Bids</span>
                    </button>

                    {!isViewer && (
                        <button
                            type="button"
                            onClick={() => {
                                setMobileNav('attendance');
                                setSidebarTab('attendance');
                                socket.emit('get_room_presence', { tournamentId });
                            }}
                            className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all ${mobileNav === 'attendance' ? 'text-indigo-600 bg-indigo-50/80' : 'text-slate-500'
                                }`}
                        >
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span className="text-[8.5px] sm:text-[9px] font-extrabold mt-0.5 truncate max-w-full">Logins</span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => {
                            setMobileNav('voice');
                            setSidebarTab('voice');
                        }}
                        className={`relative flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all ${mobileNav === 'voice' ? 'text-emerald-600 bg-emerald-50/80' : 'text-slate-500'
                            }`}
                    >
                        {voice.isJoined && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse absolute top-1 right-2" />}
                        <Mic className="w-4 h-4 shrink-0" />
                        <span className="text-[8.5px] sm:text-[9px] font-extrabold mt-0.5 truncate max-w-full">Voice</span>
                    </button>
                </div>
            </nav>
            {!isViewer && <SuperAdminMobileSwitcher active="console" tournamentId={tournamentId} className="lg:hidden" />}
            {!isViewer && showViewsAnalytics && (
                <SpectatorAnalyticsModal
                    tournamentId={tournamentId}
                    tournamentName={tournament?.name}
                    onClose={() => setShowViewsAnalytics(false)}
                />
            )}

            <PlayerBidHistoryModal
                player={bidHistoryPlayer}
                tournamentId={tournamentId}
                tournament={tournament}
                teams={teams}
                onClose={() => setBidHistoryPlayer(null)}
            />
        </div>
    );
};

export default AdminAuctionConsole;
