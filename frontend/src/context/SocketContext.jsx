import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { apiRequest, getApiBase } from '../services/api';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);

function playAlertTone() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(780, ctx.currentTime);
    osc.frequency.setValueAtTime(980, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore audio context autoplay limits
  }
}

export function SocketProvider({ children }) {
  const { token, user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [presence, setPresence] = useState({
    onlineCaregiverIds: [],
    onlineDoctorIds: [],
    onlineFamilyIds: [],
    onlinePatientIds: [],
    caregiversOnlineCount: 0,
    contactsOnlineCount: 0,
  });
  const [notifications, setNotifications] = useState([]);

  const loadNotifications = useCallback(async () => {
    if (!token || !user) {
      setNotifications([]);
      return;
    }
    try {
      const data = await apiRequest('/api/notifications');
      const normalized = (data.notifications || []).map((n) => ({
        id: `db-${n.id}`,
        dbId: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        timestamp: n.created_at,
        unread: !n.is_read,
      }));
      setNotifications(normalized);
    } catch {
      // Ignore offline fetch error
    }
  }, [token, user]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!token || !user) {
      setSocket((prev) => {
        prev?.disconnect();
        return null;
      });
      setConnected(false);
      return;
    }

    const sock = io(getApiBase(), {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    setSocket(sock);

    sock.on('connect', () => {
      setConnected(true);
    });

    sock.on('disconnect', () => {
      setConnected(false);
    });

    sock.on('presence:update', (data) => {
      setPresence(
        data || {
          onlineCaregiverIds: [],
          onlineDoctorIds: [],
          onlineFamilyIds: [],
          onlinePatientIds: [],
          caregiversOnlineCount: 0,
          contactsOnlineCount: 0,
        }
      );
    });

    sock.on('notification:new', (n) => {
      if (n.type === 'emergency' && user.role !== 'patient') {
        playAlertTone();
      }
      setNotifications((prev) => [
        {
          id: n.id ? `db-${n.id}` : `live-${Date.now()}`,
          dbId: n.id || null,
          type: n.type,
          title: n.title,
          body: n.body,
          timestamp: n.created_at || new Date().toISOString(),
          unread: true,
        },
        ...prev.slice(0, 39),
      ]);
    });

    sock.on('emergency:new', () => {
      if (user.role !== 'patient') {
        playAlertTone();
      }
    });

    return () => {
      sock.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [token, user]);

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    try {
      await apiRequest('/api/notifications/read-all', { method: 'PATCH' });
    } catch {
      // Ignore
    }
  };

  return (
    <SocketContext.Provider
      value={{
        socket,
        connected,
        presence,
        notifications,
        unreadCount: notifications.filter((n) => n.unread).length,
        markAllRead,
        reloadNotifications: loadNotifications,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used inside SocketProvider');
  return ctx;
}
