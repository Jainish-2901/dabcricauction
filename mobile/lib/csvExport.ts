import { Alert, Linking, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { getApiUrl } from './api';
import { toast } from './toast';
import { parseSmartBasePrice } from './currency';
import { sortSoldPlayersChronologically, sortSlotPlayers } from './playerOrder';

const csvCell = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;

export const buildPlayersCSV = (teams: any[], players: any[]): string => {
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
        'Mobile',
        'Age',
        'City',
        'CricHeroesURL',
        'Matches',
        'Runs',
        'Wickets',
        'Economy'
    ];

    const mergedPlayers = [...(players || [])];
    (teams || []).forEach(t => {
        const tId = t._id || t.id;
        const hasCap = mergedPlayers.some(p => (p.isCaptain || String(p._id || '').startsWith('pl_cap_')) && (p.soldToTeamId === tId || p.teamId === tId));
        if (t.isOwnerCaptain && !hasCap) {
            const capPrice = Number(t.captainPrice || 0);
            mergedPlayers.push({
                _id: `owner_cap_${tId}`,
                name: t.captainName || `${t.name} Captain`,
                category: 'All-Rounder',
                battingStyle: 'Right Handed',
                bowlingStyle: 'Right-arm Medium',
                basePrice: capPrice,
                soldPrice: capPrice,
                currentBid: capPrice,
                soldToTeamId: tId,
                status: 'sold',
                isCaptain: true,
                age: 28,
                city: '',
                cricHeroesProfileUrl: '',
                stats: {}
            });
        }
    });

    const rows = mergedPlayers.map(p => {
        const team = (teams || []).find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId);
        return [
            csvCell(p.name),
            csvCell(p.category),
            csvCell(p.battingStyle),
            csvCell(p.bowlingStyle),
            p.basePrice || 0,
            csvCell(team ? team.name : (p.soldToTeamName || '')),
            p.soldPrice || (p.status === 'sold' ? p.currentBid : 0) || 0,
            p.status || 'pending',
            p.isCaptain ? 'Yes' : 'No',
            csvCell(p.mobile || ''),
            p.age || '',
            csvCell(p.city || p.stats?.city || ''),
            csvCell(p.cricHeroesProfileUrl || ''),
            p.stats?.matches || 0,
            p.stats?.runs || 0,
            p.stats?.wickets || 0,
            csvCell(p.stats?.economy || '')
        ];
    });

    return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
};

export const buildSummaryCSV = (tournament: any, teams: any[], players: any[]): string => {
    const isKtoL = tournament?.budgetScale === 'K_TO_L';
    const largeUnit = isKtoL ? 'L' : 'Cr';
    const smallUnit = isKtoL ? 'K' : 'L';

    let csv = `Tournament Auction Summary - ${tournament?.name || 'Tournament'} [Scale: ${isKtoL ? 'K to L (Club)' : 'L to Cr (Standard)'}]\n`;
    csv += `Export Date: ${new Date().toLocaleDateString()}\n\n`;

    csv += `TEAM ROSTER & PURSE OVERVIEW\n`;
    csv += `Team Name,Short Code,Captain Name,Budget (${largeUnit}),Spent (${largeUnit}),Remaining Purse (${largeUnit}),Owner Captain Status,Squad Size\n`;
    (teams || []).forEach(t => {
        const remaining = Math.max(0, (Number(t.budget) || 0) - (Number(t.spent) || 0)).toFixed(2);
        const capName = t.captainName || (t.isOwnerCaptain ? 'Captain' : '-');
        const tPlayers = (players || []).filter(
            p => (p.soldToTeamId === t._id || p.soldToTeamId === t.id) && !p.isCaptain && !String(p._id || '').startsWith('pl_cap_')
        );
        const totalSquad = tPlayers.length + (t.isOwnerCaptain ? 1 : 0);
        csv += `${csvCell(t.name)},${csvCell(t.shortName)},${csvCell(capName)},${t.budget || 100},${t.spent || 0},${remaining},${csvCell(t.isOwnerCaptain ? `Yes - Retained (Rs.${t.captainPrice || 0}${smallUnit})` : 'No')},${totalSquad}\n`;
    });
    csv += `\n`;

    csv += `SOLD PLAYERS BREAKDOWN\n`;
    csv += `Player Name,Role,Mobile,City,Matches,Runs,Wickets,Economy,Team Purchased By,Sold Price (${smallUnit}),Base Price (${smallUnit})\n`;
    sortSoldPlayersChronologically((players || []).filter(p => p.status === 'sold')).forEach(p => {
        const team = (teams || []).find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId);
        csv += `${csvCell(p.name)},${csvCell(p.category)},${csvCell(p.mobile || '')},${csvCell(p.city || p.stats?.city || '')},${p.stats?.matches || 0},${p.stats?.runs || 0},${p.stats?.wickets || 0},${csvCell(p.stats?.economy || '')},${csvCell(team?.name || p.soldToTeamName || 'Sold')},${p.soldPrice || p.currentBid || 0},${p.basePrice || 0}\n`;
    });
    csv += `\n`;

    csv += `UNSOLD PLAYERS POOL\n`;
    csv += `Player Name,Role,Mobile,City,Matches,Runs,Wickets,Economy,Base Price (${smallUnit})\n`;
    (players || []).filter(p => p.status === 'unsold').forEach(p => {
        csv += `${csvCell(p.name)},${csvCell(p.category)},${csvCell(p.mobile || '')},${csvCell(p.city || p.stats?.city || '')},${p.stats?.matches || 0},${p.stats?.runs || 0},${p.stats?.wickets || 0},${csvCell(p.stats?.economy || '')},${p.basePrice || 0}\n`;
    });

    return csv;
};

