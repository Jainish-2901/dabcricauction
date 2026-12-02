import React, { useState, useEffect } from 'react';
import {
    Modal,
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    ScrollView,
    Linking,
    Share,
    ActivityIndicator
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
    X,
    FileSpreadsheet,
    FileText,
    Table2,
    Trophy,
    Shield,
    Users,
    Layers,
    Download,
    Share2,
    Sparkles,
    CheckCircle2
} from 'lucide-react-native';
import { getApiUrl } from '../lib/api';
import { toast } from '../lib/toast';
import { useThemedStyles } from '../lib/theme';
import {
    buildPlayersCSV,
    buildSummaryCSV,
    buildTeamsCSV,
    buildSlotsCSV
} from '../lib/csvExport';

export type ExportModuleType = 'summary' | 'teams' | 'players' | 'slots';

interface ExportReportModalProps {
    visible: boolean;
    onClose: () => void;
    initialType?: ExportModuleType;
    tournament: any;
    teams?: any[];
    players?: any[];
    slots?: any[];
}

const MODULES: { id: ExportModuleType; title: string; subtitle: string; icon: any }[] = [
    { id: 'summary', title: 'Auction Summary', subtitle: 'Overview, Purse, Per-Team Squads & Unsold', icon: Trophy },
    { id: 'teams', title: 'Teams & Purse', subtitle: 'Franchise Budgets & Squad Balance Sheets', icon: Shield },
    { id: 'players', title: 'Players Pool', subtitle: 'All, Sold, Unsold & Pending with Stats', icon: Users },
    { id: 'slots', title: 'Slots & Sets', subtitle: 'Tier Sets, Base Prices & Assigned Players', icon: Layers }
];

