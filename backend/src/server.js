const http = require('http');
const express = require('express');
const cors = require('cors');
const config = require('./config');
const { initDatabase } = require('./db');
const { testConnection } = require('./postgres');
const { initSocket, getOnlinePresence } = require('./socket');

const authRoutes = require('./routes/auth');
const patientRoutes = require('./routes/patient');
const alertRoutes = require('./routes/alerts');
const teamRoutes = require('./routes/team');
const linksRoutes = require('./routes/links');
const notificationRoutes = require('./routes/notifications');
const aiEventsRoutes = require('./routes/aiEvents');
const careRoutes = require('./routes/care');
const reportsRoutes = require('./routes/reports');

const app = express();
const server = http.createServer(app);
const io = initSocket(server);
app.set('io', io);

app.use(
  cors({
    origin: config.clientOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', async (req, res) => {
  try {
    const presence = await getOnlinePresence();
    res.json({
      status: 'ok',
      database: 'neon-postgresql',
      service: 'GazeVoice AI Backend',
      timestamp: new Date().toISOString(),
      presence,
    });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/patient', patientRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/caregiver', teamRoutes);
app.use('/api/team', teamRoutes);
app.use('/api/links', linksRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/ai', aiEventsRoutes);
app.use('/api/care', careRoutes);
app.use('/api/reports', reportsRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use((err, req, res, next) => {
  console.error('Unhandled backend error:', err);
  res.status(500).json({ error: 'Internal server error.' });
});

async function startServer() {
  try {
    await testConnection();
    await initDatabase();
    server.listen(config.port, () => {
      console.log(`GazeVoice AI backend running on http://localhost:${config.port}`);
    });
  } catch (err) {
    console.error('Failed to start GazeVoice AI backend:', err.message);
    process.exit(1);
  }
}

startServer();
