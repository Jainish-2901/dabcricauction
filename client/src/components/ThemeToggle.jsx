import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

const ThemeToggle = () => {
    const { isDark, toggleTheme } = useTheme();

    return (
        <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className={`fixed bottom-20 right-3 md:bottom-5 md:right-5 z-[60] flex items-center gap-1.5 px-3 py-2 rounded-full border shadow-lg backdrop-blur-md transition-all cursor-pointer active:scale-95 ${
                isDark
                    ? 'bg-slate-800/95 border-slate-700 text-amber-300 hover:bg-slate-700'
                    : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
        >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
            <span className="text-[11px] font-black tracking-wide">
                {isDark ? 'Light' : 'Dark'}
            </span>
        </button>
    );
};

export default ThemeToggle;
