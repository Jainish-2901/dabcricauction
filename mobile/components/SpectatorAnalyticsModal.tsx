import React, { useEffect, useMemo, useState } from 'react';
import {
    Modal,
    View,
    Text,
    TouchableOpacity,
    ScrollView,
    Share,
    Linking,
    ActivityIndicator,
    StyleSheet
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { X, Eye, RotateCcw, MapPin, Smartphone, Monitor, Tablet, Share2, FileSpreadsheet, FileText, Download } from 'lucide-react-native';
import { apiFetch, getApiUrl } from '../lib/api';
import { toast } from '../lib/toast';
import { useAppTheme } from '../lib/theme';

interface SpectatorAnalyticsModalProps {
    visible: boolean;
    tournamentId: string;
    tournamentName?: string;
    onClose?: () => void;
    embedded?: boolean;
    tournaments?: any[];
    onSelectTournament?: (t: any) => void;
}

const formatTime = (iso?: string) => {
    if (!iso) return '-';
    try {
        return new Date(iso).toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch {
        return String(iso);
    }
};

export const SpectatorAnalyticsModal: React.FC<SpectatorAnalyticsModalProps> = ({
    visible,
    tournamentId,
    tournamentName,
    onClose,
    embedded = false,
    tournaments = [],
    onSelectTournament
}) => {
    const { isDark, colors } = useAppTheme();
    const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
    const [loading, setLoading] = useState(true);
    const [data, setData] = useState<any>(null);
    const [error, setError] = useState('');

    const fetchAnalytics = async () => {
        if (!tournamentId) return;
        setLoading(true);
        setError('');
        try {
            const res = await apiFetch(`/api/tournaments/${tournamentId}/views-analytics`);
            if (res.status === 404) {
                throw new Error('Analytics API not deployed on server yet. Please push & deploy the updated server.');
            }
            if (!res.ok) throw new Error('Failed to load analytics');
            const json = await res.json();
            setData(json);
        } catch (err: any) {
            setError(err?.message || 'Failed to load spectator analytics');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if ((visible || embedded) && tournamentId) {
            fetchAnalytics();
        }
    }, [visible, embedded, tournamentId]);

    const devices: any[] = Array.isArray(data?.devices) ? data.devices : [];

    const buildCSV = () => {
        const peakLive = Math.max(Number(data?.peakLiveViewers || 0), Number(data?.liveViewers || 0));
        const summaryLine = `Summary,Total Opens: ${data?.totalViews || 0},Unique Devices: ${data?.uniqueDevices || 0},Live Now: ${data?.liveViewers || 0},Highest Live Viewers: ${peakLive}`;
        const headers = ['#', 'Device Type', 'OS', 'Browser / App', 'City', 'State', 'Country', 'Location', 'Opens Count', 'First Opened', 'Last Opened'];
        const rows = devices.map((d, i) => [
            i + 1,
            d.deviceType || 'Desktop',
            d.os || '-',
            d.browser || '-',
            d.city || '-',
            d.region || '-',
            d.country || '-',
            d.locationLabel || 'Unknown Location',
            Number(d.openCount) || 1,
            formatTime(d.firstOpenedAt),
            formatTime(d.lastOpenedAt)
        ]);
        return [summaryLine, ...[headers, ...rows]
            .map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))]
            .join('\n');
    };

    const handleDownloadFile = async (format: 'excel' | 'pdf' | 'csv') => {
        if (!tournamentId) return;
        const url = `${getApiUrl()}/api/tournaments/${tournamentId}/export-analytics-${format}`;
        try {
            await Linking.openURL(url);
        } catch {
            if (format === 'csv' && devices.length > 0) {
                await Clipboard.setStringAsync(buildCSV());
                toast.success('Copied CSV', 'Spectator analytics CSV copied to clipboard');
            } else {
                toast.error('Export Failed', `Could not open ${format.toUpperCase()} download link`);
            }
        }
    };

    const handleShareReport = async () => {
        if (devices.length === 0) return;
        const peakLive = Math.max(Number(data?.peakLiveViewers || 0), Number(data?.liveViewers || 0));
        const lines = [
            `📊 ${tournamentName || data?.tournamentName || 'Tournament'} - Spectator Analytics`,
            `Total Opens: ${data?.totalViews || 0} | Unique Devices: ${data?.uniqueDevices || 0} | Live Now: ${data?.liveViewers || 0} | Highest Live: ${peakLive}`,
            '',
            ...devices.map((d, i) =>
                `${i + 1}. ${d.os || d.deviceType} (${d.browser || 'Browser'}) • ${d.locationLabel || 'Unknown'} — ${Number(d.openCount) || 1}x opens`
            )
        ].join('\n');
        try {
            await Share.share({ message: lines, title: 'Spectator Analytics Report' });
        } catch (_) {}
    };

    const handleCopyCSV = async () => {
        if (devices.length === 0) return;
        await Clipboard.setStringAsync(buildCSV());
        toast.success('Copied CSV', 'Spectator analytics CSV copied to clipboard');
    };

    const renderDeviceIcon = (deviceType?: string) => {
        const t = String(deviceType || '').toLowerCase();
        if (t.includes('tablet')) return <Tablet size={14} color="#7c3aed" />;
        if (t.includes('mobile')) return <Smartphone size={14} color="#2563eb" />;
        return <Monitor size={14} color={colors.textSecondary} />;
    };

    const innerContent = (
        <View style={embedded ? styles.embeddedCard : styles.sheet}>
            {!embedded && <View style={styles.dragPill} />}

            <View style={styles.header}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                    <View style={styles.iconBox}>
                        <Eye size={18} color="#2563eb" />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.title} numberOfLines={1}>Spectator Analytics</Text>
                        <Text style={styles.sub} numberOfLines={1}>
                            {tournamentName || data?.tournamentName || 'Tournament'} • Zero-permission tracking
                        </Text>
                    </View>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TouchableOpacity onPress={fetchAnalytics} style={styles.headerBtn}>
                        <RotateCcw size={16} color={colors.textSecondary} />
                    </TouchableOpacity>
                    {!embedded && onClose && (
                        <TouchableOpacity onPress={onClose} style={styles.headerBtn}>
                            <X size={18} color={colors.textSecondary} />
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            {embedded && Array.isArray(tournaments) && tournaments.length > 1 && onSelectTournament && (
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 8, gap: 8 }}
                    style={{ borderBottomWidth: 1, borderBottomColor: colors.border, maxHeight: 50 }}
                >
                    {tournaments.map((t: any) => {
                        const isActive = String(t._id) === String(tournamentId);
                        return (
                            <TouchableOpacity
                                key={t._id}
                                onPress={() => onSelectTournament(t)}
                                style={{
                                    paddingHorizontal: 12,
                                    paddingVertical: 6,
                                    borderRadius: 12,
                                    backgroundColor: isActive ? '#2563eb' : colors.cardAlt,
                                    borderWidth: 1,
                                    borderColor: isActive ? '#2563eb' : colors.border
                                }}
                            >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: isActive ? '#ffffff' : colors.text }} numberOfLines={1}>
                                    {t.name}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            )}

                    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
                        {loading && !data ? (
                            <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                                <ActivityIndicator size="small" color="#2563eb" />
                                <Text style={{ marginTop: 8, fontSize: 12, color: colors.textSecondary, fontWeight: '700' }}>Loading analytics...</Text>
                            </View>
                        ) : error ? (
                            <Text style={{ textAlign: 'center', color: '#e11d48', fontWeight: '700', paddingVertical: 24 }}>{error}</Text>
                        ) : (
                            <>
                                <View style={styles.kpiGrid}>
                                    <View style={styles.kpiCard}>
                                        <Text style={styles.kpiLabel}>TOTAL OPENS</Text>
                                        <Text style={styles.kpiValue}>{Number(data?.totalViews || 0).toLocaleString()}</Text>
                                    </View>
                                    <View style={[styles.kpiCard, { backgroundColor: isDark ? '#172554' : '#eff6ff', borderColor: isDark ? '#1e40af' : '#bfdbfe' }]}>
                                        <Text style={[styles.kpiLabel, { color: isDark ? '#93c5fd' : '#1d4ed8' }]}>UNIQUE</Text>
                                        <Text style={[styles.kpiValue, { color: isDark ? '#dbeafe' : '#1e3a8a' }]}>{Number(data?.uniqueDevices || 0).toLocaleString()}</Text>
                                    </View>
                                    <View style={[styles.kpiCard, { backgroundColor: isDark ? '#052e16' : '#ecfdf5', borderColor: isDark ? '#166534' : '#a7f3d0' }]}>
                                        <Text style={[styles.kpiLabel, { color: isDark ? '#4ade80' : '#047857' }]}>LIVE</Text>
                                        <Text style={[styles.kpiValue, { color: isDark ? '#bbf7d0' : '#065f46' }]}>{Number(data?.liveViewers || 0)}</Text>
                                    </View>
                                    <View style={[styles.kpiCard, { backgroundColor: isDark ? '#451a03' : '#fffbeb', borderColor: isDark ? '#b45309' : '#fde68a' }]}>
                                        <Text style={[styles.kpiLabel, { color: isDark ? '#fbbf24' : '#b45309' }]}>PEAK LIVE</Text>
                                        <Text style={[styles.kpiValue, { color: isDark ? '#fde68a' : '#78350f' }]}>
                                            {Math.max(Number(data?.peakLiveViewers || 0), Number(data?.liveViewers || 0))}
                                        </Text>
                                    </View>
                                </View>

                                {/* Graphical Breakdown Bars */}
                                {(Array.isArray(data?.deviceBreakdown) && data.deviceBreakdown.length > 0) || (Array.isArray(data?.locationBreakdown) && data.locationBreakdown.length > 0) ? (
                                    <View style={{ gap: 10 }}>
                                        {Array.isArray(data?.deviceBreakdown) && data.deviceBreakdown.length > 0 && (() => {
                                            const totalDevOpens = data.deviceBreakdown.reduce((s: number, d: any) => s + (Number(d.opens) || 0), 0) || 1;
                                            const barColors = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6'];
                                            return (
                                                <View style={styles.deviceCard}>
                                                    <Text style={[styles.sectionTitle, { marginBottom: 8 }]}>DEVICE TYPE DISTRIBUTION</Text>
                                                    <View style={{ gap: 8 }}>
                                                        {data.deviceBreakdown.map((d: any, idx: number) => {
                                                            const pct = Math.round(((Number(d.opens) || 0) / totalDevOpens) * 100);
                                                            return (
                                                                <View key={d.deviceType || idx}>
                                                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                                                                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>{d.deviceType}</Text>
                                                                        <Text style={{ fontSize: 11, fontWeight: '800', color: colors.textSecondary }}>{pct}% ({d.opens} opens)</Text>
                                                                    </View>
                                                                    <View style={{ height: 7, borderRadius: 4, backgroundColor: isDark ? '#1e293b' : '#e2e8f0', overflow: 'hidden' }}>
                                                                        <View style={{ height: '100%', width: `${pct}%`, borderRadius: 4, backgroundColor: barColors[idx % barColors.length] }} />
                                                                    </View>
                                                                </View>
                                                            );
                                                        })}
                                                    </View>
                                                </View>
                                            );
                                        })()}

                                        {Array.isArray(data?.locationBreakdown) && data.locationBreakdown.length > 0 && (() => {
                                            const topLocs = data.locationBreakdown.slice(0, 5);
                                            const maxLocOpens = Math.max(1, ...topLocs.map((l: any) => Number(l.opens) || 0));
                                            const barColors = ['#f43f5e', '#2563eb', '#10b981', '#f59e0b', '#8b5cf6'];
                                            return (
                                                <View style={styles.deviceCard}>
                                                    <Text style={[styles.sectionTitle, { marginBottom: 8 }]}>TOP LOCATIONS (BAR CHART)</Text>
                                                    <View style={{ gap: 8 }}>
                                                        {topLocs.map((l: any, idx: number) => {
                                                            const pct = Math.round(((Number(l.opens) || 0) / maxLocOpens) * 100);
                                                            return (
                                                                <View key={l.location || idx}>
                                                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                                                                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>{l.location}</Text>
                                                                        <Text style={{ fontSize: 11, fontWeight: '800', color: colors.textSecondary }}>{l.opens} opens</Text>
                                                                    </View>
                                                                    <View style={{ height: 7, borderRadius: 4, backgroundColor: isDark ? '#1e293b' : '#e2e8f0', overflow: 'hidden' }}>
                                                                        <View style={{ height: '100%', width: `${pct}%`, borderRadius: 4, backgroundColor: barColors[idx % barColors.length] }} />
                                                                    </View>
                                                                </View>
                                                            );
                                                        })}
                                                    </View>
                                                </View>
                                            );
                                        })()}
                                    </View>
                                ) : null}

                                {devices.length === 0 ? (
                                    <View style={styles.emptyBox}>
                                        <Text style={{ fontSize: 12, color: colors.textSecondary, textAlign: 'center', fontWeight: '600' }}>
                                            No individual device logs recorded yet. Counts will appear automatically as spectators open the link.
                                        </Text>
                                    </View>
                                ) : (
                                    <View style={{ gap: 8 }}>
                                        <Text style={styles.sectionTitle}>PER-DEVICE OPENS & LOCATIONS ({devices.length})</Text>
                                        {devices.map((d, idx) => (
                                            <View key={d._id || idx} style={styles.deviceCard}>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                                                        {renderDeviceIcon(d.deviceType)}
                                                        <View style={{ flex: 1 }}>
                                                            <Text style={styles.deviceTitle} numberOfLines={1}>
                                                                #{idx + 1} {d.os || d.deviceType} • {d.browser || 'Browser'}
                                                            </Text>
                                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                                                                <MapPin size={10} color="#f43f5e" />
                                                                <Text style={styles.deviceSub} numberOfLines={1}>
                                                                    {d.locationLabel || 'Unknown Location'}
                                                                </Text>
                                                            </View>
                                                        </View>
                                                    </View>
                                                    <View style={styles.opensPill}>
                                                        <Text style={styles.opensText}>{Number(d.openCount) || 1}x</Text>
                                                    </View>
                                                </View>
                                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border }}>
                                                    <Text style={styles.timeText}>First: {formatTime(d.firstOpenedAt)}</Text>
                                                    <Text style={styles.timeText}>Last: {formatTime(d.lastOpenedAt)}</Text>
                                                </View>
                                            </View>
                                        ))}
                                    </View>
                                )}
                            </>
                        )}
                    </ScrollView>

                    <View style={[styles.footer, { flexWrap: 'wrap', gap: 8 }]}>
                        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', flex: 1 }}>
                            <TouchableOpacity
                                onPress={() => handleDownloadFile('excel')}
                                disabled={devices.length === 0}
                                style={[styles.shareBtn, { paddingHorizontal: 10, opacity: devices.length === 0 ? 0.5 : 1 }]}
                            >
                                <FileSpreadsheet size={13} color="#ffffff" />
                                <Text style={styles.shareBtnText}>Excel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => handleDownloadFile('pdf')}
                                disabled={devices.length === 0}
                                style={[styles.shareBtn, { backgroundColor: '#e11d48', paddingHorizontal: 10, opacity: devices.length === 0 ? 0.5 : 1 }]}
                            >
                                <FileText size={13} color="#ffffff" />
                                <Text style={styles.shareBtnText}>PDF</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => handleDownloadFile('csv')}
                                disabled={devices.length === 0}
                                style={[styles.exportBtn, { paddingHorizontal: 10, opacity: devices.length === 0 ? 0.5 : 1 }]}
                            >
                                <Download size={13} color="#0f172a" />
                                <Text style={styles.exportBtnText}>CSV</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={handleShareReport}
                                disabled={devices.length === 0}
                                style={[styles.exportBtn, { paddingHorizontal: 10, opacity: devices.length === 0 ? 0.5 : 1 }]}
                            >
                                <Share2 size={13} color="#0f172a" />
                                <Text style={styles.exportBtnText}>Share</Text>
                            </TouchableOpacity>
                        </View>
                        {!embedded && onClose && (
                            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                                <Text style={styles.closeBtnText}>Close</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                </View>
    );

    if (embedded) {
        return innerContent;
    }

    return (
        <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
            <View style={styles.backdrop}>
                {innerContent}
            </View>
        </Modal>
    );
};

