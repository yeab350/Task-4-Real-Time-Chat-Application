const jwt = require('jsonwebtoken');

function verifySocketJWT(socket, next) {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  if (!token) return next();
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'secret');
    socket.userId = payload.id;
    next();
  } catch (err) {
    next();
  }
}

module.exports = { verifySocketJWT };
