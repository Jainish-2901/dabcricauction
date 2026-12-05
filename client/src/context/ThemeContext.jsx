import React, { createContext, useContext, useEffect, useState } from 'react';

const THEME_STORAGE_KEY = 'dab_cric_web_theme';

const ThemeContext = createContext({
    theme: 'light',
    isDark: false,
    setTheme: () => {},
    toggleTheme: () => {},
});

const getInitialTheme = () => {
    try {
        const saved = localStorage.getItem(THEME_STORAGE_KEY);
        if (saved === 'dark' || saved === 'light') return saved;
        if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
            return 'dark';
        }
    } catch {
        // Ignore storage errors
    }
    return 'light';
};

export const ThemeProvider = ({ children }) => {
    const [theme, setThemeState] = useState(getInitialTheme);
    const isDark = theme === 'dark';

    useEffect(() => {
        const root = document.documentElement;
        root.classList.toggle('dark', isDark);
        root.setAttribute('data-theme', theme);
        root.style.colorScheme = isDark ? 'dark' : 'light';

        const metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) {
            metaTheme.setAttribute('content', isDark ? '#0b1120' : '#ffffff');
        }
        const metaAppleBar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
        if (metaAppleBar) {
            metaAppleBar.setAttribute('content', isDark ? 'black-translucent' : 'default');
        }

        try {
            localStorage.setItem(THEME_STORAGE_KEY, theme);
        } catch {
            // Ignore storage errors
        }
    }, [theme, isDark]);

    const setTheme = (next) => {
        if (next === 'dark' || next === 'light') {
            setThemeState(next);
        }
    };

    const toggleTheme = () => {
        setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
    };

    return (
        <ThemeContext.Provider value={{ theme, isDark, setTheme, toggleTheme }}>
            {children}
        </ThemeContext.Provider>
    );
};

export const useTheme = () => useContext(ThemeContext);
