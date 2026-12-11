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

const CHART_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#f43f5e', '#06b6d4'];

const renderAnalyticsChartsPng = (deviceBreakdown = [], locationBreakdown = [], osBreakdown = []) => {
    if (typeof document === 'undefined') return null;
    const width = 1200;
    const height = 340;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    const drawCard = (x, y, w, h, title) => {
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 16);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#475569';
        ctx.font = 'bold 15px sans-serif';
        ctx.fillText(title, x + 20, y + 30);
    };

    // Panel 1: Device Type Donut Chart
    drawCard(10, 10, 380, 320, 'DEVICE TYPE DISTRIBUTION');
    const totalDev = deviceBreakdown.reduce((s, d) => s + (Number(d.opens) || 0), 0) || 1;
    let startAngle = -Math.PI / 2;
    const cx = 115;
    const cy = 175;
    const rOuter = 74;
    const rInner = 42;
    if (deviceBreakdown.length === 0) {
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
        ctx.fill();
    } else {
        deviceBreakdown.forEach((d, idx) => {
            const slice = ((Number(d.opens) || 0) / totalDev) * Math.PI * 2;
            ctx.fillStyle = CHART_COLORS[idx % CHART_COLORS.length];
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, rOuter, startAngle, startAngle + slice);
            ctx.closePath();
            ctx.fill();
            startAngle += slice;
        });
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(totalDev), cx, cy + 2);
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('OPENS', cx, cy + 18);
    ctx.textAlign = 'left';

    deviceBreakdown.slice(0, 5).forEach((d, idx) => {
        const ly = 110 + idx * 36;
        const pct = Math.round(((Number(d.opens) || 0) / totalDev) * 100);
        ctx.fillStyle = CHART_COLORS[idx % CHART_COLORS.length];
        ctx.fillRect(210, ly - 10, 12, 12);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(`${d.deviceType || 'Other'}`, 230, ly);
        ctx.fillStyle = '#64748b';
        ctx.font = '12px sans-serif';
        ctx.fillText(`${d.opens || 0} opens (${pct}%)`, 230, ly + 16);
    });

    // Panel 2: Top Locations Bar Chart
    drawCard(410, 10, 380, 320, 'TOP LOCATIONS (BY OPENS)');
    const topLocs = locationBreakdown.slice(0, 6);
    const maxLoc = Math.max(1, ...topLocs.map(l => Number(l.opens) || 0));
    topLocs.forEach((l, idx) => {
        const y = 65 + idx * 42;
        const val = Number(l.opens) || 0;
        const barW = Math.max(8, Math.round((val / maxLoc) * 210));
        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 12px sans-serif';
        const lbl = String(l.location || 'Unknown').slice(0, 22);
        ctx.fillText(lbl, 430, y);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(430, y + 7, 210, 14);
        ctx.fillStyle = CHART_COLORS[idx % CHART_COLORS.length];
        ctx.fillRect(430, y + 7, barW, 14);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText(`${val}`, 652, y + 18);
    });

    // Panel 3: OS / Platform Bar Chart
    drawCard(810, 10, 380, 320, 'OS / PLATFORM BREAKDOWN');
    const topOs = osBreakdown.slice(0, 6);
    const maxOs = Math.max(1, ...topOs.map(o => Number(o.opens) || 0));
    topOs.forEach((o, idx) => {
        const y = 65 + idx * 42;
        const val = Number(o.opens) || 0;
        const barW = Math.max(8, Math.round((val / maxOs) * 210));
        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText(String(o.os || 'Unknown').slice(0, 22), 830, y);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(830, y + 7, 210, 14);
        ctx.fillStyle = CHART_COLORS[(idx + 2) % CHART_COLORS.length];
        ctx.fillRect(830, y + 7, barW, 14);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText(`${val}`, 1052, y + 18);
    });

    return canvas.toDataURL('image/png');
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
    const deviceBreakdown = Array.isArray(data?.deviceBreakdown) ? data.deviceBreakdown : [];
    const locationBreakdown = Array.isArray(data?.locationBreakdown) ? data.locationBreakdown : [];
    const osBreakdown = Object.values(
        devices.reduce((acc, d) => {
            const key = d.os || 'Unknown';
            if (!acc[key]) acc[key] = { os: key, devices: 0, opens: 0 };
            acc[key].devices += 1;
            acc[key].opens += Number(d.openCount) || 1;
            return acc;
        }, {})
    ).sort((a, b) => b.opens - a.opens);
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
        const peakLive = Math.max(Number(data?.peakLiveViewers || 0), Number(data?.liveViewers || 0));

        // Sheet 1: Visual Charts & Summary Breakdown
        const chartSheet = wb.addWorksheet('Charts & Summary');
        chartSheet.addRow([`${tournamentName || data?.tournamentName || 'Tournament'} - Spectator Analytics Visual Report`]);
        chartSheet.addRow([
            `Total Views: ${data?.totalViews || 0}`,
            `Unique Devices: ${data?.uniqueDevices || 0}`,
            `Live Watching: ${data?.liveViewers || 0}`,
            `Highest Live Viewers: ${peakLive}`,
            `Generated: ${new Date().toLocaleString()}`
        ]);
        chartSheet.addRow([]);

        const chartPng = renderAnalyticsChartsPng(deviceBreakdown, locationBreakdown, osBreakdown);
        if (chartPng) {
            const imgId = wb.addImage({ base64: chartPng, extension: 'png' });
            chartSheet.addImage(imgId, {
                tl: { col: 0, row: 3 },
                ext: { width: 920, height: 260 }
            });
            for (let r = 4; r <= 18; r++) chartSheet.addRow([]);
        }

        const devHeader = chartSheet.addRow(['Device Type', 'Unique Devices', 'Total Opens']);
        devHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        devHeader.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }; });
        deviceBreakdown.forEach(d => chartSheet.addRow([d.deviceType, d.devices, d.opens]));
        chartSheet.addRow([]);

        const locHeader = chartSheet.addRow(['Top Location', 'Unique Devices', 'Total Opens']);
        locHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        locHeader.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } }; });
        locationBreakdown.forEach(l => chartSheet.addRow([l.location, l.devices, l.opens]));
        chartSheet.columns.forEach(col => { col.width = 24; });

        // Sheet 2: Full Device Logs
        const ws = wb.addWorksheet('Device Logs');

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
        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const peakLive = Math.max(Number(data?.peakLiveViewers || 0), Number(data?.liveViewers || 0));
        const titleStr = `${tournamentName || data?.tournamentName || 'Tournament'} — Spectator Analytics`;

        // 1. Dark Navy Header Banner + Blue Accent Line
        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, pageWidth, 24, 'F');
        doc.setFillColor(37, 99, 235);
        doc.rect(0, 24, pageWidth, 1.2, 'F');

        doc.setTextColor(255, 255, 255);
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text(titleStr, 14, 11.5);

        doc.setFontSize(8.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(203, 213, 225);
        doc.text(`Dab Cric Auction  •  Live Spectator & Device Tracking  •  Exported: ${new Date().toLocaleString()}`, 14, 18.5);

        // 2. 5 Styled KPI Summary Cards
        const kpis = [
            { label: 'TOTAL OPENS', value: Number(data?.totalViews || 0).toLocaleString(), bg: [248, 250, 252], border: [203, 213, 225], accent: [71, 85, 105], text: [15, 23, 42] },
            { label: 'UNIQUE DEVICES', value: Number(data?.uniqueDevices || 0).toLocaleString(), bg: [239, 246, 255], border: [191, 219, 254], accent: [37, 99, 235], text: [30, 58, 138] },
            { label: 'LIVE WATCHING', value: String(Number(data?.liveViewers || 0)), bg: [236, 253, 245], border: [167, 243, 208], accent: [5, 150, 105], text: [6, 95, 70] },
            { label: 'HIGHEST LIVE', value: String(peakLive), bg: [255, 251, 235], border: [253, 230, 138], accent: [217, 119, 6], text: [120, 53, 15] },
            { label: 'TOP LOCATION', value: String(locationBreakdown?.[0]?.location || 'N/A').slice(0, 20), bg: [250, 245, 255], border: [233, 213, 255], accent: [124, 58, 237], text: [88, 28, 135] }
        ];
        const cardGap = 4;
        const cardW = (pageWidth - 28 - cardGap * 4) / 5;
        kpis.forEach((k, idx) => {
            const x = 14 + idx * (cardW + cardGap);
            const y = 29;
            doc.setFillColor(...k.bg);
            doc.setDrawColor(...k.border);
            doc.roundedRect(x, y, cardW, 17, 2.5, 2.5, 'FD');
            doc.setFillColor(...k.accent);
            doc.roundedRect(x, y, cardW, 1.5, 1, 1, 'F');
            doc.setFontSize(7);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(...k.accent);
            doc.text(k.label, x + 3.5, y + 6.5);
            doc.setFontSize(idx === 4 ? 9.5 : 12.5);
            doc.setTextColor(...k.text);
            doc.text(k.value, x + 3.5, y + 13.5);
        });

        // 3. Embedded Visual Charts Card
        let tableStartY = 51;
        const chartPng = renderAnalyticsChartsPng(deviceBreakdown, locationBreakdown, osBreakdown);
        if (chartPng) {
            doc.addImage(chartPng, 'PNG', 14, 50, pageWidth - 28, 76);
            tableStartY = 131;
        }

        // 4. Styled Per-Device Table
        autoTable(doc, {
            startY: tableStartY,
            head: [['#', 'Device', 'OS', 'Browser', 'City', 'State', 'Country', 'Opens', 'First Opened', 'Last Opened']],
            body: devices.map((d, i) => [
                i + 1,
                d.deviceType || 'Desktop',
                d.os || '-',
                d.browser || '-',
                d.city || '-',
                d.region || '-',
                d.country || '-',
                `${Number(d.openCount) || 1}x`,
                formatTime(d.firstOpenedAt),
                formatTime(d.lastOpenedAt)
            ]),
            theme: 'grid',
            styles: { fontSize: 7.8, cellPadding: 2.3, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.2 },
            headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8, fontStyle: 'bold' },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            columnStyles: {
                0: { halign: 'center', cellWidth: 10, fontStyle: 'bold', textColor: [100, 116, 139] },
                7: { halign: 'center', fontStyle: 'bold', textColor: [29, 78, 216] }
            },
            margin: { left: 14, right: 14, bottom: 14 }
        });

        // 5. Page Footer on all pages
        const totalPages = doc.internal.getNumberOfPages();
        for (let p = 1; p <= totalPages; p++) {
            doc.setPage(p);
            doc.setFontSize(7.5);
            doc.setTextColor(148, 163, 184);
            doc.text('Dab Cric Auction • Spectator Analytics Report', 14, pageHeight - 6);
            doc.text(`Page ${p} of ${totalPages}`, pageWidth - 14, pageHeight - 6, { align: 'right' });
        }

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

                            {/* Graphical Representation (Donut & Bar Charts) */}
                            {(deviceBreakdown.length > 0 || locationBreakdown.length > 0) && (() => {
                                const totalOpensAll = deviceBreakdown.reduce((s, d) => s + (Number(d.opens) || 0), 0) || 1;
                                const maxLocOpens = Math.max(1, ...locationBreakdown.slice(0, 6).map(l => Number(l.opens) || 0));
                                const maxOsOpens = Math.max(1, ...osBreakdown.slice(0, 5).map(o => Number(o.opens) || 0));
                                let cumPct = 0;
                                const donutSegments = deviceBreakdown.map((d, idx) => {
                                    const pct = ((Number(d.opens) || 0) / totalOpensAll) * 100;
                                    const offset = 25 - cumPct;
                                    cumPct += pct;
                                    return { ...d, pct, offset, color: CHART_COLORS[idx % CHART_COLORS.length] };
                                });

                                return (
                                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                                        {/* 1. Device Type Donut Chart */}
                                        <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200">
                                            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-3">Device Distribution</h4>
                                            <div className="flex items-center gap-4">
                                                <div className="relative w-24 h-24 shrink-0">
                                                    <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
                                                        <circle cx="18" cy="18" r="15.915" fill="transparent" stroke="#e2e8f0" strokeWidth="4.2" />
                                                        {donutSegments.map((seg) => (
                                                            <circle
                                                                key={seg.deviceType}
                                                                cx="18"
                                                                cy="18"
                                                                r="15.915"
                                                                fill="transparent"
                                                                stroke={seg.color}
                                                                strokeWidth="4.2"
                                                                strokeDasharray={`${seg.pct} ${100 - seg.pct}`}
                                                                strokeDashoffset={seg.offset}
                                                            />
                                                        ))}
                                                    </svg>
                                                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                                                        <span className="text-sm font-black text-slate-900 leading-none">{totalOpensAll}</span>
                                                        <span className="text-[9px] font-bold text-slate-400 uppercase mt-0.5">Opens</span>
                                                    </div>
                                                </div>
                                                <div className="flex-1 min-w-0 space-y-1.5">
                                                    {donutSegments.map((seg) => (
                                                        <div key={seg.deviceType} className="flex items-center justify-between text-xs gap-2">
                                                            <span className="flex items-center gap-1.5 font-bold text-slate-700 truncate">
                                                                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                                                                {seg.deviceType}
                                                            </span>
                                                            <span className="font-black text-slate-900 shrink-0">
                                                                {Math.round(seg.pct)}% <span className="text-[10px] font-semibold text-slate-400">({seg.opens})</span>
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>

                                        {/* 2. Top Locations Bar Chart */}
                                        <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200">
                                            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-2.5">Top Locations (Bar Chart)</h4>
                                            <div className="space-y-2">
                                                {locationBreakdown.slice(0, 5).map((l, idx) => {
                                                    const pct = Math.round(((Number(l.opens) || 0) / maxLocOpens) * 100);
                                                    return (
                                                        <div key={l.location}>
                                                            <div className="flex items-center justify-between text-[11px] mb-0.5 gap-2">
                                                                <span className="font-bold text-slate-700 truncate">{l.location}</span>
                                                                <span className="font-black text-slate-900 shrink-0">{l.opens} opens</span>
                                                            </div>
                                                            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                                                                <div
                                                                    className="h-full rounded-full transition-all"
                                                                    style={{ width: `${pct}%`, backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                                                                />
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* 3. OS / Platform Bar Chart */}
                                        <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200">
                                            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-2.5">OS / Platform Breakdown</h4>
                                            <div className="space-y-2">
                                                {osBreakdown.slice(0, 5).map((o, idx) => {
                                                    const pct = Math.round(((Number(o.opens) || 0) / maxOsOpens) * 100);
                                                    return (
                                                        <div key={o.os}>
                                                            <div className="flex items-center justify-between text-[11px] mb-0.5 gap-2">
                                                                <span className="font-bold text-slate-700 truncate">{o.os}</span>
                                                                <span className="font-black text-slate-900 shrink-0">{o.opens} opens</span>
                                                            </div>
                                                            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                                                                <div
                                                                    className="h-full rounded-full transition-all"
                                                                    style={{ width: `${pct}%`, backgroundColor: CHART_COLORS[(idx + 2) % CHART_COLORS.length] }}
                                                                />
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}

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
