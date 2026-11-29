import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Monitor,
    Smartphone,
    X,
    ChevronLeft,
    ChevronRight,
    Maximize2,
    Sparkles
} from 'lucide-react';

const WEB_SCREENSHOTS = [
    {
        id: 'web-1',
        src: '/screenshots/web/1.webp',
        title: 'SuperAdmin Hub — Tournaments & Teams',
        category: 'Admin & Setup',
        desc: 'Isolated organizer workspace with tournament cards, team budgets, retained captains, and purse overview.'
    },
    {
        id: 'web-2',
        src: '/screenshots/web/2.webp',
        title: 'Players Pool & Add/Edit Modal',
        category: 'Admin & Setup',
        desc: 'Manage player pool with City / Town, Career Economy stats, 1:1 photo crop, and smart CSV bulk import.'
    },
    {
        id: 'web-3',
        src: '/screenshots/web/3.webp',
        title: 'Manage Slots & Excel Dropdown Sync',
        category: 'Admin & Setup',
        desc: 'Tier sets with unit-aware Base Price (5 L / 20 K), Demo Excel with VLOOKUP dropdowns, and 1-click player shifting.'
    },
    {
        id: 'web-4',
        src: '/screenshots/web/4.webp',
        title: 'Interactive Export Center (Excel / PDF / CSV)',
        category: 'Admin & Setup',
        desc: 'Generate Multi-Tab Excel (.xlsx) & Formatted PDF reports with per-team squad sheets, purse deductions & unsold pools.'
    },
    {
        id: 'web-5',
        src: '/screenshots/web/5.webp',
        title: 'Admin / Auctioneer Live Console',
        category: 'Live Auction',
        desc: 'Master gavel stage with player City & stats, dynamic slab increments, undo/rollback, and live Voice Room controls.'
    },
    {
        id: 'web-6',
        src: '/screenshots/web/6.webp',
        title: 'Team Owner Live Bidding Dashboard',
        category: 'Live Auction',
        desc: 'Real-time purse tracker, instant quick-bid paddles, acquired squad ledger, and live audio voice room.'
    },
    {
        id: 'web-7',
        src: '/screenshots/web/7.webp',
        title: 'Public Spectator Portal',
        category: 'Voice & Public',
        desc: 'Projector-ready live broadcast screen (/auction/:id) showing current stage player, City, live bids & team rosters.'
    },
    {
        id: 'web-8',
        src: '/screenshots/web/8.webp',
        title: 'Player Self-Registration Form',
        category: 'Admin & Setup',
        desc: 'Shareable public link (/register-player/:id) for players to submit photo, City, batting/bowling style & career stats.'
    },
    {
        id: 'web-9',
        src: '/screenshots/web/9.webp',
        title: 'Live Audio-Only WebRTC Voice Room',
        category: 'Voice & Public',
        desc: 'Cross-platform real-time voice room with Raise Hand queue, speaking waveforms, and admin Mute / Unmute All.'
    }
];

const MOBILE_SCREENSHOTS = [
    {
        id: 'mob-1',
        src: '/screenshots/mobile/1.webp',
        title: 'Admin Dashboard',
        category: 'Admin & Setup',
        desc: 'Tournament hub with quick-launch console, registration toggle, and live status controls on Android.'
    },
    {
        id: 'mob-2',
        src: '/screenshots/mobile/2.webp',
        title: 'Teams & Purse Management',
        category: 'Admin & Setup',
        desc: 'Manage franchises, budgets, retained owner-captains, and squad rosters in real time.'
    },
    {
        id: 'mob-3',
        src: '/screenshots/mobile/3.webp',
        title: 'Players Pool & Status Filters',
        category: 'Admin & Setup',
        desc: 'Filter players by All, Pending, Sold, Unsold & Injured with City, Economy stats, and quick actions.'
    },
    {
        id: 'mob-4',
        src: '/screenshots/mobile/4.webp',
        title: 'Slot Management & CSV Sync',
        category: 'Admin & Setup',
        desc: 'Create tier sets with unit-aware Base Price, import/export CSV, and shift players cleanly.'
    },
    {
        id: 'mob-5',
        src: '/screenshots/mobile/5.webp',
        title: 'Interactive Export Center',
        category: 'Admin & Setup',
        desc: 'Modern mobile bottom-sheet to download Multi-Tab Excel (.xlsx), Formatted PDF, or CSV reports.'
    },
    {
        id: 'mob-6',
        src: '/screenshots/mobile/6.webp',
        title: 'Trade, Exchange & Credentials',
        category: 'Admin & Setup',
        desc: 'Owner & Captain credentials management with City tags and post-auction franchise player trades.'
    },
    {
        id: 'mob-7',
        src: '/screenshots/mobile/7.webp',
        title: 'Auctioneer Action Console',
        category: 'Live Auction',
        desc: 'Mobile gavel controls, timer, dynamic bid increments, and zero-loss undo/rollback.'
    },
    {
        id: 'mob-8',
        src: '/screenshots/mobile/8.webp',
        title: 'Public Spectator Portal',
        category: 'Voice & Public',
        desc: 'Live mobile broadcast view with current player City & career stats, sold boards & slots explorer.'
    },
    {
        id: 'mob-9',
        src: '/screenshots/mobile/9.webp',
        title: 'Live Audio Voice Room',
        category: 'Voice & Public',
        desc: 'WebRTC audio-only room with speaker cards, Raise Hand queue, and native Speakerphone / Earpiece toggle.'
    }
];