export default function ExportReportModal({
    visible,
    onClose,
    initialType = 'summary',
    tournament,
    teams = [],
    players = [],
    slots = []
}: ExportReportModalProps) {
    const styles = useThemedStyles(rawStyles);
    const [selectedType, setSelectedType] = useState<ExportModuleType>(initialType);
    const [sharingFormat, setSharingFormat] = useState<'excel' | 'pdf' | 'csv' | null>(null);

    useEffect(() => {
        if (visible) {
            setSelectedType(initialType || 'summary');
        }
    }, [visible, initialType]);

    const getEndpoint = (format: 'excel' | 'pdf' | 'csv') => {
        if (!tournament?._id) return '';
        const tId = tournament._id;
        const map: Record<ExportModuleType, Record<'excel' | 'pdf' | 'csv', string>> = {
            summary: {
                excel: `/api/tournaments/${tId}/export-summary-excel`,
                pdf: `/api/tournaments/${tId}/export-summary-pdf`,
                csv: `/api/tournaments/${tId}/export-teams-summary-csv`
            },
            teams: {
                excel: `/api/tournaments/${tId}/export-teams-excel`,
                pdf: `/api/tournaments/${tId}/export-teams-pdf`,
                csv: `/api/tournaments/${tId}/export-teams-csv`
            },
            players: {
                excel: `/api/tournaments/${tId}/export-players-excel`,
                pdf: `/api/tournaments/${tId}/export-players-pdf`,
                csv: `/api/tournaments/${tId}/export-players-csv`
            },
            slots: {
                excel: `/api/tournaments/${tId}/export-slots-excel`,
                pdf: `/api/tournaments/${tId}/export-slots-pdf`,
                csv: `/api/tournaments/${tId}/export-slots-csv`
            }
        };
        const apiBase = getApiUrl();
        return apiBase ? `${apiBase}${map[selectedType][format]}` : '';
    };

    const getCsvText = () => {
        if (selectedType === 'players') return buildPlayersCSV(teams, players);
        if (selectedType === 'teams') return buildTeamsCSV(tournament, teams, players);
        if (selectedType === 'slots') return buildSlotsCSV(slots, players);
        return buildSummaryCSV(tournament, teams, players);
    };

    const handleDownloadUrl = async (format: 'excel' | 'pdf' | 'csv') => {
        const url = getEndpoint(format);
        if (!url) {
            toast.warning('Server URL Unavailable', 'Using Share/Copy CSV fallback.');
            return;
        }
        try {
            await Linking.openURL(url);
            toast.success(`${format.toUpperCase()} Download Started`, 'Check your browser downloads.');
            onClose();
        } catch {
            toast.error('Download Failed', `Could not open ${format.toUpperCase()} link.`);
        }
    };

    const handleShareDocument = async (format: 'excel' | 'pdf' | 'csv') => {
        const safeName = (tournament?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Tournament';
        const reportLabelMap: Record<ExportModuleType, string> = {
            summary: 'Auction_Summary',
            players: 'Players_Report',
            teams: 'Teams_Report',
            slots: 'Slots_Report'
        };
        const ext = format === 'excel' ? 'xlsx' : format;
        const mimeType =
            format === 'excel'
                ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                : format === 'pdf'
                    ? 'application/pdf'
                    : 'text/csv';
        const uti =
            format === 'excel'
                ? 'org.openxmlformats.spreadsheetml.sheet'
                : format === 'pdf'
                    ? 'com.adobe.pdf'
                    : 'public.comma-separated-values-text';
        const fileName = `${safeName}_${reportLabelMap[selectedType] || selectedType}.${ext}`;
        const url = getEndpoint(format);

        setSharingFormat(format);
        try {
            let Sharing: any = null;
            try {
                Sharing = require('expo-sharing');
            } catch {
                Sharing = null;
            }

            let FS: any = null;
            try {
                FS = require('expo-file-system/legacy');
            } catch {
                try {
                    FS = require('expo-file-system');
                } catch {
                    FS = null;
                }
            }

            const cacheDir = FS?.cacheDirectory || FS?.documentDirectory;
            if (Sharing && (await Sharing.isAvailableAsync?.()) && FS && cacheDir) {
                const targetUri = `${cacheDir}${fileName}`;
                if (url && typeof FS.downloadAsync === 'function') {
                    const dl = await FS.downloadAsync(url, targetUri);
                    if (dl?.status && dl.status >= 400) {
                        throw new Error(`Server returned ${dl.status}`);
                    }
                    await Sharing.shareAsync(dl.uri || targetUri, {
                        mimeType,
                        dialogTitle: `Share ${selectedType.toUpperCase()} ${ext.toUpperCase()}`,
                        UTI: uti
                    });
                    return;
                } else if (format === 'csv' && typeof FS.writeAsStringAsync === 'function') {
                    await FS.writeAsStringAsync(targetUri, getCsvText());
                    await Sharing.shareAsync(targetUri, {
                        mimeType,
                        dialogTitle: `Share ${selectedType.toUpperCase()} CSV`,
                        UTI: uti
                    });
                    return;
                }
            }

            // Fallback when running on an older APK binary before native rebuild
            if (url) {
                await Linking.openURL(url);
                toast.info('Downloading File', 'Opened download link in browser so you can share the file.');
            } else if (format === 'csv') {
                const csvText = getCsvText();
                await Share.share({ title: fileName, message: csvText });
            }
        } catch (err: any) {
            toast.error('Share Failed', err?.message || `Could not share ${ext.toUpperCase()} file.`);
        } finally {
            setSharingFormat(null);
        }
    };

    return (
        <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
            <View style={styles.backdrop}>
                <View style={styles.sheet}>
                    {/* Header */}
                    <View style={styles.header}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                            <View style={styles.headerIcon}>
                                <Sparkles size={18} color="#fbbf24" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.headerTitle}>Export Center</Text>
                                <Text style={styles.headerSub} numberOfLines={1}>
                                    {tournament?.name || 'Tournament'} • {teams.length} Teams • {players.length} Players
                                </Text>
                            </View>
                        </View>
                        <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                            <X size={18} color="#e2e8f0" />
                        </TouchableOpacity>
                    </View>

                    <ScrollView style={{ maxHeight: 500 }} contentContainerStyle={{ padding: 16, gap: 14 }}>
                        <Text style={styles.sectionLabel}>1. SELECT REPORT MODULE</Text>
                        <View style={styles.moduleGrid}>
                            {MODULES.map((m) => {
                                const Icon = m.icon;
                                const active = selectedType === m.id;
                                return (
                                    <TouchableOpacity
                                        key={m.id}
                                        style={[styles.moduleCard, active && styles.moduleCardActive]}
                                        onPress={() => setSelectedType(m.id)}
                                    >
                                        <View style={[styles.moduleIconBox, active && styles.moduleIconBoxActive]}>
                                            <Icon size={15} color={active ? '#ffffff' : '#475569'} />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                                <Text style={[styles.moduleTitle, active && { color: '#1e1b4b' }]} numberOfLines={1}>
                                                    {m.title}
                                                </Text>
                                                {active && <CheckCircle2 size={13} color="#4f46e5" />}
                                            </View>
                                            <Text style={styles.moduleSub} numberOfLines={2}>{m.subtitle}</Text>
                                        </View>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <Text style={styles.sectionLabel}>2. DOWNLOAD FORMATTED REPORT</Text>

                        {/* Excel Card */}
                        <View style={[styles.formatCard, { borderColor: '#a7f3d0', backgroundColor: '#ecfdf5' }]}>
                            <View style={[styles.formatIcon, { backgroundColor: '#d1fae5' }]}>
                                <FileSpreadsheet size={20} color="#047857" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.formatTitle}>Multi-Tab Excel (.xlsx)</Text>
                                <Text style={styles.formatDesc}>Styled tables, unit conversion, separate tabs per team &amp; purse deductions</Text>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 6 }}>
                                <TouchableOpacity
                                    style={[styles.dlPill, { backgroundColor: '#059669' }]}
                                    onPress={() => handleDownloadUrl('excel')}
                                >
                                    <Download size={13} color="#ffffff" />
                                    <Text style={styles.dlPillText}>XLSX</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.dlPill, { backgroundColor: '#0f172a' }]}
                                    onPress={() => handleShareDocument('excel')}
                                    disabled={sharingFormat !== null}
                                >
                                    {sharingFormat === 'excel' ? (
                                        <ActivityIndicator size="small" color="#ffffff" />
                                    ) : (
                                        <Share2 size={13} color="#ffffff" />
                                    )}
                                </TouchableOpacity>
                            </View>
                        </View>

                        {/* PDF Card */}
                        <View style={[styles.formatCard, { borderColor: '#fecdd3', backgroundColor: '#fff1f2' }]}>
                            <View style={[styles.formatIcon, { backgroundColor: '#ffe4e6' }]}>
                                <FileText size={20} color="#be123c" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.formatTitle}>Formatted PDF (.pdf)</Text>
                                <Text style={styles.formatDesc}>Print-ready pages with tournament info, team balance sheets &amp; unsold pools</Text>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 6 }}>
                                <TouchableOpacity
                                    style={[styles.dlPill, { backgroundColor: '#e11d48' }]}
                                    onPress={() => handleDownloadUrl('pdf')}
                                >
                                    <Download size={13} color="#ffffff" />
                                    <Text style={styles.dlPillText}>PDF</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.dlPill, { backgroundColor: '#0f172a' }]}
                                    onPress={() => handleShareDocument('pdf')}
                                    disabled={sharingFormat !== null}
                                >
                                    {sharingFormat === 'pdf' ? (
                                        <ActivityIndicator size="small" color="#ffffff" />
                                    ) : (
                                        <Share2 size={13} color="#ffffff" />
                                    )}
                                </TouchableOpacity>
                            </View>
                        </View>

                        {/* CSV Row */}
                        <View style={styles.csvRow}>
                            <TouchableOpacity
                                style={[styles.csvBtn, { flex: 1, backgroundColor: '#f8fafc', borderColor: '#cbd5e1' }]}
                                onPress={() => handleDownloadUrl('csv')}
                            >
                                <Table2 size={14} color="#334155" />
                                <Text style={{ fontSize: 12, fontWeight: '800', color: '#334155' }}>Download CSV</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.csvBtn, { flex: 1, backgroundColor: '#1e293b', borderColor: '#1e293b' }]}
                                onPress={() => handleShareDocument('csv')}
                                disabled={sharingFormat !== null}
                            >
                                {sharingFormat === 'csv' ? (
                                    <ActivityIndicator size="small" color="#ffffff" />
                                ) : (
                                    <Share2 size={14} color="#ffffff" />
                                )}
                                <Text style={{ fontSize: 12, fontWeight: '800', color: '#ffffff' }}>Share CSV File</Text>
                            </TouchableOpacity>
                        </View>
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
}

