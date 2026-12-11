import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  UserCheck,
  Stethoscope,
  UserPlus,
  Users,
  ArrowRight,
  Lock,
  Mail,
  User,
  Phone,
  Building2,
  FileBadge2,
  KeyRound,
  Heart,
} from 'lucide-react';
import Logo from '../components/Logo';
import { getDashboardPathForRole, useAuth } from '../context/AuthContext';
import { apiRequest } from '../services/api';

const ROLES = [
  { id: 'patient', label: 'Patient', icon: UserCheck, accent: 'border-[#20D6C2] text-[#20D6C2]' },
  { id: 'caregiver', label: 'Caregiver', icon: UserPlus, accent: 'border-[#22D3EE] text-[#22D3EE]' },
  { id: 'doctor', label: 'Doctor', icon: Stethoscope, accent: 'border-[#A78BFA] text-[#A78BFA]' },
  { id: 'family_member', label: 'Family Member', icon: Users, accent: 'border-emerald-400 text-emerald-300' },
];

export default function AuthPage({ defaultMode = 'login' }) {
  const { login, register, user } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState(defaultMode); // login | register | forgot
  const [role, setRole] = useState('patient');

  // Shared credentials
  const [identifier, setIdentifier] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Role-specific fields
  const [roomNumber, setRoomNumber] = useState('Care Suite 101');
  const [specialty, setSpecialty] = useState('');
  const [medicalRegistrationNumber, setMedicalRegistrationNumber] = useState('');
  const [hospitalClinicName, setHospitalClinicName] = useState('');
  const [relationshipWithPatient, setRelationshipWithPatient] = useState('');
  const [patientInviteCode, setPatientInviteCode] = useState('');
  const [caregivers, setCaregivers] = useState([]);
  const [assignedCaregiverId, setAssignedCaregiverId] = useState('');

  // Forgot password state
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetStep, setResetStep] = useState('request'); // request | verify
  const [resetPreview, setResetPreview] = useState('');
  const [resetMessage, setResetMessage] = useState('');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    if (user) {
      navigate(getDashboardPathForRole(user.role), { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    apiRequest('/api/auth/caregivers')
      .then((d) => {
        setCaregivers(d.caregivers || []);
        if (d.caregivers?.[0]?.id) setAssignedCaregiverId(String(d.caregivers[0].id));
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const loggedUser = await login({ identifier, password, role });
        navigate(getDashboardPathForRole(loggedUser.role));
      } else if (mode === 'register') {
        if (password !== confirmPassword) {
          setError('Password and Confirm Password must match.');
          setSubmitting(false);
          return;
        }
        const loggedUser = await register({
          name,
          username: username.trim() || undefined,
          email,
          phone,
          password,
          confirmPassword,
          role,
          roomNumber,
          specialty,
          medicalRegistrationNumber,
          hospitalClinicName,
          relationshipWithPatient,
          patientInviteCode,
          assignedCaregiverId: assignedCaregiverId ? Number(assignedCaregiverId) : null,
        });
        navigate(getDashboardPathForRole(loggedUser.role));
      }
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setResetMessage('');
    setSubmitting(true);
    try {
      if (resetStep === 'request') {
        const res = await apiRequest('/api/auth/forgot-password', {
          method: 'POST',
          body: { identifier: resetIdentifier },
        });
        setResetMessage(res.message);
        if (res.localResetCode) setResetPreview(res.localResetCode);
        setResetStep('verify');
      } else {
        if (password !== confirmPassword) {
          setError('Passwords do not match.');
          setSubmitting(false);
          return;
        }
        const res = await apiRequest('/api/auth/reset-password', {
          method: 'POST',
          body: {
            identifier: resetIdentifier,
            code: resetCode,
            newPassword: password,
            confirmPassword,
          },
        });
        setResetMessage(res.message);
        setMode('login');
        setIdentifier(resetIdentifier);
        setPassword('');
        setConfirmPassword('');
        setResetStep('request');
      }
    } catch (err) {
      setError(err.message || 'Password reset failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeRoleObj = ROLES.find((r) => r.id === role) || ROLES[0];

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" aria-label="Back to landing page">
            <Logo size={40} subtitle="Eye-Gaze Communication" />
          </Link>
          <Link to="/" className="text-xs text-slate-400 hover:text-[#20D6C2]">
            ← Back to Home
          </Link>
        </div>

        <div className="gv-card p-6 sm:p-8 space-y-6">
          {/* Login / Register Switch */}
          {mode !== 'forgot' && (
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-[#070C16] border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  mode === 'login'
                    ? 'bg-[#20D6C2] text-navy-950 shadow-teal-glow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  mode === 'register'
                    ? 'bg-[#20D6C2] text-navy-950 shadow-teal-glow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {/* 4-Role Selector */}
          {mode !== 'forgot' && (
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-400 block">
                Select Account Role
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {ROLES.map((item) => {
                  const Icon = item.icon;
                  const selected = role === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setRole(item.id);
                        setError('');
                      }}
                      className={`p-3 rounded-2xl border flex items-center gap-2.5 text-sm font-semibold transition-all ${
                        selected
                          ? `bg-white/[0.08] ${item.accent}`
                          : 'bg-white/[0.02] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Forgot Password Flow */}
          {mode === 'forgot' ? (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-[#20D6C2]" />
                  Reset Password
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setResetStep('request');
                  }}
                  className="text-xs text-slate-400 hover:text-[#20D6C2]"
                >
                  Back to Sign In
                </button>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Email or Username</label>
                <input
                  type="text"
                  required
                  value={resetIdentifier}
                  onChange={(e) => setResetIdentifier(e.target.value)}
                  placeholder="Enter your registered email or username"
                  className="w-full rounded-xl bg-[#070C16] border border-white/15 px-4 py-3 text-sm text-white focus:outline-none focus:border-[#20D6C2]"
                />
              </div>

              {resetStep === 'verify' && (
                <>
                  {resetPreview && (
                    <div className="p-3 rounded-xl bg-[#20D6C2]/10 border border-[#20D6C2]/35 text-xs text-[#20D6C2]">
                      Local prototype reset code: <strong className="font-mono">{resetPreview}</strong>
                    </div>
                  )}
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">6-Digit Reset Code</label>
                    <input
                      type="text"
                      required
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="Enter 6-digit code"
                      className="w-full rounded-xl bg-[#070C16] border border-white/15 px-4 py-3 text-sm text-white font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">New Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-xl bg-[#070C16] border border-white/15 px-4 py-3 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">Confirm Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full rounded-xl bg-[#070C16] border border-white/15 px-4 py-3 text-sm text-white"
                      />
                    </div>
                  </div>
                </>
              )}

              {resetMessage && (
                <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200">
                  {resetMessage}
                </div>
              )}
              {error && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
                  {error}
                </div>
              )}

              <button type="submit" disabled={submitting} className="gv-btn-primary w-full py-3.5 text-sm">
                {submitting
                  ? 'Processing...'
                  : resetStep === 'request'
                  ? 'Generate Reset Code'
                  : 'Update Password'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'login' ? (
                <>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Email or Username
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        type="text"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="email@domain.com or username"
                        className="w-full rounded-xl bg-[#070C16] border border-white/15 pl-10 pr-4 py-3 text-sm text-white focus:outline-none focus:border-[#20D6C2]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs text-slate-300">Password</label>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setError('');
                          setResetIdentifier(identifier);
                        }}
                        className="text-xs text-[#22D3EE] hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full rounded-xl bg-[#070C16] border border-white/15 pl-10 pr-4 py-3 text-sm text-white focus:outline-none focus:border-[#20D6C2]"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Registration Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">Full Name</label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Full Name"
                          className="w-full rounded-xl bg-[#070C16] border border-white/15 pl-10 pr-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#20D6C2]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">Username (Optional)</label>
                      <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="e.g., dr.smith"
                        className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#20D6C2]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">Email Address</label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@hospital.org"
                          className="w-full rounded-xl bg-[#070C16] border border-white/15 pl-10 pr-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#20D6C2]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">Phone Number</label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                        <input
                          type="tel"
                          required={role === 'doctor' || role === 'family_member'}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+1 555-0100"
                          className="w-full rounded-xl bg-[#070C16] border border-white/15 pl-10 pr-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#20D6C2]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Role-specific registration fields */}
                  {role === 'patient' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-300 mb-1.5">Room / Care Unit</label>
                        <input
                          type="text"
                          value={roomNumber}
                          onChange={(e) => setRoomNumber(e.target.value)}
                          className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2.5 text-sm text-white"
                        />
                      </div>
                      {caregivers.length > 0 && (
                        <div>
                          <label className="block text-xs text-slate-300 mb-1.5">Initial Caregiver</label>
                          <select
                            value={assignedCaregiverId}
                            onChange={(e) => setAssignedCaregiverId(e.target.value)}
                            className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2.5 text-sm text-white"
                          >
                            <option value="">None (Link later)</option>
                            {caregivers.map((cg) => (
                              <option key={cg.id} value={cg.id}>
                                {cg.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  {role === 'caregiver' && (
                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">Care Specialty</label>
                      <input
                        type="text"
                        value={specialty}
                        onChange={(e) => setSpecialty(e.target.value)}
                        placeholder="e.g., Critical Care Nursing"
                        className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2.5 text-sm text-white"
                      />
                    </div>
                  )}

                  {role === 'doctor' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-slate-300 mb-1.5">
                            Medical Registration Number
                          </label>
                          <div className="relative">
                            <FileBadge2 className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                            <input
                              type="text"
                              required
                              value={medicalRegistrationNumber}
                              onChange={(e) => setMedicalRegistrationNumber(e.target.value)}
                              placeholder="MED-2026-XXXX"
                              className="w-full rounded-xl bg-[#070C16] border border-white/15 pl-10 pr-3 py-2.5 text-sm text-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs text-slate-300 mb-1.5">
                            Hospital or Clinic Name
                          </label>
                          <div className="relative">
                            <Building2 className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                            <input
                              type="text"
                              required
                              value={hospitalClinicName}
                              onChange={(e) => setHospitalClinicName(e.target.value)}
                              placeholder="Hospital / Clinic"
                              className="w-full rounded-xl bg-[#070C16] border border-white/15 pl-10 pr-3 py-2.5 text-sm text-white"
                            />
                          </div>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1.5">
                          Medical Specialty (Optional)
                        </label>
                        <input
                          type="text"
                          value={specialty}
                          onChange={(e) => setSpecialty(e.target.value)}
                          placeholder="e.g., Neurology / ICU"
                          className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2.5 text-sm text-white"
                        />
                      </div>
                    </div>
                  )}

                  {role === 'family_member' && (
                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">
                        Relationship with Patient
                      </label>
                      <div className="relative">
                        <Heart className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                        <input
                          type="text"
                          required
                          value={relationshipWithPatient}
                          onChange={(e) => setRelationshipWithPatient(e.target.value)}
                          placeholder="e.g., Spouse, Daughter, Son, Sibling"
                          className="w-full rounded-xl bg-[#070C16] border border-white/15 pl-10 pr-3 py-2.5 text-sm text-white"
                        />
                      </div>
                    </div>
                  )}

                  {role !== 'patient' && (
                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">
                        Patient Invitation Code (Optional — requires patient approval)
                      </label>
                      <input
                        type="text"
                        value={patientInviteCode}
                        onChange={(e) => setPatientInviteCode(e.target.value)}
                        placeholder="e.g., GV-MAYA26"
                        className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2.5 text-sm text-white font-mono"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 6 characters"
                        className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2.5 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">
                        Confirm Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat password"
                        className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2.5 text-sm text-white"
                      />
                    </div>
                  </div>
                </>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="gv-btn-primary w-full py-3.5 text-sm"
              >
                {submitting
                  ? 'Authenticating...'
                  : mode === 'login'
                  ? `${activeRoleObj.label} Login`
                  : `Register as ${activeRoleObj.label}`}
                <ArrowRight className="w-4 h-4" />
              </button>

              {mode === 'login' && (
                <div className="text-center text-xs text-slate-400">
                  Need a {activeRoleObj.label} account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError('');
                    }}
                    className="text-[#20D6C2] hover:underline font-medium"
                  >
                    Create one here
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
