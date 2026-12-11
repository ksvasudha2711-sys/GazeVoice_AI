import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Camera,
  Cpu,
  LogOut,
  Settings,
  User,
  LayoutDashboard,
  Eye,
  History,
  ShieldAlert,
  Menu,
  X,
  Stethoscope,
  Users,
} from 'lucide-react';
import Logo from './Logo';
import { getDashboardPathForRole, useAuth } from '../context/AuthContext';
import { useEyeTracking } from '../context/EyeTrackingContext';
import { useSocket } from '../context/SocketContext';

const ROLE_SUBTITLES = {
  patient: 'Patient Assistive Suite',
  caregiver: 'Caregiver Command',
  doctor: 'Physician Portal',
  family_member: 'Family Care Portal',
};

export default function TopNav() {
  const { user, logout } = useAuth();
  const { cameraStatus, aiStatus, trackingActive } = useEyeTracking();
  const { notifications, unreadCount, markAllRead, connected } = useSocket();
  const location = useLocation();
  const navigate = useNavigate();

  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isPatient = user?.role === 'patient';
  const homePath = getDashboardPathForRole(user?.role);

  let navLinks = [];
  if (user?.role === 'patient') {
    navLinks = [
      { to: '/patient/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/patient/workspace', label: 'Eye Workspace', icon: Eye },
      { to: '/history', label: 'History', icon: History },
      { to: '/profile', label: 'Profile & Links', icon: User },
      { to: '/settings', label: 'Settings', icon: Settings },
    ];
  } else if (user?.role === 'doctor') {
    navLinks = [
      { to: '/doctor/dashboard', label: 'Doctor Hub', icon: Stethoscope },
      { to: '/caregiver/emergencies', label: 'Emergencies', icon: ShieldAlert },
      { to: '/history', label: 'History', icon: History },
      { to: '/settings', label: 'Settings', icon: Settings },
    ];
  } else if (user?.role === 'family_member') {
    navLinks = [
      { to: '/family/dashboard', label: 'Family Hub', icon: Users },
      { to: '/caregiver/emergencies', label: 'SOS Alerts', icon: ShieldAlert },
      { to: '/history', label: 'History', icon: History },
      { to: '/settings', label: 'Settings', icon: Settings },
    ];
  } else {
    navLinks = [
      { to: '/caregiver/dashboard', label: 'Caregiver Hub', icon: LayoutDashboard },
      { to: '/caregiver/emergencies', label: 'Emergencies', icon: ShieldAlert },
      { to: '/history', label: 'History', icon: History },
      { to: '/settings', label: 'Settings', icon: Settings },
    ];
  }

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#0B1220]/85 backdrop-blur-xl">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Link to={homePath} aria-label="GazeVoice AI Home">
            <Logo size={38} subtitle={ROLE_SUBTITLES[user?.role] || 'GazeVoice AI'} />
          </Link>

          <nav className="hidden lg:flex items-center gap-1.5" aria-label="Primary Navigation">
            {navLinks.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium transition-all ${
                    active
                      ? 'bg-[#20D6C2]/15 text-[#20D6C2] border border-[#20D6C2]/35'
                      : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Status pills & controls */}
        <div className="flex items-center gap-2.5">
          {isPatient && (
            <div className="hidden md:flex items-center gap-2">
              <span
                className={`gv-pill ${
                  cameraStatus === 'connected'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                    : 'bg-slate-800/80 text-slate-300 border-white/10'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                {cameraStatus === 'connected' ? 'Cam Ready' : 'Cam Off'}
              </span>

              <span
                className={`gv-pill ${
                  trackingActive
                    ? 'bg-[#20D6C2]/15 text-[#20D6C2] border-[#20D6C2]/40'
                    : aiStatus === 'ready'
                    ? 'bg-[#22D3EE]/15 text-[#22D3EE] border-[#22D3EE]/35'
                    : 'bg-slate-800/80 text-slate-300 border-white/10'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" />
                {trackingActive
                  ? 'AI Tracking'
                  : aiStatus === 'ready'
                  ? 'AI Ready'
                  : aiStatus === 'loading'
                  ? 'Loading AI'
                  : 'AI Standby'}
              </span>
            </div>
          )}

          <span
            className={`hidden sm:inline-flex gv-pill ${
              connected
                ? 'bg-[#20D6C2]/10 text-[#20D6C2] border-[#20D6C2]/30'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
            }`}
            title="Real-time alert socket status"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                connected ? 'bg-[#20D6C2] animate-pulse' : 'bg-amber-400'
              }`}
            />
            {connected ? 'Live Sync' : 'Reconnecting'}
          </span>

          {/* Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((o) => !o);
                if (!notifOpen && unreadCount > 0) markAllRead();
              }}
              aria-label="Open notifications"
              className="relative p-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-200 hover:bg-white/10 hover:border-[#20D6C2]/35 transition-all"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 gv-card p-4 z-50 border-white/15">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-display font-semibold text-sm text-white">
                    Notifications ({notifications.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs text-slate-400 hover:text-white"
                  >
                    Close
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No notifications yet.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`p-3 rounded-xl border text-xs ${
                          n.type === 'emergency'
                            ? 'bg-rose-500/15 border-rose-500/35 text-rose-100'
                            : 'bg-white/5 border-white/10 text-slate-200'
                        }`}
                      >
                        <div className="font-semibold">{n.title}</div>
                        <div className="text-slate-300 mt-0.5">{n.body}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* User Profile Pill */}
          <Link
            to={isPatient ? '/profile' : '/settings'}
            className="hidden sm:flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-xl bg-white/5 border border-white/10 hover:border-[#20D6C2]/35 transition-all"
          >
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#20D6C2] to-[#A78BFA] text-navy-950 font-bold text-xs flex items-center justify-center">
              {user?.name?.charAt(0) || 'G'}
            </div>
            <div className="text-left leading-tight">
              <div className="text-xs font-semibold text-white truncate max-w-[115px]">
                {user?.name}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-[#20D6C2]">
                {String(user?.role || '').replace('_', ' ')}
              </div>
            </div>
          </Link>

          <Link
            to="/settings"
            aria-label="Settings"
            className="hidden sm:inline-flex p-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-white hover:bg-white/10"
          >
            <Settings className="w-4 h-4" />
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            aria-label="Logout"
            className="p-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-rose-300 hover:border-rose-500/35 hover:bg-rose-500/10 transition-all"
          >
            <LogOut className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle mobile menu"
            className="lg:hidden p-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-200"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Nav Drawer */}
      {mobileMenuOpen && (
        <nav className="lg:hidden border-t border-white/10 px-4 py-3 space-y-1.5 bg-[#0B1220]">
          {navLinks.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium ${
                  active
                    ? 'bg-[#20D6C2]/15 text-[#20D6C2] border border-[#20D6C2]/30'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
}
