const express = require('express');
const router = express.Router();
const { requireSuperAdmin } = require('../middleware/authMiddleware');
const {
    createTournament,
    getTournaments,
    getTournamentById,
    recordTournamentView,
    getTournamentViewsAnalytics,
    updateTournament,
    deleteTournament,
    getTournamentCredentials,
    setTournamentCredentials,
    addTournamentCredential,
    updateTournamentCredential,
    deleteTournamentCredential,
    registerPlayerSelf,
    getTournamentSlots,
    createTournamentSlot,
    updateTournamentSlot,
    reorderTournamentSlots,
    deleteTournamentSlot,
    assignPlayersToTournamentSlot,
    reorderTournamentSlotPlayers,
    reopenUnsoldPlayersToSlot,
    exportTournamentPlayersCSV,
    exportTournamentSummaryCSV,
    exportTournamentTeamsCSV,
    exportTournamentSlotsCSV,
    exportTournamentSummaryExcel,
    exportTournamentPlayersExcel,
    exportTournamentTeamsExcel,
    exportTournamentSlotsExcel,
    exportTournamentAnalyticsExcel,
    exportTournamentSummaryPDF,
    exportTournamentPlayersPDF,
    exportTournamentTeamsPDF,
    exportTournamentSlotsPDF,
    exportTournamentAnalyticsPDF,
    exportTournamentAnalyticsCSV,
    getTournamentBids,
    replaceInjuredPlayer,
    tradePlayers,
    getTournamentTransfers,
    moveInjuredToUnsold
} = require('../controllers/tournamentController');

router.post('/', createTournament);
router.get('/', getTournaments);
router.get('/:id', getTournamentById);
router.post('/:id/view', recordTournamentView);
router.get('/:id/views-analytics', getTournamentViewsAnalytics);
router.put('/:id', updateTournament);
router.delete('/:id', requireSuperAdmin, deleteTournament);

// Tournament Credentials Management (Admin assigns Auctioneer & Team Owners with full CRUD)
router.get('/:id/credentials', getTournamentCredentials);
router.post('/:id/credentials', setTournamentCredentials);
router.post('/:id/credentials/add', addTournamentCredential);
router.put('/:id/credentials/:userId', updateTournamentCredential);
router.delete('/:id/credentials/:userId', requireSuperAdmin, deleteTournamentCredential);

// Slots / Sets Management
router.post('/:id/reopen-unsold', reopenUnsoldPlayersToSlot);
router.post('/:id/slots/reopen-unsold', reopenUnsoldPlayersToSlot);
router.get('/:id/slots', getTournamentSlots);
router.post('/:id/slots', createTournamentSlot);
router.put('/:id/slots/reorder', reorderTournamentSlots);
router.put('/:id/slots/:slotId', updateTournamentSlot);
router.delete('/:id/slots/:slotId', requireSuperAdmin, deleteTournamentSlot);
router.post('/:id/slots/:slotId/assign-players', assignPlayersToTournamentSlot);
router.put('/:id/slots/:slotId/reorder', reorderTournamentSlotPlayers);

// Player Self-Registration Form Submission
router.post('/:id/register-player', registerPlayerSelf);

// Export Players, Teams, Slots & Summary (CSV / Multi-Tab Excel / PDF)
router.get('/:id/export-players-csv', exportTournamentPlayersCSV);
router.get('/:id/export-teams-summary-csv', exportTournamentSummaryCSV);
router.get('/:id/export-teams-csv', exportTournamentTeamsCSV);
router.get('/:id/export-slots-csv', exportTournamentSlotsCSV);

router.get('/:id/export-summary-excel', exportTournamentSummaryExcel);
router.get('/:id/export-players-excel', exportTournamentPlayersExcel);
router.get('/:id/export-teams-excel', exportTournamentTeamsExcel);
router.get('/:id/export-slots-excel', exportTournamentSlotsExcel);

router.get('/:id/export-summary-pdf', exportTournamentSummaryPDF);
router.get('/:id/export-players-pdf', exportTournamentPlayersPDF);
router.get('/:id/export-teams-pdf', exportTournamentTeamsPDF);
router.get('/:id/export-slots-pdf', exportTournamentSlotsPDF);
router.get('/:id/export-analytics-excel', exportTournamentAnalyticsExcel);
router.get('/:id/export-analytics-pdf', exportTournamentAnalyticsPDF);
router.get('/:id/export-analytics-csv', exportTournamentAnalyticsCSV);

// Bid Logs & Audit Trail
router.get('/:id/bids', getTournamentBids);

// Injury Replacements & Player Trading
router.post('/:id/replace-injured', replaceInjuredPlayer);
router.post('/:id/trade-players', tradePlayers);
router.get('/:id/transfers', getTournamentTransfers);
router.post('/:id/players/:playerId/move-injured-to-unsold', moveInjuredToUnsold);
router.post('/:id/move-injured-to-unsold', moveInjuredToUnsold);

module.exports = router;
