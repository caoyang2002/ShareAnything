"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { v4 as uuidv4 } from "uuid";
import * as Y from "yjs";
import { Code, Wifi, WifiOff } from "lucide-react";
import CodeEditor from "@/components/CodeEditor";
import UserList from "@/components/UserList";
import ShareButton from "@/components/ShareButton";
import FileGallery from "@/components/FileGallery";
import { User, SocketMessage, SharedFile } from "@/types";
import {
  REMOTE_EDIT_ORIGIN,
  base64ToUpdate,
  updateToBase64,
} from "@/lib/collab";

const USER_COLORS = [
  "#FF6B6B",
  "#4ECDC4",
  "#45B7D1",
  "#96CEB4",
  "#FECA57",
  "#FF9FF3",
  "#54A0FF",
  "#5F27CD",
];

export default function EditorPage() {
  const params = useParams();
  const sessionId = params.id as string;

  const [yDoc] = useState(() => new Y.Doc());
  const yText = yDoc.getText("content");
  const [users, setUsers] = useState<User[]>([]);
  const [files, setFiles] = useState<SharedFile[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [language, setLanguage] = useState("javascript");
  const socketRef = useRef<WebSocket | null>(null);
  const cursorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCursorRef = useRef<{ line: number; column: number } | null>(null);
  const lastCursorRef = useRef<string>("");

  // 初始化用户
  useEffect(() => {
    const userId = uuidv4();
    const userName = `用户${Math.floor(Math.random() * 1000)}`;
    const userColor =
      USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)];

    setCurrentUser({
      id: userId,
      name: userName,
      color: userColor,
    });
  }, []);

  // 处理 WebSocket 消息
  const handleWebSocketMessage = useCallback((message: SocketMessage) => {
    switch (message.type) {
      case "yjs-state":
      case "yjs-update":
        if (message.update) {
          try {
            Y.applyUpdate(
              yDoc,
              base64ToUpdate(message.update),
              REMOTE_EDIT_ORIGIN
            );
          } catch (error) {
            console.error("无法应用协同编辑更新:", error);
          }
        }
        break;
      case "user-update":
        if (message.user) {
          setUsers((prev) => {
            const filtered = prev.filter((u) => u.id !== message.user!.id);
            return [...filtered, message.user!];
          });
        }
        break;
      case "user-list-update":
        setUsers(message.users || []);
        break;
      case "leave":
        if (message.userId) {
          setUsers((prev) => prev.filter((u) => u.id !== message.userId));
        }
        break;
      case "cursor-change":
        if (message.userId && message.cursor) {
          setUsers((prev) =>
            prev.map((user) =>
              user.id === message.userId
                ? { ...user, cursor: message.cursor }
                : user
            )
          );
        }
        break;
      case "file-list-update":
        if (message.files) {
          setFiles(message.files);
        }
        break;
    }
  }, [yDoc]);

  // 连接 WebSocket
  useEffect(() => {
    if (!currentUser) return;

    let mounted = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let socket: WebSocket | null = null;

    const connectWebSocket = () => {
      if (!mounted) return;

      const ip = window.location.hostname;
      const port = process.env.NEXT_PUBLIC_WS_PORT || "3457";
      socket = new WebSocket(`ws://${ip}:${port}`);
      socketRef.current = socket;

      socket.onopen = () => {
        if (!mounted) return;
        setIsConnected(true);

        const joinMessage: SocketMessage = {
          type: "join",
          sessionId,
          user: currentUser,
        };
        socket?.send(JSON.stringify(joinMessage));

        // 合并本地状态，兼容断线重连时尚未发送的编辑
        const localState = Y.encodeStateAsUpdate(yDoc);
        socket?.send(
          JSON.stringify({
            type: "yjs-update",
            sessionId,
            update: updateToBase64(localState),
          })
        );
      };

      socket.onmessage = (event) => {
        try {
          const message: SocketMessage = JSON.parse(event.data);
          handleWebSocketMessage(message);
        } catch (error) {
          console.error("Error parsing message:", error);
        }
      };

      socket.onclose = () => {
        if (!mounted) return;
        setIsConnected(false);
        socketRef.current = null;
        reconnectTimer = setTimeout(connectWebSocket, 2000);
      };

      socket.onerror = (error) => {
        console.error("WebSocket error:", error);
      };
    };

    const startConnection = async () => {
      try {
        await fetch('/api/socket');
      } catch (error) {
        console.warn('WebSocket server initialization failed:', error);
      }
      if (mounted) {
        connectWebSocket();
      }
    };

    void startConnection();

    return () => {
      mounted = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);

      if (socket && socket.readyState === WebSocket.OPEN) {
        const leaveMessage: SocketMessage = {
          type: "leave",
          sessionId,
          userId: currentUser.id,
        };
        socket.send(JSON.stringify(leaveMessage));
        socket.close();
      }
      socketRef.current = null;
    };
  }, [currentUser, sessionId, handleWebSocketMessage, yDoc]);

  // 本地 Yjs 文档变化 -> 发送增量更新
  useEffect(() => {
    const handleUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === REMOTE_EDIT_ORIGIN) return;

      const ws = socketRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "yjs-update",
            sessionId,
            update: updateToBase64(update),
          } satisfies SocketMessage)
        );
      }
    };

    yDoc.on("update", handleUpdate);
    return () => yDoc.off("update", handleUpdate);
  }, [yDoc, sessionId]);

  const handleCursorChange = useCallback(
    (line: number, column: number) => {
      const cursorKey = `${line}:${column}`;
      if (lastCursorRef.current === cursorKey) return;

      pendingCursorRef.current = { line, column };
      if (cursorTimerRef.current) return;

      cursorTimerRef.current = setTimeout(() => {
        cursorTimerRef.current = null;
        const pending = pendingCursorRef.current;
        const ws = socketRef.current;

        if (
          pending &&
          ws &&
          ws.readyState === WebSocket.OPEN &&
          currentUser
        ) {
          const message: SocketMessage = {
            type: "cursor-change",
            sessionId,
            userId: currentUser.id,
            cursor: pending,
          };
          lastCursorRef.current = `${pending.line}:${pending.column}`;
          ws.send(JSON.stringify(message));
        }
      }, 80);
    },
    [currentUser, sessionId]
  );

  useEffect(() => {
    return () => {
      if (cursorTimerRef.current) clearTimeout(cursorTimerRef.current);
    };
  }, []);

  const handleFileUpload = useCallback(
    (file: SharedFile) => {
      const ws = socketRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        const message: SocketMessage = {
          type: "file-upload",
          sessionId,
          file,
        };
        ws.send(JSON.stringify(message));
      } else {
        alert("尚未连接到共享会话，请稍后再试");
      }
    },
    [sessionId]
  );

  const handleFileDelete = useCallback(
    (fileId: string) => {
      const ws = socketRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        const message: SocketMessage = {
          type: "file-delete",
          sessionId,
          fileId,
        };
        ws.send(JSON.stringify(message));
      }
    },
    [sessionId]
  );

  if (!currentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-b-2 border-blue-600" />
          <p className="mt-4 text-sm text-slate-500">初始化中...</p>
        </div>
      </div>
    );
  }

  const otherUsers = users.filter((user) => user.id !== currentUser.id);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3 px-3 py-2.5 lg:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
              <Code className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold leading-tight text-slate-900">
                Share Anything
              </h1>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                <span className="truncate">会话 {sessionId.slice(0, 8)}</span>
                {isConnected ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-600">
                    <Wifi className="h-3 w-3" /> 已连接
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-1.5 py-0.5 font-medium text-rose-600">
                    <WifiOff className="h-3 w-3" /> 连接中
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <label className="hidden items-center gap-1.5 text-xs text-slate-500 sm:flex">
              <span className="hidden md:inline">语言</span>
              <select
                value={language}
                onChange={(event) => setLanguage(event.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 shadow-sm outline-none transition focus:border-blue-400"
              >
                <option value="javascript">JavaScript</option>
                <option value="typescript">TypeScript</option>
                <option value="python">Python</option>
                <option value="java">Java</option>
                <option value="cpp">C++</option>
                <option value="go">Go</option>
                <option value="rust">Rust</option>
                <option value="html">HTML</option>
                <option value="css">CSS</option>
              </select>
            </label>
            <ShareButton sessionId={sessionId} variant="inline" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1680px] px-3 py-3 lg:px-5 lg:py-4">
        <div className="grid grid-cols-1 gap-4 lg:h-[calc(100vh-88px)] lg:grid-cols-12">
          {/* 左侧：文件瀑布流 + 分类筛选 */}
          <div className="h-[72vh] min-h-0 lg:col-span-5 lg:h-auto">
            <FileGallery
              files={files}
              onFileUpload={handleFileUpload}
              onFileDelete={handleFileDelete}
              currentUserId={currentUser.id}
            />
          </div>

          {/* 中间：协作编辑器 */}
          <section className="flex min-h-[440px] flex-col gap-3 lg:col-span-4 lg:min-h-0">
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <Code className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">协作编辑器</h2>
                  <p className="text-xs text-slate-400">
                    {isConnected ? "实时同步中" : "等待连接"}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-slate-500">
                {language}
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-hidden rounded-2xl shadow-sm">
              <CodeEditor
                yText={yText}
                onCursorChange={handleCursorChange}
                language={language}
                users={otherUsers}
                readOnly={!isConnected}
              />
            </div>
          </section>

          {/* 右侧：在线用户 */}
          <div className="min-h-0 lg:col-span-3">
            <UserList
              users={[currentUser, ...otherUsers]}
              currentUserId={currentUser.id}
              className="h-full"
            />
          </div>
        </div>
      </main>
    </div>
  );
}
