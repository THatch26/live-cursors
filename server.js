import { WebSocketServer, WebSocket } from 'ws';
import { createServer } from 'http';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
  '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9',
  '#F8C471', '#82E0AA', '#F1948A', '#AED6F1', '#D7BDE2',
];

let colorIndex = 0;
let connectedClients = 0;

const clients = new Map();

function nextColor() {
  const color = COLORS[colorIndex % COLORS.length];
  colorIndex++;
  return color;
}

function logClientCount() {
  console.log(`Clients connected: ${clients.size}`);
}

function heartbeat() {
  this.isAlive = true;
}

const httpServer = createServer((req, res) => {
  if (req.url === '/' || req.url === '/index.html') {
    const html = readFileSync(join(__dirname, 'public', 'index.html'), 'utf-8');
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
  } else if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', connections: clients.size }));
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

const wss = new WebSocketServer({ server: httpServer });

const pingInterval = setInterval(() => {
  for (const [ws] of clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

wss.on('close', () => {
  clearInterval(pingInterval);
});

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', heartbeat);

  const color = nextColor();
  const clientId = crypto.randomUUID();
  let clientName = '';

  clients.set(ws, { id: clientId, name: '', color });
  logClientCount();

  ws.send(JSON.stringify({
    type: 'init',
    id: clientId,
    color,
  }));

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());

      switch (msg.type) {
        case 'name': {
          clientName = msg.name || 'Anonymous';
          const clientData = clients.get(ws);
          if (clientData) {
            clientData.name = clientName;
          }
          ws.send(JSON.stringify({ type: 'name_ack', name: clientName }));

          const joinEvent = {
            type: 'user_joined',
            id: clientId,
            name: clientName,
            color,
          };
          broadcast({ ws, ...joinEvent }, ws);
          break;
        }

        case 'cursor': {
          const payload = {
            type: 'cursor',
            id: clientId,
            name: clientName || 'Anonymous',
            color,
            x: msg.x,
            y: msg.y,
          };
          broadcast(payload, ws);
          break;
        }
      }
    } catch {
      // ignore malformed messages
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
    logClientCount();

    broadcast({
      type: 'user_left',
      id: clientId,
    });
  });

  ws.on('error', () => {
    clients.delete(ws);
    logClientCount();
  });
});

function broadcast(message, exclude) {
  const data = JSON.stringify(message);
  for (const [ws] of clients) {
    if (ws !== exclude && ws.readyState === WebSocket.OPEN) {
      ws.send(data);
    }
  }
}

export function startServer(port, host) {
  const p = port != null ? port : process.env.PORT || 3000;
  const h = host || process.env.HOST || '0.0.0.0';
  httpServer.listen(p, h, () => {
    console.log(`Live cursors server running on http://localhost:${p}`);
  });
  return httpServer;
}

export function stopServer() {
  return new Promise((resolve) => {
    clearInterval(pingInterval);
    for (const [ws] of clients) {
      ws.terminate();
    }
    clients.clear();
    wss.close(() => {
      resolve();
    });
  });
}

export { httpServer, wss };

