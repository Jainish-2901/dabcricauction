const ExcelJS = require('exceljs');
const { jsPDF } = require('jspdf');
const autoTableModule = require('jspdf-autotable');
const autoTable = autoTableModule.default || autoTableModule;
const db = require('./dbService');

const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

const getScaleInfo = (tournament) => {
    const isKtoL = tournament?.budgetScale === 'K_TO_L';
    return {
        isKtoL,
        largeUnit: isKtoL ? 'L' : 'Cr',
        smallUnit: isKtoL ? 'K' : 'L',
        scaleLabel: isKtoL ? 'K to L (Club)' : 'L to Cr (Standard)'
    };
};

// Format small-unit amount cleanly with automatic conversion (e.g. 500 K -> "5 L", 150 L -> "1.5 Cr")
const formatSmallPrice = (val, isKtoL) => {
    const num = Number(val) || 0;
    const smallUnit = isKtoL ? 'K' : 'L';
    const largeUnit = isKtoL ? 'L' : 'Cr';
    if (num >= 100) {
        return `${Number((num / 100).toFixed(2))} ${largeUnit}`;
    }
    return `${Number(num.toFixed(2))} ${smallUnit}`;
};

// Format small-unit total showing both large and small units when >= 100 (e.g. "5 L (500 K)")
const formatTotalSmall = (val, isKtoL) => {
    const num = Number(val) || 0;
    const smallUnit = isKtoL ? 'K' : 'L';
    const largeUnit = isKtoL ? 'L' : 'Cr';
    if (num >= 100) {
        return `${Number((num / 100).toFixed(2))} ${largeUnit} (${Number(num.toFixed(2))} ${smallUnit})`;
    }
    return `${Number(num.toFixed(2))} ${smallUnit}`;
};

const formatLargePrice = (val, isKtoL) => {
    const num = Number(val) || 0;
    const largeUnit = isKtoL ? 'L' : 'Cr';
    return `${Number(num.toFixed(2))} ${largeUnit}`;
};

