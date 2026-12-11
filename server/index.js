const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const dotenv = require('dotenv');
const { createServer } = require('http');
const { Server } = require("socket.io");
const db = require('./services/dbService');
const { checkTeamCityLock } = require('./utils/cityLimit');
const supabase = require('./config/supabase');
const registerVoiceHandlers = require('./voice/voiceSocket');

dotenv.config();

const app = express();
app.set('trust proxy', 1); // Required behind Render/Vercel reverse proxies so rate-limiting uses real client IP
const httpServer = createServer(app);

// Trusted origins for CORS
const allowedOrigins = [
    'https://dabcricauction.vercel.app',
    'http://localhost:5173',
    'http://localhost:3000',
    'http://localhost:5001',
    process.env.CLIENT_URL,
    process.env.APP_URL
].filter(Boolean);

const isAllowedOrigin = (origin) => {
    if (!origin) return true; // Mobile apps (React Native / Expo) & curl/server-to-server
    if (allowedOrigins.includes(origin)) return true;
    if (/^https:\/\/dabcricauction[a-z0-9-]*\.vercel\.app$/i.test(origin)) return true;
    if (
        origin.startsWith('http://localhost:') ||
        origin.startsWith('http://127.0.0.1:') ||
        origin.startsWith('http://192.168.') ||
        origin.startsWith('http://10.')
    ) {
        return true;
    }
    return false;
};

const io = new Server(httpServer, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    },
    maxHttpBufferSize: 5e6, // 5 MB max payload for WebRTC SDP & ICE
    pingInterval: 20000,
    pingTimeout: 25000,
    transports: ['websocket', 'polling']
});

// Security HTTP Headers (Helmet)
app.disable('x-powered-by');
app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: false // Allows dynamic assets, web fonts and mobile web views
}));

// CORS Configuration — permissive to prevent any client or preview domain blocking during live auctions
app.use(cors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Input sanitization & prototype-pollution protection middleware
app.use((req, res, next) => {
    if (req.body && typeof req.body === 'object') {
        const sanitizeObj = (obj) => {
            for (const key of Object.keys(obj)) {
                if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
                    delete obj[key];
                    continue;
                }
                if (typeof obj[key] === 'string') {
                    obj[key] = obj[key]
                        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
                        .replace(/javascript:/gi, '');
                } else if (obj[key] && typeof obj[key] === 'object') {
                    sanitizeObj(obj[key]);
                }
            }
        };
        sanitizeObj(req.body);
    }
    next();
});

// Rate Limiting Layers (per real IP via trust proxy)
const generalApiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 600, // 600 requests per 15 minutes per IP
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path === '/health',
    message: { error: 'Too many requests from this network. Please try again after 15 minutes.' }
});

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 25, // 25 attempts per 15 minutes
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many login or authentication attempts. Please try again after 15 minutes.' }
});

const playerRegLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 40, // 40 submissions per hour per IP
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Registration submission limit reached for this network. Please try again later.' }
});

const heavyExportLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 40, // 40 Excel/PDF exports per 15 minutes per IP
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many export downloads. Please wait a few minutes before exporting again.' }
});

const uploadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 60, // 60 uploads/scrapes per 15 minutes per IP
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Upload rate limit reached. Please wait a few minutes.' }
});

