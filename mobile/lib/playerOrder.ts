/**
 * Sorts a team's or tournament's sold players in exact chronological sell order
 * (matching both live auction sells and direct sells).
 */
export const sortSoldPlayersChronologically = <T extends Record<string, any>>(
    list: T[] = [],
    team: Record<string, any> | null = null
): T[] => {
    const orderMap = new Map<string, number>();
    if (team && Array.isArray(team.players)) {
        team.players.forEach((idOrObj: any, idx: number) => {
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
        if (aInMap && bInMap) return (orderMap.get(aId) ?? 0) - (orderMap.get(bId) ?? 0);
        if (aInMap) return -1;
        if (bInMap) return 1;

        const aUpd = a?.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const bUpd = b?.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return aUpd - bUpd;
    });
};

/**
 * Sorts unsold players in exact chronological order they became unsold
 * (oldest unsold first, newly unsold appended to the end).
 */
export const sortUnsoldPlayersChronologically = <T extends Record<string, any>>(list: T[] = []): T[] => {
    return [...(list || [])].sort((a, b) => {
        const aUnsold = a?.unsoldAt || a?.stats?.unsoldAt;
        const bUnsold = b?.unsoldAt || b?.stats?.unsoldAt;
        const aTime = aUnsold ? new Date(aUnsold).getTime() : 0;
        const bTime = bUnsold ? new Date(bUnsold).getTime() : 0;
        if (aTime && bTime && aTime !== bTime) return aTime - bTime;
        if (aTime && !bTime) return -1;
        if (!aTime && bTime) return 1;

        const aUpd = a?.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const bUpd = b?.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return aUpd - bUpd;
    });
};

export const sortSlotPlayers = <T extends Record<string, any>>(list: T[] = []): T[] => {
    return [...(list || [])].sort((a, b) => {
        const aOrd = typeof a?.stats?.slotOrder === 'number' ? a.stats.slotOrder : Number.MAX_SAFE_INTEGER;
        const bOrd = typeof b?.stats?.slotOrder === 'number' ? b.stats.slotOrder : Number.MAX_SAFE_INTEGER;
        if (aOrd !== bOrd) return aOrd - bOrd;
        return 0;
    });
};

export const sortPlayersPool = <T extends Record<string, any>>(
    list: T[] = [],
    sortBy: 'default' | 'name_asc' | 'name_desc' | 'city_asc' | 'city_desc' = 'default'
): T[] => {
    const arr = [...(list || [])];
    if (!sortBy || sortBy === 'default') return arr;
    const cmpText = (a: any, b: any) => String(a || '').trim().localeCompare(String(b || '').trim(), undefined, { sensitivity: 'base' });
    return arr.sort((a, b) => {
        if (sortBy === 'name_asc') return cmpText(a?.name, b?.name);
        if (sortBy === 'name_desc') return cmpText(b?.name, a?.name);
        const cityA = String(a?.city || a?.stats?.city || '').trim();
        const cityB = String(b?.city || b?.stats?.city || '').trim();
        if (sortBy === 'city_asc' || sortBy === 'city_desc') {
            if (!cityA && !cityB) return cmpText(a?.name, b?.name);
            if (!cityA) return 1;
            if (!cityB) return -1;
            const cityDiff = sortBy === 'city_asc' ? cmpText(cityA, cityB) : cmpText(cityB, cityA);
            return cityDiff !== 0 ? cityDiff : cmpText(a?.name, b?.name);
        }
        return 0;
    });
};

export const sortLogNewestFirst = <T extends Record<string, any>>(list: T[] = []): T[] => {
    return [...(list || [])].sort((a, b) => {
        const pa = a?.player || a;
        const pb = b?.player || b;
        const aTime = new Date(pa?.soldAt || pa?.stats?.soldAt || pa?.updatedAt || 0).getTime();
        const bTime = new Date(pb?.soldAt || pb?.stats?.soldAt || pb?.updatedAt || 0).getTime();
        return bTime - aTime;
    });
};
