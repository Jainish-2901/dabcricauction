const express = require('express');
const router = express.Router();
const { requireSuperAdmin } = require('../middleware/authMiddleware');
const { createTeam, getTeamsByTournament, updateTeam, deleteTeam, reorderTeamRoster } = require('../controllers/teamController');

router.post('/', createTeam);
router.get('/:tournamentId', getTeamsByTournament);
router.put('/:id', updateTeam);
router.put('/:id/reorder', reorderTeamRoster);
router.delete('/:id', requireSuperAdmin, deleteTeam);

module.exports = router;
