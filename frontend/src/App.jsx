import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { AccessibilityProvider } from './context/AccessibilityContext';
import { EyeTrackingProvider } from './context/EyeTrackingContext';
import ProtectedRoute from './components/ProtectedRoute';
import GazeCursorOverlay from './components/GazeCursorOverlay';
import CalibrationModal from './components/CalibrationModal';

import LandingPage from './pages/LandingPage';
import AuthPage from './pages/AuthPage';
import PatientDashboard from './pages/PatientDashboard';
import EyeWorkspacePage from './pages/EyeWorkspacePage';
import CaregiverDashboard from './pages/CaregiverDashboard';
import DoctorDashboard from './pages/DoctorDashboard';
import FamilyDashboard from './pages/FamilyDashboard';
import EmergencyManagementPage from './pages/EmergencyManagementPage';
import HistoryPage from './pages/HistoryPage';
import PatientProfilePage from './pages/PatientProfilePage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AuthProvider>
        <SocketProvider>
          <AccessibilityProvider>
            <EyeTrackingProvider>
              <GazeCursorOverlay />
              <CalibrationModal />
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<AuthPage defaultMode="login" />} />
                <Route path="/register" element={<AuthPage defaultMode="register" />} />

                <Route
                  path="/patient/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['patient']}>
                      <PatientDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/patient/workspace"
                  element={
                    <ProtectedRoute allowedRoles={['patient']}>
                      <EyeWorkspacePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/caregiver/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['caregiver']}>
                      <CaregiverDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/doctor/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['doctor']}>
                      <DoctorDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/family/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['family_member']}>
                      <FamilyDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/caregiver/emergencies"
                  element={
                    <ProtectedRoute allowedRoles={['caregiver', 'doctor', 'family_member']}>
                      <EmergencyManagementPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/history"
                  element={
                    <ProtectedRoute allowedRoles={['patient', 'caregiver', 'doctor', 'family_member']}>
                      <HistoryPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/profile"
                  element={
                    <ProtectedRoute allowedRoles={['patient']}>
                      <PatientProfilePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <ProtectedRoute allowedRoles={['patient', 'caregiver', 'doctor', 'family_member']}>
                      <SettingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </EyeTrackingProvider>
          </AccessibilityProvider>
        </SocketProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
