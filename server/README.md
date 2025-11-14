## Realtime Chat Server

Express/MongoDB backend for the realtime chat application. Handles authentication, REST endpoints, file uploads, and Socket.IO events for messaging, presence, notifications, and typing indicators.

### Prerequisites
- Node.js 18+
- MongoDB instance (local default: `mongodb://localhost:27017/realtime-chat`)

### Environment Variables
Create a `.env` file using `.env.sample` as a base:

```
PORT=5000
CLIENT_URL=http://localhost:5173
MONGO_URI=mongodb://localhost:27017/realtime-chat
JWT_SECRET=super-secret-key
UPLOAD_DIR=uploads
# Optional Cloudinary URL enables remote storage for attachments
# CLOUDINARY_URL=cloudinary://<key>:<secret>@<cloud-name>
```

### Installation
```
npm install
```

### Available Scripts
- `npm run dev` – start the API with Nodemon and Socket.IO
- `npm start` – start the API without auto-reload
- `npm test` – run deterministic room utility tests

### Key Endpoints
- `POST /api/auth/signup` – create account (validation enforced)
- `POST /api/auth/login` – authenticate and retrieve JWT
- `GET /api/auth/me` – fetch profile from JWT
- `GET /api/auth/users` – other users (excludes requester)
- `GET /api/chat/messages/:room` – room history (populated with names/avatars)
- `POST /api/chat/private/:userId` – deterministic private room name
- `POST /api/chat/upload` – upload attachments (Cloudinary aware)

### Socket Events
- `message` – persisted messages broadcast with metadata
- `typing` – typing indicator with sender name
- `presence` & `onlineUsers` – online/offline tracking
- `notification` – private message alerts to recipients

### Notes
- Attachments store locally under `UPLOAD_DIR` unless Cloudinary is configured.
- Presence and typing data rely on JWT-authenticated sockets; ensure the client sends the token via `auth`.
