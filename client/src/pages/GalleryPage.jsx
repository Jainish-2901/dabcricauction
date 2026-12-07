import React from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ArrowRight, Download } from 'lucide-react';
import PublicHeader from '../components/PublicHeader';
import PublicFooter from '../components/PublicFooter';
import AppShowcaseGallery from '../components/AppShowcaseGallery';

export default function GalleryPage() {
    return (
        <div className="relative min-h-screen bg-slate-50 text-slate-900 overflow-x-hidden flex flex-col justify-between font-sans selection:bg-blue-600 selection:text-white">
            <PublicHeader />

            <main className="flex-1 py-8 sm:py-14">
                <div className="max-w-6xl mx-auto px-4 sm:px-6">
                    {/* Hero Banner */}
                    <div className="text-center max-w-3xl mx-auto mb-6">
                        <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-black uppercase tracking-wider mb-3">
                            <Sparkles className="w-3.5 h-3.5" /> Visual Product Showcase
                        </span>
                        <h1 className="text-3xl sm:text-5xl font-black text-slate-950 tracking-tight leading-tight mb-3">
                            Dab Cric Auction <span className="text-indigo-600">Gallery</span>
                        </h1>
                        <p className="text-xs sm:text-base text-slate-700 font-medium leading-relaxed">
                            Browse every screen across our Web Dashboard and Android Mobile App — from Admin Setup, Drag-and-Drop Slots &amp; Export Center to Live Bidding, Public Spectator Streams, and WebRTC Voice Rooms.
                        </p>
                    </div>

                    {/* Full Interactive Gallery */}
                    <AppShowcaseGallery defaultDevice="web" compact={true} />

                    {/* Bottom CTA */}
                    <div className="mt-10 p-6 sm:p-8 rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white text-center flex flex-col sm:flex-row items-center justify-between gap-5 shadow-xl border border-slate-800">
                        <div className="text-center sm:text-left">
                            <h3 className="text-lg sm:text-xl font-black">Ready to Host Your Next Cricket Auction?</h3>
                            <p className="text-xs sm:text-sm text-slate-300 font-medium mt-1">
                                Launch on Laptop Web or download the Android APK for your team owners.
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-3 shrink-0">
                            <Link
                                to="/download"
                                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition-all"
                            >
                                <Download className="w-3.5 h-3.5" /> Download APK
                            </Link>
                            <Link
                                to="/register"
                                className="px-4 py-2.5 bg-white text-slate-900 hover:bg-slate-100 rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition-all"
                            >
                                Get Started <ArrowRight className="w-3.5 h-3.5" />
                            </Link>
                        </div>
                    </div>
                </div>
            </main>

            <PublicFooter />
        </div>
    );
}
