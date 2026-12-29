// Artery Engine v0.5.0 — Zero-Idle-Cost Cloudflare Durable Object Hibernation Room & WebRTC Relay
// Supports `/room/<GAME>/<CODE>` and `/room/<CODE>` (up to 4 peers per room), assigns deterministic
// peer indices (`0..3`), forwards WebRTC SDP/ICE offers & lockstep command/checksum frames, and
// hibernates at $0 wall-clock cost when idle.

export class ArteryRoomDO {
  constructor(state) {
    this.state = state;
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }
    const sockets = this.state.getWebSockets();
    if (sockets.length >= 4) {
      return new Response('Room full', { status: 409 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const peerIdx = sockets.length;
    this.state.acceptWebSocket(server, [`peer:${peerIdx}`]);

    try {
      server.send(JSON.stringify({ type: 'welcome', peerIdx, peers: peerIdx + 1 }));
    } catch (_e) {}

    for (const peer of sockets) {
      try {
        peer.send(JSON.stringify({ type: 'peer_join', peerIdx, peers: peerIdx + 1 }));
      } catch (_e) {}
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    for (const peer of this.state.getWebSockets()) {
      if (peer !== ws) {
        try { peer.send(message); } catch (_e) {}
      }
    }
  }

  async webSocketClose(ws) {
    const remaining = this.state.getWebSockets().filter((p) => p !== ws);
    for (const peer of remaining) {
      try { peer.send(JSON.stringify({ type: 'leave', peers: remaining.length })); } catch (_e) {}
    }
    try { ws.close(); } catch (_e) {}
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, service: 'artery-relay', version: '0.5.0' }), {
        headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
      });
    }
    const m = url.pathname.match(/^\/room\/(?:([a-z0-9_-]{2,24})\/)?([A-Z0-9]{4,8})$/i);
    if (!m) return new Response('Not found', { status: 404 });
    const ns = (m[1] || 'default').toLowerCase();
    const code = m[2].toUpperCase();
    const id = env.ARTERY_ROOM.idFromName(`${ns}:${code}`);
    return env.ARTERY_ROOM.get(id).fetch(request);
  },
};
