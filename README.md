# GazeVoice AI — Assistive Eye-Gaze Communication & Emergency Alert System

GazeVoice AI is a full-stack assistive communication web application designed for patients experiencing paralysis, ALS, severe stroke, spinal cord injuries, or ICU mobility loss. It runs on a standard laptop or smartphone webcam using local browser-based MediaPipe Face Landmarker processing, browser SpeechSynthesis text-to-speech, and real-time caregiver emergency alerting over Socket.IO and SQLite.

> **Clinical & Safety Notice:** GazeVoice AI is an assistive communication prototype, **not** a certified medical device. Never rely on it as the sole emergency call channel. Always maintain a physical call bell or emergency telephone backup.

## Architecture

- **Frontend (`/frontend`)**: React 18, Vite, Tailwind CSS, Framer Motion, Lucide React, `@mediapipe/tasks-vision` (local WASM + `face_landmarker.task`), browser `SpeechSynthesis` API, `socket.io-client`.
- **Backend (`/backend`)**: Node.js Express, Socket.IO, built-in `node:sqlite`, `bcryptjs`, JWT authentication.
- **Database**: SQLite stored at `backend/data/gazevoice.db` (auto-initialized & seeded on first start).

## Demo Accounts (Seeded Automatically)

- **Patient**: `patient@gazevoice.ai` / `Patient@123`
- **Caregiver**: `caregiver@gazevoice.ai` / `Caregiver@123`

## Setup & Startup Commands

### 1. Start the Backend Server

```bash
cd backend
npm install
npm start
```

The backend listens on `http://localhost:5000` (health check: `GET /api/health`).

### 2. Start the Frontend Application

In a separate terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in a modern browser (Chrome or Edge recommended for webcam + MediaPipe WebAssembly + SpeechSynthesis).

*(Note on Windows PowerShell if script execution policy blocks `npm`: use `npm.cmd install` / `npm.cmd run dev`.)*
