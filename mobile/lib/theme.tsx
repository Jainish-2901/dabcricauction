import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { useColorScheme, Appearance, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface ThemeColors {
    bg: string;
    card: string;
    cardAlt: string;
    border: string;
    text: string;
    subText: string;
    muted: string;
    inputBg: string;
    headerBg: string;
    tabBarBg: string;
    tabActiveBg: string;
    primary: string;
    primarySoft: string;
}

const LIGHT_COLORS: ThemeColors = {
    bg: '#f8fafc',
    card: '#ffffff',
    cardAlt: '#f1f5f9',
    border: '#e2e8f0',
    text: '#0f172a',
    subText: '#475569',
    muted: '#64748b',
    inputBg: '#f8fafc',
    headerBg: '#ffffff',
    tabBarBg: '#ffffff',
    tabActiveBg: '#eff6ff',
    primary: '#2563eb',
    primarySoft: '#dbeafe'
};

const DARK_COLORS: ThemeColors = {
    bg: '#0b1120',
    card: '#111827',
    cardAlt: '#1e293b',
    border: '#1f2937',
    text: '#f8fafc',
    subText: '#cbd5e1',
    muted: '#94a3b8',
    inputBg: '#1e293b',
    headerBg: '#0f172a',
    tabBarBg: '#0f172a',
    tabActiveBg: '#1e293b',
    primary: '#3b82f6',
    primarySoft: '#1e3a8a'
};

const THEME_STORAGE_KEY = '@dab_cric_auction_theme_mode_v1';

interface ThemeContextValue {
    isDark: boolean;
    themeMode: ThemeMode;
    setThemeMode: (mode: ThemeMode) => void;
    colors: ThemeColors;
}

const ThemeContext = createContext<ThemeContextValue>({
    isDark: false,
    themeMode: 'system',
    setThemeMode: () => {},
    colors: LIGHT_COLORS
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const systemScheme = useColorScheme();
    const [themeMode, setThemeModeState] = useState<ThemeMode>('system');

    useEffect(() => {
        AsyncStorage.getItem(THEME_STORAGE_KEY)
            .then((saved) => {
                if (saved === 'light' || saved === 'dark' || saved === 'system') {
                    setThemeModeState(saved);
                }
            })
            .catch(() => {});
    }, []);

    const setThemeMode = (mode: ThemeMode) => {
        setThemeModeState(mode);
        AsyncStorage.setItem(THEME_STORAGE_KEY, mode).catch(() => {});
    };

    const resolvedScheme =
        themeMode === 'system'
            ? (systemScheme || Appearance.getColorScheme() || 'light')
            : themeMode;

    const isDark = resolvedScheme === 'dark';

    const value = useMemo<ThemeContextValue>(() => ({
        isDark,
        themeMode,
        setThemeMode,
        colors: isDark ? DARK_COLORS : LIGHT_COLORS
    }), [isDark, themeMode]);

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useAppTheme = () => useContext(ThemeContext);

const DARK_BG_MAP: Record<string, string> = {
    '#ffffff': '#111827',
    '#fff': '#111827',
    'white': '#111827',
    '#f8fafc': '#0f172a',
    '#f9fafb': '#0f172a',
    '#f1f5f9': '#1e293b',
    '#f3f4f6': '#1e293b',
    '#e2e8f0': '#334155',
    '#e5e7eb': '#334155',
    '#eff6ff': '#1e3a8a',
    '#dbeafe': '#1e3a8a',
    '#f0fdf4': '#064e3b',
    '#ecfdf5': '#064e3b',
    '#dcfce7': '#064e3b',
    '#fffbeb': '#451a03',
    '#fef3c7': '#451a03',
    '#fef9c3': '#451a03',
    '#fff1f2': '#4c0519',
    '#ffe4e6': '#4c0519',
    '#fee2e2': '#4c0519',
    '#faf5ff': '#2e1065',
    '#f3e8ff': '#2e1065',
    '#f0f9ff': '#0c4a6e',
    '#e0f2fe': '#0c4a6e'
};

const DARK_BORDER_MAP: Record<string, string> = {
    '#e2e8f0': '#334155',
    '#cbd5e1': '#334155',
    '#f1f5f9': '#1e293b',
    '#e5e7eb': '#334155',
    '#d1d5db': '#334155',
    '#ffffff': '#1e293b',
    '#fff': '#1e293b',
    '#bfdbfe': '#1d4ed8',
    '#93c5fd': '#1d4ed8',
    '#bbf7d0': '#047857',
    '#a7f3d0': '#047857',
    '#fde68a': '#b45309',
    '#fcd34d': '#b45309',
    '#fecdd3': '#be123c',
    '#fecaca': '#be123c',
    '#e9d5ff': '#6d28d9',
    '#ddd6fe': '#6d28d9'
};

const DARK_TEXT_MAP: Record<string, string> = {
    '#0f172a': '#f8fafc',
    '#111827': '#f8fafc',
    '#000000': '#f8fafc',
    '#000': '#f8fafc',
    '#1e293b': '#f8fafc',
    '#334155': '#cbd5e1',
    '#475569': '#cbd5e1',
    '#64748b': '#94a3b8',
    '#6b7280': '#94a3b8',
    '#2563eb': '#60a5fa',
    '#1d4ed8': '#60a5fa',
    '#0369a1': '#38bdf8',
    '#059669': '#34d399',
    '#047857': '#34d399',
    '#15803d': '#34d399',
    '#16a34a': '#34d399',
    '#b45309': '#fbbf24',
    '#92400e': '#fbbf24',
    '#d97706': '#fbbf24',
    '#be123c': '#fb7185',
    '#e11d48': '#fb7185',
    '#dc2626': '#fb7185',
    '#7e22ce': '#c084fc',
    '#6d28d9': '#c084fc'
};

const BORDER_KEYS = ['borderColor', 'borderTopColor', 'borderBottomColor', 'borderLeftColor', 'borderRightColor'] as const;

export const transformStylesForDark = <T extends Record<string, any>>(rawStyles: T, isDark: boolean): T => {
    if (!isDark) return StyleSheet.create(rawStyles);
    const mapped: any = {};
    for (const key of Object.keys(rawStyles)) {
        const entry: any = { ...(rawStyles as any)[key] };
        if (typeof entry.backgroundColor === 'string') {
            const bgLower = entry.backgroundColor.trim().toLowerCase();
            if (DARK_BG_MAP[bgLower]) {
                entry.backgroundColor = DARK_BG_MAP[bgLower];
            }
        }
        for (const bk of BORDER_KEYS) {
            if (typeof entry[bk] === 'string') {
                const bLower = entry[bk].trim().toLowerCase();
                if (DARK_BORDER_MAP[bLower]) {
                    entry[bk] = DARK_BORDER_MAP[bLower];
                }
            }
        }
        if (typeof entry.color === 'string') {
            const cLower = entry.color.trim().toLowerCase();
            if (DARK_TEXT_MAP[cLower]) {
                entry.color = DARK_TEXT_MAP[cLower];
            }
        }
        mapped[key] = entry;
    }
    return StyleSheet.create(mapped);
};

export const useThemedStyles = <T extends Record<string, any>>(rawStyles: T): T => {
    const { isDark } = useAppTheme();
    return useMemo(() => transformStylesForDark(rawStyles, isDark), [rawStyles, isDark]);
};

