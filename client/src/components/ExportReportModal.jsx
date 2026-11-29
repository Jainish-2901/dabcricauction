import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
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
    CheckCircle2,
    Sparkles,
    Loader2
} from 'lucide-react';
import {
    exportTournamentSummaryExcel,
    exportTournamentSummaryPDF,
    exportPlayersExcel,
    exportPlayersPDF,
    exportTeamsExcel,
    exportTeamsPDF,
    exportTeamsCSVClient,
    exportSlotsExcel,
    exportSlotsPDF,
    exportSlotsCSVClient
} from '../utils/reportExporter';
import { exportTournamentSummaryCSVClient, exportTournamentPlayersCSVClient } from '../utils/csvExport';
import toast from '../lib/toast';

const REPORT_TYPES = [
    {
        id: 'summary',
        title: 'Tournament Summary',
        subtitle: 'Overview, Purse Balance, Per-Team Squads, Unsold & Pending',
        icon: Trophy,
        accent: 'indigo'
    },
    {
        id: 'teams',
        title: 'Teams & Purse',
        subtitle: 'Franchise Budgets, Retained Captains & Squad Sheets',
        icon: Shield,
        accent: 'blue'
    },
    {
        id: 'players',
        title: 'Players Directory',
        subtitle: 'All, Sold, Unsold & Pending Pools with Career Stats & City',
        icon: Users,
        accent: 'emerald'
    },
    {
        id: 'slots',
        title: 'Slots & Sets',
        subtitle: 'Tier Sets, Base Prices & Assigned Player Lists',
        icon: Layers,
        accent: 'purple'
    }
];

const FORMAT_OPTIONS = [
    {
        id: 'excel',
        title: 'Multi-Tab Excel (.xlsx)',
        desc: 'Formatted tables, separate sheet per team/pool, auto unit conversion & purse totals',
        badge: 'RECOMMENDED',
        icon: FileSpreadsheet,
        bg: 'from-emerald-500/10 to-teal-500/5 border-emerald-200 hover:border-emerald-400',
        iconBg: 'bg-emerald-100 text-emerald-700',
        btn: 'bg-emerald-600 hover:bg-emerald-700'
    },
    {
        id: 'pdf',
        title: 'Formatted PDF (.pdf)',
        desc: 'Print-ready landscape/portrait report with tournament info, team balance sheets & unsold pages',
        badge: 'PRINT READY',
        icon: FileText,
        bg: 'from-rose-500/10 to-orange-500/5 border-rose-200 hover:border-rose-400',
        iconBg: 'bg-rose-100 text-rose-700',
        btn: 'bg-rose-600 hover:bg-rose-700'
    },
    {
        id: 'csv',
        title: 'Raw CSV (.csv)',
        desc: 'Lightweight comma-separated spreadsheet compatible with Google Sheets & Excel import',
        badge: 'DATA FEED',
        icon: Table2,
        bg: 'from-slate-500/10 to-slate-500/5 border-slate-200 hover:border-slate-400',
        iconBg: 'bg-slate-100 text-slate-700',
        btn: 'bg-slate-800 hover:bg-slate-900'
    }
];

