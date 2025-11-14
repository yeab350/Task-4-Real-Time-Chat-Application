require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const path = require('path');
const net = require('net');

const authRoutes = require('./routes/auth');
const chatRoutes = require('./routes/chat');
const { verifySocketJWT } = require('./middleware/authSocket');
const Message = require('./models/Message');
const User = require('./models/User');

const app = express();
const server = http.createServer(app);

app.use(express.json());
app.use(cors({ origin: process.env.CLIENT_URL || '*' }));

// Static uploads
app.use('/uploads', express.static(path.join(__dirname, process.env.UPLOAD_DIR || 'uploads')));

app.use('/api/auth', authRoutes);
app.use('/api/chat', chatRoutes);

const io = new Server(server, {
  cors: { origin: process.env.CLIENT_URL || '*' }
});

// Simple in-memory map of online users: userId -> { socketId, user }
const onlineUsers = new Map();

io.use(verifySocketJWT);

io.on('connection', async (socket) => {
  const userId = socket.userId;
  if (userId) {
    try {
      const user = await User.findById(userId).select('name email avatar');
      if (user) {
        socket.user = user;
        onlineUsers.set(userId, { socketId: socket.id, user });
        io.emit('presence', { userId, name: user.name, online: true });
        io.emit('onlineUsers', Array.from(onlineUsers.values()).map(({ user: u }) => ({
          userId: u._id.toString(),
          name: u.name
        })));
      }
    } catch (err) {
      console.error('Failed to load user for socket connection', err);
    }
  }

  socket.on('joinRoom', (room) => {
    socket.join(room);
  });

  socket.on('leaveRoom', (room) => {
    socket.leave(room);
  });

  socket.on('typing', ({ room, typing }) => {
    socket.to(room).emit('typing', { userId, name: socket.user?.name, typing });
  });

  socket.on('message', async (data) => {
    // data: { room, text, toUserId?, attachments?: [] }
    const msg = new Message({
      room: data.room,
      from: userId,
      to: data.to || null,
      text: data.text || '',
      attachments: data.attachments || []
    });
    await msg.save();
    await msg.populate('from', 'name avatar');
    if (msg.to) {
      await msg.populate('to', 'name avatar');
    }

    io.to(data.room).emit('message', {
      _id: msg._id,
      room: msg.room,
      from: msg.from._id,
      fromName: msg.from.name,
      fromAvatar: msg.from.avatar || null,
      to: msg.to ? msg.to._id : null,
      toName: msg.to ? msg.to.name : null,
      text: msg.text,
      attachments: msg.attachments,
      createdAt: msg.createdAt
    });

    // notify recipient if private
    if (msg.to) {
      const online = onlineUsers.get(msg.to._id.toString());
      if (online) {
        io.to(online.socketId).emit('notification', {
          room: msg.room,
          from: msg.from._id,
          fromName: msg.from.name,
          text: msg.text,
          attachments: msg.attachments
        });
      }
    }
  });

  socket.on('disconnect', () => {
    if (userId) {
      onlineUsers.delete(userId);
      io.emit('presence', { userId, online: false });
      io.emit('onlineUsers', Array.from(onlineUsers.values()).map(({ user: u }) => ({
        userId: u._id.toString(),
        name: u.name
      })));
    }
  });
});

let PORT = parseInt(process.env.PORT, 10) || 5000;

function isPortFree(port) {
  return new Promise((resolve) => {
    const tester = net.createServer()
      .once('error', () => resolve(false))
      .once('listening', () => tester.close(() => resolve(true)))
      .listen(port, '0.0.0.0');
  });
}

async function findAvailablePort(start, attempts = 20) {
  let p = start;
  for (let i = 0; i <= attempts; i++) {
    if (await isPortFree(p)) return p;
    p += 1;
  }
  return 0;
}

server.on('error', async (err) => {
  if (err && err.code === 'EADDRINUSE') {
    const next = await findAvailablePort(PORT + 1, 20);
    if (next === 0) {
      console.error('No available port found');
      process.exit(1);
      return;
    }
    PORT = next;
    server.listen(PORT, () => console.log('Server listening on', PORT));
  } else if (err) {
    console.error('Server error:', err);
    process.exit(1);
  }
});

async function start() {
  try {
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/realtime-chat');
    console.log('Connected to MongoDB');
    const target = await findAvailablePort(PORT, 20);
    if (target === 0) {
      console.error('No available port found');
      process.exit(1);
    }
    PORT = target;
    server.listen(PORT, () => {
      const addr = server.address();
      const portOut = typeof addr === 'string' ? addr : addr.port;
      console.log('Server listening on', portOut);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();
