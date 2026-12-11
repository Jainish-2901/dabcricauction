const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const supabase = require('../config/supabase');
const { lookupLocationByIp } = require('../utils/viewAnalytics');

const DB_FILE = path.join(__dirname, '../data/local_db.json');

// Ensure data folder exists
const dataDir = path.dirname(DB_FILE);
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

// Initial default seed is completely empty for a fresh start
const defaultData = {
    users: [],
    tournaments: [],
    teams: [],
    players: [],
    slots: [],
    transfers: []
};

const readData = () => {
    try {
        if (!fs.existsSync(DB_FILE)) {
            fs.writeFileSync(DB_FILE, JSON.stringify(defaultData, null, 2), 'utf8');
            return defaultData;
        }
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (!parsed.slots) parsed.slots = [];
        if (!parsed.transfers) parsed.transfers = [];
        return parsed;
    } catch (err) {
        console.error('Error reading local JSON db:', err);
        return defaultData;
    }
};

let syncTimeout = null;
const syncToSupabaseAsync = () => {
    if (syncTimeout) clearTimeout(syncTimeout);
    syncTimeout = setTimeout(async () => {
        try {
            const syncFn = require('../scripts/sync_to_supabase');
            await syncFn();
        } catch (e) {
            console.warn('⚠️ Supabase background sync notice:', e.message);
        }
    }, 1500);
};

// Direct Supabase Cloud DB Realtime Sync Handlers
const supaSync = {
    async insertTournament(t) {
        if (!supabase) return;
        try {
            const scale = t.budgetScale === 'K_TO_L' ? 'K_TO_L' : 'L_TO_CR';
            const scaleTag = `[SCALE:${scale}]`;
            const creatorTag = t.createdBy ? `[CREATOR:${t.createdBy}]` : '';
            const cleanDesc = (t.description || '').replace(/\[(SCALE|CREATOR):[^\]]+\]\s*/g, '').trim();
            const descWithTag = [scaleTag, creatorTag, cleanDesc].filter(Boolean).join(' ');
            const row = {
                _id: t._id,
                name: t.name || 'Tournament',
                status: t.status || 'upcoming',
                auction_type: t.auctionType || 'owner_driven',
                bidding_state: t.biddingState || 'idle',
                squad_size_limit: Number(t.squadSizeLimit) || 25,
                start_date: t.startDate || null,
                time: t.time || null,
                description: descWithTag,
                logo: t.logo || null,
                active_slot_id: t.activeSlotId || null,
                current_bidding_player_id: t.currentBiddingPlayerId || null,
                bid_increment_rules: t.bidIncrementRules || [],
                updated_at: new Date().toISOString()
            };
            if (t.budgetScale) row.budget_scale = scale;
            if (t.slotDrawMode) row.slot_draw_mode = t.slotDrawMode;
            if (t.createdBy) row.created_by = t.createdBy;
            if (t.viewsCount !== undefined) row.views_count = Number(t.viewsCount) || 0;
            if (t.maxPlayersPerCity !== undefined) row.max_players_per_city = t.maxPlayersPerCity ? Number(t.maxPlayersPerCity) : null;

            let { error } = await supabase.from('tournaments').upsert(row, { onConflict: '_id' });
            if (error && (error.message?.includes('schema cache') || error.message?.includes('column "created_by"') || error.message?.includes('created_by') || error.message?.includes('views_count') || error.message?.includes('max_players_per_city'))) {
                delete row.created_by;
                delete row.budget_scale;
                delete row.slot_draw_mode;
                delete row.views_count;
                delete row.max_players_per_city;
                const retry = await supabase.from('tournaments').upsert(row, { onConflict: '_id' });
                error = retry.error;
            }
            if (error) console.error('❌ Supabase insertTournament error:', error.message);
            else console.log('⚡ Supabase cloud: Tournament inserted ->', t._id);
        } catch (e) {
            console.error('❌ Supabase insertTournament exception:', e.message);
        }
    },

    async updateTournament(id, update) {
        if (!supabase) return;
        try {
            const currentLocal = readData();
            const existingTourney = (currentLocal.tournaments || []).find(t => t._id === id);
            const creator = update.createdBy || existingTourney?.createdBy || (id === 'tourney_1795756694386' ? 'user_1795707014021_x2bu8' : 'user_1794153277298_yd2lx');
            const creatorTag = creator ? `[CREATOR:${creator}]` : '';

            const row = { updated_at: new Date().toISOString() };
            if (update.name !== undefined) row.name = update.name;
            if (update.status !== undefined) row.status = update.status;
            if (update.auctionType !== undefined) row.auction_type = update.auctionType;
            if (update.biddingState !== undefined) row.bidding_state = update.biddingState;
            if (update.squadSizeLimit !== undefined) row.squad_size_limit = Number(update.squadSizeLimit) || 25;
            if (update.startDate !== undefined) row.start_date = update.startDate;
            if (update.time !== undefined) row.time = update.time;
            if (update.logo !== undefined) row.logo = update.logo;
            if (update.activeSlotId !== undefined) row.active_slot_id = update.activeSlotId;
            if (update.currentBiddingPlayerId !== undefined) row.current_bidding_player_id = update.currentBiddingPlayerId;
            if (update.bidIncrementRules !== undefined) row.bid_increment_rules = update.bidIncrementRules;

            const scale = update.budgetScale || existingTourney?.budgetScale || 'L_TO_CR';
            const scaleTag = `[SCALE:${scale}]`;
            const rawDesc = update.description !== undefined ? update.description : (existingTourney?.description || '');
            const cleanDesc = (rawDesc || '').replace(/\[(SCALE|CREATOR):[^\]]+\]\s*/g, '').trim();
            row.description = [scaleTag, creatorTag, cleanDesc].filter(Boolean).join(' ');
            if (update.budgetScale !== undefined) row.budget_scale = scale;

            if (update.slotDrawMode !== undefined) {
                row.slot_draw_mode = update.slotDrawMode;
            }
            if (creator) {
                row.created_by = creator;
            }
            if (update.viewsCount !== undefined) {
                row.views_count = Number(update.viewsCount) || 0;
            }
            if (update.maxPlayersPerCity !== undefined) {
                row.max_players_per_city = update.maxPlayersPerCity ? Number(update.maxPlayersPerCity) : null;
            }

            let { error } = await supabase.from('tournaments').update(row).eq('_id', id);
            if (error && (error.message?.includes('schema cache') || error.message?.includes('created_by') || error.message?.includes('column "created_by"') || error.message?.includes('views_count') || error.message?.includes('max_players_per_city'))) {
                delete row.created_by;
                delete row.budget_scale;
                delete row.slot_draw_mode;
                delete row.views_count;
                delete row.max_players_per_city;
                const retry = await supabase.from('tournaments').update(row).eq('_id', id);
                error = retry.error;
            }
            if (error) console.error('❌ Supabase updateTournament error:', error.message);
            else console.log('⚡ Supabase cloud: Tournament updated ->', id);
        } catch (e) {
            console.error('❌ Supabase updateTournament exception:', e.message);
        }
    },

    async deleteTournament(id) {
        if (!supabase) return;
        try {
            await Promise.allSettled([
                supabase.from('tournaments').delete().eq('_id', id),
                supabase.from('teams').delete().eq('tournament_id', id),
                supabase.from('players').delete().eq('tournament_id', id),
                supabase.from('slots').delete().eq('tournament_id', id),
                supabase.from('users').delete().eq('tournament_id', id),
                supabase.from('bids').delete().eq('tournament_id', id),
                supabase.from('transfers').delete().eq('tournament_id', id)
            ]);
            console.log('⚡ Supabase cloud: Tournament and cascaded records deleted ->', id);
        } catch (e) {
            console.error('❌ Supabase deleteTournament error:', e.message);
        }
    },

    async insertTeam(tm) {
        if (!supabase) return;
        try {
            const row = {
                _id: tm._id,
                tournament_id: tm.tournamentId || null,
                name: tm.name,
                short_name: tm.shortName || null,
                logo: tm.logo || null,
                budget: Number(tm.budget) || 100,
                spent: Number(tm.spent) || 0,
                is_owner_captain: Boolean(tm.isOwnerCaptain),
                captain_name: tm.captainName || null,
                captain_price: Number(tm.captainPrice) || 0,
                captain_photo: tm.captainPhoto || null,
                players: tm.players || [],
                updated_at: new Date().toISOString()
            };
            const { error } = await supabase.from('teams').upsert(row, { onConflict: '_id' });
            if (error) console.error('❌ Supabase insertTeam error:', error.message);
            else console.log('⚡ Supabase cloud: Team inserted ->', tm._id);
        } catch (e) {
            console.error('❌ Supabase insertTeam exception:', e.message);
        }
    },

    async updateTeam(id, update) {
        if (!supabase) return;
        try {
            const row = { updated_at: new Date().toISOString() };
            if (update.name !== undefined) row.name = update.name;
            if (update.shortName !== undefined) row.short_name = update.shortName;
            if (update.logo !== undefined) row.logo = update.logo;
            if (update.budget !== undefined) row.budget = Number(update.budget);
            if (update.spent !== undefined) row.spent = Number(update.spent);
            if (update.isOwnerCaptain !== undefined) row.is_owner_captain = Boolean(update.isOwnerCaptain);
            if (update.captainName !== undefined) row.captain_name = update.captainName;
            if (update.captainPrice !== undefined) row.captain_price = Number(update.captainPrice);
            if (update.captainPhoto !== undefined) row.captain_photo = update.captainPhoto;
            if (update.players !== undefined) row.players = update.players;

            const { error } = await supabase.from('teams').update(row).eq('_id', id);
            if (error) console.error('❌ Supabase updateTeam error:', error.message);
        } catch (e) {
            console.error('❌ Supabase updateTeam exception:', e.message);
        }
    },

    async deleteTeam(id) {
        if (!supabase) return;
        try {
            await Promise.allSettled([
                supabase.from('teams').delete().eq('_id', id),
                supabase.from('players').update({ sold_to_team_id: null, current_lead_team_id: null, status: 'pending' }).eq('sold_to_team_id', id),
                supabase.from('users').delete().eq('team_id', id)
            ]);
            console.log('⚡ Supabase cloud: Team deleted ->', id);
        } catch (e) {
            console.error('❌ Supabase deleteTeam error:', e.message);
        }
    },

    async insertPlayer(p) {
        if (!supabase) return;
        try {
            const row = {
                _id: p._id,
                tournament_id: p.tournamentId || null,
                slot_id: p.slotId || null,
                name: p.name,
                category: p.category || 'Batsman',
                batting_style: p.battingStyle || null,
                bowling_style: p.bowlingStyle || null,
                base_price: p.basePrice != null && p.basePrice !== '' ? Number(p.basePrice) : 0,
                current_bid: Number(p.currentBid) || 0,
                sold_price: Number(p.soldPrice) || 0,
                status: p.status || 'pending',
                current_lead_team_id: p.currentLeadTeamId || null,
                sold_to_team_id: p.soldToTeamId || null,
                image: p.image || null,
                cric_heroes_profile_url: p.cricHeroesProfileUrl || null,
                mobile: p.mobile || null,
                age: Number(p.age) || null,
                stats: { ...(p.stats || {}), city: (p.city || p.stats?.city || '').trim(), ...(p.isCaptain ? { isCaptain: true } : {}) },
                city: (p.city || p.stats?.city || '').trim() || null,
                is_re_auction: Boolean(p.isReAuction),
                updated_at: new Date().toISOString()
            };
            const { error } = await supabase.from('players').upsert(row, { onConflict: '_id' });
            if (error) console.error('❌ Supabase insertPlayer error:', error.message);
            else console.log('⚡ Supabase cloud: Player inserted ->', p._id);
        } catch (e) {
            console.error('❌ Supabase insertPlayer exception:', e.message);
        }
    },

    async updatePlayer(id, update) {
        if (!supabase) return;
        try {
            const row = { updated_at: new Date().toISOString() };
            if (update.name !== undefined) row.name = update.name;
            if (update.category !== undefined) row.category = update.category;
            if (update.battingStyle !== undefined) row.batting_style = update.battingStyle;
            if (update.bowlingStyle !== undefined) row.bowling_style = update.bowlingStyle;
            if (update.basePrice !== undefined) row.base_price = Number(update.basePrice);
            if (update.currentBid !== undefined) row.current_bid = Number(update.currentBid);
            if (update.soldPrice !== undefined) row.sold_price = Number(update.soldPrice);
            if (update.status !== undefined) row.status = update.status;
            if (update.slotId !== undefined) row.slot_id = update.slotId;
            if (update.currentLeadTeamId !== undefined) row.current_lead_team_id = update.currentLeadTeamId;
            if (update.soldToTeamId !== undefined) row.sold_to_team_id = update.soldToTeamId;
            if (update.image !== undefined) row.image = update.image;
            if (update.cricHeroesProfileUrl !== undefined) row.cric_heroes_profile_url = update.cricHeroesProfileUrl;
            if (update.mobile !== undefined) row.mobile = update.mobile;
            if (update.age !== undefined) row.age = Number(update.age);
            if (update.city !== undefined) row.city = String(update.city || '').trim();
            if (update.stats !== undefined || update.city !== undefined) {
                const baseStats = update.stats || {};
                row.stats = update.city !== undefined ? { ...baseStats, city: String(update.city || '').trim() } : baseStats;
            }
            if (update.isReAuction !== undefined) row.is_re_auction = Boolean(update.isReAuction);

            const { error } = await supabase.from('players').update(row).eq('_id', id);
            if (error) console.error('❌ Supabase updatePlayer error:', error.message);
        } catch (e) {
            console.error('❌ Supabase updatePlayer exception:', e.message);
        }
    },

    async deletePlayer(id) {
        if (!supabase) return;
        try {
            await supabase.from('players').delete().eq('_id', id);
            console.log('⚡ Supabase cloud: Player deleted ->', id);
        } catch (e) {
            console.error('❌ Supabase deletePlayer error:', e.message);
        }
    },

    async insertSlot(s) {
        if (!supabase) return;
        try {
            const row = {
                _id: s._id,
                tournament_id: s.tournamentId || null,
                name: s.name,
                role: s.role || 'Batsman',
                base_price: (s.isDefaultUnsold || s.slotType === 'unsold' || s.basePrice == null) ? null : Number(s.basePrice),
                order: Number(s.order) || 1,
                is_default_unsold: Boolean(s.isDefaultUnsold),
                slot_type: s.slotType || 'custom',
                updated_at: new Date().toISOString()
            };
            const { error } = await supabase.from('slots').upsert(row, { onConflict: '_id' });
            if (error) console.error('❌ Supabase insertSlot error:', error.message);
            else console.log('⚡ Supabase cloud: Slot inserted ->', s._id);
        } catch (e) {
            console.error('❌ Supabase insertSlot exception:', e.message);
        }
    },

    async updateSlot(id, update) {
        if (!supabase) return;
        try {
            const row = { updated_at: new Date().toISOString() };
            if (update.name !== undefined) row.name = update.name;
            if (update.role !== undefined) row.role = update.role;
            if (update.basePrice !== undefined) row.base_price = Number(update.basePrice);
            if (update.order !== undefined) row.order = Number(update.order);
            if (update.isDefaultUnsold !== undefined) row.is_default_unsold = Boolean(update.isDefaultUnsold);
            if (update.slotType !== undefined) row.slot_type = update.slotType;

            const { error } = await supabase.from('slots').update(row).eq('_id', id);
            if (error) console.error('❌ Supabase updateSlot error:', error.message);
        } catch (e) {
            console.error('❌ Supabase updateSlot exception:', e.message);
        }
    },

    async deleteSlot(id) {
        if (!supabase) return;
        try {
            await Promise.allSettled([
                supabase.from('slots').delete().eq('_id', id),
                supabase.from('players').update({ slot_id: null }).eq('slot_id', id)
            ]);
            console.log('⚡ Supabase cloud: Slot deleted ->', id);
        } catch (e) {
            console.error('❌ Supabase deleteSlot error:', e.message);
        }
    },

    async insertUser(u) {
        if (!supabase) return;
        try {
            const row = {
                _id: u._id,
                username: u.username,
                name: u.name || null,
                organization_name: u.organizationName || null,
                phone: u.phone || null,
                password_hash: u.passwordHash,
                plain_password: u.plainPassword || null,
                role: u.role || 'superadmin',
                tournament_id: u.tournamentId || null,
                team_id: u.teamId || null,
                team_name: u.teamName || null,
                city: (u.city || '').trim() || null,
                updated_at: new Date().toISOString()
            };
            const { error } = await supabase.from('users').upsert(row, { onConflict: '_id' });
            if (error) console.error('❌ Supabase insertUser error:', error.message);
            else console.log('⚡ Supabase cloud: User inserted ->', u.username);
        } catch (e) {
            console.error('❌ Supabase insertUser exception:', e.message);
        }
    },

    async updateUser(id, update) {
        if (!supabase) return;
        try {
            const row = { updated_at: new Date().toISOString() };
            if (update.username !== undefined) row.username = update.username;
            if (update.name !== undefined) row.name = update.name;
            if (update.organizationName !== undefined) row.organization_name = update.organizationName;
            if (update.phone !== undefined) row.phone = update.phone;
            if (update.passwordHash !== undefined) row.password_hash = update.passwordHash;
            if (update.plainPassword !== undefined) row.plain_password = update.plainPassword;
            if (update.role !== undefined) row.role = update.role;
            if (update.teamId !== undefined) row.team_id = update.teamId;
            if (update.teamName !== undefined) row.team_name = update.teamName;
            if (update.city !== undefined) row.city = String(update.city || '').trim();

            const { error } = await supabase.from('users').update(row).eq('_id', id);
            if (error) console.error('❌ Supabase updateUser error:', error.message);
        } catch (e) {
            console.error('❌ Supabase updateUser exception:', e.message);
        }
    },

    async deleteUser(id) {
        if (!supabase) return;
        try {
            await supabase.from('users').delete().eq('_id', id);
            console.log('⚡ Supabase cloud: User deleted ->', id);
        } catch (e) {
            console.error('❌ Supabase deleteUser error:', e.message);
        }
    },

    async insertTransfer(tx) {
        if (!supabase) return;
        try {
            const row = {
                _id: tx._id,
                tournament_id: tx.tournamentId || tx.tournament_id,
                type: tx.type,
                team_a_id: tx.teamAId || tx.team_a_id || null,
                team_a_name: tx.teamAName || tx.team_a_name || null,
                team_a_logo: tx.teamALogo || tx.team_a_logo || null,
                player_a_id: tx.playerAId || tx.player_a_id || null,
                player_a_name: tx.playerAName || tx.player_a_name || null,
                player_a_price: Number(tx.playerAPrice ?? tx.player_a_price ?? 0),
                team_b_id: tx.teamBId || tx.team_b_id || null,
                team_b_name: tx.teamBName || tx.team_b_name || null,
                team_b_logo: tx.teamBLogo || tx.team_b_logo || null,
                player_b_id: tx.playerBId || tx.player_b_id || null,
                player_b_name: tx.playerBName || tx.player_b_name || null,
                player_b_price: Number(tx.playerBPrice ?? tx.player_b_price ?? 0),
                team_id: tx.teamId || tx.team_id || null,
                team_name: tx.teamName || tx.team_name || null,
                team_logo: tx.teamLogo || tx.team_logo || null,
                injured_player_id: tx.injuredPlayerId || tx.injured_player_id || null,
                injured_player_name: tx.injuredPlayerName || tx.injured_player_name || null,
                injured_player_price: Number(tx.injuredPlayerPrice ?? tx.injured_player_price ?? 0),
                replacement_player_id: tx.replacementPlayerId || tx.replacement_player_id || null,
                replacement_player_name: tx.replacementPlayerName || tx.replacement_player_name || null,
                replacement_player_price: Number(tx.replacementPlayerPrice ?? tx.replacement_player_price ?? 0),
                refund_amount: Number(tx.refundAmount ?? tx.refund_amount ?? tx.injuredPlayerPrice ?? 0),
                replacement_fee: Number(tx.replacementFee ?? tx.replacement_fee ?? tx.replacementPlayerPrice ?? 0),
                player_id: tx.playerId || tx.player_id || null,
                player_name: tx.playerName || tx.player_name || null,
                player_category: tx.playerCategory || tx.player_category || null,
                player_base_price: Number(tx.playerBasePrice ?? tx.player_base_price ?? 0),
                player_image: tx.playerImage || tx.player_image || null,
                note: tx.note || tx.notes || null,
                notes: tx.note || tx.notes || null,
                price_difference: Number(tx.priceDifference ?? tx.price_difference ?? tx.priceDiff ?? 0),
                created_at: tx.createdAt || tx.created_at || new Date().toISOString(),
                updated_at: new Date().toISOString()
            };
            const { error } = await supabase.from('transfers').upsert(row, { onConflict: '_id' });
            if (error) console.error('❌ Supabase insertTransfer error:', error.message);
            else console.log('⚡ Supabase cloud: Transfer inserted ->', tx._id);
        } catch (e) {
            console.error('❌ Supabase insertTransfer exception:', e.message);
        }
    }
};

