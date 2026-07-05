require('dotenv').config();
const app = require('./app');
const connectDB = require('./config/db');
const { startJobs } = require('./jobs/scheduledJobs');
const cleaningRotationService = require('./services/cleaningRotationService');

const PORT = process.env.PORT || 5000;

connectDB()
  .then(async () => {
    // Cleaning assignments are now created manually by admins, so no
    // automatic rotation tasks are seeded at startup.
    startJobs();
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch((err) => {
    console.error('Failed to connect to MongoDB', err);
    process.exit(1);
  });