const rawStyles: any = {
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        justifyContent: 'flex-end'
    },
    sheet: {
        backgroundColor: '#ffffff',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        overflow: 'hidden',
        paddingBottom: 24
    },
    header: {
        backgroundColor: '#0f172a',
        paddingHorizontal: 18,
        paddingVertical: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between'
    },
    headerIcon: {
        width: 36,
        height: 36,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.12)',
        alignItems: 'center',
        justifyContent: 'center'
    },
    headerTitle: {
        fontSize: 16,
        fontWeight: '900',
        color: '#ffffff'
    },
    headerSub: {
        fontSize: 11,
        color: '#cbd5e1',
        marginTop: 2
    },
    closeBtn: {
        padding: 8,
        borderRadius: 10,
        backgroundColor: 'rgba(255,255,255,0.12)'
    },
    sectionLabel: {
        fontSize: 10,
        fontWeight: '900',
        color: '#64748b',
        letterSpacing: 0.8
    },
    moduleGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8
    },
    moduleCard: {
        width: '48.5%',
        padding: 10,
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: '#e2e8f0',
        backgroundColor: '#ffffff',
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8
    },
    moduleCardActive: {
        borderColor: '#4f46e5',
        backgroundColor: '#eef2ff'
    },
    moduleIconBox: {
        width: 28,
        height: 28,
        borderRadius: 8,
        backgroundColor: '#f1f5f9',
        alignItems: 'center',
        justifyContent: 'center'
    },
    moduleIconBoxActive: {
        backgroundColor: '#4f46e5'
    },
    moduleTitle: {
        fontSize: 12,
        fontWeight: '800',
        color: '#1e293b'
    },
    moduleSub: {
        fontSize: 10,
        color: '#64748b',
        marginTop: 2,
        lineHeight: 13
    },
    formatCard: {
        padding: 12,
        borderRadius: 16,
        borderWidth: 1.2,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10
    },
    formatIcon: {
        width: 40,
        height: 40,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center'
    },
    formatTitle: {
        fontSize: 13,
        fontWeight: '900',
        color: '#0f172a'
    },
    formatDesc: {
        fontSize: 10.5,
        color: '#475569',
        marginTop: 2
    },
    dlPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 10
    },
    dlPillText: {
        fontSize: 11,
        fontWeight: '900',
        color: '#ffffff'
    },
    csvRow: {
        flexDirection: 'row',
        gap: 8
    },
    csvBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 11,
        borderRadius: 12,
        borderWidth: 1
    }
};
