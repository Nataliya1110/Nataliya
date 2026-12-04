# Green Land Chat

Single-room real-time group chat built with React, Vite and Firebase Realtime Database.

## Features
- Nickname entry (no profile pictures)
- One shared room and persistent message history
- Live message updates
- Timestamps and per-participant read receipts
- Responsive Telegram-inspired dark interface
- Anonymous Firebase Authentication

## Firebase setup
1. In Firebase Console, open **Authentication → Sign-in method** and enable **Anonymous**.
2. In **Realtime Database → Rules**, publish the rules from `database.rules.json`.
3. The Firebase web app configuration is in `src/firebase.js`. The web API key is a public client identifier; database access must be protected by the rules above.

You can publish the rules with Firebase CLI from this project directory:
```bash
firebase deploy --only database
```

## Run locally
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
```

Messages are stored under `greenLandChat/messages`. Each message has a `readBy` map keyed by Firebase anonymous user ID. A participant's read receipt is recorded when the chat is open and the message is received.
