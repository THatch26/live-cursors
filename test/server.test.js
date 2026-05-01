import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { WebSocket } from 'ws';

let server;
let serverUrl;

beforeAll(async () => {
  const { startServer } = await import('../server.js');
  server = startServer(0, '127.0.0.1');
  await new Promise((resolve) => {
    if (server.listening) resolve();
    else server.once('listening', resolve);
  });
  const addr = server.address();
  serverUrl = `ws://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  const { stopServer } = await import('../server.js');
  await stopServer();
});

function makeClient() {
  const ws = new WebSocket(serverUrl);
  const buffer = [];

  const ready = new Promise((resolve, reject) => {
    ws.on('open', () => resolve());
    ws.on('error', reject);
  });

  ws.on('message', (data) => {
    buffer.push(JSON.parse(data.toString()));
  });

  return {
    ws,
    ready,
    async drain() {
      await ready;
    },
    async expectMessage(predicate, timeout = 2000) {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        for (let i = 0; i < buffer.length; i++) {
          if (predicate(buffer[i])) {
            return buffer.splice(i, 1)[0];
          }
        }
        await new Promise(r => setTimeout(r, 10));
      }
      throw new Error(`Timed out waiting for message. Buffer: ${JSON.stringify(buffer)}`);
    },
    send(obj) {
      ws.send(JSON.stringify(obj));
    },
    close() {
      ws.close();
    },
  };
}

describe('WebSocket Server', () => {
  it('assigns color and id on connection', async () => {
    const client = makeClient();
    await client.ready;
    const msg = await client.expectMessage(m => m.type === 'init');
    expect(msg.id).toBeTruthy();
    expect(msg.color).toBeTruthy();
    client.close();
  });

  it('sets name on name message', async () => {
    const client = makeClient();
    await client.ready;
    await client.expectMessage(m => m.type === 'init');
    client.send({ type: 'name', name: 'Alice' });
    const ack = await client.expectMessage(m => m.type === 'name_ack');
    expect(ack.name).toBe('Alice');
    client.close();
  });

  it('broadcasts user_joined to other clients', async () => {
    const alice = makeClient();
    await alice.ready;
    await alice.expectMessage(m => m.type === 'init');
    alice.send({ type: 'name', name: 'Alice' });
    await alice.expectMessage(m => m.type === 'name_ack');

    const bob = makeClient();
    await bob.ready;
    await bob.expectMessage(m => m.type === 'init');
    bob.send({ type: 'name', name: 'Bob' });
    await bob.expectMessage(m => m.type === 'name_ack');

    const joined = await alice.expectMessage(m => m.type === 'user_joined' && m.name === 'Bob');
    expect(joined.color).toBeTruthy();

    alice.close();
    bob.close();
  });

  it('broadcasts cursor positions to other clients', async () => {
    const alice = makeClient();
    await alice.ready;
    await alice.expectMessage(m => m.type === 'init');
    alice.send({ type: 'name', name: 'Alice' });
    await alice.expectMessage(m => m.type === 'name_ack');

    const bob = makeClient();
    await bob.ready;
    await bob.expectMessage(m => m.type === 'init');
    bob.send({ type: 'name', name: 'Bob' });
    await bob.expectMessage(m => m.type === 'name_ack');
    await alice.expectMessage(m => m.type === 'user_joined' && m.name === 'Bob');

    alice.send({ type: 'cursor', x: 100, y: 200 });

    const cursorMsg = await bob.expectMessage(m => m.type === 'cursor');
    expect(cursorMsg.x).toBe(100);
    expect(cursorMsg.y).toBe(200);

    alice.close();
    bob.close();
  });

  it('does not broadcast cursor back to sender', async () => {
    const alice = makeClient();
    await alice.ready;
    await alice.expectMessage(m => m.type === 'init');
    alice.send({ type: 'name', name: 'Alice' });
    await alice.expectMessage(m => m.type === 'name_ack');

    alice.send({ type: 'cursor', x: 50, y: 60 });

    let receivedOwn = false;
    try {
      await alice.expectMessage(m => {
        if (m.type === 'cursor') { receivedOwn = true; return true; }
        return false;
      }, 500);
    } catch {
      // expected timeout
    }

    expect(receivedOwn).toBe(false);
    alice.close();
  });

  it('broadcasts user_left on disconnect', async () => {
    const alice = makeClient();
    await alice.ready;
    await alice.expectMessage(m => m.type === 'init');
    alice.send({ type: 'name', name: 'Alice' });
    await alice.expectMessage(m => m.type === 'name_ack');

    const bob = makeClient();
    await bob.ready;
    await bob.expectMessage(m => m.type === 'init');
    bob.send({ type: 'name', name: 'Bob' });
    await bob.expectMessage(m => m.type === 'name_ack');
    await alice.expectMessage(m => m.type === 'user_joined' && m.name === 'Bob');

    bob.close();

    const leftMsg = await alice.expectMessage(m => m.type === 'user_left');
    expect(leftMsg.id).toBeTruthy();

    alice.close();
  });

  it('serves health endpoint', async () => {
    const addr = server.address();
    const res = await fetch(`http://${addr.address === '127.0.0.1' ? '127.0.0.1' : 'localhost'}:${addr.port}/health`);
    const body = await res.json();
    expect(body.status).toBe('ok');
  });
});
