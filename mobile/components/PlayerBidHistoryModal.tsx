import React, { useEffect, useMemo, useState } from 'react';
import {
    Modal,
    View,
    Text,
    TouchableOpacity,
    ScrollView,
    ActivityIndicator,
    StyleSheet
} from 'react-native';
import { X, Gavel, Trophy, Users, Hash, Shield } from 'lucide-react-native';
import { apiFetch } from '../lib/api';
import { useAppTheme } from '../lib/theme';
import { getBudgetUnits } from '../lib/currency';
import SafeImage from './SafeImage';

interface PlayerBidHistoryModalProps {
    visible: boolean;
    player: any | null;
    tournamentId: string;
    tournament?: any;
    teams?: any[];
    onClose: () => void;
}

/**
 * Native modal showing Top Competing Teams (Team-wise Highest Bid) for a sold/unsold player,
 * including each team's rank, highest bid amount, and exact bid number (#) in the player's bidding sequence.
 */
export default function PlayerBidHistoryModal({
    visible,
    player,
    tournamentId,
    tournament,
    teams = [],
    onClose
}: PlayerBidHistoryModalProps) {
    const { isDark } = useAppTheme();
    const [bids, setBids] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const { formatPrice } = getBudgetUnits(tournament);
    const playerId = player?._id || player?.id;

    useEffect(() => {
        if (!visible || !playerId || !tournamentId) return;
        let cancelled = false;
        setLoading(true);
        setError('');

        apiFetch(`/api/tournaments/${tournamentId}/bids?playerId=${playerId}`)
            .then((data) => {
                if (cancelled) return;
                setBids(Array.isArray(data) ? data : []);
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
    }, [visible, playerId, tournamentId]);

    const { leaderboard, totalBids } = useMemo(() => {
        if (!Array.isArray(bids) || bids.length === 0) {
            return { leaderboard: [], totalBids: 0 };
        }

        const chronological = [...bids].sort(
            (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
        );

        let maxTotalBids = bids.length;
        const perTeamBest = new Map<string, any>();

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

    const bgCard = isDark ? '#0f172a' : '#ffffff';
    const bgSubtle = isDark ? '#020617' : '#f8fafc';
    const borderCol = isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0';
    const textPrimary = isDark ? '#f8fafc' : '#0f172a';
    const textMuted = isDark ? '#94a3b8' : '#64748b';

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onClose}
        >
            <View style={styles.backdrop}>
                <View style={[styles.card, { backgroundColor: bgCard, borderColor: borderCol }]}>
                    {/* Header */}
                    <View style={[styles.header, { borderBottomColor: borderCol }]}>
                        <View style={styles.headerLeft}>
                            <View style={[styles.avatarBox, { borderColor: borderCol, backgroundColor: bgSubtle }]}>
                                {player.image ? (
                                    <SafeImage uri={player.image} style={styles.avatarImg} />
                                ) : (
                                    <Text style={[styles.avatarFallback, { color: textMuted }]}>
                                        {(player.name || 'P').charAt(0).toUpperCase()}
                                    </Text>
                                )}
                            </View>
                            <View style={styles.headerMeta}>
                                <View style={styles.nameRow}>
                                    <Text style={[styles.playerName, { color: textPrimary }]} numberOfLines={1}>
                                        {player.name}
                                    </Text>
                                    <View
                                        style={[
                                            styles.statusBadge,
                                            isSold ? styles.soldBadge : styles.unsoldBadge
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.statusText,
                                                { color: isSold ? '#34d399' : '#fb7185' }
                                            ]}
                                        >
                                            {isSold ? 'SOLD' : 'UNSOLD'}
                                        </Text>
                                    </View>
                                </View>
                                <Text style={[styles.subMeta, { color: textMuted }]} numberOfLines={1}>
                                    {[player.category, player.battingStyle, player.city].filter(Boolean).join(' • ') || 'Player'}
                                </Text>
                                {isSold && (
                                    <View style={styles.soldRow}>
                                        <Trophy size={13} color="#fbbf24" />
                                        <Text style={styles.soldSummary} numberOfLines={1}>
                                            {formatPrice(finalPrice)}
                                            {soldTeam ? ` → ${soldTeam.name}` : ''}
                                        </Text>
                                    </View>
                                )}
                            </View>
                        </View>

                        <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                            <X size={20} color={textMuted} />
                        </TouchableOpacity>
                    </View>

                    {/* Stats Strip */}
                    <View style={[styles.statsStrip, { backgroundColor: bgSubtle, borderBottomColor: borderCol }]}>
                        <View style={styles.statCell}>
                            <Text style={[styles.statLabel, { color: textMuted }]}>TOTAL BIDS</Text>
                            <Text style={[styles.statValue, { color: textPrimary }]}>{totalBids}</Text>
                        </View>
                        <View style={[styles.statCell, styles.statDivider, { borderColor: borderCol }]}>
                            <Text style={[styles.statLabel, { color: textMuted }]}>TEAMS</Text>
                            <Text style={[styles.statValue, { color: '#38bdf8' }]}>{leaderboard.length}</Text>
                        </View>
                        <View style={styles.statCell}>
                            <Text style={[styles.statLabel, { color: textMuted }]}>HIGHEST BID</Text>
                            <Text style={[styles.statValue, { color: '#fbbf24' }]}>
                                {leaderboard[0] ? formatPrice(leaderboard[0].bidAmount) : isSold ? formatPrice(finalPrice) : '—'}
                            </Text>
                        </View>
                    </View>

                    {/* Leaderboard */}
                    <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
                        <View style={styles.sectionHeader}>
                            <View style={styles.sectionTitleRow}>
                                <Gavel size={15} color="#fbbf24" />
                                <Text style={[styles.sectionTitle, { color: textPrimary }]}>
                                    TOP COMPETING TEAMS (HIGHEST BID)
                                </Text>
                            </View>
                            {totalBids > 0 && (
                                <Text style={[styles.totalHint, { color: textMuted }]}>
                                    Out of {totalBids} {totalBids === 1 ? 'bid' : 'bids'}
                                </Text>
                            )}
                        </View>

                        {loading ? (
                            <View style={styles.centerBox}>
                                <ActivityIndicator size="small" color="#fbbf24" />
                                <Text style={[styles.centerText, { color: textMuted }]}>Loading bid history...</Text>
                            </View>
                        ) : error ? (
                            <View style={[styles.emptyBox, { borderColor: 'rgba(244,63,94,0.35)' }]}>
                                <Text style={{ color: '#fb7185', fontWeight: '700', fontSize: 13 }}>{error}</Text>
                            </View>
                        ) : leaderboard.length === 0 ? (
                            <View style={[styles.emptyBox, { borderColor: borderCol, backgroundColor: bgSubtle }]}>
                                <Users size={26} color={textMuted} />
                                <Text style={[styles.emptyTitle, { color: textPrimary }]}>No bidding history recorded</Text>
                                <Text style={[styles.emptySub, { color: textMuted }]}>
                                    {isSold
                                        ? 'This player may have been assigned via Direct Sell or before bid tracking.'
                                        : 'No team placed a bid on this player.'}
                                </Text>
                            </View>
                        ) : (
                            leaderboard.map((entry, idx) => {
                                const isWinner =
                                    isSold &&
                                    (String(entry.teamId) === String(soldTeamId) ||
                                        (idx === 0 && !soldTeamId));
                                return (
                                    <View
                                        key={entry.teamId}
                                        style={[
                                            styles.rowCard,
                                            {
                                                borderColor: isWinner ? 'rgba(251,191,36,0.45)' : borderCol,
                                                backgroundColor: isWinner
                                                    ? isDark
                                                        ? 'rgba(245,158,11,0.12)'
                                                        : '#fffbeb'
                                                    : bgSubtle
                                            }
                                        ]}
                                    >
                                        <View style={styles.rowLeft}>
                                            <View
                                                style={[
                                                    styles.rankBox,
                                                    {
                                                        backgroundColor: isWinner
                                                            ? '#fbbf24'
                                                            : isDark
                                                            ? '#1e293b'
                                                            : '#e2e8f0'
                                                    }
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        styles.rankText,
                                                        { color: isWinner ? '#0f172a' : textPrimary }
                                                    ]}
                                                >
                                                    {idx + 1}
                                                </Text>
                                            </View>

                                            <View style={[styles.teamLogoBox, { borderColor: borderCol }]}>
                                                {entry.teamLogo ? (
                                                    <SafeImage uri={entry.teamLogo} style={styles.teamLogoImg} />
                                                ) : (
                                                    <Shield size={16} color={textMuted} />
                                                )}
                                            </View>

                                            <View style={styles.teamInfo}>
                                                <View style={styles.teamNameRow}>
                                                    <Text style={[styles.teamName, { color: textPrimary }]} numberOfLines={1}>
                                                        {entry.teamName}
                                                    </Text>
                                                    <View style={styles.shortBadge}>
                                                        <Text style={[styles.shortText, { color: textMuted }]}>
                                                            {entry.teamShortName}
                                                        </Text>
                                                    </View>
                                                    {isWinner && (
                                                        <View style={styles.winnerBadge}>
                                                            <Text style={styles.winnerText}>WINNER</Text>
                                                        </View>
                                                    )}
                                                </View>
                                                <View style={styles.bidNumRow}>
                                                    <Hash size={12} color="#38bdf8" />
                                                    <Text style={[styles.bidNumText, { color: textMuted }]}>
                                                        Bid <Text style={styles.bidNumHighlight}>#{entry.bidNumber}</Text>
                                                        {totalBids > 0 ? ` of ${totalBids}` : ''}
                                                    </Text>
                                                </View>
                                            </View>
                                        </View>

                                        <View style={styles.rowRight}>
                                            <Text style={[styles.bidAmt, { color: isWinner ? '#f59e0b' : textPrimary }]}>
                                                {formatPrice(entry.bidAmount)}
                                            </Text>
                                            <Text style={[styles.bidAmtSub, { color: textMuted }]}>Highest Bid</Text>
                                        </View>
                                    </View>
                                );
                            })
                        )}
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.75)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 16
    },
    card: {
        width: '100%',
        maxWidth: 480,
        maxHeight: '85%',
        borderRadius: 18,
        borderWidth: 1,
        overflow: 'hidden'
    },
    header: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        padding: 16,
        borderBottomWidth: 1,
        gap: 10
    },
    headerLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        flex: 1
    },
    avatarBox: {
        width: 52,
        height: 52,
        borderRadius: 12,
        borderWidth: 1,
        overflow: 'hidden',
        justifyContent: 'center',
        alignItems: 'center'
    },
    avatarImg: {
        width: '100%',
        height: '100%'
    },
    avatarFallback: {
        fontSize: 18,
        fontWeight: '900'
    },
    headerMeta: {
        flex: 1
    },
    nameRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        flexWrap: 'wrap'
    },
    playerName: {
        fontSize: 16,
        fontWeight: '900',
        flexShrink: 1
    },
    statusBadge: {
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 999
    },
    soldBadge: {
        backgroundColor: 'rgba(16,185,129,0.18)'
    },
    unsoldBadge: {
        backgroundColor: 'rgba(244,63,94,0.18)'
    },
    statusText: {
        fontSize: 10,
        fontWeight: '900'
    },
    subMeta: {
        fontSize: 12,
        marginTop: 2
    },
    soldRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        marginTop: 4
    },
    soldSummary: {
        fontSize: 12,
        fontWeight: '800',
        color: '#f59e0b',
        flexShrink: 1
    },
    closeBtn: {
        padding: 4
    },
    statsStrip: {
        flexDirection: 'row',
        borderBottomWidth: 1
    },
    statCell: {
        flex: 1,
        paddingVertical: 10,
        alignItems: 'center'
    },
    statDivider: {
        borderLeftWidth: 1,
        borderRightWidth: 1
    },
    statLabel: {
        fontSize: 10,
        fontWeight: '800',
        letterSpacing: 0.5
    },
    statValue: {
        fontSize: 15,
        fontWeight: '900',
        marginTop: 2
    },
    body: {
        flexGrow: 0
    },
    bodyContent: {
        padding: 16,
        gap: 10
    },
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 4
    },
    sectionTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6
    },
    sectionTitle: {
        fontSize: 11,
        fontWeight: '900',
        letterSpacing: 0.6
    },
    totalHint: {
        fontSize: 11,
        fontWeight: '600'
    },
    centerBox: {
        paddingVertical: 28,
        alignItems: 'center',
        gap: 8
    },
    centerText: {
        fontSize: 12,
        fontWeight: '600'
    },
    emptyBox: {
        borderWidth: 1,
        borderRadius: 14,
        padding: 20,
        alignItems: 'center',
        gap: 6
    },
    emptyTitle: {
        fontSize: 14,
        fontWeight: '800',
        marginTop: 4
    },
    emptySub: {
        fontSize: 12,
        textAlign: 'center'
    },
    rowCard: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 11,
        borderRadius: 13,
        borderWidth: 1,
        gap: 10
    },
    rowLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        flex: 1
    },
    rankBox: {
        width: 26,
        height: 26,
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center'
    },
    rankText: {
        fontSize: 12,
        fontWeight: '900'
    },
    teamLogoBox: {
        width: 34,
        height: 34,
        borderRadius: 8,
        borderWidth: 1,
        overflow: 'hidden',
        justifyContent: 'center',
        alignItems: 'center'
    },
    teamLogoImg: {
        width: '100%',
        height: '100%'
    },
    teamInfo: {
        flex: 1
    },
    teamNameRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        flexWrap: 'wrap'
    },
    teamName: {
        fontSize: 13,
        fontWeight: '800',
        flexShrink: 1
    },
    shortBadge: {
        paddingHorizontal: 5,
        paddingVertical: 1,
        borderRadius: 4,
        backgroundColor: 'rgba(148,163,184,0.16)'
    },
    shortText: {
        fontSize: 9,
        fontWeight: '900'
    },
    winnerBadge: {
        paddingHorizontal: 5,
        paddingVertical: 1,
        borderRadius: 4,
        backgroundColor: 'rgba(16,185,129,0.2)'
    },
    winnerText: {
        fontSize: 9,
        fontWeight: '900',
        color: '#34d399'
    },
    bidNumRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        marginTop: 2
    },
    bidNumText: {
        fontSize: 11,
        fontWeight: '600'
    },
    bidNumHighlight: {
        color: '#38bdf8',
        fontWeight: '900'
    },
    rowRight: {
        alignItems: 'flex-end'
    },
    bidAmt: {
        fontSize: 14,
        fontWeight: '900'
    },
    bidAmtSub: {
        fontSize: 10,
        fontWeight: '600'
    }
});
