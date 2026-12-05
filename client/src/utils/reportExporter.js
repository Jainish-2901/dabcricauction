import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { downloadCSV } from './csvExport';
import { parseSmartBasePrice } from './currency';
import { sortSoldPlayersChronologically } from './playerOrder';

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
    let base = String(rawName || 'Sheet').replace(/[\\/*?:[\]]/g, '').trim() || 'Sheet';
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

const triggerExcelDownload = async (wb, filename) => {
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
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
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isEven ? 'FFF8FAFC' : 'FFFFFFFF' } };
            cell.alignment = { vertical: 'middle', horizontal: typeof val === 'number' ? 'right' : 'left', wrapText: true };
            cell.border = {
                top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
            };
        });
        row.height = 20;
    });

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
            cell.alignment = { vertical: 'middle', horizontal: typeof val === 'number' ? 'right' : 'left', wrapText: true };
            cell.border = {
                top: { style: fIdx === 0 ? 'medium' : 'thin', color: { argb: 'FF94A3B8' } },
                left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
                bottom: { style: fIdx === footerRows.length - 1 ? 'medium' : 'thin', color: { argb: 'FF94A3B8' } },
                right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
            };
        });
        row.height = 22;
    });

    const allRows = [...rows, ...footerRows.map(f => (Array.isArray(f) ? f : f.values))];
    headers.forEach((h, cIdx) => {
        let maxLen = String(h || '').length;
        allRows.forEach((r) => {
            const len = String(r[cIdx] ?? '').length;
            if (len > maxLen) maxLen = len;
        });
        const col = sheet.getColumn(cIdx + 1);
        const target = Math.min(Math.max(maxLen + 4, 11), 38);
        if (!col.width || col.width < target) col.width = target;
    });
};

const getTeamOwnerAndCaptainInfo = (team, users = [], players = []) => {
    const tId = team._id || team.id;
    const ownerUser = users.find(u => (u.teamId === tId) && u.role === 'team_owner');
    const capPlayer = players.find(p => p.isCaptain && (p.soldToTeamId === tId || p._id === `pl_cap_${tId}`));
    const ownerName = ownerUser?.name || ownerUser?.username || team.ownerName || '-';
    const captainName = team.captainName || ownerUser?.captainName || capPlayer?.name || (team.isOwnerCaptain ? ownerName : '-');
    const city = capPlayer?.city || capPlayer?.stats?.city || ownerUser?.city || ownerUser?.stats?.city || '-';
    return { ownerUser, capPlayer, ownerName, captainName, city };
};

const getTeamSquadEntries = (team, users, players) => {
    const tId = team._id || team.id;
    const { ownerUser, capPlayer, captainName } = getTeamOwnerAndCaptainInfo(team, users, players);
    const entries = [];

    if (team.isOwnerCaptain) {
        const st = capPlayer?.stats || ownerUser?.stats || {};
        const capPrice = Number(team.captainPrice || capPlayer?.soldPrice || capPlayer?.basePrice || 0);
        entries.push({
            name: `${captainName} (C)`,
            category: capPlayer?.category || ownerUser?.category || 'All-Rounder',
            city: capPlayer?.city || capPlayer?.stats?.city || ownerUser?.city || '-',
            battingStyle: capPlayer?.battingStyle || ownerUser?.battingStyle || '-',
            bowlingStyle: capPlayer?.bowlingStyle || ownerUser?.bowlingStyle || '-',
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

const getOrganizer = (tournament) =>
    tournament?.organizer || tournament?.adminName || tournament?.createdByName || 'Tournament Admin';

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

const renderTeamSquadPdfPage = (doc, t, users, players, isKtoL) => {
    doc.addPage();
    const { ownerName, captainName } = getTeamOwnerAndCaptainInfo(t, users, players);
    const entries = getTeamSquadEntries(t, users, players);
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

// ============================================================================
// 1. TOURNAMENT SUMMARY (Multi-Tab Excel + Formatted PDF)
// ============================================================================

export const exportTournamentSummaryExcel = async ({ tournament, teams = [], players = [], users = [] }) => {
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const organizer = getOrganizer(tournament);
    const wb = new ExcelJS.Workbook();
    const usedSheets = new Set();
    const safeName = (tournament?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Tournament';

    const soldPlayers = sortSoldPlayersChronologically(players.filter(p => p.status === 'sold'));
    const unsoldPlayers = players.filter(p => p.status === 'unsold');
    const pendingPlayers = players.filter(p => !p.status || p.status === 'pending');

    // Tab 1: Overview & Purse Management
    const overview = wb.addWorksheet(sanitizeSheetName('Overview & Purse', usedSheets), { views: [{ state: 'frozen', ySplit: 9 }] });
    styleBanner(
        overview,
        `${tournament?.name || 'Tournament'} — Auction Summary & Purse Report`,
        `Date: ${formatDateStr(tournament?.createdAt || tournament?.date)}  |  Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`,
        10,
        'FF0F172A'
    );
    addStyledTable(overview, 4, ['Tournament Info', 'Details', 'Auction Config', 'Details', 'Pool Stats', 'Details'], [
        ['Tournament Name', tournament?.name || '-', 'Organizer / Admin', organizer, 'Date / Created', formatDateStr(tournament?.createdAt || tournament?.date)],
        ['Budget Scale', scaleLabel, 'Default Team Purse', formatLargePrice(tournament?.defaultTeamBudget || 100, isKtoL), 'Bid Increment', formatSmallPrice(tournament?.bidIncrement || 1, isKtoL)],
        ['Total Teams', teams.length, 'Total Players', players.length, 'Sold / Unsold / Pending', `${soldPlayers.length} / ${unsoldPlayers.length} / ${pendingPlayers.length}`]
    ], 'FF334155');

    let totalPurseAll = 0;
    let totalSpentAll = 0;
    let totalRemainingAll = 0;

    overview.getCell(8, 1).value = 'TEAM ROSTER & PURSE BALANCE OVERVIEW';
    overview.getCell(8, 1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E3A8A' } };
    const teamRows = teams.map((t, idx) => {
        const { ownerName, captainName, city } = getTeamOwnerAndCaptainInfo(t, users, players);
        const entries = getTeamSquadEntries(t, users, players);
        const budget = Number(t.budget || 100);
        const spent = Number(t.spent ?? (entries.reduce((s, e) => s + e.soldPrice, 0) / 100));
        const remaining = Math.max(0, budget - spent);
        totalPurseAll += budget;
        totalSpentAll += spent;
        totalRemainingAll += remaining;
        return [idx + 1, t.name, t.shortName || '', ownerName, captainName, city, formatLargePrice(budget, isKtoL), formatLargePrice(spent, isKtoL), formatLargePrice(remaining, isKtoL), entries.length];
    });
    addStyledTable(
        overview,
        9,
        ['#', 'Team Name', 'Short Code', 'Owner', 'Captain', 'City', 'Main Purse', 'Total Spent', 'Remaining Balance', 'Squad Size'],
        teamRows,
        'FF1E3A8A',
        [
            {
                values: ['', 'GRAND TOTAL', `${teams.length} Teams`, '', '', '', formatLargePrice(totalPurseAll, isKtoL), formatLargePrice(totalSpentAll, isKtoL), formatLargePrice(totalRemainingAll, isKtoL), `${soldPlayers.length} Sold`],
                bgArgb: 'FFDBEAFE',
                textArgb: 'FF1E3A8A'
            }
        ]
    );

    // Tab 2: Acquired Squad Master
    const acquired = wb.addWorksheet(sanitizeSheetName('Acquired Squad', usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
    styleBanner(acquired, `${tournament?.name || 'Tournament'} — Acquired Squad & Sold Prices`, `Retained Owner-Captains & Sold Players across ${teams.length} Teams`, 13, 'FF065F46');
    const acqRows = [];
    let acqBaseTotal = 0;
    let acqSoldTotal = 0;
    teams.forEach(t => {
        const entries = getTeamSquadEntries(t, users, players);
        entries.forEach(e => {
            acqBaseTotal += e.basePrice;
            acqSoldTotal += e.soldPrice;
            acqRows.push([t.name, e.name, e.category, e.city, e.battingStyle, e.bowlingStyle, e.matches, e.runs, e.wickets, e.economy, formatSmallPrice(e.basePrice, isKtoL), formatSmallPrice(e.soldPrice, isKtoL), e.type]);
        });
    });
    addStyledTable(
        acquired,
        4,
        ['Team', 'Player Name', 'Role', 'City', 'Batting', 'Bowling', 'Matches', 'Runs', 'Wickets', 'Economy', 'Base Price', 'Sold Price', 'Acquisition'],
        acqRows,
        'FF065F46',
        [{ values: ['TOTAL ACQUIRED', `${acqRows.length} Players`, '', '', '', '', '', '', '', '', formatTotalSmall(acqBaseTotal, isKtoL), formatTotalSmall(acqSoldTotal, isKtoL), ''], bgArgb: 'FFD1FAE5', textArgb: 'FF065F46' }]
    );

    // Tab 2B: Chronological Sold Log (Auction Order, excluding retained captains)
    const soldLogList = sortSoldPlayersChronologically(soldPlayers.filter(p => !p.isCaptain && !String(p._id || '').startsWith('pl_cap_')));
    const soldLogWs = wb.addWorksheet(sanitizeSheetName('Sold Log (Order)', usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
    styleBanner(soldLogWs, `${tournament?.name || 'Tournament'} — Sold Players Log (Auction Order)`, `Chronological order of ${soldLogList.length} sold players`, 8, 'FF1D4ED8');
    const soldLogRows = soldLogList.map((p, idx) => {
        const team = teams.find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId);
        const soldVal = Number(p.soldPrice || p.sold_price || p.currentBid || p.basePrice || 0);
        return [idx + 1, p.name || '', p.category || '', p.city || p.stats?.city || '-', formatSmallPrice(p.basePrice || 0, isKtoL), formatSmallPrice(soldVal, isKtoL), team ? team.name : (p.soldToTeamName || '-'), p.soldAt || p.stats?.soldAt ? formatDateStr(p.soldAt || p.stats?.soldAt) : '-'];
    });
    addStyledTable(soldLogWs, 4, ['#', 'Player Name', 'Role', 'City', 'Base Price', 'Sold Price', 'Sold To Team', 'Sold Time'], soldLogRows, 'FF1D4ED8');

    // Tab 3..N: Separate Tab per Team
    teams.forEach((t, idx) => {
        const { ownerName, captainName } = getTeamOwnerAndCaptainInfo(t, users, players);
        const ws = wb.addWorksheet(sanitizeSheetName(`${idx + 1}. ${t.shortName || t.name}`, usedSheets), { views: [{ state: 'frozen', ySplit: 9 }] });
        const entries = getTeamSquadEntries(t, users, players);
        const baseSum = entries.reduce((s, e) => s + e.basePrice, 0);
        const soldSum = entries.reduce((s, e) => s + e.soldPrice, 0);
        const budget = Number(t.budget || 100);
        const spent = Number(t.spent ?? (soldSum / 100));
        const remaining = Math.max(0, budget - spent);

        styleBanner(ws, `${t.name} (${t.shortName || 'TEAM'}) — Squad & Balance Sheet`, `Owner: ${ownerName}  |  Captain: ${captainName}  |  Main Purse: ${formatLargePrice(budget, isKtoL)}  |  Deduction: ${formatLargePrice(spent, isKtoL)}  |  Remaining: ${formatLargePrice(remaining, isKtoL)}`, 13, 'FF1E3A8A');
        addStyledTable(ws, 4, ['Purse Summary', 'Amount', 'Team Leadership', 'Details'], [
            ['Main Purse (Initial Budget)', formatLargePrice(budget, isKtoL), 'Owner', ownerName],
            ['Total Deduction (Spent)', formatLargePrice(spent, isKtoL), 'Captain', captainName],
            ['Remaining Purse Balance', formatLargePrice(remaining, isKtoL), 'Owner-Captain Retained', t.isOwnerCaptain ? `Yes (${formatSmallPrice(t.captainPrice || 0, isKtoL)})` : 'No']
        ], 'FF475569');

        const tRows = entries.map((e, i) => [i + 1, e.name, e.category, e.city, e.battingStyle, e.bowlingStyle, e.matches, e.runs, e.wickets, e.economy, formatSmallPrice(e.basePrice, isKtoL), formatSmallPrice(e.soldPrice, isKtoL), e.type]);
        ws.getCell(8, 1).value = `ACQUIRED SQUAD (${tRows.length} PLAYERS) & PURSE DEDUCTION`;
        ws.getCell(8, 1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
        addStyledTable(
            ws,
            9,
            ['#', 'Player Name', 'Role', 'City', 'Batting', 'Bowling', 'Matches', 'Runs', 'Wickets', 'Economy', 'Base Price', 'Sold Price', 'Type'],
            tRows,
            'FF1D4ED8',
            [
                { values: ['', 'SQUAD TOTAL', `${tRows.length} Players`, '', '', '', '', '', '', '', formatTotalSmall(baseSum, isKtoL), formatTotalSmall(soldSum, isKtoL), ''], bgArgb: 'FFDBEAFE', textArgb: 'FF1E3A8A' },
                { values: ['', 'MAIN PURSE (INITIAL BUDGET)', '', '', '', '', '', '', '', '', '', formatLargePrice(budget, isKtoL), ''], bgArgb: 'FFF1F5F9', textArgb: 'FF0F172A' },
                { values: ['', 'LESS: TOTAL DEDUCTION (SPENT)', '', '', '', '', '', '', '', '', '', `- ${formatLargePrice(spent, isKtoL)}`, ''], bgArgb: 'FFFFE4E6', textArgb: 'FF9F1239' },
                { values: ['', 'REMAINING PURSE BALANCE', '', '', '', '', '', '', '', '', '', formatLargePrice(remaining, isKtoL), ''], bgArgb: 'FFD1FAE5', textArgb: 'FF065F46' }
            ]
        );
    });

    // Unsold & Pending tabs
    const unsoldWs = wb.addWorksheet(sanitizeSheetName(`Unsold (${unsoldPlayers.length})`, usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
    styleBanner(unsoldWs, `${tournament?.name || 'Tournament'} — Unsold Players Pool`, `Total Unsold: ${unsoldPlayers.length}`, 12, 'FF9F1239');
    addStyledTable(unsoldWs, 4, ['#', 'Player Name', 'Role', 'City', 'Age', 'Batting', 'Bowling', 'Matches', 'Runs', 'Wickets', 'Economy', 'Base Price'], unsoldPlayers.map((p, i) => [i + 1, p.name, p.category || '', p.city || p.stats?.city || '', p.age || '', p.battingStyle || '', p.bowlingStyle || '', Number(p.stats?.matches || 0), Number(p.stats?.runs || 0), Number(p.stats?.wickets || 0), p.stats?.economy || '', formatSmallPrice(p.basePrice || 0, isKtoL)]), 'FFBE123C');

    const pendWs = wb.addWorksheet(sanitizeSheetName(`Pending (${pendingPlayers.length})`, usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
    styleBanner(pendWs, `${tournament?.name || 'Tournament'} — Pending Auction Pool`, `Total Pending: ${pendingPlayers.length}`, 12, 'FF475569');
    addStyledTable(pendWs, 4, ['#', 'Player Name', 'Role', 'City', 'Age', 'Batting', 'Bowling', 'Matches', 'Runs', 'Wickets', 'Economy', 'Base Price'], pendingPlayers.map((p, i) => [i + 1, p.name, p.category || '', p.city || p.stats?.city || '', p.age || '', p.battingStyle || '', p.bowlingStyle || '', Number(p.stats?.matches || 0), Number(p.stats?.runs || 0), Number(p.stats?.wickets || 0), p.stats?.economy || '', formatSmallPrice(p.basePrice || 0, isKtoL)]), 'FF334155');

    await triggerExcelDownload(wb, `${safeName}_Auction_Summary.xlsx`);
};

export const exportTournamentSummaryPDF = ({ tournament, teams = [], players = [], users = [] }) => {
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const organizer = getOrganizer(tournament);
    const safeName = (tournament?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Tournament';
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    const soldPlayers = sortSoldPlayersChronologically(players.filter(p => p.status === 'sold'));
    const unsoldPlayers = players.filter(p => p.status === 'unsold');
    const pendingPlayers = players.filter(p => !p.status || p.status === 'pending');

    addPdfHeader(
        doc,
        `${tournament?.name || 'Tournament'} — Auction Summary Report`,
        `Date: ${formatDateStr(tournament?.createdAt || tournament?.date)}  |  Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`
    );

    autoTable(doc, {
        startY: 31,
        head: [['Tournament Info', 'Details', 'Auction Config', 'Details', 'Pool Stats', 'Details']],
        body: [
            ['Tournament Name', tournament?.name || '-', 'Organizer / Admin', organizer, 'Date / Created', formatDateStr(tournament?.createdAt || tournament?.date)],
            ['Budget Scale', scaleLabel, 'Default Team Purse', formatLargePrice(tournament?.defaultTeamBudget || 100, isKtoL), 'Bid Increment', formatSmallPrice(tournament?.bidIncrement || 1, isKtoL)],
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
        const { ownerName, captainName, city } = getTeamOwnerAndCaptainInfo(t, users, players);
        const entries = getTeamSquadEntries(t, users, players);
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
        bodyStyles: { fontSize: 7.8 },
        alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    // Chronological Sold Players Log Page (Auction Order, excluding retained captains)
    const soldLogList = sortSoldPlayersChronologically(soldPlayers.filter(p => !p.isCaptain && !String(p._id || '').startsWith('pl_cap_')));
    doc.addPage();
    addPdfHeader(doc, `${tournament?.name || 'Tournament'} — Sold Players Log (${soldLogList.length})`, `Chronological Auction Sell Order  |  Scale: ${scaleLabel}`);
    autoTable(doc, {
        startY: 32,
        head: [['#', 'Player Name', 'Role', 'City', 'Base Price', 'Sold Price', 'Sold To Team']],
        body: soldLogList.length
            ? soldLogList.map((p, i) => {
                const team = teams.find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId);
                const soldVal = Number(p.soldPrice || p.sold_price || p.currentBid || p.basePrice || 0);
                return [i + 1, p.name, p.category || '', p.city || p.stats?.city || '-', formatSmallPrice(p.basePrice || 0, isKtoL), formatSmallPrice(soldVal, isKtoL), team ? (team.shortName || team.name) : (p.soldToTeamName || '-')];
            })
            : [['-', 'No players sold yet', '', '', '', '', '']],
        theme: 'grid',
        headStyles: { fillColor: [29, 78, 216], textColor: 255, fontSize: 8, fontStyle: 'bold' },
        bodyStyles: { fontSize: 7.6 },
        alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    teams.forEach((t) => renderTeamSquadPdfPage(doc, t, users, players, isKtoL));

    // Unsold Players Page
    doc.addPage();
    addPdfHeader(doc, `${tournament?.name || 'Tournament'} — Unsold Players Pool (${unsoldPlayers.length})`, `Organizer: ${organizer}  |  Scale: ${scaleLabel}`);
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
    addPdfHeader(doc, `${tournament?.name || 'Tournament'} — Pending Auction Pool (${pendingPlayers.length})`, `Organizer: ${organizer}  |  Scale: ${scaleLabel}`);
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

    doc.save(`${safeName}_Auction_Summary.pdf`);
};

// ============================================================================
// 2. PLAYERS (Multi-Tab Excel + Formatted PDF)
// ============================================================================

export const exportPlayersExcel = async ({ tournament, teams = [], players = [], slots = [] }) => {
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const organizer = getOrganizer(tournament);
    const safeName = (tournament?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Tournament';
    const wb = new ExcelJS.Workbook();
    const usedSheets = new Set();

    const headers = ['Name', 'Category', 'City', 'Age', 'BattingStyle', 'BowlingStyle', 'Matches', 'Runs', 'Wickets', 'Economy', 'BasePrice', 'SoldPrice', 'SoldToTeam', 'Status', 'Slot', 'IsCaptain', 'CricHeroesURL'];
    const groups = [
        { name: 'All Players', list: players, color: 'FF1E3A8A' },
        { name: 'Sold Players', list: sortSoldPlayersChronologically(players.filter(p => p.status === 'sold')), color: 'FF065F46' },
        { name: 'Unsold Players', list: players.filter(p => p.status === 'unsold'), color: 'FF9F1239' },
        { name: 'Pending Players', list: players.filter(p => !p.status || p.status === 'pending'), color: 'FF475569' }
    ];

    groups.forEach(grp => {
        const ws = wb.addWorksheet(sanitizeSheetName(grp.name, usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
        styleBanner(ws, `${tournament?.name || 'Tournament'} — ${grp.name} (${grp.list.length})`, `Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`, headers.length, grp.color);
        const rows = grp.list.map(p => {
            const team = teams.find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId);
            const slot = slots.find(s => s._id === p.slotId || s.id === p.slotId);
            const soldVal = p.soldPrice || (p.status === 'sold' ? (p.currentBid || p.basePrice || 0) : 0);
            return [p.name || '', p.category || '', p.city || p.stats?.city || '', p.age || '', p.battingStyle || '', p.bowlingStyle || '', Number(p.stats?.matches || 0), Number(p.stats?.runs || 0), Number(p.stats?.wickets || 0), p.stats?.economy || '', formatSmallPrice(p.basePrice || 0, isKtoL), soldVal ? formatSmallPrice(soldVal, isKtoL) : '-', team ? team.name : (p.soldToTeamName || ''), String(p.status || 'pending').toUpperCase(), slot ? slot.name : '', p.isCaptain ? 'Yes' : 'No', p.cricHeroesProfileUrl || ''];
        });
        addStyledTable(ws, 4, headers, rows, grp.color);
    });

    await triggerExcelDownload(wb, `${safeName}_Players_Report.xlsx`);
};

export const exportPlayersPDF = ({ tournament, teams = [], players = [], slots = [] }) => {
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const organizer = getOrganizer(tournament);
    const safeName = (tournament?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Tournament';
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    const captainsList = players.filter(p => p.isCaptain || String(p._id || '').startsWith('pl_cap_'));
    const soldOrdered = sortSoldPlayersChronologically(players.filter(p => p.status === 'sold' && !p.isCaptain && !String(p._id || '').startsWith('pl_cap_')));
    const otherList = players.filter(p => p.status !== 'sold' && !p.isCaptain && !String(p._id || '').startsWith('pl_cap_'));
    const orderedPlayers = [...captainsList, ...soldOrdered, ...otherList];

    addPdfHeader(doc, `${tournament?.name || 'Tournament'} — Players Directory (${orderedPlayers.length})`, `Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`);
    const body = orderedPlayers.map((p, idx) => {
        const team = teams.find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId);
        const slot = slots.find(s => s._id === p.slotId || s.id === p.slotId);
        const soldVal = p.soldPrice || (p.status === 'sold' ? (p.currentBid || p.basePrice || 0) : 0);
        return [idx + 1, p.name, p.category || '', p.city || p.stats?.city || '-', p.age || '-', p.stats?.matches || 0, p.stats?.runs || 0, p.stats?.wickets || 0, p.stats?.economy || '-', formatSmallPrice(p.basePrice || 0, isKtoL), soldVal ? formatSmallPrice(soldVal, isKtoL) : '-', team ? (team.shortName || team.name) : '-', slot ? slot.name : '-', String(p.status || 'pending').toUpperCase()];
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
    doc.save(`${safeName}_Players_Report.pdf`);
};

// ============================================================================
// 3. TEAMS (Multi-Tab Excel + CSV + Formatted PDF)
// ============================================================================

export const exportTeamsExcel = async ({ tournament, teams = [], players = [], users = [] }) => {
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const organizer = getOrganizer(tournament);
    const safeName = (tournament?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Tournament';
    const wb = new ExcelJS.Workbook();
    const usedSheets = new Set();

    const mainSheet = wb.addWorksheet(sanitizeSheetName('Teams Overview', usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
    styleBanner(mainSheet, `${tournament?.name || 'Tournament'} — Teams & Purse Directory (${teams.length} Teams)`, `Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`, 10, 'FF1E3A8A');
    const rows = teams.map((t, idx) => {
        const { ownerName, captainName, city } = getTeamOwnerAndCaptainInfo(t, users, players);
        const entries = getTeamSquadEntries(t, users, players);
        const budget = Number(t.budget || 100);
        const spent = Number(t.spent ?? (entries.reduce((s, e) => s + e.soldPrice, 0) / 100));
        const remaining = Math.max(0, budget - spent);
        return [idx + 1, t.name, t.shortName || '', ownerName, captainName, city, formatLargePrice(budget, isKtoL), formatLargePrice(spent, isKtoL), formatLargePrice(remaining, isKtoL), entries.length];
    });
    addStyledTable(mainSheet, 4, ['#', 'Team Name', 'Short Code', 'Owner', 'Captain', 'City', 'Main Purse', 'Total Spent', 'Remaining Balance', 'Squad Count'], rows, 'FF1E3A8A');

    teams.forEach((t, idx) => {
        const { ownerName, captainName } = getTeamOwnerAndCaptainInfo(t, users, players);
        const ws = wb.addWorksheet(sanitizeSheetName(`${idx + 1}. ${t.shortName || t.name}`, usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
        const entries = getTeamSquadEntries(t, users, players);
        const baseSum = entries.reduce((s, e) => s + e.basePrice, 0);
        const soldSum = entries.reduce((s, e) => s + e.soldPrice, 0);
        const budget = Number(t.budget || 100);
        const spent = Number(t.spent ?? (soldSum / 100));
        const remaining = Math.max(0, budget - spent);
        styleBanner(ws, `${t.name} — Squad & Balance`, `Owner: ${ownerName}  |  Captain: ${captainName}  |  Main Purse: ${formatLargePrice(budget, isKtoL)}  |  Remaining: ${formatLargePrice(remaining, isKtoL)}`, 13, 'FF1D4ED8');
        const squadRows = entries.map((e, i) => [i + 1, e.name, e.category, e.city, e.battingStyle, e.bowlingStyle, e.matches, e.runs, e.wickets, e.economy, formatSmallPrice(e.basePrice, isKtoL), formatSmallPrice(e.soldPrice, isKtoL), e.type]);
        addStyledTable(
            ws,
            4,
            ['#', 'Player Name', 'Role', 'City', 'Batting', 'Bowling', 'Matches', 'Runs', 'Wickets', 'Economy', 'Base Price', 'Sold Price', 'Type'],
            squadRows,
            'FF1D4ED8',
            [
                { values: ['', 'SQUAD TOTAL', `${squadRows.length} Players`, '', '', '', '', '', '', '', formatTotalSmall(baseSum, isKtoL), formatTotalSmall(soldSum, isKtoL), ''], bgArgb: 'FFDBEAFE', textArgb: 'FF1E3A8A' },
                { values: ['', 'MAIN PURSE (INITIAL BUDGET)', '', '', '', '', '', '', '', '', '', formatLargePrice(budget, isKtoL), ''], bgArgb: 'FFF1F5F9', textArgb: 'FF0F172A' },
                { values: ['', 'LESS: TOTAL DEDUCTION (SPENT)', '', '', '', '', '', '', '', '', '', `- ${formatLargePrice(spent, isKtoL)}`, ''], bgArgb: 'FFFFE4E6', textArgb: 'FF9F1239' },
                { values: ['', 'REMAINING PURSE BALANCE', '', '', '', '', '', '', '', '', '', formatLargePrice(remaining, isKtoL), ''], bgArgb: 'FFD1FAE5', textArgb: 'FF065F46' }
            ]
        );
    });

    await triggerExcelDownload(wb, `${safeName}_Teams_Report.xlsx`);
};

export const exportTeamsPDF = ({ tournament, teams = [], players = [], users = [] }) => {
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const organizer = getOrganizer(tournament);
    const safeName = (tournament?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Tournament';
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    addPdfHeader(doc, `${tournament?.name || 'Tournament'} — Teams & Purse Report (${teams.length})`, `Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`);
    const body = teams.map((t, idx) => {
        const { ownerName, captainName, city } = getTeamOwnerAndCaptainInfo(t, users, players);
        const entries = getTeamSquadEntries(t, users, players);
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
    // Chronological Sold Players Log Page (Auction Order, excluding retained captains)
    const soldLogList = sortSoldPlayersChronologically(soldPlayers.filter(p => !p.isCaptain && !String(p._id || '').startsWith('pl_cap_')));
    doc.addPage();
    addPdfHeader(doc, `${tournament?.name || 'Tournament'} — Sold Players Log (${soldLogList.length})`, `Chronological Auction Sell Order  |  Scale: ${scaleLabel}`);
    autoTable(doc, {
        startY: 32,
        head: [['#', 'Player Name', 'Role', 'City', 'Base Price', 'Sold Price', 'Sold To Team']],
        body: soldLogList.length
            ? soldLogList.map((p, i) => {
                const team = teams.find(t => t._id === p.soldToTeamId || t.id === p.soldToTeamId);
                const soldVal = Number(p.soldPrice || p.sold_price || p.currentBid || p.basePrice || 0);
                return [i + 1, p.name, p.category || '', p.city || p.stats?.city || '-', formatSmallPrice(p.basePrice || 0, isKtoL), formatSmallPrice(soldVal, isKtoL), team ? (team.shortName || team.name) : (p.soldToTeamName || '-')];
            })
            : [['-', 'No players sold yet', '', '', '', '', '']],
        theme: 'grid',
        headStyles: { fillColor: [29, 78, 216], textColor: 255, fontSize: 8, fontStyle: 'bold' },
        bodyStyles: { fontSize: 7.6 },
        alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    teams.forEach((t) => renderTeamSquadPdfPage(doc, t, users, players, isKtoL));
    doc.save(`${safeName}_Teams_Report.pdf`);
};

export const exportTeamsCSVClient = ({ tournament, teams = [], players = [], users = [] }) => {
    const { largeUnit } = getScaleInfo(tournament);
    const safeName = (tournament?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Tournament';
    const headers = ['TeamName', 'ShortCode', 'Owner', 'Captain', 'City', `Budget (${largeUnit})`, `Spent (${largeUnit})`, `Remaining (${largeUnit})`, 'OwnerCaptainRetained', 'SquadSize'];
    const rows = teams.map(t => {
        const { ownerName, captainName, city } = getTeamOwnerAndCaptainInfo(t, users, players);
        const entries = getTeamSquadEntries(t, users, players);
        const budget = Number(t.budget || 100);
        const spent = Number(t.spent || 0);
        const remaining = Math.max(0, budget - spent);
        return [`"${(t.name || '').replace(/"/g, '""')}"`, `"${(t.shortName || '').replace(/"/g, '""')}"`, `"${ownerName.replace(/"/g, '""')}"`, `"${captainName.replace(/"/g, '""')}"`, `"${city.replace(/"/g, '""')}"`, budget.toFixed(2), spent.toFixed(2), remaining.toFixed(2), t.isOwnerCaptain ? 'Yes' : 'No', entries.length];
    });
    downloadCSV([headers.join(','), ...rows.map(r => r.join(','))].join('\n'), `${safeName}_Teams_Report.csv`);
};

// ============================================================================
// 4. SLOTS (Multi-Tab Excel + CSV + Demo CSV + Import Parser + Formatted PDF)
// ============================================================================

export const exportSlotsExcel = async ({ tournament, slots = [], players = [] }) => {
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const organizer = getOrganizer(tournament);
    const safeName = (tournament?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Tournament';
    const wb = new ExcelJS.Workbook();
    const usedSheets = new Set();
    const sortedSlots = [...slots].sort((a, b) => Number(a.order ?? 999) - Number(b.order ?? 999));
    const getSlotPlayers = (s) => {
        const isUnsoldSlot = Boolean(s.isDefaultUnsold || s.slotType === 'unsold');
        return players.filter(p => p.slotId === s._id || p.slotId === s.id || (isUnsoldSlot && p.status === 'unsold'));
    };
    const getSlotBaseLabel = (s) => (s.isDefaultUnsold || s.slotType === 'unsold' || s.basePrice == null) ? 'Player Base' : formatSmallPrice(s.basePrice || 0, isKtoL);

    const overview = wb.addWorksheet(sanitizeSheetName('Slots Overview', usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
    styleBanner(overview, `${tournament?.name || 'Tournament'} — Auction Slots Overview (${sortedSlots.length})`, `Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`, 8, 'FF5B21B6');
    addStyledTable(
        overview,
        4,
        ['Order', 'Slot Name', 'Target Role', 'Base Price', 'Total Players', 'Pending', 'Sold', 'Unsold'],
        sortedSlots.map((s, idx) => {
            const sp = getSlotPlayers(s);
            return [s.order ?? idx + 1, s.name, s.role || 'All', getSlotBaseLabel(s), sp.length, sp.filter(p => !p.status || p.status === 'pending').length, sp.filter(p => p.status === 'sold').length, sp.filter(p => p.status === 'unsold').length];
        }),
        'FF6D28D9'
    );

    sortedSlots.forEach((s, idx) => {
        const sp = getSlotPlayers(s);
        const ws = wb.addWorksheet(sanitizeSheetName(`${idx + 1}. ${s.name}`, usedSheets), { views: [{ state: 'frozen', ySplit: 4 }] });
        styleBanner(ws, `Slot: ${s.name} (${s.role || 'All'})`, `Base Price: ${getSlotBaseLabel(s)}  |  Assigned Players: ${sp.length}`, 12, 'FF6D28D9');
        addStyledTable(
            ws,
            4,
            ['#', 'Player Name', 'Role', 'City', 'Batting', 'Bowling', 'Matches', 'Runs', 'Wickets', 'Economy', 'Base Price', 'Status'],
            sp.map((p, i) => [i + 1, p.name, p.category || '', p.city || p.stats?.city || '', p.battingStyle || '', p.bowlingStyle || '', Number(p.stats?.matches || 0), Number(p.stats?.runs || 0), Number(p.stats?.wickets || 0), p.stats?.economy || '', formatSmallPrice(p.basePrice || s.basePrice || 0, isKtoL), String(p.status || 'pending').toUpperCase()]),
            'FF7C3AED'
        );
    });

    await triggerExcelDownload(wb, `${safeName}_Slots_Report.xlsx`);
};

export const exportSlotsPDF = ({ tournament, slots = [], players = [] }) => {
    const { isKtoL, scaleLabel } = getScaleInfo(tournament);
    const organizer = getOrganizer(tournament);
    const safeName = (tournament?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Tournament';
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const sortedSlots = [...slots].sort((a, b) => Number(a.order ?? 999) - Number(b.order ?? 999));
    const getSlotPlayers = (s) => {
        const isUnsoldSlot = Boolean(s.isDefaultUnsold || s.slotType === 'unsold');
        return players.filter(p => p.slotId === s._id || p.slotId === s.id || (isUnsoldSlot && p.status === 'unsold'));
    };
    const getSlotBaseLabel = (s) => (s.isDefaultUnsold || s.slotType === 'unsold' || s.basePrice == null) ? 'Player Base' : formatSmallPrice(s.basePrice || 0, isKtoL);

    addPdfHeader(doc, `${tournament?.name || 'Tournament'} — Slots & Sets Report (${sortedSlots.length})`, `Organizer: ${organizer}  |  Scale: ${scaleLabel}  |  Exported: ${formatDateStr(new Date())}`);
    const overviewBody = sortedSlots.map((s, idx) => {
        const sp = getSlotPlayers(s);
        return [s.order ?? idx + 1, s.name, s.role || 'All', getSlotBaseLabel(s), sp.length, sp.filter(p => p.status === 'sold').length, sp.filter(p => p.status === 'unsold').length];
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

    sortedSlots.forEach((s) => {
        const sp = getSlotPlayers(s);
        if (sp.length === 0) return;
        const nextY = (doc.lastAutoTable?.finalY || 40) + 10;
        if (nextY > 250) doc.addPage();
        const startY = nextY > 250 ? 20 : nextY;
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.text(`${s.name} (${s.role || 'All'} • Base: ${getSlotBaseLabel(s)})`, 14, startY);
        autoTable(doc, {
            startY: startY + 3,
            head: [['#', 'Player', 'Role', 'City', 'M', 'R', 'W', 'Base', 'Status']],
            body: sp.map((p, i) => [i + 1, p.name, p.category || '', p.city || p.stats?.city || '-', p.stats?.matches || 0, p.stats?.runs || 0, p.stats?.wickets || 0, formatSmallPrice(p.basePrice || s.basePrice || 0, isKtoL), String(p.status || 'pending').toUpperCase()]),
            theme: 'grid',
            headStyles: { fillColor: [109, 40, 217], textColor: 255, fontSize: 7.5 },
            bodyStyles: { fontSize: 7.5 },
            alternateRowStyles: { fillColor: [248, 250, 252] }
        });
    });

    doc.save(`${safeName}_Slots_Report.pdf`);
};

export const exportSlotsCSVClient = ({ tournament, slots = [], players = [] }) => {
    const safeName = (tournament?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Tournament';
    const headers = ['Order', 'SlotName', 'TargetRole', 'BasePrice', 'AssignedPlayersCount', 'PlayerNames'];
    const rows = slots.map((s, idx) => {
        const sp = players.filter(p => p.slotId === s._id || p.slotId === s.id);
        return [s.order ?? idx + 1, `"${(s.name || '').replace(/"/g, '""')}"`, `"${(s.role || 'Batsman').replace(/"/g, '""')}"`, Number(s.basePrice || 0), sp.length, `"${sp.map(p => p.name).join('; ').replace(/"/g, '""')}"`];
    });
    downloadCSV([headers.join(','), ...rows.map(r => r.join(','))].join('\n'), `${safeName}_Slots_Report.csv`);
};

export const SLOTS_DEMO_CSV =
    'SlotName,PlayerName,BasePrice\n' +
    'Marquee Batsmen Tier 1,Virat Kohli,5 L\n' +
    'Pace Bowlers Set A,Jasprit Bumrah,180 K\n' +
    'Star All-Rounders,Hardik Pandya,1.5 L';

export const downloadSlotsDemoCSV = () => {
    downloadCSV(SLOTS_DEMO_CSV, 'slot_assignment_template.csv');
};

export const downloadSlotsAssignmentExcel = async ({ tournament, slots = [], players = [] }) => {
    const safeName = (tournament?.name || 'Tournament').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Tournament';
    const wb = new ExcelJS.Workbook();
    wb.creator = 'CricAuction';

    const validSlots = slots
        .filter(s => !s.isDefaultUnsold && s.slotType !== 'unsold' && s.name)
        .map(s => String(s.name).trim());

    const eligiblePlayersList = players.filter(p => !p.isCaptain && p.status !== 'sold' && p.name);

    // Reference sheet for Excel Data Validation dropdowns & VLOOKUP auto-fetch
    const listSheet = wb.addWorksheet('_Lists');
    listSheet.state = 'veryHidden';
    const listHeaders = ['Slots', 'PlayerName', 'Category', 'City', 'Age', 'BattingStyle', 'BowlingStyle', 'Matches', 'Runs', 'Wickets', 'Economy', 'Mobile', 'CricHeroesURL'];
    listHeaders.forEach((h, idx) => {
        listSheet.getCell(1, idx + 1).value = h;
    });

    const slotList = validSlots.length ? validSlots : ['Marquee Batsmen', 'Pace Bowlers', 'All-Rounders'];
    slotList.forEach((sName, i) => {
        listSheet.getCell(i + 2, 1).value = sName;
    });

    if (eligiblePlayersList.length > 0) {
        eligiblePlayersList.forEach((p, i) => {
            const r = i + 2;
            listSheet.getCell(r, 2).value = String(p.name || '').trim();
            listSheet.getCell(r, 3).value = p.category || 'All-Rounder';
            listSheet.getCell(r, 4).value = p.city || p.stats?.city || '';
            listSheet.getCell(r, 5).value = p.age || '';
            listSheet.getCell(r, 6).value = p.battingStyle || 'Right Handed';
            listSheet.getCell(r, 7).value = p.bowlingStyle || 'Right-arm Fast';
            listSheet.getCell(r, 8).value = Number(p.stats?.matches || 0);
            listSheet.getCell(r, 9).value = Number(p.stats?.runs || 0);
            listSheet.getCell(r, 10).value = Number(p.stats?.wickets || 0);
            listSheet.getCell(r, 11).value = p.stats?.economy || '';
            listSheet.getCell(r, 12).value = p.mobile || '';
            listSheet.getCell(r, 13).value = p.cricHeroesProfileUrl || '';
        });
    } else {
        listSheet.getCell(2, 2).value = 'Sample Player';
    }

    const sheet = wb.addWorksheet('Slot Assignment', { views: [{ state: 'frozen', ySplit: 4 }] });
    styleBanner(
        sheet,
        `${tournament?.name || 'Tournament'} — Slot Assignment & Player Sync Template`,
        'Pick/Type SlotName | Pick PlayerName (auto-fetches details) | Edit BasePrice (e.g. "5 L", "20 K") or any Player Info — re-importing updates Slot, BasePrice & Player Info together!',
        14,
        'FF5B21B6'
    );

    const headers = [
        'SlotName', 'PlayerName', 'BasePrice', 'Category', 'City', 'Age',
        'BattingStyle', 'BowlingStyle', 'Matches', 'Runs', 'Wickets', 'Economy', 'Mobile', 'CricHeroesURL'
    ];
    const headerRow = sheet.getRow(4);
    headers.forEach((h, idx) => {
        const cell = headerRow.getCell(idx + 1);
        cell.value = h;
        cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6D28D9' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });
    headerRow.height = 24;

    const widths = [26, 28, 16, 16, 18, 8, 18, 20, 10, 10, 10, 11, 15, 28];
    widths.forEach((w, i) => { sheet.getColumn(i + 1).width = w; });

    // Pre-fill unassigned pending players so user can assign SlotName, BasePrice & edit any field
    const unassigned = eligiblePlayersList.filter(p => !p.slotId);
    const totalRows = Math.max(150, unassigned.length + 50);
    const playerEndRow = Math.max(2, eligiblePlayersList.length + 1);
    const slotFormula = `'_Lists'!$A$2:$A$${slotList.length + 1}`;
    const playerFormula = `'_Lists'!$B$2:$B$${playerEndRow}`;
    const lookupRange = `'_Lists'!$B$2:$M$${playerEndRow}`;

    for (let i = 0; i < totalRows; i++) {
        const rowNum = 5 + i;
        const row = sheet.getRow(rowNum);
        const p = unassigned[i];
        if (p) {
            const existingSlot = slots.find(s => s._id === p.slotId);
            row.getCell(1).value = existingSlot ? existingSlot.name : '';
            row.getCell(2).value = p.name;
            row.getCell(3).value = p.basePrice ? p.basePrice : '';
            row.getCell(4).value = p.category || 'All-Rounder';
            row.getCell(5).value = p.city || p.stats?.city || '';
            row.getCell(6).value = p.age || '';
            row.getCell(7).value = p.battingStyle || 'Right Handed';
            row.getCell(8).value = p.bowlingStyle || 'Right-arm Fast';
            row.getCell(9).value = Number(p.stats?.matches || 0);
            row.getCell(10).value = Number(p.stats?.runs || 0);
            row.getCell(11).value = Number(p.stats?.wickets || 0);
            row.getCell(12).value = p.stats?.economy || '';
            row.getCell(13).value = p.mobile || '';
            row.getCell(14).value = p.cricHeroesProfileUrl || '';
        } else {
            // Auto-fetch player details via VLOOKUP when user picks a player from dropdown
            for (let colIdx = 4; colIdx <= 14; colIdx++) {
                const listColIndex = colIdx - 2; // Category is col 2 in $B:$M
                row.getCell(colIdx).value = {
                    formula: `IF(B${rowNum}="","",IFERROR(VLOOKUP(B${rowNum},${lookupRange},${listColIndex},FALSE),""))`
                };
            }
        }

        // SlotName dropdown (showErrorMessage: false allows typing NEW slot names freely!)
        row.getCell(1).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [slotFormula],
            showErrorMessage: false,
            promptTitle: 'Slot Name',
            prompt: 'Select an existing slot or type a new slot name'
        };

        // PlayerName dropdown
        row.getCell(2).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [playerFormula],
            showErrorMessage: false,
            promptTitle: 'Player Name',
            prompt: 'Select an existing player (auto-fills details) or type a new player'
        };

        for (let c = 1; c <= 14; c++) {
            row.getCell(c).border = {
                top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
            };
        }
        row.height = 20;
    }

    await triggerExcelDownload(wb, `${safeName}_Slot_Assignment_Template.xlsx`);
};

export const parseSlotImportExcel = async (arrayBuffer, budgetScale = 'L_TO_CR') => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(arrayBuffer);
    const sheet = wb.getWorksheet('Slot Assignment') || wb.worksheets[0];
    if (!sheet) return { mode: 'empty', slots: [], players: [] };

    // Locate header row (contains SlotName or PlayerName or Name)
    let headerRowNum = 1;
    let headers = [];
    for (let r = 1; r <= Math.min(10, sheet.rowCount); r++) {
        const vals = sheet.getRow(r).values;
        const norm = (Array.isArray(vals) ? vals.slice(1) : []).map(v => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, ''));
        if (norm.some(h => h === 'slotname' || h === 'playername' || h === 'name')) {
            headerRowNum = r;
            headers = norm;
            break;
        }
    }

    const idxSlot = headers.findIndex(h => h === 'slotname' || h === 'slot' || h === 'setname');
    const idxPlayer = headers.findIndex(h => h === 'playername' || h === 'name' || h === 'player');
    const idxPrice = headers.findIndex(h => h.includes('base') || h.includes('price'));
    const idxUnit = headers.findIndex(h => h === 'unit' || h === 'priceunit' || h === 'basepriceunit');
    const idxCat = headers.findIndex(h => h.includes('cat') || h.includes('role'));
    const idxCity = headers.findIndex(h => h.includes('city') || h.includes('town') || h.includes('village'));
    const idxAge = headers.findIndex(h => h === 'age');
    const idxBat = headers.findIndex(h => h.includes('bat'));
    const idxBowl = headers.findIndex(h => h.includes('bowl'));
    const idxMatches = headers.findIndex(h => h.includes('match'));
    const idxRuns = headers.findIndex(h => h.includes('run'));
    const idxWickets = headers.findIndex(h => h.includes('wick') || h.includes('wkt'));
    const idxEcon = headers.findIndex(h => h.includes('econ'));
    const idxMobile = headers.findIndex(h => h.includes('mobile') || h.includes('phone'));
    const idxUrl = headers.findIndex(h => h.includes('crich') || h.includes('url'));

    const normalizeRole = (r) => {
        const v = String(r || '').toLowerCase();
        if (!v) return '';
        if (v.includes('wicket') || v.includes('wk') || v.includes('keeper')) return 'Wicket Keeper';
        if (v.includes('bowl')) return 'Bowler';
        if (v.includes('all')) return 'All-Rounder';
        if (v.includes('bat')) return 'Batsman';
        return String(r).trim();
    };

    const rows = [];
    for (let r = headerRowNum + 1; r <= sheet.rowCount; r++) {
        const row = sheet.getRow(r);
        const getCellText = (colIdx) => {
            if (colIdx < 0) return '';
            const val = row.getCell(colIdx + 1).value;
            if (val && typeof val === 'object' && val.text) return String(val.text).trim();
            if (val && typeof val === 'object' && val.result !== undefined) return String(val.result).trim();
            return String(val ?? '').trim();
        };
        const slotName = getCellText(idxSlot);
        const playerName = getCellText(idxPlayer);
        if (!playerName) continue;

        const city = getCellText(idxCity);
        const rawPrice = getCellText(idxPrice);
        const explicitUnit = getCellText(idxUnit);
        const cat = normalizeRole(getCellText(idxCat));
        const ageStr = getCellText(idxAge);
        const bat = getCellText(idxBat);
        const bowl = getCellText(idxBowl);
        const matchesStr = getCellText(idxMatches);
        const runsStr = getCellText(idxRuns);
        const wicketsStr = getCellText(idxWickets);
        const econStr = getCellText(idxEcon);
        const mobile = getCellText(idxMobile);
        const url = getCellText(idxUrl);

        rows.push({
            slotName,
            name: playerName,
            category: cat,
            city,
            age: ageStr ? Number(ageStr) : undefined,
            battingStyle: bat,
            bowlingStyle: bowl,
            mobile,
            cricHeroesProfileUrl: url,
            basePrice: parseSmartBasePrice(rawPrice, budgetScale, explicitUnit),
            stats: {
                matches: matchesStr !== '' ? Number(matchesStr) || 0 : undefined,
                runs: runsStr !== '' ? Number(runsStr) || 0 : undefined,
                wickets: wicketsStr !== '' ? Number(wicketsStr) || 0 : undefined,
                economy: econStr !== '' ? econStr : undefined,
                city
            }
        });
    }

    return rows.length ? { mode: 'players', slots: [], players: rows } : { mode: 'empty', slots: [], players: [] };
};

export const parseSlotImportCSV = (rawText, budgetScale = 'L_TO_CR') => {
    const cleanRaw = String(rawText || '').replace(/^\uFEFF/, '');
    const lines = cleanRaw.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length <= 1) return { mode: 'empty', slots: [], players: [] };
    const first = lines[0];
    const delim = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
    const parseLine = (line) => {
        const res = [];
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

    const normalizeRole = (r) => {
        const v = String(r || '').toLowerCase();
        if (v.includes('wicket') || v.includes('wk') || v.includes('keeper')) return 'Wicket Keeper';
        if (v.includes('bowl')) return 'Bowler';
        if (v.includes('all')) return 'All-Rounder';
        return 'Batsman';
    };

    // Slots-only CSV (has SlotName header, no Player Name header)
    if (idxSlotName !== -1 && idxPlayerName === -1) {
        const slots = [];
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

    // Players-into-Slot CSV (with optional SlotName column & per-player dynamic BasePrice)
    const players = [];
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
