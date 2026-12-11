const jwt = require('jsonwebtoken');
const db = require('../services/dbService');

/**
 * Verifies the Bearer JWT and ensures the caller is an authenticated superadmin.
 */
const requireSuperAdmin = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

        if (!token) {
            return res.status(401).json({ message: 'Authentication required. Please log in again.' });
        }

        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET || 'secret');
        } catch (err) {
            return res.status(401).json({ message: 'Invalid or expired session. Please log in again.' });
        }

        const user = await db.getUserById(decoded.id);
        if (!user || (user.role || '').toLowerCase() !== 'superadmin') {
            return res.status(403).json({ message: 'Superadmin access required for this action.' });
        }

        req.authUser = user;
        next();
    } catch (err) {
        return res.status(500).json({ message: 'Authorization check failed.' });
    }
};

module.exports = { requireSuperAdmin };