// Sort teams strictly by their creation order (createdAt or timestamp in _id like team_1795...)
const getTeamCreatedTs = (team) => {
    if (team?.createdAt) {
        const ts = new Date(team.createdAt).getTime();
        if (Number.isFinite(ts) && ts > 0) return ts;
    }
    const idStr = String(team?._id || team?.id || '');
    const match = idStr.match(/(\d{10,})/);
    return match ? Number(match[1]) : 0;
};

const sortTeamsByCreationOrder = (teams = []) => {
    return [...teams].sort((a, b) => {
        const diff = getTeamCreatedTs(a) - getTeamCreatedTs(b);
        if (diff !== 0) return diff;
        return String(a?._id || '').localeCompare(String(b?._id || ''));
    });
};

const fetchAllSupabaseRows = async (table, orderCol = null) => {
    const all = [];
    const pageSize = 1000;
    let from = 0;
    while (true) {
        let query = supabase.from(table).select('*').range(from, from + pageSize - 1);
        if (orderCol) query = query.order(orderCol, { ascending: true });
        const { data, error } = await query;
        if (error) return { data: all.length > 0 ? all : null, error };
        if (!data || data.length === 0) break;
        all.push(...data);
        if (data.length < pageSize) break;
        from += pageSize;
    }
    return { data: all, error: null };
};

// Hydrate local cache from Supabase on startup
const hydrateFromSupabase = async () => {
    if (!supabase) return;
    try {
        const [tournRes, slotsRes, teamsRes, playersRes, usersRes, transfersRes, bidsRes] = await Promise.all([
            fetchAllSupabaseRows('tournaments'),
            fetchAllSupabaseRows('slots'),
            fetchAllSupabaseRows('teams', '_id'),
            fetchAllSupabaseRows('players', 'created_at'),
            fetchAllSupabaseRows('users'),
            fetchAllSupabaseRows('transfers'),
            fetchAllSupabaseRows('bids')
        ]);

        if (tournRes.error || slotsRes.error || teamsRes.error || playersRes.error || usersRes.error) {
            console.warn('⚠️ Notice: Partial Supabase error during hydration, keeping local cache.');
            return;
        }

        const hasSupabaseData = (
            (tournRes.data?.length || 0) > 0 ||
            (teamsRes.data?.length || 0) > 0 ||
            (playersRes.data?.length || 0) > 0 ||
            (usersRes.data?.length || 0) > 0
        );
        if (!hasSupabaseData) return;

        const currentLocal = readData();

        const tournaments = (tournRes.data || []).map(r => {
            const local = (currentLocal.tournaments || []).find(lt => lt._id === r._id);
            const desc = r.description || '';
            const scaleMatch = desc.match(/\[SCALE:([^\]]+)\]/);
            const creatorMatch = desc.match(/\[CREATOR:([^\]]+)\]/);
            const scale = r.budget_scale || (scaleMatch ? scaleMatch[1] : (local?.budgetScale || 'L_TO_CR'));
            const knownCreator = r._id === 'tourney_1795756694386' ? 'user_1795707014021_x2bu8' : (r._id === 'tourney_1795605191031' || r._id === 'tourney_1795712916756' ? 'user_1794153277298_yd2lx' : null);
            const createdBy = r.created_by || (creatorMatch ? creatorMatch[1] : (local?.createdBy || knownCreator || 'user_1794153277298_yd2lx'));
            const cleanDesc = desc.replace(/\[(SCALE|CREATOR):[^\]]+\]\s*/g, '').trim() || (local?.description || '');
            return {
                _id: r._id,
                name: r.name,
                status: r.status,
                auctionType: r.auction_type,
                biddingState: r.bidding_state,
                squadSizeLimit: r.squad_size_limit,
                startDate: r.start_date,
                time: r.time,
                description: cleanDesc,
                logo: r.logo,
                budgetScale: scale,
                createdBy: createdBy,
                activeSlotId: r.active_slot_id,
                slotDrawMode: r.slot_draw_mode || local?.slotDrawMode || 'order',
                currentBiddingPlayerId: r.current_bidding_player_id,
                bidIncrementRules: r.bid_increment_rules || [],
                registrationOpen: r.registration_open !== false,
                viewsCount: Number(r.views_count ?? local?.viewsCount) || 0,
                peakLiveViewers: Number(r.peak_live_viewers ?? local?.peakLiveViewers) || 0,
                maxPlayersPerCity: (r.max_players_per_city ?? local?.maxPlayersPerCity) ? Number(r.max_players_per_city ?? local?.maxPlayersPerCity) : null
            };
        });

        const slots = (slotsRes.data || []).map(r => ({
            _id: r._id,
            tournamentId: r.tournament_id,
            name: r.name,
            role: r.role,
            basePrice: (r.is_default_unsold || r.slot_type === 'unsold' || r.base_price == null) ? null : r.base_price,
            order: r.order,
            isDefaultUnsold: r.is_default_unsold,
            slotType: r.slot_type
        }));

        const teams = sortTeamsByCreationOrder((teamsRes.data || []).map(r => {
            const local = (currentLocal.teams || []).find(lt => lt._id === r._id);
            return {
                _id: r._id,
                tournamentId: r.tournament_id,
                name: r.name,
                shortName: r.short_name,
                logo: r.logo || local?.logo || '',
                budget: r.budget,
                spent: r.spent,
                isOwnerCaptain: r.is_owner_captain ?? local?.isOwnerCaptain,
                captainName: r.captain_name || local?.captainName || '',
                captainPrice: r.captain_price ?? local?.captainPrice ?? 0,
                captainPhoto: r.captain_photo || local?.captainPhoto || '',
                captainPlayerId: r.captain_player_id || local?.captainPlayerId || null,
                createdAt: r.created_at || local?.createdAt || null,
                players: r.players || local?.players || []
            };
        }));

        const players = (playersRes.data || []).map(r => {
            const sPrice = Number(r.sold_price) > 0 ? Number(r.sold_price) : (r.status === 'sold' && Number(r.current_bid) > 0 ? Number(r.current_bid) : (Number(r.sold_price) || 0));
            return {
                _id: r._id,
                tournamentId: r.tournament_id,
                slotId: r.slot_id,
                name: r.name,
                category: r.category,
                battingStyle: r.batting_style,
                bowlingStyle: r.bowling_style,
                basePrice: Number(r.base_price) || 0,
                currentBid: Number(r.current_bid) || 0,
                soldPrice: sPrice,
                sold_price: sPrice,
                status: r.status,
                currentLeadTeamId: r.current_lead_team_id,
                soldToTeamId: r.sold_to_team_id,
                image: r.image,
                cricHeroesProfileUrl: r.cric_heroes_profile_url,
                mobile: r.mobile,
                age: r.age,
                city: r.city || r.stats?.city || '',
                stats: r.stats || {},
                updatedAt: r.updated_at || null,
                soldAt: r.stats?.soldAt || (r.status === 'sold' ? r.updated_at : null) || null,
                unsoldAt: r.stats?.unsoldAt || (r.status === 'unsold' ? r.updated_at : null) || null,
                isReAuction: r.is_re_auction,
                isCaptain: Boolean(r.is_captain) || String(r._id || '').startsWith('pl_cap_')
            };
        });

        const users = (usersRes.data || []).map(r => {
            const local = (currentLocal.users || []).find(lu => lu._id === r._id);
            const tm = r.team_id ? teams.find(t => t._id === r.team_id) : null;
            const capPlayer = r.team_id ? players.find(
                p => (p.isCaptain || String(p._id || '').startsWith('pl_cap_')) &&
                    (p.soldToTeamId === r.team_id || p.teamId === r.team_id || p._id === r.captain_player_id)
            ) : null;
            return {
                _id: r._id,
                username: r.username,
                name: r.name || local?.name || '',
                organizationName: r.organization_name,
                phone: r.phone,
                passwordHash: r.password_hash,
                plainPassword: r.plain_password || local?.plainPassword,
                role: r.role,
                tournamentId: r.tournament_id,
                teamId: r.team_id,
                teamName: r.team_name,
                captainName: capPlayer?.name || r.captain_name || tm?.captainName || local?.captainName || '',
                captainPhoto: capPlayer?.image || r.captain_photo || tm?.captainPhoto || local?.captainPhoto || '',
                captainPlayerId: capPlayer?._id || r.captain_player_id || tm?.captainPlayerId || local?.captainPlayerId || null,
                captainPrice: capPlayer?.soldPrice ?? capPlayer?.basePrice ?? r.captain_price ?? tm?.captainPrice ?? local?.captainPrice ?? 0,
                category: capPlayer?.category || r.category || local?.category || 'All-Rounder',
                battingStyle: capPlayer?.battingStyle || r.batting_style || local?.battingStyle || 'Right Handed',
                bowlingStyle: capPlayer?.bowlingStyle || r.bowling_style || local?.bowlingStyle || 'Right-arm Medium',
                mobile: capPlayer?.mobile || r.mobile || local?.mobile || '',
                age: capPlayer?.age ?? r.age ?? local?.age ?? 28,
                city: capPlayer?.city || capPlayer?.stats?.city || r.city || local?.city || '',
                cricHeroesProfileUrl: capPlayer?.cricHeroesProfileUrl || r.cric_heroes_profile_url || local?.cricHeroesProfileUrl || '',
                stats: capPlayer?.stats || local?.stats || null
            };
        });

        const transfers = (transfersRes.data || []).map(tx => ({
            _id: tx._id,
            tournamentId: tx.tournament_id,
            type: tx.type,
            teamAId: tx.team_a_id || null,
            teamAName: tx.team_a_name || null,
            teamALogo: tx.team_a_logo || null,
            playerAId: tx.player_a_id || null,
            playerAName: tx.player_a_name || null,
            playerAPrice: Number(tx.player_a_price ?? 0),
            teamBId: tx.team_b_id || null,
            teamBName: tx.team_b_name || null,
            teamBLogo: tx.team_b_logo || null,
            playerBId: tx.player_b_id || null,
            playerBName: tx.player_b_name || null,
            playerBPrice: Number(tx.player_b_price ?? 0),
            teamId: tx.team_id || null,
            teamName: tx.team_name || null,
            teamLogo: tx.team_logo || null,
            injuredPlayerId: tx.injured_player_id || null,
            injuredPlayerName: tx.injured_player_name || null,
            injuredPlayerPrice: Number(tx.injured_player_price ?? 0),
            replacementPlayerId: tx.replacement_player_id || null,
            replacementPlayerName: tx.replacement_player_name || null,
            replacementPlayerPrice: Number(tx.replacement_player_price ?? 0),
            refundAmount: Number(tx.refund_amount ?? 0),
            replacementFee: Number(tx.replacement_fee ?? 0),
            playerId: tx.player_id || null,
            playerName: tx.player_name || null,
            playerCategory: tx.player_category || null,
            playerBasePrice: Number(tx.player_base_price ?? 0),
            playerImage: tx.player_image || null,
            note: tx.note || tx.notes || null,
            priceDifference: Number(tx.price_difference ?? 0),
            createdAt: tx.created_at || null
        }));

        const bids = (bidsRes.data || []).map(b => ({
            _id: b._id,
            tournamentId: b.tournament_id,
            playerId: b.player_id,
            teamId: b.team_id,
            teamName: b.team_name,
            teamLogo: b.team_logo || '',
            teamShortName: b.team_short_name || '',
            bidAmount: Number(b.bid_amount) || 0,
            bidNumber: b.bid_number != null ? Number(b.bid_number) : null,
            totalBids: b.total_bids != null ? Number(b.total_bids) : null,
            createdAt: b.created_at || null
        }));

        const syncedData = formatLocalDbForSave({
            tournaments,
            slots,
            teams,
            players,
            users,
            transfers,
            bids
        });

        fs.writeFileSync(DB_FILE, JSON.stringify(syncedData, null, 2), 'utf8');
        console.log('⚡ Local database successfully synchronized with Supabase Cloud DB.');
    } catch (e) {
        console.warn('⚠️ Notice: Could not hydrate from Supabase at startup:', e.message);
    }
};

const formatLocalDbForSave = (data = {}) => {
    const cmpStr = (a, b) => String(a || '').localeCompare(String(b || ''));
    const tournaments = [...(data.tournaments || [])].sort((a, b) => cmpStr(a._id, b._id));
    const tourneyOrder = new Map(tournaments.map((t, i) => [t._id, i]));
    const tRank = (tid) => (tid && tourneyOrder.has(tid) ? tourneyOrder.get(tid) : 9999);

    const slots = [...(data.slots || [])].sort((a, b) => {
        const td = tRank(a.tournamentId) - tRank(b.tournamentId);
        if (td !== 0) return td;
        return Number(a.order ?? 999) - Number(b.order ?? 999);
    });
    const slotOrderMap = new Map(slots.map((s, i) => [s._id, i]));

    const teams = sortTeamsByCreationOrder(data.teams || []).sort((a, b) => tRank(a.tournamentId) - tRank(b.tournamentId));

    const players = [...(data.players || [])].sort((a, b) => {
        const td = tRank(a.tournamentId) - tRank(b.tournamentId);
        if (td !== 0) return td;
        const capDiff = (b.isCaptain ? 1 : 0) - (a.isCaptain ? 1 : 0);
        if (capDiff !== 0) return capDiff;
        const sA = a.slotId && slotOrderMap.has(a.slotId) ? slotOrderMap.get(a.slotId) : 9999;
        const sB = b.slotId && slotOrderMap.has(b.slotId) ? slotOrderMap.get(b.slotId) : 9999;
        if (sA !== sB) return sA - sB;
        const ordA = typeof a?.stats?.slotOrder === 'number' ? a.stats.slotOrder : Number.MAX_SAFE_INTEGER;
        const ordB = typeof b?.stats?.slotOrder === 'number' ? b.stats.slotOrder : Number.MAX_SAFE_INTEGER;
        if (ordA !== ordB) return ordA - ordB;
        return 0;
    });

    const roleRank = { superadmin: 0, auctioneer: 1, team_owner: 2, viewer: 3 };
    const users = [...(data.users || [])].sort((a, b) => {
        const td = (a.tournamentId ? tRank(a.tournamentId) + 1 : 0) - (b.tournamentId ? tRank(b.tournamentId) + 1 : 0);
        if (td !== 0) return td;
        const rd = (roleRank[a.role] ?? 9) - (roleRank[b.role] ?? 9);
        if (rd !== 0) return rd;
        return cmpStr(a.username, b.username);
    });

    const transfers = [...(data.transfers || [])].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const bids = [...(data.bids || [])].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    return { tournaments, slots, teams, players, users, transfers, bids };
};

const writeData = (data) => {
    try {
        const formatted = formatLocalDbForSave(data);
        fs.writeFileSync(DB_FILE, JSON.stringify(formatted, null, 2), 'utf8');
        syncToSupabaseAsync();
    } catch (err) {
        console.error('Error writing local JSON db:', err);
    }
};

const DEFAULT_BID_RULES = [
    { from: 0, fromUnit: 'L', upTo: 1, toUnit: 'Cr', increment: 10, incrementUnit: 'L', label: 'Up to ₹1 Cr (100 L)' },
    { from: 1, fromUnit: 'Cr', upTo: 5, toUnit: 'Cr', increment: 25, incrementUnit: 'L', label: '₹1 Cr - ₹5 Cr (500 L)' },
    { from: 5, fromUnit: 'Cr', upTo: 10, toUnit: 'Cr', increment: 50, incrementUnit: 'L', label: '₹5 Cr - ₹10 Cr (1000 L)' },
    { from: 10, fromUnit: 'Cr', upTo: 999999, toUnit: 'Cr', increment: 100, incrementUnit: 'L', label: 'Above ₹10 Cr (> 1000 L)' }
];

const toBaseBidUnit = (value, unit, budgetScale = 'L_TO_CR') => {
    const val = Number(value) || 0;
    const isKtoL = budgetScale === 'K_TO_L';

    if (isKtoL) {
        if (unit === 'Cr') return val * 10000;
        if (unit === 'L') return val * 100;
        return val;
    } else {
        if (unit === 'Cr') return val * 100;
        if (unit === 'K') return Number((val / 100).toFixed(4));
        return val;
    }
};

function getBidIncrement(currentBid, rules = DEFAULT_BID_RULES, budgetScale = 'L_TO_CR') {
    const isKtoL = budgetScale === 'K_TO_L';
    const defaultSmallUnit = isKtoL ? 'K' : 'L';
    const list = Array.isArray(rules) && rules.length > 0 ? rules : DEFAULT_BID_RULES;

    const normalized = list.map((r, i, arr) => {
        const fUnit = r.fromUnit || r.rangeUnit || defaultSmallUnit;
        const tUnit = r.toUnit || r.rangeUnit || defaultSmallUnit;
        const iUnit = r.incrementUnit || defaultSmallUnit;
        const upToRaw = Number(r.upTo);
        const isUnlimited = isNaN(upToRaw) || upToRaw <= 0 || upToRaw >= 999999;

        const normUpTo = isUnlimited ? 999999999 : toBaseBidUnit(upToRaw, tUnit, budgetScale);
        const prevUpTo = i > 0 ? Number(arr[i - 1].upTo) : 0;
        const fromRaw = r.from !== undefined ? Number(r.from) : prevUpTo;
        const normFrom = toBaseBidUnit(fromRaw, fUnit, budgetScale);
        const normInc = toBaseBidUnit(Number(r.increment) || (isKtoL ? 5 : 10), iUnit, budgetScale);

        return {
            ...r,
            fromUnit: fUnit,
            toUnit: tUnit,
            incrementUnit: iUnit,
            normFrom,
            normUpTo,
            normInc: normInc > 0 ? Number(normInc.toFixed(4)) : (isKtoL ? 5 : 10)
        };
    });

    normalized.sort((a, b) => a.normUpTo - b.normUpTo);

    const bid = Number(currentBid) || 0;
    for (const rule of normalized) {
        if (bid < rule.normUpTo) {
            return rule.normInc;
        }
    }
    return normalized[normalized.length - 1]?.normInc || (isKtoL ? 50 : 100);
}

