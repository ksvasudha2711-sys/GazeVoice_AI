import React from 'react';
import { Navigate } from 'react-router-dom';
import { getDashboardPathForRole, useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0B1220] text-slate-300">
        <div className="gv-card px-8 py-6 text-center">
          <div className="w-8 h-8 mx-auto mb-3 rounded-full border-2 border-[#20D6C2] border-t-transparent animate-spin" />
          <p className="text-sm font-medium">Loading GazeVoice AI session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getDashboardPathForRole(user.role)} replace />;
  }

  return children;
}
