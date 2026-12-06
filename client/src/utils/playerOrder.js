/**
 * Sorts a team's or tournament's sold players in exact chronological sell order
 * (matching both live auction sells and direct sells).
 *
 * Priority:
 *  1. `soldAt` / `stats.soldAt` timestamp (ascending)
 *  2. Position inside `team.players` array
 *  3. `updatedAt` timestamp (ascending)
 */
export const sortSoldPlayersChronologically = (list = [], team = null) => {
    const orderMap = new Map();
    if (team && Array.isArray(team.players)) {
        team.players.forEach((idOrObj, idx) => {
            const pid = typeof idOrObj === 'object' ? (idOrObj?._id || idOrObj?.id) : idOrObj;
            if (pid && !orderMap.has(String(pid))) {
                orderMap.set(String(pid), idx);
            }
        });
    }

    return [...(list || [])].sort((a, b) => {
        const aOrd = typeof a?.stats?.teamOrder === 'number' ? a.stats.teamOrder : Number.MAX_SAFE_INTEGER;
        const bOrd = typeof b?.stats?.teamOrder === 'number' ? b.stats.teamOrder : Number.MAX_SAFE_INTEGER;
        if (aOrd !== bOrd) return aOrd - bOrd;

        const aSold = a?.soldAt || a?.stats?.soldAt;
        const bSold = b?.soldAt || b?.stats?.soldAt;
        const aTime = aSold ? new Date(aSold).getTime() : 0;
        const bTime = bSold ? new Date(bSold).getTime() : 0;
        if (aTime && bTime && aTime !== bTime) return aTime - bTime;

        const aId = String(a?._id || a?.id || '');
        const bId = String(b?._id || b?.id || '');
        const aInMap = orderMap.has(aId);
        const bInMap = orderMap.has(bId);
        if (aInMap && bInMap) return orderMap.get(aId) - orderMap.get(bId);
        if (aInMap) return -1;
        if (bInMap) return 1;

        const aUpd = a?.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const bUpd = b?.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return aUpd - bUpd;
    });
};

/**
 * Sorts players inside a slot by their manual drag-and-drop position (`stats.slotOrder`).
 */
export const sortSlotPlayers = (list = []) => {
    return [...(list || [])].sort((a, b) => {
        const aOrd = typeof a?.stats?.slotOrder === 'number' ? a.stats.slotOrder : Number.MAX_SAFE_INTEGER;
        const bOrd = typeof b?.stats?.slotOrder === 'number' ? b.stats.slotOrder : Number.MAX_SAFE_INTEGER;
        if (aOrd !== bOrd) return aOrd - bOrd;
        return 0;
    });
};

/**
 * Sorts sold/unsold log entries with the most recently finished player first.
 */
export const sortLogNewestFirst = (list = []) => {
    return [...(list || [])].sort((a, b) => {
        const pa = a?.player || a;
        const pb = b?.player || b;
        const aTime = new Date(pa?.soldAt || pa?.stats?.soldAt || pa?.updatedAt || 0).getTime();
        const bTime = new Date(pb?.soldAt || pb?.stats?.soldAt || pb?.updatedAt || 0).getTime();
        return bTime - aTime;
    });
};
