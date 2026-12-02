/**
 * Builds rich, formatted share messages containing tournament details + URL
 * for Public Spectator Portal and Player Registration Form links.
 */
export const buildPublicAuctionShareMessage = (tournament: any, url: string): string => {
    const name = tournament?.name || 'Cricket Auction';
    const parts = [
        `🏏 *${name}* — Live Cricket Auction`,
        `📺 Watch live bidding, team purses, squads & sold/unsold players in real time!`
    ];
    const meta: string[] = [];
    if (tournament?.startDate) meta.push(`📅 Date: ${tournament.startDate}`);
    if (tournament?.time) meta.push(`⏰ Time: ${tournament.time}`);
    if (meta.length) parts.push(meta.join(' | '));

    const details: string[] = [];
    if (tournament?.squadSizeLimit) details.push(`👥 Squad Limit: ${tournament.squadSizeLimit} Players/Team`);
    if (tournament?.auctionType) details.push(`⚡ Mode: ${String(tournament.auctionType).replace(/_/g, ' ')}`);
    if (details.length) parts.push(details.join(' | '));

    parts.push(`\n🔗 Live Spectator Portal:\n${url}`);
    return parts.join('\n');
};

export const buildPlayerRegShareMessage = (tournament: any, url: string): string => {
    const name = tournament?.name || 'Cricket Auction';
    const parts = [
        `📝 *${name}* — Player Registration Form`,
        `🏏 Players can submit their profile & cricket stats directly for the upcoming auction!`
    ];
    const meta: string[] = [];
    if (tournament?.startDate) meta.push(`📅 Auction Date: ${tournament.startDate}`);
    if (tournament?.time) meta.push(`⏰ Time: ${tournament.time}`);
    if (meta.length) parts.push(meta.join(' | '));

    if (tournament?.squadSizeLimit) parts.push(`👥 Squad Limit: ${tournament.squadSizeLimit} Players/Team`);
    parts.push(`\n🔗 Register Here:\n${url}`);
    return parts.join('\n');
};
