const express = require('express');
const Message = require('../models/Message');
const { authMiddleware } = require('../middleware/auth');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { privateRoomName } = require('../utils/room');

const cloudinaryUrl = process.env.CLOUDINARY_URL || null;

const router = express.Router();

const uploadDir = process.env.UPLOAD_DIR || 'uploads';
const uploadPath = path.resolve(__dirname, '..', uploadDir);
if (!fs.existsSync(uploadPath)) {
  fs.mkdirSync(uploadPath, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadPath);
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + path.extname(file.originalname));
  }
});
const upload = multer({ storage });

// get messages for a room
router.get('/messages/:room', authMiddleware, async (req, res) => {
  const { room } = req.params;
  const messages = await Message.find({ room })
    .sort({ createdAt: 1 })
    .limit(500)
    .populate('from', 'name email avatar')
    .populate('to', 'name email avatar');
  res.json(messages);
});

// create/get private room name for two users
router.post('/private/:userId', authMiddleware, async (req, res) => {
  const otherId = req.params.userId;
  const me = req.user._id;
  if (!otherId || otherId.toString() === me.toString()) {
    return res.status(400).json({ message: 'Invalid user for private chat' });
  }
  const room = privateRoomName(me, otherId);
  res.json({ room });
});

// upload file - supports Cloudinary if CLOUDINARY_URL is provided, otherwise store locally
router.post('/upload', authMiddleware, upload.single('file'), async (req, res) => {
  if (!req.file && !cloudinaryUrl) return res.status(400).json({ message: 'No file uploaded' });
  // If Cloudinary configured, prefer uploading to Cloudinary
  if (cloudinaryUrl) {
    try {
      const cloudinary = require('cloudinary').v2;
      cloudinary.config({ url: cloudinaryUrl });
      const result = await cloudinary.uploader.upload(req.file.path, { resource_type: 'auto' });
      return res.json({ url: result.secure_url });
    } catch (err) {
      console.error('Cloudinary upload failed', err);
      return res.status(500).json({ message: 'Upload failed' });
    }
  }

  const url = `/uploads/${req.file.filename}`;
  res.json({ url });
});

module.exports = router;
