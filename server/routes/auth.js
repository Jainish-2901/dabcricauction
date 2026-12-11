const express = require('express');
const router = express.Router();
const { requireSuperAdmin } = require('../middleware/authMiddleware');
const {
    register,
    login,
    getUsersByTournament,
    updateUser,
    deleteUser,
    checkUsername,
    resetPassword,
    getProfile,
    updateProfile,
    changePassword
} = require('../controllers/authController');

router.post('/register', register);
router.post('/login', login);
router.post('/check-username', checkUsername);
router.post('/reset-password', resetPassword);
router.get('/profile', getProfile);
router.put('/profile', updateProfile);
router.put('/change-password', changePassword);
router.get('/users/:tournamentId', getUsersByTournament);
router.put('/users/:id', updateUser);
router.delete('/users/:id', requireSuperAdmin, deleteUser);

module.exports = router;
