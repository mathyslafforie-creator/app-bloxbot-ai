import { createServer, type Server } from "node:http";
import { timingSafeEqual } from "node:crypto";

export interface LocalBridgeTask {
  id: string;
  instruction: string;
  studioId: string;
  placeId: string;
}

const HOST = "127.0.0.1";
const PORT = 43127;
const MAX_BODY = 24_000;

type TaskResult = { id: string; status: "accepted" | "completed" | "failed"; message?: string };

function equalSecret(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function validTask(value: unknown): value is LocalBridgeTask {
  if (!value || typeof value !== "object") return false;
  const task = value as Record<string, unknown>;
  return (
    typeof task.id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(task.id) &&
    typeof task.instruction === "string" && task.instruction.trim().length > 0 &&
    task.instruction.length <= 20_000 &&
    typeof task.studioId === "string" && task.studioId.length > 0 && task.studioId.length <= 512 &&
    typeof task.placeId === "string" && /^[0-9]{1,32}$/.test(task.placeId)
  );
}

export function startLocalTaskBridge(
  onTask: (task: LocalBridgeTask) => void,
): { server: Server; complete: (taskId: string, accepted: boolean, message?: string) => boolean } | null {
  const secret = process.env.BLOXBOT_BRIDGE_TOKEN;
  if (!secret || secret.length < 32) {
    console.info("[local-bridge] Disabled: set BLOXBOT_BRIDGE_TOKEN to a random secret of at least 32 characters.");
    return null;
  }

  let pending: TaskResult | null = null;
  const server = createServer((request, response) => {
    response.setHeader("Content-Type", "application/json");
    response.setHeader("Cache-Control", "no-store");
    if (request.method !== "GET" && request.method !== "POST") {
      response.writeHead(405).end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    const auth = request.headers.authorization ?? "";
    if (!equalSecret(auth, `Bearer ${secret}`)) {
      response.writeHead(401).end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    if (request.method === "GET" && request.url === "/health") {
      response.writeHead(200).end(JSON.stringify({ ready: true, busy: pending?.status === "accepted" }));
      return;
    }
    if (request.method === "GET" && request.url?.startsWith("/tasks/")) {
      const taskId = decodeURIComponent(request.url.slice("/tasks/".length));
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(taskId)) {
        response.writeHead(400).end(JSON.stringify({ error: "invalid_task_id" }));
        return;
      }
      if (!pending || pending.id !== taskId) {
        response.writeHead(404).end(JSON.stringify({ error: "task_not_found" }));
        return;
      }
      const snapshot = { ...pending };
      response.writeHead(200).end(JSON.stringify(snapshot));
      if (pending.status === "completed" || pending.status === "failed") pending = null;
      return;
    }
    if (request.method !== "POST" || request.url !== "/tasks") {
      response.writeHead(404).end(JSON.stringify({ error: "not_found" }));
      return;
    }
    if (pending) {
      response.writeHead(409).end(JSON.stringify({ error: "busy" }));
      return;
    }
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      body += chunk;
      if (body.length > MAX_BODY) {
        response.writeHead(413).end(JSON.stringify({ error: "too_large" }));
        request.destroy();
      }
    });
    request.on("end", () => {
      let task: unknown;
      try { task = JSON.parse(body); } catch {
        response.writeHead(400).end(JSON.stringify({ error: "invalid_json" }));
        return;
      }
      if (!validTask(task)) {
        response.writeHead(400).end(JSON.stringify({ error: "invalid_task" }));
        return;
      }
      pending = { id: task.id, status: "accepted" };
      try {
        onTask(task);
        response.writeHead(202).end(JSON.stringify({ accepted: true, taskId: task.id }));
      } catch {
        pending = null;
        response.writeHead(503).end(JSON.stringify({ error: "renderer_unavailable" }));
      }
    });
  });
  server.listen(PORT, HOST, () => console.info(`[local-bridge] Listening on http://${HOST}:${PORT}`));
  server.on("error", (error) => console.error("[local-bridge] Server error", error));
  return {
    server,
    complete: (taskId, accepted, message) => {
      if (!pending || pending.id !== taskId || pending.status !== "accepted") return false;
      pending.status = accepted ? "completed" : "failed";
      pending.message = message?.slice(0, 500);
      return true;
    },
  };
}