export const buildTeamsCSV = (tournament: any, teams: any[], players: any[]): string => {
    const isKtoL = tournament?.budgetScale === 'K_TO_L';
    const largeUnit = isKtoL ? 'L' : 'Cr';
    const headers = ['TeamName', 'ShortCode', 'CaptainName', `Budget (${largeUnit})`, `Spent (${largeUnit})`, `Remaining (${largeUnit})`, 'OwnerCaptainRetained', 'SquadSize'];
    const rows = (teams || []).map(t => {
        const remaining = Math.max(0, (Number(t.budget) || 0) - (Number(t.spent) || 0)).toFixed(2);
        const capName = t.captainName || (t.isOwnerCaptain ? 'Captain' : '-');
        const tPlayers = (players || []).filter(p => (p.soldToTeamId === t._id || p.soldToTeamId === t.id) && p.status === 'sold' && !p.isCaptain);
        const totalSquad = tPlayers.length + (t.isOwnerCaptain ? 1 : 0);
        return [csvCell(t.name), csvCell(t.shortName || ''), csvCell(capName), Number(t.budget || 100).toFixed(2), Number(t.spent || 0).toFixed(2), remaining, t.isOwnerCaptain ? 'Yes' : 'No', totalSquad];
    });
    return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
};

export const buildSlotsCSV = (slots: any[], players: any[]): string => {
    const headers = ['Order', 'SlotName', 'TargetRole', 'BasePrice', 'AssignedPlayersCount', 'PlayerNames'];
    const rows = (slots || []).map((s, idx) => {
        const sp = sortSlotPlayers((players || []).filter(p => p.slotId === s._id || p.slotId === s.id));
        return [s.order ?? idx + 1, csvCell(s.name), csvCell(s.role || 'Batsman'), Number(s.basePrice || 0), sp.length, csvCell(sp.map(p => p.name).join('; '))];
    });
    return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
};

export const SLOTS_TEMPLATE_CSV =
    'SlotName,PlayerName,BasePrice,Category,City,Age,BattingStyle,BowlingStyle,Matches,Runs,Wickets,Economy,Mobile,CricHeroesURL\n' +
    'Marquee Batsmen Tier 1,Virat Kohli,5 L,Batsman,Delhi,35,Right Handed,Right-arm Medium,250,8500,4,6.20,,https://cricheroes.in/player/1';

export const buildSlotsAssignmentTemplateCSV = (slots: any[], players: any[]): string => {
    const headers = [
        'SlotName', 'PlayerName', 'BasePrice', 'Category', 'City', 'Age',
        'BattingStyle', 'BowlingStyle', 'Matches', 'Runs', 'Wickets', 'Economy', 'Mobile', 'CricHeroesURL'
    ];
    const unassigned = (players || []).filter(p => !p.isCaptain && p.status !== 'sold' && !p.slotId);
    if (!unassigned.length) return SLOTS_TEMPLATE_CSV;

    const rows = unassigned.map(p => {
        const s = (slots || []).find(sl => sl._id === p.slotId);
        return [
            csvCell(s ? s.name : ''),
            csvCell(p.name),
            p.basePrice ? p.basePrice : '',
            csvCell(p.category || 'All-Rounder'),
            csvCell(p.city || p.stats?.city || ''),
            p.age || '',
            csvCell(p.battingStyle || 'Right Handed'),
            csvCell(p.bowlingStyle || 'Right-arm Fast'),
            p.stats?.matches || 0,
            p.stats?.runs || 0,
            p.stats?.wickets || 0,
            csvCell(p.stats?.economy || ''),
            csvCell(p.mobile || ''),
            csvCell(p.cricHeroesProfileUrl || '')
        ];
    });
    return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
};