const formatDateStr = (dt) => {
    if (!dt) return new Date().toLocaleDateString();
    try {
        return new Date(dt).toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch {
        return String(dt);
    }
};

const sanitizeSheetName = (rawName, usedSet) => {
    let base = String(rawName || 'Sheet')
        .replace(/[\\/*?:[\]]/g, '')
        .trim() || 'Sheet';
    if (base.length > 31) base = base.slice(0, 31).trim();
    let candidate = base;
    let idx = 2;
    while (usedSet.has(candidate.toLowerCase())) {
        const suffix = ` (${idx})`;
        candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
        idx++;
    }
    usedSet.add(candidate.toLowerCase());
    return candidate;
};

const styleBanner = (sheet, title, subtitle, colCount, bgArgb = 'FF0F172A') => {
    const lastCol = Math.max(1, colCount);
    sheet.mergeCells(1, 1, 1, lastCol);
    const titleCell = sheet.getCell(1, 1);
    titleCell.value = title;
    titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    sheet.getRow(1).height = 28;

    sheet.mergeCells(2, 1, 2, lastCol);
    const subCell = sheet.getCell(2, 1);
    subCell.value = subtitle;
    subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    sheet.getRow(2).height = 20;
};

const addStyledTable = (sheet, startRow, headers, rows, headerArgb = 'FF1E40AF', footerRows = []) => {
    const headerRow = sheet.getRow(startRow);
    headers.forEach((h, idx) => {
        const cell = headerRow.getCell(idx + 1);
        cell.value = h;
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: headerArgb } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'medium', color: { argb: 'FF94A3B8' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
        };
    });
    headerRow.height = 24;

    rows.forEach((rowVals, rIdx) => {
        const row = sheet.getRow(startRow + 1 + rIdx);
        const isEven = rIdx % 2 === 1;
        rowVals.forEach((val, cIdx) => {
            const cell = row.getCell(cIdx + 1);
            cell.value = val ?? '';
            cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
            cell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: isEven ? 'FFF8FAFC' : 'FFFFFFFF' }
            };
            cell.alignment = {
                vertical: 'middle',
                horizontal: typeof val === 'number' ? 'right' : 'left',
                wrapText: true
            };
            cell.border = {
                top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
            };
        });
        row.height = 20;
    });

    // Styled footer / summary rows (totals, purse deductions, remaining balance)
    footerRows.forEach((fRow, fIdx) => {
        const row = sheet.getRow(startRow + 1 + rows.length + fIdx);
        const vals = Array.isArray(fRow) ? fRow : fRow.values;
        const bgArgb = fRow.bgArgb || 'FFEFF6FF';
        const textArgb = fRow.textArgb || 'FF0F172A';
        vals.forEach((val, cIdx) => {
            const cell = row.getCell(cIdx + 1);
            cell.value = val ?? '';
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: textArgb } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
            cell.alignment = {
                vertical: 'middle',
                horizontal: typeof val === 'number' ? 'right' : 'left',
                wrapText: true
            };
            cell.border = {
                top: { style: fIdx === 0 ? 'medium' : 'thin', color: { argb: 'FF94A3B8' } },
                left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
                bottom: { style: fIdx === footerRows.length - 1 ? 'medium' : 'thin', color: { argb: 'FF94A3B8' } },
                right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
            };
        });
        row.height = 22;
    });

    // Auto-fit column widths
    const allRows = [...rows, ...footerRows.map(f => (Array.isArray(f) ? f : f.values))];
    headers.forEach((h, cIdx) => {
        let maxLen = String(h || '').length;
        allRows.forEach((r) => {
            const cellLen = String(r[cIdx] ?? '').length;
            if (cellLen > maxLen) maxLen = cellLen;
        });
        const col = sheet.getColumn(cIdx + 1);
        const target = Math.min(Math.max(maxLen + 4, 11), 38);
        if (!col.width || col.width < target) col.width = target;
    });

    return startRow + 1 + rows.length + footerRows.length;
};

const loadTournamentBundle = async (tournamentId) => {
    const [tournament, teams, players, credentialsData, slots] = await Promise.all([
        db.getTournamentById(tournamentId),
        db.getTeamsByTournament(tournamentId),
        db.getPlayersByTournament(tournamentId),
        db.getTournamentCredentials(tournamentId).catch(() => ({ credentials: [] })),
        db.getSlotsByTournament(tournamentId).catch(() => [])
    ]);

    if (!tournament) {
        throw new Error('Tournament not found');
    }

    const credentials = Array.isArray(credentialsData)
        ? credentialsData
        : (Array.isArray(credentialsData?.credentials) ? credentialsData.credentials : []);

    const rawPlayers = players || [];
    const allPlayers = [...rawPlayers];
    (teams || []).forEach(t => {
        const tId = t._id || t.id;
        const hasCap = allPlayers.some(p => (p.isCaptain || String(p._id || '').startsWith('pl_cap_')) && (p.soldToTeamId === tId || p.teamId === tId));
        if (t.isOwnerCaptain && !hasCap) {
            const { ownerCred, captainName, city } = getTeamOwnerAndCaptainInfo(t, credentials, rawPlayers);
            const capPrice = Number(t.captainPrice ?? ownerCred?.captainPrice ?? 0);
            allPlayers.push({
                _id: `owner_cap_${tId}`,
                tournamentId,
                name: captainName && captainName !== '-' ? captainName : `${t.name} Captain`,
                category: ownerCred?.category || 'All-Rounder',
                battingStyle: ownerCred?.battingStyle || 'Right Handed',
                bowlingStyle: ownerCred?.bowlingStyle || 'Right-arm Medium',
                basePrice: capPrice,
                soldPrice: capPrice,
                currentBid: capPrice,
                status: 'sold',
                isCaptain: true,
                soldToTeamId: tId,
                soldToTeamName: t.name,
                age: ownerCred?.age || 28,
                city: city && city !== '-' ? city : '',
                cricHeroesProfileUrl: ownerCred?.cricHeroesProfileUrl || '',
                stats: ownerCred?.stats || { matches: 0, runs: 0, wickets: 0, economy: '' }
            });
        }
    });

    const organizer = tournament.organizer || tournament.adminName || tournament.createdByName || 'Tournament Admin';
    return { tournament, teams: teams || [], players: allPlayers, credentials, slots: slots || [], organizer };
};

const getTeamOwnerAndCaptainInfo = (team, credentials = [], players = []) => {
    const tId = team._id || team.id;
    const credList = Array.isArray(credentials) ? credentials : [];
    const ownerCred = credList.find(c => c.role === 'team_owner' && ((c.teamId?._id || c.teamId) === tId));
    const capPlayer = players.find(p => p.isCaptain && (p.soldToTeamId === tId || p._id === `pl_cap_${tId}`));
    const ownerName = ownerCred?.name || ownerCred?.username || team.ownerName || '-';
    const captainName = team.captainName || ownerCred?.captainName || capPlayer?.name || (team.isOwnerCaptain ? ownerName : '-');
    const city = capPlayer?.city || capPlayer?.stats?.city || ownerCred?.city || ownerCred?.stats?.city || '-';
    return { ownerCred, capPlayer, ownerName, captainName, city };
};

const sortSoldPlayersChronologically = (list, team = null) => {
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

const sortSlotPlayers = (list = []) => {
    return [...(list || [])].sort((a, b) => {
        const aOrd = typeof a?.stats?.slotOrder === 'number' ? a.stats.slotOrder : Number.MAX_SAFE_INTEGER;
        const bOrd = typeof b?.stats?.slotOrder === 'number' ? b.stats.slotOrder : Number.MAX_SAFE_INTEGER;
        if (aOrd !== bOrd) return aOrd - bOrd;
        return 0;
    });
};

const getTeamSquadEntries = (team, credentials, players) => {
    const tId = team._id || team.id;
    const { ownerCred, capPlayer, captainName } = getTeamOwnerAndCaptainInfo(team, credentials, players);
    const entries = [];

    if (team.isOwnerCaptain) {
        const st = capPlayer?.stats || ownerCred?.stats || {};
        const capPrice = Number(team.captainPrice || capPlayer?.soldPrice || capPlayer?.basePrice || 0);
        entries.push({
            name: `${captainName} (C)`,
            category: capPlayer?.category || ownerCred?.category || 'All-Rounder',
            city: capPlayer?.city || capPlayer?.stats?.city || ownerCred?.city || '-',
            battingStyle: capPlayer?.battingStyle || ownerCred?.battingStyle || '-',
            bowlingStyle: capPlayer?.bowlingStyle || ownerCred?.bowlingStyle || '-',
            matches: Number(st.matches || 0),
            runs: Number(st.runs || 0),
            wickets: Number(st.wickets || 0),
            economy: st.economy || '-',
            basePrice: Number(capPlayer?.basePrice ?? capPrice),
            soldPrice: capPrice,
            type: 'RETAINED CAPTAIN'
        });
    }

    sortSoldPlayersChronologically(
        players.filter(p => (p.soldToTeamId === tId) && p.status === 'sold' && !p.isCaptain),
        team
    ).forEach(p => {
            entries.push({
                name: p.name || '',
                category: p.category || '',
                city: p.city || p.stats?.city || '-',
                battingStyle: p.battingStyle || '-',
                bowlingStyle: p.bowlingStyle || '-',
                matches: Number(p.stats?.matches || 0),
                runs: Number(p.stats?.runs || 0),
                wickets: Number(p.stats?.wickets || 0),
                economy: p.stats?.economy || '-',
                basePrice: Number(p.basePrice || 0),
                soldPrice: Number(p.soldPrice || p.currentBid || 0),
                type: 'AUCTION SOLD'
            });
        });

    return entries;
};

const playerRowForExcel = (p, teams, slots, isKtoL) => {
    const team = teams.find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId);
    const slot = slots.find(s => s._id === p.slotId || s.id === p.slotId);
    const soldPrice = p.soldPrice || (p.status === 'sold' ? (p.currentBid || p.basePrice || 0) : 0);
    return [
        p.name || '',
        p.category || '',
        p.city || p.stats?.city || '',
        p.age || '',
        p.battingStyle || '',
        p.bowlingStyle || '',
        Number(p.stats?.matches || 0),
        Number(p.stats?.runs || 0),
        Number(p.stats?.wickets || 0),
        p.stats?.economy || '',
        formatSmallPrice(p.basePrice || 0, isKtoL),
        soldPrice ? formatSmallPrice(soldPrice, isKtoL) : '-',
        team ? team.name : (p.soldToTeamName || ''),
        String(p.status || 'pending').toUpperCase(),
        slot ? slot.name : '',
        p.isCaptain ? 'Yes' : 'No',
        p.cricHeroesProfileUrl || ''
    ];
};

// ============================================================================
// 1. MULTI-TAB FORMATTED EXCEL EXPORTS (.xlsx)
// ============================================================================

const generateSummaryExcelBuffer = async (tournamentId) => {
    const { tournament, teams, players, credentials, organizer } = await loadTournamentBundle(tournamentId);
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'CricAuction';
    wb.created = new Date();
    const usedSheets = new Set();

    const soldPlayers = sortSoldPlayersChronologically(players.filter(p => p.status === 'sold'));
    const unsoldPlayers = players.filter(p => p.status === 'unsold');
    const pendingPlayers = players.filter(p => !p.status || p.status === 'pending');

    // TAB 1: Overview & Purse Management
    const overviewSheet = wb.addWorksheet(sanitizeSheetName('Overview & Purse', usedSheets), {
        views: [{ state: 'frozen', ySplit: 9 }]
    });
    styleBanner(
        overviewSheet,
        `${tournament.name || 'Tournament'} — Auction Summary & Purse Report`,
        `Date: ${formatDateStr(tournament.createdAt || tournament.date)}  |  Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`,
        10,
        'FF0F172A'
    );

    addStyledTable(overviewSheet, 4, ['Tournament Info', 'Details', 'Auction Config', 'Details', 'Pool Stats', 'Details'], [
        ['Tournament Name', tournament.name || '-', 'Organizer / Admin', organizer, 'Date / Created', formatDateStr(tournament.createdAt || tournament.date)],
        ['Budget Scale', scaleLabel, 'Default Team Purse', formatLargePrice(tournament.defaultTeamBudget || 100, isKtoL), 'Bid Increment', formatSmallPrice(tournament.bidIncrement || 1, isKtoL)],
        ['Total Teams', teams.length, 'Total Players', players.length, 'Sold / Unsold / Pending', `${soldPlayers.length} / ${unsoldPlayers.length} / ${pendingPlayers.length}`]
    ], 'FF334155');

    let totalPurseAll = 0;
    let totalSpentAll = 0;
    let totalRemainingAll = 0;

    const teamOverviewRows = teams.map((t, idx) => {
        const { ownerName, captainName, city } = getTeamOwnerAndCaptainInfo(t, credentials, players);
        const entries = getTeamSquadEntries(t, credentials, players);
        const budget = Number(t.budget || 100);
        const spent = Number(t.spent ?? (entries.reduce((s, e) => s + e.soldPrice, 0) / 100));
        const remaining = Math.max(0, budget - spent);
        totalPurseAll += budget;
        totalSpentAll += spent;
        totalRemainingAll += remaining;

        return [
            idx + 1,
            t.name || '',
            t.shortName || '',
            ownerName,
            captainName,
            city,
            formatLargePrice(budget, isKtoL),
            formatLargePrice(spent, isKtoL),
            formatLargePrice(remaining, isKtoL),
            `${entries.length}${tournament.maxPlayersPerTeam ? ` / ${tournament.maxPlayersPerTeam}` : ''}`
        ];
    });

    overviewSheet.getCell(8, 1).value = 'TEAM ROSTER & PURSE BALANCE OVERVIEW';
    overviewSheet.getCell(8, 1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E3A8A' } };
    addStyledTable(
        overviewSheet,
        9,
        ['#', 'Team Name', 'Short Code', 'Owner', 'Captain', 'City', 'Main Purse', 'Total Spent', 'Remaining Balance', 'Squad Size'],
        teamOverviewRows,
        'FF1E3A8A',
        [
            {
                values: ['', 'GRAND TOTAL', `${teams.length} Teams`, '', '', '', formatLargePrice(totalPurseAll, isKtoL), formatLargePrice(totalSpentAll, isKtoL), formatLargePrice(totalRemainingAll, isKtoL), `${soldPlayers.length} Sold`],
                bgArgb: 'FFDBEAFE',
                textArgb: 'FF1E3A8A'
            }
        ]
    );

    // TAB 2: Acquired Squad Master Table
    const acquiredSheet = wb.addWorksheet(sanitizeSheetName('Acquired Squad', usedSheets), {
        views: [{ state: 'frozen', ySplit: 4 }]
    });
    styleBanner(
        acquiredSheet,
        `${tournament.name} — Acquired Squad & Sold Prices`,
        `Retained Owner-Captains & Auction-Sold Players across ${teams.length} Teams`,
        13,
        'FF065F46'
    );
    const acquiredRows = [];
    let acqBaseTotal = 0;
    let acqSoldTotal = 0;
    teams.forEach((t) => {
        const entries = getTeamSquadEntries(t, credentials, players);
        entries.forEach((e) => {
            acqBaseTotal += e.basePrice;
            acqSoldTotal += e.soldPrice;
            acquiredRows.push([
                t.name,
                e.name,
                e.category,
                e.city,
                e.battingStyle,
                e.bowlingStyle,
                e.matches,
                e.runs,
                e.wickets,
                e.economy,
                formatSmallPrice(e.basePrice, isKtoL),
                formatSmallPrice(e.soldPrice, isKtoL),
                e.type
            ]);
        });
    });
    addStyledTable(
        acquiredSheet,
        4,
        ['Team', 'Player Name', 'Role', 'City', 'Batting', 'Bowling', 'Matches', 'Runs', 'Wickets', 'Economy', 'Base Price', 'Sold Price', 'Acquisition'],
        acquiredRows,
        'FF065F46',
        [
            {
                values: ['TOTAL ACQUIRED', `${acquiredRows.length} Players`, '', '', '', '', '', '', '', '', formatTotalSmall(acqBaseTotal, isKtoL), formatTotalSmall(acqSoldTotal, isKtoL), ''],
                bgArgb: 'FFD1FAE5',
                textArgb: 'FF065F46'
            }
        ]
    );

    // TAB 3..N: Separate Tab per Team (Squad with Base + Sold Price + Totals & Purse Deduction)
    teams.forEach((t, idx) => {
        const { ownerName, captainName } = getTeamOwnerAndCaptainInfo(t, credentials, players);
        const sheetName = sanitizeSheetName(`${idx + 1}. ${t.shortName || t.name || 'Team'}`, usedSheets);
        const tSheet = wb.addWorksheet(sheetName, { views: [{ state: 'frozen', ySplit: 9 }] });
        const entries = getTeamSquadEntries(t, credentials, players);
        const squadBaseSum = entries.reduce((s, e) => s + e.basePrice, 0);
        const squadSoldSum = entries.reduce((s, e) => s + e.soldPrice, 0);
        const budget = Number(t.budget || 100);
        const spent = Number(t.spent ?? (squadSoldSum / 100));
        const remaining = Math.max(0, budget - spent);

        styleBanner(
            tSheet,
            `${t.name} (${t.shortName || 'TEAM'}) — Squad & Balance Sheet`,
            `Owner: ${ownerName}  |  Captain: ${captainName}  |  Main Purse: ${formatLargePrice(budget, isKtoL)}  |  Deduction: ${formatLargePrice(spent, isKtoL)}  |  Remaining: ${formatLargePrice(remaining, isKtoL)}`,
            13,
            'FF1E3A8A'
        );

        addStyledTable(tSheet, 4, ['Purse Summary', 'Amount', 'Team Leadership', 'Details'], [
            ['Main Purse (Initial Budget)', formatLargePrice(budget, isKtoL), 'Owner', ownerName],
            ['Total Deduction (Spent)', formatLargePrice(spent, isKtoL), 'Captain', captainName],
            ['Remaining Purse Balance', formatLargePrice(remaining, isKtoL), 'Owner-Captain Retained', t.isOwnerCaptain ? `Yes (${formatSmallPrice(t.captainPrice || 0, isKtoL)})` : 'No']
        ], 'FF475569');

        const teamRows = entries.map((e, i) => [
            i + 1,
            e.name,
            e.category,
            e.city,
            e.battingStyle,
            e.bowlingStyle,
            e.matches,
            e.runs,
            e.wickets,
            e.economy,
            formatSmallPrice(e.basePrice, isKtoL),
            formatSmallPrice(e.soldPrice, isKtoL),
            e.type
        ]);

        tSheet.getCell(8, 1).value = `ACQUIRED SQUAD (${teamRows.length} PLAYERS) & PURSE DEDUCTION`;
        tSheet.getCell(8, 1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
        addStyledTable(
            tSheet,
            9,
            ['#', 'Player Name', 'Role', 'City', 'Batting', 'Bowling', 'Matches', 'Runs', 'Wickets', 'Economy', 'Base Price', 'Sold Price', 'Type'],
            teamRows,
            'FF1D4ED8',
            [
                {
                    values: ['', 'SQUAD TOTAL', `${teamRows.length} Players`, '', '', '', '', '', '', '', formatTotalSmall(squadBaseSum, isKtoL), formatTotalSmall(squadSoldSum, isKtoL), ''],
                    bgArgb: 'FFDBEAFE',
                    textArgb: 'FF1E3A8A'
                },
                {
                    values: ['', 'MAIN PURSE (INITIAL BUDGET)', '', '', '', '', '', '', '', '', '', formatLargePrice(budget, isKtoL), ''],
                    bgArgb: 'FFF1F5F9',
                    textArgb: 'FF0F172A'
                },
                {
                    values: ['', 'LESS: TOTAL DEDUCTION (SPENT)', '', '', '', '', '', '', '', '', '', `- ${formatLargePrice(spent, isKtoL)}`, ''],
                    bgArgb: 'FFFFE4E6',
                    textArgb: 'FF9F1239'
                },
                {
                    values: ['', 'REMAINING PURSE BALANCE', '', '', '', '', '', '', '', '', '', formatLargePrice(remaining, isKtoL), ''],
                    bgArgb: 'FFD1FAE5',
                    textArgb: 'FF065F46'
                }
            ]
        );
    });

    // TAB: Unsold Players
    const unsoldSheet = wb.addWorksheet(sanitizeSheetName(`Unsold (${unsoldPlayers.length})`, usedSheets), {
        views: [{ state: 'frozen', ySplit: 4 }]
    });
    styleBanner(unsoldSheet, `${tournament.name} — Unsold Players Pool`, `Total Unsold: ${unsoldPlayers.length}`, 12, 'FF9F1239');
    addStyledTable(
        unsoldSheet,
        4,
        ['#', 'Player Name', 'Role', 'City', 'Age', 'Batting', 'Bowling', 'Matches', 'Runs', 'Wickets', 'Economy', 'Base Price'],
        unsoldPlayers.map((p, i) => [
            i + 1, p.name, p.category || '', p.city || p.stats?.city || '', p.age || '',
            p.battingStyle || '', p.bowlingStyle || '',
            Number(p.stats?.matches || 0), Number(p.stats?.runs || 0), Number(p.stats?.wickets || 0), p.stats?.economy || '',
            formatSmallPrice(p.basePrice || 0, isKtoL)
        ]),
        'FFBE123C'
    );

    // TAB: Pending Players
    const pendSheet = wb.addWorksheet(sanitizeSheetName(`Pending (${pendingPlayers.length})`, usedSheets), {
        views: [{ state: 'frozen', ySplit: 4 }]
    });
    styleBanner(pendSheet, `${tournament.name} — Pending Auction Pool`, `Total Pending: ${pendingPlayers.length}`, 12, 'FF475569');
    addStyledTable(
        pendSheet,
        4,
        ['#', 'Player Name', 'Role', 'City', 'Age', 'Batting', 'Bowling', 'Matches', 'Runs', 'Wickets', 'Economy', 'Base Price'],
        pendingPlayers.map((p, i) => [
            i + 1, p.name, p.category || '', p.city || p.stats?.city || '', p.age || '',
            p.battingStyle || '', p.bowlingStyle || '',
            Number(p.stats?.matches || 0), Number(p.stats?.runs || 0), Number(p.stats?.wickets || 0), p.stats?.economy || '',
            formatSmallPrice(p.basePrice || 0, isKtoL)
        ]),
        'FF334155'
    );

    return wb.xlsx.writeBuffer();
};

const generatePlayersExcelBuffer = async (tournamentId) => {
    const { tournament, teams, players, slots, organizer } = await loadTournamentBundle(tournamentId);
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'CricAuction';
    const usedSheets = new Set();

    const headers = [
        'Name', 'Category', 'City', 'Age', 'BattingStyle', 'BowlingStyle',
        'Matches', 'Runs', 'Wickets', 'Economy',
        'BasePrice', 'SoldPrice', 'SoldToTeam', 'Status', 'Slot', 'IsCaptain', 'CricHeroesURL'
    ];

    const groups = [
        { name: 'All Players', list: players, color: 'FF1E3A8A' },
        { name: 'Sold Players', list: sortSoldPlayersChronologically(players.filter(p => p.status === 'sold')), color: 'FF065F46' },
        { name: 'Unsold Players', list: players.filter(p => p.status === 'unsold'), color: 'FF9F1239' },
        { name: 'Pending Players', list: players.filter(p => !p.status || p.status === 'pending'), color: 'FF475569' }
    ];

    groups.forEach((grp) => {
        const ws = wb.addWorksheet(sanitizeSheetName(grp.name, usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
        styleBanner(
            ws,
            `${tournament.name} — ${grp.name} (${grp.list.length})`,
            `Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`,
            headers.length,
            grp.color
        );
        addStyledTable(
            ws,
            4,
            headers,
            grp.list.map(p => playerRowForExcel(p, teams, slots, isKtoL)),
            grp.color
        );
    });

    return wb.xlsx.writeBuffer();
};

const generateTeamsExcelBuffer = async (tournamentId) => {
    const { tournament, teams, players, credentials, organizer } = await loadTournamentBundle(tournamentId);
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'CricAuction';
    const usedSheets = new Set();

    const mainSheet = wb.addWorksheet(sanitizeSheetName('Teams Overview', usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
    styleBanner(
        mainSheet,
        `${tournament.name} — Teams & Purse Directory (${teams.length} Teams)`,
        `Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`,
        10,
        'FF1E3A8A'
    );

    const rows = teams.map((t, idx) => {
        const { ownerName, captainName, city } = getTeamOwnerAndCaptainInfo(t, credentials, players);
        const entries = getTeamSquadEntries(t, credentials, players);
        const budget = Number(t.budget || 100);
        const spent = Number(t.spent || 0);
        const remaining = Math.max(0, budget - spent);
        return [idx + 1, t.name, t.shortName || '', ownerName, captainName, city, formatLargePrice(budget, isKtoL), formatLargePrice(spent, isKtoL), formatLargePrice(remaining, isKtoL), entries.length];
    });
    addStyledTable(
        mainSheet,
        4,
        ['#', 'Team Name', 'Short Code', 'Owner', 'Captain', 'City', 'Main Purse', 'Total Spent', 'Remaining Balance', 'Squad Count'],
        rows,
        'FF1E3A8A'
    );

    teams.forEach((t, idx) => {
        const { ownerName, captainName } = getTeamOwnerAndCaptainInfo(t, credentials, players);
        const ws = wb.addWorksheet(sanitizeSheetName(`${idx + 1}. ${t.shortName || t.name}`, usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
        const entries = getTeamSquadEntries(t, credentials, players);
        const baseSum = entries.reduce((s, e) => s + e.basePrice, 0);
        const soldSum = entries.reduce((s, e) => s + e.soldPrice, 0);
        const budget = Number(t.budget || 100);
        const spent = Number(t.spent ?? (soldSum / 100));
        const remaining = Math.max(0, budget - spent);
        styleBanner(
            ws,
            `${t.name} — Squad & Balance`,
            `Owner: ${ownerName}  |  Captain: ${captainName}  |  Main Purse: ${formatLargePrice(budget, isKtoL)}  |  Remaining: ${formatLargePrice(remaining, isKtoL)}`,
            13,
            'FF1D4ED8'
        );

        const squadRows = entries.map((e, i) => [
            i + 1, e.name, e.category, e.city, e.battingStyle, e.bowlingStyle, e.matches, e.runs, e.wickets, e.economy,
            formatSmallPrice(e.basePrice, isKtoL), formatSmallPrice(e.soldPrice, isKtoL), e.type
        ]);
        addStyledTable(
            ws,
            4,
            ['#', 'Player Name', 'Role', 'City', 'Batting', 'Bowling', 'Matches', 'Runs', 'Wickets', 'Economy', 'Base Price', 'Sold Price', 'Type'],
            squadRows,
            'FF1D4ED8',
            [
                { values: ['', 'SQUAD TOTAL', `${squadRows.length} Players`, '', '', '', '', '', '', '', formatTotalSmall(baseSum, isKtoL), formatTotalSmall(soldSum, isKtoL), ''], bgArgb: 'FFDBEAFE', textArgb: 'FF1E3A8A' },
                { values: ['', 'MAIN PURSE (INITIAL BUDGET)', '', '', '', '', '', '', '', '', '', formatLargePrice(budget, isKtoL), ''], bgArgb: 'FFF1F5F9', textArgb: 'FF0F172A' },
                { values: ['', 'LESS: TOTAL DEDUCTION (SPENT)', '', '', '', '', '', '', '', '', `- ${formatLargePrice(spent, isKtoL)}`, ''], bgArgb: 'FFFFE4E6', textArgb: 'FF9F1239' },
                { values: ['', 'REMAINING PURSE BALANCE', '', '', '', '', '', '', '', '', '', formatLargePrice(remaining, isKtoL), ''], bgArgb: 'FFD1FAE5', textArgb: 'FF065F46' }
            ]
        );
    });

    return wb.xlsx.writeBuffer();
};

const generateSlotsExcelBuffer = async (tournamentId) => {
    const { tournament, players, slots, organizer } = await loadTournamentBundle(tournamentId);
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'CricAuction';
    const usedSheets = new Set();

    const overview = wb.addWorksheet(sanitizeSheetName('Slots Overview', usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
    styleBanner(
        overview,
        `${tournament.name} — Auction Slots / Sets Overview (${slots.length})`,
        `Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`,
        8,
        'FF5B21B6'
    );

    const overviewRows = slots.map((s, idx) => {
        const sPlayers = sortSlotPlayers(players.filter(p => p.slotId === s._id || p.slotId === s.id));
        return [
            s.order ?? idx + 1,
            s.name || '',
            s.role || 'All',
            formatSmallPrice(s.basePrice || 0, isKtoL),
            sPlayers.length,
            sPlayers.filter(p => !p.status || p.status === 'pending').length,
            sPlayers.filter(p => p.status === 'sold').length,
            sPlayers.filter(p => p.status === 'unsold').length
        ];
    });
    addStyledTable(
        overview,
        4,
        ['Order', 'Slot Name', 'Target Role', 'Base Price', 'Total Players', 'Pending', 'Sold', 'Unsold'],
        overviewRows,
        'FF6D28D9'
    );

    slots.forEach((s, idx) => {
        const sPlayers = sortSlotPlayers(players.filter(p => p.slotId === s._id || p.slotId === s.id));
        const ws = wb.addWorksheet(sanitizeSheetName(`${idx + 1}. ${s.name}`, usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
        styleBanner(
            ws,
            `Slot: ${s.name} (${s.role || 'All'})`,
            `Base Price: ${s.isDefaultUnsold || s.slotType === 'unsold' || s.basePrice == null ? 'Player Base' : formatSmallPrice(s.basePrice || 0, isKtoL)}  |  Assigned Players: ${sPlayers.length}`,
            12,
            'FF6D28D9'
        );
        addStyledTable(
            ws,
            4,
            ['#', 'Player Name', 'Role', 'City', 'Batting', 'Bowling', 'Matches', 'Runs', 'Wickets', 'Economy', 'Base Price', 'Status'],
            sPlayers.map((p, i) => [
                i + 1, p.name, p.category || '', p.city || p.stats?.city || '',
                p.battingStyle || '', p.bowlingStyle || '',
                Number(p.stats?.matches || 0), Number(p.stats?.runs || 0), Number(p.stats?.wickets || 0), p.stats?.economy || '',
                formatSmallPrice(p.basePrice || s.basePrice || 0, isKtoL),
                String(p.status || 'pending').toUpperCase()
            ]),
            'FF7C3AED'
        );
    });

    return wb.xlsx.writeBuffer();
};

// ============================================================================
// 2. FORMATTED PDF EXPORTS (.pdf)
// ============================================================================

const addPdfHeader = (doc, title, subtitle) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, doc.internal.pageSize.getWidth(), 26, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(title, 14, 12);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(203, 213, 225);
    doc.text(subtitle, 14, 19);
    doc.setTextColor(15, 23, 42);
};

const renderTeamSquadPdfPage = (doc, t, credentials, players, isKtoL) => {
    doc.addPage();
    const { ownerName, captainName } = getTeamOwnerAndCaptainInfo(t, credentials, players);
    const entries = getTeamSquadEntries(t, credentials, players);
    const squadBaseSum = entries.reduce((s, e) => s + e.basePrice, 0);
    const squadSoldSum = entries.reduce((s, e) => s + e.soldPrice, 0);
    const budget = Number(t.budget || 100);
    const spent = Number(t.spent ?? (squadSoldSum / 100));
    const remaining = Math.max(0, budget - spent);

    addPdfHeader(
        doc,
        `${t.name} (${t.shortName || 'TEAM'}) — Squad & Balance Sheet`,
        `Owner: ${ownerName}  |  Captain: ${captainName}  |  Main Purse: ${formatLargePrice(budget, isKtoL)}  |  Deduction: ${formatLargePrice(spent, isKtoL)}  |  Remaining: ${formatLargePrice(remaining, isKtoL)}`
    );

    const rows = entries.map((e, i) => [
        i + 1,
        e.name,
        e.category,
        e.city,
        e.matches,
        e.runs,
        e.wickets,
        e.economy,
        formatSmallPrice(e.basePrice, isKtoL),
        formatSmallPrice(e.soldPrice, isKtoL),
        e.type
    ]);

    const bodyWithSummary = [
        ...(rows.length ? rows : [['-', 'No players acquired yet', '', '', '', '', '', '', '', '', '']]),
        [
            { content: `SQUAD TOTAL (${entries.length} Players)`, colSpan: 8, styles: { fontStyle: 'bold', fillColor: [219, 234, 254], textColor: [30, 58, 138] } },
            { content: formatTotalSmall(squadBaseSum, isKtoL), styles: { fontStyle: 'bold', fillColor: [219, 234, 254], textColor: [30, 58, 138] } },
            { content: formatTotalSmall(squadSoldSum, isKtoL), styles: { fontStyle: 'bold', fillColor: [219, 234, 254], textColor: [30, 58, 138] } },
            { content: '', styles: { fillColor: [219, 234, 254] } }
        ],
        [
            { content: 'MAIN PURSE (INITIAL BUDGET)', colSpan: 9, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
            { content: formatLargePrice(budget, isKtoL), colSpan: 2, styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right' } }
        ],
        [
            { content: 'LESS: TOTAL DEDUCTION (SPENT)', colSpan: 9, styles: { fontStyle: 'bold', fillColor: [255, 228, 230], textColor: [159, 18, 57] } },
            { content: `- ${formatLargePrice(spent, isKtoL)}`, colSpan: 2, styles: { fontStyle: 'bold', fillColor: [255, 228, 230], textColor: [159, 18, 57], halign: 'right' } }
        ],
        [
            { content: 'REMAINING PURSE BALANCE', colSpan: 9, styles: { fontStyle: 'bold', fillColor: [209, 250, 229], textColor: [6, 95, 70] } },
            { content: formatLargePrice(remaining, isKtoL), colSpan: 2, styles: { fontStyle: 'bold', fillColor: [209, 250, 229], textColor: [6, 95, 70], halign: 'right' } }
        ]
    ];

    autoTable(doc, {
        startY: 32,
        head: [['#', 'Player Name', 'Role', 'City', 'M', 'R', 'W', 'Econ', 'Base Price', 'Sold Price', 'Type']],
        body: bodyWithSummary,
        theme: 'grid',
        headStyles: { fillColor: [6, 95, 70], textColor: 255, fontSize: 8, fontStyle: 'bold' },
        bodyStyles: { fontSize: 7.8 },
        alternateRowStyles: { fillColor: [248, 250, 252] }
    });
};

const generateSummaryPDFBuffer = async (tournamentId) => {
    const { tournament, teams, players, credentials, organizer } = await loadTournamentBundle(tournamentId);
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    const soldPlayers = sortSoldPlayersChronologically(players.filter(p => p.status === 'sold'));
    const unsoldPlayers = players.filter(p => p.status === 'unsold');
    const pendingPlayers = players.filter(p => !p.status || p.status === 'pending');

    addPdfHeader(
        doc,
        `${tournament.name || 'Tournament'} — Auction Summary Report`,
        `Date: ${formatDateStr(tournament.createdAt || tournament.date)}  |  Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`
    );

    // Tournament Info Summary Table (matching Excel Overview)
    autoTable(doc, {
        startY: 31,
        head: [['Tournament Info', 'Details', 'Auction Config', 'Details', 'Pool Stats', 'Details']],
        body: [
            ['Tournament Name', tournament.name || '-', 'Organizer / Admin', organizer, 'Date / Created', formatDateStr(tournament.createdAt || tournament.date)],
            ['Budget Scale', scaleLabel, 'Default Team Purse', formatLargePrice(tournament.defaultTeamBudget || 100, isKtoL), 'Bid Increment', formatSmallPrice(tournament.bidIncrement || 1, isKtoL)],
            ['Total Teams', teams.length, 'Total Players', players.length, 'Sold / Unsold / Pending', `${soldPlayers.length} / ${unsoldPlayers.length} / ${pendingPlayers.length}`]
        ],
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 8, fontStyle: 'bold' },
        bodyStyles: { fontSize: 7.8 }
    });

    let totalPurseAll = 0;
    let totalSpentAll = 0;
    let totalRemainingAll = 0;

    const teamBody = teams.map((t, idx) => {
        const { ownerName, captainName, city } = getTeamOwnerAndCaptainInfo(t, credentials, players);
        const entries = getTeamSquadEntries(t, credentials, players);
        const budget = Number(t.budget || 100);
        const spent = Number(t.spent ?? (entries.reduce((s, e) => s + e.soldPrice, 0) / 100));
        const remaining = Math.max(0, budget - spent);
        totalPurseAll += budget;
        totalSpentAll += spent;
        totalRemainingAll += remaining;
        return [idx + 1, t.name, t.shortName || '', ownerName, captainName, city, formatLargePrice(budget, isKtoL), formatLargePrice(spent, isKtoL), formatLargePrice(remaining, isKtoL), entries.length];
    });

    teamBody.push([
        { content: 'GRAND TOTAL', colSpan: 6, styles: { fontStyle: 'bold', fillColor: [219, 234, 254], textColor: [30, 58, 138] } },
        { content: formatLargePrice(totalPurseAll, isKtoL), styles: { fontStyle: 'bold', fillColor: [219, 234, 254], textColor: [30, 58, 138] } },
        { content: formatLargePrice(totalSpentAll, isKtoL), styles: { fontStyle: 'bold', fillColor: [219, 234, 254], textColor: [30, 58, 138] } },
        { content: formatLargePrice(totalRemainingAll, isKtoL), styles: { fontStyle: 'bold', fillColor: [219, 234, 254], textColor: [30, 58, 138] } },
        { content: `${soldPlayers.length} Sold`, styles: { fontStyle: 'bold', fillColor: [219, 234, 254], textColor: [30, 58, 138] } }
    ]);

    autoTable(doc, {
        startY: (doc.lastAutoTable?.finalY || 60) + 6,
        head: [['#', 'Team', 'Code', 'Owner', 'Captain', 'City', 'Main Purse', 'Total Spent', 'Remaining', 'Squad']],
        body: teamBody,
        theme: 'grid',
        headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8.2, fontStyle: 'bold' },
        bodyStyles: { fontSize: 7.8, textColor: [15, 23, 42] },
        alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    // Per-Team Squad & Balance Pages
    teams.forEach((t) => renderTeamSquadPdfPage(doc, t, credentials, players, isKtoL));

    // Unsold Players Page
    doc.addPage();
    addPdfHeader(doc, `${tournament.name || 'Tournament'} — Unsold Players Pool (${unsoldPlayers.length})`, `Organizer: ${organizer}  |  Scale: ${scaleLabel}`);
    autoTable(doc, {
        startY: 32,
        head: [['#', 'Player Name', 'Role', 'City', 'Age', 'Batting', 'Bowling', 'M', 'R', 'W', 'Econ', 'Base Price']],
        body: unsoldPlayers.length
            ? unsoldPlayers.map((p, i) => [i + 1, p.name, p.category || '', p.city || p.stats?.city || '-', p.age || '-', p.battingStyle || '-', p.bowlingStyle || '-', p.stats?.matches || 0, p.stats?.runs || 0, p.stats?.wickets || 0, p.stats?.economy || '-', formatSmallPrice(p.basePrice || 0, isKtoL)])
            : [['-', 'No unsold players', '', '', '', '', '', '', '', '', '', '']],
        theme: 'grid',
        headStyles: { fillColor: [190, 18, 60], textColor: 255, fontSize: 7.8, fontStyle: 'bold' },
        bodyStyles: { fontSize: 7.5 },
        alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    // Pending Players Page
    doc.addPage();
    addPdfHeader(doc, `${tournament.name || 'Tournament'} — Pending Auction Pool (${pendingPlayers.length})`, `Organizer: ${organizer}  |  Scale: ${scaleLabel}`);
    autoTable(doc, {
        startY: 32,
        head: [['#', 'Player Name', 'Role', 'City', 'Age', 'Batting', 'Bowling', 'M', 'R', 'W', 'Econ', 'Base Price']],
        body: pendingPlayers.length
            ? pendingPlayers.map((p, i) => [i + 1, p.name, p.category || '', p.city || p.stats?.city || '-', p.age || '-', p.battingStyle || '-', p.bowlingStyle || '-', p.stats?.matches || 0, p.stats?.runs || 0, p.stats?.wickets || 0, p.stats?.economy || '-', formatSmallPrice(p.basePrice || 0, isKtoL)])
            : [['-', 'No pending players', '', '', '', '', '', '', '', '', '', '']],
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7.8, fontStyle: 'bold' },
        bodyStyles: { fontSize: 7.5 },
        alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    return Buffer.from(doc.output('arraybuffer'));
};

const generatePlayersPDFBuffer = async (tournamentId) => {
    const { tournament, teams, players, slots, organizer } = await loadTournamentBundle(tournamentId);
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    addPdfHeader(
        doc,
        `${tournament.name || 'Tournament'} — Players Directory (${players.length})`,
        `Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`
    );

    const body = players.map((p, idx) => {
        const team = teams.find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId);
        const slot = slots.find(s => s._id === p.slotId || s.id === p.slotId);
        const soldVal = p.soldPrice || (p.status === 'sold' ? (p.currentBid || p.basePrice || 0) : 0);
        return [
            idx + 1,
            p.name,
            p.category || '',
            p.city || p.stats?.city || '-',
            p.age || '-',
            p.stats?.matches || 0,
            p.stats?.runs || 0,
            p.stats?.wickets || 0,
            p.stats?.economy || '-',
            formatSmallPrice(p.basePrice || 0, isKtoL),
            soldVal ? formatSmallPrice(soldVal, isKtoL) : '-',
            team ? (team.shortName || team.name) : '-',
            slot ? slot.name : '-',
            String(p.status || 'pending').toUpperCase()
        ];
    });

    autoTable(doc, {
        startY: 32,
        head: [['#', 'Player', 'Role', 'City', 'Age', 'M', 'R', 'W', 'Econ', 'Base Price', 'Sold Price', 'Team', 'Slot', 'Status']],
        body,
        theme: 'grid',
        headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
        bodyStyles: { fontSize: 7.2 },
        alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    return Buffer.from(doc.output('arraybuffer'));
};

const generateTeamsPDFBuffer = async (tournamentId) => {
    const { tournament, teams, players, credentials, organizer } = await loadTournamentBundle(tournamentId);
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    addPdfHeader(
        doc,
        `${tournament.name || 'Tournament'} — Teams & Purse Report (${teams.length})`,
        `Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`
    );

    const body = teams.map((t, idx) => {
        const { ownerName, captainName, city } = getTeamOwnerAndCaptainInfo(t, credentials, players);
        const entries = getTeamSquadEntries(t, credentials, players);
        const budget = Number(t.budget || 100);
        const spent = Number(t.spent ?? (entries.reduce((s, e) => s + e.soldPrice, 0) / 100));
        const remaining = Math.max(0, budget - spent);
        return [idx + 1, t.name, t.shortName || '', ownerName, captainName, city, formatLargePrice(budget, isKtoL), formatLargePrice(spent, isKtoL), formatLargePrice(remaining, isKtoL), entries.length];
    });

    autoTable(doc, {
        startY: 32,
        head: [['#', 'Team Name', 'Code', 'Owner', 'Captain', 'City', 'Main Purse', 'Total Spent', 'Remaining', 'Squad']],
        body,
        theme: 'grid',
        headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
        bodyStyles: { fontSize: 8 },
        alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    teams.forEach((t) => renderTeamSquadPdfPage(doc, t, credentials, players, isKtoL));

    return Buffer.from(doc.output('arraybuffer'));
};

const generateSlotsPDFBuffer = async (tournamentId) => {
    const { tournament, players, slots, organizer } = await loadTournamentBundle(tournamentId);
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    addPdfHeader(
        doc,
        `${tournament.name || 'Tournament'} — Slots & Sets Report (${slots.length})`,
        `Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`
    );

    const overviewBody = slots.map((s, idx) => {
        const sPlayers = sortSlotPlayers(players.filter(p => p.slotId === s._id || p.slotId === s.id));
        return [
            s.order ?? idx + 1,
            s.name,
            s.role || 'All',
            formatSmallPrice(s.basePrice || 0, isKtoL),
            sPlayers.length,
            sPlayers.filter(p => p.status === 'sold').length,
            sPlayers.filter(p => p.status === 'unsold').length
        ];
    });

    autoTable(doc, {
        startY: 32,
        head: [['Order', 'Slot Name', 'Target Role', 'Base Price', 'Total', 'Sold', 'Unsold']],
        body: overviewBody.length ? overviewBody : [['-', 'No slots configured', '', '', '', '', '']],
        theme: 'grid',
        headStyles: { fillColor: [91, 33, 182], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
        bodyStyles: { fontSize: 8 },
        alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    slots.forEach((s) => {
        const sPlayers = sortSlotPlayers(players.filter(p => p.slotId === s._id || p.slotId === s.id));
        if (sPlayers.length === 0) return;
        const nextY = (doc.lastAutoTable?.finalY || 40) + 10;
        if (nextY > 250) doc.addPage();
        const startY = nextY > 250 ? 20 : nextY;
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.text(`${s.name} (${s.role || 'All'} • Base: ${formatSmallPrice(s.basePrice || 0, isKtoL)})`, 14, startY);
        autoTable(doc, {
            startY: startY + 3,
            head: [['#', 'Player', 'Role', 'City', 'M', 'R', 'W', 'Econ', 'Base Price', 'Status']],
            body: sPlayers.map((p, i) => [
                i + 1, p.name, p.category || '', p.city || p.stats?.city || '-',
                p.stats?.matches || 0, p.stats?.runs || 0, p.stats?.wickets || 0, p.stats?.economy || '-',
                formatSmallPrice(p.basePrice || s.basePrice || 0, isKtoL),
                String(p.status || 'pending').toUpperCase()
            ]),
            theme: 'grid',
            headStyles: { fillColor: [109, 40, 217], textColor: 255, fontSize: 7.5 },
            bodyStyles: { fontSize: 7.5 },
            alternateRowStyles: { fillColor: [248, 250, 252] }
        });
    });

    return Buffer.from(doc.output('arraybuffer'));
};

// ============================================================================
// 3. CSV EXPORTS FOR TEAMS & SLOTS
// ============================================================================

const exportTeamsCSV = async (tournamentId) => {
    const { tournament, teams, players, credentials } = await loadTournamentBundle(tournamentId);
    const { largeUnit } = getScaleInfo(tournament);
    const headers = ['TeamName', 'ShortCode', 'Owner', 'Captain', 'City', `Budget (${largeUnit})`, `Spent (${largeUnit})`, `Remaining (${largeUnit})`, 'OwnerCaptainRetained', 'SquadSize'];
    const rows = teams.map(t => {
        const { ownerName, captainName, city } = getTeamOwnerAndCaptainInfo(t, credentials, players);
        const entries = getTeamSquadEntries(t, credentials, players);
        const budget = Number(t.budget || 100);
        const spent = Number(t.spent || 0);
        const remaining = Math.max(0, budget - spent);
        return [
            csvCell(t.name), csvCell(t.shortName || ''), csvCell(ownerName), csvCell(captainName), csvCell(city),
            budget.toFixed(2), spent.toFixed(2), remaining.toFixed(2), t.isOwnerCaptain ? 'Yes' : 'No', entries.length
        ];
    });
    return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
};

const exportSlotsCSV = async (tournamentId) => {
    const { slots, players } = await loadTournamentBundle(tournamentId);
    const headers = ['Order', 'SlotName', 'TargetRole', 'BasePrice', 'AssignedPlayersCount', 'PlayerNames'];
    const rows = slots.map((s, idx) => {
        const sPlayers = sortSlotPlayers(players.filter(p => p.slotId === s._id || p.slotId === s.id));
        return [
            s.order ?? idx + 1,
            csvCell(s.name),
            csvCell(s.role || 'Batsman'),
            Number(s.basePrice || 0),
            sPlayers.length,
            csvCell(sPlayers.map(p => p.name).join('; '))
        ];
    });
    return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
};

const formatAnalyticsDate = (iso) => {
    if (!iso) return '-';
    try {
        return new Date(iso).toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch {
        return String(iso);
    }
};

const generateAnalyticsExcelBuffer = async (tournamentId, liveViewers = 0) => {
    const analytics = await db.getTournamentViewAnalytics(tournamentId);
    const devices = Array.isArray(analytics?.devices) ? analytics.devices : [];
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Spectator Analytics');

    const peakViewers = Math.max(Number(analytics?.peakLiveViewers) || 0, Number(liveViewers) || 0);
    ws.addRow([`${analytics?.tournamentName || 'Tournament'} - Spectator Analytics Report`]);
    ws.addRow([
        `Total Opens: ${analytics?.totalViews || 0}`,
        `Unique Devices: ${analytics?.uniqueDevices || 0}`,
        `Live Watching: ${liveViewers || 0}`,
        `Highest Live Viewers: ${peakViewers}`,
        `Generated: ${new Date().toLocaleString()}`
    ]);
    ws.addRow([]);

    const headerRow = ws.addRow(['#', 'Device Type', 'OS', 'Browser / App', 'City', 'State', 'Country', 'Location', 'Opens Count', 'First Opened', 'Last Opened']);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    });

    devices.forEach((d, i) => {
        ws.addRow([
            i + 1,
            d.deviceType || 'Desktop',
            d.os || '-',
            d.browser || '-',
            d.city || '-',
            d.region || '-',
            d.country || '-',
            d.locationLabel || 'Unknown Location',
            Number(d.openCount) || 1,
            formatAnalyticsDate(d.firstOpenedAt),
            formatAnalyticsDate(d.lastOpenedAt)
        ]);
    });

    ws.columns.forEach(col => {
        col.width = 18;
    });

    const buffer = await wb.xlsx.writeBuffer();
    return Buffer.from(buffer);
};

const generateAnalyticsPDFBuffer = async (tournamentId, liveViewers = 0) => {
    const analytics = await db.getTournamentViewAnalytics(tournamentId);
    const devices = Array.isArray(analytics?.devices) ? analytics.devices : [];
    const doc = new jsPDF({ orientation: 'landscape' });

    const peakViewers = Math.max(Number(analytics?.peakLiveViewers) || 0, Number(liveViewers) || 0);
    doc.setFontSize(14);
    doc.text(`${analytics?.tournamentName || 'Tournament'} - Spectator Analytics`, 14, 15);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(
        `Total Opens: ${analytics?.totalViews || 0}   |   Unique Devices: ${analytics?.uniqueDevices || 0}   |   Live Now: ${liveViewers || 0}   |   Highest Live: ${peakViewers}   |   Exported: ${new Date().toLocaleString()}`,
        14,
        22
    );

    autoTable(doc, {
        startY: 27,
        head: [['#', 'Device', 'OS', 'Browser', 'City', 'State', 'Country', 'Opens', 'First Opened', 'Last Opened']],
        body: devices.map((d, i) => [
            i + 1,
            d.deviceType || 'Desktop',
            d.os || '-',
            d.browser || '-',
            d.city || '-',
            d.region || '-',
            d.country || '-',
            `${Number(d.openCount) || 1}x`,
            formatAnalyticsDate(d.firstOpenedAt),
            formatAnalyticsDate(d.lastOpenedAt)
        ]),
        styles: { fontSize: 8 },
        headStyles: { fillColor: [30, 41, 59] }
    });

    return Buffer.from(doc.output('arraybuffer'));
};

const exportAnalyticsCSV = async (tournamentId) => {
    const analytics = await db.getTournamentViewAnalytics(tournamentId);
    const devices = Array.isArray(analytics?.devices) ? analytics.devices : [];
    const summaryLine = `Summary,Total Opens: ${analytics?.totalViews || 0},Unique Devices: ${analytics?.uniqueDevices || 0},Highest Live Viewers: ${analytics?.peakLiveViewers || 0}`;
    const headers = ['#', 'Device Type', 'OS', 'Browser / App', 'City', 'State', 'Country', 'Location', 'Opens Count', 'First Opened', 'Last Opened'];
    const rows = devices.map((d, i) => [
        i + 1,
        csvCell(d.deviceType || 'Desktop'),
        csvCell(d.os || '-'),
        csvCell(d.browser || '-'),
        csvCell(d.city || '-'),
        csvCell(d.region || '-'),
        csvCell(d.country || '-'),
        csvCell(d.locationLabel || 'Unknown Location'),
        Number(d.openCount) || 1,
        csvCell(formatAnalyticsDate(d.firstOpenedAt)),
        csvCell(formatAnalyticsDate(d.lastOpenedAt))
    ]);
    return [summaryLine, headers.join(','), ...rows.map(r => r.join(','))].join('\n');
};

module.exports = {
    generateSummaryExcelBuffer,
    generatePlayersExcelBuffer,
    generateTeamsExcelBuffer,
    generateSlotsExcelBuffer,
    generateAnalyticsExcelBuffer,
    generateSummaryPDFBuffer,
    generatePlayersPDFBuffer,
    generateTeamsPDFBuffer,
    generateSlotsPDFBuffer,
    generateAnalyticsPDFBuffer,
    exportTeamsCSV,
    exportSlotsCSV,
    exportAnalyticsCSV
};
