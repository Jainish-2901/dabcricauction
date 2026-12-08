export const normalizeCity = (city?: string): string => String(city || '').trim().toLowerCase();

export const getPlayerCity = (player: any): string => {
    if (!player) return '';
    return String(player.city || player.stats?.city || '').trim();
};

export const getTeamCityCount = (team: any, players: any[] = [], targetCity = ''): number => {
    const normTarget = normalizeCity(targetCity);
    if (!normTarget || !team) return 0;
    const teamId = String(team._id || team.id || '');
    if (!teamId) return 0;

    const teamPlayers = (Array.isArray(players) ? players : []).filter(p => {
        const pTeamId = String(p.soldToTeamId || p.teamId || '');
        if (pTeamId !== teamId) return false;
        return p.status === 'sold' || Boolean(p.isCaptain) || String(p._id || '').startsWith('pl_cap_') || String(p._id || '').startsWith('owner_cap_');
    });

    let count = teamPlayers.filter(p => normalizeCity(getPlayerCity(p)) === normTarget).length;

    const hasCaptainInPlayers = teamPlayers.some(
        p => Boolean(p.isCaptain) || String(p._id || '').startsWith('pl_cap_') || String(p._id || '').startsWith('owner_cap_')
    );
    if (team.isOwnerCaptain && !hasCaptainInPlayers) {
        const capCity = normalizeCity(team.captainCity || team.city || '');
        if (capCity && capCity === normTarget) {
            count += 1;
        }
    }
    return count;
};

export const checkTeamCityLock = ({
    team,
    players = [],
    player,
    tournament
}: {
    team: any;
    players?: any[];
    player: any;
    tournament: any;
}) => {
    const limit = Number(tournament?.maxPlayersPerCity) || 0;
    const cityLabel = getPlayerCity(player);
    if (limit <= 0 || !cityLabel || !team) {
        return { locked: false, count: 0, limit, city: cityLabel };
    }
    const count = getTeamCityCount(team, players, cityLabel);
    return {
        locked: count >= limit,
        count,
        limit,
        city: cityLabel
    };
};
