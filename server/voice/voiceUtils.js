const jwt = require('jsonwebtoken');
const db = require('../services/dbService');

const MODERATOR_ROLES = new Set(['superadmin', 'admin', 'auctioneer']);

/**
 * Resolves a human-readable role label from the DB user role.
 */
function getRoleLabel(role) {
    switch (role) {
        case 'superadmin':
        case 'admin':
            return 'Admin';
        case 'auctioneer':
            return 'Auctioneer';
        case 'viewer':
            return 'Member';
        default:
            return 'Owner';
    }
}

/**
 * Authenticates a socket user for voice room access using JWT or mobile Supabase auth token.
 * Never trusts client-supplied role, name, or tournament membership.
 *
 * @param {object} params
 * @param {string} [params.token]
 * @param {string} [params.userId]
 * @param {string} params.tournamentId
 * @returns {Promise<{ ok: boolean, error?: string, user?: object }>}
 */
async function authenticateVoiceUser({ token, userId, tournamentId }) {
    if (!tournamentId || typeof tournamentId !== 'string') {
        return { ok: false, error: 'Invalid auction room ID.' };
    }

    let resolvedUserId = null;

    if (token && typeof token === 'string') {
        const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
        if (cleanToken.startsWith('sb_auth_token_')) {
            resolvedUserId = cleanToken.slice('sb_auth_token_'.length);
        } else {
            try {
                const decoded = jwt.verify(cleanToken, process.env.JWT_SECRET || 'secret');
                resolvedUserId = decoded?.id || decoded?._id || null;
            } catch (err) {
                return { ok: false, error: 'Authentication token expired or invalid. Please log in again.' };
            }
        }
    }

    // Fallback only if no token was supplied (or if token didn't resolve)
    if (!resolvedUserId && userId) {
        resolvedUserId = String(userId);
    }

    if (!resolvedUserId) {
        return { ok: false, error: 'Authentication required to join the voice room.' };
    }

    const dbUser = await db.findUserById(resolvedUserId);
    if (!dbUser) {
        return { ok: false, error: 'User account not found.' };
    }

    const tournament = await db.getTournamentById(tournamentId);
    if (!tournament) {
        return { ok: false, error: 'Auction tournament not found.' };
    }

    const role = (dbUser.role || 'team_owner').toLowerCase();
    const isModerator = MODERATOR_ROLES.has(role);

    // Validate membership in this specific tournament
    const userTourneyId = typeof dbUser.tournamentId === 'object' ? dbUser.tournamentId?._id : dbUser.tournamentId;
    const isTournamentCreator = tournament.createdBy && String(tournament.createdBy) === String(dbUser._id);

    let hasAccess = false;
    let teamName = dbUser.teamName || '';
    let avatar = dbUser.avatar || '';

    if (isModerator) {
        // Superadmin/Admin/Auctioneer: must either belong to this tournament, have created it, or be superadmin
        hasAccess =
            role === 'superadmin' ||
            isTournamentCreator ||
            (userTourneyId && String(userTourneyId) === String(tournamentId));
    } else {
        // Team owner: must belong to this tournament or own a team in this tournament
        if (userTourneyId && String(userTourneyId) === String(tournamentId)) {
            hasAccess = true;
        }
        const teams = await db.getTeamsByTournament(tournamentId);
        const userTeamId = typeof dbUser.teamId === 'object' ? dbUser.teamId?._id : dbUser.teamId;
        const matchedTeam = (teams || []).find(
            t =>
                (userTeamId && String(t._id) === String(userTeamId)) ||
                (t.ownerId && String(t.ownerId) === String(dbUser._id))
        );
        if (matchedTeam) {
            hasAccess = true;
            teamName = matchedTeam.name || matchedTeam.shortName || teamName;
            avatar = matchedTeam.logo || avatar;
        }
    }

    if (!hasAccess) {
        return { ok: false, error: 'You do not have permission to join this auction voice room.' };
    }

    return {
        ok: true,
        user: {
            userId: String(dbUser._id),
            name: dbUser.name || dbUser.captainName || dbUser.username || 'Participant',
            username: dbUser.username,
            role,
            roleLabel: getRoleLabel(role),
            isModerator,
            teamName,
            avatar: avatar || tournament.logo || ''
        }
    };
}