export const parseSlotImportCSV = (rawText: string, budgetScale: 'K_TO_L' | 'L_TO_CR' = 'L_TO_CR') => {
    const cleanRaw = String(rawText || '').replace(/^\uFEFF/, '');
    const lines = cleanRaw.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length <= 1) return { mode: 'empty', slots: [] as any[], players: [] as any[] };
    const first = lines[0];
    const delim = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
    const parseLine = (line: string) => {
        const res: string[] = [];
        let inQ = false;
        let cur = '';
        for (let i = 0; i < line.length; i++) {
            const c = line[i];
            if (c === '"') {
                if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
                else inQ = !inQ;
            } else if (c === delim && !inQ) { res.push(cur.trim()); cur = ''; }
            else cur += c;
        }
        res.push(cur.trim());
        return res;
    };
    const headers = parseLine(first).map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const idxSlotName = headers.findIndex(h => h === 'slotname' || h === 'slot' || h === 'setname' || h === 'set');
    const idxPlayerName = headers.findIndex(h => h === 'name' || h === 'playername' || h === 'player' || h === 'fullname');
    const idxCat = headers.findIndex(h => h.includes('cat') || h.includes('role'));
    const idxBat = headers.findIndex(h => h.includes('bat'));
    const idxBowl = headers.findIndex(h => h.includes('bowl'));
    const idxPrice = headers.findIndex(h => h.includes('base') || h.includes('price'));
    const idxUnit = headers.findIndex(h => h === 'unit' || h === 'priceunit' || h === 'basepriceunit');
    const idxAge = headers.findIndex(h => h.includes('age'));
    const idxCity = headers.findIndex(h => h.includes('city') || h.includes('town') || h.includes('village'));
    const idxMobile = headers.findIndex(h => h.includes('mobile') || h.includes('phone'));
    const idxUrl = headers.findIndex(h => h.includes('crich') || h.includes('url'));
    const idxMatches = headers.findIndex(h => h.includes('match'));
    const idxRuns = headers.findIndex(h => h.includes('run'));
    const idxWickets = headers.findIndex(h => h.includes('wick') || h.includes('wkt'));
    const idxEcon = headers.findIndex(h => h.includes('econ'));
    const idxOrder = headers.findIndex(h => h.includes('order'));

    const normalizeRole = (r: string) => {
        const v = String(r || '').toLowerCase();
        if (v.includes('wicket') || v.includes('wk') || v.includes('keeper')) return 'Wicket Keeper';
        if (v.includes('bowl')) return 'Bowler';
        if (v.includes('all')) return 'All-Rounder';
        return 'Batsman';
    };

    if (idxSlotName !== -1 && idxPlayerName === -1) {
        const slots: any[] = [];
        for (let i = 1; i < lines.length; i++) {
            const cols = parseLine(lines[i]);
            const name = (cols[idxSlotName] || '').trim();
            if (!name) continue;
            const rawPrice = idxPrice !== -1 ? cols[idxPrice] : cols[3] || cols[2];
            const basePrice = Number(String(rawPrice ?? '').replace(/[^0-9.]/g, '')) || 20;
            const order = idxOrder !== -1 && cols[idxOrder] ? Number(cols[idxOrder]) : i;
            slots.push({
                name,
                role: normalizeRole(idxCat !== -1 ? cols[idxCat] : cols[2] || ''),
                basePrice,
                order: Number.isFinite(order) ? order : i
            });
        }
        return { mode: 'slots', slots, players: [] };
    }

    const players: any[] = [];
    for (let i = 1; i < lines.length; i++) {
        const cols = parseLine(lines[i]);
        if (!cols.length || !cols.some(Boolean)) continue;
        const pName = (idxPlayerName !== -1 ? cols[idxPlayerName] : cols[0] || '').trim();
        if (!pName) continue;
        const rawPrice = idxPrice !== -1 ? cols[idxPrice] : '';
        const explicitUnit = idxUnit !== -1 ? (cols[idxUnit] || '') : '';
        const parsedDynamicPrice = parseSmartBasePrice(rawPrice, budgetScale, explicitUnit);
        players.push({
            slotName: idxSlotName !== -1 ? (cols[idxSlotName] || '').trim() : '',
            name: pName,
            category: normalizeRole(idxCat !== -1 ? cols[idxCat] : ''),
            battingStyle: (idxBat !== -1 ? cols[idxBat] : '') || 'Right Handed',
            bowlingStyle: (idxBowl !== -1 ? cols[idxBowl] : '') || 'Right-arm Fast',
            basePrice: parsedDynamicPrice,
            age: idxAge !== -1 && cols[idxAge] ? Number(cols[idxAge]) : undefined,
            city: idxCity !== -1 ? (cols[idxCity] || '').trim() : '',
            mobile: idxMobile !== -1 ? (cols[idxMobile] || '').trim() : '',
            cricHeroesProfileUrl: idxUrl !== -1 ? (cols[idxUrl] || '').trim() : '',
            stats: {
                matches: idxMatches !== -1 && cols[idxMatches] ? Number(cols[idxMatches]) || 0 : 0,
                runs: idxRuns !== -1 && cols[idxRuns] ? Number(cols[idxRuns]) || 0 : 0,
                wickets: idxWickets !== -1 && cols[idxWickets] ? Number(cols[idxWickets]) || 0 : 0,
                economy: idxEcon !== -1 ? (cols[idxEcon] || '').trim() : '',
                city: idxCity !== -1 ? (cols[idxCity] || '').trim() : ''
            }
        });
    }
    return { mode: 'players', slots: [], players };
};

