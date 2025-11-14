## Realtime Chat Client

React + Vite front end for the realtime chat application. Handles authentication flows, global/private rooms, presence indicators, typing status, notifications, and file attachments.

### Prerequisites
- Node.js 18+
- Matching backend running locally (default: `http://localhost:5000`)

### Environment Variables
Create a `.env` file (see `.env.sample`) and set URLs to match your environment:

```
VITE_API_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
```

### Installation
```
npm install
```

### Available Scripts
- `npm run dev` – start Vite dev server (default port `5173`)
- `npm run build` – production build with Vite
- `npm run preview` – preview built assets locally

### Features
- JWT-based login/signup storing tokens in `localStorage`
- Auto-fetch `/auth/me` and `/auth/users` on load (redirects to login on 401)
- Global channels (`global`, `random`) plus deterministic private rooms
- Join or create ad-hoc public rooms (persisted locally for quick re-entry)
- Presence badges and typing indicators fed by Socket.IO events
- In-app notifications for private messages and status changes
- Attachment uploader (images render inline; other files offered as downloads)
- Inline message search with quick clear
- One-click logout button that disconnects the active socket session

### Usage Flow
1. Start the backend (`npm run dev` in `/server`).
2. Start the client (`npm run dev`).
3. Register or log in, open `/chat`, and select users/rooms to begin messaging.
4. Use the Rooms panel to join existing channels or create a new hashtag (e.g., `project-alpha`) to collaborate instantly.
5. Use two browsers/incognito windows to observe presence, typing, notifications, and the live search filter.

### Notes
- The client expects a valid JWT; if missing/expired it navigates to `/login`.
- Attachment uploads rely on the server’s `/api/chat/upload` route and honor Cloudinary when configured on the backend.