const DEFAULT_STUN_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
];

let cachedIceServers = null;
let cachedIceExpiresAt = 0;

/**
 * Returns WebRTC ICE servers (STUN + TURN).
 * Supports Metered.ca API (`METERED_DOMAIN` + `METERED_API_KEY`) or static `TURN_URL` / `TURN_USERNAME` / `TURN_PASSWORD` env vars.
 */
async function getIceServers() {
    const now = Date.now();
    if (cachedIceServers && now < cachedIceExpiresAt) {
        return cachedIceServers;
    }

    const iceServers = [...DEFAULT_STUN_SERVERS];

    // 1. Dynamic Metered.ca TURN API (20 GB/month free tier)
    const meteredApiKey = process.env.METERED_API_KEY;
    const meteredDomain = (process.env.METERED_DOMAIN || process.env.METERED_APP_NAME || '').trim();
    if (meteredApiKey && meteredDomain) {
        try {
            const host = meteredDomain.includes('.') ? meteredDomain : `${meteredDomain}.metered.live`;
            // 4-second timeout — prevents hanging the voice:join callback if Metered is slow/down
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 4000);
            let resp;
            try {
                resp = await fetch(`https://${host}/api/v1/turn/credentials?apiKey=${encodeURIComponent(meteredApiKey)}`, {
                    signal: controller.signal
                });
            } finally {
                clearTimeout(timeoutId);
            }
            if (resp && resp.ok) {
                const meteredServers = await resp.json();
                if (Array.isArray(meteredServers) && meteredServers.length > 0) {
                    const combined = [...DEFAULT_STUN_SERVERS, ...meteredServers];
                    cachedIceServers = combined;
                    cachedIceExpiresAt = now + 10 * 60 * 1000; // Cache 10 mins
                    return combined;
                }
            }
        } catch (err) {
            console.warn('[Voice] Metered TURN fetch failed (timeout or error), using STUN fallback:', err.message);
        }
    }

    // 2. Static TURN env configuration
    const turnUrl = process.env.TURN_URL;
    const turnUsername = process.env.TURN_USERNAME;
    const turnPassword = process.env.TURN_PASSWORD;

    if (turnUrl) {
        const urls = turnUrl.split(',').map((u) => u.trim()).filter(Boolean);
        if (urls.length > 0) {
            iceServers.push({
                urls: urls.length === 1 ? urls[0] : urls,
                username: turnUsername || undefined,
                credential: turnPassword || undefined
            });
        }
    } else if (turnUsername && turnPassword) {
        // Auto-configure global.relay.metered.ca if credentials are provided without TURN_URL
        iceServers.push(
            {
                urls: 'turn:global.relay.metered.ca:80',
                username: turnUsername,
                credential: turnPassword
            },
            {
                urls: 'turn:global.relay.metered.ca:80?transport=tcp',
                username: turnUsername,
                credential: turnPassword
            },
            {
                urls: 'turn:global.relay.metered.ca:443',
                username: turnUsername,
                credential: turnPassword
            },
            {
                urls: 'turns:global.relay.metered.ca:443?transport=tcp',
                username: turnUsername,
                credential: turnPassword
            }
        );
    }

    cachedIceServers = iceServers;
    cachedIceExpiresAt = now + 60 * 1000; // Cache 1 min for static config
    return iceServers;
}

module.exports = {
    MODERATOR_ROLES,
    getRoleLabel,
    authenticateVoiceUser,
    getIceServers,
    getIceServersForRoom
};

/**
 * Returns ICE servers appropriate for the room's platform composition.
 *  - All Android/iOS only → STUN only (direct P2P, no relay needed)
 *  - All Web only         → STUN only (direct P2P, no relay needed)
 *  - Android + Web mix    → STUN + TURN relay (cross-platform NAT traversal)
 *
 * @param {boolean} isMixed - true if room has both mobile and web participants
 */
async function getIceServersForRoom(isMixed) {
    if (!isMixed) {
        // Homogeneous room: STUN only, fastest direct P2P
        return [...DEFAULT_STUN_SERVERS];
    }
    // Mixed room: needs TURN relay for cross-platform ICE
    return getIceServers();
}
