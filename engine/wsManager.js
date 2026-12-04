/**
 * ResumeAuto Engine — WebSocket Real-Time Manager
 * Broadcasts live logs, state changes, analytics, and notifications
 * to connected dashboard clients in real time.
 */

let WebSocket;
try {
  WebSocket = require("ws");
} catch (_) {
  // Graceful fallback if ws is not installed
  WebSocket = null;
}

class WsManager {
  constructor() {
    this.wss = null;
    this.clients = new Map(); // clientId -> { ws, subscriptions: Set, alive: boolean }
    this.heartbeatTimer = null;
    this.nextClientId = 1;
  }

  /**
   * Attach WebSocket server to an existing HTTP server
   * @param {import('http').Server} server 
   */
  initWebSocket(server) {
    if (!WebSocket) {
      console.log("ℹ️  [WsManager] 'ws' package not installed. Running in HTTP polling mode.");
      return null;
    }

    try {
      this.wss = new WebSocket.Server({ server });

      this.wss.on("connection", (ws, req) => {
        const clientId = `ws_${this.nextClientId++}_${Date.now().toString(36)}`;
        const clientInfo = {
          ws,
          subscriptions: new Set(["all"]), // default: subscribe to all channels
          alive: true,
          ip: req.socket.remoteAddress,
        };

        this.clients.set(clientId, clientInfo);

        ws.on("pong", () => {
          clientInfo.alive = true;
        });

        ws.on("message", (raw) => {
          try {
            const data = JSON.parse(raw.toString());
            if (data.action === "subscribe" && Array.isArray(data.channels)) {
              data.channels.forEach(ch => clientInfo.subscriptions.add(ch));
            } else if (data.action === "unsubscribe" && Array.isArray(data.channels)) {
              data.channels.forEach(ch => clientInfo.subscriptions.delete(ch));
            } else if (data.action === "ping") {
              ws.send(JSON.stringify({ type: "pong", time: Date.now() }));
            }
          } catch (_) {}
        });

        ws.on("close", () => {
          this.clients.delete(clientId);
        });

        ws.on("error", () => {
          this.clients.delete(clientId);
        });

        // Send welcome handshake
        this.sendToClient(clientId, {
          type: "welcome",
          clientId,
          connectedClients: this.clients.size,
          timestamp: new Date().toISOString()
        });
      });

      // Heartbeat ping interval every 30s
      this.heartbeatTimer = setInterval(() => {
        for (const [clientId, info] of this.clients.entries()) {
          if (!info.alive) {
            try { info.ws.terminate(); } catch (_) {}
            this.clients.delete(clientId);
            continue;
          }
          info.alive = false;
          try { info.ws.ping(); } catch (_) {
            this.clients.delete(clientId);
          }
        }
      }, 30000);

      if (this.heartbeatTimer.unref) this.heartbeatTimer.unref();

      console.log("⚡ [WsManager] Real-time WebSocket server attached to HTTP server");
      return this.wss;
    } catch (err) {
      console.warn("⚠️  [WsManager] Could not initialize WebSocket server:", err.message);
      return null;
    }
  }

  /**
   * Send JSON message to a specific client
   */
  sendToClient(clientId, payload) {
    const client = this.clients.get(clientId);
    if (client && client.ws.readyState === (WebSocket?.OPEN || 1)) {
      try {
        client.ws.send(JSON.stringify(payload));
        return true;
      } catch (_) {
        this.clients.delete(clientId);
      }
    }
    return false;
  }

  /**
   * Broadcast payload to all clients or clients subscribed to a specific channel
   */
  broadcast(channel, type, data) {
    if (!this.wss || this.clients.size === 0) return 0;
    const msg = JSON.stringify({ type, channel, data, timestamp: new Date().toISOString() });
    let count = 0;

    for (const [clientId, client] of this.clients.entries()) {
      if (client.ws.readyState === (WebSocket?.OPEN || 1)) {
        if (client.subscriptions.has("all") || client.subscriptions.has(channel)) {
          try {
            client.ws.send(msg);
            count++;
          } catch (_) {
            this.clients.delete(clientId);
          }
        }
      }
    }
    return count;
  }

  broadcastLog(logEntry) {
    return this.broadcast("logs", "log", logEntry);
  }

  broadcastState(state) {
    return this.broadcast("state", "state", state);
  }

  broadcastAnalytics(analytics) {
    return this.broadcast("analytics", "analytics", analytics);
  }

  broadcastNotification(notification) {
    return this.broadcast("notifications", "notification", notification);
  }

  getConnectedClients() {
    return this.clients.size;
  }
}

const wsManager = new WsManager();

module.exports = {
  wsManager,
  initWebSocket: (server) => wsManager.initWebSocket(server),
  broadcastLog: (entry) => wsManager.broadcastLog(entry),
  broadcastState: (state) => wsManager.broadcastState(state),
  broadcastAnalytics: (data) => wsManager.broadcastAnalytics(data),
  broadcastNotification: (notif) => wsManager.broadcastNotification(notif),
  getConnectedClients: () => wsManager.getConnectedClients(),
};

/*
CLIENT SNIPPET (Add to frontend HTML):
-----------------------------------------------------------------
let ws;
function connectWebSocket() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${location.host}`);
  ws.onopen = () => console.log('⚡ WebSocket Live Feed Connected');
  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      if (msg.type === 'log') appendLiveLog(msg.data);
      if (msg.type === 'state') updateDashboardState(msg.data);
      if (msg.type === 'notification') showToast(msg.data.title, msg.data.type);
    } catch(e) {}
  };
  ws.onclose = () => setTimeout(connectWebSocket, 3000);
}
connectWebSocket();
-----------------------------------------------------------------
*/

