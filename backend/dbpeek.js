const m = require('mongoose');
require('dotenv').config();
(async () => {
  await m.connect(process.env.MONGO_URI);
  require('./models/User');
  const CT = require('./models/CleaningTask');
  const tasks = await CT.find({}).populate('assignedTo', 'name email').sort({ scheduledDate: 1 }).lean();
  console.log('all cleaning tasks:');
  tasks.forEach(t => console.log(' ', (t.assignedTo?.name||'?').padEnd(15), t.status.padEnd(16), new Date(t.scheduledDate).toISOString().slice(0,10), t._id.toString().slice(-6)));
  await m.disconnect();
})().catch(e => { console.error(e); process.exit(1); });