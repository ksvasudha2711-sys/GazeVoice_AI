const express = require('express');
const { getAll, query } = require('../db');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
  try {
    const notifications = await getAll(
      `SELECT * FROM notifications
       WHERE recipient_user_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT 50`,
      [req.user.id]
    );

    const unreadCount = notifications.filter((n) => !n.is_read).length;
    return res.json({ notifications, unreadCount });
  } catch (err) {
    console.error('Get notifications error:', err);
    return res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

router.patch('/read-all', authenticateToken, async (req, res) => {
  try {
    await query('UPDATE notifications SET is_read = 1 WHERE recipient_user_id = $1', [req.user.id]);
    return res.json({ ok: true });
  } catch (err) {
    console.error('Read-all notifications error:', err);
    return res.status(500).json({ error: 'Failed to update notifications.' });
  }
});

router.patch('/:id/read', authenticateToken, async (req, res) => {
  try {
    await query('UPDATE notifications SET is_read = 1 WHERE id = $1 AND recipient_user_id = $2', [
      Number(req.params.id),
      req.user.id,
    ]);
    return res.json({ ok: true });
  } catch (err) {
    console.error('Read notification error:', err);
    return res.status(500).json({ error: 'Failed to mark notification read.' });
  }
});

module.exports = router;
