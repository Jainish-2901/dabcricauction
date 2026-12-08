import React, { useState, useEffect } from 'react';
import axios from 'axios';
import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
    X, Eye, Smartphone, Monitor, Tablet, MapPin, RotateCcw, Download, FileText, Users, Activity
} from 'lucide-react';
import { downloadCSV } from '../utils/csvExport';

const formatTime = (iso) => {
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

const getDeviceIcon = (deviceType) => {
    const t = String(deviceType || '').toLowerCase();
    if (t.includes('tablet')) return <Tablet className="w-3.5 h-3.5 text-purple-600 shrink-0" />;
    if (t.includes('mobile')) return <Smartphone className="w-3.5 h-3.5 text-blue-600 shrink-0" />;
    return <Monitor className="w-3.5 h-3.5 text-slate-600 shrink-0" />;
};

const SpectatorAnalyticsModal = ({
    tournamentId,
    tournamentName,
    onClose,
    embedded = false,
    tournaments = [],
    onSelectTournament
}) => {
    const [loading, setLoading] = useState(true);
    const [data, setData] = useState(null);
    const [error, setError] = useState('');

    const fetchAnalytics = async () => {
        if (!tournamentId) return;
        setLoading(true);
        setError('');
        try {
            const res = await axios.get(`/api/tournaments/${tournamentId}/views-analytics`);
            setData(res.data);
        } catch (err) {
            if (err?.response?.status === 404) {
                setError('Analytics API is not deployed on the running server yet. Please push & deploy the updated server.');
            } else {
                setError(err?.response?.data?.message || 'Failed to load spectator analytics');
            }
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAnalytics();
    }, [tournamentId]);

    const devices = Array.isArray(data?.devices) ? data.devices : [];
    const safeName = (tournamentName || data?.tournamentName || 'Tournament').replace(/[^a-z0-9]/gi, '_');

    const handleExportCSV = () => {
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
            d.openCount || 1,
            formatTime(d.firstOpenedAt),
            formatTime(d.lastOpenedAt)
        ]);
        const csvLines = [summaryLine, ...[headers, ...rows]
            .map(row => row.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))]
            .join('\n');
        downloadCSV(csvLines, `${safeName}_Spectator_Analytics.csv`);
    };

    const handleExportExcel = async () => {
        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('Spectator Analytics');
        const peakLive = Math.max(Number(data?.peakLiveViewers || 0), Number(data?.liveViewers || 0));

        ws.addRow([`${tournamentName || data?.tournamentName || 'Tournament'} - Spectator Analytics Report`]);
        ws.addRow([
            `Total Views: ${data?.totalViews || 0}`,
            `Unique Devices: ${data?.uniqueDevices || 0}`,
            `Live Watching: ${data?.liveViewers || 0}`,
            `Highest Live Viewers: ${peakLive}`,
            `Generated: ${new Date().toLocaleString()}`
        ]);
        ws.addRow([]);

        const headerRow = ws.addRow(['#', 'Device Type', 'OS', 'Browser / App', 'City', 'State', 'Country', 'Location', 'Opens Count', 'First Opened', 'Last Opened']);
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.eachCell(cell => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
        });

        devices.forEach((d, i) => {
            ws.addRow([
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
        });

        ws.columns.forEach(col => {
            col.width = 20;
        });

        const buffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName}_Spectator_Analytics.xlsx`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleExportPDF = () => {
        const doc = new jsPDF({ orientation: 'landscape' });
        const peakLive = Math.max(Number(data?.peakLiveViewers || 0), Number(data?.liveViewers || 0));
        doc.setFontSize(14);
        doc.text(`${tournamentName || data?.tournamentName || 'Tournament'} — Spectator Analytics`, 14, 15);
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.text(
            `Total Views: ${data?.totalViews || 0}   |   Unique Devices: ${data?.uniqueDevices || 0}   |   Live Now: ${data?.liveViewers || 0}   |   Highest Live: ${peakLive}   |   Exported: ${new Date().toLocaleString()}`,
            14,
            22
        );

        autoTable(doc, {
            startY: 27,
            head: [['#', 'Device', 'OS', 'Browser', 'City', 'State', 'Country', 'Opens', 'First Opened', 'Last Opened']],
            body: devices.map((d, i) => [
                i + 1,
                d.deviceType || 'Desktop',
                d.os || '-',
                d.browser || '-',
                d.city || '-',
                d.region || '-',
                d.country || '-',
                Number(d.openCount) || 1,
                formatTime(d.firstOpenedAt),
                formatTime(d.lastOpenedAt)
            ]),
            styles: { fontSize: 8 },
            headStyles: { fillColor: [30, 41, 59] }
        });

        doc.save(`${safeName}_Spectator_Analytics.pdf`);
    };

    const contentCard = (
        <div
            className={embedded
                ? 'bg-white rounded-3xl border border-slate-200 shadow-xs w-full flex flex-col overflow-hidden'
                : 'bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden'}
            onClick={embedded ? undefined : (e => e.stopPropagation())}
        >
            {/* Mobile Drag Pill */}
            {!embedded && (
                <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-slate-50">
                    <div className="w-10 h-1 rounded-full bg-slate-300" />
                </div>
            )}

            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <span className="p-1.5 rounded-xl bg-blue-100 text-blue-700">
                            <Eye className="w-4 h-4" />
                        </span>
                        <h3 className="text-base sm:text-lg font-black text-slate-900 truncate">
                            Spectator Views & Device Analytics
                        </h3>
                    </div>
                    <p className="text-xs text-slate-500 font-semibold truncate mt-0.5">
                        {tournamentName || data?.tournamentName || 'Tournament'} • Zero-permission device & city tracking
                    </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {embedded && Array.isArray(tournaments) && tournaments.length > 0 && onSelectTournament && (
                        <select
                            value={tournamentId}
                            onChange={(e) => {
                                const found = tournaments.find(t => t._id === e.target.value);
                                if (found) onSelectTournament(found);
                            }}
                            className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-extrabold text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer max-w-[200px]"
                            title="Switch Tournament"
                        >
                            {tournaments.map(t => (
                                <option key={t._id} value={t._id}>{t.name}</option>
                            ))}
                        </select>
                    )}
                    <button
                        type="button"
                        onClick={fetchAnalytics}
                        disabled={loading}
                        className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-blue-600 transition-colors cursor-pointer"
                        title="Refresh Analytics"
                    >
                        <RotateCcw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-600' : ''}`} />
                    </button>
                    {!embedded && onClose && (
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                            title="Close"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    )}
                </div>
            </div>

                {/* Body */}
                <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
                    {loading && !data ? (
                        <div className="py-12 text-center text-sm font-bold text-slate-500">Loading spectator analytics...</div>
                    ) : error ? (
                        <div className="py-8 text-center text-sm font-bold text-rose-600">{error}</div>
                    ) : (
                        <>
                            {/* KPI Cards */}
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                                    <span className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-1">
                                        <Eye className="w-3 h-3" /> Total Opens
                                    </span>
                                    <p className="text-xl font-black text-slate-900 mt-0.5">{Number(data?.totalViews || 0).toLocaleString()}</p>
                                </div>
                                <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-200">
                                    <span className="text-[10px] font-black uppercase text-blue-600 flex items-center gap-1">
                                        <Users className="w-3 h-3" /> Unique Devices
                                    </span>
                                    <p className="text-xl font-black text-blue-900 mt-0.5">{Number(data?.uniqueDevices || 0).toLocaleString()}</p>
                                </div>
                                <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                                    <span className="text-[10px] font-black uppercase text-emerald-700 flex items-center gap-1">
                                        <Activity className="w-3 h-3" /> Live Now
                                    </span>
                                    <p className="text-xl font-black text-emerald-800 mt-0.5">{Number(data?.liveViewers || 0)}</p>
                                </div>
                                <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200">
                                    <span className="text-[10px] font-black uppercase text-amber-700 flex items-center gap-1">
                                        🏆 Highest Live
                                    </span>
                                    <p className="text-xl font-black text-amber-900 mt-0.5">
                                        {Math.max(Number(data?.peakLiveViewers || 0), Number(data?.liveViewers || 0))}
                                    </p>
                                </div>
                                <div className="p-3 rounded-2xl bg-purple-50/70 border border-purple-200">
                                    <span className="text-[10px] font-black uppercase text-purple-700 flex items-center gap-1">
                                        <MapPin className="w-3 h-3" /> Top Location
                                    </span>
                                    <p className="text-xs font-black text-purple-900 mt-1 truncate">
                                        {data?.locationBreakdown?.[0]?.location || 'N/A'}
                                    </p>
                                </div>
                            </div>

                            {/* Device & Location Summary */}
                            {(data?.deviceBreakdown?.length > 0 || data?.locationBreakdown?.length > 0) && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="p-3 rounded-2xl bg-slate-50/80 border border-slate-200">
                                        <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-2">By Device Type</h4>
                                        <div className="flex flex-wrap gap-1.5">
                                            {(data.deviceBreakdown || []).map((d) => (
                                                <span key={d.deviceType} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800">
                                                    {getDeviceIcon(d.deviceType)}
                                                    <span>{d.deviceType}:</span>
                                                    <span className="font-black text-blue-700">{d.devices}</span>
                                                    <span className="text-[10px] text-slate-400">({d.opens} opens)</span>
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="p-3 rounded-2xl bg-slate-50/80 border border-slate-200">
                                        <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-2">Top Locations</h4>
                                        <div className="flex flex-wrap gap-1.5">
                                            {(data.locationBreakdown || []).slice(0, 6).map((l) => (
                                                <span key={l.location} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800">
                                                    <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                                                    <span className="truncate max-w-[140px]">{l.location}</span>
                                                    <span className="text-[10px] text-slate-500 font-black">({l.opens})</span>
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Per-Device Table */}
                            {devices.length === 0 ? (
                                <div className="py-10 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs text-slate-500 font-semibold">
                                    No individual device logs recorded yet. Counts will appear automatically as spectators open the link.
                                </div>
                            ) : (
                                <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs border-collapse">
                                            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-black tracking-wider border-b border-slate-200">
                                                <tr>
                                                    <th className="p-3">#</th>
                                                    <th className="p-3">Device & Browser</th>
                                                    <th className="p-3">Location</th>
                                                    <th className="p-3 text-center">Opens</th>
                                                    <th className="p-3">First Opened</th>
                                                    <th className="p-3">Last Opened</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {devices.map((d, idx) => (
                                                    <tr key={d._id || idx} className="hover:bg-slate-50/70">
                                                        <td className="p-3 font-bold text-slate-400">{idx + 1}</td>
                                                        <td className="p-3">
                                                            <div className="flex items-center gap-2 font-black text-slate-900">
                                                                {getDeviceIcon(d.deviceType)}
                                                                <span>{d.os || d.deviceType} • {d.browser || 'Browser'}</span>
                                                            </div>
                                                            <span className="text-[10px] text-slate-400 font-semibold">{d.deviceType}</span>
                                                        </td>
                                                        <td className="p-3 font-bold text-slate-700">
                                                            <span className="inline-flex items-center gap-1">
                                                                <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                                                                {d.locationLabel || 'Unknown Location'}
                                                            </span>
                                                        </td>
                                                        <td className="p-3 text-center">
                                                            <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 font-black">
                                                                {Number(d.openCount) || 1}x
                                                            </span>
                                                        </td>
                                                        <td className="p-3 text-slate-500 font-medium whitespace-nowrap">{formatTime(d.firstOpenedAt)}</td>
                                                        <td className="p-3 text-slate-700 font-bold whitespace-nowrap">{formatTime(d.lastOpenedAt)}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* Footer with Export Buttons */}
                <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            onClick={handleExportExcel}
                            disabled={devices.length === 0}
                            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                            <Download className="w-3.5 h-3.5" /> Excel
                        </button>
                        <button
                            type="button"
                            onClick={handleExportPDF}
                            disabled={devices.length === 0}
                            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                            <FileText className="w-3.5 h-3.5" /> PDF
                        </button>
                        <button
                            type="button"
                            onClick={handleExportCSV}
                            disabled={devices.length === 0}
                            className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 disabled:opacity-50 text-slate-700 text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                            <Download className="w-3.5 h-3.5" /> CSV
                        </button>
                    </div>
                    {!embedded && onClose && (
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
                        >
                            Close
                        </button>
                    )}
                </div>
            </div>
    );

    if (embedded) {
        return contentCard;
    }

    return (
        <div
            className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
            onClick={onClose}
        >
            {contentCard}
        </div>
    );
};

export default SpectatorAnalyticsModal;