const CATEGORIES = ['All', 'Admin & Setup', 'Live Auction', 'Voice & Public'];

const AppShowcaseGallery = ({ defaultDevice = 'web', compact = false }) => {
    const [device, setDevice] = useState(defaultDevice);
    const [category, setCategory] = useState('All');
    const [lightboxIdx, setLightboxIdx] = useState(null);

    const activeList = device === 'web' ? WEB_SCREENSHOTS : MOBILE_SCREENSHOTS;
    const filteredList = category === 'All'
        ? activeList
        : activeList.filter(item => item.category === category);

    useEffect(() => {
        setLightboxIdx(null);
    }, [device, category]);

    useEffect(() => {
        if (lightboxIdx === null) return;
        const onKey = (e) => {
            if (e.key === 'Escape') setLightboxIdx(null);
            if (e.key === 'ArrowRight') setLightboxIdx(prev => (prev + 1) % filteredList.length);
            if (e.key === 'ArrowLeft') setLightboxIdx(prev => (prev - 1 + filteredList.length) % filteredList.length);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [lightboxIdx, filteredList.length]);

    const currentItem = lightboxIdx !== null ? filteredList[lightboxIdx] : null;

    return (
        <div className={compact ? 'py-6' : 'py-14'}>
            {/* Section Header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-7 text-center md:text-left">
                <div>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[11px] font-black uppercase tracking-wider mb-2.5">
                        <Sparkles className="w-3.5 h-3.5" /> Interactive Product Tour
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight">
                        Explore the Live Web & Mobile Experience
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 font-medium mt-1 max-w-2xl mx-auto md:mx-0">
                        Preview every dashboard, live auction stage, Excel/PDF Export Center, Slot Manager, and WebRTC Voice Room before signing in.
                    </p>
                </div>

                {/* Device Switcher */}
                <div className="inline-flex w-full md:w-auto p-1 bg-slate-100 border border-slate-200 rounded-2xl shrink-0">
                    <button
                        type="button"
                        onClick={() => setDevice('web')}
                        className={`flex-1 md:flex-none justify-center px-3.5 sm:px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 transition-all cursor-pointer ${
                            device === 'web'
                                ? 'bg-slate-900 text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <Monitor className="w-3.5 h-3.5" /> Web ({WEB_SCREENSHOTS.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setDevice('mobile')}
                        className={`flex-1 md:flex-none justify-center px-3.5 sm:px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 transition-all cursor-pointer ${
                            device === 'mobile'
                                ? 'bg-slate-900 text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <Smartphone className="w-3.5 h-3.5" /> Mobile ({MOBILE_SCREENSHOTS.length})
                    </button>
                </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center justify-center md:justify-start gap-2 flex-wrap mb-6">
                {CATEGORIES.map((cat) => (
                    <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                            category === cat
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                        }`}
                    >
                        {cat}
                    </button>
                ))}
            </div>

            {/* Gallery Grid */}
            <div className={`grid gap-5 ${
                device === 'web'
                    ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            }`}>
                {filteredList.map((item, idx) => (
                    <motion.div
                        key={item.id}
                        layout
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2 }}
                        onClick={() => setLightboxIdx(idx)}
                        className="group bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs hover:shadow-lg hover:border-indigo-300 transition-all cursor-pointer flex flex-col"
                    >
                        {device === 'web' ? (
                            /* Browser Window Mockup */
                            <div className="bg-slate-100 border-b border-slate-200">
                                <div className="px-3 py-2 flex items-center justify-between bg-slate-200/70 border-b border-slate-200">
                                    <div className="flex items-center gap-1.5">
                                        <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                                    </div>
                                    <span className="text-[10px] font-mono text-slate-500 bg-white/80 px-2 py-0.5 rounded-md border border-slate-200/80">
                                        dabcricauction.vercel.app
                                    </span>
                                    <Maximize2 className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 transition-colors" />
                                </div>
                                <div className="aspect-video overflow-hidden bg-slate-900 relative">
                                    <img
                                        src={item.src}
                                        alt={item.title}
                                        loading="lazy"
                                        className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
                                    />
                                </div>
                            </div>
                        ) : (
                            /* Smartphone Frame Mockup */
                            <div className="bg-gradient-to-br from-slate-100 via-indigo-50/40 to-slate-100 p-5 flex items-center justify-center border-b border-slate-200 relative">
                                <div className="w-44 sm:w-48 rounded-[26px] p-1.5 bg-slate-900 shadow-xl border-2 border-slate-700 relative">
                                    <div className="w-14 h-1.5 bg-slate-800 rounded-full mx-auto mb-1.5" />
                                    <div className="rounded-[20px] overflow-hidden bg-white aspect-[9/19]">
                                        <img
                                            src={item.src}
                                            alt={item.title}
                                            loading="lazy"
                                            className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
                                        />
                                    </div>
                                </div>
                                <div className="absolute top-3 right-3 p-1.5 rounded-lg bg-white/85 border border-slate-200 text-slate-500 group-hover:text-indigo-600">
                                    <Maximize2 className="w-3.5 h-3.5" />
                                </div>
                            </div>
                        )}

                        <div className="p-4 flex-1 flex flex-col justify-between text-center sm:text-left">
                            <div>
                                <div className="flex items-center justify-center sm:justify-between gap-2 mb-1">
                                    <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-black uppercase">
                                        {item.category}
                                    </span>
                                    <span className="text-[10px] font-bold text-slate-400">
                                        {device === 'web' ? 'Web UI' : 'Android APK'}
                                    </span>
                                </div>
                                <h3 className="text-sm font-black text-slate-900 group-hover:text-indigo-700 transition-colors">
                                    {item.title}
                                </h3>
                                <p className="text-xs text-slate-600 font-medium mt-1 leading-relaxed">
                                    {item.desc}
                                </p>
                            </div>
                        </div>
                    </motion.div>
                ))}
            </div>

            {/* Fullscreen Interactive Lightbox */}
            <AnimatePresence>
                {currentItem && (
                    <div
                        className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
                        onClick={() => setLightboxIdx(null)}
                    >
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            transition={{ duration: 0.16 }}
                            onClick={(e) => e.stopPropagation()}
                            className="max-w-5xl w-full bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
                        >
                            {/* Lightbox Top Bar */}
                            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-4">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                        <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[10px] font-black uppercase">
                                            {device === 'web' ? 'Web Dashboard' : 'Mobile App'} • {currentItem.category}
                                        </span>
                                        <span className="text-xs text-slate-400 font-bold">
                                            {lightboxIdx + 1} / {filteredList.length}
                                        </span>
                                    </div>
                                    <h4 className="text-sm sm:text-base font-black text-white truncate mt-0.5">
                                        {currentItem.title}
                                    </h4>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setLightboxIdx(null)}
                                    className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            {/* Lightbox Image */}
                            <div className="flex-1 overflow-auto bg-slate-950 flex items-center justify-center p-4 relative min-h-[300px]">
                                <button
                                    type="button"
                                    onClick={() => setLightboxIdx((lightboxIdx - 1 + filteredList.length) % filteredList.length)}
                                    className="absolute left-3 sm:left-5 p-2.5 rounded-full bg-slate-900/80 hover:bg-indigo-600 text-white border border-slate-700 transition-colors cursor-pointer z-10"
                                >
                                    <ChevronLeft className="w-5 h-5" />
                                </button>

                                <img
                                    src={currentItem.src}
                                    alt={currentItem.title}
                                    className={`max-h-[70vh] w-auto rounded-xl shadow-2xl object-contain ${
                                        device === 'mobile' ? 'border-2 border-slate-700' : ''
                                    }`}
                                />

                                <button
                                    type="button"
                                    onClick={() => setLightboxIdx((lightboxIdx + 1) % filteredList.length)}
                                    className="absolute right-3 sm:right-5 p-2.5 rounded-full bg-slate-900/80 hover:bg-indigo-600 text-white border border-slate-700 transition-colors cursor-pointer z-10"
                                >
                                    <ChevronRight className="w-5 h-5" />
                                </button>
                            </div>

                            {/* Lightbox Footer Caption */}
                            <div className="px-5 py-3 bg-slate-900 border-t border-slate-800 text-xs text-slate-300 font-medium">
                                {currentItem.desc}
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AppShowcaseGallery;