const makeStyles = (colors: any, isDark: boolean) =>
    StyleSheet.create({
        backdrop: {
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            justifyContent: 'flex-end'
        },
        sheet: {
            backgroundColor: colors.card,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            maxHeight: '88%',
            minHeight: '55%',
            borderWidth: 1,
            borderColor: colors.border
        },
        embeddedCard: {
            backgroundColor: colors.card,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: colors.border,
            overflow: 'hidden',
            minHeight: 420
        },
        dragPill: {
            width: 40,
            height: 4,
            borderRadius: 2,
            backgroundColor: colors.border,
            alignSelf: 'center',
            marginTop: 10
        },
        header: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 16,
            borderBottomWidth: 1,
            borderBottomColor: colors.border
        },
        iconBox: {
            width: 34,
            height: 34,
            borderRadius: 10,
            backgroundColor: isDark ? '#172554' : '#dbeafe',
            alignItems: 'center',
            justifyContent: 'center'
        },
        title: {
            fontSize: 15,
            fontWeight: '900',
            color: colors.text
        },
        sub: {
            fontSize: 11,
            fontWeight: '600',
            color: colors.textSecondary,
            marginTop: 1
        },
        headerBtn: {
            padding: 8,
            borderRadius: 10,
            backgroundColor: colors.cardAlt,
            borderWidth: 1,
            borderColor: colors.border
        },
        kpiGrid: {
            flexDirection: 'row',
            gap: 8
        },
        kpiCard: {
            flex: 1,
            padding: 10,
            borderRadius: 14,
            backgroundColor: colors.cardAlt,
            borderWidth: 1,
            borderColor: colors.border
        },
        kpiLabel: {
            fontSize: 9,
            fontWeight: '900',
            color: colors.textSecondary
        },
        kpiValue: {
            fontSize: 18,
            fontWeight: '900',
            color: colors.text,
            marginTop: 2
        },
        sectionTitle: {
            fontSize: 10,
            fontWeight: '900',
            color: colors.textSecondary,
            letterSpacing: 0.5
        },
        emptyBox: {
            padding: 24,
            borderRadius: 16,
            backgroundColor: colors.cardAlt,
            borderWidth: 1,
            borderColor: colors.border
        },
        deviceCard: {
            padding: 12,
            borderRadius: 14,
            backgroundColor: colors.cardAlt,
            borderWidth: 1,
            borderColor: colors.border
        },
        deviceTitle: {
            fontSize: 12,
            fontWeight: '800',
            color: colors.text
        },
        deviceSub: {
            fontSize: 11,
            fontWeight: '600',
            color: colors.textSecondary,
            flex: 1
        },
        opensPill: {
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 12,
            backgroundColor: isDark ? '#172554' : '#dbeafe',
            borderWidth: 1,
            borderColor: isDark ? '#1e40af' : '#93c5fd'
        },
        opensText: {
            fontSize: 11,
            fontWeight: '900',
            color: isDark ? '#93c5fd' : '#1d4ed8'
        },
        timeText: {
            fontSize: 10,
            fontWeight: '600',
            color: colors.textSecondary
        },
        footer: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 14,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.cardAlt
        },
        exportBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 12,
            paddingVertical: 9,
            borderRadius: 10,
            backgroundColor: '#f1f5f9',
            borderWidth: 1,
            borderColor: '#cbd5e1'
        },
        exportBtnText: {
            fontSize: 11,
            fontWeight: '800',
            color: '#0f172a'
        },
        shareBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 12,
            paddingVertical: 9,
            borderRadius: 10,
            backgroundColor: '#059669'
        },
        shareBtnText: {
            fontSize: 11,
            fontWeight: '800',
            color: '#ffffff'
        },
        closeBtn: {
            paddingHorizontal: 16,
            paddingVertical: 9,
            borderRadius: 10,
            backgroundColor: '#0f172a'
        },
        closeBtnText: {
            fontSize: 12,
            fontWeight: '800',
            color: '#ffffff'
        }
    });

export default SpectatorAnalyticsModal;