const ExportReportModal = ({
    isOpen,
    onClose,
    initialType = 'summary',
    tournament,
    teams = [],
    players = [],
    users = [],
    slots = [],
    onLoadContext
}) => {
    const [selectedType, setSelectedType] = useState(initialType);
    const [exportingFormat, setExportingFormat] = useState(null);
    const [lastDone, setLastDone] = useState(null);

    useEffect(() => {
        if (isOpen) {
            setSelectedType(initialType || 'summary');
            setLastDone(null);
            setExportingFormat(null);
        }
    }, [isOpen, initialType]);

    if (!isOpen) return null;

    const handleRunExport = async (format) => {
        setExportingFormat(format);
        setLastDone(null);
        try {
            const ctx = onLoadContext
                ? await onLoadContext(tournament?._id)
                : { tournament, teams, players, users, slots };

            if (selectedType === 'summary') {
                if (format === 'excel') await exportTournamentSummaryExcel(ctx);
                else if (format === 'pdf') exportTournamentSummaryPDF(ctx);
                else await exportTournamentSummaryCSVClient(ctx.tournament?._id, ctx);
            } else if (selectedType === 'teams') {
                if (format === 'excel') await exportTeamsExcel(ctx);
                else if (format === 'pdf') exportTeamsPDF(ctx);
                else exportTeamsCSVClient(ctx);
            } else if (selectedType === 'players') {
                if (format === 'excel') await exportPlayersExcel(ctx);
                else if (format === 'pdf') exportPlayersPDF(ctx);
                else await exportTournamentPlayersCSVClient(ctx.tournament?._id, ctx);
            } else if (selectedType === 'slots') {
                if (format === 'excel') await exportSlotsExcel(ctx);
                else if (format === 'pdf') exportSlotsPDF(ctx);
                else exportSlotsCSVClient(ctx);
            }

            setLastDone(format);
            toast.success(`${selectedType.toUpperCase()} ${format.toUpperCase()} downloaded!`);
        } catch (err) {
            toast.error('Export failed: ' + (err?.message || 'Unknown error'));
        } finally {
            setExportingFormat(null);
        }
    };

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
                <motion.div
                    initial={{ opacity: 0, scale: 0.96, y: 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: 12 }}
                    transition={{ duration: 0.18 }}
                    className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
                >
                    {/* Header */}
                    <div className="px-6 py-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center">
                                <Sparkles className="w-5 h-5 text-amber-300" />
                            </div>
                            <div>
                                <h3 className="text-base font-black tracking-tight">Interactive Export Center</h3>
                                <p className="text-xs text-slate-300 font-medium">
                                    {tournament?.name || 'Tournament'} • {teams.length} Teams • {players.length} Players • {slots.length} Slots
                                </p>
                            </div>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>

                    <div className="p-6 space-y-6">
                        {/* Step 1: Choose Report Scope */}
                        <div>
                            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2.5">
                                1. Select Report Module
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {REPORT_TYPES.map((rt) => {
                                    const Icon = rt.icon;
                                    const active = selectedType === rt.id;
                                    return (
                                        <button
                                            key={rt.id}
                                            type="button"
                                            onClick={() => setSelectedType(rt.id)}
                                            className={`text-left p-3.5 rounded-2xl border-2 transition-all flex items-start gap-3 ${
                                                active
                                                    ? 'border-indigo-600 bg-indigo-50/70 shadow-xs'
                                                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                                            }`}
                                        >
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                                active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                                            }`}>
                                                <Icon className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                    <span className={`text-xs font-black ${active ? 'text-indigo-950' : 'text-slate-800'}`}>
                                                        {rt.title}
                                                    </span>
                                                    {active && <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                                                </div>
                                                <p className="text-[11px] text-slate-500 font-medium leading-snug mt-0.5">
                                                    {rt.subtitle}
                                                </p>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Step 2: Choose Format & Download */}
                        <div>
                            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2.5">
                                2. Choose Format & Download
                            </label>
                            <div className="space-y-2.5">
                                {FORMAT_OPTIONS.map((fmt) => {
                                    const Icon = fmt.icon;
                                    const isBusy = exportingFormat === fmt.id;
                                    const isDone = lastDone === fmt.id;
                                    return (
                                        <div
                                            key={fmt.id}
                                            className={`p-3.5 rounded-2xl border bg-gradient-to-r ${fmt.bg} flex items-center justify-between gap-4 transition-all`}
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${fmt.iconBg}`}>
                                                    <Icon className="w-5 h-5" />
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-xs font-black text-slate-900">{fmt.title}</span>
                                                        <span className="px-1.5 py-0.5 text-[9px] font-black rounded bg-white/80 text-slate-700 border border-slate-200">
                                                            {fmt.badge}
                                                        </span>
                                                    </div>
                                                    <p className="text-[11px] text-slate-600 font-medium mt-0.5 truncate">
                                                        {fmt.desc}
                                                    </p>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                disabled={!!exportingFormat}
                                                onClick={() => handleRunExport(fmt.id)}
                                                className={`px-4 py-2 rounded-xl text-white text-xs font-black inline-flex items-center gap-1.5 shrink-0 shadow-xs transition-all disabled:opacity-60 cursor-pointer ${fmt.btn}`}
                                            >
                                                {isBusy ? (
                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                ) : isDone ? (
                                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                                ) : (
                                                    <Download className="w-3.5 h-3.5" />
                                                )}
                                                {isBusy ? 'Generating...' : isDone ? 'Downloaded' : 'Download'}
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
};

export default ExportReportModal;
