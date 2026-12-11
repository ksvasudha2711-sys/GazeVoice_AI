import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../services/api';

const AuthContext = createContext(null);

export function getDashboardPathForRole(role) {
  switch (role) {
    case 'doctor':
      return '/doctor/dashboard';
    case 'family_member':
      return '/family/dashboard';
    case 'caregiver':
      return '/caregiver/dashboard';
    case 'patient':
    default:
      return '/patient/dashboard';
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('gv_token'));
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('gv_user');
    if (!saved) return null;
    try {
      return JSON.parse(saved);
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('gv_token')));

  const refreshMe = useCallback(async () => {
    const storedToken = localStorage.getItem('gv_token');
    if (!storedToken) {
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest('/api/auth/me', { token: storedToken });
      setUser(data.user);
      localStorage.setItem('gv_user', JSON.stringify(data.user));
    } catch {
      localStorage.removeItem('gv_token');
      localStorage.removeItem('gv_user');
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async ({ identifier, email, password, role }) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { identifier: identifier || email, password, role },
    });
    localStorage.setItem('gv_token', data.token);
    localStorage.setItem('gv_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const register = async (payload) => {
    const data = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: payload,
    });
    localStorage.setItem('gv_token', data.token);
    localStorage.setItem('gv_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = () => {
    localStorage.removeItem('gv_token');
    localStorage.removeItem('gv_user');
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ token, user, loading, login, register, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
