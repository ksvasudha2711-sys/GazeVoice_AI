const express = require('express');
const db = require('../db');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticateToken, (req, res) => {
  const notifications = db
    .prepare(
      `SELECT * FROM notifications
       WHERE recipient_user_id = ?
       ORDER BY datetime(created_at) DESC, id DESC
       LIMIT 50`
    )
    .all(req.user.id);

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  return res.json({ notifications, unreadCount });
});

router.patch('/read-all', authenticateToken, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE recipient_user_id = ?').run(req.user.id);
  return res.json({ ok: true });
});

router.patch('/:id/read', authenticateToken, (req, res) => {
  db.prepare(
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_user_id = ?'
  ).run(Number(req.params.id), req.user.id);
  return res.json({ ok: true });
});

module.exports = router;