export const handleExportCSVAction = async ({
    type,
    tournament,
    teams,
    players,
    slots = []
}: {
    type: 'players' | 'summary' | 'teams' | 'slots';
    tournament: any;
    teams: any[];
    players: any[];
    slots?: any[];
}) => {
    if (!tournament?._id) {
        toast.warning('Select Tournament', 'Please select a tournament first.');
        return;
    }

    const csvEndpointMap: Record<string, string> = {
        players: `/api/tournaments/${tournament._id}/export-players-csv`,
        summary: `/api/tournaments/${tournament._id}/export-teams-summary-csv`,
        teams: `/api/tournaments/${tournament._id}/export-teams-csv`,
        slots: `/api/tournaments/${tournament._id}/export-slots-csv`
    };
    const excelEndpointMap: Record<string, string> = {
        players: `/api/tournaments/${tournament._id}/export-players-excel`,
        summary: `/api/tournaments/${tournament._id}/export-summary-excel`,
        teams: `/api/tournaments/${tournament._id}/export-teams-excel`,
        slots: `/api/tournaments/${tournament._id}/export-slots-excel`
    };
    const pdfEndpointMap: Record<string, string> = {
        players: `/api/tournaments/${tournament._id}/export-players-pdf`,
        summary: `/api/tournaments/${tournament._id}/export-summary-pdf`,
        teams: `/api/tournaments/${tournament._id}/export-teams-pdf`,
        slots: `/api/tournaments/${tournament._id}/export-slots-pdf`
    };

    const apiBase = getApiUrl();
    const excelUrl = apiBase ? `${apiBase}${excelEndpointMap[type]}` : '';
    const pdfUrl = apiBase ? `${apiBase}${pdfEndpointMap[type]}` : '';
    const csvUrl = apiBase ? `${apiBase}${csvEndpointMap[type]}` : '';

    const titleMap: Record<string, string> = {
        players: `${tournament.name || 'Tournament'} - Players Report`,
        summary: `${tournament.name || 'Tournament'} - Auction Summary`,
        teams: `${tournament.name || 'Tournament'} - Teams Report`,
        slots: `${tournament.name || 'Tournament'} - Slots Report`
    };
    const title = titleMap[type] || 'Export Report';

    const csvText = type === 'players'
        ? buildPlayersCSV(teams, players)
        : type === 'teams'
            ? buildTeamsCSV(tournament, teams, players)
            : type === 'slots'
                ? buildSlotsCSV(slots, players)
                : buildSummaryCSV(tournament, teams, players);

    const actions: any[] = [];

    if (excelUrl) {
        actions.push({
            text: 'Excel (.xlsx Multi-Tab)',
            onPress: async () => {
                try {
                    await Linking.openURL(excelUrl);
                    toast.success('Excel Download Started', 'Multi-tab formatted .xlsx downloading in browser.');
                } catch {
                    toast.error('Download Error', 'Could not open Excel download URL.');
                }
            }
        });
    }

    if (pdfUrl) {
        actions.push({
            text: 'PDF (.pdf Formatted)',
            onPress: async () => {
                try {
                    await Linking.openURL(pdfUrl);
                    toast.success('PDF Download Started', 'Formatted .pdf downloading in browser.');
                } catch {
                    toast.error('Download Error', 'Could not open PDF download URL.');
                }
            }
        });
    }

    if (csvUrl) {
        actions.push({
            text: 'Download CSV (.csv)',
            onPress: async () => {
                try {
                    await Linking.openURL(csvUrl);
                    toast.success('CSV Download Started', 'Check your browser downloads for the .csv file.');
                } catch {
                    Share.share({ title, message: csvText }).catch(() => { });
                }
            }
        });
    }

    actions.push({
        text: 'Share / Copy CSV',
        onPress: async () => {
            try {
                await Clipboard.setStringAsync(csvText);
                toast.success('CSV Copied', `${title} CSV copied to clipboard!`);
            } catch {
                Share.share({ title, message: csvText }).catch(() => {
                    toast.error('Export Error', 'Could not share or copy CSV.');
                });
            }
        }
    });

    actions.push({ text: 'Cancel', style: 'cancel' });

    Alert.alert(
        title,
        'Choose export format (Multi-Tab Excel, Formatted PDF, or CSV):',
        actions
    );
};

