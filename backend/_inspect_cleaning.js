require('dotenv').config();
const mongoose = require('mongoose');
(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const tasks = await mongoose.connection.db.collection('cleaningtasks')
    .find({ status: { $in: ['scheduled', 'notified', 'pending_review'] } })
    .sort({ scheduledDate: 1 }).toArray();
  console.log('=== Active cleaning tasks ===');
  for (const t of tasks) {
    const u = await mongoose.connection.db.collection('users').findOne(
      { _id: t.assignedTo },
      { projection: { name: 1, rotationIndex: 1, lastCleanedAt: 1 } }
    );
    const lastStr = u && u.lastCleanedAt ? u.lastCleanedAt.toISOString().slice(0, 10) : 'null';
    console.log(
      t.scheduledDate.toISOString().slice(0, 10),
      t.status.padEnd(15),
      '->',
      u ? `${u.name}(idx=${u.rotationIndex},last=${lastStr})` : '?'
    );
  }
  const users = await mongoose.connection.db.collection('users')
    .find({ active: true, role: 'member' })
    .sort({ lastCleanedAt: 1, _id: 1 }).toArray();
  console.log('\n=== Rotation order by lastCleanedAt asc ===');
  users.forEach((u, i) => {
    const lastStr = u.lastCleanedAt ? u.lastCleanedAt.toISOString().slice(0, 10) : 'null';
    console.log(i, u.name, 'idx=' + u.rotationIndex, 'last=' + lastStr);
  });
  await mongoose.disconnect();
})();