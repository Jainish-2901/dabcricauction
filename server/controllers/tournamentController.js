const db = require('../services/dbService');
const { uploadImage, deleteImage, extractPublicId } = require('../services/cloudinaryService');
const { parseDeviceInfo, extractClientIp, lookupLocation, buildVisitorKey } = require('../utils/viewAnalytics');

const createTournament = async (req, res) => {
    try {
        const creatorId = req.body.createdBy || req.body.userId || req.headers['x-user-id'] || req.query.userId;
        if (req.body.logo && typeof req.body.logo === 'string' && req.body.logo.startsWith('data:image/')) {
            const uploaded = await uploadImage(req.body.logo, 'dabcricauction/tournaments', req.body.name || 'tournament');
            if (uploaded?.secure_url) {
                req.body.logo = uploaded.secure_url;
            }
        }
        const tournament = await db.createTournament({
            ...req.body,
            createdBy: creatorId
        });
        res.status(201).json(tournament);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const getTournaments = async (req, res) => {
    try {
        const userId = req.query.userId || req.headers['x-user-id'];
        const username = req.query.username || req.headers['x-username'];
        const tournaments = await db.getTournaments({ userId, username });
        const io = req.app.get('socketio');
        const enriched = (tournaments || []).map(t => {
            const liveViewers = io?.sockets?.adapter?.rooms?.get(String(t._id))?.size || 0;
            return {
                ...t,
                viewsCount: Number(t.viewsCount) || 0,
                liveViewers,
                peakLiveViewers: Math.max(Number(t.peakLiveViewers) || 0, liveViewers)
            };
        });
        res.json(enriched);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const getTournamentById = async (req, res) => {
    try {
        const tournament = await db.getTournamentById(req.params.id);
        if (!tournament) return res.status(404).json({ message: 'Tournament not found' });
        const io = req.app.get('socketio');
        const liveViewers = io?.sockets?.adapter?.rooms?.get(String(tournament._id))?.size || 0;
        res.json({
            ...tournament,
            viewsCount: Number(tournament.viewsCount) || 0,
            liveViewers,
            peakLiveViewers: Math.max(Number(tournament.peakLiveViewers) || 0, liveViewers)
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const recordTournamentView = async (req, res) => {
    try {
        const { id } = req.params;
        const viewsCount = await db.incrementTournamentViews(id);
        if (viewsCount === null) return res.status(404).json({ message: 'Tournament not found' });

        const userAgent = req.headers['user-agent'] || '';
        const { visitorId, platform } = req.body || {};
        const ip = extractClientIp(req);
        const deviceInfo = parseDeviceInfo(userAgent, platform);
        const geo = await lookupLocation(req, ip);
        const visitorKey = buildVisitorKey({ tournamentId: id, visitorId, ip, userAgent });

        await db.recordTournamentViewLog(id, {
            visitorKey,
            deviceType: deviceInfo.deviceType,
            os: deviceInfo.os,
            browser: deviceInfo.browser,
            deviceLabel: deviceInfo.label,
            city: geo.city,
            region: geo.region,
            country: geo.country,
            locationLabel: geo.label,
            ip
        });

        const io = req.app.get('socketio');
        if (io) {
            io.emit('tournament_views_updated', { tournamentId: String(id), viewsCount });
        }
        res.json({ tournamentId: String(id), viewsCount });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const getTournamentViewsAnalytics = async (req, res) => {
    try {
        const { id } = req.params;
        const analytics = await db.getTournamentViewAnalytics(id);
        const io = req.app.get('socketio');
        const liveViewers = io?.sockets?.adapter?.rooms?.get(String(id))?.size || 0;
        const peakLiveViewers = Math.max(Number(analytics?.peakLiveViewers) || 0, liveViewers);
        res.json({ ...analytics, liveViewers, peakLiveViewers });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const updateTournament = async (req, res) => {
    try {
        const existingTournament = await db.getTournamentById(req.params.id);
        if (req.body.logo && typeof req.body.logo === 'string' && req.body.logo.startsWith('data:image/')) {
            const uploaded = await uploadImage(
                req.body.logo,
                'dabcricauction/tournaments',
                req.body.name || existingTournament?.name || req.params.id,
                existingTournament?.logo
            );
            if (uploaded?.secure_url) {
                req.body.logo = uploaded.secure_url;
            }
        } else if ((req.body.logo === '' || req.body.logo === null) && existingTournament?.logo) {
            await deleteImage(existingTournament.logo);
        }

        const tournament = await db.updateTournament(req.params.id, req.body);
        if (!tournament) return res.status(404).json({ message: 'Tournament not found' });
        res.json(tournament);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const deleteTournament = async (req, res) => {
    try {
        const id = req.params.id;
        const [existingTournament, teams, players] = await Promise.all([
            db.getTournamentById(id),
            db.getTeamsByTournament(id),
            db.getPlayersByTournament(id)
        ]);
        if (!existingTournament) {
            return res.status(404).json({ message: 'Tournament not found' });
        }
        if (
            req.authUser &&
            existingTournament.createdBy &&
            existingTournament.createdBy !== 'system' &&
            existingTournament.createdBy !== req.authUser._id
        ) {
            return res.status(403).json({ message: 'Only the tournament creator can delete this tournament' });
        }
        const rawUrlsToDelete = [
            existingTournament?.logo,
            ...(teams || []).flatMap(t => [t.logo, t.captainPhoto]),
            ...(players || []).map(p => p.image)
        ].filter(Boolean);

        if (rawUrlsToDelete.length > 0) {
            // Protect shared Cloudinary assets still referenced by other tournaments, teams, or players
            const allTournaments = await db.getTournaments();
            const otherIds = (allTournaments || []).map(t => t._id).filter(tid => tid && tid !== id);
            const protectedKeys = new Set();
            const addProtected = (url) => {
                if (!url || typeof url !== 'string') return;
                protectedKeys.add(url);
                const pid = extractPublicId(url);
                if (pid) protectedKeys.add(pid);
            };
            (allTournaments || []).filter(t => t._id !== id).forEach(t => addProtected(t.logo));
            await Promise.all(otherIds.map(async (tid) => {
                const [otherTeams, otherPlayers] = await Promise.all([
                    db.getTeamsByTournament(tid).catch(() => []),
                    db.getPlayersByTournament(tid).catch(() => [])
                ]);
                (otherTeams || []).forEach(t => { addProtected(t.logo); addProtected(t.captainPhoto); });
                (otherPlayers || []).forEach(p => addProtected(p.image));
            }));

            const safeUrlsToDelete = rawUrlsToDelete.filter(u => {
                const pid = extractPublicId(u);
                return !protectedKeys.has(u) && !(pid && protectedKeys.has(pid));
            });
            if (safeUrlsToDelete.length > 0) {
                await Promise.allSettled(safeUrlsToDelete.map(u => deleteImage(u)));
            }
        }

        await db.deleteTournament(id);
        res.json({ message: 'Tournament deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const getTournamentCredentials = async (req, res) => {
    try {
        const { id } = req.params;
        const creds = await db.getTournamentCredentials(id);
        res.json(creds);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const setTournamentCredentials = async (req, res) => {
    try {
        const { id } = req.params;
        const updated = await db.setTournamentCredentials(id, req.body);
        res.json({ message: 'Credentials updated successfully', data: updated });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

const addTournamentCredential = async (req, res) => {
    try {
        const { id } = req.params;

        // Auto Cloudinary upload for captain photo if provided (stored by captain name)
        if (req.body.captainPhoto && typeof req.body.captainPhoto === 'string' && req.body.captainPhoto.startsWith('data:image/')) {
            const uploaded = await uploadImage(
                req.body.captainPhoto,
                'dabcricauction/captains',
                req.body.captainName || req.body.username || 'captain'
            );
            if (uploaded?.secure_url) {
                req.body.captainPhoto = uploaded.secure_url;
            }
        }

        const newCred = await db.addTournamentCredential(id, req.body);
        res.status(201).json({ message: 'Credential created successfully', credential: newCred });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

const updateTournamentCredential = async (req, res) => {
    try {
        const { id, userId } = req.params;
        const existingUser = await db.findUserById(userId);
        const capName = req.body.captainName || existingUser?.captainName || req.body.username || existingUser?.username || 'captain';

        // Auto Cloudinary upload / overwrite / delete for captain photo if provided
        if (req.body.captainPhoto && typeof req.body.captainPhoto === 'string' && req.body.captainPhoto.startsWith('data:image/')) {
            const uploaded = await uploadImage(req.body.captainPhoto, 'dabcricauction/captains', capName, existingUser?.captainPhoto);
            if (uploaded?.secure_url) {
                req.body.captainPhoto = uploaded.secure_url;
            }
        } else if ((req.body.captainPhoto === '' || req.body.captainPhoto === null) && existingUser?.captainPhoto) {
            await deleteImage(existingUser.captainPhoto);
        }

        const updated = await db.updateTournamentCredential(id, userId, req.body);
        res.json({ message: 'Credential updated successfully', credential: updated });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

const deleteTournamentCredential = async (req, res) => {
    try {
        const { id, userId } = req.params;
        const existingUser = await db.findUserById(userId);
        if (existingUser?.captainPhoto) {
            await deleteImage(existingUser.captainPhoto);
        }
        await db.deleteTournamentCredential(id, userId);
        res.json({ message: 'Credential deleted successfully' });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

const registerPlayerSelf = async (req, res) => {
    try {
        const { id } = req.params;
        const tournament = await db.getTournamentById(id);
        if (!tournament) {
            return res.status(404).json({ message: 'Tournament not found' });
        }
        if (tournament.registrationOpen === false) {
            return res.status(403).json({
                message: 'Player self-registration is currently CLOSED by the tournament organizer.'
            });
        }

        // Automatic Cloudinary Upload for Self Player Registration (stored by player name)
        if (req.body.image && typeof req.body.image === 'string' && req.body.image.startsWith('data:image/')) {
            const uploaded = await uploadImage(req.body.image, 'dabcricauction/players', req.body.name || 'player');
            if (uploaded?.secure_url) {
                req.body.image = uploaded.secure_url;
            }
        }

        const player = await db.registerPlayerSelf(id, req.body);
        res.status(201).json({ message: 'Player registered successfully for auction', player });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

// --- SLOTS MANAGEMENT ---
const getTournamentSlots = async (req, res) => {
    try {
        const { id } = req.params;
        const slots = await db.getSlotsByTournament(id);
        res.json(slots);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const createTournamentSlot = async (req, res) => {
    try {
        const { id } = req.params;
        const slot = await db.createSlot(id, req.body);
        res.status(201).json({ message: 'Slot created successfully', slot });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

const updateTournamentSlot = async (req, res) => {
    try {
        const { slotId } = req.params;
        const updated = await db.updateSlot(slotId, req.body);
        res.json({ message: 'Slot updated successfully', slot: updated });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

const deleteTournamentSlot = async (req, res) => {
    try {
        const { slotId } = req.params;
        await db.deleteSlot(slotId);
        res.json({ message: 'Slot deleted successfully' });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

const assignPlayersToTournamentSlot = async (req, res) => {
    try {
        const { id, slotId } = req.params;
        const { playerIds } = req.body;
        const result = await db.assignPlayersToSlot(id, slotId, playerIds);
        res.json({ message: 'Players shifted to slot and base prices updated automatically', ...result });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

const reorderTournamentSlots = async (req, res) => {
    try {
        const { id } = req.params;
        const { slotIds } = req.body;
        const result = await db.reorderTournamentSlots(id, slotIds);
        const io = req.app.get('socketio') || req.app.get('io');
        if (io) {
            io.to(id).emit('sync_state');
        }
        res.json({ message: 'Slots order updated', ...result });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

const reorderTournamentSlotPlayers = async (req, res) => {
    try {
        const { id, slotId } = req.params;
        const { playerIds } = req.body;
        const result = await db.reorderSlotPlayers(id, slotId, playerIds);
        const io = req.app.get('socketio') || req.app.get('io');
        if (io) {
            io.to(id).emit('sync_state');
        }
        res.json({ message: 'Slot player order updated', ...result });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

const reopenUnsoldPlayersToSlot = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await db.bringUnsoldPlayersToAuction(id);
        res.json({ message: 'All unsold players brought into auction slot successfully', ...result });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

const getSafeTournamentPrefix = async (id) => {
    const t = await db.getTournamentById(id).catch(() => null);
    const clean = (t?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    return clean || 'Tournament';
};

// --- CSV EXPORT ---
const exportTournamentPlayersCSV = async (req, res) => {
    try {
        const { id } = req.params;
        const [csv, prefix] = await Promise.all([db.exportPlayersCSV(id), getSafeTournamentPrefix(id)]);
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${prefix}_Players_Report.csv"`);
        res.send(csv);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportTournamentSummaryCSV = async (req, res) => {
    try {
        const { id } = req.params;
        const [csv, prefix] = await Promise.all([db.exportTournamentSummaryCSV(id), getSafeTournamentPrefix(id)]);
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${prefix}_Auction_Summary.csv"`);
        res.send(csv);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportService = require('../services/exportService');

const exportTournamentTeamsCSV = async (req, res) => {
    try {
        const { id } = req.params;
        const [csv, prefix] = await Promise.all([exportService.exportTeamsCSV(id), getSafeTournamentPrefix(id)]);
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${prefix}_Teams_Report.csv"`);
        res.send(csv);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportTournamentSlotsCSV = async (req, res) => {
    try {
        const { id } = req.params;
        const [csv, prefix] = await Promise.all([exportService.exportSlotsCSV(id), getSafeTournamentPrefix(id)]);
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${prefix}_Slots_Report.csv"`);
        res.send(csv);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const sendExcel = (res, filename, buffer) => {
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(Buffer.from(buffer));
};

const sendPDF = (res, filename, buffer) => {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(Buffer.from(buffer));
};

const exportTournamentSummaryExcel = async (req, res) => {
    try {
        const { id } = req.params;
        const [buffer, prefix] = await Promise.all([exportService.generateSummaryExcelBuffer(id), getSafeTournamentPrefix(id)]);
        sendExcel(res, `${prefix}_Auction_Summary.xlsx`, buffer);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportTournamentPlayersExcel = async (req, res) => {
    try {
        const { id } = req.params;
        const [buffer, prefix] = await Promise.all([exportService.generatePlayersExcelBuffer(id), getSafeTournamentPrefix(id)]);
        sendExcel(res, `${prefix}_Players_Report.xlsx`, buffer);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportTournamentTeamsExcel = async (req, res) => {
    try {
        const { id } = req.params;
        const [buffer, prefix] = await Promise.all([exportService.generateTeamsExcelBuffer(id), getSafeTournamentPrefix(id)]);
        sendExcel(res, `${prefix}_Teams_Report.xlsx`, buffer);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportTournamentSlotsExcel = async (req, res) => {
    try {
        const { id } = req.params;
        const [buffer, prefix] = await Promise.all([exportService.generateSlotsExcelBuffer(id), getSafeTournamentPrefix(id)]);
        sendExcel(res, `${prefix}_Slots_Report.xlsx`, buffer);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportTournamentAnalyticsExcel = async (req, res) => {
    try {
        const { id } = req.params;
        const io = req.app.get('socketio');
        const liveViewers = io?.sockets?.adapter?.rooms?.get(String(id))?.size || 0;
        const [buffer, prefix] = await Promise.all([exportService.generateAnalyticsExcelBuffer(id, liveViewers), getSafeTournamentPrefix(id)]);
        sendExcel(res, `${prefix}_Spectator_Analytics.xlsx`, buffer);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportTournamentAnalyticsPDF = async (req, res) => {
    try {
        const { id } = req.params;
        const io = req.app.get('socketio');
        const liveViewers = io?.sockets?.adapter?.rooms?.get(String(id))?.size || 0;
        const [buffer, prefix] = await Promise.all([exportService.generateAnalyticsPDFBuffer(id, liveViewers), getSafeTournamentPrefix(id)]);
        sendPDF(res, `${prefix}_Spectator_Analytics.pdf`, buffer);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportTournamentAnalyticsCSV = async (req, res) => {
    try {
        const { id } = req.params;
        const [csv, prefix] = await Promise.all([exportService.exportAnalyticsCSV(id), getSafeTournamentPrefix(id)]);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${prefix}_Spectator_Analytics.csv"`);
        res.send('\uFEFF' + csv);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportTournamentSummaryPDF = async (req, res) => {
    try {
        const { id } = req.params;
        const [buffer, prefix] = await Promise.all([exportService.generateSummaryPDFBuffer(id), getSafeTournamentPrefix(id)]);
        sendPDF(res, `${prefix}_Auction_Summary.pdf`, buffer);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportTournamentPlayersPDF = async (req, res) => {
    try {
        const { id } = req.params;
        const [buffer, prefix] = await Promise.all([exportService.generatePlayersPDFBuffer(id), getSafeTournamentPrefix(id)]);
        sendPDF(res, `${prefix}_Players_Report.pdf`, buffer);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportTournamentTeamsPDF = async (req, res) => {
    try {
        const { id } = req.params;
        const [buffer, prefix] = await Promise.all([exportService.generateTeamsPDFBuffer(id), getSafeTournamentPrefix(id)]);
        sendPDF(res, `${prefix}_Teams_Report.pdf`, buffer);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const exportTournamentSlotsPDF = async (req, res) => {
    try {
        const { id } = req.params;
        const [buffer, prefix] = await Promise.all([exportService.generateSlotsPDFBuffer(id), getSafeTournamentPrefix(id)]);
        sendPDF(res, `${prefix}_Slots_Report.pdf`, buffer);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const getTournamentBids = async (req, res) => {
    try {
        const { id } = req.params;
        const { playerId } = req.query;
        const bids = await db.getBids(id, playerId);
        res.json(bids);
    } catch (err) {
        console.error('getTournamentBids error:', err);
        res.status(500).json({ message: err.message });
    }
};

const replaceInjuredPlayer = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await db.replaceInjuredPlayer(id, req.body);
        const io = req.app.get('socketio') || req.app.get('io');
        if (io) {
            io.to(id).emit('player_replaced', result);
            io.to(id).emit('sync_state');
        }
        res.json({ message: 'Injured player replaced successfully', ...result });
    } catch (err) {
        console.error('replaceInjuredPlayer error:', err);
        res.status(400).json({ message: err.message });
    }
};

const tradePlayers = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await db.tradePlayers(id, req.body);
        const io = req.app.get('socketio') || req.app.get('io');
        if (io) {
            io.to(id).emit('players_traded', result);
            io.to(id).emit('sync_state');
        }
        res.json({ message: 'Players traded successfully between teams', ...result });
    } catch (err) {
        console.error('tradePlayers error:', err);
        res.status(400).json({ message: err.message });
    }
};

const getTournamentTransfers = async (req, res) => {
    try {
        const { id } = req.params;
        const transfers = await db.getTournamentTransfers(id);
        res.json(transfers);
    } catch (err) {
        console.error('getTournamentTransfers error:', err);
        res.status(500).json({ message: err.message });
    }
};

const moveInjuredToUnsold = async (req, res) => {
    try {
        const { id, playerId } = req.params;
        const targetPlayerId = playerId || req.body?.playerId;
        if (!targetPlayerId) {
            return res.status(400).json({ message: 'Player ID is required' });
        }
        const result = await db.moveInjuredToUnsold(id, targetPlayerId);
        const io = req.app.get('socketio') || req.app.get('io');
        if (io) {
            io.to(id).emit('player_recovered', result);
            io.to(id).emit('sync_state');
        }
        res.json({ message: 'Player moved from injured to unsold pool successfully', ...result });
    } catch (err) {
        console.error('moveInjuredToUnsold error:', err);
        res.status(400).json({ message: err.message });
    }
};

module.exports = {
    createTournament,
    getTournaments,
    getTournamentById,
    recordTournamentView,
    getTournamentViewsAnalytics,
    updateTournament,
    deleteTournament,
    getTournamentCredentials,
    setTournamentCredentials,
    addTournamentCredential,
    updateTournamentCredential,
    deleteTournamentCredential,
    registerPlayerSelf,
    getTournamentSlots,
    createTournamentSlot,
    updateTournamentSlot,
    reorderTournamentSlots,
    deleteTournamentSlot,
    assignPlayersToTournamentSlot,
    reorderTournamentSlotPlayers,
    reopenUnsoldPlayersToSlot,
    exportTournamentPlayersCSV,
    exportTournamentSummaryCSV,
    exportTournamentTeamsCSV,
    exportTournamentSlotsCSV,
    exportTournamentSummaryExcel,
    exportTournamentPlayersExcel,
    exportTournamentTeamsExcel,
    exportTournamentSlotsExcel,
    exportTournamentAnalyticsExcel,
    exportTournamentSummaryPDF,
    exportTournamentPlayersPDF,
    exportTournamentTeamsPDF,
    exportTournamentSlotsPDF,
    exportTournamentAnalyticsPDF,
    exportTournamentAnalyticsCSV,
    getTournamentBids,
    replaceInjuredPlayer,
    tradePlayers,
    getTournamentTransfers,
    moveInjuredToUnsold
};
