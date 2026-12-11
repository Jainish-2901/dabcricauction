import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { X, Gavel, Trophy, Users, Hash, Loader2, Shield } from 'lucide-react';
import SafeImage from './SafeImage';
import { getBudgetUnits } from '../utils/currency';

/**
 * Modal displaying Top Competing Teams (Team-wise Highest Bid) for a sold/unsold player,
 * including each team's rank, highest bid amount, and exact bid number (#) in the player's bidding sequence.
 */
const PlayerBidHistoryModal = ({ player, tournamentId, tournament, teams = [], onClose }) => {
    const [bids, setBids] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const { formatPrice } = getBudgetUnits(tournament);
    const playerId = player?._id || player?.id;

    useEffect(() => {
        if (!playerId || !tournamentId) return;
        let cancelled = false;
        setLoading(true);
        setError('');

        axios
            .get(`/api/tournaments/${tournamentId}/bids?playerId=${playerId}`)
            .then((res) => {
                if (cancelled) return;
                setBids(Array.isArray(res.data) ? res.data : []);
            })
            .catch((err) => {
                if (cancelled) return;
                console.error('Failed to fetch player bid history:', err);
                setError('Unable to load bid history.');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [playerId, tournamentId]);

    useEffect(() => {
        if (!player) return;
        const handleKey = (e) => {
            if (e.key === 'Escape') onClose?.();
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [player, onClose]);

    const { leaderboard, totalBids } = useMemo(() => {
        if (!Array.isArray(bids) || bids.length === 0) {
            return { leaderboard: [], totalBids: 0 };
        }

        // Sort chronologically first so legacy bids without bidNumber still get an accurate sequential #
        const chronological = [...bids].sort(
            (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
        );

        let maxTotalBids = bids.length;
        const perTeamBest = new Map();

        chronological.forEach((b, idx) => {
            const tId = String(b.teamId || '');
            if (!tId) return;

            const bidNum = Number(b.bidNumber) > 0 ? Number(b.bidNumber) : idx + 1;
            const bTotal = Number(b.totalBids) > 0 ? Number(b.totalBids) : 0;
            if (bTotal > maxTotalBids) maxTotalBids = bTotal;
            if (bidNum > maxTotalBids) maxTotalBids = bidNum;

            const amt = Number(b.bidAmount) || 0;
            const existing = perTeamBest.get(tId);
            if (
                !existing ||
                amt > existing.bidAmount ||
                (amt === existing.bidAmount && bidNum > existing.bidNumber)
            ) {
                const matchedTeam = (teams || []).find((t) => String(t._id || t.id) === tId);
                perTeamBest.set(tId, {
                    teamId: tId,
                    teamName: matchedTeam?.name || b.teamName || 'Unknown Team',
                    teamShortName:
                        matchedTeam?.shortName ||
                        b.teamShortName ||
                        (matchedTeam?.name || b.teamName || 'TM').slice(0, 3).toUpperCase(),
                    teamLogo: matchedTeam?.logo || b.teamLogo || '',
                    bidAmount: amt,
                    bidNumber: bidNum,
                    createdAt: b.createdAt
                });
            }
        });

        const sorted = Array.from(perTeamBest.values()).sort((a, b) => {
            if (b.bidAmount !== a.bidAmount) return b.bidAmount - a.bidAmount;
            return b.bidNumber - a.bidNumber;
        });

        return { leaderboard: sorted, totalBids: maxTotalBids };
    }, [bids, teams]);

    if (!player) return null;

    const soldTeamId = player.soldToTeamId || player.currentLeadTeamId;
    const soldTeam = (teams || []).find((t) => String(t._id || t.id) === String(soldTeamId));
    const finalPrice = Number(player.soldPrice || player.sold_price || player.currentBid || 0);
    const isSold = player.status === 'sold';

    return (
        <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 animate-fade-in"
            onClick={onClose}
        >
            <div
                className="relative w-full max-w-lg rounded-2xl border border-white/15 bg-slate-900 text-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-start justify-between gap-3 p-4 sm:p-5 border-b border-white/10 bg-gradient-to-r from-slate-900 via-slate-800/80 to-slate-900">
                    <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-14 h-14 rounded-xl overflow-hidden bg-slate-800 border border-white/15 shrink-0 flex items-center justify-center">
                            {player.image ? (
                                <SafeImage
                                    src={player.image}
                                    alt={player.name}
                                    className="w-full h-full object-cover"
                                />
                            ) : (
                                <span className="text-lg font-black text-slate-400">
                                    {(player.name || 'P').charAt(0).toUpperCase()}
                                </span>
                            )}
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-base sm:text-lg font-black text-white truncate">
                                    {player.name}
                                </h3>
                                <span
                                    className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                                        isSold
                                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                    }`}
                                >
                                    {isSold ? 'Sold' : 'Unsold'}
                                </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-0.5 truncate">
                                {[player.category, player.battingStyle, player.city].filter(Boolean).join(' • ') || 'Player'}
                            </p>
                            {isSold && (
                                <div className="flex items-center gap-1.5 mt-1 text-xs font-bold text-amber-300">
                                    <Trophy className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                        {formatPrice(finalPrice)}
                                        {soldTeam ? ` → ${soldTeam.name}` : ''}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                        aria-label="Close bid history"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Stats Strip */}
                <div className="grid grid-cols-3 divide-x divide-white/10 border-b border-white/10 bg-slate-950/50 text-center">
                    <div className="py-2.5 px-2">
                        <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Total Bids</div>
                        <div className="text-sm sm:text-base font-black text-white mt-0.5">{totalBids}</div>
                    </div>
                    <div className="py-2.5 px-2">
                        <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Competing Teams</div>
                        <div className="text-sm sm:text-base font-black text-sky-400 mt-0.5">{leaderboard.length}</div>
                    </div>
                    <div className="py-2.5 px-2">
                        <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Highest Bid</div>
                        <div className="text-sm sm:text-base font-black text-amber-400 mt-0.5">
                            {leaderboard[0] ? formatPrice(leaderboard[0].bidAmount) : isSold ? formatPrice(finalPrice) : '—'}
                        </div>
                    </div>
                </div>

                {/* Body: Top Competing Teams */}
                <div className="p-4 sm:p-5 overflow-y-auto space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-300">
                            <Gavel className="w-4 h-4 text-amber-400" />
                            <span>Top Competing Teams (Highest Bid)</span>
                        </div>
                        {totalBids > 0 && (
                            <span className="text-[11px] text-slate-400 font-semibold">
                                Out of {totalBids} total {totalBids === 1 ? 'bid' : 'bids'}
                            </span>
                        )}
                    </div>

                    {loading ? (
                        <div className="flex flex-col items-center justify-center py-10 text-slate-400 gap-2">
                            <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                            <span className="text-xs font-semibold">Loading bid history...</span>
                        </div>
                    ) : error ? (
                        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center text-xs text-rose-300 font-semibold">
                            {error}
                        </div>
                    ) : leaderboard.length === 0 ? (
                        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 text-center space-y-1">
                            <Users className="w-7 h-7 text-slate-500 mx-auto" />
                            <p className="text-sm font-bold text-slate-300">No bidding history recorded</p>
                            <p className="text-xs text-slate-500">
                                {isSold
                                    ? 'This player may have been assigned via Direct Sell or before bid tracking.'
                                    : 'No team placed a bid on this player.'}
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {leaderboard.map((entry, idx) => {
                                const isWinner =
                                    isSold &&
                                    (String(entry.teamId) === String(soldTeamId) ||
                                        (idx === 0 && !soldTeamId));
                                return (
                                    <div
                                        key={entry.teamId}
                                        className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                                            isWinner
                                                ? 'border-amber-400/40 bg-amber-500/10'
                                                : 'border-white/10 bg-white/[0.03]'
                                        }`}
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            {/* Rank */}
                                            <div
                                                className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                                                    isWinner
                                                        ? 'bg-amber-400 text-slate-950'
                                                        : idx === 1
                                                        ? 'bg-slate-300/20 text-slate-200 border border-slate-300/30'
                                                        : 'bg-slate-800 text-slate-400 border border-white/10'
                                                }`}
                                            >
                                                {idx + 1}
                                            </div>

                                            {/* Team Logo */}
                                            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                                                {entry.teamLogo ? (
                                                    <SafeImage
                                                        src={entry.teamLogo}
                                                        alt={entry.teamName}
                                                        className="w-full h-full object-cover"
                                                    />
                                                ) : (
                                                    <Shield className="w-4 h-4 text-slate-400" />
                                                )}
                                            </div>

                                            {/* Team Info & Bid # */}
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="text-sm font-bold text-white truncate">
                                                        {entry.teamName}
                                                    </span>
                                                    <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-white/10 text-slate-300">
                                                        {entry.teamShortName}
                                                    </span>
                                                    {isWinner && (
                                                        <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                                            Winner
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-1 text-[11px] text-slate-400 mt-0.5">
                                                    <Hash className="w-3 h-3 text-sky-400 shrink-0" />
                                                    <span>
                                                        Bid <strong className="text-sky-300">#{entry.bidNumber}</strong>
                                                        {totalBids > 0 ? ` of ${totalBids}` : ''}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Highest Bid Amount */}
                                        <div className="text-right shrink-0">
                                            <div
                                                className={`text-sm sm:text-base font-black ${
                                                    isWinner ? 'text-amber-300' : 'text-white'
                                                }`}
                                            >
                                                {formatPrice(entry.bidAmount)}
                                            </div>
                                            <div className="text-[10px] text-slate-400 font-semibold">
                                                Highest Bid
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default PlayerBidHistoryModal;
