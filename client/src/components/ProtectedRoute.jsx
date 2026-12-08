import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const ProtectedRoute = ({ children, role }) => {
    const { user, loading } = useAuth();

    if (loading) {
        return (
            <div className="min-h-screen bg-slate-900 flex items-center justify-center">
                <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
            </div>
        );
    }

    if (!user) {
        return <Navigate to="/login" replace />;
    }

    if (role) {
        const roles = (Array.isArray(role) ? role : [role]).map(r => r.toLowerCase());
        if (!roles.includes((user.role || '').toLowerCase())) {
            return <Navigate to="/" replace />;
        }
    }

    return children;
};

export default ProtectedRoute;
