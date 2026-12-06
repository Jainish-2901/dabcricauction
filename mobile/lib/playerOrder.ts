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

export const sortSlotPlayers = <T extends Record<string, any>>(list: T[] = []): T[] => {
    return [...(list || [])].sort((a, b) => {
        const aOrd = typeof a?.stats?.slotOrder === 'number' ? a.stats.slotOrder : Number.MAX_SAFE_INTEGER;
        const bOrd = typeof b?.stats?.slotOrder === 'number' ? b.stats.slotOrder : Number.MAX_SAFE_INTEGER;
        if (aOrd !== bOrd) return aOrd - bOrd;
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
