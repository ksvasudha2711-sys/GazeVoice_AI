const http = require('http');
const express = require('express');
const cors = require('cors');
const config = require('./config');
require('./db'); // Ensure schema & seed initialize at startup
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

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'GazeVoice AI Backend',
    timestamp: new Date().toISOString(),
    presence: getOnlinePresence(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/patient', patientRoutes);
app.use('/api/alerts', alertRoutes);
// Keep /api/caregiver working identically while exposing unified /api/team for Doctor, Family, and Caregiver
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

server.listen(config.port, () => {
  console.log(`GazeVoice AI backend running on http://localhost:${config.port}`);
});
