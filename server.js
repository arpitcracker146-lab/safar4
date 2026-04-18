const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

app.get('/health', (req, res) => {
  res.json({ activeVehicles: vehicles.size });
});

// Store active vehicles
const vehicles = new Map();

// Geofence Map Box
const MR10_BOUNDS = {
  minLat: 22.744,
  maxLat: 22.762,
  minLng: 75.872,
  maxLng: 75.912
};

function isInsideZone(lat, lng) {
  return lat >= MR10_BOUNDS.minLat && lat <= MR10_BOUNDS.maxLat &&
         lng >= MR10_BOUNDS.minLng && lng <= MR10_BOUNDS.maxLng;
}

io.on('connection', (socket) => {
  console.log(`Vehicle connected: ${socket.id}`);

  socket.on('positionUpdate', (data) => {
    const { vehicleId, latitude, longitude, speed, heading } = data;
    
    if (!isInsideZone(latitude, longitude)) {
      socket.emit('outsideZone', { message: 'You are outside the MR-10 SAFAR zone. Please enter from the designated toll entry point.' });
      return;
    }

    vehicles.set(socket.id, {
      vehicleId,
      latitude,
      longitude,
      speed,
      heading,
      lastSeen: Date.now()
    });

    // Broadcast all peers to everyone
    io.emit('peersUpdate', Array.from(vehicles.values()));
  });

  socket.on('sosAlert', (data) => {
    // Broadcast SOS to all except sender
    socket.broadcast.emit('sosAlert', {
      vehicleId: data.vehicleId,
      latitude: data.latitude,
      longitude: data.longitude,
      message: '🚨 EMERGENCY SOS IN YOUR AREA! 🚨'
    });
  });

  socket.on('disconnect', () => {
    console.log(`Vehicle disconnected: ${socket.id}`);
    vehicles.delete(socket.id);
    io.emit('peersUpdate', Array.from(vehicles.values()));
  });
});

// Periodic cleanup of stale vehicles (e.g., 30 seconds no update)
setInterval(() => {
  const now = Date.now();
  let changed = false;
  for (const [id, data] of vehicles.entries()) {
    if (now - data.lastSeen > 30000) {
      vehicles.delete(id);
      changed = true;
    }
  }
  if (changed) {
    io.emit('peersUpdate', Array.from(vehicles.values()));
  }
}, 5000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`SAFAR Server running on port ${PORT}`);
});