app.use('/api', generalApiLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/reset-password', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);
app.use('/api/tournaments/:id/register-player', playerRegLimiter);
app.use('/api/tournaments/:id/export-summary-excel', heavyExportLimiter);
app.use('/api/tournaments/:id/export-summary-pdf', heavyExportLimiter);
app.use('/api/tournaments/:id/export-teams-excel', heavyExportLimiter);
app.use('/api/tournaments/:id/export-teams-pdf', heavyExportLimiter);
app.use('/api/tournaments/:id/export-players-excel', heavyExportLimiter);
app.use('/api/tournaments/:id/export-players-pdf', heavyExportLimiter);
app.use('/api/tournaments/:id/export-slots-excel', heavyExportLimiter);
app.use('/api/tournaments/:id/export-slots-pdf', heavyExportLimiter);
app.use('/api/upload', uploadLimiter);
app.use('/api/players/scrape', uploadLimiter);

// Root Health Check Route
app.get('/', (req, res) => {
    res.json({
        message: 'Dab Cric Auction API Server is Running!',
        status: 'healthy',
        database: 'Supabase + Unified DB Service',
        supabaseConnected: !!supabase,
        frontendUrl: process.env.CLIENT_URL || 'https://dabcricauction.vercel.app',
        endpoints: {
            auth: '/api/auth',
            tournaments: '/api/tournaments',
            players: '/api/players',
            teams: '/api/teams',
            supabase: '/api/supabase'
        }
    });
});

app.get('/api/health', (req, res) => {
    res.status(200).json({
        status: 'ok',
        uptime: Math.floor(process.uptime()),
        timestamp: Date.now()
    });
});

// Routes connections
app.use('/api/auth', require('./routes/auth'));
app.use('/api/tournaments', require('./routes/tournaments'));
app.use('/api/players', require('./routes/players'));
app.use('/api/teams', require('./routes/teams'));
app.use('/api/supabase', require('./routes/supabaseRoutes'));
app.use('/api/upload', require('./routes/upload'));

// Centralized Error Handling Middleware (prevents server crashes and leaks)
app.use((err, req, res, next) => {
    console.error('Unhandled Server Error:', err);
    res.status(err.status || 500).json({
        error: process.env.NODE_ENV === 'production' 
            ? 'An internal server error occurred.' 
            : err.message || 'Internal Server Error'
    });
});

const PORT = process.env.PORT || 5001;

// Active 10-second countdown timers for last bids (shared across all socket connections)
const finalBidTimers = {};
// Anti-spam bid cooldown tracker (per socket connection)
const socketBidCooldown = new Map();
// Live auction room presence per tournament: Map<tournamentId, Map<socketId, userInfo>>
const auctionRoomPresence = new Map();
const getActiveRoomUsers = (tournamentId) => {
    const roomMap = auctionRoomPresence.get(String(tournamentId));
    if (!roomMap) return [];
    const dedup = new Map();
    for (const entry of roomMap.values()) {
        const key = String(entry.userId || entry.username || entry.socketId);
        if (!dedup.has(key)) {
            dedup.set(key, entry);
        }
    }
    return Array.from(dedup.values());
};
const broadcastRoomPresence = (tournamentId) => {
    if (!tournamentId) return;
    io.to(String(tournamentId)).emit('room_presence_updated', {
        tournamentId: String(tournamentId),
        activeUsers: getActiveRoomUsers(tournamentId)
    });
};
const getLiveViewerCount = (tournamentId) => {
    if (!tournamentId) return 0;
    return io.sockets.adapter.rooms.get(String(tournamentId))?.size || 0;
};
const broadcastLiveViewers = async (tournamentId) => {
    if (!tournamentId) return;
    const tId = String(tournamentId);
    const liveViewers = getLiveViewerCount(tId);
    let peakLiveViewers = liveViewers;
    try {
        const updatedPeak = await db.updatePeakLiveViewers(tId, liveViewers);
        peakLiveViewers = Math.max(liveViewers, Number(updatedPeak) || 0);
    } catch (_) {}
    io.emit('live_viewers_updated', {
        tournamentId: tId,
        liveViewers,
        peakLiveViewers
    });
};
// Per-tournament async mutex to serialize bids, sales, and timer expirations
const tournamentLocks = new Map();
// Active-player owner pass tracking: Map<`${tournamentId}::${playerId}`, Map<teamId, passEntry>>
const activePlayerPasses = new Map();
const getPassKey = (tournamentId, playerId) => `${String(tournamentId)}::${String(playerId)}`;
const getPassedTeamsForPlayer = (tournamentId, playerId) => {
    if (!tournamentId || !playerId) return [];
    const passMap = activePlayerPasses.get(getPassKey(tournamentId, playerId));
    if (!passMap) return [];
    return Array.from(passMap.values()).sort((a, b) => new Date(a.passedAt) - new Date(b.passedAt));
};
const clearPassedTeamsForPlayer = (tournamentId, playerId) => {
    if (!tournamentId || !playerId) return;
    activePlayerPasses.delete(getPassKey(tournamentId, playerId));
};

const emitOwnerPassesUpdate = (target, payload) => {
    target.emit('owner_passes_updated', payload);
    target.emit('owner_pass_update', payload);
};
// Active public audio broadcast per tournament (relays 1 mixed Opus stream to Web spectators)
const activeVoiceBroadcasts = new Map();
const withTournamentLock = async (tournamentId, fn) => {
    const key = String(tournamentId || 'global');
    const prev = tournamentLocks.get(key) || Promise.resolve();
    let release;
    const next = new Promise((resolve) => { release = resolve; });
    tournamentLocks.set(key, prev.then(() => next));
    await prev;
    try {
        return await fn();
    } finally {
        release();
        if (tournamentLocks.get(key) === next) {
            tournamentLocks.delete(key);
        }
    }
};

// Shared, idempotent player sale finalizer (used by both manual sell_player and 10s timer expiry)
const finalizePlayerSale = async ({ tournamentId, playerId, teamId, explicitPrice, emitTimerCompleted = false, errorSocket = null }) => {
    let targetPlayerId = playerId;
    if (!targetPlayerId && tournamentId) {
        const tourney = await db.getTournamentById(tournamentId);
        targetPlayerId = tourney?.currentBiddingPlayerId;
    }
    if (!targetPlayerId) return null;

    const player = await db.getPlayerById(targetPlayerId);
    if (!player) return null;

    // Idempotency guard: never double-sell or double-deduct purse
    if (player.status === 'sold' && player.soldToTeamId) {
        return null;
    }

    const leadTeamId = (player.currentLeadTeamId?._id || player.currentLeadTeamId) || teamId;
    if (!leadTeamId) return null;

    const team = await db.getTeamById(leadTeamId);
    if (!team) return null;

    if (tournamentId) {
        const tournament = await db.getTournamentById(tournamentId);
        const maxSquadLimit = tournament?.squadSizeLimit ? Number(tournament.squadSizeLimit) : 25;
        const currentSquad = (team.players || []).length;
        if (currentSquad >= maxSquadLimit) {
            if (errorSocket) {
                errorSocket.emit('auction_error', {
                    message: `Cannot sell player: ${team.name} has already reached the maximum squad limit of ${maxSquadLimit} players fixed by admin!`
                });
            }
            return null;
        }
    }

    const parsedExplicit = Number(explicitPrice);
    const winningBid = parsedExplicit > 0
        ? parsedExplicit
        : (Number(player.currentBid) > 0 ? Number(player.currentBid) : (Number(player.basePrice) || 0));

    const soldAt = new Date().toISOString();
    player.status = 'sold';
    player.soldToTeamId = team._id;
    player.soldToTeamName = team.name;
    player.soldPrice = winningBid;
    player.sold_price = winningBid;
    player.currentBid = winningBid;
    player.current_bid = winningBid;
    player.soldAt = soldAt;
    player.stats = { ...(player.stats || {}), soldAt };

    // If player was in re-auction unsold slot, restore slotId to category slot
    if (player.slotId && (String(player.slotId).includes('slot_unsold_') || player.isReAuction)) {
        if (player.originalSlotId) {
            player.slotId = player.originalSlotId;
        } else if (tournamentId) {
            const allSlots = await db.getTournamentSlots(tournamentId);
            const matchingSlot = (allSlots || []).find(s => s.role === player.category || s.name?.toLowerCase().includes(player.category?.toLowerCase()));
            if (matchingSlot) {
                player.slotId = matchingSlot._id;
            }
        }
    }

    const savedPlayer = await db.updatePlayer(targetPlayerId, player) || player;

    const existingTeamPlayers = Array.isArray(team.players) ? [...team.players] : [];
    const alreadyInSquad = existingTeamPlayers.some(idOrObj => (typeof idOrObj === 'object' ? (idOrObj?._id || idOrObj?.id) : idOrObj) === savedPlayer._id);
    if (!alreadyInSquad) {
        existingTeamPlayers.push(savedPlayer._id);
        await db.updateTeam(team._id, { players: existingTeamPlayers });
    }

    await db.recalculateTeamSpent(team._id);
    await db.compactPlayerBids(tournamentId, savedPlayer._id);
    const updatedTeam = await db.getTeamById(team._id) || team;

    io.to(tournamentId).emit('player_sold', {
        player: savedPlayer,
        team: updatedTeam
    });
    io.to(tournamentId).emit('player_updated', savedPlayer);
    io.to(tournamentId).emit('team_updated', {
        team: updatedTeam
    });
    if (emitTimerCompleted) {
        io.to(tournamentId).emit('timer_completed', {
            outcome: 'sold',
            player: savedPlayer,
            team: updatedTeam
        });
    }
    return { player: savedPlayer, team: updatedTeam };
};

// Socket.io logic
io.on('connection', (socket) => {
    console.log('User connected to socket:', socket.id);

    // Modular WebRTC voice signaling & moderation handlers
    registerVoiceHandlers(io, socket);

    socket.on('join_auction', (payload) => {
        const isObj = payload && typeof payload === 'object';
        const tournamentId = isObj ? payload.tournamentId : payload;
        if (!tournamentId) return;
        const tId = String(tournamentId);
        socket.join(tId);
        socket.data.auctionRoom = tId;

        const u = isObj ? (payload.user || payload) : null;
        if (u && (u._id || u.id || u.userId || u.username)) {
            if (!auctionRoomPresence.has(tId)) {
                auctionRoomPresence.set(tId, new Map());
            }
            const rawTeamId = typeof u.teamId === 'object' ? (u.teamId?._id || u.teamId?.id) : u.teamId;
            auctionRoomPresence.get(tId).set(socket.id, {
                socketId: socket.id,
                userId: u._id || u.id || u.userId || null,
                username: u.username || '',
                name: u.name || u.captainName || u.username || '',
                role: u.role || 'viewer',
                teamId: rawTeamId || null,
                teamName: u.teamName || '',
                joinedAt: new Date().toISOString()
            });
            broadcastRoomPresence(tId);
        } else {
            socket.emit('room_presence_updated', {
                tournamentId: tId,
                activeUsers: getActiveRoomUsers(tId)
            });
        }
        broadcastLiveViewers(tId);
        // Sync active public voice broadcast status to newly joined socket
        const activeBroadcast = activeVoiceBroadcasts.get(tId);
        if (activeBroadcast?.active) {
            socket.emit('voice_broadcast_status', {
                active: true,
                broadcasterName: activeBroadcast.broadcasterName,
                mimeType: activeBroadcast.mimeType
            });
        }
        // Sync any active-player owner pass list to newly joined socket
        db.getTournamentById(tId).then(async (t) => {
            if (t?.currentBiddingPlayerId) {
                const passedTeams = getPassedTeamsForPlayer(tId, t.currentBiddingPlayerId);
                const teams = await db.getTeamsByTournament(tId);
                emitOwnerPassesUpdate(socket, {
                    tournamentId: tId,
                    playerId: String(t.currentBiddingPlayerId),
                    passedTeams,
                    totalTeams: Array.isArray(teams) ? teams.length : 0
                });
            }
        }).catch(() => {});
    });

    socket.on('get_room_presence', ({ tournamentId } = {}, callback) => {
        if (!tournamentId) return;
        const activeUsers = getActiveRoomUsers(tournamentId);
        if (typeof callback === 'function') {
            callback({ tournamentId: String(tournamentId), activeUsers });
        }
        socket.emit('room_presence_updated', {
            tournamentId: String(tournamentId),
            activeUsers
        });
    });

    socket.on('start_auction', async ({ tournamentId, activeSlotId, slotDrawMode }) => {
        try {
            const updateData = {
                status: 'live',
                biddingState: 'active'
            };
            if (activeSlotId !== undefined) {
                updateData.activeSlotId = activeSlotId;
            }
            if (slotDrawMode !== undefined) {
                updateData.slotDrawMode = slotDrawMode;
            }
            const tournament = await db.updateTournament(tournamentId, updateData);
            io.to(tournamentId).emit('auction_status_changed', {
                status: 'live',
                biddingState: 'active',
                tournament
            });
            io.to(tournamentId).emit('bidding_state_changed', { state: 'active' });
            if (activeSlotId !== undefined || slotDrawMode !== undefined) {
                io.to(tournamentId).emit('slot_changed', {
                    activeSlotId: tournament.activeSlotId,
                    slotDrawMode: tournament.slotDrawMode || slotDrawMode || 'order',
                    tournament
                });
            }
        } catch (e) {
            console.error('start_auction error:', e);
        }
    });

    socket.on('end_auction', async ({ tournamentId }) => {
        try {
            const tournament = await db.updateTournament(tournamentId, {
                status: 'completed',
                biddingState: 'stopped',
                activeSlotId: null
            });
            io.to(tournamentId).emit('auction_ended', { tournamentId, tournament });
            io.to(tournamentId).emit('auction_status_changed', {
                status: 'completed',
                biddingState: 'stopped',
                tournament
            });
            io.to(tournamentId).emit('bidding_state_changed', { state: 'stopped' });
        } catch (e) {
            console.error('end_auction error:', e);
        }
    });

    socket.on('set_active_slot', async ({ tournamentId, slotId, slotDrawMode }) => {
        try {
            const updateObj = {
                activeSlotId: slotId || null
            };
            if (slotDrawMode !== undefined) {
                updateObj.slotDrawMode = slotDrawMode;
            }
            const tournament = await db.updateTournament(tournamentId, updateObj);
            io.to(tournamentId).emit('slot_changed', {
                activeSlotId: slotId || null,
                slotDrawMode: tournament.slotDrawMode || slotDrawMode || 'order',
                tournament
            });
            io.to(tournamentId).emit('auction_status_changed', {
                tournament
            });
        } catch (e) {
            console.error('set_active_slot error:', e);
        }
    });

    socket.on('bring_unsold_to_auction', async ({ tournamentId }, callback) => {
        try {
            const result = await db.bringUnsoldPlayersToAuction(tournamentId);
            const tournament = await db.getTournamentById(tournamentId);
            io.to(tournamentId).emit('unsold_reopened_to_slot', result);
            io.to(tournamentId).emit('slot_changed', {
                activeSlotId: result.unsoldSlot._id,
                tournament
            });
            io.to(tournamentId).emit('auction_status_changed', {
                tournament,
                biddingState: 'active'
            });
            if (typeof callback === 'function') {
                callback({ success: true, ...result });
            }
        } catch (e) {
            console.error('bring_unsold_to_auction error:', e);
            if (typeof callback === 'function') {
                callback({ success: false, error: e.message });
            }
        }
    });

    socket.on('place_bid', async (data) => {
        try {
            // Anti-spam bid rate limiting: 200ms minimum interval between bids per socket
            const now = Date.now();
            const lastBidTime = socketBidCooldown.get(socket.id) || 0;
            if (now - lastBidTime < 200) {
                socket.emit('bid_error', {
                    message: 'Bids placed too rapidly. Please wait a moment.'
                });
                return;
            }
            socketBidCooldown.set(socket.id, now);

            let { playerId, tournamentId, bidAmount, teamId, amount } = data;
            const finalBidAmount = Number(bidAmount !== undefined ? bidAmount : amount);

            await withTournamentLock(tournamentId, async () => {
                if (!playerId && tournamentId) {
                    const tourney = await db.getTournamentById(tournamentId);
                    playerId = tourney?.currentBiddingPlayerId;
                }
                if (!playerId) return;

                const player = await db.getPlayerById(playerId);
                if (!player) return;

                if (player.status === 'sold' || player.status === 'unsold') {
                    socket.emit('bid_error', {
                        message: `${player.name} is already ${player.status}. Bidding is closed.`
                    });
                    return;
                }

                // Prevent bidding if this owner already passed on the current active player
                const passMap = activePlayerPasses.get(getPassKey(tournamentId, playerId));
                if (passMap && passMap.has(String(teamId))) {
                    socket.emit('bid_error', {
                        message: 'You have already passed on this player.'
                    });
                    return;
                }

                const team = await db.getTeamById(teamId);

                // Squad limit check: Enforce Admin-fixed squad size limit
                if (team && tournamentId) {
                    const tournament = await db.getTournamentById(tournamentId);
                    const maxSquadLimit = tournament?.squadSizeLimit ? Number(tournament.squadSizeLimit) : 25;
                    const currentSquad = (team.players || []).length;
                    if (currentSquad >= maxSquadLimit) {
                        socket.emit('bid_error', {
                            message: `${team.name} has reached the maximum squad limit of ${maxSquadLimit} players fixed by admin!`
                        });
                        return;
                    }

                    // Per-City Player Limit check (Captain + Acquired Squad from same city)
                    if (Number(tournament?.maxPlayersPerCity) > 0) {
                        const allPlayers = await db.getPlayersByTournament(tournamentId);
                        const cityLock = checkTeamCityLock({ team, players: allPlayers, player, tournament });
                        if (cityLock.locked) {
                            socket.emit('bid_error', {
                                message: `${cityLock.city} ના ${cityLock.count} players તમારા squad માં already add થઈ ગયા છે (Limit: ${cityLock.limit}). આ player પર bid કરી શકાશે નહીં.`
                            });
                            return;
                        }
                    }
                }

                // If a 10-second countdown timer was running, cancel it immediately when a new bid arrives!
                if (tournamentId && finalBidTimers[tournamentId]) {
                    clearInterval(finalBidTimers[tournamentId].interval);
                    delete finalBidTimers[tournamentId];
                    io.to(tournamentId).emit('timer_cancelled', {
                        reason: 'new_bid',
                        amount: finalBidAmount,
                        team: team || { _id: teamId, name: 'Bidder' }
                    });
                }

                player.currentBid = finalBidAmount;
                player.current_bid = finalBidAmount;
                player.currentLeadTeamId = team || { _id: teamId, name: 'Bidder' };
                player.status = 'bidding';
                await db.updatePlayer(playerId, player);

                // Persist bid record to database ledger
                const bidTimestamp = new Date().toISOString();
                const bidLog = {
                    _id: 'bid_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
                    tournamentId,
                    playerId,
                    teamId,
                    teamName: team?.name || 'Bidder',
                    teamLogo: team?.logo || '',
                    teamShortName: team?.shortName || '',
                    bidAmount: finalBidAmount,
                    createdAt: bidTimestamp
                };
                await db.recordBid(bidLog);

                io.to(tournamentId).emit('bid_update', {
                    playerId,
                    amount: finalBidAmount,
                    team: player.currentLeadTeamId,
                    timestamp: bidTimestamp,
                    bidId: bidLog._id
                });

                // If this team had previously passed on the active player, remove them from the pass log
                const existingPassMap = activePlayerPasses.get(getPassKey(tournamentId, playerId));
                if (existingPassMap && existingPassMap.has(String(teamId))) {
                    existingPassMap.delete(String(teamId));
                    const updatedPasses = getPassedTeamsForPlayer(tournamentId, playerId);
                    const allTeams = await db.getTeamsByTournament(tournamentId);
                    emitOwnerPassesUpdate(io.to(tournamentId), {
                        tournamentId: String(tournamentId),
                        playerId: String(playerId),
                        passedTeams: updatedPasses,
                        totalTeams: allTeams.length
                    });
                }
            });
        } catch (e) {
            console.error('place_bid error:', e);
        }
    });

    socket.on('sell_player', async (data) => {
        try {
            let { playerId, tournamentId, teamId, soldPrice, bidAmount } = data;
            if (tournamentId && finalBidTimers[tournamentId]) {
                clearInterval(finalBidTimers[tournamentId].interval);
                delete finalBidTimers[tournamentId];
            }
            const explicitPrice = soldPrice !== undefined ? soldPrice : bidAmount;
            await withTournamentLock(tournamentId, async () => {
                await finalizePlayerSale({
                    tournamentId,
                    playerId,
                    teamId,
                    explicitPrice,
                    emitTimerCompleted: false,
                    errorSocket: socket
                });
            });
        } catch (e) {
            console.error('sell_player error:', e);
        }
    });

    socket.on('manual_sell_player', async (data, callback) => {
        try {
            const { tournamentId, playerId, teamId, soldPrice } = data;
            if (tournamentId && finalBidTimers[tournamentId]) {
                clearInterval(finalBidTimers[tournamentId].interval);
                delete finalBidTimers[tournamentId];
            }
            const result = await db.manualAssignPlayer(tournamentId, playerId, teamId, soldPrice);

            if (tournamentId) {
                const tourney = await db.getTournamentById(tournamentId);
                if (tourney && String(tourney.currentBiddingPlayerId) === String(playerId)) {
                    await db.updateTournament(tournamentId, { currentBiddingPlayerId: null });
                }
                clearPassedTeamsForPlayer(tournamentId, playerId);
            }

            io.to(tournamentId).emit('player_sold', {
                player: result.player,
                team: result.team,
                soldPrice: result.soldPrice
            });
            io.to(tournamentId).emit('team_updated', { team: result.team });
            io.to(tournamentId).emit('player_updated', result.player);

            if (typeof callback === 'function') {
                callback({ success: true, ...result });
            }
        } catch (e) {
            console.error('manual_sell_player error:', e);
            if (typeof callback === 'function') {
                callback({ success: false, error: e.message });
            }
            socket.emit('auction_error', { message: e.message });
        }
    });

    socket.on('mark_unsold', async (data) => {
        try {
            const { playerId, tournamentId } = data;
            if (tournamentId && finalBidTimers[tournamentId]) {
                clearInterval(finalBidTimers[tournamentId].interval);
                delete finalBidTimers[tournamentId];
            }
            const player = await db.getPlayerById(playerId);
            if (!player || player.status === 'sold') return;

            const unsoldTs = new Date().toISOString();
            player.status = 'unsold';
            player.currentLeadTeamId = null;
            player.currentBid = Number(player.basePrice) || 0;
            player.current_bid = player.currentBid;
            player.unsoldAt = unsoldTs;
            player.updatedAt = unsoldTs;
            player.stats = { ...(player.stats || {}), unsoldAt: unsoldTs };
            await db.updatePlayer(playerId, player);
            await db.compactPlayerBids(tournamentId, playerId);

            clearPassedTeamsForPlayer(tournamentId, playerId);
            io.to(tournamentId).emit('player_unsold', { player });
        } catch (e) {
            console.error('mark_unsold error:', e);
        }
    });

    // Owner clicks "Pass" on the currently active player; if all owners pass with 0 bids, auto-unsold!
    socket.on('owner_pass_player', async ({ tournamentId, playerId, teamId, ownerName } = {}) => {
        try {
            if (!tournamentId || !playerId || !teamId) return;
            await withTournamentLock(tournamentId, async () => {
                const player = await db.getPlayerById(playerId);
                if (!player || player.status === 'sold' || player.status === 'unsold') return;

                if (player.currentLeadTeamId && String(player.currentLeadTeamId) === String(teamId)) {
                    socket.emit('bid_error', { message: 'Leading bidder cannot pass on this player.' });
                    return;
                }

                const [team, allTeams, allUsers] = await Promise.all([
                    db.getTeamById(teamId),
                    db.getTeamsByTournament(tournamentId),
                    db.getUsersByTournament(tournamentId)
                ]);
                if (!team) return;

                const matchedOwner = (Array.isArray(allUsers) ? allUsers : []).find(
                    u => String(u.teamId) === String(teamId) && (u.role || '').toLowerCase() === 'team_owner'
                );
                const resolvedOwnerName = String(
                    ownerName || matchedOwner?.name || matchedOwner?.username || team.captainName || ''
                ).trim();

                const key = getPassKey(tournamentId, playerId);
                if (!activePlayerPasses.has(key)) {
                    activePlayerPasses.set(key, new Map());
                }
                const passMap = activePlayerPasses.get(key);
                if (!passMap.has(String(teamId))) {
                    passMap.set(String(teamId), {
                        teamId: String(teamId),
                        teamName: team.name || 'Team',
                        ownerName: resolvedOwnerName,
                        shortName: team.shortName || (team.name || 'TM').substring(0, 3).toUpperCase(),
                        logo: team.logo || '',
                        passedAt: new Date().toISOString()
                    });
                }

                const passedTeams = getPassedTeamsForPlayer(tournamentId, playerId);
                const totalTeams = Array.isArray(allTeams) ? allTeams.length : 0;

                emitOwnerPassesUpdate(io.to(String(tournamentId)), {
                    tournamentId: String(tournamentId),
                    playerId: String(playerId),
                    passedTeams,
                    totalTeams
                });

                // If ALL owners passed and NO bid was placed, automatically mark player as Unsold
                if (!player.currentLeadTeamId && totalTeams > 0 && passedTeams.length >= totalTeams) {
                    if (finalBidTimers[tournamentId]) {
                        clearInterval(finalBidTimers[tournamentId].interval);
                        delete finalBidTimers[tournamentId];
                    }
                    const unsoldTs = new Date().toISOString();
                    player.status = 'unsold';
                    player.currentLeadTeamId = null;
                    player.currentBid = Number(player.basePrice) || 0;
                    player.current_bid = player.currentBid;
                    player.unsoldAt = unsoldTs;
                    player.updatedAt = unsoldTs;
                    player.stats = { ...(player.stats || {}), unsoldAt: unsoldTs };
                    await db.updatePlayer(playerId, player);
                    await db.compactPlayerBids(tournamentId, playerId);
                    clearPassedTeamsForPlayer(tournamentId, playerId);

                    io.to(String(tournamentId)).emit('player_unsold', {
                        player,
                        autoUnsoldByAllPass: true
                    });
                }
            });
        } catch (e) {
            console.error('owner_pass_player error:', e);
        }
    });

    socket.on('pass_player', async ({ tournamentId, playerId }) => {
        try {
            if (tournamentId && finalBidTimers[tournamentId]) {
                clearInterval(finalBidTimers[tournamentId].interval);
                delete finalBidTimers[tournamentId];
            }
            const player = await db.getPlayerById(playerId);
            if (!player || player.status === 'sold' || player.status === 'unsold') return;

            player.status = 'passed';
            player.currentLeadTeamId = null;
            player.currentBid = player.basePrice || 0;
            await db.updatePlayer(playerId, player);

            io.to(tournamentId).emit('player_passed', { player });
        } catch (e) {
            console.error('pass_player error:', e);
        }
    });

    socket.on('reopen_passed_to_auction', async ({ tournamentId }, callback) => {
        try {
            const result = await db.reopenPassedPlayers(tournamentId);
            io.to(tournamentId).emit('passed_reopened', result);
            if (typeof callback === 'function') callback({ success: true, ...result });
        } catch (e) {
            console.error('reopen_passed_to_auction error:', e);
            if (typeof callback === 'function') callback({ success: false, error: e.message });
        }
    });

    socket.on('set_bidding_state', async ({ tournamentId, state, activeSlotId }) => {
        try {
            // state can be: 'active', 'paused', 'break', 'stopped'
            const statusUpdate = state === 'stopped' ? 'upcoming' : (state === 'paused' || state === 'break') ? 'paused' : 'live';
            const updateData = {
                biddingState: state,
                status: statusUpdate
            };
            if (activeSlotId !== undefined) {
                updateData.activeSlotId = activeSlotId;
            }
            const tournament = await db.updateTournament(tournamentId, updateData);
            io.to(tournamentId).emit('bidding_state_changed', { state });
            io.to(tournamentId).emit('auction_status_changed', {
                status: statusUpdate,
                biddingState: state,
                tournament
            });
            if (activeSlotId !== undefined) {
                io.to(tournamentId).emit('slot_changed', { activeSlotId, tournament });
            }
        } catch (err) {
            console.error('set_bidding_state error:', err);
        }
    });

    socket.on('rollback_sale', async ({ tournamentId, playerId }) => {
        try {
            const player = await db.getPlayerById(playerId);
            if (!player || player.status !== 'sold') return;

            const soldTeamId = player.soldToTeamId;
            const soldPrice = Number(player.soldPrice || player.sold_price || player.currentBid || player.basePrice) || 0;
            let leadTeamObj = null;

            if (soldTeamId) {
                const team = await db.getTeamById(soldTeamId);
                if (team) {
                    const refundInLargeUnit = Number((soldPrice / 100).toFixed(2));
                    team.spent = Number(Math.max(0, (team.spent || 0) - refundInLargeUnit).toFixed(2));
                    team.players = (team.players || []).filter(p => p !== playerId);
                    await db.updateTeam(team._id, team);
                    leadTeamObj = team;
                    io.to(tournamentId).emit('team_updated', { team });
                }
            }

            player.status = 'bidding';
            player.currentBid = soldPrice;
            player.current_bid = soldPrice;
            player.currentLeadTeamId = soldTeamId || null;
            player.soldToTeamId = null;
            player.soldToTeamName = null;
            player.soldPrice = 0;
            await db.updatePlayer(playerId, player);

            if (tournamentId) {
                await db.updateTournament(tournamentId, { currentBiddingPlayerId: playerId });
                clearPassedTeamsForPlayer(tournamentId, playerId);
            }

            io.to(tournamentId).emit('sale_rolled_back', {
                player,
                leadTeam: leadTeamObj,
                refundedTeamId: soldTeamId,
                refundedAmount: soldPrice
            });
        } catch (err) {
            console.error('rollback_sale error:', err);
        }
    });

    socket.on('release_player_to_pending', async ({ tournamentId, playerId, teamId, targetStatus = 'unsold' }) => {
        try {
            if (!playerId) return;
            const player = await db.getPlayerById(playerId);
            if (!player) return;

            if (player.isCaptain || String(player._id || '').startsWith('pl_cap_') || String(player._id || '').startsWith('owner_cap_')) {
                socket.emit('auction_error', { message: 'Retained Captain cannot be removed from team.' });
                return;
            }

            const result = await db.releasePlayerToPending(tournamentId, playerId, teamId, targetStatus);

            io.to(tournamentId).emit('player_released_to_pending', {
                player: result.player,
                team: result.team,
                teamId: result.team?._id,
                refundedAmount: result.refundedAmount,
                message: `${result.player.name} was removed from ${result.team?.name || 'team'} and moved to ${result.player.status === 'unsold' ? 'Unsold' : 'Pending'} pool.`
            });
            if (result.team) {
                io.to(tournamentId).emit('team_updated', { team: result.team });
            }
            io.to(tournamentId).emit('player_updated', result.player);
        } catch (err) {
            console.error('release_player_to_pending error:', err);
            socket.emit('auction_error', { message: 'Failed to release player: ' + err.message });
        }
    });

    socket.on('undo_last_bid', async ({ tournamentId, playerId }) => {
        try {
            if (!tournamentId) return;
            if (!playerId) {
                const tourney = await db.getTournamentById(tournamentId);
                playerId = tourney?.currentBiddingPlayerId;
            }
            if (!playerId) return;

            const player = await db.getPlayerById(playerId);
            if (!player) return;

            // Immediately cancel final countdown timer if running so player is not accidentally sold
            if (tournamentId && finalBidTimers[tournamentId]) {
                clearInterval(finalBidTimers[tournamentId].interval);
                delete finalBidTimers[tournamentId];
                io.to(tournamentId).emit('timer_cancelled', {
                    reason: 'undo_bid',
                    player
                });
            }

            // Fetch bids recorded for this player (ordered by created_at desc, index 0 is latest bid)
            const recentBids = await db.getBids(tournamentId, playerId);

            if (recentBids && recentBids.length > 0) {
                const erasedBid = recentBids[0];
                await db.deleteBid(erasedBid._id, tournamentId, playerId);

                const previousBid = recentBids[1];
                if (previousBid) {
                    const prevTeam = await db.getTeamById(previousBid.teamId);
                    const restoredBid = Number(previousBid.bidAmount);
                    player.currentBid = restoredBid;
                    player.current_bid = restoredBid;
                    player.currentLeadTeamId = prevTeam || {
                        _id: previousBid.teamId,
                        name: previousBid.teamName,
                        logo: previousBid.teamLogo || '',
                        shortName: previousBid.teamShortName || ''
                    };
                } else {
                    const defaultBase = Number(player.basePrice) >= 0 ? Number(player.basePrice) : 0;
                    player.currentBid = defaultBase;
                    player.current_bid = defaultBase;
                    player.currentLeadTeamId = null;
                }
            } else {
                const defaultBase = Number(player.basePrice) >= 0 ? Number(player.basePrice) : 0;
                player.currentBid = defaultBase;
                player.current_bid = defaultBase;
                player.currentLeadTeamId = null;
            }

            await db.updatePlayer(playerId, player);

            const updatedBids = await db.getBids(tournamentId, playerId);

            io.to(tournamentId).emit('bid_undone', {
                playerId: player._id,
                currentBid: player.currentBid,
                leadTeam: player.currentLeadTeamId,
                bids: updatedBids,
                message: `Erased last bid. Bidding reverted to ₹${player.currentBid}.`
            });
        } catch (err) {
            console.error('undo_last_bid error:', err);
        }
    });

    socket.on('select_player', async ({ tournamentId, playerId }) => {
        try {
            if (tournamentId && finalBidTimers[tournamentId]) {
                clearInterval(finalBidTimers[tournamentId].interval);
                delete finalBidTimers[tournamentId];
            }
            await withTournamentLock(tournamentId, async () => {
                const player = await db.getPlayerById(playerId);
                if (player && (player.status === 'sold' || player.soldToTeamId || player.isCaptain)) {
                    socket.emit('auction_error', {
                        message: `${player.name} is already sold and cannot be re-opened for bidding.`
                    });
                    return;
                }
                const tournament = await db.getTournamentById(tournamentId);
                const updateObj = { currentBiddingPlayerId: playerId };
                let statusChanged = false;
                if (tournament && (tournament.status === 'upcoming' || tournament.biddingState === 'stopped')) {
                    updateObj.status = 'live';
                    updateObj.biddingState = 'active';
                    statusChanged = true;
                }
                const updatedT = await db.updateTournament(tournamentId, updateObj);
                if (player) {
                    const wasNotBidding = player.status !== 'bidding' || !player.currentLeadTeamId;
                    player.status = 'bidding';
                    if (wasNotBidding) {
                        player.currentBid = Number(player.basePrice) || 0;
                        player.current_bid = player.currentBid;
                        player.currentLeadTeamId = null;
                        clearPassedTeamsForPlayer(tournamentId, playerId);
                    }
                    await db.updatePlayer(playerId, player);
                }
                const passedTeams = getPassedTeamsForPlayer(tournamentId, playerId);
                const allTeams = await db.getTeamsByTournament(tournamentId);
                io.to(tournamentId).emit('owner_passes_updated', {
                    tournamentId: String(tournamentId),
                    playerId: String(playerId),
                    passedTeams,
                    totalTeams: Array.isArray(allTeams) ? allTeams.length : 0
                });
                if (statusChanged && updatedT) {
                    io.to(tournamentId).emit('auction_status_changed', {
                        status: updatedT.status,
                        biddingState: updatedT.biddingState,
                        tournament: updatedT
                    });
                    io.to(tournamentId).emit('bidding_state_changed', { state: updatedT.biddingState });
                }
                io.to(tournamentId).emit('new_player', player);
            });
        } catch (err) {
            console.error('select_player error:', err);
        }
    });

    // --- 10-SECOND FINAL COUNTDOWN TIMER TRIGGER (Going Once, Going Twice...) ---
    socket.on('trigger_final_countdown', async ({ tournamentId, playerId }) => {
        try {
            if (finalBidTimers[tournamentId]) {
                clearInterval(finalBidTimers[tournamentId].interval);
                delete finalBidTimers[tournamentId];
            }

            let targetPlayerId = playerId;
            if (!targetPlayerId) {
                const allPlayers = await db.getPlayersByTournament(tournamentId);
                const activeP = (allPlayers || []).find(p => p.status === 'pending');
                if (activeP) targetPlayerId = activeP._id;
            }

            const player = targetPlayerId ? await db.getPlayerById(targetPlayerId) : null;
            if (!player) {
                console.warn('trigger_final_countdown: No player found for tournament', tournamentId);
                return;
            }

            let timeLeft = 10;

            io.to(tournamentId).emit('timer_tick', {
                timeLeft: 10,
                duration: 10,
                status: 'running',
                playerId: targetPlayerId,
                leadTeam: player.currentLeadTeamId,
                currentBid: player.currentBid || player.basePrice
            });

            const interval = setInterval(async () => {
                timeLeft -= 1;

                if (timeLeft > 0) {
                    io.to(tournamentId).emit('timer_tick', {
                        timeLeft,
                        duration: 10,
                        status: 'running',
                        playerId: targetPlayerId
                    });
                } else {
                    // 10 SECONDS EXPIRED WITH NO NEW BIDS!
                    clearInterval(interval);
                    delete finalBidTimers[tournamentId];

                    io.to(tournamentId).emit('timer_tick', {
                        timeLeft: 0,
                        duration: 10,
                        status: 'expired',
                        playerId: targetPlayerId
                    });

                    // Auto-sell to the highest bidding team, or mark unsold if no bids
                    await withTournamentLock(tournamentId, async () => {
                        const freshPlayer = await db.getPlayerById(targetPlayerId);
                        if (!freshPlayer || freshPlayer.status === 'sold') return;

                        if (freshPlayer.currentLeadTeamId) {
                            await finalizePlayerSale({
                                tournamentId,
                                playerId: targetPlayerId,
                                emitTimerCompleted: true
                            });
                        } else {
                            // Mark unsold
                            const unsoldTs = new Date().toISOString();
                            freshPlayer.status = 'unsold';
                            freshPlayer.currentLeadTeamId = null;
                            freshPlayer.unsoldAt = unsoldTs;
                            freshPlayer.updatedAt = unsoldTs;
                            freshPlayer.stats = { ...(freshPlayer.stats || {}), unsoldAt: unsoldTs };
                            await db.updatePlayer(targetPlayerId, freshPlayer);
                            await db.compactPlayerBids(tournamentId, targetPlayerId);

                            io.to(tournamentId).emit('player_unsold', { player: freshPlayer });
                            io.to(tournamentId).emit('timer_completed', {
                                outcome: 'unsold',
                                player: freshPlayer
                            });
                        }
                    });
                }
            }, 1000);

            finalBidTimers[tournamentId] = { interval, playerId: targetPlayerId };
        } catch (err) {
            console.error('trigger_final_countdown error:', err);
        }
    });

    socket.on('cancel_final_countdown', ({ tournamentId }) => {
        if (finalBidTimers[tournamentId]) {
            clearInterval(finalBidTimers[tournamentId].interval);
            delete finalBidTimers[tournamentId];
            io.to(tournamentId).emit('timer_cancelled', {
                reason: 'cancelled_by_admin'
            });
        }
    });

    // Synchronized General Auction Timers
    const auctionTimers = {};

    socket.on('start_timer', ({ tournamentId, duration = 15 }) => {
        if (auctionTimers[tournamentId]) {
            clearInterval(auctionTimers[tournamentId]);
        }

        let timeLeft = duration;
        io.to(tournamentId).emit('timer_tick', { timeLeft, status: 'running' });

        auctionTimers[tournamentId] = setInterval(() => {
            timeLeft -= 1;
            if (timeLeft <= 0) {
                clearInterval(auctionTimers[tournamentId]);
                delete auctionTimers[tournamentId];
                io.to(tournamentId).emit('timer_tick', { timeLeft: 0, status: 'expired' });
            } else {
                io.to(tournamentId).emit('timer_tick', { timeLeft, status: 'running' });
            }
        }, 1000);
    });

    socket.on('stop_timer', ({ tournamentId }) => {
        if (auctionTimers[tournamentId]) {
            clearInterval(auctionTimers[tournamentId]);
            delete auctionTimers[tournamentId];
            io.to(tournamentId).emit('timer_tick', { timeLeft: 0, status: 'stopped' });
        }
    });

    socket.on('voice_broadcast_start', ({ tournamentId, mimeType, broadcasterName } = {}) => {
        if (!tournamentId) return;
        const tId = String(tournamentId);
        const info = {
            active: true,
            broadcasterSocketId: socket.id,
            broadcasterName: broadcasterName || 'Auctioneer',
            mimeType: mimeType || 'audio/webm;codecs=opus',
            initChunk: null
        };
        activeVoiceBroadcasts.set(tId, info);
        io.to(tId).emit('voice_broadcast_status', {
            active: true,
            broadcasterName: info.broadcasterName,
            mimeType: info.mimeType
        });
    });

    socket.on('voice_broadcast_stop', ({ tournamentId } = {}) => {
        if (!tournamentId) return;
        const tId = String(tournamentId);
        const existing = activeVoiceBroadcasts.get(tId);
        if (existing && existing.broadcasterSocketId === socket.id) {
            activeVoiceBroadcasts.delete(tId);
            io.to(tId).emit('voice_broadcast_status', { active: false });
        }
    });

    socket.on('voice_broadcast_chunk', ({ tournamentId, chunk, sampleRate, seq } = {}) => {
        if (!tournamentId || !chunk) return;
        const tId = String(tournamentId);
        const existing = activeVoiceBroadcasts.get(tId);
        if (!existing || existing.broadcasterSocketId !== socket.id) return;
        io.to(`voice_broadcast_${tId}`).volatile.emit('voice_broadcast_chunk', {
            chunk,
            sampleRate: sampleRate || 12000,
            seq
        });
    });

    socket.on('voice_broadcast_join', ({ tournamentId } = {}) => {
        if (!tournamentId) return;
        const tId = String(tournamentId);
        socket.join(`voice_broadcast_${tId}`);
        const existing = activeVoiceBroadcasts.get(tId);
        if (existing?.active) {
            socket.emit('voice_broadcast_status', {
                active: true,
                broadcasterName: existing.broadcasterName,
                mimeType: existing.mimeType
            });
        }
    });

    socket.on('voice_broadcast_leave', ({ tournamentId } = {}) => {
        if (!tournamentId) return;
        socket.leave(`voice_broadcast_${String(tournamentId)}`);
    });

    socket.on('disconnect', () => {
        for (const [bTid, bInfo] of activeVoiceBroadcasts.entries()) {
            if (bInfo.broadcasterSocketId === socket.id) {
                activeVoiceBroadcasts.delete(bTid);
                io.to(bTid).emit('voice_broadcast_status', { active: false });
            }
        }
        socketBidCooldown.delete(socket.id);
        const tId = socket.data?.auctionRoom;
        if (tId) {
            if (auctionRoomPresence.has(tId)) {
                auctionRoomPresence.get(tId).delete(socket.id);
                broadcastRoomPresence(tId);
            }
            broadcastLiveViewers(tId);
        // Sync active public voice broadcast status to newly joined socket
        const activeBroadcast = activeVoiceBroadcasts.get(tId);
        if (activeBroadcast?.active) {
            socket.emit('voice_broadcast_status', {
                active: true,
                broadcasterName: activeBroadcast.broadcasterName,
                mimeType: activeBroadcast.mimeType
            });
        }
        } else {
            for (const [roomId, roomMap] of auctionRoomPresence.entries()) {
                if (roomMap.delete(socket.id)) {
                    broadcastRoomPresence(roomId);
                    broadcastLiveViewers(roomId);
                }
            }
        }
    });
});

app.set('socketio', io);

// Global Error Handler guaranteeing JSON responses instead of Express HTML error pages
app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') {
        return res.status(413).json({ message: 'Uploaded file is too large. Please select a smaller photo.' });
    }
    console.error('Express request error:', err);
    res.status(err.status || 500).json({ message: err.message || 'Internal Server Error' });
});

// Initial direct hydration from Supabase Cloud DB before accepting traffic
const startServer = async () => {
    try {
        if (typeof db.init === 'function') {
            await db.init();
        }
    } catch (err) {
        console.warn('⚠️ Notice: DB initialization hydration skipped:', err.message);
    }

    httpServer.listen(PORT, '0.0.0.0', () => {
        console.log(`⚡ Dab Cric Auction Server running on http://0.0.0.0:${PORT} (LAN accessible)`);
    }).on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
            console.error(`Port ${PORT} is already in use. Please terminate the process using port ${PORT} or check running instances.`);
        } else {
            console.error('Server error:', err);
        }
    });
};

startServer();
