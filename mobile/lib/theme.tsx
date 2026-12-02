import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { useColorScheme, Appearance } from 'react-native';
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
