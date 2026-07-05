const express = require('express');
const cors = require('cors');

const setupRoutes = require('./routes/setupRoutes');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const mealRoutes = require('./routes/mealRoutes');
const expenseRoutes = require('./routes/expenseRoutes');
const cleaningRoutes = require('./routes/cleaningRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const exportRoutes = require('./routes/exportRoutes');
const adminRoutes = require('./routes/adminRoutes');
const editRoutes = require('./routes/editRoutes');

const app = express();
app.use(cors());
app.use(express.json());

app.use('/api/setup', setupRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/meals', mealRoutes);
app.use('/api', expenseRoutes); // exposes /api/expenses and /api/deposits
app.use('/api/cleaning', cleaningRoutes);
app.use('/api', dashboardRoutes); // exposes /api/summary/:month and /api/notifications
app.use('/api/export', exportRoutes); // exposes /api/export/month/:month.xlsx
app.use('/api/admin', adminRoutes); // exposes /api/admin/close-month and /api/admin/closed-months
app.use('/api/edits', editRoutes); // exposes /api/edits/meal|expense|deposit/:id (any signed-in user)

app.get('/health', (req, res) => res.json({ ok: true }));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

module.exports = app;