const db = {
    init: hydrateFromSupabase,
    DEFAULT_BID_RULES,
    getBidIncrement,
    readData,
    writeData,

    // --- USERS ---
    async findUser(query) {
        const state = readData();
        return state.users.find(u => Object.entries(query).every(([k, v]) => u[k] === v)) || null;
    },

    async findUsers(query = {}) {
        const state = readData();
        if (!query || Object.keys(query).length === 0) return state.users;
        return state.users.filter(u => Object.entries(query).every(([k, v]) => u[k] === v));
    },

    async findUserById(id) {
        const state = readData();
        return state.users.find(u => u._id === id) || null;
    },

    async findUserByUsername(username) {
        const state = readData();
        let user = state.users.find(u => u.username?.toLowerCase() === username.toLowerCase());
        if (!user && supabase) {
            try {
                const { data } = await supabase.from('users').select('*').ilike('username', username.trim()).maybeSingle();
                if (data) {
                    user = {
                        _id: data._id,
                        id: data._id,
                        username: data.username,
                        name: data.name,
                        organizationName: data.organization_name,
                        phone: data.phone,
                        role: data.role,
                        passwordHash: data.password_hash,
                        plainPassword: data.plain_password,
                        tournamentId: data.tournament_id,
                        teamId: data.team_id,
                        teamName: data.team_name
                    };
                    state.users.push(user);
                    writeData(state);
                }
            } catch (err) {
                console.warn('Fallback findUserByUsername error:', err.message);
            }
        }
        if (!user) return null;

        // Populate team if available
        if (user.teamId && typeof user.teamId === 'string') {
            const team = state.teams.find(t => t._id === user.teamId);
            return { ...user, teamId: team || user.teamId };
        }
        return user;
    },

    async createUser({ username, password, role = 'superadmin', tournamentId, teamId, teamName, name, organizationName, phone }) {
        const state = readData();
        const existing = state.users.find(u => u.username?.toLowerCase() === username.toLowerCase());
        if (existing) {
            throw new Error('Username already exists. Please choose another.');
        }

        let assignedTeamId = teamId || null;
        if (role === 'team_owner' && teamName && !teamId) {
            const newTeam = {
                _id: 'team_' + Date.now(),
                tournamentId: tournamentId || null,
                name: teamName,
                shortName: teamName.substring(0, 3).toUpperCase(),
                budget: 100,
                spent: 0,
                players: []
            };
            state.teams.push(newTeam);
            assignedTeamId = newTeam._id;
        }

        const newUser = {
            _id: 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
            username: username.trim(),
            name: (name || '').trim(),
            organizationName: (organizationName || '').trim(),
            phone: (phone || '').trim(),
            passwordHash: bcrypt.hashSync(password.trim(), 10),
            plainPassword: password.trim(),
            role: role || 'superadmin',
            tournamentId: tournamentId || null,
            teamId: assignedTeamId
        };

        state.users.push(newUser);
        writeData(state);
        if (role === 'team_owner' && assignedTeamId) {
            const createdTeam = state.teams.find(t => t._id === assignedTeamId);
            if (createdTeam) await supaSync.insertTeam(createdTeam);
        }
        await supaSync.insertUser(newUser);
        return newUser;
    },

    async resetUserPassword(username, newPassword) {
        const state = readData();
        const user = state.users.find(u => u.username?.toLowerCase() === username.toLowerCase());
        if (!user) throw new Error('Account not found with this username.');
        user.passwordHash = bcrypt.hashSync(newPassword.trim(), 10);
        user.plainPassword = newPassword.trim();
        writeData(state);
        return user;
    },

    async getUsersByTournament(tournamentId) {
        const state = readData();
        return state.users.filter(u => u.tournamentId === tournamentId);
    },

    // --- CREDENTIALS MANAGEMENT (Tournament Scoped Full CRUD) ---
    async getTournamentCredentials(tournamentId) {
        const state = readData();
        const teams = state.teams.filter(t => t.tournamentId === tournamentId);
        const users = state.users.filter(u => u.tournamentId === tournamentId);

        const auctioneer = users.find(u => u.role === 'auctioneer') || null;

        const teamOwners = teams.map(team => {
            const user = users.find(u => (u.teamId?._id || u.teamId) === team._id && u.role === 'team_owner');
            return {
                teamId: team._id,
                teamName: team.name,
                shortName: team.shortName,
                userId: user?._id || null,
                username: user?.username || '',
                plainPassword: user?.plainPassword || '',
                hasAccount: !!user,
                captainPhoto: user?.captainPhoto || team.captainPhoto || ''
            };
        });

        const allCredentials = users.map(u => {
            const tm = teams.find(t => t._id === (u.teamId?._id || u.teamId));
            const tId = tm?._id || (u.teamId?._id || u.teamId);
            const capPlayer = tId ? (state.players || []).find(
                p => (p.isCaptain || String(p._id || '').startsWith('pl_cap_')) &&
                    (p.soldToTeamId === tId || p.teamId === tId || p._id === u.captainPlayerId)
            ) : null;
            return {
                _id: u._id,
                username: u.username,
                name: u.name || u.captainName || u.username,
                plainPassword: u.plainPassword || '',
                role: u.role,
                teamId: u.teamId || null,
                teamName: tm ? tm.name : (u.role === 'auctioneer' ? 'Official Auctioneer' : u.role === 'viewer' ? 'Auction Member / Viewer' : 'Unassigned Team'),
                shortName: tm ? tm.shortName : (u.role === 'auctioneer' ? 'AUCTION' : u.role === 'viewer' ? 'MEMBER' : '-'),
                isCaptain: !!u.isCaptain,
                captainName: capPlayer?.name || u.captainName || tm?.captainName || u.name || '',
                captainPhoto: capPlayer?.image || u.captainPhoto || tm?.captainPhoto || '',
                captainPlayerId: capPlayer?._id || u.captainPlayerId || null,
                captainPrice: capPlayer?.soldPrice ?? capPlayer?.basePrice ?? u.captainPrice ?? tm?.captainPrice ?? 0,
                category: capPlayer?.category || u.category || 'All-Rounder',
                battingStyle: capPlayer?.battingStyle || u.battingStyle || '',
                bowlingStyle: capPlayer?.bowlingStyle || u.bowlingStyle || '',
                mobile: capPlayer?.mobile || u.mobile || '',
                age: capPlayer?.age ?? u.age ?? '',
                city: capPlayer?.city || capPlayer?.stats?.city || u.city || u.stats?.city || '',
                cricHeroesProfileUrl: capPlayer?.cricHeroesProfileUrl || u.cricHeroesProfileUrl || '',
                stats: capPlayer?.stats || u.stats || null
            };
        });

        return {
            tournamentId,
            auctioneer: auctioneer ? {
                userId: auctioneer._id,
                username: auctioneer.username,
                plainPassword: auctioneer.plainPassword || '',
                role: 'auctioneer'
            } : null,
            teamOwners,
            credentials: allCredentials
        };
    },

    async setTournamentCredentials(tournamentId, { auctioneer, teamOwners }) {
        const state = readData();

        if (auctioneer && auctioneer.username && auctioneer.password) {
            const existingIdx = state.users.findIndex(u => u.tournamentId === tournamentId && u.role === 'auctioneer');
            if (existingIdx !== -1) {
                state.users[existingIdx].username = auctioneer.username.trim();
                state.users[existingIdx].passwordHash = bcrypt.hashSync(auctioneer.password.trim(), 10);
                state.users[existingIdx].plainPassword = auctioneer.password.trim();
            } else {
                state.users.push({
                    _id: 'user_' + Date.now() + '_auc',
                    username: auctioneer.username.trim(),
                    passwordHash: bcrypt.hashSync(auctioneer.password.trim(), 10),
                    plainPassword: auctioneer.password.trim(),
                    role: 'auctioneer',
                    tournamentId
                });
            }
        }

        if (Array.isArray(teamOwners)) {
            for (const item of teamOwners) {
                if (item.teamId && item.username && item.password) {
                    const existingIdx = state.users.findIndex(u => (u.teamId?._id || u.teamId) === item.teamId && u.role === 'team_owner');
                    if (existingIdx !== -1) {
                        state.users[existingIdx].username = item.username.trim();
                        state.users[existingIdx].passwordHash = bcrypt.hashSync(item.password.trim(), 10);
                        state.users[existingIdx].plainPassword = item.password.trim();
                        state.users[existingIdx].tournamentId = tournamentId;
                    } else {
                        state.users.push({
                            _id: 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
                            username: item.username.trim(),
                            passwordHash: bcrypt.hashSync(item.password.trim(), 10),
                            plainPassword: item.password.trim(),
                            role: 'team_owner',
                            tournamentId,
                            teamId: item.teamId
                        });
                    }
                }
            }
        }

        writeData(state);
        return this.getTournamentCredentials(tournamentId);
    },

    async addTournamentCredential(tournamentId, data) {
        const {
            role = 'team_owner',
            username,
            password,
            teamId,
            captainName,
            category = 'All-Rounder',
            battingStyle = 'Right Handed',
            bowlingStyle = 'Right-arm Medium',
            mobile = '',
            age,
            city = '',
            cricHeroesProfileUrl = '',
            captainPrice = 0,
            image = '',
            captainPhoto = '',
            stats
        } = data;

        if (!username || !password) throw new Error('Username and password are required');
        const state = readData();

        const cleanUsername = username.trim();
        const existing = state.users.find(u => u.username.toLowerCase() === cleanUsername.toLowerCase());
        if (existing) {
            throw new Error(`Username "${cleanUsername}" is already taken.`);
        }

        let captainPlayerId = null;
        const hasCaptainPrice = captainPrice !== undefined && captainPrice !== null && captainPrice !== '';
        const parsedPrice = hasCaptainPrice ? (Number(captainPrice) || 0) : 0;
        const finalCaptainName = (captainName || cleanUsername).trim();
        const finalCaptainPhoto = (captainPhoto || image || '').trim();

        // Sync or attach Team Owner & Captain without duplicating captain players or double-deducting purse
        if (role === 'team_owner' && teamId) {
            const team = state.teams.find(t => t._id === teamId);
            const existingCapPlayer = (state.players || []).find(
                p => (p.soldToTeamId === teamId || p.teamId === teamId || p._id === team?.captainPlayerId) &&
                    (p.isCaptain || String(p._id || '').startsWith('pl_cap_'))
            );

            if (existingCapPlayer) {
                existingCapPlayer.isCaptain = true;
                captainPlayerId = existingCapPlayer._id;
                if (captainName && captainName.trim()) existingCapPlayer.name = captainName.trim();
                if (finalCaptainPhoto) existingCapPlayer.image = finalCaptainPhoto;
                if (category) existingCapPlayer.category = category;
                if (battingStyle) existingCapPlayer.battingStyle = battingStyle;
                if (bowlingStyle) existingCapPlayer.bowlingStyle = bowlingStyle;
                if (mobile !== undefined) existingCapPlayer.mobile = (mobile || '').trim();
                if (age) existingCapPlayer.age = Number(age);
                if (city !== undefined) {
                    existingCapPlayer.city = (city || '').trim();
                    existingCapPlayer.stats = { ...(existingCapPlayer.stats || {}), city: (city || '').trim() };
                }
                if (cricHeroesProfileUrl) existingCapPlayer.cricHeroesProfileUrl = cricHeroesProfileUrl.trim();

                if (hasCaptainPrice) {
                    const oldP = Number(existingCapPlayer.soldPrice ?? existingCapPlayer.basePrice) || 0;
                    const diff = parsedPrice - oldP;
                    existingCapPlayer.basePrice = parsedPrice;
                    existingCapPlayer.soldPrice = parsedPrice;
                    existingCapPlayer.currentBid = parsedPrice;
                    if (team) {
                        team.captainPrice = parsedPrice;
                        team.spent = Math.max(0, Number(((team.spent || 0) + (diff / 100)).toFixed(2)));
                    }
                }
                if (team) {
                    team.isOwnerCaptain = true;
                    team.captainName = existingCapPlayer.name;
                    team.captainPlayerId = existingCapPlayer._id;
                    if (finalCaptainPhoto) team.captainPhoto = finalCaptainPhoto;
                }
                await supaSync.updatePlayer(existingCapPlayer._id, existingCapPlayer);
            } else if (team) {
                if (team.isOwnerCaptain) {
                    const existingCapPrice = Number(team.captainPrice) || 0;
                    const resolvedPrice = hasCaptainPrice ? parsedPrice : existingCapPrice;
                    const diff = resolvedPrice - existingCapPrice;
                    if (captainName && captainName.trim()) team.captainName = captainName.trim();
                    if (finalCaptainPhoto) team.captainPhoto = finalCaptainPhoto;
                    if (hasCaptainPrice && diff !== 0) {
                        team.captainPrice = resolvedPrice;
                        team.spent = Math.max(0, Number(((team.spent || 0) + (diff / 100)).toFixed(2)));
                    }
                } else {
                    team.isOwnerCaptain = true;
                    team.captainName = finalCaptainName;
                    team.captainPrice = parsedPrice;
                    team.captainPhoto = finalCaptainPhoto;
                    team.spent = Math.max(0, Number(((team.spent || 0) + (parsedPrice / 100)).toFixed(2)));
                }

                // Ensure canonical captain player record exists in players & Supabase for full cricket metadata persistence
                const capPriceFinal = Number(team.captainPrice ?? parsedPrice) || 0;
                const newCapPlayer = {
                    _id: `pl_cap_${teamId}`,
                    tournamentId,
                    slotId: null,
                    name: team.captainName || finalCaptainName,
                    category,
                    battingStyle,
                    bowlingStyle,
                    basePrice: capPriceFinal,
                    soldPrice: capPriceFinal,
                    currentBid: capPriceFinal,
                    status: 'sold',
                    isCaptain: true,
                    soldToTeamId: teamId,
                    teamId,
                    currentLeadTeamId: teamId,
                    image: team.captainPhoto || finalCaptainPhoto,
                    mobile: (mobile || '').trim(),
                    age: Number(age) || 28,
                    city: (city || '').trim(),
                    cricHeroesProfileUrl: (cricHeroesProfileUrl || '').trim(),
                    stats: { ...(stats || {}), city: (city || '').trim() }
                };
                if (!Array.isArray(state.players)) state.players = [];
                state.players.push(newCapPlayer);
                captainPlayerId = newCapPlayer._id;
                team.captainPlayerId = newCapPlayer._id;
                await supaSync.insertPlayer(newCapPlayer);
            }
        }

        const normalizedRole = role === 'auctioneer' ? 'auctioneer' : role === 'viewer' ? 'viewer' : 'team_owner';
        const effectiveTeamId = normalizedRole === 'team_owner' ? (teamId || null) : null;
        const matchedTeam = normalizedRole === 'team_owner' && effectiveTeamId ? state.teams.find(t => t._id === effectiveTeamId) : null;
        const resolvedCaptainName = matchedTeam?.captainName || finalCaptainName;
        const resolvedCaptainPhoto = matchedTeam?.captainPhoto || finalCaptainPhoto;
        const resolvedCaptainPrice = matchedTeam?.captainPrice ?? parsedPrice;

        const newUser = {
            _id: 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
            username: cleanUsername,
            name: (data.name || finalCaptainName || cleanUsername).trim(),
            passwordHash: bcrypt.hashSync(password.trim(), 10),
            plainPassword: password.trim(),
            role: normalizedRole,
            tournamentId,
            teamId: effectiveTeamId,
            isCaptain: normalizedRole === 'team_owner',
            captainName: resolvedCaptainName,
            captainPlayerId,
            captainPrice: resolvedCaptainPrice,
            captainPhoto: resolvedCaptainPhoto,
            category,
            battingStyle,
            bowlingStyle,
            mobile,
            age,
            city: (city || '').trim(),
            cricHeroesProfileUrl
        };

        state.users.push(newUser);
        writeData(state);
        if (role === 'team_owner' && teamId) {
            const updatedTeam = state.teams.find(t => t._id === teamId);
            if (updatedTeam) await supaSync.updateTeam(teamId, updatedTeam);
        }
        await supaSync.insertUser(newUser);
        return newUser;
    },

    async updateTournamentCredential(tournamentId, userId, data) {
        const {
            username,
            password,
            teamId,
            role,
            captainName,
            category,
            battingStyle,
            bowlingStyle,
            mobile,
            age,
            city,
            cricHeroesProfileUrl,
            captainPrice
        } = data;

        const state = readData();
        const idx = state.users.findIndex(u => u._id === userId && u.tournamentId === tournamentId);
        if (idx === -1) throw new Error('Credential not found for this tournament');

        const user = state.users[idx];

        if (username && username.trim() !== user.username) {
            const clean = username.trim();
            const exists = state.users.find(u => u._id !== userId && u.username.toLowerCase() === clean.toLowerCase());
            if (exists) throw new Error(`Username "${clean}" is already taken.`);
            user.username = clean;
        }

        if (password && password.trim()) {
            user.passwordHash = bcrypt.hashSync(password.trim(), 10);
            user.plainPassword = password.trim();
        }

        const previousTeamId = typeof user.teamId === 'object' ? user.teamId?._id : user.teamId;
        if (teamId !== undefined) {
            user.teamId = teamId;
        }

        if (role) {
            user.role = role;
        }

        // Update captain / display fields
        if (data.name) user.name = data.name.trim();
        if (captainName) user.captainName = captainName.trim();
        if (data.captainPhoto !== undefined) user.captainPhoto = (data.captainPhoto || '').trim();
        if (category) user.category = category;
        if (battingStyle) user.battingStyle = battingStyle;
        if (bowlingStyle) user.bowlingStyle = bowlingStyle;
        if (mobile !== undefined) user.mobile = mobile;
        if (data.phone !== undefined || mobile !== undefined) user.phone = (data.phone ?? mobile ?? '').trim();
        if (age !== undefined) user.age = age;
        if (city !== undefined) user.city = (city || '').trim();
        if (cricHeroesProfileUrl !== undefined) user.cricHeroesProfileUrl = cricHeroesProfileUrl;
        if (data.stats !== undefined) user.stats = { ...(user.stats || {}), ...(data.stats || {}), city: (city !== undefined ? (city || '').trim() : (user.city || '')) };

        // Also update team captainPhoto and details if user has a team
        const targetTeamId = typeof user.teamId === 'object' ? user.teamId?._id : (user.teamId || data.teamId);
        if (previousTeamId && targetTeamId && previousTeamId !== targetTeamId) {
            const prevTeam = state.teams.find(t => t._id === previousTeamId);
            if (prevTeam) {
                prevTeam.isOwnerCaptain = false;
                prevTeam.captainName = null;
                prevTeam.captainPhoto = '';
                prevTeam.captainPlayerId = null;
                await supaSync.updateTeam(previousTeamId, prevTeam);
            }
        }
        if (targetTeamId) {
            const team = state.teams.find(t => t._id === targetTeamId);
            if (team) {
                if (data.captainPhoto !== undefined) team.captainPhoto = user.captainPhoto;
                if (captainName) team.captainName = captainName.trim();
                if (captainPrice !== undefined) team.captainPrice = Number(captainPrice) || 0;
            }
        }

        // Synchronize with captain player profile (or find by team)
        let capPlayer = user.captainPlayerId ? (state.players || []).find(p => p._id === user.captainPlayerId) : null;
        if (!capPlayer && targetTeamId) {
            capPlayer = (state.players || []).find(
                p => (p.soldToTeamId === targetTeamId || p.teamId === targetTeamId) && (p.isCaptain || String(p._id || '').startsWith('pl_cap_'))
            );
        }

        let capPlayerIsNew = false;
        if (!capPlayer && targetTeamId && user.role === 'team_owner') {
            const team = state.teams.find(t => t._id === targetTeamId);
            const initPrice = captainPrice !== undefined ? (Number(captainPrice) || 0) : Number(team?.captainPrice ?? user.captainPrice ?? 0);
            capPlayer = {
                _id: `pl_cap_${targetTeamId}`,
                tournamentId,
                slotId: null,
                name: (captainName || team?.captainName || user.captainName || user.username).trim(),
                category: category || user.category || 'All-Rounder',
                battingStyle: battingStyle || user.battingStyle || 'Right Handed',
                bowlingStyle: bowlingStyle || user.bowlingStyle || 'Right-arm Medium',
                basePrice: initPrice,
                soldPrice: initPrice,
                currentBid: initPrice,
                status: 'sold',
                isCaptain: true,
                soldToTeamId: targetTeamId,
                teamId: targetTeamId,
                currentLeadTeamId: targetTeamId,
                image: (data.captainPhoto !== undefined ? user.captainPhoto : (user.captainPhoto || team?.captainPhoto || '')).trim(),
                mobile: mobile !== undefined ? mobile : (user.mobile || ''),
                age: age !== undefined ? Number(age) : (Number(user.age) || 28),
                city: city !== undefined ? (city || '').trim() : (user.city || ''),
                cricHeroesProfileUrl: cricHeroesProfileUrl !== undefined ? cricHeroesProfileUrl : (user.cricHeroesProfileUrl || ''),
                stats: { ...(user.stats || {}), ...(data.stats || {}), city: (city !== undefined ? (city || '').trim() : (user.city || '')) }
            };
            if (!Array.isArray(state.players)) state.players = [];
            state.players.push(capPlayer);
            capPlayerIsNew = true;
            if (team) {
                team.isOwnerCaptain = true;
                team.captainPlayerId = capPlayer._id;
            }
        }

        if (capPlayer) {
            capPlayer.isCaptain = true;
            if (targetTeamId) {
                capPlayer.teamId = targetTeamId;
                capPlayer.soldToTeamId = targetTeamId;
                capPlayer.currentLeadTeamId = targetTeamId;
            }
            user.captainPlayerId = capPlayer._id;
            if (captainName) capPlayer.name = captainName.trim();
            if (data.captainPhoto !== undefined) capPlayer.image = user.captainPhoto;
            if (category) capPlayer.category = category;
            if (battingStyle) capPlayer.battingStyle = battingStyle;
            if (bowlingStyle) capPlayer.bowlingStyle = bowlingStyle;
            if (mobile !== undefined) capPlayer.mobile = mobile;
            if (age !== undefined) capPlayer.age = Number(age);
            if (data.stats !== undefined) {
                capPlayer.stats = { ...(capPlayer.stats || {}), ...(data.stats || {}) };
            }
            if (city !== undefined) {
                capPlayer.city = (city || '').trim();
                capPlayer.stats = { ...(capPlayer.stats || {}), city: (city || '').trim() };
            }
            if (cricHeroesProfileUrl !== undefined) capPlayer.cricHeroesProfileUrl = cricHeroesProfileUrl;

            if (captainPrice !== undefined) {
                const newPrice = Number(captainPrice) || 0;
                const diff = capPlayerIsNew ? 0 : (newPrice - (capPlayer.soldPrice || 0));
                capPlayer.basePrice = newPrice;
                capPlayer.soldPrice = newPrice;
                capPlayer.currentBid = newPrice;
                user.captainPrice = newPrice;

                const team = state.teams.find(t => t._id === targetTeamId);
                if (team) {
                    team.captainPrice = newPrice;
                    if (diff !== 0) {
                        team.spent = Math.max(0, Number(((team.spent || 0) + (diff / 100)).toFixed(2)));
                    }
                }
            }
        }

        writeData(state);
        await supaSync.updateUser(userId, state.users[idx]);
        if (targetTeamId) {
            const team = state.teams.find(t => t._id === targetTeamId);
            if (team) await supaSync.updateTeam(targetTeamId, team);
        }
        if (capPlayer) {
            if (capPlayerIsNew) await supaSync.insertPlayer(capPlayer);
            else await supaSync.updatePlayer(capPlayer._id, capPlayer);
        }
        return state.users[idx];
    },

    async deleteTournamentCredential(tournamentId, userId) {
        const state = readData();
        const user = state.users.find(u => u._id === userId && u.tournamentId === tournamentId);
        if (!user) throw new Error('Credential not found');

        // If this user was assigned as a team captain, remove their player and restore team purse
        if (user.captainPlayerId) {
            state.players = (state.players || []).filter(p => p._id !== user.captainPlayerId);
            const team = (state.teams || []).find(t => t._id === user.teamId);
            if (team) {
                team.players = (team.players || []).filter(p => (p._id || p) !== user.captainPlayerId);
                if (user.captainPrice) {
                    team.spent = Math.max(0, Number(((team.spent || 0) - (user.captainPrice / 100)).toFixed(2)));
                }
                team.isOwnerCaptain = false;
                team.captainName = null;
                team.captainPlayerId = null;
                team.captainPrice = 0;
            }
            await supaSync.deletePlayer(user.captainPlayerId);
            if (team) await supaSync.updateTeam(team._id, team);
        }

        state.users = state.users.filter(u => u._id !== userId);
        writeData(state);
        await supaSync.deleteUser(userId);
        return { success: true };
    },

    async updateUser(id, update) {
        const state = readData();
        const idx = state.users.findIndex(u => u._id === id);
        if (idx === -1) throw new Error('User not found');
        if (update.password) {
            update.passwordHash = bcrypt.hashSync(update.password, 10);
            update.plainPassword = update.password;
            delete update.password;
        }
        state.users[idx] = { ...state.users[idx], ...update };
        writeData(state);
        await supaSync.updateUser(id, state.users[idx]);
        return state.users[idx];
    },

    async deleteUser(id) {
        const state = readData();
        state.users = state.users.filter(u => u._id !== id);
        writeData(state);
        await supaSync.deleteUser(id);
        return true;
    },

    // --- USERS ---
    async getUserById(id) {
        const state = readData();
        let user = state.users.find(u => u._id === id || u.id === id);
        if (!user && supabase) {
            try {
                const { data } = await supabase.from('users').select('*').eq('_id', id).maybeSingle();
                if (data) {
                    user = {
                        _id: data._id,
                        id: data._id,
                        username: data.username,
                        name: data.name,
                        organizationName: data.organization_name,
                        phone: data.phone,
                        role: data.role,
                        passwordHash: data.password_hash,
                        plainPassword: data.plain_password,
                        tournamentId: data.tournament_id,
                        teamId: data.team_id,
                        teamName: data.team_name
                    };
                    state.users.push(user);
                    writeData(state);
                }
            } catch (err) {
                console.warn('Fallback getUserById error:', err.message);
            }
        }
        return user;
    },

    // --- TOURNAMENTS ---
    async getTournaments(filter = {}) {
        const state = readData();
        let list = state.tournaments || [];
        if (filter.userId || filter.username) {
            const uId = String(filter.userId || '').trim();
            const uName = String(filter.username || '').trim().toLowerCase();
            list = list.filter(t => {
                const creator = String(t.createdBy || t.created_by || '').trim();
                if (!creator) {
                    // Legacy tournaments without creator belong to jainish_dabgar
                    return uId === 'user_1794153277298_yd2lx' || uName === 'jainish_dabgar';
                }
                return creator === uId || creator.toLowerCase() === uName;
            });
        }
        return list;
    },

    async getTournamentById(id) {
        const state = readData();
        let tourney = state.tournaments.find(t => t._id === id || t.id === id);
        if (!tourney && supabase) {
            try {
                const { data } = await supabase.from('tournaments').select('*').eq('_id', id).maybeSingle();
                if (data) {
                    const scale = data.budget_scale || (data.description && data.description.includes('SCALE:K_TO_L') ? 'K_TO_L' : (data.description && data.description.includes('SCALE:L_TO_CR') ? 'L_TO_CR' : 'L_TO_CR'));
                    const creatorMatch = data.description ? data.description.match(/\[CREATOR:([^\]]+)\]/) : null;
                    const knownCreator = data._id === 'tourney_1795756694386' ? 'user_1795707014021_x2bu8' : (data._id === 'tourney_1795605191031' || data._id === 'tourney_1795712916756' ? 'user_1794153277298_yd2lx' : null);
                    const createdBy = data.created_by || (creatorMatch ? creatorMatch[1] : (knownCreator || 'user_1794153277298_yd2lx'));
                    const cleanDesc = data.description ? data.description.replace(/\[(SCALE|CREATOR):[^\]]+\]\s*/g, '').trim() : '';
                    tourney = {
                        _id: data._id,
                        name: data.name,
                        status: data.status,
                        auctionType: data.auction_type,
                        biddingState: data.bidding_state,
                        squadSizeLimit: data.squad_size_limit,
                        startDate: data.start_date,
                        time: data.time,
                        description: cleanDesc,
                        logo: data.logo,
                        budgetScale: scale,
                        createdBy: createdBy,
                        activeSlotId: data.active_slot_id,
                        slotDrawMode: data.slot_draw_mode || 'order',
                        currentBiddingPlayerId: data.current_bidding_player_id,
                        bidIncrementRules: data.bid_increment_rules || [],
                        registrationOpen: data.registration_open !== false,
                        viewsCount: Number(data.views_count) || 0,
                        peakLiveViewers: Number(data.peak_live_viewers) || 0,
                        maxPlayersPerCity: data.max_players_per_city ? Number(data.max_players_per_city) : null
                    };
                    state.tournaments.push(tourney);
                    writeData(state);
                }
            } catch (err) {
                console.warn('Fallback getTournamentById error:', err.message);
            }
        }
        return tourney;
    },

    async createTournament(data) {
        const state = readData();
        const creatorId = data.createdBy || data.userId || 'system';
        const newT = {
            _id: 'tourney_' + Date.now(),
            status: data.status || 'upcoming', // upcoming, live, paused, break, completed
            biddingState: data.biddingState || 'stopped', // stopped, active, paused, break
            auctionType: data.auctionType || 'owner_driven',
            budgetScale: data.budgetScale === 'K_TO_L' ? 'K_TO_L' : 'L_TO_CR',
            bidIncrementRules: data.bidIncrementRules || DEFAULT_BID_RULES,
            registrationOpen: data.registrationOpen !== false,
            ...data,
            createdBy: creatorId,
            budgetScale: data.budgetScale === 'K_TO_L' ? 'K_TO_L' : 'L_TO_CR',
            squadSizeLimit: Number(data.squadSizeLimit) || 25,
            viewsCount: Number(data.viewsCount) || 0,
            peakLiveViewers: Number(data.peakLiveViewers) || 0,
            maxPlayersPerCity: data.maxPlayersPerCity ? Number(data.maxPlayersPerCity) : null
        };
        state.tournaments.push(newT);
        writeData(state);
        await supaSync.insertTournament(newT);
        return newT;
    },

    async updateTournament(id, update) {
        const state = readData();
        const idx = state.tournaments.findIndex(t => t._id === id);
        if (idx !== -1) {
            const cleanUpdate = { ...update };
            if (cleanUpdate.squadSizeLimit !== undefined) {
                cleanUpdate.squadSizeLimit = Number(cleanUpdate.squadSizeLimit) || 25;
            }
            if (cleanUpdate.maxPlayersPerCity !== undefined) {
                cleanUpdate.maxPlayersPerCity = cleanUpdate.maxPlayersPerCity ? Number(cleanUpdate.maxPlayersPerCity) : null;
            }
            if (cleanUpdate.budgetScale !== undefined) {
                cleanUpdate.budgetScale = cleanUpdate.budgetScale === 'K_TO_L' ? 'K_TO_L' : 'L_TO_CR';
            }
            if (cleanUpdate.bidIncrementRules && Array.isArray(cleanUpdate.bidIncrementRules)) {
                const scale = cleanUpdate.budgetScale || state.tournaments[idx]?.budgetScale || 'L_TO_CR';
                const defUnit = scale === 'K_TO_L' ? 'K' : 'L';
                const allowedUnits = scale === 'K_TO_L' ? ['K', 'L'] : ['L', 'Cr'];
                cleanUpdate.bidIncrementRules = cleanUpdate.bidIncrementRules.map((r, i, arr) => {
                    const prevUpTo = i > 0 ? (Number(arr[i - 1].upTo) || 0) : 0;
                    let fUnit = r.fromUnit || r.rangeUnit || defUnit;
                    let tUnit = r.toUnit || r.rangeUnit || defUnit;
                    let iUnit = r.incrementUnit || defUnit;
                    if (!allowedUnits.includes(fUnit)) fUnit = defUnit;
                    if (!allowedUnits.includes(tUnit)) tUnit = defUnit;
                    if (!allowedUnits.includes(iUnit)) iUnit = defUnit;
                    return {
                        from: r.from !== undefined ? Number(r.from) : prevUpTo,
                        fromUnit: fUnit,
                        upTo: Number(r.upTo) || 100,
                        toUnit: tUnit,
                        rangeUnit: tUnit, // keep for backward compatibility
                        increment: Number(r.increment) || (scale === 'K_TO_L' ? 5 : 10),
                        incrementUnit: iUnit,
                        label: r.label || ''
                    };
                });
            }
            state.tournaments[idx] = { ...state.tournaments[idx], ...cleanUpdate };
            writeData(state);
            await supaSync.updateTournament(id, cleanUpdate);
            return state.tournaments[idx];
        }
        return null;
    },

    async incrementTournamentViews(id) {
        const state = readData();
        let idx = state.tournaments.findIndex(t => t._id === id || t.id === id);
        if (idx === -1) {
            const loaded = await this.getTournamentById(id);
            if (!loaded) return null;
            const refreshed = readData();
            idx = refreshed.tournaments.findIndex(t => t._id === id || t.id === id);
            if (idx === -1) return null;
            refreshed.tournaments[idx].viewsCount = (Number(refreshed.tournaments[idx].viewsCount) || 0) + 1;
            const nextCount = refreshed.tournaments[idx].viewsCount;
            writeData(refreshed);
            if (supabase) {
                supabase.from('tournaments').update({ views_count: nextCount }).eq('_id', id).then(({ error }) => {
                    if (error && !error.message?.includes('views_count') && !error.message?.includes('schema cache')) {
                        console.warn('Supabase incrementTournamentViews error:', error.message);
                    }
                }).catch(() => {});
            }
            return nextCount;
        }
        const nextCount = (Number(state.tournaments[idx].viewsCount) || 0) + 1;
        state.tournaments[idx].viewsCount = nextCount;
        writeData(state);
        if (supabase) {
            supabase.from('tournaments').update({ views_count: nextCount }).eq('_id', id).then(({ error }) => {
                if (error && !error.message?.includes('views_count') && !error.message?.includes('schema cache')) {
                    console.warn('Supabase incrementTournamentViews error:', error.message);
                }
            }).catch(() => {});
        }
        return nextCount;
    },

    async updatePeakLiveViewers(id, liveCount) {
        const count = Number(liveCount) || 0;
        if (count <= 0) return 0;
        const state = readData();
        const idx = state.tournaments.findIndex(t => t._id === id || t.id === id);
        if (idx === -1) return count;
        const currentPeak = Number(state.tournaments[idx].peakLiveViewers) || 0;
        if (count > currentPeak) {
            state.tournaments[idx].peakLiveViewers = count;
            writeData(state);
            if (supabase) {
                supabase.from('tournaments').update({ peak_live_viewers: count }).eq('_id', id).then(({ error }) => {
                    if (error && !error.message?.includes('peak_live_viewers') && !error.message?.includes('schema cache')) {
                        console.warn('Supabase updatePeakLiveViewers error:', error.message);
                    }
                }).catch(() => {});
            }
            return count;
        }
        return currentPeak;
    },

    async recordTournamentViewLog(id, logInfo = {}) {
        const state = readData();
        if (!Array.isArray(state.viewLogs)) state.viewLogs = [];
        const now = new Date().toISOString();
        const visitorKey = String(logInfo.visitorKey || `${id}::unknown`);
        let existingIdx = state.viewLogs.findIndex(v => v.visitorKey === visitorKey);

        // If not in local_db (e.g. after Render restart), check Supabase first so we never overwrite history
        if (existingIdx === -1 && supabase) {
            try {
                const { data: existingSupa } = await supabase
                    .from('tournament_view_logs')
                    .select('*')
                    .eq('_id', visitorKey)
                    .maybeSingle();
                if (existingSupa) {
                    state.viewLogs.push({
                        _id: existingSupa._id,
                        visitorKey: existingSupa.visitor_key || existingSupa._id,
                        tournamentId: existingSupa.tournament_id,
                        deviceType: existingSupa.device_type || 'Desktop',
                        os: existingSupa.os || 'Unknown OS',
                        browser: existingSupa.browser || 'Unknown Browser',
                        deviceLabel: existingSupa.device_label || 'Unknown Device',
                        city: existingSupa.city || '',
                        region: existingSupa.region || '',
                        country: existingSupa.country || '',
                        locationLabel: existingSupa.location_label || 'Unknown Location',
                        ip: existingSupa.ip_address || '',
                        openCount: Number(existingSupa.open_count) || 1,
                        firstOpenedAt: existingSupa.first_opened_at || now,
                        lastOpenedAt: existingSupa.last_opened_at || now
                    });
                    existingIdx = state.viewLogs.length - 1;
                }
            } catch (_) {}
        }

        let entry;
        if (existingIdx !== -1) {
            const prev = state.viewLogs[existingIdx];
            entry = {
                ...prev,
                deviceType: logInfo.deviceType || prev.deviceType || 'Desktop',
                os: logInfo.os || prev.os || 'Unknown OS',
                browser: logInfo.browser || prev.browser || 'Unknown Browser',
                deviceLabel: logInfo.deviceLabel || prev.deviceLabel || 'Unknown Device',
                city: logInfo.city || prev.city || '',
                region: logInfo.region || prev.region || '',
                country: logInfo.country || prev.country || '',
                locationLabel: (logInfo.city || (logInfo.locationLabel && logInfo.locationLabel !== 'Unknown Location' && logInfo.locationLabel.length > 3))
                    ? logInfo.locationLabel
                    : (prev.locationLabel || logInfo.locationLabel || 'Unknown Location'),
                ip: logInfo.ip || prev.ip || '',
                openCount: (Number(prev.openCount) || 1) + 1,
                lastOpenedAt: now
            };
            state.viewLogs[existingIdx] = entry;
        } else {
            entry = {
                _id: visitorKey,
                visitorKey,
                tournamentId: String(id),
                deviceType: logInfo.deviceType || 'Desktop',
                os: logInfo.os || 'Unknown OS',
                browser: logInfo.browser || 'Unknown Browser',
                deviceLabel: logInfo.deviceLabel || 'Unknown Device',
                city: logInfo.city || '',
                region: logInfo.region || '',
                country: logInfo.country || '',
                locationLabel: logInfo.locationLabel || 'Unknown Location',
                ip: logInfo.ip || '',
                openCount: 1,
                firstOpenedAt: now,
                lastOpenedAt: now
            };
            state.viewLogs.push(entry);
        }
        writeData(state);

        if (supabase) {
            supabase.from('tournament_view_logs').upsert({
                _id: entry._id,
                tournament_id: entry.tournamentId,
                visitor_key: entry.visitorKey,
                device_type: entry.deviceType,
                os: entry.os,
                browser: entry.browser,
                device_label: entry.deviceLabel,
                city: entry.city,
                region: entry.region,
                country: entry.country,
                location_label: entry.locationLabel,
                ip_address: entry.ip,
                open_count: entry.openCount,
                first_opened_at: entry.firstOpenedAt,
                last_opened_at: entry.lastOpenedAt
            }, { onConflict: '_id' }).then(({ error }) => {
                if (error && !error.message?.includes('tournament_view_logs') && !error.message?.includes('schema cache')) {
                    console.warn('Supabase recordTournamentViewLog error:', error.message);
                }
            }).catch(() => {});
        }
        return entry;
    },

    async getTournamentViewAnalytics(id) {
        const state = readData();
        const tourney = (state.tournaments || []).find(t => t._id === id || t.id === id) || await this.getTournamentById(id);
        let logs = (state.viewLogs || []).filter(v => String(v.tournamentId) === String(id));

        if (supabase) {
            try {
                const { data, error } = await supabase
                    .from('tournament_view_logs')
                    .select('*')
                    .eq('tournament_id', String(id))
                    .order('last_opened_at', { ascending: false })
                    .limit(5000);
                if (!error && Array.isArray(data) && data.length > 0) {
                    const merged = new Map();
                    logs.forEach(l => merged.set(l._id || l.visitorKey, l));
                    data.forEach(r => {
                        const mapped = {
                            _id: r._id,
                            visitorKey: r.visitor_key || r._id,
                            tournamentId: r.tournament_id,
                            deviceType: r.device_type || 'Desktop',
                            os: r.os || 'Unknown OS',
                            browser: r.browser || 'Unknown Browser',
                            deviceLabel: r.device_label || 'Unknown Device',
                            city: r.city || '',
                            region: r.region || '',
                            country: r.country || '',
                            locationLabel: r.location_label || 'Unknown Location',
                            ip: r.ip_address || '',
                            openCount: Number(r.open_count) || 1,
                            firstOpenedAt: r.first_opened_at,
                            lastOpenedAt: r.last_opened_at
                        };
                        const prev = merged.get(mapped._id);
                        if (!prev || (mapped.openCount >= (prev.openCount || 0))) {
                            merged.set(mapped._id, mapped);
                        }
                    });
                    logs = Array.from(merged.values());
                }
            } catch (_) {
                // Fallback to local logs gracefully
            }
        }

        logs.sort((a, b) => new Date(b.lastOpenedAt || 0) - new Date(a.lastOpenedAt || 0));

        // Backfill missing City/State/Country for older logs using stored IP address
        const logsToBackfill = logs.filter(l => !l.city && l.ip);
        if (logsToBackfill.length > 0) {
            await Promise.all(logsToBackfill.map(async (l) => {
                try {
                    const geo = await lookupLocationByIp(l.ip, l.country || '', l.region || '');
                    if (geo && (geo.city || (geo.label && geo.label.length > 3))) {
                        l.city = geo.city || l.city || '';
                        l.region = geo.region || l.region || '';
                        l.country = geo.country || l.country || '';
                        l.locationLabel = geo.label || l.locationLabel;
                        if (supabase) {
                            supabase.from('tournament_view_logs').update({
                                city: l.city,
                                region: l.region,
                                country: l.country,
                                location_label: l.locationLabel
                            }).eq('_id', l._id).then(() => {}).catch(() => {});
                        }
                    }
                } catch (_) {}
            }));
        }

        const deviceBreakdown = {};
        const locationBreakdown = {};
        let loggedTotalOpens = 0;

        logs.forEach(l => {
            const opens = Number(l.openCount) || 1;
            loggedTotalOpens += opens;
            const dKey = l.deviceType || 'Desktop';
            if (!deviceBreakdown[dKey]) deviceBreakdown[dKey] = { deviceType: dKey, devices: 0, opens: 0 };
            deviceBreakdown[dKey].devices += 1;
            deviceBreakdown[dKey].opens += opens;

            const locKey = l.locationLabel || 'Unknown Location';
            if (!locationBreakdown[locKey]) locationBreakdown[locKey] = { location: locKey, devices: 0, opens: 0 };
            locationBreakdown[locKey].devices += 1;
            locationBreakdown[locKey].opens += opens;
        });

        return {
            tournamentId: String(id),
            tournamentName: tourney?.name || '',
            totalViews: Math.max(Number(tourney?.viewsCount) || 0, loggedTotalOpens),
            peakLiveViewers: Number(tourney?.peakLiveViewers) || 0,
            uniqueDevices: logs.length,
            deviceBreakdown: Object.values(deviceBreakdown).sort((a, b) => b.opens - a.opens),
            locationBreakdown: Object.values(locationBreakdown).sort((a, b) => b.opens - a.opens),
            devices: logs
        };
    },

    async deleteTournament(id) {
        const state = readData();
        state.tournaments = state.tournaments.filter(t => t._id !== id);
        // Also cascade delete tournament's teams, players, credentials, slots, transfers, and bids
        state.teams = state.teams.filter(t => t.tournamentId !== id);
        state.players = state.players.filter(p => p.tournamentId !== id);
        state.users = state.users.filter(u => u.tournamentId !== id);
        state.slots = state.slots.filter(s => s.tournamentId !== id);
        state.transfers = (state.transfers || []).filter(tr => tr.tournamentId !== id);
        state.bids = (state.bids || []).filter(b => b.tournamentId !== id);
        writeData(state);
        await supaSync.deleteTournament(id);
        return true;
    },

    // --- TEAMS (Custom Budget & Captain Fee Auto Deduction) ---
    async getTeamsByTournament(tournamentId) {
        const state = readData();
        return sortTeamsByCreationOrder(
            state.teams.filter(t => !tournamentId || t.tournamentId === tournamentId)
        );
    },

    async getTeamById(id) {
        const state = readData();
        let team = state.teams.find(t => t._id === id || t.id === id);
        if (!team && supabase) {
            try {
                const { data } = await supabase.from('teams').select('*').eq('_id', id).maybeSingle();
                if (data) {
                    team = {
                        _id: data._id,
                        tournamentId: data.tournament_id,
                        name: data.name,
                        shortName: data.short_name,
                        logo: data.logo || '',
                        budget: Number(data.budget) || 100,
                        spent: Number(data.spent) || 0,
                        isOwnerCaptain: Boolean(data.is_owner_captain),
                        captainName: data.captain_name || '',
                        captainPrice: Number(data.captain_price) || 0,
                        captainPhoto: data.captain_photo || '',
                        captainPlayerId: data.captain_player_id || null,
                        players: data.players || []
                    };
                    state.teams.push(team);
                    writeData(state);
                }
            } catch (err) {
                console.warn('Fallback getTeamById error:', err.message);
            }
        }
        return team;
    },

    async recalculateTeamSpent(teamId) {
        const state = readData();
        let team = state.teams.find(t => t._id === teamId || t.id === teamId);
        if (!team && supabase) {
            team = await this.getTeamById(teamId);
        }
        if (!team) return 0;

        // Captain price in large units (1 Large Unit = 100 Small Units)
        const captainPrice = team.isOwnerCaptain ? (Number(team.captainPrice) || 0) : 0;
        const captainFeeInLarge = Number((captainPrice / 100).toFixed(2));

        // Get all sold players belonging to this team
        const teamPlayerIds = new Set((team.players || []).map(p => typeof p === 'object' ? (p._id || p.id) : p));
        const soldPlayers = (state.players || []).filter(p => {
            const pId = p._id || p.id;
            const belongs = p.soldToTeamId === teamId || teamPlayerIds.has(pId);
            const isNotCaptain = !p.isCaptain && !String(pId || '').startsWith('pl_cap_');
            return belongs && isNotCaptain && p.status === 'sold';
        });

        const playersTotalInLarge = soldPlayers.reduce((acc, p) => {
            const price = Number(p.soldPrice || p.sold_price || p.currentBid || 0);
            return acc + (price / 100);
        }, 0);

        const totalSpent = Number((captainFeeInLarge + playersTotalInLarge).toFixed(2));
        team.spent = totalSpent;

        // Merge player IDs while preserving exact sell/push order in team.players
        const soldPlayerIdSet = new Set(soldPlayers.map(p => p._id || p.id));
        const orderedExistingIds = (team.players || [])
            .map(p => (typeof p === 'object' ? (p._id || p.id) : p))
            .filter(id => soldPlayerIdSet.has(id));
        const missingSoldIds = soldPlayers
            .filter(p => !orderedExistingIds.includes(p._id || p.id))
            .sort((a, b) => new Date(a.soldAt || a.stats?.soldAt || a.updatedAt || 0) - new Date(b.soldAt || b.stats?.soldAt || b.updatedAt || 0))
            .map(p => p._id || p.id);
        const allPlayerIds = Array.from(new Set([...orderedExistingIds, ...missingSoldIds]));
        team.players = allPlayerIds;

        const idx = state.teams.findIndex(t => t._id === team._id);
        if (idx !== -1) {
            state.teams[idx] = team;
        }
        writeData(state);

        if (supabase) {
            try {
                await supabase.from('teams').update({
                    spent: totalSpent,
                    players: team.players,
                    updated_at: new Date().toISOString()
                }).eq('_id', team._id);
            } catch (e) {
                console.error('Supabase recalculateTeamSpent error:', e.message);
            }
        }
        return totalSpent;
    },

    async createTeam(data) {
        const state = readData();
        const budget = Number(data.budget) || 100;
        const isOwnerCaptain = !!data.isOwnerCaptain;
        const captainPrice = isOwnerCaptain ? (Number(data.captainPrice) || 0) : 0;
        const captainName = isOwnerCaptain ? (data.captainName ? data.captainName.trim() : null) : null;
        const captainPhoto = (data.captainPhoto || data.captainImage || '').trim();
        const spent = Number((captainPrice / 100).toFixed(2)); // Auto-deducted from purse in large units
        const logo = data.logo || data.image || '';

        const newTeam = {
            _id: 'team_' + Date.now(),
            name: data.name,
            shortName: data.shortName || data.name.substring(0, 3).toUpperCase(),
            tournamentId: data.tournamentId,
            createdAt: new Date().toISOString(),
            budget,
            spent,
            isOwnerCaptain,
            captainName,
            captainPrice,
            captainPhoto,
            logo,
            players: [],
            ...data,
            budget,
            spent,
            isOwnerCaptain,
            captainName,
            captainPrice,
            captainPhoto,
            logo
        };
        state.teams.push(newTeam);
        writeData(state);
        await supaSync.insertTeam(newTeam);
        return newTeam;
    },

    async updateTeam(id, update) {
        const state = readData();
        const idx = state.teams.findIndex(t => t._id === id);
        if (idx !== -1) {
            const current = state.teams[idx];
            const updated = { ...current, ...update };

            let syncedCapPlayer = null;
            if (update.captainPhoto !== undefined || update.captainName !== undefined) {
                if (update.captainPhoto !== undefined) {
                    updated.captainPhoto = (update.captainPhoto || '').trim();
                }
                if (update.captainName !== undefined) {
                    updated.captainName = update.captainName ? update.captainName.trim() : null;
                }

                // Sync with existing captain player ONLY if one genuinely exists in state.players (never insert a duplicate player)
                const capPlayer = (state.players || []).find(
                    p => (p.soldToTeamId === id || p.teamId === id || p._id === updated.captainPlayerId) && (p.isCaptain || String(p._id || '').startsWith('pl_cap_'))
                );
                if (capPlayer) {
                    capPlayer.isCaptain = true;
                    if (updated.captainPhoto !== undefined) capPlayer.image = updated.captainPhoto;
                    if (updated.captainName) capPlayer.name = updated.captainName;
                    updated.captainPlayerId = capPlayer._id;
                    syncedCapPlayer = capPlayer;
                }

                const ownerUser = state.users.find(u => (u.teamId?._id || u.teamId) === id && u.role === 'team_owner');
                if (ownerUser) {
                    if (updated.captainPhoto !== undefined) ownerUser.captainPhoto = updated.captainPhoto;
                    if (updated.captainName) ownerUser.captainName = updated.captainName;
                    if (capPlayer) ownerUser.captainPlayerId = capPlayer._id;
                }
            }

            // Recalculate spent if captain fee changed AND caller did not explicitly provide spent
            if ((update.isOwnerCaptain !== undefined || update.captainPrice !== undefined) && update.spent === undefined) {
                const isOwnerCaptain = update.isOwnerCaptain !== undefined ? update.isOwnerCaptain : current.isOwnerCaptain;
                const captainPrice = isOwnerCaptain ? (Number(update.captainPrice ?? current.captainPrice) || 0) : 0;

                // Keep players spent sum (in Large Units) + captain fee (in Large Units)
                const playersSpentInCr = (current.players || []).reduce((acc, p) => {
                    const playerObj = typeof p === 'object' ? p : (state.players || []).find(x => x._id === p);
                    const pPrice = Number(playerObj?.soldPrice || playerObj?.currentBid) || 0;
                    return acc + (pPrice / 100);
                }, 0);
                updated.spent = Number((playersSpentInCr + (captainPrice / 100)).toFixed(2));
                updated.isOwnerCaptain = isOwnerCaptain;
                updated.captainPrice = captainPrice;
            }

            state.teams[idx] = updated;
            writeData(state);
            await supaSync.updateTeam(id, updated);
            if (syncedCapPlayer) {
                await supaSync.updatePlayer(syncedCapPlayer._id, {
                    name: syncedCapPlayer.name,
                    image: syncedCapPlayer.image
                });
            }
            return state.teams[idx];
        }
        return null;
    },

    async deleteTeam(id) {
        const state = readData();
        state.teams = state.teams.filter(t => t._id !== id);
        writeData(state);
        await supaSync.deleteTeam(id);
        return true;
    },

    // --- PLAYERS (Admin Sets Base Price / Slot Sets Base Price) ---
    async getPlayersByTournament(tournamentId) {
        const state = readData();
        const filtered = (state.players || [])
            .filter(p => !tournamentId || p.tournamentId === tournamentId)
            .map(p => {
                let updated = p;
                if (String(p._id || '').startsWith('pl_cap_') && !p.isCaptain) {
                    updated = { ...p, isCaptain: true };
                }
                if (updated.status === 'sold' && (!updated.soldPrice || Number(updated.soldPrice) === 0)) {
                    const fallback = Number(updated.currentBid) > 0 ? Number(updated.currentBid) : (Number(updated.basePrice) || 0);
                    updated = { ...updated, soldPrice: fallback };
                }
                return updated;
            });
        // Team Owner Captains appear FIRST in the player list!
        return filtered.sort((a, b) => {
            if (a.isCaptain && !b.isCaptain) return -1;
            if (!a.isCaptain && b.isCaptain) return 1;
            return 0;
        });
    },

    async getPlayerById(id) {
        const state = readData();
        let player = state.players.find(p => p._id === id || p.id === id);
        if (!player && supabase) {
            try {
                const { data } = await supabase.from('players').select('*').eq('_id', id).maybeSingle();
                if (data) {
                    const sPrice = Number(data.sold_price) > 0 ? Number(data.sold_price) : (data.status === 'sold' && Number(data.current_bid) > 0 ? Number(data.current_bid) : (Number(data.sold_price) || 0));
                    player = {
                        _id: data._id,
                        tournamentId: data.tournament_id,
                        slotId: data.slot_id,
                        name: data.name,
                        category: data.category,
                        battingStyle: data.batting_style,
                        bowlingStyle: data.bowling_style,
                        basePrice: Number(data.base_price) || 0,
                        currentBid: Number(data.current_bid) || 0,
                        soldPrice: sPrice,
                        sold_price: sPrice,
                        status: data.status,
                        currentLeadTeamId: data.current_lead_team_id,
                        soldToTeamId: data.sold_to_team_id,
                        image: data.image,
                        cricHeroesProfileUrl: data.cric_heroes_profile_url,
                        mobile: data.mobile,
                        age: data.age,
                        city: data.city || data.stats?.city || '',
                        stats: data.stats || {},
                        isReAuction: data.is_re_auction,
                        isCaptain: Boolean(data.is_captain) || String(data._id || '').startsWith('pl_cap_')
                    };
                    state.players.push(player);
                    writeData(state);
                }
            } catch (err) {
                console.warn('Fallback getPlayerById error:', err.message);
            }
        }
        if (player && player.status === 'sold' && (!player.soldPrice || Number(player.soldPrice) === 0)) {
            player.soldPrice = Number(player.currentBid) > 0 ? Number(player.currentBid) : (Number(player.basePrice) || 0);
        }
        return player;
    },

    async createPlayer(data) {
        const state = readData();
        const basePrice = Number(data.basePrice) || 0;
        const incomingStats = data.stats || { matches: 0, runs: 0, wickets: 0, economy: '' };
        let resolvedSlotOrder = typeof incomingStats.slotOrder === 'number' ? incomingStats.slotOrder : undefined;
        if (resolvedSlotOrder === undefined && data.slotId) {
            const existingInSlot = (state.players || []).filter(p => p.slotId === data.slotId);
            resolvedSlotOrder = existingInSlot.length;
        }
        const newPlayer = {
            _id: 'player_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
            name: data.name,
            category: data.category || 'All-Rounder',
            battingStyle: data.battingStyle || 'Right-Hand Bat',
            bowlingStyle: data.bowlingStyle || 'Right-Arm Medium',
            basePrice,
            currentBid: basePrice,
            soldPrice: 0,
            status: data.status || 'pending',
            currentLeadTeamId: null,
            soldToTeamId: null,
            slotId: data.slotId || null,
            image: data.image || '',
            cricHeroesProfileUrl: data.cricHeroesProfileUrl || '',
            mobile: data.mobile || '',
            age: data.age || null,
            city: (data.city || data.stats?.city || '').trim(),
            stats: {
                ...incomingStats,
                city: (data.city || data.stats?.city || '').trim(),
                ...(resolvedSlotOrder !== undefined ? { slotOrder: resolvedSlotOrder } : {})
            },
            tournamentId: data.tournamentId
        };
        state.players.push(newPlayer);
        writeData(state);
        await supaSync.insertPlayer(newPlayer);
        return newPlayer;
    },

    async registerPlayerSelf(tournamentId, data) {
        // Player self-registration does NOT decide their base price. Base price is set by Admin or Slot.
        return this.createPlayer({
            ...data,
            basePrice: 0,
            currentBid: 0,
            tournamentId,
            status: 'pending'
        });
    },

    async updatePlayer(id, update) {
        const state = readData();
        let idx = state.players.findIndex(p => p._id === id);

        // If it's a virtual retained captain record (`owner_cap_<teamId>`), update the existing captain/team/user directly WITHOUT adding a duplicate player row
        if (idx === -1 && id && id.startsWith('owner_cap_')) {
            const teamId = id.replace('owner_cap_', '');
            const team = (state.teams || []).find(t => t._id === teamId);
            const user = (state.users || []).find(u => (u.teamId?._id || u.teamId) === teamId && u.role === 'team_owner');
            if (!team && !user) return null;

            const existingCapIdx = (state.players || []).findIndex(
                p => (p.soldToTeamId === teamId || p.teamId === teamId || p._id === team?.captainPlayerId) && (p.isCaptain || String(p._id || '').startsWith('pl_cap_'))
            );
            if (existingCapIdx !== -1) {
                idx = existingCapIdx;
                id = state.players[existingCapIdx]._id;
            } else {
                const oldPrice = Number(team?.captainPrice ?? user?.captainPrice) || 0;
                const hasNewPrice = update.basePrice !== undefined || update.soldPrice !== undefined;
                const newPrice = hasNewPrice ? (Number(update.basePrice ?? update.soldPrice) || 0) : oldPrice;

                if (team) {
                    if (update.name) team.captainName = update.name.trim();
                    if (update.image !== undefined) team.captainPhoto = (update.image || '').trim();
                    if (hasNewPrice) {
                        const diff = newPrice - oldPrice;
                        team.captainPrice = newPrice;
                        team.spent = Math.max(0, Number(((team.spent || 0) + (diff / 100)).toFixed(2)));
                    }
                }
                if (user) {
                    if (update.name) {
                        user.name = update.name.trim();
                        user.captainName = update.name.trim();
                    }
                    if (update.image !== undefined) user.captainPhoto = (update.image || '').trim();
                    if (update.category !== undefined) user.category = update.category;
                    if (update.battingStyle !== undefined) user.battingStyle = update.battingStyle;
                    if (update.bowlingStyle !== undefined) user.bowlingStyle = update.bowlingStyle;
                    if (update.age !== undefined) user.age = Number(update.age);
                    if (update.city !== undefined) user.city = (update.city || '').trim();
                    if (update.cricHeroesProfileUrl !== undefined) user.cricHeroesProfileUrl = update.cricHeroesProfileUrl;
                    if (hasNewPrice) user.captainPrice = newPrice;
                }

                const newCapPlayer = {
                    _id: `pl_cap_${teamId}`,
                    tournamentId: team?.tournamentId || user?.tournamentId,
                    slotId: null,
                    name: team?.captainName || user?.captainName || user?.name || `${team?.name || 'Team'} Captain`,
                    category: user?.category || update.category || 'All-Rounder',
                    battingStyle: user?.battingStyle || update.battingStyle || 'Right Handed',
                    bowlingStyle: user?.bowlingStyle || update.bowlingStyle || 'Right-arm Medium',
                    basePrice: newPrice,
                    soldPrice: newPrice,
                    currentBid: newPrice,
                    status: 'sold',
                    isCaptain: true,
                    soldToTeamId: teamId,
                    teamId,
                    currentLeadTeamId: teamId,
                    image: team?.captainPhoto || user?.captainPhoto || '',
                    mobile: update.mobile ?? user?.mobile ?? '',
                    age: Number(user?.age ?? update.age) || 28,
                    city: update.city !== undefined ? (update.city || '').trim() : (user?.city || ''),
                    cricHeroesProfileUrl: user?.cricHeroesProfileUrl || update.cricHeroesProfileUrl || '',
                    stats: { ...(user?.stats || {}), ...(update.stats || {}), city: update.city !== undefined ? (update.city || '').trim() : (user?.city || '') }
                };
                if (!Array.isArray(state.players)) state.players = [];
                state.players.push(newCapPlayer);
                if (team) {
                    team.isOwnerCaptain = true;
                    team.captainPlayerId = newCapPlayer._id;
                }
                if (user) {
                    user.captainPlayerId = newCapPlayer._id;
                }

                writeData(state);
                await supaSync.insertPlayer(newCapPlayer);
                if (team) await supaSync.updateTeam(teamId, team);
                if (user) await supaSync.updateUser(user._id, user);

                return {
                    ...newCapPlayer,
                    isDirectOwnerCaptain: true,
                    soldToTeamName: team?.name,
                    teamCode: team?.shortName
                };
            }
        }

        if (idx !== -1) {
            const current = state.players[idx];
            let extra = {};

            // If basePrice is provided
            if (update.basePrice !== undefined) {
                const newPrice = Number(update.basePrice) || 0;
                extra.basePrice = newPrice;
                // Only initialize currentBid to basePrice if currentBid is NOT explicitly passed in update,
                // and player is not sold, and there is no active bid on the player yet
                if (update.currentBid === undefined && update.status !== 'sold' && current.status !== 'sold' && (!current.currentBid || current.currentBid === 0)) {
                    extra.currentBid = newPrice;
                }
            }

            // Ensure explicit currentBid and soldPrice in update are preserved and not overwritten
            if (update.currentBid !== undefined) {
                extra.currentBid = Number(update.currentBid);
            }
            if (update.soldPrice !== undefined) {
                extra.soldPrice = Number(update.soldPrice);
            }

            // If this player is a team captain
            if (current.isCaptain) {
                extra.isCaptain = true;
                const oldCaptainPrice = Number(current.soldPrice || current.basePrice) || 0;
                const newCaptainPrice = update.soldPrice !== undefined
                    ? Number(update.soldPrice) || 0
                    : (update.basePrice !== undefined ? Number(update.basePrice) || 0 : oldCaptainPrice);
                extra.soldPrice = newCaptainPrice;
                extra.basePrice = newCaptainPrice;

                // Synchronize with team
                const team = (state.teams || []).find(t => t._id === current.soldToTeamId || t.captainPlayerId === current._id);
                if (team) {
                    if (update.name) team.captainName = update.name;
                    if (update.image !== undefined) team.captainPhoto = update.image;
                    team.captainPrice = newCaptainPrice;
                    const priceDiff = newCaptainPrice - oldCaptainPrice;
                    team.spent = Math.max(0, Number(((team.spent || 0) + (priceDiff / 100)).toFixed(2)));
                }

                // Synchronize with user credential
                const user = (state.users || []).find(u => (u.teamId?._id || u.teamId) === current.soldToTeamId && u.role === 'team_owner');
                if (user) {
                    if (update.name) {
                        user.name = update.name;
                        user.captainName = update.name;
                    }
                    if (update.image !== undefined) {
                        user.captainPhoto = update.image;
                    }
                    user.captainPrice = newCaptainPrice;
                }
            }

            const finalSoldPrice = update.soldPrice !== undefined
                ? Number(update.soldPrice)
                : (extra.soldPrice !== undefined
                    ? Number(extra.soldPrice)
                    : (update.status === 'sold' && Number(update.currentBid || current.currentBid) > 0
                        ? Number(update.currentBid || current.currentBid)
                        : current.soldPrice));

            const finalCurrentBid = update.currentBid !== undefined
                ? Number(update.currentBid)
                : (extra.currentBid !== undefined ? Number(extra.currentBid) : current.currentBid);

            state.players[idx] = {
                ...current,
                ...update,
                ...extra,
                soldPrice: finalSoldPrice,
                sold_price: finalSoldPrice,
                currentBid: finalCurrentBid,
                current_bid: finalCurrentBid
            };
            writeData(state);
            await supaSync.updatePlayer(id, { ...update, ...extra, stats: state.players[idx].stats, soldPrice: finalSoldPrice, currentBid: finalCurrentBid });
            return state.players[idx];
        }
        return null;
    },

    async deletePlayer(id) {
        const state = readData();

        // Handle virtual retained captain delete
        if (id && id.startsWith('owner_cap_')) {
            const teamId = id.replace('owner_cap_', '');
            const team = (state.teams || []).find(t => t._id === teamId);
            if (team) {
                const capPrice = Number(team.captainPrice) || 0;
                team.spent = Math.max(0, Number(((team.spent || 0) - (capPrice / 100)).toFixed(2)));
                team.captainPhoto = '';
                team.captainName = null;
                team.captainPrice = 0;
                team.isOwnerCaptain = false;
                team.captainPlayerId = null;
            }
            const user = (state.users || []).find(u => (u.teamId?._id || u.teamId) === teamId && u.role === 'team_owner');
            if (user) {
                user.captainPhoto = '';
                user.captainPlayerId = null;
                user.isCaptain = false;
            }
            writeData(state);
            if (team) await supaSync.updateTeam(teamId, team);
            return true;
        }

        const p = (state.players || []).find(x => x._id === id);
        if (p && p.isCaptain) {
            // Restore team captain fee
            const team = (state.teams || []).find(t => t._id === p.soldToTeamId || t.captainPlayerId === id);
            if (team) {
                const capPrice = Number(p.soldPrice || p.basePrice) || 0;
                team.spent = Math.max(0, Number(((team.spent || 0) - (capPrice / 100)).toFixed(2)));
                team.captainPhoto = '';
                team.captainName = null;
                team.captainPrice = 0;
                team.isOwnerCaptain = false;
                team.captainPlayerId = null;
            }
            const user = (state.users || []).find(u => (u.teamId?._id || u.teamId) === p.soldToTeamId && u.role === 'team_owner');
            if (user) {
                user.captainPhoto = '';
                user.captainPlayerId = null;
                user.isCaptain = false;
            }
        }

        state.players = state.players.filter(p => p._id !== id);
        writeData(state);
        await supaSync.deletePlayer(id);
        return true;
    },

    // --- SLOTS / SETS (Shift Players & Auto-Update Base Price) ---
    async getSlotsByTournament(tournamentId) {
        const state = readData();
        if (!state.slots) state.slots = [];
        let tournamentSlots = state.slots.filter(s => s.tournamentId === tournamentId);

        // Ensure default Unsold Re-Auction Slot exists only for an existing tournament
        const tournamentExists = tournamentId && (state.tournaments || []).some(t => t._id === tournamentId);
        if (tournamentExists) {
            let unsoldSlot = tournamentSlots.find(s => s.isDefaultUnsold || s.slotType === 'unsold');
            if (!unsoldSlot) {
                unsoldSlot = {
                    _id: 'slot_unsold_' + tournamentId,
                    tournamentId,
                    name: 'Unsold Players (Re-Auction)',
                    role: 'Re-Auction',
                    basePrice: null, // As per player
                    order: 999,
                    isDefaultUnsold: true,
                    slotType: 'unsold'
                };
                state.slots.push(unsoldSlot);
                writeData(state);
                tournamentSlots.push(unsoldSlot);
            }
        }

        return tournamentSlots.sort((a, b) => Number(a.order ?? 999) - Number(b.order ?? 999));
    },

    async bringUnsoldPlayersToAuction(tournamentId) {
        const state = readData();
        if (!state.slots) state.slots = [];
        if (!state.players) state.players = [];

        // Find or create default unsold slot
        let unsoldSlot = state.slots.find(s => s.tournamentId === tournamentId && (s.isDefaultUnsold || s.slotType === 'unsold'));
        if (unsoldSlot) {
            unsoldSlot.basePrice = null; // Always per-player dependent
        } else {
            unsoldSlot = {
                _id: 'slot_unsold_' + tournamentId,
                tournamentId,
                name: 'Unsold Players (Re-Auction)',
                role: 'Re-Auction',
                basePrice: null, // As per player
                order: 999,
                isDefaultUnsold: true,
                slotType: 'unsold'
            };
            state.slots.push(unsoldSlot);
        }

        // Shift all unsold players of this tournament into this slot and set status to pending
        const updatedPlayers = [];
        state.players.forEach(p => {
            if (p.tournamentId === tournamentId && (p.status === 'unsold' || p.slotId === unsoldSlot._id)) {
                p.status = 'pending';
                if (!p.originalSlotId && p.slotId && p.slotId !== unsoldSlot._id) {
                    p.originalSlotId = p.slotId;
                }
                p.slotId = unsoldSlot._id;
                p.isReAuction = true;
                // Preserve each player's original basePrice!
                p.currentBid = p.basePrice || 20;
                p.currentLeadTeamId = null;
                p.soldToTeamId = null;
                p.soldPrice = null;
                updatedPlayers.push(p);
            }
        });

        // Set tournament activeSlotId
        const tIdx = (state.tournaments || []).findIndex(t => t._id === tournamentId);
        if (tIdx !== -1) {
            state.tournaments[tIdx].activeSlotId = unsoldSlot._id;
            state.tournaments[tIdx].biddingState = 'active';
        }

        writeData(state);
        if (supabase) {
            await supaSync.insertSlot(unsoldSlot);
            for (const p of updatedPlayers) {
                await supaSync.updatePlayer(p._id, p);
            }
            if (tIdx !== -1) {
                await supaSync.updateTournament(tournamentId, {
                    activeSlotId: unsoldSlot._id,
                    biddingState: 'active'
                });
            }
        }
        return {
            unsoldSlot,
            reopenedCount: updatedPlayers.length,
            players: updatedPlayers
        };
    },

    async reopenPassedPlayers(tournamentId) {
        const state = readData();
        const tournament = (state.tournaments || []).find(t => t._id === tournamentId);
        const activePlayerId = tournament?.currentBiddingPlayerId;
        const reopened = [];

        for (const p of (state.players || [])) {
            if (
                p.tournamentId === tournamentId &&
                (p.status === 'passed' || (p.status === 'bidding' && p._id !== activePlayerId))
            ) {
                p.status = 'pending';
                p.currentBid = p.basePrice || 20;
                p.currentLeadTeamId = null;
                reopened.push(p);
                if (supabase) {
                    await supaSync.updatePlayer(p._id, {
                        status: 'pending',
                        currentBid: p.currentBid,
                        currentLeadTeamId: null
                    });
                }
            }
        }

        writeData(state);
        return {
            reopenedCount: reopened.length,
            players: reopened
        };
    },

    async createSlot(tournamentId, { name, role = 'All-Rounder', basePrice = 20, order = 1 }) {
        const state = readData();
        if (!state.slots) state.slots = [];
        const newSlot = {
            _id: 'slot_' + Date.now(),
            tournamentId,
            name: name.trim(),
            role,
            basePrice: Number(basePrice) || 20,
            order: Number(order) || (state.slots.length + 1)
        };
        state.slots.push(newSlot);
        writeData(state);
        await supaSync.insertSlot(newSlot);
        return newSlot;
    },

    async updateSlot(slotId, update) {
        const state = readData();
        if (!state.slots) state.slots = [];
        const idx = state.slots.findIndex(s => s._id === slotId);
        if (idx !== -1) {
            const cleanUpdate = { ...update };
            if (cleanUpdate.name !== undefined) cleanUpdate.name = String(cleanUpdate.name).trim();
            if (cleanUpdate.basePrice !== undefined) cleanUpdate.basePrice = Number(cleanUpdate.basePrice) || 20;
            if (cleanUpdate.order !== undefined) cleanUpdate.order = Number(cleanUpdate.order) || state.slots[idx].order;

            state.slots[idx] = { ...state.slots[idx], ...cleanUpdate };
            const updatedSlotPlayers = [];
            // If basePrice of slot changed, update pending players in this slot
            if (cleanUpdate.basePrice !== undefined) {
                const newPrice = Number(cleanUpdate.basePrice) || 20;
                state.players.forEach(p => {
                    if (p.slotId === slotId && p.status === 'pending') {
                        p.basePrice = newPrice;
                        p.currentBid = newPrice;
                        updatedSlotPlayers.push(p);
                    }
                });
            }
            writeData(state);
            await supaSync.updateSlot(slotId, cleanUpdate);
            if (updatedSlotPlayers.length > 0) {
                for (const p of updatedSlotPlayers) {
                    await supaSync.updatePlayer(p._id, { basePrice: p.basePrice, currentBid: p.currentBid });
                }
            }
            return state.slots[idx];
        }
        return null;
    },

    async deleteSlot(slotId) {
        const state = readData();
        if (!state.slots) state.slots = [];
        const target = state.slots.find(s => s._id === slotId);
        if (target && (target.isDefaultUnsold || target.slotType === 'unsold')) {
            throw new Error('Default Unsold Re-Auction slot cannot be deleted.');
        }
        state.slots = state.slots.filter(s => s._id !== slotId);
        // Unassign players
        state.players.forEach(p => {
            if (p.slotId === slotId) p.slotId = null;
        });
        writeData(state);
        await supaSync.deleteSlot(slotId);
        return true;
    },

    async assignPlayersToSlot(tournamentId, slotId, playerIds = []) {
        const state = readData();
        const slot = (state.slots || []).find(s => s._id === slotId);
        if (!slot) throw new Error('Slot not found');

        const updatedPlayers = [];
        state.players.forEach(p => {
            if (playerIds.includes(p._id) && p.tournamentId === tournamentId) {
                p.slotId = slotId;
                // Auto-set base price from slot only if slot has a fixed basePrice (not default unsold slot) and player is not already sold
                if (slot.basePrice && !slot.isDefaultUnsold && p.status !== 'sold') {
                    p.basePrice = slot.basePrice;
                    p.currentBid = slot.basePrice;
                }
                updatedPlayers.push(p);
            }
        });

        writeData(state);
        if (supabase && updatedPlayers.length > 0) {
            for (const p of updatedPlayers) {
                await supaSync.updatePlayer(p._id, { slotId: p.slotId, basePrice: p.basePrice, currentBid: p.currentBid });
            }
        }
        return { slot, updatedCount: updatedPlayers.length, players: updatedPlayers };
    },

    async reorderTournamentSlots(tournamentId, slotIds = []) {
        const state = readData();
        const orderMap = new Map();
        (Array.isArray(slotIds) ? slotIds : []).forEach((sid, idx) => {
            if (sid && !orderMap.has(String(sid))) {
                orderMap.set(String(sid), idx + 1);
            }
        });

        const updatedSlots = [];
        let fallbackIdx = orderMap.size + 1;
        (state.slots || []).forEach(s => {
            if (s.tournamentId === tournamentId) {
                if (s.isDefaultUnsold || s.slotType === 'unsold') {
                    s.order = 999;
                } else {
                    const sid = String(s._id || s.id);
                    s.order = orderMap.has(sid) ? orderMap.get(sid) : fallbackIdx++;
                    updatedSlots.push(s);
                }
            }
        });

        writeData(state);
        if (supabase && updatedSlots.length > 0) {
            for (const s of updatedSlots) {
                await supaSync.updateSlot(s._id, { order: s.order });
            }
        }
        return { tournamentId, updatedCount: updatedSlots.length };
    },

    async reorderSlotPlayers(tournamentId, slotId, playerIds = []) {
        const state = readData();
        const orderMap = new Map();
        (Array.isArray(playerIds) ? playerIds : []).forEach((pid, idx) => {
            if (pid && !orderMap.has(String(pid))) {
                orderMap.set(String(pid), idx);
            }
        });

        const updatedPlayers = [];
        let fallbackIdx = orderMap.size;
        (state.players || []).forEach(p => {
            if (p.tournamentId === tournamentId && p.slotId === slotId) {
                const pid = String(p._id || p.id);
                const newOrder = orderMap.has(pid) ? orderMap.get(pid) : fallbackIdx++;
                p.stats = { ...(p.stats || {}), slotOrder: newOrder };
                updatedPlayers.push(p);
            }
        });

        writeData(state);
        if (supabase && updatedPlayers.length > 0) {
            for (const p of updatedPlayers) {
                await supaSync.updatePlayer(p._id, { stats: p.stats });
            }
        }
        return { slotId, updatedCount: updatedPlayers.length };
    },

    async reorderTeamPlayers(teamId, playerIds = []) {
        const state = readData();
        const team = (state.teams || []).find(t => t._id === teamId || t.id === teamId);
        if (!team) throw new Error('Team not found');

        const orderedIds = (Array.isArray(playerIds) ? playerIds : []).map(String);
        const orderMap = new Map();
        orderedIds.forEach((pid, idx) => {
            if (pid && !orderMap.has(pid)) orderMap.set(pid, idx);
        });

        // Preserve any existing team.players not in orderedIds at the end
        const existingIds = Array.isArray(team.players) ? team.players.map(String) : [];
        const remainingIds = existingIds.filter(pid => !orderMap.has(pid));
        team.players = [...orderedIds, ...remainingIds];

        const updatedPlayers = [];
        let fallbackIdx = orderMap.size;
        (state.players || []).forEach(p => {
            if ((p.soldToTeamId === teamId || p.soldToTeamId === team._id) && p.status === 'sold') {
                const pid = String(p._id || p.id);
                const newOrder = orderMap.has(pid) ? orderMap.get(pid) : fallbackIdx++;
                p.stats = { ...(p.stats || {}), teamOrder: newOrder };
                updatedPlayers.push(p);
            }
        });

        writeData(state);
        if (supabase) {
            await supaSync.updateTeam(team._id, { players: team.players });
            for (const p of updatedPlayers) {
                await supaSync.updatePlayer(p._id, { stats: p.stats });
            }
        }
        return { team, updatedCount: updatedPlayers.length };
    },

    // --- CSV EXPORT FEED ---
    async exportPlayersCSV(tournamentId) {
        const state = readData();
        const rawPlayers = await this.getPlayersByTournament(tournamentId);
        const teams = (state.teams || []).filter(t => t.tournamentId === tournamentId);
        const users = (state.users || []).filter(u => u.tournamentId === tournamentId);

        const players = [...rawPlayers];
        teams.forEach(t => {
            const tId = t._id || t.id;
            const hasCap = players.some(p => (p.isCaptain || String(p._id || '').startsWith('pl_cap_')) && (p.soldToTeamId === tId || p.teamId === tId));
            if (t.isOwnerCaptain && !hasCap) {
                const ownerCred = users.find(u => u.role === 'team_owner' && ((u.teamId?._id || u.teamId) === tId));
                const capPrice = Number(t.captainPrice ?? ownerCred?.captainPrice ?? 0);
                players.push({
                    _id: `owner_cap_${tId}`,
                    name: t.captainName || ownerCred?.captainName || ownerCred?.name || `${t.name} Captain`,
                    category: ownerCred?.category || 'All-Rounder',
                    battingStyle: ownerCred?.battingStyle || 'Right Handed',
                    bowlingStyle: ownerCred?.bowlingStyle || 'Right-arm Medium',
                    basePrice: capPrice,
                    soldPrice: capPrice,
                    currentBid: capPrice,
                    soldToTeamId: tId,
                    status: 'sold',
                    isCaptain: true,
                    age: ownerCred?.age || 28,
                    city: ownerCred?.city || '',
                    cricHeroesProfileUrl: ownerCred?.cricHeroesProfileUrl || '',
                    stats: ownerCred?.stats || {}
                });
            }
        });

        const headers = [
            'Name',
            'Category',
            'BattingStyle',
            'BowlingStyle',
            'BasePrice',
            'SoldToTeam',
            'SoldPrice',
            'Status',
            'IsCaptain',
            'Age',
            'City',
            'CricHeroesURL',
            'Matches',
            'Runs',
            'Wickets',
            'Economy'
        ];

        const rows = players.map(p => {
            const team = teams.find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId);
            return [
                `"${(p.name || '').replace(/"/g, '""')}"`,
                `"${(p.category || '').replace(/"/g, '""')}"`,
                `"${(p.battingStyle || '').replace(/"/g, '""')}"`,
                `"${(p.bowlingStyle || '').replace(/"/g, '""')}"`,
                p.basePrice || 0,
                `"${team ? team.name : ''}"`,
                p.soldPrice || (p.status === 'sold' ? (p.currentBid || p.basePrice || 0) : 0),
                p.status || 'pending',
                p.isCaptain ? 'Yes' : 'No',
                p.age || '',
                `"${(p.city || p.stats?.city || '').replace(/"/g, '""')}"`,
                `"${p.cricHeroesProfileUrl || ''}"`,
                p.stats?.matches || 0,
                p.stats?.runs || 0,
                p.stats?.wickets || 0,
                `"${p.stats?.economy || ''}"`
            ];
        });

        return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    },

    async exportTournamentSummaryCSV(tournamentId) {
        const state = readData();
        const tournament = (state.tournaments || []).find(t => t._id === tournamentId);
        const teams = (state.teams || []).filter(t => t.tournamentId === tournamentId);
        const players = (state.players || []).filter(p => p.tournamentId === tournamentId);

        const isKtoL = tournament?.budgetScale === 'K_TO_L';
        const largeUnit = isKtoL ? 'L' : 'Cr';
        const smallUnit = isKtoL ? 'K' : 'L';

        let csv = `Tournament Auction Summary - ${tournament?.name || 'Tournament'} [Scale: ${isKtoL ? 'K to L (Club)' : 'L to Cr (Standard)'}]\n`;
        csv += `Export Date: ${new Date().toLocaleDateString()}\n\n`;

        // SECTION 1: TEAMS & REMAINING PURSES
        csv += `TEAM ROSTER & PURSE OVERVIEW\n`;
        csv += `Team Name,Short Code,Captain Name,Budget (${largeUnit}),Spent (${largeUnit}),Remaining Purse (${largeUnit}),Owner Captain Status,Squad Size\n`;
        teams.forEach(t => {
            const remaining = Math.max(0, (t.budget || 0) - (t.spent || 0)).toFixed(2);
            const ownerUser = (state.users || []).find(u => u.teamId === t._id && u.role === 'team_owner');
            const capName = t.captainName || ownerUser?.captainName || ownerUser?.name || ownerUser?.username || (t.isOwnerCaptain ? 'Captain' : '-');
            const tPlayers = players.filter(p => (p.soldToTeamId === t._id || p.soldToTeamId === t.id) && !p.isCaptain && !String(p._id || '').startsWith('pl_cap_'));
            const totalSquad = tPlayers.length + (t.isOwnerCaptain ? 1 : 0);
            csv += `"${t.name}","${t.shortName || ''}","${capName}",${t.budget || 100},${t.spent || 0},${remaining},"${t.isOwnerCaptain ? `Yes - Retained (₹${t.captainPrice || 0}${smallUnit})` : 'No'}",${totalSquad}\n`;
        });
        csv += `\n`;

        // SECTION 2: ACQUIRED SQUAD BY TEAM
        csv += `ACQUIRED SQUAD PLAYERS & SOLD PRICES\n`;
        csv += `Team,Player Name,Category,City,Batting Style,Bowling Style,Matches,Runs,Wickets,Economy,Base Price (${smallUnit}),Sold Price (${smallUnit}),Status\n`;
        teams.forEach(t => {
            const ownerUser = (state.users || []).find(u => u.teamId === t._id && u.role === 'team_owner');
            const capName = t.captainName || ownerUser?.captainName || ownerUser?.name || ownerUser?.username || (t.isOwnerCaptain ? 'Captain' : '-');

            // Retained Owner-Captain entry
            if (t.isOwnerCaptain) {
                const capCity = (ownerUser?.city || ownerUser?.stats?.city || '').replace(/"/g, '""');
                const capStats = ownerUser?.stats || {};
                csv += `"${t.name}","${capName} (👑 OWNER & CAPTAIN)","${ownerUser?.category || 'Captain (All-Rounder)'}","${capCity}","${ownerUser?.battingStyle || 'Right-Hand Bat'}","${ownerUser?.bowlingStyle || 'Right-Arm Medium'}",${capStats.matches || 0},${capStats.runs || 0},${capStats.wickets || 0},"${capStats.economy || ''}",${t.captainPrice || 0},${t.captainPrice || 0},"DIRECT RETAINED SQUAD"\n`;
            }

            const tPlayers = players
                .filter(p => (p.soldToTeamId === t._id || p.soldToTeamId === t.id) && !p.isCaptain)
                .sort((a, b) => {
                    const aOrd = typeof a?.stats?.teamOrder === 'number' ? a.stats.teamOrder : Number.MAX_SAFE_INTEGER;
                    const bOrd = typeof b?.stats?.teamOrder === 'number' ? b.stats.teamOrder : Number.MAX_SAFE_INTEGER;
                    if (aOrd !== bOrd) return aOrd - bOrd;
                    return 0;
                });
            tPlayers.forEach(p => {
                const pCity = (p.city || p.stats?.city || '').replace(/"/g, '""');
                csv += `"${t.name}","${p.name}","${p.category || ''}","${pCity}","${p.battingStyle || ''}","${p.bowlingStyle || ''}",${p.stats?.matches || 0},${p.stats?.runs || 0},${p.stats?.wickets || 0},"${p.stats?.economy || ''}",${p.basePrice || 0},${p.soldPrice || p.currentBid || 0},"${p.status || 'sold'}"\n`;
            });
        });
        csv += `\n`;

        // SECTION 3: UNSOLD PLAYERS LIST
        const unsold = players.filter(p => p.status === 'unsold');
        csv += `UNSOLD PLAYERS LIST (${unsold.length})\n`;
        csv += `Player Name,Category,City,Batting Style,Bowling Style,Matches,Runs,Wickets,Economy,Base Price (${smallUnit}),Age,Status\n`;
        unsold.forEach(p => {
            const pCity = (p.city || p.stats?.city || '').replace(/"/g, '""');
            csv += `"${p.name}","${p.category || ''}","${pCity}","${p.battingStyle || ''}","${p.bowlingStyle || ''}",${p.stats?.matches || 0},${p.stats?.runs || 0},${p.stats?.wickets || 0},"${p.stats?.economy || ''}",${p.basePrice || 0},"${p.age || ''}","UNSOLD"\n`;
        });

        return csv;
    },

    async recordBid(bid) {
        const state = readData();
        if (!state.bids) state.bids = [];
        const existingPlayerBids = state.bids.filter(
            b => b.tournamentId === bid.tournamentId && b.playerId === bid.playerId
        );
        const prevMaxSeq = existingPlayerBids.reduce(
            (max, b) => Math.max(max, Number(b.totalBids) || 0, Number(b.bidNumber) || 0),
            0
        );
        const bidWithSeq = {
            ...bid,
            bidNumber: bid.bidNumber || Math.max(existingPlayerBids.length + 1, prevMaxSeq + 1)
        };
        state.bids.unshift(bidWithSeq);
        if (state.bids.length > 500) state.bids = state.bids.slice(0, 500);
        writeData(state);

        if (supabase) {
            try {
                const row = {
                    _id: bidWithSeq._id,
                    tournament_id: bidWithSeq.tournamentId,
                    player_id: bidWithSeq.playerId,
                    team_id: bidWithSeq.teamId,
                    team_name: bidWithSeq.teamName,
                    bid_amount: bidWithSeq.bidAmount,
                    bid_number: bidWithSeq.bidNumber,
                    created_at: bidWithSeq.createdAt || new Date().toISOString()
                };
                let { error } = await supabase.from('bids').insert(row);
                if (error && (error.message?.includes('bid_number') || error.message?.includes('schema cache'))) {
                    delete row.bid_number;
                    await supabase.from('bids').insert(row);
                }
            } catch (err) {
                console.warn('Supabase bid record notice:', err.message);
            }
        }
        return bidWithSeq;
    },

    /**
     * Compacts a finished (SOLD / UNSOLD) player's 50-80+ bid rows down to
     * ONLY 1 highest-bid summary row per competing team, preserving bidNumber & totalBids.
     */
    async compactPlayerBids(tournamentId, playerId) {
        if (!tournamentId || !playerId) return;
        const state = readData();
        if (!Array.isArray(state.bids)) state.bids = [];

        let playerBids = state.bids.filter(
            b => b.tournamentId === tournamentId && b.playerId === playerId
        );

        if (supabase) {
            try {
                const { data, error } = await supabase
                    .from('bids')
                    .select('*')
                    .eq('tournament_id', tournamentId)
                    .eq('player_id', playerId)
                    .order('created_at', { ascending: true });
                if (!error && Array.isArray(data) && data.length > playerBids.length) {
                    playerBids = data.map(b => ({
                        _id: b._id,
                        tournamentId: b.tournament_id,
                        playerId: b.player_id,
                        teamId: b.team_id,
                        teamName: b.team_name,
                        bidAmount: Number(b.bid_amount) || 0,
                        bidNumber: b.bid_number != null ? Number(b.bid_number) : null,
                        totalBids: b.total_bids != null ? Number(b.total_bids) : null,
                        createdAt: b.created_at
                    }));
                }
            } catch {
                // fallback to local bids
            }
        }

        if (playerBids.length === 0) return;

        // Sort chronologically ascending so bid #1..N is exact
        const sorted = [...playerBids].sort((a, b) => {
            const ta = new Date(a.createdAt || 0).getTime();
            const tb = new Date(b.createdAt || 0).getTime();
            if (ta !== tb) return ta - tb;
            return (Number(a.bidAmount) || 0) - (Number(b.bidAmount) || 0);
        });

        const totalBids = Math.max(
            sorted.length,
            ...sorted.map(b => Number(b.totalBids) || 0),
            ...sorted.map(b => Number(b.bidNumber) || 0)
        );

        // Keep ONLY the highest bid row per teamId (preserving its original bidNumber)
        const bestByTeam = new Map();
        sorted.forEach((b, idx) => {
            const seqNum = Number(b.bidNumber) || (idx + 1);
            const tKey = String(b.teamId || b.teamName || '');
            const prev = bestByTeam.get(tKey);
            const amt = Number(b.bidAmount) || 0;
            if (!prev || amt > Number(prev.bidAmount || 0) || (amt === Number(prev.bidAmount || 0) && seqNum > Number(prev.bidNumber || 0))) {
                bestByTeam.set(tKey, {
                    ...b,
                    bidNumber: seqNum,
                    totalBids
                });
            }
        });

        const keptRows = Array.from(bestByTeam.values()).sort((a, b) => (Number(b.bidAmount) || 0) - (Number(a.bidAmount) || 0));
        const keptIds = new Set(keptRows.map(r => r._id));

        // Remove redundant intermediate rows from local state
        state.bids = [
            ...state.bids.filter(b => !(b.tournamentId === tournamentId && b.playerId === playerId)),
            ...keptRows
        ];
        if (state.bids.length > 500) state.bids = state.bids.slice(0, 500);
        writeData(state);

        if (supabase) {
            try {
                const deleteIds = sorted.map(b => b._id).filter(id => id && !keptIds.has(id));
                if (deleteIds.length > 0) {
                    await supabase.from('bids').delete().in('_id', deleteIds);
                }
                for (const row of keptRows) {
                    const { error } = await supabase
                        .from('bids')
                        .update({ bid_number: row.bidNumber, total_bids: row.totalBids })
                        .eq('_id', row._id);
                    if (error && (error.message?.includes('bid_number') || error.message?.includes('schema cache'))) {
                        break;
                    }
                }
            } catch (err) {
                console.warn('Supabase compactPlayerBids notice:', err.message);
            }
        }
    },

    async getBids(tournamentId, playerId) {
        const state = readData();
        const teamsMap = new Map((state.teams || []).map(t => [String(t._id || t.id), t]));
        const enrichBid = (b) => {
            const tm = teamsMap.get(String(b.teamId || b.team_id));
            return {
                _id: b._id,
                tournamentId: b.tournamentId || b.tournament_id,
                playerId: b.playerId || b.player_id,
                teamId: b.teamId || b.team_id,
                teamName: b.teamName || b.team_name || tm?.name || 'Team',
                teamLogo: b.teamLogo || tm?.logo || '',
                teamShortName: b.teamShortName || tm?.shortName || '',
                bidAmount: Number(b.bidAmount ?? b.bid_amount) || 0,
                bidNumber: b.bidNumber != null ? Number(b.bidNumber) : (b.bid_number != null ? Number(b.bid_number) : null),
                totalBids: b.totalBids != null ? Number(b.totalBids) : (b.total_bids != null ? Number(b.total_bids) : null),
                createdAt: b.createdAt || b.created_at
            };
        };

        // For per-player history, prefer Supabase so full/compacted history is always available
        if (supabase && playerId) {
            try {
                const { data, error } = await supabase
                    .from('bids')
                    .select('*')
                    .eq('tournament_id', tournamentId)
                    .eq('player_id', playerId)
                    .order('created_at', { ascending: false })
                    .limit(200);
                if (!error && Array.isArray(data) && data.length > 0) {
                    return data.map(enrichBid);
                }
            } catch (err) {
                console.warn('Supabase getBids notice:', err.message);
            }
        }

        let list = (state.bids || []).filter(b => b.tournamentId === tournamentId);
        if (playerId) {
            list = list.filter(b => b.playerId === playerId);
        }
        if (list && list.length > 0) {
            return list.slice(0, 200).map(enrichBid);
        }

        if (supabase) {
            try {
                let query = supabase.from('bids')
                    .select('*')
                    .eq('tournament_id', tournamentId)
                    .order('created_at', { ascending: false })
                    .limit(200);
                if (playerId) {
                    query = query.eq('player_id', playerId);
                }
                const { data, error } = await query;
                if (!error && data && data.length > 0) {
                    return data.map(enrichBid);
                }
            } catch (err) {
                console.warn('Supabase getBids fallback to local cache:', err.message);
            }
        }
        return [];
    },

    async deleteBid(bidId, tournamentId, playerId) {
        const state = readData();
        if (state.bids && state.bids.length > 0) {
            let idx = -1;
            if (bidId) {
                idx = state.bids.findIndex(b => b._id === bidId);
            }
            if (idx === -1 && tournamentId && playerId) {
                idx = state.bids.findIndex(b => b.tournamentId === tournamentId && b.playerId === playerId);
            }
            if (idx !== -1) {
                const removed = state.bids.splice(idx, 1)[0];
                writeData(state);
                if (supabase && (removed?._id || bidId)) {
                    try {
                        await supabase.from('bids').delete().eq('_id', removed?._id || bidId);
                    } catch (err) {
                        console.warn('Supabase deleteBid notice:', err.message);
                    }
                }
                return removed;
            }
        }
        if (supabase && bidId) {
            try {
                await supabase.from('bids').delete().eq('_id', bidId);
            } catch (err) {
                console.warn('Supabase deleteBid notice:', err.message);
            }
        }
        return null;
    },

    // --- RELEASE PLAYER TO UNSOLD / PENDING (WITHOUT EXCHANGE) ---
    async releasePlayerToPending(tournamentId, playerId, teamId, targetStatus = 'unsold') {
        const state = readData();
        const player = (state.players || []).find(p => p._id === playerId || p.id === playerId);
        if (!player) throw new Error('Player not found');

        const targetTeamId = teamId || player.soldToTeamId;
        const team = (state.teams || []).find(t => t._id === targetTeamId || t.id === targetTeamId);

        const soldPrice = Number(player.soldPrice || player.sold_price || player.currentBid || player.basePrice) || 0;
        const refundInLarge = Number((soldPrice / 100).toFixed(2));

        const newStatus = targetStatus || 'unsold';
        const nowIso = new Date().toISOString();
        player.status = newStatus;
        player.soldToTeamId = null;
        player.soldToTeamName = null;
        player.soldPrice = 0;
        player.currentBid = player.basePrice || 0;
        player.currentLeadTeamId = null;
        player.updatedAt = nowIso;
        delete player.soldAt;
        if (player.stats && player.stats.soldAt) {
            delete player.stats.soldAt;
        }
        if (newStatus === 'unsold') {
            player.unsoldAt = nowIso;
            player.stats = { ...(player.stats || {}), unsoldAt: nowIso };
        }

        // Clean bids for this player
        if (state.bids) {
            state.bids = state.bids.filter(b => b.playerId !== playerId);
        }

        if (team) {
            team.players = (team.players || []).filter(id => id !== playerId && id !== String(player._id));
        }

        writeData(state);

        if (team) {
            await this.recalculateTeamSpent(team._id);
        }

        // Supabase cloud sync
        if (supabase) {
            try {
                if (team) {
                    await supabase.from('teams').update({
                        spent: team.spent,
                        players: team.players,
                        updated_at: new Date().toISOString()
                    }).eq('_id', team._id);
                }
                await supabase.from('players').update({
                    status: newStatus,
                    sold_to_team_id: null,
                    sold_price: 0,
                    current_bid: player.basePrice || 0,
                    current_lead_team_id: null,
                    stats: player.stats || {},
                    updated_at: new Date().toISOString()
                }).eq('_id', playerId);

                await supabase.from('bids').delete().eq('player_id', playerId);
            } catch (err) {
                console.warn('Supabase releasePlayerToPending notice:', err.message);
            }
        }

        return { player, team, refundedAmount: soldPrice, refundInLarge, status: newStatus };
    },

    // --- MANUAL ASSIGN / DIRECT SELL PLAYER TO TEAM ---
    async manualAssignPlayer(tournamentId, playerId, teamId, soldPrice) {
        const state = readData();
        const player = (state.players || []).find(p => p._id === playerId || p.id === playerId);
        if (!player) throw new Error('Player not found');
        if (player.isCaptain) throw new Error('Retained Team Captain cannot be re-assigned');

        const team = (state.teams || []).find(t => t._id === teamId || t.id === teamId);
        if (!team) throw new Error('Team not found');

        const parsedSoldPrice = Number(soldPrice);
        if (isNaN(parsedSoldPrice) || parsedSoldPrice < 0) {
            throw new Error('Invalid sold price provided');
        }

        // Check tournament squad limit
        const tournament = (state.tournaments || []).find(t => t._id === tournamentId || t.id === tournamentId);
        const maxSquadLimit = tournament?.squadSizeLimit ? Number(tournament.squadSizeLimit) : 25;
        const currentSquadCount = (team.players || []).length;
        if (currentSquadCount >= maxSquadLimit) {
            throw new Error(`Cannot assign: ${team.name} has already reached the maximum squad limit of ${maxSquadLimit} players!`);
        }

        // Check budget purse
        const priceInLarge = Number((parsedSoldPrice / 100).toFixed(2));
        const remainingPurse = Number(((Number(team.budget) || 100) - (Number(team.spent) || 0)).toFixed(2));
        if (priceInLarge > remainingPurse) {
            throw new Error(`Insufficient budget! ${team.name} only has ₹${remainingPurse} remaining in purse, but player price requires ₹${priceInLarge}.`);
        }

        // If player was already sold to another team, remove from that team first
        const prevTeamId = player.soldToTeamId;
        let oldTeam = null;
        if (prevTeamId && prevTeamId !== team._id) {
            oldTeam = (state.teams || []).find(t => t._id === prevTeamId);
            if (oldTeam) {
                oldTeam.players = (oldTeam.players || []).filter(id => id !== playerId && id !== String(player._id));
            }
        }

        // Update player
        const soldAt = new Date().toISOString();
        player.status = 'sold';
        player.soldToTeamId = team._id;
        player.soldToTeamName = team.name;
        player.soldPrice = parsedSoldPrice;
        player.sold_price = parsedSoldPrice;
        player.currentBid = parsedSoldPrice;
        player.current_bid = parsedSoldPrice;
        player.currentLeadTeamId = team._id;
        player.soldAt = soldAt;
        player.stats = { ...(player.stats || {}), soldAt };

        // Update target team
        if (!team.players) team.players = [];
        if (!team.players.includes(player._id)) team.players.push(player._id);

        // If player was in re-auction unsold slot, restore slotId to original category slot
        if (player.slotId && (String(player.slotId).includes('slot_unsold_') || player.isReAuction)) {
            if (player.originalSlotId) {
                player.slotId = player.originalSlotId;
            } else if (tournamentId) {
                const allSlots = (state.slots || []).filter(s => s.tournamentId === tournamentId);
                const matchingSlot = (allSlots || []).find(s => s.role === player.category || s.name?.toLowerCase().includes(player.category?.toLowerCase()));
                if (matchingSlot) {
                    player.slotId = matchingSlot._id;
                }
            }
        }

        writeData(state);

        await this.recalculateTeamSpent(team._id);
        if (oldTeam) await this.recalculateTeamSpent(oldTeam._id);

        const refreshedState = readData();
        const updatedTeam = (refreshedState.teams || []).find(t => t._id === team._id) || team;
        const updatedOldTeam = oldTeam ? (refreshedState.teams || []).find(t => t._id === oldTeam._id) : null;

        // Supabase cloud sync
        if (supabase) {
            try {
                await supabase.from('teams').update({
                    spent: updatedTeam.spent,
                    players: updatedTeam.players,
                    updated_at: new Date().toISOString()
                }).eq('_id', updatedTeam._id);

                if (updatedOldTeam) {
                    await supabase.from('teams').update({
                        spent: updatedOldTeam.spent,
                        players: updatedOldTeam.players,
                        updated_at: new Date().toISOString()
                    }).eq('_id', updatedOldTeam._id);
                }

                await supabase.from('players').update({
                    status: 'sold',
                    sold_to_team_id: updatedTeam._id,
                    sold_price: parsedSoldPrice,
                    current_bid: parsedSoldPrice,
                    current_lead_team_id: updatedTeam._id,
                    slot_id: player.slotId,
                    stats: player.stats,
                    updated_at: soldAt
                }).eq('_id', player._id);
            } catch (err) {
                console.warn('Supabase manualAssignPlayer notice:', err.message);
            }
        }

        await this.compactPlayerBids(tournamentId, player._id);

        return { player, team: updatedTeam, soldPrice: parsedSoldPrice, priceInLarge };
    },

    // --- INJURY REPLACEMENTS & PLAYER EXCHANGES ---
    async replaceInjuredPlayer(tournamentId, { teamId, injuredPlayerId, replacementPlayerId, replacementPrice }) {
        const state = readData();
        const team = (state.teams || []).find(t => t._id === teamId || t.id === teamId);
        if (!team) throw new Error('Team not found');

        const injuredPlayer = (state.players || []).find(p => p._id === injuredPlayerId);
        if (!injuredPlayer) throw new Error('Injured player not found');
        if (injuredPlayer.isCaptain) throw new Error('Retained Team Captain cannot be replaced via injury substitution');

        const replacementPlayer = (state.players || []).find(p => p._id === replacementPlayerId);
        if (!replacementPlayer) throw new Error('Replacement player not found');
        if (replacementPlayer.status === 'sold') throw new Error('Selected replacement player is already sold to a team');

        const oldSoldPrice = Number(injuredPlayer.soldPrice || injuredPlayer.currentBid || injuredPlayer.basePrice) || 0;
        const newPrice = replacementPrice !== undefined ? (Number(replacementPrice) || 0) : (Number(replacementPlayer.basePrice) || 0);

        // Check budget if new player costs more than old player
        const priceDiff = newPrice - oldSoldPrice;
        const diffInLarge = Number((priceDiff / 100).toFixed(2));
        const remainingPurse = (Number(team.budget) || 100) - (Number(team.spent) || 0);
        if (diffInLarge > 0 && diffInLarge > remainingPurse) {
            throw new Error(`Insufficient budget! Needs ₹${priceDiff} more, but team only has ₹${remainingPurse.toFixed(2)} remaining purse`);
        }

        // 1. Update injured player
        injuredPlayer.status = 'injured';
        injuredPlayer.isInjured = true;
        injuredPlayer.replacedByPlayerId = replacementPlayer._id;
        injuredPlayer.replacedByPlayerName = replacementPlayer.name;
        injuredPlayer.soldToTeamId = null;
        injuredPlayer.soldToTeamName = null;

        // 2. Update replacement player
        replacementPlayer.status = 'sold';
        replacementPlayer.soldToTeamId = team._id;
        replacementPlayer.soldToTeamName = team.name;
        replacementPlayer.soldPrice = newPrice;
        replacementPlayer.currentBid = newPrice;
        replacementPlayer.isReplacement = true;
        replacementPlayer.replacedPlayerId = injuredPlayer._id;
        replacementPlayer.replacedPlayerName = injuredPlayer.name;

        // 3. Update team roster & purse
        if (!team.players) team.players = [];
        team.players = team.players.filter(p => (typeof p === 'object' ? p._id : p) !== injuredPlayer._id);
        if (!team.players.includes(replacementPlayer._id)) {
            team.players.push(replacementPlayer._id);
        }
        team.spent = Number(Math.max(0, (team.spent || 0) + diffInLarge).toFixed(2));

        // 4. Record transfer audit log
        if (!state.transfers) state.transfers = [];
        const transferRecord = {
            _id: 'trf_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
            tournamentId,
            type: 'injury_replacement',
            teamId: team._id,
            teamName: team.name,
            teamLogo: team.logo,
            injuredPlayerId: injuredPlayer._id,
            injuredPlayerName: injuredPlayer.name,
            injuredPlayerPrice: oldSoldPrice,
            replacementPlayerId: replacementPlayer._id,
            replacementPlayerName: replacementPlayer.name,
            replacementPlayerPrice: newPrice,
            priceDiff,
            createdAt: new Date().toISOString()
        };
        state.transfers.unshift(transferRecord);

        writeData(state);

        await supaSync.updatePlayer(injuredPlayer._id, injuredPlayer);
        await supaSync.updatePlayer(replacementPlayer._id, replacementPlayer);
        await supaSync.updateTeam(team._id, team);
        await supaSync.insertTransfer(transferRecord);

        return {
            team,
            injuredPlayer,
            replacementPlayer,
            transferRecord
        };
    },

    async tradePlayers(tournamentId, { teamAId, playerAId, teamBId, playerBId }) {
        const state = readData();
        const teamA = (state.teams || []).find(t => t._id === teamAId || t.id === teamAId);
        const teamB = (state.teams || []).find(t => t._id === teamBId || t.id === teamBId);
        if (!teamA || !teamB) throw new Error('Both teams must be specified');
        if (teamA._id === teamB._id) throw new Error('Cannot trade players within the same team');

        const playerA = (state.players || []).find(p => p._id === playerAId);
        const playerB = (state.players || []).find(p => p._id === playerBId);
        if (!playerA || !playerB) throw new Error('Both players must be specified');
        if (playerA.isCaptain || playerB.isCaptain) throw new Error('Retained Team Captains cannot be traded');

        const pAPrice = Number(playerA.soldPrice || playerA.currentBid || playerA.basePrice) || 0;
        const pBPrice = Number(playerB.soldPrice || playerB.currentBid || playerB.basePrice) || 0;

        // Team A gives playerA, gets playerB. Net spent change for Team A: (pBPrice - pAPrice) / 100
        const diffInCroresA = Number(((pBPrice - pAPrice) / 100).toFixed(2));
        // Team B gives playerB, gets playerA. Net spent change for Team B: (pAPrice - pBPrice) / 100
        const diffInCroresB = Number(((pAPrice - pBPrice) / 100).toFixed(2));

        const remA = (Number(teamA.budget) || 100) - (Number(teamA.spent) || 0);
        const remB = (Number(teamB.budget) || 100) - (Number(teamB.spent) || 0);

        if (diffInCroresA > 0 && diffInCroresA > remA) {
            throw new Error(`${teamA.name} has insufficient purse! Needs ₹${(pBPrice - pAPrice)} more, but only has ₹${remA.toFixed(2)} remaining`);
        }
        if (diffInCroresB > 0 && diffInCroresB > remB) {
            throw new Error(`${teamB.name} has insufficient purse! Needs ₹${(pAPrice - pBPrice)} more, but only has ₹${remB.toFixed(2)} remaining`);
        }

        // Swap players
        playerA.soldToTeamId = teamB._id;
        playerA.soldToTeamName = teamB.name;
        playerB.soldToTeamId = teamA._id;
        playerB.soldToTeamName = teamA.name;

        // Update Team A roster
        teamA.players = (teamA.players || []).filter(p => (typeof p === 'object' ? p._id : p) !== playerA._id);
        if (!teamA.players.includes(playerB._id)) teamA.players.push(playerB._id);
        teamA.spent = Number(Math.max(0, (teamA.spent || 0) + diffInCroresA).toFixed(2));

        // Update Team B roster
        teamB.players = (teamB.players || []).filter(p => (typeof p === 'object' ? p._id : p) !== playerB._id);
        if (!teamB.players.includes(playerA._id)) teamB.players.push(playerA._id);
        teamB.spent = Number(Math.max(0, (teamB.spent || 0) + diffInCroresB).toFixed(2));

        // Record transfer log
        if (!state.transfers) state.transfers = [];
        const pDiff = Math.abs(pAPrice - pBPrice);
        const transferRecord = {
            _id: 'trf_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
            tournamentId,
            type: 'trade',
            teamAId: teamA._id,
            teamAName: teamA.name,
            teamALogo: teamA.logo,
            playerAId: playerA._id,
            playerAName: playerA.name,
            playerAPrice: pAPrice,
            teamBId: teamB._id,
            teamBName: teamB.name,
            teamBLogo: teamB.logo,
            playerBId: playerB._id,
            playerBName: playerB.name,
            playerBPrice: pBPrice,
            priceDifference: pDiff,
            priceDiff: pDiff,
            createdAt: new Date().toISOString()
        };
        state.transfers.unshift(transferRecord);

        writeData(state);

        await supaSync.updatePlayer(playerA._id, playerA);
        await supaSync.updatePlayer(playerB._id, playerB);
        await supaSync.updateTeam(teamA._id, teamA);
        await supaSync.updateTeam(teamB._id, teamB);
        await supaSync.insertTransfer(transferRecord);

        return {
            teamA,
            teamB,
            playerA,
            playerB,
            transferRecord
        };
    },

    async getTournamentTransfers(tournamentId) {
        const state = readData();
        const local = (state.transfers || []).filter(t => !tournamentId || t.tournamentId === tournamentId);
        if (local.length > 0) return local;

        if (supabase) {
            try {
                let q = supabase.from('transfers').select('*').order('created_at', { ascending: false });
                if (tournamentId) q = q.eq('tournament_id', tournamentId);
                const { data, error } = await q;
                if (!error && Array.isArray(data)) {
                    return data.map(r => ({
                        _id: r._id,
                        tournamentId: r.tournament_id,
                        type: r.type,
                        teamAId: r.team_a_id,
                        teamAName: r.team_a_name,
                        teamALogo: r.team_a_logo,
                        playerAId: r.player_a_id,
                        playerAName: r.player_a_name,
                        playerAPrice: r.player_a_price,
                        teamBId: r.team_b_id,
                        teamBName: r.team_b_name,
                        teamBLogo: r.team_b_logo,
                        playerBId: r.player_b_id,
                        playerBName: r.player_b_name,
                        playerBPrice: r.player_b_price,
                        teamId: r.team_id,
                        teamName: r.team_name,
                        teamLogo: r.team_logo,
                        injuredPlayerId: r.injured_player_id,
                        injuredPlayerName: r.injured_player_name,
                        injuredPlayerPrice: r.injured_player_price,
                        replacementPlayerId: r.replacement_player_id,
                        replacementPlayerName: r.replacement_player_name,
                        replacementPlayerPrice: r.replacement_player_price,
                        refundAmount: r.refund_amount,
                        replacementFee: r.replacement_fee,
                        playerId: r.player_id,
                        playerName: r.player_name,
                        playerCategory: r.player_category,
                        playerBasePrice: r.player_base_price,
                        playerImage: r.player_image,
                        note: r.note || r.notes,
                        priceDifference: r.price_difference,
                        createdAt: r.created_at,
                        timestamp: r.created_at
                    }));
                }
            } catch (e) {
                console.error('getTournamentTransfers supabase fallback error:', e.message);
            }
        }
        return [];
    },

    async moveInjuredToUnsold(tournamentId, playerId) {
        const state = readData();
        const player = (state.players || []).find(p => p._id === playerId || p.id === playerId);
        if (!player) throw new Error('Player not found');

        const unsoldTs = new Date().toISOString();
        player.status = 'unsold';
        player.isInjured = false;
        player.soldToTeamId = null;
        player.soldToTeamName = null;
        player.soldPrice = 0;
        player.currentBid = player.basePrice || 0;
        player.currentLeadTeamId = null;
        player.currentLeadTeamName = null;
        player.unsoldAt = unsoldTs;
        player.updatedAt = unsoldTs;
        player.stats = { ...(player.stats || {}), unsoldAt: unsoldTs };

        // Record audit in transfers
        if (!state.transfers) state.transfers = [];
        const transferRecord = {
            _id: 'trf_rec_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
            tournamentId,
            type: 'injury_recovered',
            playerId: player._id,
            playerName: player.name,
            playerImage: player.image || '',
            playerCategory: player.category || '',
            playerBasePrice: player.basePrice || 0,
            note: 'Player recovered from injury and moved to Unsold pool for re-auction',
            timestamp: new Date().toISOString()
        };
        state.transfers.unshift(transferRecord);

        writeData(state);
        await supaSync.updatePlayer(player._id, player);
        await supaSync.insertTransfer(transferRecord);

        return { player, transferRecord };
    }
};

module.exports = db;
