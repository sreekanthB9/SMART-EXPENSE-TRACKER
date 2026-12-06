import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { getDb } from '../db.ts';
import { getLatestFxRate } from '../fx.ts';
import { evaluateUserNotifications } from '../notifications.ts';
import type { NotificationRecord } from '../../shared/types.ts';

const router = Router();
router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const userId = req.auth!.userId;
  const now = new Date();
  const fxInfo = await getLatestFxRate(db);
  evaluateUserNotifications(db, userId, now.getFullYear(), now.getMonth() + 1, fxInfo);

  const rows = db
    .prepare(
      `SELECT id, type, title, message, severity, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 50`
    )
    .all(userId) as Array<{
    id: string;
    type: string;
    title: string;
    message: string;
    severity: 'info' | 'success' | 'warning' | 'danger';
    is_read: number;
    created_at: string;
  }>;

  const notifications: NotificationRecord[] = rows.map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title,
    message: r.message,
    severity: r.severity,
    isRead: Boolean(r.is_read),
    createdAt: r.created_at,
  }));

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  res.json({ notifications, unreadCount });
});

router.patch('/:id/read', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const result = db
    .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
    .run(String(req.params.id), req.auth!.userId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  res.json({ ok: true });
});

router.post('/mark-all-read', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.auth!.userId);
  res.json({ ok: true });
});

router.delete('/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  db.prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?').run(
    String(req.params.id),
    req.auth!.userId
  );
  res.json({ ok: true });
});

export default router;
