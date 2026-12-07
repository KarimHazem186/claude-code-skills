// Realtime chat between buyers and sellers. Runs as its own process on port 4000.
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.SITE_URL } });
io.on('connection', (socket) => {
  socket.on('message', (msg) => io.to(msg.room).emit('message', msg));
  socket.on('join', (room) => socket.join(room));
});
server.listen(process.env.CHAT_PORT || 4000);
