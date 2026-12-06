import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, PlayCircle, Eye } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import toast from '../lib/toast';

/**
 * Mirrors the mobile app's root SuperAdmin bottom switcher (`Admin | Console | Spectator`)
 * on mobile web viewports (< md / < lg).
 */
const SuperAdminMobileSwitcher = ({ active = 'admin', tournamentId = '', className = 'md:hidden' }) => {
    const { user } = useAuth();
    const navigate = useNavigate();

    if ((user?.role || '').toLowerCase() !== 'superadmin') return null;

    const handleGoConsole = () => {
        if (!tournamentId) {
            toast.warning('Select or create a tournament first.');
            return;
        }
        navigate(`/admin/console/${tournamentId}`);
    };

    const handleGoSpectator = () => {
        if (!tournamentId) {
            toast.warning('Select or create a tournament first.');
            return;
        }
        navigate(`/auction/${tournamentId}`);
    };

    return (
        <div className={`${className} fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 pt-1 pb-[max(0.4rem,env(safe-area-inset-bottom))]`}>
            <div className="grid grid-cols-3 gap-2 max-w-md mx-auto">
                <button
                    type="button"
                    onClick={() => navigate('/admin')}
                    className={`flex flex-col items-center justify-center py-1 rounded-xl transition-all ${
                        active === 'admin' ? 'text-blue-600 bg-blue-50/90' : 'text-slate-500'
                    }`}
                >
                    <Shield className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-[9.5px] font-extrabold mt-0.5">Admin</span>
                </button>

                <button
                    type="button"
                    onClick={handleGoConsole}
                    className={`flex flex-col items-center justify-center py-1 rounded-xl transition-all ${
                        active === 'console' ? 'text-blue-600 bg-blue-50/90' : 'text-slate-500'
                    }`}
                >
                    <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-[9.5px] font-extrabold mt-0.5">Console</span>
                </button>

                <button
                    type="button"
                    onClick={handleGoSpectator}
                    className={`flex flex-col items-center justify-center py-1 rounded-xl transition-all ${
                        active === 'spectator' ? 'text-blue-600 bg-blue-50/90' : 'text-slate-500'
                    }`}
                >
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-[9.5px] font-extrabold mt-0.5">Spectator</span>
                </button>
            </div>
        </div>
    );
};

export default SuperAdminMobileSwitcher;
