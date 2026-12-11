const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const config = require('./config');
const db = require('./db');

const activeUsers = new Map(); // userId -> Set<socketId>

function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: config.clientOrigin,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (!token) {
      return next(new Error('Authentication required for real-time connection.'));
    }

    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const user = db
        .prepare('SELECT id, name, username, email, role FROM users WHERE id = ?')
        .get(payload.sub);
      if (!user) {
        return next(new Error('Invalid user.'));
      }
      socket.user = user;
      next();
    } catch {
      next(new Error('Invalid or expired token.'));
    }
  });

  io.on('connection', (socket) => {
    const { id, role } = socket.user;

    if (!activeUsers.has(id)) {
      activeUsers.set(id, new Set());
    }
    activeUsers.get(id).add(socket.id);

    socket.join(`user:${id}`);
    socket.join(`role:${role}`);

    io.emit('presence:update', getOnlinePresence());

    socket.on('presence:ping', () => {
      socket.emit('presence:update', getOnlinePresence());
    });

    socket.on('disconnect', () => {
      const sockets = activeUsers.get(id);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          activeUsers.delete(id);
        }
      }
      io.emit('presence:update', getOnlinePresence());
    });
  });

  return io;
}

function getOnlinePresence() {
  const onlineCaregiverIds = [];
  const onlineDoctorIds = [];
  const onlineFamilyIds = [];
  const onlinePatientIds = [];

  for (const [userId, sockets] of activeUsers.entries()) {
    if (sockets.size === 0) continue;
    const row = db.prepare('SELECT role FROM users WHERE id = ?').get(userId);
    if (!row) continue;
    if (row.role === 'caregiver') onlineCaregiverIds.push(userId);
    if (row.role === 'doctor') onlineDoctorIds.push(userId);
    if (row.role === 'family_member') onlineFamilyIds.push(userId);
    if (row.role === 'patient') onlinePatientIds.push(userId);
  }

  return {
    onlineCaregiverIds,
    onlineDoctorIds,
    onlineFamilyIds,
    onlinePatientIds,
    caregiversOnlineCount: onlineCaregiverIds.length,
    contactsOnlineCount:
      onlineCaregiverIds.length + onlineDoctorIds.length + onlineFamilyIds.length,
  };
}

function isUserOnline(userId) {
  const sockets = activeUsers.get(Number(userId));
  return Boolean(sockets && sockets.size > 0);
}

function isAnyUserOnline(userIds = []) {
  return userIds.some((id) => isUserOnline(id));
}

function hasAnyCaregiverOnline() {
  return getOnlinePresence().caregiversOnlineCount > 0;
}

module.exports = {
  initSocket,
  getOnlinePresence,
  isUserOnline,
  isAnyUserOnline,
  hasAnyCaregiverOnline,
};
