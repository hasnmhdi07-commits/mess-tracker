const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { buildMonthlyXlsx } = require('../services/exportService');

const router = express.Router();

// GET /api/export/month/:month  (month is YYYY-MM, e.g. 2026-07)
// Accepts a trailing .xlsx too so the URL still looks natural:
//   /api/export/month/2026-07       (preferred)
//   /api/export/month/2026-07.xlsx  (still works)
router.get('/month/:month', requireAdmin, async (req, res) => {
  try {
    const monthStr = req.params.month.replace(/\.xlsx$/i, '');
    if (!/^\d{4}-\d{2}$/.test(monthStr)) {
      return res.status(400).json({ error: 'month must be YYYY-MM' });
    }
    const buf = await buildMonthlyXlsx(monthStr);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${monthStr}.xlsx"`);
    res.send(Buffer.from(buf));
  } catch (err) {
    console.error('[exportRoutes] buildMonthlyXlsx failed:', err);
    res.status(500).json({ error: 'Could not build export', detail: err.message });
  }
});

module.exports = router;