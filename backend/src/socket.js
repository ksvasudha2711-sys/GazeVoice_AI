const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const config = require('./config');
const { getOne, getAll } = require('./db');

const activeUsers = new Map(); // userId -> Set<socketId>

function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: config.clientOrigin,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (!token) {
      return next(new Error('Authentication required for real-time connection.'));
    }

    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const user = await getOne(
        'SELECT id, name, username, email, role FROM users WHERE id = $1',
        [payload.sub]
      );
      if (!user) {
        return next(new Error('Invalid user.'));
      }
      socket.user = user;
      next();
    } catch {
      next(new Error('Invalid or expired token.'));
    }
  });

  io.on('connection', async (socket) => {
    const { id, role } = socket.user;

    if (!activeUsers.has(id)) {
      activeUsers.set(id, new Set());
    }
    activeUsers.get(id).add(socket.id);

    socket.join(`user:${id}`);
    socket.join(`role:${role}`);

    io.emit('presence:update', await getOnlinePresence());

    socket.on('presence:ping', async () => {
      socket.emit('presence:update', await getOnlinePresence());
    });

    socket.on('disconnect', async () => {
      const sockets = activeUsers.get(id);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          activeUsers.delete(id);
        }
      }
      io.emit('presence:update', await getOnlinePresence());
    });
  });

  return io;
}

async function getOnlinePresence() {
  const onlineCaregiverIds = [];
  const onlineDoctorIds = [];
  const onlineFamilyIds = [];
  const onlinePatientIds = [];

  const activeIds = [];
  for (const [userId, sockets] of activeUsers.entries()) {
    if (sockets.size > 0) activeIds.push(Number(userId));
  }

  if (activeIds.length > 0) {
    const rows = await getAll('SELECT id, role FROM users WHERE id = ANY($1::int[])', [activeIds]);
    for (const row of rows) {
      if (row.role === 'caregiver') onlineCaregiverIds.push(row.id);
      if (row.role === 'doctor') onlineDoctorIds.push(row.id);
      if (row.role === 'family_member') onlineFamilyIds.push(row.id);
      if (row.role === 'patient') onlinePatientIds.push(row.id);
    }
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

module.exports = {
  initSocket,
  getOnlinePresence,
  isUserOnline,
  isAnyUserOnline,
};
