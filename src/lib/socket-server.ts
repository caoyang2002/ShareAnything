import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import {
  applySessionUpdate,
  cleanupYjsDocs,
  getSessionDoc,
  getSessionStateUpdate,
} from "./yjs-server";
import { SocketMessage } from "@/types";

let wss: WebSocketServer | null = null;
const sessionClients = new Map<string, Set<WebSocket>>();

export function initializeWebSocketServer() {
  if (wss) return wss;

  if (process.env.NODE_ENV == "production") {
    console.log("[Socket Server] 生产模式");
    if (process.env.NEXT_PUBLIC_WS_PORT === undefined) {
      console.log("[Socket Server] 配置错误");
      return;
    }
  }

  const port = process.env.NEXT_PUBLIC_WS_PORT;
  console.log("WS PORT:", port);
  const ws_port: number = Number(port);

  wss = new WebSocketServer({ port: ws_port });

  wss.on("connection", (ws: WebSocket) => {
    let currentSessionId: string | null = null;
    let currentUserId: string | null = null;

    ws.on("message", (data) => {
      try {
        const message: SocketMessage = JSON.parse(data.toString());

        switch (message.type) {
          case "join":
            handleJoin(message);
            break;
          case "leave":
            handleLeave(message);
            break;
          case "content-change":
            handleContentChange(message);
            break;
          case "yjs-state":
            handleYjsState(message);
            break;
          case "yjs-update":
            handleYjsUpdate(message);
            break;
          case "cursor-change":
            handleCursorChange(message);
            break;
          case "file-upload":
            handleFileUpload(message);
            break;
          case "file-delete":
            handleFileDelete(message);
            break;
        }
      } catch (error) {
        console.error("Error processing message:", error);
      }
    });

    ws.on("close", () => {
      if (currentSessionId) {
        removeClientFromSession(currentSessionId, ws);
      }
      if (currentSessionId && currentUserId) {
        storage.removeUser(currentSessionId, currentUserId);
        broadcastToSession(currentSessionId, {
          type: "leave",
          sessionId: currentSessionId,
          userId: currentUserId,
        });
      }
    });

    function handleJoin(message: SocketMessage) {
      if (!message.sessionId || !message.user) return;

      currentSessionId = message.sessionId;
      currentUserId = message.user.id;

      let session = storage.getSession(message.sessionId);
      if (!session) {
        session = storage.createSession(message.sessionId);
      }

      addClientToSession(message.sessionId, ws);
      storage.addUser(message.sessionId, message.user);

      // 发送当前内容给新用户（保留旧协议兼容）
      ws.send(
        JSON.stringify({
          type: "content-change",
          sessionId: message.sessionId,
          content: session.content,
        })
      );

      // 发送 Yjs 文档状态，用于协同编辑
      getSessionDoc(message.sessionId);
      ws.send(
        JSON.stringify({
          type: "yjs-state",
          sessionId: message.sessionId,
          update: getSessionStateUpdate(message.sessionId),
        })
      );

      // 发送当前文件列表给新用户
      ws.send(
        JSON.stringify({
          type: "file-list-update",
          sessionId: message.sessionId,
          files: storage.getFiles(message.sessionId),
        })
      );

      // 发送当前在线用户列表给新用户
      ws.send(
        JSON.stringify({
          type: "user-list-update",
          sessionId: message.sessionId,
          users: storage.getUsers(message.sessionId),
        })
      );

      // 广播新用户加入
      broadcastToSession(
        message.sessionId,
        {
          type: "user-update",
          sessionId: message.sessionId,
          user: message.user,
        },
        ws
      );
    }

    function handleLeave(message: SocketMessage) {
      if (!message.sessionId || !message.userId) return;

      storage.removeUser(message.sessionId, message.userId);
      broadcastToSession(message.sessionId, message);
    }

    function handleContentChange(message: SocketMessage) {
      if (!message.sessionId || message.content === undefined) return;

      storage.updateContent(message.sessionId, message.content);
      broadcastToSession(message.sessionId, message, ws);
    }

    function handleYjsState(message: SocketMessage) {
      if (!message.sessionId) return;

      ws.send(
        JSON.stringify({
          type: "yjs-state",
          sessionId: message.sessionId,
          update: getSessionStateUpdate(message.sessionId),
        })
      );
    }

    function handleYjsUpdate(message: SocketMessage) {
      if (!message.sessionId || !message.update) return;

      if (applySessionUpdate(message.sessionId, message.update)) {
        broadcastToSession(
          message.sessionId,
          {
            type: "yjs-update",
            sessionId: message.sessionId,
            update: message.update,
          },
          ws
        );
      }
    }

    function handleCursorChange(message: SocketMessage) {
      if (!message.sessionId || !message.userId || !message.cursor) return;

      storage.updateUserCursor(
        message.sessionId,
        message.userId,
        message.cursor
      );
      broadcastToSession(message.sessionId, message, ws);
    }

    function handleFileUpload(message: SocketMessage) {
      if (!message.sessionId || !message.file) return;

      storage.addFile(message.sessionId, message.file);

      broadcastToSession(message.sessionId, {
        type: "file-list-update",
        sessionId: message.sessionId,
        files: storage.getFiles(message.sessionId),
      });
    }

    function handleFileDelete(message: SocketMessage) {
      if (!message.sessionId || !message.fileId) return;

      storage.removeFile(message.sessionId, message.fileId);

      broadcastToSession(message.sessionId, {
        type: "file-list-update",
        sessionId: message.sessionId,
        files: storage.getFiles(message.sessionId),
      });
    }
  });

  // 定期清理
  setInterval(() => {
    storage.cleanup();
    cleanupYjsDocs();
  }, 60000); // 每分钟清理一次

  return wss;
}

function addClientToSession(sessionId: string, ws: WebSocket) {
  const clients = sessionClients.get(sessionId) || new Set<WebSocket>();
  clients.add(ws);
  sessionClients.set(sessionId, clients);
}

function removeClientFromSession(sessionId: string, ws: WebSocket) {
  const clients = sessionClients.get(sessionId);
  if (!clients) return;
  clients.delete(ws);
  if (clients.size === 0) {
    sessionClients.delete(sessionId);
  }
}

function broadcastToSession(
  sessionId: string,
  message: SocketMessage,
  excludeWs?: WebSocket
) {
  const clients = sessionClients.get(sessionId);
  if (!clients) return;

  const messageStr = JSON.stringify(message);

  clients.forEach((client) => {
    if (client !== excludeWs && client.readyState === WebSocket.OPEN) {
      client.send(messageStr);
    }
  });
}
