# live-cursors

Real-time collaborative cursor tracker. Open multiple browser tabs, see each other's cursors moving in real time with names and colors. Built with raw WebSockets and vanilla JavaScript — no frameworks, no build step.

## Quick Start

```bash
npm install
npm start
```

Open `http://localhost:3000` in multiple tabs. Enter a name in each tab, then move your mouse.

## How It Works

### Connection Sequence

```
┌──────────┐                  ┌──────────────┐                  ┌──────────┐
│ Client A │                  │   Server     │                  │ Client B │
└────┬─────┘                  └──────┬───────┘                  └────┬─────┘
     │                              │                               │
     │  WebSocket connect           │                               │
     │─────────────────────────────>│                               │
     │                              │                               │
     │  { type: "init", id, color } │                               │
     │<─────────────────────────────│                               │
     │                              │                               │
     │  { type: "name", name }      │                               │
     │─────────────────────────────>│                               │
     │                              │                               │
     │  { type: "name_ack" }        │                               │
     │<─────────────────────────────│                               │
     │                              │                               │
     │                              │  WebSocket connect            │
     │                              │<──────────────────────────────│
     │                              │                               │
     │                              │  { type: "init", id, color }  │
     │                              │──────────────────────────────>│
     │                              │                               │
     │  { type: "user_joined", B }  │                               │
     │<─────────────────────────────│                               │
     │                              │                               │
     │  { type: "cursor", x, y }    │                               │
     │─────────────────────────────>│                               │
     │                              │                               │
     │                              │  { type: "cursor", A, x, y }  │
     │                              │──────────────────────────────>│
     │                              │                               │
     │  WebSocket close             │                               │
     │─────────────────────────────>│                               │
     │                              │                               │
     │                              │  { type: "user_left", A }     │
     │                              │──────────────────────────────>│
     │                              │                               │
```

## Features

- **Random color assignment** — each client gets a unique color from a curated palette
- **SVG cursor rendering** — other users' cursors are rendered as arrows with name labels
- **Smooth interpolation** — cursor positions are lerped for fluid animation
- **Auto-reconnect** — exponential backoff: 1s, 2s, 4s, 8s, 15s, 30s
- **Connection status indicator** — shows connected / reconnecting / disconnected
- **Heartbeat** — server pings every 30s, drops unresponsive clients after 10s
- **Capped frame rate** — mouse events throttled to ~30fps

## API

The server uses a JSON-based protocol over WebSocket:

### Server → Client

| Type          | Payload                                     | Description                          |
|---------------|---------------------------------------------|--------------------------------------|
| `init`        | `{ type, id, color }`                       | Assigned on connection               |
| `name_ack`    | `{ type, name }`                            | Confirms name registration            |
| `user_joined` | `{ type, id, name, color }`                 | New client connected                  |
| `user_left`   | `{ type, id }`                              | Client disconnected                   |
| `cursor`      | `{ type, id, name, color, x, y }`           | Cursor position from another client  |

### Client → Server

| Type     | Payload                   | Description          |
|----------|---------------------------|----------------------|
| `name`   | `{ type, name }`          | Set display name     |
| `cursor` | `{ type, x, y }`          | Send cursor position |

## Health Check

```bash
curl http://localhost:3000/health
# { "status": "ok", "connections": 3 }
```

## License

MIT
