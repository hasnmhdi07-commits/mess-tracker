require('dotenv').config();
const mongoose = require('mongoose');
(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const tasks = await mongoose.connection.db.collection('cleaningtasks')
    .find({})
    .sort({ scheduledDate: 1 }).toArray();
  console.log('=== ALL cleaning tasks ===');
  for (const t of tasks) {
    const u = await mongoose.connection.db.collection('users').findOne(
      { _id: t.assignedTo },
      { projection: { name: 1 } }
    );
    console.log(t.scheduledDate.toISOString().slice(0, 10), t.status.padEnd(15), '->', u?.name);
  }
  await mongoose.disconnect();
})();