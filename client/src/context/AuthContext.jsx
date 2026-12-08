import React, { createContext, useContext, useState, useEffect } from 'react';

const AuthContext = createContext();

export const getDashboardPath = (user) => {
    if (!user) return '/login';
    const role = (user.role || '').toLowerCase();
    const tourneyId = typeof user.tournamentId === 'object' ? user.tournamentId?._id : user.tournamentId;
    if (role === 'superadmin') return '/admin';
    if (role === 'team_owner') return '/owner/dashboard';
    if (role === 'auctioneer') return '/auctioneer/dashboard';
    if (role === 'viewer' && tourneyId) return `/admin/console/${tourneyId}`;
    return '/';
};

const parseStoredUser = () => {
    try {
        if (typeof window === 'undefined') return null;
        const savedUser = localStorage.getItem('user');
        if (!savedUser || savedUser === 'undefined' || savedUser === 'null') return null;
        const parsed = JSON.parse(savedUser);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
        console.warn('Failed to parse saved user:', e);
        return null;
    }
};

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(parseStoredUser);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const handleStorage = (e) => {
            if (e.key === 'user') {
                setUser(parseStoredUser());
            }
        };
        window.addEventListener('storage', handleStorage);
        return () => window.removeEventListener('storage', handleStorage);
    }, []);

    const login = (userData, token) => {
        if (!userData) return;
        setUser(userData);
        localStorage.setItem('user', JSON.stringify(userData));
        if (token) localStorage.setItem('token', token);
    };

    const logout = () => {
        setUser(null);
        localStorage.removeItem('user');
        localStorage.removeItem('token');
    };

    const updateUser = (updatedFields) => {
        setUser(prev => {
            const next = { ...(prev || {}), ...updatedFields };
            localStorage.setItem('user', JSON.stringify(next));
            return next;
        });
    };

    return (
        <AuthContext.Provider value={{ user, login, logout, updateUser, loading }}>
            {!loading && children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => useContext(AuthContext);
