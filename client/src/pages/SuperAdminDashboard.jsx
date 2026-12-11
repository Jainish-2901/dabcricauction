import React, { useState, useEffect } from 'react';
import { 
    Plus, Trash2, Edit, Users, Trophy, Settings, LogOut, Shield, 
    User, Layers, PlayCircle, Key, Eye, FileText, ExternalLink, Copy, Check,
    Sparkles, Radio, ChevronRight, Activity, ArrowRight, Crown, X, Download, Search,
    HeartPulse, ArrowLeftRight, RotateCcw, Gavel, Clock, GripVertical, ArrowUp, ArrowDown
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import CreateTournamentModal from '../components/CreateTournamentModal';
import AddPlayerModal from '../components/AddPlayerModal';
import AddTeamModal from '../components/AddTeamModal';
import AddUserModal from '../components/AddUserModal';
import SlotManagerModal from '../components/SlotManagerModal';
import TournamentHubModal from '../components/TournamentHubModal';
import ManageCredentialsModal from '../components/ManageCredentialsModal';
import ReplaceInjuredModal from '../components/ReplaceInjuredModal';
import TradePlayersModal from '../components/TradePlayersModal';
import ExportReportModal from '../components/ExportReportModal';
import SuperAdminMobileSwitcher from '../components/SuperAdminMobileSwitcher';
import SpectatorAnalyticsModal from '../components/SpectatorAnalyticsModal';
import { useAuth } from '../context/AuthContext';
import { getBudgetUnits } from '../utils/currency';
import toast from '../lib/toast';
import SafeImage from '../components/SafeImage';
import { supabase } from '../lib/supabase';
import socket from '../socket';
import { exportTournamentSummaryCSVClient, exportTournamentPlayersCSVClient } from '../utils/csvExport';
import { sortSoldPlayersChronologically, sortPlayersPool } from '../utils/playerOrder';
import { buildPublicAuctionShareMessage, buildPlayerRegShareMessage } from '../utils/shareLinks';
import {
    exportTournamentSummaryExcel,
    exportTournamentSummaryPDF,
    exportPlayersExcel,
    exportPlayersPDF,
    exportTeamsExcel,
    exportTeamsPDF,
    exportTeamsCSVClient
} from '../utils/reportExporter';

const normalizeTransfer = (t) => ({
    _id: t._id || t.id,
    id: t._id || t.id,
    tournamentId: t.tournamentId || t.tournament_id,
    type: t.type,
    teamAId: t.teamAId || t.team_a_id,
    teamAName: t.teamAName || t.team_a_name,
    teamALogo: t.teamALogo || t.team_a_logo,
    playerAId: t.playerAId || t.player_a_id,
    playerAName: t.playerAName || t.player_a_name,
    playerAPrice: Number(t.playerAPrice ?? t.player_a_price ?? 0),
    teamBId: t.teamBId || t.team_b_id,
    teamBName: t.teamBName || t.team_b_name,
    teamBLogo: t.teamBLogo || t.team_b_logo,
    playerBId: t.playerBId || t.player_b_id,
    playerBName: t.playerBName || t.player_b_name,
    playerBPrice: Number(t.playerBPrice ?? t.player_b_price ?? 0),
    teamId: t.teamId || t.team_id,
    teamName: t.teamName || t.team_name,
    teamLogo: t.teamLogo || t.team_logo,
    injuredPlayerId: t.injuredPlayerId || t.injured_player_id,
    injuredPlayerName: t.injuredPlayerName || t.injured_player_name,
    injuredPlayerPrice: Number(t.injuredPlayerPrice ?? t.injured_player_price ?? 0),
    replacementPlayerId: t.replacementPlayerId || t.replacement_player_id,
    replacementPlayerName: t.replacementPlayerName || t.replacement_player_name,
    replacementPlayerPrice: Number(t.replacementPlayerPrice ?? t.replacement_player_price ?? 0),
    refundAmount: Number(t.refundAmount ?? t.refund_amount ?? t.injuredPlayerPrice ?? t.injured_player_price ?? 0),
    replacementFee: Number(t.replacementFee ?? t.replacement_fee ?? t.replacementPlayerPrice ?? t.replacement_player_price ?? 0),
    playerId: t.playerId || t.player_id,
    playerName: t.playerName || t.player_name,
    playerCategory: t.playerCategory || t.player_category,
    playerBasePrice: Number(t.playerBasePrice ?? t.player_base_price ?? 0),
    playerImage: t.playerImage || t.player_image,
    note: t.note || t.notes,
    priceDifference: Number(t.priceDifference ?? t.price_difference ?? 0),
    createdAt: t.createdAt || t.created_at || t.timestamp,
    timestamp: t.timestamp || t.created_at || t.createdAt
});

const SuperAdminDashboard = () => {
    const { user, logout } = useAuth();
    const [activeTab, setActiveTab] = useState('tournaments');
    const [showMobileMore, setShowMobileMore] = useState(false);
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [showPlayerModal, setShowPlayerModal] = useState(false);
    const [showTeamModal, setShowTeamModal] = useState(false);
    const [showUserModal, setShowUserModal] = useState(false);
    const [showSlotModal, setShowSlotModal] = useState(false);
    const [showHubModal, setShowHubModal] = useState(false);
    const [showCredentialsModal, setShowCredentialsModal] = useState(false);
    const [showReplaceModal, setShowReplaceModal] = useState(false);
    const [replaceTeam, setReplaceTeam] = useState(null);
    const [replacePlayer, setReplacePlayer] = useState(null);
    const [showTradeModal, setShowTradeModal] = useState(false);
    const [transfers, setTransfers] = useState([]);
    const [selectedTeamForRoster, setSelectedTeamForRoster] = useState(null);
    const [draggedRosterIdx, setDraggedRosterIdx] = useState(null);

    const [showDirectSellModal, setShowDirectSellModal] = useState(false);
    const [directSellPlayer, setDirectSellPlayer] = useState(null);
    const [directSellTeamId, setDirectSellTeamId] = useState('');
    const [directSellPrice, setDirectSellPrice] = useState('');
    const [isSubmittingDirectSell, setIsSubmittingDirectSell] = useState(false);

    const [tournaments, setTournaments] = useState([]);

    useEffect(() => {
        const onViewsUpdated = (data) => {
            if (!data?.tournamentId || data.viewsCount === undefined) return;
            setTournaments(prev => prev.map(t => String(t._id) === String(data.tournamentId) ? { ...t, viewsCount: data.viewsCount } : t));
        };
        const onLiveViewersUpdated = (data) => {
            if (!data?.tournamentId || data.liveViewers === undefined) return;
            setTournaments(prev => prev.map(t => String(t._id) === String(data.tournamentId) ? {
                ...t,
                liveViewers: data.liveViewers,
                peakLiveViewers: Math.max(Number(t.peakLiveViewers) || 0, Number(data.peakLiveViewers) || 0, Number(data.liveViewers) || 0)
            } : t));
        };
        socket.on('tournament_views_updated', onViewsUpdated);
        socket.on('live_viewers_updated', onLiveViewersUpdated);
        return () => {
            socket.off('tournament_views_updated', onViewsUpdated);
            socket.off('live_viewers_updated', onLiveViewersUpdated);
        };
    }, []);
    const [players, setPlayers] = useState([]);
    const [teams, setTeams] = useState([]);
    const [users, setUsers] = useState([]);
    const [slots, setSlots] = useState([]);

    const [selectedTournament, setSelectedTournament] = useState(null);
    const [hubTournament, setHubTournament] = useState(null);
    const [analyticsTournament, setAnalyticsTournament] = useState(null);
    const [copiedId, setCopiedId] = useState(null);
    const [playerSearchQuery, setPlayerSearchQuery] = useState('');
    const [playerRoleFilter, setPlayerRoleFilter] = useState('ALL');
    const [playerStatusFilter, setPlayerStatusFilter] = useState('ALL');
    const [playerSortBy, setPlayerSortBy] = useState('default');
    const navigate = useNavigate();

    const { largeUnit, smallUnit, formatAmount, formatPrice } = getBudgetUnits(selectedTournament);

    const retainedCaptains = (teams || [])
        .filter(t => t.isOwnerCaptain)
        .map(t => {
            const user = (users || []).find(u => ((u.teamId?._id || u.teamId) === (t._id || t.id)) && u.role === 'team_owner');
            const alreadyInPlayers = (players || []).find(
                p => (p.isCaptain || String(p._id || '').startsWith('pl_cap_')) && (p.soldToTeamId === t._id || p.soldToTeamId === t.id)
            );
            if (alreadyInPlayers) return null;

            return {
                _id: `owner_cap_${t._id}`,
                name: t.captainName || user?.captainName || user?.name || user?.username || `${t.name} Captain`,
                image: t.captainPhoto || user?.captainPhoto || '',
                category: user?.category || 'Captain (All-Rounder)',
                battingStyle: user?.battingStyle || 'Right-Hand Bat',
                bowlingStyle: user?.bowlingStyle || 'Right-Arm Medium',
                basePrice: t.captainPrice || 15,
                soldPrice: t.captainPrice || 15,
                status: 'retained',
                isCaptain: true,
                isDirectOwnerCaptain: true,
                soldToTeamId: t._id,
                soldToTeamName: t.name,
                teamCode: t.shortName,
                cricHeroesProfileUrl: user?.cricHeroesProfileUrl || '',
                age: user?.age || ''
            };
        })
        .filter(Boolean);

    const allDisplayPlayers = [...retainedCaptains, ...(players || [])];

    const pendingPlayersCount = allDisplayPlayers.filter(p => !p.isCaptain && !p.isDirectOwnerCaptain && p.status !== 'sold' && p.status !== 'unsold' && p.status !== 'injured').length;
    const soldPlayersCount = allDisplayPlayers.filter(p => p.status === 'sold' || p.isCaptain || p.isDirectOwnerCaptain).length;
    const unsoldPlayersCount = (players || []).filter(p => p.status === 'unsold').length;
    const injuredPlayersCount = (players || []).filter(p => p.status === 'injured').length;

    const filteredDisplayPlayers = sortPlayersPool(allDisplayPlayers.filter(p => {
        const isCap = p.isCaptain || p.isDirectOwnerCaptain;
        if (playerSearchQuery.trim()) {
            const q = playerSearchQuery.toLowerCase().trim();
            const matchedTeam = p.soldToTeamId ? teams.find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId) : null;
            const teamName = p.soldToTeamName || matchedTeam?.name || '';
            const teamShort = matchedTeam?.shortName || '';
            const slotName = p.slotId ? ((slots || []).find(s => s._id === p.slotId || s.id === p.slotId)?.name || '') : '';
            const searchableText = [
                p.name,
                p.category,
                p.city,
                p.stats?.city,
                p.battingStyle,
                p.bowlingStyle,
                p.mobile,
                p.age,
                p.status,
                isCap ? 'captain' : '',
                teamName,
                teamShort,
                slotName,
                p.basePrice,
                p.soldPrice,
                p.currentBid,
                p.stats?.matches,
                p.stats?.runs,
                p.stats?.wickets,
                p.stats?.economy,
                p.cricHeroesProfileUrl
            ].filter(v => v !== undefined && v !== null && v !== '').join(' ').toLowerCase();
            if (!searchableText.includes(q)) {
                return false;
            }
        }
        if (playerRoleFilter !== 'ALL' && p.category !== playerRoleFilter) return false;
        if (playerStatusFilter !== 'ALL') {
            if (playerStatusFilter === 'Sold' && p.status !== 'sold' && !isCap) return false;
            if (playerStatusFilter === 'Unsold' && p.status !== 'unsold') return false;
            if (playerStatusFilter === 'Injured' && p.status !== 'injured') return false;
            if ((playerStatusFilter === 'Pending' || playerStatusFilter === 'Available') && (p.status === 'sold' || p.status === 'unsold' || p.status === 'injured' || isCap)) return false;
        }
        return true;
    }), playerSortBy);

    useEffect(() => {
        fetchTournaments();
    }, [user?._id, user?.id]);

    useEffect(() => {
        if (selectedTournament) {
            fetchPlayers();
            fetchTeams();
            fetchUsers();
            fetchSlots();
            fetchTransfers();
        }
    }, [activeTab, selectedTournament]);

    const fetchTransfers = async () => {
        if (!selectedTournament) return;
        try {
            const res = await axios.get(`/api/tournaments/${selectedTournament._id}/transfers`);
            if (Array.isArray(res.data) && res.data.length > 0) {
                setTransfers(res.data.map(normalizeTransfer));
                return;
            }
        } catch (err) {
            console.warn("Backend transfers fetch error, falling back to Supabase...", err);
        }

        // Direct Supabase Cloud DB Fallback for published website
        try {
            const { data, error } = await supabase
                .from('transfers')
                .select('*')
                .eq('tournament_id', selectedTournament._id)
                .order('created_at', { ascending: false });
            if (data && !error && Array.isArray(data)) {
                setTransfers(data.map(normalizeTransfer));
            } else {
                setTransfers([]);
            }
        } catch (e) {
            console.error("Supabase transfers fetch error", e);
            setTransfers([]);
        }
    };

    const fetchTournaments = async () => {
        try {
            const uid = user?._id || user?.id;
            const res = await axios.get('/api/tournaments', {
                params: {
                    userId: uid,
                    username: user?.username
                }
            });
            if (Array.isArray(res.data)) {
                setTournaments(res.data);
                if (res.data.length > 0) {
                    if (!selectedTournament || !res.data.some(t => t._id === selectedTournament._id)) {
                        setSelectedTournament(res.data[0]);
                    }
                } else {
                    setSelectedTournament(null);
                }
            }
        } catch (err) {
            console.error(err);
            setTournaments([]);
            setSelectedTournament(null);
        }
    };

    const fetchPlayers = async () => {
        if (!selectedTournament) return;
        try {
            const res = await axios.get(`/api/players/${selectedTournament._id}`);
            setPlayers(res.data || []);
        } catch (err) {
            console.error(err);
            setPlayers([]);
        }
    };

    const fetchTeams = async () => {
        if (!selectedTournament) return;
        try {
            const res = await axios.get(`/api/teams/${selectedTournament._id}`);
            setTeams(res.data || []);
        } catch (err) {
            console.error(err);
            setTeams([]);
        }
    };

    const fetchUsers = async () => {
        if (!selectedTournament) return;
        try {
            const res = await axios.get(`/api/auth/users/${selectedTournament._id}`);
            setUsers(res.data || []);
        } catch (err) {
            console.log("Fetch users error", err);
        }
    };

    const fetchSlots = async () => {
        if (!selectedTournament) return;
        try {
            const res = await axios.get(`/api/tournaments/${selectedTournament._id}/slots`);
            setSlots(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            console.log("Fetch slots error", err);
            setSlots([]);
        }
    };

    const handleDelete = async (type, id, itemName = '') => {
        const confirmMsg = type === 'tournament'
            ? `Are you sure you want to permanently delete tournament "${itemName || id}"?\n\nThis will permanently delete the tournament, all its teams, players, credentials, and slots. This action cannot be undone.`
            : 'Are you sure you want to delete this item? This action cannot be undone.';

        if (!window.confirm(confirmMsg)) return;
        try {
            if (type === 'tournament') {
                await axios.delete(`/api/tournaments/${id}`);
                fetchTournaments();
                if (selectedTournament?._id === id) setSelectedTournament(null);
            } else if (type === 'player') {
                await axios.delete(`/api/players/${id}`);
                fetchPlayers();
                fetchTeams();
                fetchUsers();
            } else if (type === 'team') {
                await axios.delete(`/api/teams/${id}`);
                fetchTeams();
            } else if (type === 'user') {
                await axios.delete(`/api/auth/users/${id}`);
                fetchUsers();
            }
        } catch (err) {
            toast.error('Failed to delete item: ' + (err.response?.data?.message || err.message));
            console.error(err);
        }
    };

    const handleOpenHub = (tournament) => {
        setHubTournament(tournament);
        setSelectedTournament(tournament);
        setShowHubModal(true);
    };

    const handleManageRoster = (tournament) => {
        setSelectedTournament(tournament);
        setActiveTab('players');
    };

    const handleOpenCredentials = (tournament) => {
        setHubTournament(tournament);
        setSelectedTournament(tournament);
        // Ensure teams are loaded for credentials
        axios.get(`/api/teams/${tournament._id}`).then(res => setTeams(res.data || [])).catch(() => {});
        setShowCredentialsModal(true);
    };

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const [editUser, setEditUser] = useState(null);
    const [editPlayer, setEditPlayer] = useState(null);
    const [editTeam, setEditTeam] = useState(null);
    const [editTournament, setEditTournament] = useState(null);

    const handleEditTournament = (tournament) => {
        setEditTournament(tournament);
        setShowCreateModal(true);
    };

    const handleToggleTournamentStatus = async (e, t) => {
        if (e) e.stopPropagation();
        // Cycle status: active -> completed -> inactive -> active
        const newStatus = (t.status === 'active' || t.status === 'live') 
            ? 'completed' 
            : t.status === 'completed' 
            ? 'inactive' 
            : 'active';
        try {
            await axios.put(`/api/tournaments/${t._id}`, { status: newStatus });
            fetchTournaments();
            if (hubTournament?._id === t._id) {
                setHubTournament(prev => prev ? { ...prev, status: newStatus } : null);
            }
        } catch (err) {
            toast.error('Failed to update tournament status');
        }
    };

    const handleExportCSV = async (tournamentId) => {
        try {
            toast.info('Preparing Players Feed CSV...');
            const success = await exportTournamentPlayersCSVClient(tournamentId, {
                tournament: selectedTournament?._id === tournamentId ? selectedTournament : null,
                players: selectedTournament?._id === tournamentId ? players : null,
                teams: selectedTournament?._id === tournamentId ? teams : null
            });
            if (success) toast.success('Players CSV downloaded successfully!');
        } catch (err) {
            toast.error('Failed to export Players CSV: ' + err.message);
        }
    };

    const handleExportSummaryCSV = async (tournamentId) => {
        try {
            toast.info('Preparing Teams Summary CSV...');
            const success = await exportTournamentSummaryCSVClient(tournamentId, {
                tournament: selectedTournament?._id === tournamentId ? selectedTournament : null,
                teams: selectedTournament?._id === tournamentId ? teams : null,
                players: selectedTournament?._id === tournamentId ? players : null
            });
            if (success) toast.success('Auction Teams Summary CSV downloaded successfully!');
        } catch (err) {
            toast.error('Failed to export Summary CSV: ' + err.message);
        }
    };

    const [exportModalState, setExportModalState] = useState({ open: false, type: 'summary' });

    const loadExportContext = async (tournamentId) => {
        const tObj = selectedTournament?._id === tournamentId
            ? selectedTournament
            : tournaments.find(t => t._id === tournamentId);
        const [tRes, pRes, cRes, sRes] = await Promise.all([
            selectedTournament?._id === tournamentId ? Promise.resolve({ data: teams }) : axios.get(`/api/teams/${tournamentId}`),
            selectedTournament?._id === tournamentId ? Promise.resolve({ data: players }) : axios.get(`/api/players/${tournamentId}`),
            axios.get(`/api/tournaments/${tournamentId}/credentials`).catch(() => ({ data: { credentials: [] } })),
            axios.get(`/api/tournaments/${tournamentId}/slots`).catch(() => ({ data: [] }))
        ]);
        return {
            tournament: tObj,
            teams: tRes.data || [],
            players: pRes.data || [],
            users: cRes.data?.credentials || [],
            slots: sRes.data || []
        };
    };

    const handleExportReport = async (type, format) => {
        if (!selectedTournament?._id) return;
        try {
            toast.info(`Preparing ${type} ${format.toUpperCase()}...`);
            const ctx = await loadExportContext(selectedTournament._id);
            if (type === 'summary' && format === 'excel') await exportTournamentSummaryExcel(ctx);
            else if (type === 'summary' && format === 'pdf') exportTournamentSummaryPDF(ctx);
            else if (type === 'players' && format === 'excel') await exportPlayersExcel(ctx);
            else if (type === 'players' && format === 'pdf') exportPlayersPDF(ctx);
            else if (type === 'teams' && format === 'excel') await exportTeamsExcel(ctx);
            else if (type === 'teams' && format === 'pdf') exportTeamsPDF(ctx);
            else if (type === 'teams' && format === 'csv') exportTeamsCSVClient(ctx);
            toast.success(`${type.charAt(0).toUpperCase() + type.slice(1)} ${format.toUpperCase()} downloaded!`);
        } catch (err) {
            toast.error(`Export failed: ${err.message}`);
        }
    };

    const handleMoveInjuredToUnsold = async (player) => {
        if (!selectedTournament?._id || !player?._id) return;
        if (!window.confirm(`Are you sure you want to move "${player.name}" from Injured to the Unsold pool?\n\nThis will make them available in the unsold pool for re-auction.`)) return;

        try {
            await axios.post(`/api/tournaments/${selectedTournament._id}/players/${player._id}/move-injured-to-unsold`);
            toast.success(`"${player.name}" moved to Unsold pool for re-auction!`);
            fetchPlayers();
            fetchTeams();
            fetchTransfers();
            return;
        } catch (err) {
            console.warn('Move injured backend error, trying direct Supabase fallback...', err);
        }

        // Direct Supabase Fallback
        try {
            const pUpdate = supabase.from('players').update({
                status: 'unsold',
                is_injured: false,
                sold_to_team_id: null,
                sold_to_team_name: null,
                sold_price: 0,
                current_bid: player.basePrice || player.base_price || 0,
                current_lead_team_id: null,
                updated_at: new Date().toISOString()
            }).eq('_id', player._id);

            const txRecord = {
                _id: 'trf_rec_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
                tournament_id: selectedTournament._id,
                type: 'injury_recovered',
                player_id: player._id,
                player_name: player.name,
                player_image: player.image || null,
                player_category: player.category || null,
                player_base_price: player.basePrice || player.base_price || 0,
                note: 'Player recovered from injury and moved to Unsold pool for re-auction',
                created_at: new Date().toISOString()
            };
            const txInsert = supabase.from('transfers').insert(txRecord);

            await Promise.all([pUpdate, txInsert]);
            toast.success(`"${player.name}" moved to Unsold pool for re-auction!`);
            fetchPlayers();
            fetchTeams();
            fetchTransfers();
        } catch (supaErr) {
            console.error('Move injured to unsold error:', supaErr);
            toast.error('Failed to move player to unsold pool');
        }
    };

    const handleReleasePlayerToPending = async (player, team) => {
        if (!player || !team) return;
        const soldAmt = player.soldPrice || player.sold_price || player.currentBid || player.basePrice || 0;
        const formattedPrice = formatPrice(soldAmt);
        if (!window.confirm(`Are you sure you want to remove "${player.name}" from ${team.name} and return them to the Unsold pool without an exchange?\n\nPurse ${formattedPrice} will be refunded to ${team.name}.`)) {
            return;
        }

        try {
            await axios.post(`/api/players/${player._id}/release-to-pending`, {
                tournamentId: selectedTournament._id,
                teamId: team._id,
                targetStatus: 'unsold'
            });
            toast.success(`Removed "${player.name}" from ${team.name} and moved to Unsold pool.`);
            fetchPlayers();
            fetchTeams();
        } catch (err) {
            console.error('Error releasing player:', err);
            toast.error(err.response?.data?.message || 'Failed to release player.');
        }
    };

    const handleOpenDirectSell = (player) => {
        setDirectSellPlayer(player);
        setDirectSellPrice(player.basePrice || player.base_price || 20);
        setDirectSellTeamId(teams[0]?._id || '');
        setShowDirectSellModal(true);
    };

    const handleConfirmDirectSell = async (e) => {
        if (e) e.preventDefault();
        if (!directSellPlayer || !directSellTeamId || !selectedTournament) return;
        const priceNum = Number(directSellPrice);
        if (isNaN(priceNum) || priceNum < 0) {
            toast.error('Please enter a valid price.');
            return;
        }

        const team = teams.find(t => t._id === directSellTeamId);
        if (!team) {
            toast.error('Please select a team.');
            return;
        }

        const remainingBudget = Number(((Number(team.budget) || 100) - (Number(team.spent) || 0)).toFixed(2));
        const priceInLarge = Number((priceNum / 100).toFixed(2));
        if (priceInLarge > remainingBudget) {
            toast.error(`Insufficient purse! ${team.name} only has ₹${remainingBudget} ${largeUnit} remaining, but price requires ₹${priceInLarge} ${largeUnit}.`);
            return;
        }

        setIsSubmittingDirectSell(true);
        try {
            await axios.post(`/api/players/${directSellPlayer._id}/manual-assign`, {
                tournamentId: selectedTournament._id,
                teamId: directSellTeamId,
                soldPrice: priceNum
            });
            toast.success(`Sold "${directSellPlayer.name}" to ${team.name} for ${formatPrice(priceNum)}!`);
            setShowDirectSellModal(false);
            setDirectSellPlayer(null);
            fetchPlayers();
            fetchTeams();
        } catch (err) {
            console.error('Error assigning player to team:', err);
            toast.error(err.response?.data?.message || 'Failed to assign player.');
        } finally {
            setIsSubmittingDirectSell(false);
        }
    };

    const handleCopy = (e, text, id) => {
        e.stopPropagation();
        navigator.clipboard.writeText(text);
        setCopiedId(id);
        toast.success('Copied to clipboard!');
        setTimeout(() => setCopiedId(null), 2000);
    };

    const liveCount = tournaments.filter(t => t.status === 'live' || t.status === 'active').length;

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900 flex font-sans antialiased">
            <CreateTournamentModal
                isOpen={showCreateModal}
                onClose={() => { setEditTournament(null); setShowCreateModal(false); }}
                onCreated={fetchTournaments}
                initialData={editTournament}
                isEdit={!!editTournament}
            />

            {/* Hub Modal on Tournament Click */}
            <TournamentHubModal
                isOpen={showHubModal}
                onClose={() => setShowHubModal(false)}
                tournament={hubTournament}
                onEditTournament={handleEditTournament}
                onManageRoster={handleManageRoster}
                onOpenCredentials={handleOpenCredentials}
                onOpenSlots={(t) => { setSelectedTournament(t); setShowSlotModal(true); }}
                onDeleteTournament={(t) => handleDelete('tournament', t._id, t.name)}
                onToggleStatus={async (t, status) => {
                    try {
                        await axios.put(`/api/tournaments/${t._id}`, { status });
                        fetchTournaments();
                        setHubTournament(prev => prev ? { ...prev, status } : null);
                        toast.success('Tournament status updated');
                    } catch (e) {
                        toast.error('Failed to update tournament status');
                    }
                }}
            />

            {/* Manage Credentials Modal with full CRUD & Tournament Switcher */}
            <ManageCredentialsModal
                isOpen={showCredentialsModal}
                onClose={() => {
                    setShowCredentialsModal(false);
                    fetchTeams();
                    fetchPlayers();
                    fetchUsers();
                }}
                onUpdated={() => {
                    fetchTeams();
                    fetchPlayers();
                    fetchUsers();
                }}
                tournament={hubTournament || selectedTournament}
                tournaments={tournaments}
                onSelectTournament={(t) => {
                    setSelectedTournament(t);
                    setHubTournament(t);
                }}
                teams={teams}
                players={allDisplayPlayers}
            />

            {/* Team Squad & Sold Prices Modal */}
            {selectedTeamForRoster && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
                        {/* Header */}
                        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-700 to-indigo-600 text-white flex items-center justify-center font-black text-lg shadow-sm overflow-hidden border border-slate-100 shrink-0">
                                    <SafeImage
                                        src={selectedTeamForRoster.logo}
                                        alt={selectedTeamForRoster.name}
                                        className="w-full h-full object-contain bg-white p-1"
                                        fallback={selectedTeamForRoster.shortName || selectedTeamForRoster.name.substring(0, 3).toUpperCase()}
                                        previewable={true}
                                        previewTitle={selectedTeamForRoster.name}
                                    />
                                </div>
                                <div>
                                    <div className="flex items-center gap-2">
                                        <h3 className="text-lg font-black text-slate-900">{selectedTeamForRoster.name}</h3>
                                        <span className="px-2 py-0.5 bg-blue-50 text-blue-700 text-[10px] font-black rounded-md uppercase">
                                            {selectedTeamForRoster.shortName}
                                        </span>
                                    </div>
                                    <p className="text-xs text-slate-500 font-semibold mt-0.5">
                                        Tournament Squad Roster & Acquisition Sold Prices
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={() => setSelectedTeamForRoster(null)}
                                className="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Financial Snapshot */}
                        <div className="px-6 py-4 bg-slate-50 border-b border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div className="p-3 bg-white rounded-2xl border border-slate-200/80">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Budget</span>
                                <div className="text-base font-black text-slate-900 mt-0.5">₹{selectedTeamForRoster.budget || 100} {largeUnit}</div>
                            </div>
                            <div className="p-3 bg-white rounded-2xl border border-slate-200/80">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Spent</span>
                                <div className="text-base font-black text-rose-600 mt-0.5">₹{selectedTeamForRoster.spent || 0} {largeUnit}</div>
                            </div>
                            <div className="p-3 bg-white rounded-2xl border border-slate-200/80">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Remaining Purse</span>
                                <div className="text-base font-black text-emerald-600 mt-0.5">
                                    ₹{Math.max(0, (selectedTeamForRoster.budget || 100) - (selectedTeamForRoster.spent || 0)).toFixed(2)} {largeUnit}
                                </div>
                            </div>
                            <div className="p-3 bg-white rounded-2xl border border-slate-200/80">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Squad Size</span>
                                <div className="text-base font-black text-blue-600 mt-0.5">
                                    {players.filter(p => (p.soldToTeamId === selectedTeamForRoster._id || p.soldToTeamId === selectedTeamForRoster.id) && !p.isCaptain && !String(p._id || '').startsWith('pl_cap_')).length + (selectedTeamForRoster.isOwnerCaptain ? 1 : 0)} / {selectedTournament?.squadSizeLimit || 25}
                                </div>
                            </div>
                        </div>

                        {/* Squad Players List */}
                        <div className="p-6 overflow-y-auto space-y-3 flex-1">
                            {/* Retained Owner-Captain row if applicable */}
                            {selectedTeamForRoster.isOwnerCaptain && (() => {
                                const ownerUser = users.find(u => ((u.teamId?._id || u.teamId) === (selectedTeamForRoster._id || selectedTeamForRoster.id)) && u.role === 'team_owner');
                                const capName = selectedTeamForRoster.captainName || ownerUser?.captainName || ownerUser?.name || ownerUser?.username || 'Team Owner & Captain';
                                return (
                                    <div className="p-4 bg-amber-50/80 border border-amber-300 rounded-2xl flex items-center justify-between">
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-black shadow-xs overflow-hidden shrink-0">
                                                <SafeImage
                                                    src={selectedTeamForRoster.captainPhoto || ownerUser?.captainPhoto}
                                                    alt={capName}
                                                    previewable={true}
                                                    previewTitle={capName}
                                                    className="w-full h-full object-cover"
                                                    fallback={<Crown className="w-5 h-5" />}
                                                />
                                            </div>
                                            <div>
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="text-xs font-bold text-amber-700 uppercase">Captain:</span>
                                                    <h4 className="text-sm font-black text-slate-900">
                                                        {capName}
                                                    </h4>
                                                    <span className="px-2 py-0.5 bg-amber-200/80 text-amber-900 text-[10px] font-black rounded-md">
                                                        👑 DIRECT RETAINED
                                                    </span>
                                                </div>
                                                <span className="text-xs text-amber-800 font-semibold">
                                                    Direct Squad Allocation • Auto-Deducted from Team Budget
                                                </span>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <span className="text-[10px] font-black text-amber-700 uppercase block">Retention Fee</span>
                                            <div className="text-sm font-black text-amber-900">{formatPrice(selectedTeamForRoster.captainPrice || 0)}</div>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Acquired Players via Auction */}
                            {(() => {
                                const teamSquad = sortSoldPlayersChronologically(
                                    players.filter(p => 
                                        (p.soldToTeamId === selectedTeamForRoster._id || p.soldToTeamId === selectedTeamForRoster.id || (selectedTeamForRoster.players && selectedTeamForRoster.players.includes(p._id))) &&
                                        !p.isCaptain
                                    ),
                                    selectedTeamForRoster
                                );

                                if (teamSquad.length === 0 && !selectedTeamForRoster.isOwnerCaptain) {
                                    return (
                                        <div className="py-12 text-center text-slate-400">
                                            <Users className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                                            <p className="font-bold text-sm text-slate-600">No players acquired yet.</p>
                                            <p className="text-xs text-slate-400 mt-1">Players bought during the live auction will appear here with their sold price.</p>
                                        </div>
                                    );
                                }

                                const handleReorderTeamRoster = async (fromIdx, toIdx) => {
                                    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || toIdx >= teamSquad.length) return;
                                    const reordered = [...teamSquad];
                                    const [moved] = reordered.splice(fromIdx, 1);
                                    reordered.splice(toIdx, 0, moved);
                                    const orderedIds = reordered.map(p => p._id);
                                    const orderMap = new Map(orderedIds.map((pid, idx) => [pid, idx]));
                                    const targetTeamId = selectedTeamForRoster._id || selectedTeamForRoster.id;

                                    setPlayers(prev => prev.map(p => (
                                        orderMap.has(p._id)
                                            ? { ...p, stats: { ...(p.stats || {}), teamOrder: orderMap.get(p._id) } }
                                            : p
                                    )));
                                    setTeams(prev => prev.map(t => (
                                        (t._id === targetTeamId || t.id === targetTeamId)
                                            ? { ...t, players: orderedIds }
                                            : t
                                    )));
                                    setSelectedTeamForRoster(prev => prev ? { ...prev, players: orderedIds } : prev);

                                    try {
                                        await axios.put(`/api/teams/${targetTeamId}/reorder`, { playerIds: orderedIds });
                                        toast.success('Team roster order saved!');
                                    } catch (err) {
                                        toast.error(err.response?.data?.message || 'Failed to save roster order');
                                        fetchPlayers();
                                        fetchTeams();
                                    }
                                };

                                return teamSquad.map((player, idx) => {
                                    const isCap = player.isCaptain || player.isDirectOwnerCaptain || String(player._id || '').startsWith('pl_cap_') || String(player._id || '').startsWith('owner_cap_');
                                    return (
                                    <div
                                        key={player._id || idx}
                                        draggable
                                        onDragStart={() => setDraggedRosterIdx(idx)}
                                        onDragOver={(e) => e.preventDefault()}
                                        onDrop={() => {
                                            if (draggedRosterIdx !== null && draggedRosterIdx !== idx) {
                                                handleReorderTeamRoster(draggedRosterIdx, idx);
                                            }
                                            setDraggedRosterIdx(null);
                                        }}
                                        onDragEnd={() => setDraggedRosterIdx(null)}
                                        className={`p-3 sm:p-3.5 bg-white border rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs transition-all cursor-grab active:cursor-grabbing ${draggedRosterIdx === idx ? 'border-blue-500 bg-blue-50/40 opacity-60' : 'border-slate-200/90 hover:border-blue-300'}`}
                                    >
                                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                            <GripVertical className="w-4 h-4 text-slate-400 shrink-0" />
                                            <div className="flex flex-col gap-0.5 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => handleReorderTeamRoster(idx, idx - 1)}
                                                    disabled={idx === 0}
                                                    className="p-0.5 rounded border border-slate-200 text-slate-500 hover:text-blue-700 disabled:opacity-30"
                                                    title="Move Up"
                                                >
                                                    <ArrowUp className="w-2.5 h-2.5" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleReorderTeamRoster(idx, idx + 1)}
                                                    disabled={idx === teamSquad.length - 1}
                                                    className="p-0.5 rounded border border-slate-200 text-slate-500 hover:text-blue-700 disabled:opacity-30"
                                                    title="Move Down"
                                                >
                                                    <ArrowDown className="w-2.5 h-2.5" />
                                                </button>
                                            </div>
                                            <div className="w-10 h-10 rounded-xl bg-slate-100 overflow-hidden shrink-0 border border-slate-200 flex items-center justify-center">
                                                <SafeImage
                                                    src={player.image}
                                                    alt={player.name}
                                                    previewable={true}
                                                    previewTitle={player.name}
                                                    className="w-full h-full object-cover"
                                                    fallback={<User className="w-5 h-5 text-slate-400" />}
                                                />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <h4 className="text-sm font-black text-slate-900 truncate">{player.name}</h4>
                                                <div className="text-xs text-slate-500 font-semibold mt-0.5 truncate">
                                                    {player.category} • {player.battingStyle || 'Right-Hand Bat'}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex items-center justify-between sm:justify-end gap-2.5 text-right flex-wrap pl-13 sm:pl-0 shrink-0">
                                            <div>
                                                <span className="text-[10px] font-bold text-slate-400 uppercase">Base Price</span>
                                                <div className="text-xs font-bold text-slate-600">{formatPrice(player.basePrice || 0)}</div>
                                            </div>
                                            <div className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl">
                                                <span className="text-[9px] font-black text-emerald-700 uppercase block">Sold Price</span>
                                                <div className="text-sm font-black text-emerald-700">{formatPrice(player.soldPrice || player.sold_price || player.currentBid || player.basePrice || 0)}</div>
                                            </div>
                                            {player.status === 'injured' ? (
                                                <span className="px-2.5 py-1.5 bg-rose-100 text-rose-800 border border-rose-300 rounded-xl text-xs font-black flex items-center gap-1">
                                                    <HeartPulse className="w-3.5 h-3.5 text-rose-600" /> Injured
                                                </span>
                                            ) : (
                                                <div className="flex items-center gap-1.5">
                                                    <button
                                                        onClick={() => {
                                                            setReplaceTeam(selectedTeamForRoster);
                                                            setReplacePlayer(player);
                                                            setShowReplaceModal(true);
                                                        }}
                                                        className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition-all cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                                                        title="Mark Injured & Substitute from Unsold Pool"
                                                    >
                                                        <HeartPulse className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                                        <span>Replace</span>
                                                    </button>
                                                    {!isCap && (
                                                        <button
                                                            onClick={() => handleReleasePlayerToPending(player, selectedTeamForRoster)}
                                                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition-all cursor-pointer active:scale-95 shadow-2xs whitespace-nowrap shrink-0"
                                                            title="Remove player from team and return to Unsold pool (No exchange needed)"
                                                        >
                                                            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                                            <span>To Unsold</span>
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                            {player.cricHeroesProfileUrl && (
                                                <a
                                                    href={player.cricHeroesProfileUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="p-2 text-blue-600 hover:bg-blue-50 rounded-xl text-xs font-bold"
                                                    title="View CricHeroes Profile"
                                                >
                                                    <ExternalLink className="w-4 h-4" />
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                    );
                                });
                            })()}
                        </div>

                        {/* Footer */}
                        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between rounded-b-3xl">
                            <span className="text-xs text-slate-500 font-semibold">
                                Total Acquired: {players.filter(p => p.soldToTeamId === selectedTeamForRoster._id || p.soldToTeamId === selectedTeamForRoster.id).length} players
                            </span>
                            <button
                                onClick={() => setSelectedTeamForRoster(null)}
                                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-extrabold transition-all"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {selectedTournament && (
                <>
                    <AddPlayerModal
                        isOpen={showPlayerModal}
                        onClose={() => { setEditPlayer(null); setShowPlayerModal(false); }}
                        tournamentId={selectedTournament._id}
                        tournament={selectedTournament}
                        onAdded={() => {
                            fetchPlayers();
                            fetchTeams();
                            fetchUsers();
                        }}
                        initialData={editPlayer}
                        isEdit={!!editPlayer}
                    />
                    <AddTeamModal
                        isOpen={showTeamModal}
                        onClose={() => { setEditTeam(null); setShowTeamModal(false); }}
                        tournamentId={selectedTournament._id}
                        tournament={selectedTournament}
                        onAdded={() => {
                            fetchTeams();
                            fetchPlayers();
                            fetchUsers();
                        }}
                        initialData={editTeam}
                        isEdit={!!editTeam}
                    />
                    <AddUserModal
                        isOpen={showUserModal}
                        onClose={() => { setEditUser(null); setShowUserModal(false); }}
                        tournamentId={selectedTournament._id}
                        onAdded={fetchUsers}
                        initialData={editUser}
                        isEdit={!!editUser}
                    />
                    <SlotManagerModal
                        isOpen={showSlotModal}
                        onClose={() => setShowSlotModal(false)}
                        tournament={selectedTournament}
                        tournamentId={selectedTournament._id}
                        tournamentName={selectedTournament?.name}
                        onUpdated={() => {
                            fetchPlayers();
                            fetchSlots();
                        }}
                    />
                </>
            )}

            {/* Sidebar (Desktop) */}
            <aside className="hidden md:flex w-72 bg-white border-r border-slate-200/90 flex-col shrink-0 shadow-xs">
                {/* Brand Header */}
                <div className="p-6 border-b border-slate-100 flex items-center gap-3">
                    <img src="/logo.png" alt="Dab Cric Auction" className="w-10 h-10 rounded-xl object-contain bg-white border border-slate-200 p-0.5 shadow-sm" />
                    <div>
                        <h2 className="text-base font-black text-slate-900 tracking-tight leading-tight">Dab Cric Auction</h2>
                        <span className="text-[10px] font-extrabold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full uppercase tracking-wider">
                            Executive Portal
                        </span>
                    </div>
                </div>

                {/* Primary Navigation */}
                <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
                    <button
                        onClick={() => { setActiveTab('tournaments'); }}
                        className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl font-extrabold text-xs transition-all ${
                            activeTab === 'tournaments' 
                                ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30' 
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                        }`}
                    >
                        <div className="flex items-center gap-3">
                            <Trophy className="w-4 h-4" />
                            <span>Tournaments Hub</span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            activeTab === 'tournaments' ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'
                        }`}>
                            {tournaments.length}
                        </span>
                    </button>

                    {/* Active Tournament Scoped Section */}
                    {selectedTournament && (
                        <div className="pt-4 mt-3 border-t border-slate-100">
                            <div className="px-3 pb-2 flex items-center justify-between">
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                    ACTIVE TOURNAMENT
                                </span>
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            </div>

                            <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-2xl mb-3 flex items-center gap-2.5">
                                {selectedTournament.logo ? (
                                    <div 
                                        className="w-9 h-9 rounded-xl bg-white border border-slate-200 overflow-hidden shrink-0 shadow-xs flex items-center justify-center p-0.5 cursor-pointer hover:ring-2 hover:ring-blue-400"
                                        title="Click to view logo"
                                    >
                                        <SafeImage
                                            src={selectedTournament.logo}
                                            alt={selectedTournament.name}
                                            previewable
                                            previewTitle={selectedTournament.name}
                                            className="w-full h-full object-contain rounded-lg"
                                            fallback={<Trophy className="w-4 h-4 text-slate-400" />}
                                        />
                                    </div>
                                ) : (
                                    <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white text-xs font-black shrink-0">
                                        {selectedTournament.name?.substring(0, 2).toUpperCase()}
                                    </div>
                                )}
                                <div className="min-w-0 flex-1">
                                    <h4 className="font-extrabold text-xs text-slate-900 truncate" title={selectedTournament.name}>
                                        {selectedTournament.name}
                                    </h4>
                                    <p className="text-[11px] text-slate-500 font-medium capitalize mt-0.5">
                                        {selectedTournament.status} • {selectedTournament.auctionType?.replace('_', ' ') || 'owner driven'}
                                    </p>
                                </div>
                            </div>

                            <div className="space-y-1">
                                <button
                                    onClick={() => { setActiveTab('teams'); fetchTeams(); }}
                                    className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl font-bold text-xs transition-all ${
                                        activeTab === 'teams' ? 'bg-blue-50 text-blue-800 border border-blue-200' : 'text-slate-600 hover:bg-slate-100/70'
                                    }`}
                                >
                                    <div className="flex items-center gap-2.5">
                                        <Shield className="w-4 h-4 text-blue-600" />
                                        <span>Teams Roster</span>
                                    </div>
                                    <span className="text-[10px] font-extrabold text-slate-400">({teams.length})</span>
                                </button>

                                <button
                                    onClick={() => { setActiveTab('players'); fetchPlayers(); }}
                                    className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl font-bold text-xs transition-all ${
                                        activeTab === 'players' ? 'bg-blue-50 text-blue-800 border border-blue-200' : 'text-slate-600 hover:bg-slate-100/70'
                                    }`}
                                >
                                    <div className="flex items-center gap-2.5">
                                        <Users className="w-4 h-4 text-blue-600" />
                                        <span>Players Pool</span>
                                    </div>
                                    <span className="text-[10px] font-extrabold text-slate-400">({allDisplayPlayers.length})</span>
                                </button>

                                <button
                                    onClick={() => { setActiveTab('transfers'); fetchTransfers(); }}
                                    className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl font-bold text-xs transition-all ${
                                        activeTab === 'transfers' ? 'bg-blue-50 text-blue-800 border border-blue-200' : 'text-slate-600 hover:bg-slate-100/70'
                                    }`}
                                >
                                    <div className="flex items-center gap-2.5">
                                        <ArrowLeftRight className="w-4 h-4 text-blue-600" />
                                        <span>Trades & Replacements</span>
                                    </div>
                                    <span className="text-[10px] font-extrabold text-slate-400">({transfers.length})</span>
                                </button>

                                <button
                                    onClick={() => { setActiveTab('slots'); fetchSlots(); }}
                                    className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl font-bold text-xs transition-all ${
                                        activeTab === 'slots' ? 'bg-purple-50 text-purple-800 border border-purple-200/80 shadow-xs' : 'text-purple-900 bg-purple-50/70 hover:bg-purple-100/80 border border-purple-200/70'
                                    }`}
                                >
                                    <div className="flex items-center gap-2.5">
                                        <Layers className="w-4 h-4 text-purple-600" />
                                        <span>Manage Slots / Sets</span>
                                    </div>
                                    <span className="text-[10px] font-extrabold text-slate-400">({slots.length})</span>
                                </button>

                                <button
                                    onClick={() => { setActiveTab('credentials'); fetchTeams(); fetchPlayers(); fetchUsers(); }}
                                    className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl font-bold text-xs transition-all ${
                                        activeTab === 'credentials' ? 'bg-amber-50 text-amber-800 border border-amber-200/80 shadow-xs' : 'text-amber-900 bg-amber-50/70 hover:bg-amber-100/80 border border-amber-200/70'
                                    }`}
                                >
                                    <div className="flex items-center gap-2.5">
                                        <Key className="w-4 h-4 text-amber-600" />
                                        <span>Manage Credentials</span>
                                    </div>
                                </button>

                                <button
                                    onClick={() => setActiveTab('analytics')}
                                    className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl font-bold text-xs transition-all ${
                                        activeTab === 'analytics' ? 'bg-cyan-50 text-cyan-800 border border-cyan-200/80 shadow-xs' : 'text-cyan-900 bg-cyan-50/70 hover:bg-cyan-100/80 border border-cyan-200/70'
                                    }`}
                                >
                                    <div className="flex items-center gap-2.5">
                                        <Activity className="w-4 h-4 text-cyan-600" />
                                        <span>Spectator Analytics</span>
                                    </div>
                                </button>

                                <button
                                    onClick={() => navigate(`/admin/console/${selectedTournament._id}`)}
                                    className="w-full flex items-center gap-2.5 px-4 py-2.5 rounded-xl font-bold text-xs transition-all text-emerald-900 bg-emerald-50/70 hover:bg-emerald-100/80 border border-emerald-200/70"
                                >
                                    <PlayCircle className="w-4 h-4 text-emerald-600" />
                                    <span>Open Auction Console</span>
                                </button>
                            </div>
                        </div>
                    )}
                </nav>

                {/* User Profile & Logout Footer */}
                <div className="p-3 border-t border-slate-100 space-y-1">
                    <button
                        onClick={() => navigate('/profile')}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-100 transition-all group text-left cursor-pointer"
                        title="Manage Profile & Security"
                    >
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-black text-xs shrink-0">
                                {(user?.name || user?.username || 'U').substring(0, 2).toUpperCase()}
                            </div>
                            <div className="truncate">
                                <p className="text-xs font-bold text-slate-800 truncate leading-tight">
                                    {user?.name || user?.username || 'Organizer'}
                                </p>
                                <p className="text-[10px] text-slate-400 font-medium truncate">
                                    {user?.organizationName || `@${user?.username || 'organizer'}`}
                                </p>
                            </div>
                        </div>
                        <Settings className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 shrink-0" />
                    </button>

                    <button 
                        onClick={handleLogout} 
                        className="w-full flex items-center gap-2.5 px-3 py-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all font-bold text-xs cursor-pointer"
                    >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                    </button>
                </div>
            </aside>

            {/* Main Content Area */}
            <main className="flex-1 overflow-y-auto h-screen bg-slate-50 flex flex-col">
                {/* Executive Topbar */}
                <header className="sticky top-0 z-10 bg-white/90 backdrop-blur-md border-b border-slate-200/90 px-4 py-3 md:px-8 md:py-4 flex justify-between items-center gap-2 shadow-2xs">
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] md:text-xs font-bold text-slate-400 uppercase tracking-widest truncate">
                                {activeTab === 'tournaments' ? 'Operations Overview' : selectedTournament?.name}
                            </span>
                            {selectedTournament && activeTab !== 'tournaments' && (
                                <span className="hidden sm:inline-block px-2 py-0.5 bg-blue-100/70 text-blue-800 text-[10px] font-extrabold rounded-md uppercase shrink-0">
                                    Per-Tournament Scoped
                                </span>
                            )}
                        </div>
                        <h1 className="text-base sm:text-xl font-black text-slate-900 tracking-tight truncate">
                            {activeTab === 'tournaments' ? 'Tournament Control Hub' :
                                activeTab === 'players' ? `Auction Players Pool (${allDisplayPlayers.length})` :
                                activeTab === 'transfers' ? `Trades & Replacements History (${transfers.length})` :
                                activeTab === 'slots' ? `Slots / Sets Manager (${slots.length})` :
                                activeTab === 'credentials' ? 'Credentials & Access Links' :
                                activeTab === 'analytics' ? 'Spectator Views & Device Analytics' :
                                    `Tournament Teams (${teams.length})`}
                        </h1>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                        <button
                            onClick={() => navigate('/profile')}
                            className="p-2 sm:px-3 sm:py-2 bg-slate-100 hover:bg-slate-200/80 text-slate-700 rounded-xl font-bold text-xs flex items-center gap-1.5 border border-slate-200 transition-all cursor-pointer"
                            title="Manage Profile & Security"
                        >
                            <User className="w-3.5 h-3.5 text-slate-500" />
                            <span className="hidden sm:inline">Profile</span>
                        </button>
                        <button
                            onClick={handleLogout}
                            className="lg:hidden p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl font-bold text-xs flex items-center gap-1.5 border border-rose-200 transition-all cursor-pointer"
                            title="Sign Out"
                        >
                            <LogOut className="w-3.5 h-3.5" />
                        </button>
                        {activeTab === 'tournaments' && (
                            <button 
                                onClick={() => { setEditTournament(null); setShowCreateModal(true); }} 
                                className="px-3 py-2 sm:px-4 sm:py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-extrabold text-[11px] sm:text-xs flex items-center gap-1.5 sm:gap-2 shadow-sm shadow-blue-600/30 transition-all cursor-pointer whitespace-nowrap"
                            >
                                <Plus className="w-4 h-4 shrink-0" />
                                <span className="sm:hidden">Create</span>
                                <span className="hidden sm:inline">Create Tournament</span>
                            </button>
                        )}
                        {activeTab === 'players' && selectedTournament && (
                            <button 
                                onClick={() => { setEditPlayer(null); setShowPlayerModal(true); }} 
                                className="px-3 py-2 md:px-4 md:py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-extrabold text-xs flex items-center gap-1.5 md:gap-2 shadow-sm shadow-blue-600/30 transition-all whitespace-nowrap shrink-0"
                            >
                                <Plus className="w-4 h-4 shrink-0" />
                                <span className="hidden sm:inline">Add Player to Tournament</span>
                                <span className="sm:hidden">Add Player</span>
                            </button>
                        )}
                        {activeTab === 'transfers' && selectedTournament && (
                            <button 
                                onClick={() => setShowTradeModal(true)} 
                                className="px-3 py-2 md:px-4 md:py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-extrabold text-xs flex items-center gap-1.5 md:gap-2 shadow-sm shadow-indigo-600/25 transition-all whitespace-nowrap shrink-0"
                            >
                                <ArrowLeftRight className="w-4 h-4 shrink-0" />
                                <span className="hidden sm:inline">Trade / Exchange</span>
                                <span className="sm:hidden">Trade</span>
                            </button>
                        )}
                        {activeTab === 'teams' && selectedTournament && (
                            <button 
                                onClick={() => { setEditTeam(null); setShowTeamModal(true); }} 
                                className="px-3 py-2 md:px-4 md:py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-extrabold text-xs flex items-center gap-1.5 md:gap-2 shadow-sm shadow-blue-600/30 transition-all whitespace-nowrap shrink-0"
                            >
                                <Plus className="w-4 h-4 shrink-0" />
                                <span className="hidden sm:inline">Register Team</span>
                                <span className="sm:hidden">Add Team</span>
                            </button>
                        )}
                    </div>
                </header>

                <div className="p-3 pb-36 md:p-8 md:pb-32 flex-1 max-w-7xl w-full mx-auto">
                    {/* Top KPI Metrics (when viewing tournaments) */}
                    {activeTab === 'tournaments' && (
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 md:gap-4 mb-4 md:mb-8">
                            <div className="bg-white border border-slate-200/90 rounded-xl md:rounded-2xl p-2.5 md:p-5 shadow-xs">
                                <div className="flex items-center justify-between mb-1 md:mb-3">
                                    <span className="text-slate-400 text-[9px] md:text-xs font-black uppercase tracking-wider">Tournaments</span>
                                    <span className="w-6 h-6 md:w-8 md:h-8 rounded-lg md:rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                                        <Trophy className="w-3 h-3 md:w-4 md:h-4" />
                                    </span>
                                </div>
                                <div className="text-lg md:text-3xl font-black text-slate-900 leading-tight">{tournaments.length}</div>
                                <p className="text-[9px] md:text-[11px] text-slate-500 font-semibold mt-0.5 md:mt-1">Organized events</p>
                            </div>

                            <div className="bg-white border border-slate-200/90 rounded-xl md:rounded-2xl p-2.5 md:p-5 shadow-xs">
                                <div className="flex items-center justify-between mb-1 md:mb-3">
                                    <span className="text-slate-400 text-[9px] md:text-xs font-black uppercase tracking-wider">Live</span>
                                    <span className="w-6 h-6 md:w-8 md:h-8 rounded-lg md:rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                                        <Radio className="w-3 h-3 md:w-4 md:h-4" />
                                    </span>
                                </div>
                                <div className="text-lg md:text-3xl font-black text-emerald-600 leading-tight">{liveCount}</div>
                                <p className="text-[9px] md:text-[11px] text-emerald-700 font-semibold mt-0.5 md:mt-1">Live rooms</p>
                            </div>

                            <div className="bg-white border border-slate-200/90 rounded-xl md:rounded-2xl p-2.5 md:p-5 shadow-xs">
                                <div className="flex items-center justify-between mb-1 md:mb-3">
                                    <span className="text-slate-400 text-[9px] md:text-xs font-black uppercase tracking-wider">Active Teams</span>
                                    <span className="w-6 h-6 md:w-8 md:h-8 rounded-lg md:rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                                        <Shield className="w-3 h-3 md:w-4 md:h-4" />
                                    </span>
                                </div>
                                <div className="text-lg md:text-3xl font-black text-slate-900 leading-tight">{teams.length}</div>
                                <p className="text-[9px] md:text-[11px] text-slate-500 font-semibold mt-0.5 md:mt-1">Active tourney</p>
                            </div>

                            <div className="bg-white border border-slate-200/90 rounded-xl md:rounded-2xl p-2.5 md:p-5 shadow-xs">
                                <div className="flex items-center justify-between mb-1 md:mb-3">
                                    <span className="text-slate-400 text-[9px] md:text-xs font-black uppercase tracking-wider">Players Pool</span>
                                    <span className="w-6 h-6 md:w-8 md:h-8 rounded-lg md:rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                                        <Users className="w-3 h-3 md:w-4 md:h-4" />
                                    </span>
                                </div>
                                <div className="text-lg md:text-3xl font-black text-slate-900 leading-tight">{allDisplayPlayers.length}</div>
                                <p className="text-[9px] md:text-[11px] text-slate-500 font-semibold mt-0.5 md:mt-1">With captains</p>
                            </div>
                        </div>
                    )}

                    {/* TOURNAMENTS GRID */}
                    {activeTab === 'tournaments' ? (
                        <div>
                            <div className="flex items-center justify-between mb-4">
                                <h2 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                                    All Tournaments ({tournaments.length})
                                </h2>
                                <span className="text-xs text-slate-500 font-medium">Click card to launch Action Hub</span>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                {tournaments.length > 0 ? tournaments.map((t) => {
                                    const isSelected = selectedTournament?._id === t._id;
                                    return (
                                        <div
                                            key={t._id}
                                            onClick={() => handleOpenHub(t)}
                                            className={`bg-white border rounded-2xl md:rounded-3xl p-3.5 md:p-6 shadow-sm hover:shadow-md transition-all cursor-pointer relative group flex flex-col justify-between ${
                                                isSelected ? 'border-blue-400 ring-2 ring-blue-500/10' : 'border-slate-200/90 hover:border-slate-300'
                                            }`}
                                        >
                                            <div>
                                                <div className="flex justify-between items-start gap-2 mb-2.5 md:mb-4">
                                                    <div className="flex gap-2.5 md:gap-3.5 items-center min-w-0 flex-1">
                                                        {t.logo ? (
                                                            <div 
                                                                className="w-10 h-10 md:w-12 md:h-12 rounded-xl md:rounded-2xl bg-white border border-slate-200 overflow-hidden shrink-0 shadow-xs flex items-center justify-center p-0.5 cursor-pointer hover:ring-2 hover:ring-blue-400 transition-all"
                                                                onClick={(e) => e.stopPropagation()}
                                                                title="Click to view tournament logo"
                                                            >
                                                                <SafeImage
                                                                    src={t.logo}
                                                                    alt={t.name}
                                                                    previewable
                                                                    previewTitle={t.name}
                                                                    className="w-full h-full object-contain rounded-xl"
                                                                    fallback={
                                                                        <div className="w-full h-full bg-gradient-to-tr from-blue-700 to-indigo-600 rounded-xl flex items-center justify-center text-white text-sm md:text-base font-black">
                                                                            {t.name.substring(0, 2).toUpperCase()}
                                                                        </div>
                                                                    }
                                                                />
                                                            </div>
                                                        ) : (
                                                            <div className="w-10 h-10 md:w-12 md:h-12 shrink-0 bg-gradient-to-tr from-blue-700 to-indigo-600 rounded-xl md:rounded-2xl flex items-center justify-center text-white text-sm md:text-base font-black shadow-xs">
                                                                {t.name.substring(0, 2).toUpperCase()}
                                                            </div>
                                                        )}
                                                        <div className="min-w-0 flex-1">
                                                            <h3 className="text-sm md:text-base font-black text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                                                                {t.name}
                                                            </h3>
                                                            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                                                <span className="text-[11px] md:text-xs text-slate-500 font-semibold capitalize">
                                                                    {t.auctionType?.replace('_', ' ') || 'owner driven'} • Squad: {t.squadSizeLimit || 25}
                                                                </span>
                                                                <span className={`text-[9px] font-black px-1.5 py-0.2 rounded border ${
                                                                    t.budgetScale === 'K_TO_L' 
                                                                        ? 'bg-purple-50 text-purple-700 border-purple-200' 
                                                                        : 'bg-blue-50 text-blue-700 border-blue-200'
                                                                }`}>
                                                                    {t.budgetScale === 'K_TO_L' ? 'K → L' : 'L → Cr'}
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setAnalyticsTournament(t);
                                                                    }}
                                                                    className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.2 rounded border bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border-slate-200 hover:border-blue-300 transition-colors cursor-pointer"
                                                                    title="Click to view Spectator Device & Location Analytics"
                                                                >
                                                                    <Eye className="w-2.5 h-2.5 text-slate-500" />
                                                                    {Number(t.viewsCount || 0).toLocaleString()} Views
                                                                </button>
                                                                <span className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.2 rounded border bg-emerald-50 text-emerald-700 border-emerald-200" title="Currently Watching Live">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                                                    {Number(t.liveViewers || 0)} Live
                                                                </span>
                                                                <span className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.2 rounded border bg-amber-50 text-amber-800 border-amber-200" title="Highest Concurrent Live Viewers">
                                                                    🏆 {Math.max(Number(t.peakLiveViewers || 0), Number(t.liveViewers || 0))} Peak
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-1 md:gap-2 shrink-0" onClick={e => e.stopPropagation()}>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => handleToggleTournamentStatus(e, t)}
                                                            className={`px-2.5 py-1 text-[10px] font-black uppercase rounded-full border transition-all ${
                                                                t.status === 'completed'
                                                                    ? 'bg-purple-100 text-purple-900 border-purple-300 hover:bg-slate-100 hover:text-slate-700'
                                                                    : (t.status === 'active' || t.status === 'live')
                                                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-purple-50 hover:text-purple-800 hover:border-purple-300' 
                                                                    : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300'
                                                            }`}
                                                            title="Click to toggle status: Active -> Completed -> Inactive"
                                                        >
                                                            {t.status === 'completed' ? '🏆 COMPLETED' : (t.status === 'active' || t.status === 'live') ? '● ACTIVE' : '○ INACTIVE'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleEditTournament(t);
                                                            }}
                                                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors"
                                                            title="Edit Tournament"
                                                        >
                                                            <Edit className="w-4 h-4" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleDelete('tournament', t._id, t.name);
                                                            }}
                                                            className="p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                                                            title="Delete Tournament Permanently"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                </div>

                                                {/* Links Box */}
                                                <div className="grid grid-cols-2 gap-1.5 md:gap-2 my-2.5 md:my-4 pt-2.5 md:pt-4 border-t border-slate-100">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => handleCopy(e, buildPublicAuctionShareMessage(t, `${import.meta.env.VITE_APP_URL || window.location.origin}/auction/${t._id}`), `pub_${t._id}`)}
                                                        className="p-2 md:p-3 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-200 border border-slate-200/80 rounded-xl text-left transition-colors"
                                                    >
                                                        <div className="flex items-center gap-1 text-[11px] md:text-xs font-bold text-slate-800 mb-0.5">
                                                            <Eye className="w-3 h-3 md:w-3.5 md:h-3.5 text-emerald-600 shrink-0" />
                                                            <span className="truncate">Live Stream</span>
                                                        </div>
                                                        <span className="text-[9px] md:text-[10px] text-slate-500 font-medium block truncate">
                                                            {copiedId === `pub_${t._id}` ? '✓ Copied Link' : 'Copy live stream URL'}
                                                        </span>
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={(e) => handleCopy(e, buildPlayerRegShareMessage(t, `${import.meta.env.VITE_APP_URL || window.location.origin}/register-player/${t._id}`), `reg_${t._id}`)}
                                                        className="p-2 md:p-3 bg-slate-50 hover:bg-purple-50 hover:border-purple-200 border border-slate-200/80 rounded-xl text-left transition-colors"
                                                    >
                                                        <div className="flex items-center gap-1 text-[11px] md:text-xs font-bold text-slate-800 mb-0.5">
                                                            <FileText className="w-3 h-3 md:w-3.5 md:h-3.5 text-purple-600 shrink-0" />
                                                            <span className="truncate">Self-Form</span>
                                                        </div>
                                                        <span className="text-[9px] md:text-[10px] text-slate-500 font-medium block truncate">
                                                            {copiedId === `reg_${t._id}` ? '✓ Copied Link' : 'Copy nomination URL'}
                                                        </span>
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Action Buttons Row */}
                                            <div className="grid grid-cols-4 md:flex md:flex-wrap items-center gap-1.5 md:gap-2 pt-2.5 md:pt-3 border-t border-slate-100" onClick={e => e.stopPropagation()}>
                                                <button
                                                    onClick={() => navigate(`/admin/console/${t._id}`)}
                                                    className="md:flex-1 py-2 md:py-2.5 px-1.5 md:px-3 bg-blue-600 hover:bg-blue-700 rounded-xl text-white font-extrabold text-[10px] md:text-xs shadow-sm shadow-blue-600/25 transition-all flex items-center justify-center gap-1 whitespace-nowrap"
                                                >
                                                    <PlayCircle className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" />
                                                    <span>Console</span>
                                                </button>
                                                <button
                                                    onClick={() => { setSelectedTournament(t); setActiveTab('slots'); fetchSlots(); }}
                                                    className="px-1.5 md:px-3 py-2 md:py-2.5 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-xl text-purple-900 font-extrabold text-[10px] md:text-xs transition-all flex items-center justify-center gap-1 whitespace-nowrap"
                                                    title="Manage Slots / Tiers for this tournament"
                                                >
                                                    <Layers className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                                    <span>Slots</span>
                                                </button>
                                                <button
                                                    onClick={() => { setSelectedTournament(t); setActiveTab('credentials'); fetchTeams(); fetchPlayers(); fetchUsers(); }}
                                                    className="px-1.5 md:px-3 py-2 md:py-2.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl text-amber-900 font-extrabold text-[10px] md:text-xs transition-all flex items-center justify-center gap-1 whitespace-nowrap"
                                                    title="Manage Auctioneer & Owner Credentials"
                                                >
                                                    <Key className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                                    <span className="md:hidden">Logins</span>
                                                    <span className="hidden md:inline">Credentials</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setAnalyticsTournament(t)}
                                                    className="px-1.5 md:px-3 py-2 md:py-2.5 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 rounded-xl text-cyan-900 font-extrabold text-[10px] md:text-xs transition-all flex items-center justify-center gap-1 whitespace-nowrap"
                                                    title="View Spectator Views, Devices & Locations"
                                                >
                                                    <Activity className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                                                    <span>Analytics</span>
                                                </button>
                                                <button
                                                    onClick={() => handleOpenHub(t)}
                                                    className="px-1.5 md:px-3 py-2 md:py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px] md:text-xs rounded-xl transition-all whitespace-nowrap text-center"
                                                >
                                                    <span className="md:hidden">Hub →</span>
                                                    <span className="hidden md:inline">Action Hub →</span>
                                                </button>
                                            </div>
                                        </div>
                                    );
                                }) : (
                                    <div className="col-span-full py-16 px-6 text-center text-slate-500 bg-white rounded-3xl border border-slate-200 border-dashed shadow-xs">
                                        <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4 shadow-xs">
                                            <Trophy className="w-8 h-8" />
                                        </div>
                                        <h3 className="text-lg font-black text-slate-900 mb-1">
                                            Welcome to your Dedicated Workspace!
                                        </h3>
                                        <p className="text-slate-500 text-xs max-w-md mx-auto mb-6">
                                            You haven't created any tournaments yet. As a tournament organizer, you have your own private workspace. Click below to create your first tournament.
                                        </p>
                                        <button 
                                            onClick={() => { setEditTournament(null); setShowCreateModal(true); }} 
                                            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-black text-xs inline-flex items-center gap-2 shadow-md shadow-blue-600/30 transition-all cursor-pointer"
                                        >
                                            <Plus className="w-4 h-4" /> Create Your First Tournament
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : activeTab === 'players' ? (
                        /* PLAYERS DIRECTORY - STRICTLY PER TOURNAMENT */
                        <div>
                            {/* Tournament Context Header */}
                            <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 md:p-4 mb-4 md:mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-3 md:gap-4">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 font-black shrink-0">
                                        <Users className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">TOURNAMENT SCOPE</span>
                                        <h3 className="text-sm font-black text-slate-900 truncate">{selectedTournament?.name}</h3>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 flex-wrap">
                                    <select
                                        className="w-full sm:w-auto bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
                                        value={selectedTournament?._id || ''}
                                        onChange={(e) => {
                                            const match = tournaments.find(t => t._id === e.target.value);
                                            if (match) setSelectedTournament(match);
                                        }}
                                    >
                                        {tournaments.map(t => (
                                            <option key={t._id} value={t._id}>{t.name}</option>
                                        ))}
                                    </select>
                                    <button
                                        onClick={() => setExportModalState({ open: true, type: 'players' })}
                                        className="flex-1 sm:flex-initial px-3 py-2 bg-gradient-to-r from-slate-900 to-indigo-900 hover:from-slate-800 hover:to-indigo-800 text-white rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer whitespace-nowrap"
                                        title="Open Interactive Export Center (Excel, PDF, CSV)"
                                    >
                                        <Download className="w-3.5 h-3.5 text-amber-300 shrink-0" /> Export Reports
                                    </button>
                                    <button
                                        onClick={() => { setActiveTab('slots'); fetchSlots(); }}
                                        className="flex-1 sm:flex-initial px-3 py-2 bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-900 rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap"
                                        title="Create Slots/Sets and shift players to auto-set base price"
                                    >
                                        <Layers className="w-3.5 h-3.5 text-purple-600 shrink-0" /> Manage Slots
                                    </button>
                                    <button
                                        onClick={() => setShowPlayerModal(true)}
                                        className="w-full sm:w-auto px-3.5 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm whitespace-nowrap"
                                    >
                                        <Plus className="w-3.5 h-3.5 shrink-0" /> Add Player
                                    </button>
                                </div>
                            </div>

                            {/* Search & Filter Bar for Players */}
                            <div className="bg-white border border-slate-200/90 rounded-2xl p-3 md:p-3.5 mb-5 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 md:gap-3">
                                <div className="relative flex-1 min-w-0 sm:min-w-[200px]">
                                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        placeholder="Search name, city, role, team..."
                                        value={playerSearchQuery}
                                        onChange={(e) => setPlayerSearchQuery(e.target.value)}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-8 py-2 text-xs font-bold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white"
                                    />
                                    {playerSearchQuery && (
                                        <button
                                            type="button"
                                            onClick={() => setPlayerSearchQuery('')}
                                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                            title="Clear search"
                                        >
                                            <X className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>

                                <div className="grid grid-cols-2 sm:flex items-center gap-2">
                                    <select
                                        value={playerRoleFilter}
                                        onChange={(e) => setPlayerRoleFilter(e.target.value)}
                                        className="w-full sm:w-auto bg-slate-50 border border-slate-200 rounded-xl px-2.5 sm:px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-blue-500"
                                    >
                                        <option value="ALL">All Roles</option>
                                        <option value="Batsman">Batsman</option>
                                        <option value="Bowler">Bowler</option>
                                        <option value="All-Rounder">All-Rounder</option>
                                        <option value="Wicket Keeper">Wicket Keeper</option>
                                    </select>

                                    <select
                                        value={playerStatusFilter === 'Available' ? 'Pending' : playerStatusFilter}
                                        onChange={(e) => setPlayerStatusFilter(e.target.value)}
                                        className="w-full sm:w-auto bg-slate-50 border border-slate-200 rounded-xl px-2.5 sm:px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-blue-500"
                                    >
                                        <option value="ALL">All ({allDisplayPlayers.length})</option>
                                        <option value="Pending">Pending ({pendingPlayersCount})</option>
                                        <option value="Sold">Sold ({soldPlayersCount})</option>
                                        <option value="Unsold">Unsold ({unsoldPlayersCount})</option>
                                        <option value="Injured">Injured ({injuredPlayersCount})</option>
                                    </select>

                                    <select
                                        value={playerSortBy}
                                        onChange={(e) => setPlayerSortBy(e.target.value)}
                                        className="col-span-2 sm:col-span-1 w-full sm:w-auto bg-slate-50 border border-slate-200 rounded-xl px-2.5 sm:px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-blue-500"
                                        title="Sort Players Pool"
                                    >
                                        <option value="default">Sort: Default Added</option>
                                        <option value="name_asc">Name: A → Z</option>
                                        <option value="name_desc">Name: Z → A</option>
                                        <option value="city_asc">City Wise: A → Z</option>
                                        <option value="city_desc">City Wise: Z → A</option>
                                    </select>
                                </div>

                                {/* Quick Pool Filter Pills */}
                                <div className="flex flex-wrap items-center gap-1.5 w-full pt-2 border-t border-slate-100">
                                    <button
                                        type="button"
                                        onClick={() => setPlayerStatusFilter('ALL')}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                            playerStatusFilter === 'ALL'
                                                ? 'bg-slate-900 text-white shadow-xs'
                                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                        }`}
                                    >
                                        All ({allDisplayPlayers.length})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPlayerStatusFilter('Pending')}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1 cursor-pointer ${
                                            playerStatusFilter === 'Pending' || playerStatusFilter === 'Available'
                                                ? 'bg-blue-600 text-white shadow-xs'
                                                : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'
                                        }`}
                                    >
                                        <Clock className="w-3.5 h-3.5" />
                                        Pending Pool ({pendingPlayersCount})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPlayerStatusFilter('Sold')}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                            playerStatusFilter === 'Sold'
                                                ? 'bg-emerald-600 text-white shadow-xs'
                                                : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
                                        }`}
                                    >
                                        Sold / Retained ({soldPlayersCount})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPlayerStatusFilter('Unsold')}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                            playerStatusFilter === 'Unsold'
                                                ? 'bg-rose-600 text-white shadow-xs'
                                                : 'bg-rose-50 text-rose-800 hover:bg-rose-100 border border-rose-200'
                                        }`}
                                    >
                                        Unsold Pool ({unsoldPlayersCount})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPlayerStatusFilter('Injured')}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1 cursor-pointer ${
                                            playerStatusFilter === 'Injured'
                                                ? 'bg-amber-600 text-white shadow-xs'
                                                : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                                        }`}
                                    >
                                        <HeartPulse className="w-3.5 h-3.5" />
                                        Injured ({injuredPlayersCount})
                                    </button>
                                </div>
                            </div>

                            {/* Player Cards (Including Retained Owner-Captains) */}
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {filteredDisplayPlayers.length > 0 ? filteredDisplayPlayers.map(p => {
                                    const isCap = p.isCaptain || p.isDirectOwnerCaptain;
                                    return (
                                        <div 
                                            key={p._id} 
                                            className={`p-4 rounded-2xl flex items-center gap-4 relative group shadow-xs transition-all ${
                                                isCap 
                                                    ? 'bg-amber-50/50 border-2 border-amber-300 shadow-amber-500/5' 
                                                    : 'bg-white border border-slate-200/90 hover:border-blue-300'
                                            }`}
                                        >
                                            <div className={`w-16 h-16 rounded-xl overflow-hidden shrink-0 border flex items-center justify-center ${
                                                isCap ? 'bg-amber-100 border-amber-300' : 'bg-slate-100 border-slate-200'
                                            }`}>
                                                <SafeImage
                                                    src={p.image}
                                                    className="w-full h-full object-cover"
                                                    alt={p.name}
                                                    previewable={true}
                                                    previewTitle={p.name}
                                                    fallback={isCap ? <Crown className="w-8 h-8 text-amber-600" /> : <User size={24} className="text-slate-400" />}
                                                />
                                            </div>
                                                    <div className="flex-1 pr-6">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <h3 className="font-black text-slate-900 text-sm">{p.name}</h3>
                                                            {isCap && (
                                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-200/80 text-amber-900 text-[9px] font-black rounded-md border border-amber-300">
                                                                    <Crown className="w-2.5 h-2.5 text-amber-700" /> OWNER & CAPTAIN
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="text-xs text-slate-500 font-bold mt-0.5">
                                                            {p.category} • {isCap ? `Fee: ${formatPrice(p.soldPrice || p.sold_price || p.basePrice)}` : p.status === 'sold' ? (
                                                                <span className="text-emerald-700 font-extrabold">
                                                                    Sold: {formatPrice(p.soldPrice || p.sold_price || p.currentBid || p.basePrice)} <span className="text-slate-400 font-semibold">(Base: {formatPrice(p.basePrice)})</span>
                                                                </span>
                                                            ) : `Base: ${formatPrice(p.basePrice)}`}
                                                        </div>
                                                        <div className="text-[11px] text-slate-400 font-medium mt-0.5">
                                                            {p.battingStyle || 'Right-Hand Bat'}{(p.city || p.stats?.city) ? ` • 📍 ${p.city || p.stats?.city}` : ''}{p.mobile ? ` • 📞 ${p.mobile}` : ''}
                                                        </div>
                                                        {p.stats && (
                                                            <div className="text-[10px] text-slate-500 font-bold mt-1 flex flex-wrap items-center gap-1.5">
                                                                <span>M: {p.stats.matches || 0}</span>
                                                                <span>•</span>
                                                                <span>R: {p.stats.runs || 0}</span>
                                                                <span>•</span>
                                                                <span>W: {p.stats.wickets || 0}</span>
                                                                <span>•</span>
                                                                <span className="text-blue-700 font-black">Econ: {p.stats.economy || p.economy || '-'}</span>
                                                            </div>
                                                        )}
                                                        
                                                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                                                            <span className={`text-[10px] px-2 py-0.5 rounded-full font-black uppercase ${
                                                                isCap 
                                                                    ? 'bg-amber-100 text-amber-900 border border-amber-300' 
                                                                    : p.status === 'sold' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' 
                                                                    : p.status === 'unsold' ? 'bg-slate-100 text-slate-800 border border-slate-300' 
                                                                    : p.status === 'injured' ? 'bg-rose-100 text-rose-900 border border-rose-300'
                                                                    : 'bg-slate-100 text-slate-600'
                                                            }`}>
                                                                {isCap 
                                                                    ? `🚫 DIRECT SQUAD (${formatPrice(p.soldPrice || p.sold_price || p.basePrice)})` 
                                                                    : p.status === 'sold'
                                                                    ? `SOLD • ${formatPrice(p.soldPrice || p.sold_price || p.currentBid || p.basePrice)}`
                                                                    : p.status === 'unsold'
                                                                    ? `UNSOLD`
                                                                    : p.status === 'injured'
                                                                    ? `🚑 INJURED`
                                                                    : `AVAILABLE • ${formatPrice(p.basePrice)}`}
                                                            </span>
                                                            {p.status === 'injured' && (
                                                                <button
                                                                    onClick={() => handleMoveInjuredToUnsold(p)}
                                                                    className="px-2.5 py-0.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-md text-[10px] font-black inline-flex items-center gap-1 transition-all"
                                                                    title="Move player from Injured to Unsold pool for re-auction"
                                                                >
                                                                    <ArrowRight className="w-2.5 h-2.5 text-amber-700" /> Move to Unsold
                                                                </button>
                                                            )}
                                                            {!isCap && p.status !== 'sold' && p.status !== 'injured' && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleOpenDirectSell(p)}
                                                                    className="px-2.5 py-0.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-md text-[10px] font-black inline-flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                                                                    title="Directly sell/assign this pending player to any team at an entered price"
                                                                >
                                                                    <Gavel className="w-2.5 h-2.5 text-emerald-700" /> Sell to Team
                                                                </button>
                                                            )}
                                                            {(p.soldToTeamName || (p.soldToTeamId && teams.find(t => t._id === p.soldToTeamId)?.name)) && (
                                                                <span className="text-[10px] font-extrabold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                                                                    {p.soldToTeamName || teams.find(t => t._id === p.soldToTeamId)?.name}
                                                                </span>
                                                            )}
                                                            {p.cricHeroesProfileUrl && (
                                                                <a 
                                                                    href={p.cricHeroesProfileUrl} 
                                                                    target="_blank" 
                                                                    rel="noopener noreferrer"
                                                                    className="text-[10px] text-blue-600 hover:underline font-bold"
                                                                >
                                                                    CricHeroes ↗
                                                                </a>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-1 absolute top-3 right-3">
                                                        <button
                                                            onClick={() => { setEditPlayer(p); setShowPlayerModal(true); }}
                                                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                                            title={isCap ? "Edit Captain Profile & Photo" : "Edit Player Details"}
                                                        >
                                                            <Edit className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDelete('player', p._id, p.name)}
                                                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                                            title={isCap ? "Remove Captain Profile" : "Delete Player"}
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        }) : (
                                            <div className="col-span-full py-16 text-center text-slate-500 bg-white border border-dashed border-slate-200 rounded-3xl">
                                                <Users className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                                                <p className="font-extrabold text-slate-700 text-sm">No players added for {selectedTournament?.name} yet.</p>
                                                <p className="text-xs text-slate-400 mt-1">Players can fill the self-registration form or admin can add manually.</p>
                                            </div>
                                        )}
                                    </div>
                        </div>
                    ) : activeTab === 'transfers' ? (
                        /* TRANSFERS & INJURY REPLACEMENTS LOG */
                        <div>
                            {/* Context Header */}
                            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 mb-6 flex flex-wrap items-center justify-between gap-4">
                                <div className="flex items-center gap-3">
                                    <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-700 font-black">
                                        <ArrowLeftRight className="w-4 h-4" />
                                    </div>
                                    <div>
                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">TOURNAMENT SCOPE</span>
                                        <h3 className="text-sm font-black text-slate-900">{selectedTournament?.name}</h3>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto">
                                    <select
                                        className="flex-1 sm:flex-initial bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 min-w-0"
                                        value={selectedTournament?._id || ''}
                                        onChange={(e) => {
                                            const match = tournaments.find(t => t._id === e.target.value);
                                            if (match) setSelectedTournament(match);
                                        }}
                                    >
                                        {tournaments.map(t => (
                                            <option key={t._id} value={t._id}>{t.name}</option>
                                        ))}
                                    </select>

                                    <button
                                        onClick={() => setShowTradeModal(true)}
                                        className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition-all whitespace-nowrap"
                                    >
                                        <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" /> Execute Trade
                                    </button>
                                </div>
                            </div>

                            {/* Metrics Row */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
                                <div className="p-4 bg-white border border-slate-200 rounded-2xl shadow-xs">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Total Events</span>
                                    <div className="text-2xl font-black text-slate-900 mt-1">{transfers.length}</div>
                                </div>
                                <div className="p-4 bg-white border border-slate-200 rounded-2xl shadow-xs">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Franchise Trades</span>
                                    <div className="text-2xl font-black text-indigo-600 mt-1">
                                        {transfers.filter(t => t.type === 'trade').length}
                                    </div>
                                </div>
                                <div className="p-4 bg-white border border-slate-200 rounded-2xl shadow-xs">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Injury Replacements</span>
                                    <div className="text-2xl font-black text-rose-600 mt-1">
                                        {transfers.filter(t => t.type === 'injury_replacement' || t.type === 'replacement').length}
                                    </div>
                                </div>
                                <div className="p-4 bg-white border border-slate-200 rounded-2xl shadow-xs">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Recovered to Unsold</span>
                                    <div className="text-2xl font-black text-amber-600 mt-1">
                                        {transfers.filter(t => t.type === 'injury_recovered').length}
                                    </div>
                                </div>
                            </div>

                            {/* Transfers Feed List */}
                            <div className="space-y-4">
                                {transfers.length > 0 ? transfers.map((tx) => {
                                    const isInjury = tx.type === 'injury_replacement' || tx.type === 'replacement';
                                    const isRecovery = tx.type === 'injury_recovered';
                                    const isTrade = tx.type === 'trade' || (!isInjury && !isRecovery && tx.teamAName);
                                    const formattedDate = (tx.timestamp || tx.createdAt) ? new Date(tx.timestamp || tx.createdAt).toLocaleString('en-IN', {
                                        day: 'numeric',
                                        month: 'short',
                                        year: 'numeric',
                                        hour: '2-digit',
                                        minute: '2-digit'
                                    }) : 'Recent';

                                    if (isInjury) {
                                        return (
                                            <div key={tx.id || tx._id} className="bg-white border border-rose-100 hover:border-rose-300 rounded-3xl p-5 shadow-xs transition-all">
                                                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-100">
                                                    <div className="flex items-center gap-2">
                                                        <span className="px-2.5 py-1 bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-black rounded-lg uppercase inline-flex items-center gap-1.5">
                                                            <HeartPulse className="w-3.5 h-3.5" /> Injury Replacement
                                                        </span>
                                                        <span className="text-xs font-black text-slate-800">
                                                            Team: {tx.teamName}
                                                        </span>
                                                    </div>
                                                    <span className="text-[11px] font-semibold text-slate-400">
                                                        {formattedDate}
                                                    </span>
                                                </div>

                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                                                    {/* Injured Out */}
                                                    <div className="p-4 bg-rose-50/50 border border-rose-200/70 rounded-2xl flex items-center justify-between">
                                                        <div>
                                                            <span className="text-[9px] font-black text-rose-700 uppercase tracking-wider block">Out (Injured)</span>
                                                            <h4 className="text-sm font-black text-slate-900 mt-0.5">{tx.injuredPlayerName}</h4>
                                                            <span className="text-xs text-rose-800 font-bold">
                                                                Refunded: ₹{tx.refundAmount || tx.injuredPlayerPrice || 0}{smallUnit}
                                                            </span>
                                                        </div>
                                                        <span className="px-2 py-1 bg-rose-200 text-rose-900 text-[10px] font-black rounded-md">
                                                            INJURED
                                                        </span>
                                                    </div>

                                                    {/* Replacement In */}
                                                    <div className="p-4 bg-emerald-50/50 border border-emerald-200/70 rounded-2xl flex items-center justify-between">
                                                        <div>
                                                            <span className="text-[9px] font-black text-emerald-700 uppercase tracking-wider block">In (Replacement)</span>
                                                            <h4 className="text-sm font-black text-slate-900 mt-0.5">{tx.replacementPlayerName}</h4>
                                                            <span className="text-xs text-emerald-800 font-bold">
                                                                Added At: ₹{tx.replacementFee || tx.replacementPlayerPrice || 0}{smallUnit}
                                                            </span>
                                                        </div>
                                                        <span className="px-2 py-1 bg-emerald-200 text-emerald-900 text-[10px] font-black rounded-md">
                                                            NEW SQUAD
                                                        </span>
                                                    </div>
                                                </div>

                                                {/* Purse adjustment footer note */}
                                                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 font-semibold">
                                                    <span>Financial Impact: Purse refunded ₹{tx.refundAmount || 0}{smallUnit}, fee ₹{tx.replacementFee || 0}{smallUnit} deducted</span>
                                                    <span className="font-extrabold text-slate-800">Team: {tx.teamName}</span>
                                                </div>
                                            </div>
                                        );
                                    }

                                    if (isRecovery) {
                                        return (
                                            <div key={tx.id || tx._id} className="bg-white border border-amber-200 hover:border-amber-300 rounded-3xl p-5 shadow-xs transition-all">
                                                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-100">
                                                    <div className="flex items-center gap-2">
                                                        <span className="px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-black rounded-lg uppercase inline-flex items-center gap-1.5">
                                                            <RotateCcw className="w-3.5 h-3.5 text-amber-600" /> Injury Recovered
                                                        </span>
                                                        <span className="text-xs font-black text-slate-800">
                                                            Moved to Unsold Pool
                                                        </span>
                                                    </div>
                                                    <span className="text-[11px] font-semibold text-slate-400">
                                                        {formattedDate}
                                                    </span>
                                                </div>

                                                <div className="p-4 bg-amber-50/50 border border-amber-200/70 rounded-2xl flex flex-wrap items-center justify-between gap-4">
                                                    <div className="flex items-center gap-3">
                                                        {tx.playerImage ? (
                                                            <img src={tx.playerImage} alt={tx.playerName} className="w-11 h-11 rounded-xl object-cover border border-amber-200 shadow-xs" />
                                                        ) : (
                                                            <div className="w-11 h-11 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center font-black text-amber-800 text-base">
                                                                {tx.playerName ? tx.playerName.charAt(0).toUpperCase() : 'P'}
                                                            </div>
                                                        )}
                                                        <div>
                                                            <span className="text-[9px] font-black text-amber-800 uppercase tracking-wider block">
                                                                {tx.playerCategory || 'Player'}
                                                            </span>
                                                            <h4 className="text-sm font-black text-slate-900 mt-0.5">{tx.playerName}</h4>
                                                            <span className="text-xs text-slate-600 font-bold">
                                                                Base Price: ₹{tx.playerBasePrice || 0}{smallUnit}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-2">
                                                        <span className="px-3 py-1.5 bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-black rounded-xl inline-flex items-center gap-1.5 shadow-xs">
                                                            <Check className="w-3.5 h-3.5" /> In Unsold Pool (Eligible for Re-Auction)
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-semibold">
                                                    <span>{tx.note || 'Player recovered from injury and moved back to Unsold pool for re-auction.'}</span>
                                                    <span className="font-extrabold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-lg border border-amber-100">Status: Active / Unsold</span>
                                                </div>
                                            </div>
                                        );
                                    }

                                    if (isTrade) {
                                        return (
                                        <div key={tx.id || tx._id} className="bg-white border border-indigo-100 hover:border-indigo-300 rounded-3xl p-5 shadow-xs transition-all">
                                            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-100">
                                                <div className="flex items-center gap-2">
                                                    <span className="px-2.5 py-1 bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-black rounded-lg uppercase inline-flex items-center gap-1.5">
                                                        <ArrowLeftRight className="w-3.5 h-3.5" /> Franchise Trade
                                                    </span>
                                                    <span className="text-xs font-black text-slate-800">
                                                        {tx.teamAName} ↔ {tx.teamBName}
                                                    </span>
                                                </div>
                                                <span className="text-[11px] font-semibold text-slate-400">
                                                    {formattedDate}
                                                </span>
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                {/* Team A Side */}
                                                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                                                    <div className="text-[10px] font-black text-blue-700 uppercase tracking-wider mb-1">{tx.teamAName}</div>
                                                    <div className="text-sm font-black text-slate-900">{tx.playerAName}</div>
                                                    <div className="text-xs font-bold text-slate-500 mt-0.5">Sold Price: ₹{tx.playerAPrice || 0}{smallUnit}</div>
                                                    <div className="mt-2 text-[11px] font-bold text-slate-600 bg-white p-2 rounded-xl border border-slate-200/80">
                                                        Transferred To: <span className="font-black text-indigo-700">{tx.teamBName}</span>
                                                    </div>
                                                </div>

                                                {/* Team B Side */}
                                                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                                                    <div className="text-[10px] font-black text-indigo-700 uppercase tracking-wider mb-1">{tx.teamBName}</div>
                                                    <div className="text-sm font-black text-slate-900">{tx.playerBName}</div>
                                                    <div className="text-xs font-bold text-slate-500 mt-0.5">Sold Price: ₹{tx.playerBPrice || 0}{smallUnit}</div>
                                                    <div className="mt-2 text-[11px] font-bold text-slate-600 bg-white p-2 rounded-xl border border-slate-200/80">
                                                        Transferred To: <span className="font-black text-blue-700">{tx.teamAName}</span>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Trade impact note */}
                                            {(() => {
                                                const diff = tx.priceDifference !== undefined
                                                    ? Math.abs(tx.priceDifference)
                                                    : Math.abs((Number(tx.playerAPrice) || 0) - (Number(tx.playerBPrice) || 0));
                                                const pA = Number(tx.playerAPrice) || 0;
                                                const pB = Number(tx.playerBPrice) || 0;
                                                const higherTeam = pA > pB ? tx.teamBName : tx.teamAName;
                                                const refundedTeam = pA > pB ? tx.teamAName : tx.teamBName;
                                                return (
                                                    <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="font-black text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg">
                                                                Price Differential: <strong className="text-blue-700 font-black">₹{diff}{smallUnit}</strong>
                                                            </span>
                                                            {diff > 0 && (
                                                                <span className="text-[11px] text-slate-600 font-bold">
                                                                    ({refundedTeam} <span className="text-emerald-700">+₹{diff}{smallUnit} refunded</span> • {higherTeam} <span className="text-rose-700">-₹{diff}{smallUnit} deducted</span>)
                                                                </span>
                                                            )}
                                                        </div>
                                                        <span className="font-extrabold text-emerald-700">
                                                            ✓ Team purses successfully re-balanced
                                                        </span>
                                                    </div>
                                                );
                                            })()}
                                        </div>
                                    );
                                }

                                return null;
                            }) : (
                                    <div className="py-16 text-center text-slate-500 bg-white border border-dashed border-slate-200 rounded-3xl">
                                        <ArrowLeftRight className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                                        <p className="font-extrabold text-slate-700 text-sm">No trades or player replacements recorded yet.</p>
                                        <p className="text-xs text-slate-400 mt-1">
                                            Post-auction trades between teams or injury substitutions from the unsold pool will appear in this timeline.
                                        </p>
                                        <button
                                            onClick={() => setShowTradeModal(true)}
                                            className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
                                        >
                                            <ArrowLeftRight className="w-3.5 h-3.5" /> Start First Player Trade
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : activeTab === 'slots' && selectedTournament ? (
                        <SlotManagerModal
                            embedded={true}
                            isOpen={true}
                            onClose={() => setActiveTab('teams')}
                            tournament={selectedTournament}
                            tournamentId={selectedTournament._id}
                            tournamentName={selectedTournament.name}
                            onUpdated={() => {
                                fetchPlayers();
                                fetchSlots();
                            }}
                        />
                    ) : activeTab === 'credentials' && selectedTournament ? (
                        <ManageCredentialsModal
                            embedded={true}
                            isOpen={true}
                            onClose={() => setActiveTab('teams')}
                            onUpdated={() => {
                                fetchTeams();
                                fetchPlayers();
                                fetchUsers();
                            }}
                            tournament={selectedTournament}
                            tournaments={tournaments}
                            onSelectTournament={(t) => {
                                setSelectedTournament(t);
                                setHubTournament(t);
                            }}
                            teams={teams}
                            players={allDisplayPlayers}
                        />
                    ) : activeTab === 'analytics' && selectedTournament ? (
                        <SpectatorAnalyticsModal
                            embedded={true}
                            tournamentId={selectedTournament._id}
                            tournamentName={selectedTournament.name}
                            tournaments={tournaments}
                            onSelectTournament={(t) => {
                                setSelectedTournament(t);
                                setHubTournament(t);
                            }}
                        />
                    ) : (
                        /* TEAMS DIRECTORY & ROSTER - STRICTLY PER TOURNAMENT */
                        <div>
                            {/* Tournament Context Header with CSV Export */}
                            <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 md:p-4 mb-4 md:mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-3 md:gap-4">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 font-black shrink-0">
                                        <Shield className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">TOURNAMENT SCOPE</span>
                                        <h3 className="text-sm font-black text-slate-900 truncate">{selectedTournament?.name}</h3>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 flex-wrap">
                                    <select
                                        className="w-full sm:w-auto bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
                                        value={selectedTournament?._id || ''}
                                        onChange={(e) => {
                                            const match = tournaments.find(t => t._id === e.target.value);
                                            if (match) setSelectedTournament(match);
                                        }}
                                    >
                                        {tournaments.map(t => (
                                            <option key={t._id} value={t._id}>{t.name}</option>
                                        ))}
                                    </select>

                                    <button
                                        onClick={() => setExportModalState({ open: true, type: 'summary' })}
                                        className="flex-1 sm:flex-initial px-3 py-2 bg-gradient-to-r from-slate-900 to-indigo-900 hover:from-slate-800 hover:to-indigo-800 text-white rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer whitespace-nowrap"
                                        title="Open Interactive Export Center (Summary / Teams Excel, PDF, CSV)"
                                    >
                                        <Download className="w-3.5 h-3.5 text-amber-300 shrink-0" /> Export Reports
                                    </button>

                                    <button
                                        onClick={() => setShowTradeModal(true)}
                                        className="flex-1 sm:flex-initial px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition-all whitespace-nowrap"
                                        title="Trade / Exchange Players Between Franchises"
                                    >
                                        <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" /> Trade Players
                                    </button>

                                    <button
                                        onClick={() => setShowTeamModal(true)}
                                        className="w-full sm:w-auto px-3.5 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm whitespace-nowrap"
                                    >
                                        <Plus className="w-3.5 h-3.5 shrink-0" /> Add Team
                                    </button>
                                </div>
                            </div>

                            {/* Team Cards Grid */}
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                {teams.length > 0 ? teams.map(team => {
                                    const teamAcquired = players.filter(p => (p.soldToTeamId === team._id || p.soldToTeamId === team.id) && !p.isCaptain && !String(p._id || '').startsWith('pl_cap_'));
                                    const remainingPurse = Math.max(0, (team.budget || 100) - (team.spent || 0)).toFixed(2);
                                    const squadCount = teamAcquired.length + (team.isOwnerCaptain ? 1 : 0);
                                    const ownerUser = users.find(u => ((u.teamId?._id || u.teamId) === (team._id || team.id)) && u.role === 'team_owner');
                                    const resolvedCapName = team.captainName || ownerUser?.captainName || ownerUser?.name || ownerUser?.username;

                                    return (
                                        <div 
                                            key={team._id} 
                                            onClick={() => setSelectedTeamForRoster(team)}
                                            className="bg-white border border-slate-200/90 hover:border-blue-400 hover:shadow-md p-5 rounded-3xl relative shadow-xs transition-all flex flex-col justify-between cursor-pointer group"
                                        >
                                            <div>
                                                <div className="flex justify-between items-start mb-2">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-700 to-indigo-600 text-white flex items-center justify-center font-black text-sm shrink-0 shadow-2xs overflow-hidden border border-slate-100">
                                                            <SafeImage
                                                                src={team.logo}
                                                                alt={team.name}
                                                                className="w-full h-full object-contain bg-white p-1"
                                                                fallback={team.shortName || team.name?.substring(0, 3).toUpperCase()}
                                                                previewable={true}
                                                                previewTitle={team.name}
                                                            />
                                                        </div>
                                                        <div>
                                                            <h3 className="text-base font-black text-slate-900 group-hover:text-blue-600 transition-colors">
                                                                {team.name}
                                                            </h3>
                                                            <div className="flex items-center gap-1.5 mt-0.5">
                                                                <span className="px-2 py-0.5 bg-blue-50 text-blue-800 text-[10px] font-black rounded-md uppercase tracking-wider">
                                                                    Code: {team.shortName}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-1">
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setEditTeam(team);
                                                                setShowTeamModal(true);
                                                            }}
                                                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                                            title="Edit Team & Captain"
                                                        >
                                                            <Edit className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleDelete('team', team._id);
                                                            }}
                                                            className="p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                                            title="Delete Team"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                </div>

                                                {/* Prominent Captain Name Banner */}
                                                {team.isOwnerCaptain && (
                                                    <div className="mt-2.5 px-3 py-2 bg-amber-50/90 border border-amber-200 rounded-2xl flex items-center justify-between">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <SafeImage
                                                                src={team.captainPhoto || ownerUser?.captainPhoto}
                                                                alt="Captain"
                                                                className="w-6 h-6 rounded-full object-cover border border-amber-300 shrink-0"
                                                                fallback={<Crown className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                                                            />
                                                            <span className="text-[11px] font-bold text-amber-700 shrink-0">Captain:</span>
                                                            <span className="text-xs font-black text-amber-950 truncate">{resolvedCapName || 'Captain'}</span>
                                                        </div>
                                                        <span className="text-[10px] font-black text-amber-800 bg-amber-200/60 px-2 py-0.5 rounded-md shrink-0">
                                                            {formatPrice(team.captainPrice || 0)} Retained
                                                        </span>
                                                    </div>
                                                )}

                                                {/* 3-Column Financial & Squad Grid */}
                                                <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
                                                    <div className="p-2.5 bg-slate-50 rounded-2xl">
                                                        <span className="text-[10px] font-bold text-slate-400 uppercase">Budget</span>
                                                        <p className="font-black text-xs text-slate-900 mt-0.5">₹{team.budget || 100} {largeUnit}</p>
                                                    </div>
                                                    <div className="p-2.5 bg-slate-50 rounded-2xl">
                                                        <span className="text-[10px] font-bold text-slate-400 uppercase">Spent</span>
                                                        <p className="font-black text-xs text-rose-600 mt-0.5">₹{team.spent || 0} {largeUnit}</p>
                                                    </div>
                                                    <div className="p-2.5 bg-emerald-50/70 border border-emerald-100 rounded-2xl">
                                                        <span className="text-[10px] font-bold text-emerald-600 uppercase">Remaining</span>
                                                        <p className="font-black text-xs text-emerald-700 mt-0.5">₹{remainingPurse} {largeUnit}</p>
                                                    </div>
                                                </div>

                                                {/* Squad size & Owner Captain note */}
                                                <div className="mt-3 px-3 py-2 bg-slate-50/70 rounded-xl flex items-center justify-between text-xs">
                                                    <span className="text-slate-500 font-semibold">Squad Players:</span>
                                                    <span className="font-black text-slate-800">
                                                        {squadCount} / {selectedTournament?.squadSizeLimit || 25}
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Card Action Row */}
                                            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                                                <span className="text-xs font-black text-blue-600 group-hover:text-blue-700 flex items-center gap-1">
                                                    View Squad & Sold Prices →
                                                </span>
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleOpenCredentials(selectedTournament);
                                                    }}
                                                    className="text-[11px] font-bold text-slate-500 hover:text-slate-800"
                                                >
                                                    Manage Login
                                                </button>
                                            </div>
                                        </div>
                                    );
                                }) : (
                                    <div className="col-span-full py-16 text-center text-slate-500 bg-white border border-dashed border-slate-200 rounded-3xl">
                                        <Shield className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                                        <p className="font-extrabold text-slate-700 text-sm">No teams registered for {selectedTournament?.name} yet.</p>
                                        <p className="text-xs text-slate-400 mt-1">Register teams so owners can participate in live bidding.</p>
                                    </div>
                                )}
                            </div>

                            {/* PENDING PLAYERS SECTION */}
                            <div className="mt-10 pt-8 border-t border-slate-200/80">
                                <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                                                Pending Players Pool ({pendingPlayersCount})
                                            </h3>
                                            <span className="px-2.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-black rounded-full inline-flex items-center gap-1">
                                                <Clock className="w-3 h-3 text-blue-600" /> Awaiting Auction
                                            </span>
                                        </div>
                                        <p className="text-xs text-slate-500 font-semibold mt-0.5">
                                            Registered players waiting for live bidding or direct team allocation.
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setPlayerStatusFilter('Pending');
                                                window.scrollTo({ top: 350, behavior: 'smooth' });
                                            }}
                                            className="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer"
                                        >
                                            View in Filtered Directory ↗
                                        </button>
                                    </div>
                                </div>

                                {pendingPlayersCount > 0 ? (
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                        {allDisplayPlayers
                                            .filter(p => !p.isCaptain && !p.isDirectOwnerCaptain && p.status !== 'sold' && p.status !== 'unsold' && p.status !== 'injured')
                                            .map(p => (
                                                <div key={p._id} className="bg-white border border-blue-100 p-3.5 rounded-2xl flex items-center justify-between shadow-2xs hover:border-blue-300 transition-all">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 overflow-hidden shrink-0 flex items-center justify-center">
                                                            <SafeImage
                                                                src={p.image}
                                                                alt={p.name}
                                                                previewable={true}
                                                                previewTitle={p.name}
                                                                className="w-full h-full object-cover"
                                                                fallback={<User className="w-4 h-4 text-blue-400" />}
                                                            />
                                                        </div>
                                                        <div>
                                                            <h4 className="text-xs font-black text-slate-900">{p.name}</h4>
                                                            <div className="text-[11px] text-slate-500 font-semibold mt-0.5">
                                                                {p.category} • Base: ₹{p.basePrice || 0}{smallUnit}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="px-2 py-0.5 bg-blue-50 text-blue-700 text-[10px] font-black rounded-md border border-blue-200 uppercase">
                                                            Pending
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleOpenDirectSell(p)}
                                                            className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-[10px] font-black inline-flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                                                            title="Directly sell pending player to any team"
                                                        >
                                                            <Gavel className="w-3 h-3 text-emerald-700" /> Sell to Team
                                                        </button>
                                                    </div>
                                                </div>
                                            ))}
                                    </div>
                                ) : (
                                    <div className="py-8 bg-white border border-slate-200 border-dashed rounded-2xl text-center text-slate-400">
                                        <p className="text-xs font-bold text-slate-600">No pending players waiting in this tournament.</p>
                                    </div>
                                )}
                            </div>

                            {/* UNSOLD PLAYERS SECTION */}
                            <div className="mt-10 pt-8 border-t border-slate-200/80">
                                <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                                                Unsold Players Pool ({players.filter(p => p.status === 'unsold').length})
                                            </h3>
                                            <span className="px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-black rounded-full">
                                                Eligible for Re-Auction
                                            </span>
                                        </div>
                                        <p className="text-xs text-slate-500 font-semibold mt-0.5">
                                            Players who did not receive bids during initial auction rounds.
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={() => handleExportCSV(selectedTournament._id)}
                                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all"
                                        >
                                            <FileText className="w-3.5 h-3.5 text-slate-500" /> Export CSV
                                        </button>
                                        <button
                                            onClick={() => navigate(`/admin/console/${selectedTournament._id}`)}
                                            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
                                        >
                                            <PlayCircle className="w-3.5 h-3.5" /> Open Console to Re-Auction
                                        </button>
                                    </div>
                                </div>

                                {players.filter(p => p.status === 'unsold').length > 0 ? (
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                        {players.filter(p => p.status === 'unsold').map(p => (
                                            <div key={p._id} className="bg-white border border-rose-100 p-3.5 rounded-2xl flex items-center justify-between shadow-2xs hover:border-rose-300 transition-all">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 overflow-hidden shrink-0 flex items-center justify-center">
                                                        <SafeImage
                                                            src={p.image}
                                                            alt={p.name}
                                                            previewable={true}
                                                            previewTitle={p.name}
                                                            className="w-full h-full object-cover"
                                                            fallback={<User className="w-4 h-4 text-rose-400" />}
                                                        />
                                                    </div>
                                                    <div>
                                                        <h4 className="text-xs font-black text-slate-900">{p.name}</h4>
                                                        <div className="text-[11px] text-slate-500 font-semibold mt-0.5">
                                                            {p.category} • Base: ₹{p.basePrice || 0}{smallUnit}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <span className="px-2 py-0.5 bg-rose-50 text-rose-700 text-[10px] font-black rounded-md border border-rose-200 uppercase">
                                                        Unsold
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenDirectSell(p)}
                                                        className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-[10px] font-black inline-flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                                                        title="Directly sell unsold player to any team"
                                                    >
                                                        <Gavel className="w-3 h-3 text-emerald-700" /> Sell to Team
                                                    </button>
                                                    {p.cricHeroesProfileUrl && (
                                                        <a
                                                            href={p.cricHeroesProfileUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="text-blue-600 hover:underline text-[10px] font-bold"
                                                        >
                                                            CricHeroes ↗
                                                        </a>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="py-8 bg-white border border-slate-200 border-dashed rounded-2xl text-center text-slate-400">
                                        <p className="text-xs font-bold text-slate-600">No unsold players currently in this tournament.</p>
                                    </div>
                                )}
                            </div>

                            {/* INJURED PLAYERS SECTION */}
                            <div className="mt-10 pt-8 border-t border-slate-200/80">
                                <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                                                Injured Players Pool ({players.filter(p => p.status === 'injured').length})
                                            </h3>
                                            <span className="px-2.5 py-0.5 bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-black rounded-full inline-flex items-center gap-1">
                                                <HeartPulse className="w-3 h-3 text-rose-600" /> Out of Squad
                                            </span>
                                        </div>
                                        <p className="text-xs text-slate-500 font-semibold mt-0.5">
                                            Players substituted due to injury. If fit again, they can be shifted back to the Unsold pool for re-auction.
                                        </p>
                                    </div>
                                </div>

                                {players.filter(p => p.status === 'injured').length > 0 ? (
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                        {players.filter(p => p.status === 'injured').map(p => (
                                            <div key={p._id} className="bg-white border border-rose-200 p-4 rounded-2xl flex items-center justify-between shadow-2xs hover:border-rose-400 transition-all">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 overflow-hidden shrink-0 flex items-center justify-center">
                                                        <SafeImage
                                                            src={p.image}
                                                            alt={p.name}
                                                            previewable={true}
                                                            previewTitle={p.name}
                                                            className="w-full h-full object-cover"
                                                            fallback={<HeartPulse className="w-5 h-5 text-rose-400" />}
                                                        />
                                                    </div>
                                                    <div>
                                                        <div className="flex items-center gap-1.5">
                                                            <h4 className="text-xs font-black text-slate-900">{p.name}</h4>
                                                            <span className="px-1.5 py-0.2 bg-rose-100 text-rose-800 text-[9px] font-black rounded">
                                                                INJURED
                                                            </span>
                                                        </div>
                                                        <div className="text-[11px] text-slate-500 font-semibold mt-0.5">
                                                            {p.category} • Base: ₹{p.basePrice || 0}{smallUnit}
                                                        </div>
                                                    </div>
                                                </div>

                                                <button
                                                    onClick={() => handleMoveInjuredToUnsold(p)}
                                                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black inline-flex items-center gap-1.5 shadow-xs transition-all"
                                                    title="Move to Unsold Pool for Re-Auction"
                                                >
                                                    <ArrowRight className="w-3.5 h-3.5" />
                                                    <span>Move to Unsold</span>
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="py-6 bg-slate-50 border border-slate-200 border-dashed rounded-2xl text-center text-slate-400">
                                        <p className="text-xs font-bold text-slate-500">No injured players in this tournament.</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </main>

            {/* Injury Replacement Modal */}
            <ReplaceInjuredModal
                isOpen={showReplaceModal}
                onClose={() => {
                    setShowReplaceModal(false);
                    setReplacePlayer(null);
                    setReplaceTeam(null);
                }}
                tournament={selectedTournament}
                team={replaceTeam}
                preSelectedPlayer={replacePlayer}
                players={players}
                onReplaced={() => {
                    fetchPlayers();
                    fetchTeams();
                    fetchTransfers();
                    setSelectedTeamForRoster(null);
                }}
            />

            {/* Franchise Player Trade / Exchange Modal */}
            <TradePlayersModal
                isOpen={showTradeModal}
                onClose={() => setShowTradeModal(false)}
                tournament={selectedTournament}
                teams={teams}
                players={players}
                onTraded={() => {
                    fetchPlayers();
                    fetchTeams();
                    fetchTransfers();
                }}
            />

            {/* Interactive Export Center Modal */}
            <ExportReportModal
                isOpen={exportModalState.open}
                onClose={() => setExportModalState(prev => ({ ...prev, open: false }))}
                initialType={exportModalState.type}
                tournament={selectedTournament}
                teams={teams}
                players={players}
                onLoadContext={loadExportContext}
            />

            {/* Direct Sell Player to Team Modal */}
            {showDirectSellModal && directSellPlayer && (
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
                                    <p className="text-[11px] text-emerald-100 font-semibold">Assign pending player with custom price</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => { setShowDirectSellModal(false); setDirectSellPlayer(null); }}
                                className="p-1 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors"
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
                                        src={directSellPlayer.image}
                                        alt={directSellPlayer.name}
                                        previewable={true}
                                        previewTitle={directSellPlayer.name}
                                        className="w-full h-full object-cover"
                                        fallback={<User className="w-6 h-6 text-slate-400" />}
                                    />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h4 className="font-black text-slate-900 text-sm truncate">{directSellPlayer.name}</h4>
                                    <div className="text-xs text-slate-500 font-bold mt-0.5">
                                        {directSellPlayer.category} • Base: <span className="text-blue-700 font-black">{formatPrice(directSellPlayer.basePrice || 0)}</span>
                                    </div>
                                    <div className="text-[11px] text-slate-400 font-medium">
                                        {directSellPlayer.battingStyle || 'Right-Hand Bat'}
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
                                    {teams.map(t => {
                                        const remaining = ((Number(t.budget) || 100) - (Number(t.spent) || 0)).toFixed(2);
                                        const maxLimit = selectedTournament?.squadSizeLimit || 25;
                                        const teamIdVal = t._id || t.id;
                                        const tPlayers = players.filter(p => p.soldToTeamId === teamIdVal);
                                        const hasCap = t.isOwnerCaptain && !tPlayers.some(p => p.isCaptain || String(p._id || '').startsWith('pl_cap_') || String(p._id || '').startsWith('owner_cap_'));
                                        const squadCount = tPlayers.length + (hasCap ? 1 : 0);
                                        return (
                                            <option key={t._id} value={t._id}>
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
                                    onClick={() => { setShowDirectSellModal(false); setDirectSellPlayer(null); }}
                                    className="px-4 py-2 text-xs font-extrabold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmittingDirectSell || !directSellTeamId}
                                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black rounded-xl shadow-md shadow-emerald-600/20 transition-all flex items-center gap-1.5 cursor-pointer"
                                >
                                    <Check className="w-3.5 h-3.5" />
                                    {isSubmittingDirectSell ? 'Assigning...' : 'Confirm Sale'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Mobile More Sheet */}
            {showMobileMore && (
                <div
                    className="md:hidden fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end"
                    onClick={() => setShowMobileMore(false)}
                >
                    <div
                        className="w-full bg-white rounded-t-3xl border-t border-slate-200 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-2.5 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between mb-2">
                            <div>
                                <div className="text-xs font-black text-slate-900 uppercase tracking-wider">Quick Actions</div>
                                {selectedTournament && (
                                    <div className="text-[11px] font-bold text-slate-500">{selectedTournament.name}</div>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowMobileMore(false)}
                                className="p-1.5 rounded-xl bg-slate-100 text-slate-600"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {selectedTournament && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => { setActiveTab('transfers'); fetchTransfers(); setShowMobileMore(false); }}
                                    className="w-full flex items-center justify-between px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-extrabold text-slate-800"
                                >
                                    <span className="flex items-center gap-2.5"><ArrowLeftRight className="w-4 h-4 text-blue-600" /> Trades & Replacements</span>
                                    <span className="text-slate-400">({transfers.length})</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => { setActiveTab('credentials'); fetchTeams(); fetchPlayers(); fetchUsers(); setShowMobileMore(false); }}
                                    className="w-full flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-extrabold text-amber-900"
                                >
                                    <Key className="w-4 h-4 text-amber-600" /> Manage Credentials
                                </button>
                                <button
                                    type="button"
                                    onClick={() => { setShowMobileMore(false); navigate(`/admin/console/${selectedTournament._id}`); }}
                                    className="w-full flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-900"
                                >
                                    <PlayCircle className="w-4 h-4 text-emerald-600" /> Open Auction Console
                                </button>
                            </>
                        )}

                        <button
                            type="button"
                            onClick={() => { setShowMobileMore(false); handleLogout(); }}
                            className="w-full flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-extrabold text-rose-700"
                        >
                            <LogOut className="w-4 h-4" /> Sign Out
                        </button>
                    </div>
                </div>
            )}

            {/* Mobile App-Like Bottom Navigation Bar (Hub, Teams, Players, Trades, Slots, Logins, Analytics) */}
            <nav className="md:hidden fixed bottom-[48px] left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-1.5 py-1.5 shadow-[0_-4px_20px_rgba(15,23,42,0.06)]">
                <div className="grid grid-cols-7 gap-0.5 max-w-lg mx-auto">
                    <button
                        type="button"
                        onClick={() => setActiveTab('tournaments')}
                        className={`flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all ${
                            activeTab === 'tournaments' ? 'text-blue-600 bg-blue-50/80' : 'text-slate-500'
                        }`}
                    >
                        <Trophy className="w-4 h-4 shrink-0" />
                        <span className="text-[9.5px] font-extrabold mt-0.5 truncate max-w-full">Hub</span>
                    </button>

                    <button
                        type="button"
                        disabled={!selectedTournament}
                        onClick={() => { setActiveTab('teams'); fetchTeams(); }}
                        className={`flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all disabled:opacity-40 ${
                            activeTab === 'teams' ? 'text-blue-600 bg-blue-50/80' : 'text-slate-500'
                        }`}
                    >
                        <Shield className="w-4 h-4 shrink-0" />
                        <span className="text-[9.5px] font-extrabold mt-0.5 truncate max-w-full">Teams</span>
                    </button>

                    <button
                        type="button"
                        disabled={!selectedTournament}
                        onClick={() => { setActiveTab('players'); fetchPlayers(); }}
                        className={`flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all disabled:opacity-40 ${
                            activeTab === 'players' ? 'text-blue-600 bg-blue-50/80' : 'text-slate-500'
                        }`}
                    >
                        <Users className="w-4 h-4 shrink-0" />
                        <span className="text-[9.5px] font-extrabold mt-0.5 truncate max-w-full">Players</span>
                    </button>

                    <button
                        type="button"
                        disabled={!selectedTournament}
                        onClick={() => { setActiveTab('transfers'); fetchTransfers(); }}
                        className={`flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all disabled:opacity-40 ${
                            activeTab === 'transfers' ? 'text-indigo-600 bg-indigo-50/80' : 'text-slate-500'
                        }`}
                    >
                        <ArrowLeftRight className="w-4 h-4 shrink-0" />
                        <span className="text-[9.5px] font-extrabold mt-0.5 truncate max-w-full">Trades</span>
                    </button>

                    <button
                        type="button"
                        disabled={!selectedTournament}
                        onClick={() => { setActiveTab('slots'); fetchSlots(); }}
                        className={`flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all disabled:opacity-40 ${
                            activeTab === 'slots' ? 'text-purple-600 bg-purple-50/80' : 'text-slate-500'
                        }`}
                    >
                        <Layers className="w-4 h-4 shrink-0" />
                        <span className="text-[9.5px] font-extrabold mt-0.5 truncate max-w-full">Slots</span>
                    </button>

                    <button
                        type="button"
                        disabled={!selectedTournament}
                        onClick={() => { setActiveTab('credentials'); fetchTeams(); fetchPlayers(); fetchUsers(); }}
                        className={`flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all disabled:opacity-40 ${
                            activeTab === 'credentials' ? 'text-amber-600 bg-amber-50/80' : 'text-slate-500'
                        }`}
                    >
                        <Key className="w-4 h-4 shrink-0" />
                        <span className="text-[9.5px] font-extrabold mt-0.5 truncate max-w-full">Logins</span>
                    </button>

                    <button
                        type="button"
                        disabled={!selectedTournament}
                        onClick={() => setActiveTab('analytics')}
                        className={`flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all disabled:opacity-40 ${
                            activeTab === 'analytics' ? 'text-cyan-600 bg-cyan-50/80' : 'text-slate-500'
                        }`}
                    >
                        <Activity className="w-4 h-4 shrink-0" />
                        <span className="text-[9.5px] font-extrabold mt-0.5 truncate max-w-full">Stats</span>
                    </button>
                </div>
            </nav>
            <SuperAdminMobileSwitcher active="admin" tournamentId={selectedTournament?._id || ''} className="md:hidden" />
            {analyticsTournament && (
                <SpectatorAnalyticsModal
                    tournamentId={analyticsTournament._id}
                    tournamentName={analyticsTournament.name}
                    onClose={() => setAnalyticsTournament(null)}
                />
            )}
        </div>
    );
};

export default SuperAdminDashboard;
