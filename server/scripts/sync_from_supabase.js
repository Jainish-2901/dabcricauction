const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const supabase = require('../config/supabase');
const db = require('../services/dbService');

const DB_FILE = path.join(__dirname, '../data/local_db.json');

/**
 * Pulls all live data from Supabase Cloud DB into server/data/local_db.json.
 */
async function syncFromSupabase() {
    console.log('🚀 Starting Supabase Cloud DB -> Local DB Sync...');

    if (!supabase) {
        console.error('❌ Supabase client not initialized. Check server/.env for SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
        process.exit(1);
    }

    await db.init();

    const data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    const summary = {
        tournaments: (data.tournaments || []).length,
        slots: (data.slots || []).length,
        teams: (data.teams || []).length,
        players: (data.players || []).length,
        users: (data.users || []).length,
        transfers: (data.transfers || []).length,
        bids: (data.bids || []).length
    };

    console.log('\n=======================================');
    console.log('🎉 Supabase -> Local DB Sync Summary:');
    console.log(JSON.stringify(summary, null, 2));
    console.log('=======================================');
}

if (require.main === module) {
    syncFromSupabase()
        .then(() => process.exit(0))
        .catch((err) => {
            console.error('❌ Sync failed:', err);
            process.exit(1);
        });
}

module.exports = syncFromSupabase;
