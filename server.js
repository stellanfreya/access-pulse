const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const PORT = Number(process.env.PORT) || 3000;
const REPORT_LIFETIME_MS = 2 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 16 * 1024;
const DATA_FILE = path.join(process.env.DATA_DIR || path.join(__dirname, "data"), "reports.json");
const PUBLIC_DIR = path.join(__dirname, "public");
const TYPES = new Set(["Elevator outage", "Blocked ramp", "Broken automatic door", "Other access issue"]);

let reports = [];
let persistQueue = Promise.resolve();
const clients = new Set();

function isActive(report, now = Date.now()) {
  return Date.parse(report.expiresAt) > now;
}

function cleanExpired(now = Date.now()) {
  const active = reports.filter((report) => isActive(report, now));
  if (active.length !== reports.length) {
    reports = active;
    persistReports();
    broadcast({ type: "reports", reports });
  }
}

function persistReports() {
  const snapshot = JSON.stringify(reports, null, 2);
  persistQueue = persistQueue.catch(() => {}).then(async () => {
    const temporaryFile = `${DATA_FILE}.tmp`;
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    await fs.writeFile(temporaryFile, snapshot, "utf8");
    await fs.rename(temporaryFile, DATA_FILE);
  });
  persistQueue.catch((error) => console.error("Could not save reports:", error));
  return persistQueue;
}

function broadcast(payload) {
  const message = `data: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) client.write(message);
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
      const error = new Error("Request body is too large.");
      error.status = 413;
      throw error;
    }
  }

  try {
    return JSON.parse(body);
  } catch {
    const error = new Error("Please send valid JSON.");
    error.status = 400;
    throw error;
  }
}

function validateReport(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Provide a report to share.";
  const type = typeof input.type === "string" ? input.type.trim() : "";
  const location = typeof input.location === "string" ? input.location.trim() : "";
  const details = typeof input.details === "string" ? input.details.trim() : "";
  if (!TYPES.has(type)) return "Choose a listed access issue.";
  if (location.length < 2 || location.length > 120) return "Location must be between 2 and 120 characters.";
  if (details.length > 500) return "Details must be 500 characters or fewer.";
  return null;
}

async function serveStatic(request, response) {
  const pathname = new URL(request.url, "http://localhost").pathname;
  const requestedPath = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
  const filePath = path.resolve(PUBLIC_DIR, `.${requestedPath}`);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
    sendJson(response, 404, { error: "Not found." });
    return;
  }

  const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml"
  };
  try {
    const content = await fs.readFile(filePath);
    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache"
    });
    response.end(content);
  } catch (error) {
    if (error.code === "ENOENT") {
      sendJson(response, 404, { error: "Not found." });
      return;
    }
    throw error;
  }
}

function createServer() {
  return http.createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url, "http://localhost").pathname;
      if (request.method === "GET" && pathname === "/api/reports") {
        cleanExpired();
        sendJson(response, 200, { reports });
        return;
      }

      if (request.method === "GET" && pathname === "/api/events") {
        cleanExpired();
        response.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no"
        });
        response.write(`data: ${JSON.stringify({ type: "reports", reports })}\n\n`);
        clients.add(response);
        request.on("close", () => clients.delete(response));
        return;
      }

      if (request.method === "POST" && pathname === "/api/reports") {
        const input = await readJson(request);
        const validationError = validateReport(input);
        if (validationError) {
          sendJson(response, 400, { error: validationError });
          return;
        }
        const now = new Date();
        const report = {
          id: randomUUID(),
          type: input.type.trim(),
          location: input.location.trim(),
          details: typeof input.details === "string" ? input.details.trim() : "",
          reportedAt: now.toISOString(),
          confirmedAt: now.toISOString(),
          expiresAt: new Date(now.getTime() + REPORT_LIFETIME_MS).toISOString()
        };
        reports = [report, ...reports];
        await persistReports();
        broadcast({ type: "reports", reports });
        sendJson(response, 201, { report });
        return;
      }

      const confirmMatch = request.method === "POST" && pathname.match(/^\/api\/reports\/([0-9a-f-]+)\/confirm$/i);
      if (confirmMatch) {
        cleanExpired();
        const report = reports.find((item) => item.id === confirmMatch[1]);
        if (!report) {
          sendJson(response, 404, { error: "This report has expired or no longer exists." });
          return;
        }
        const now = new Date();
        report.confirmedAt = now.toISOString();
        report.expiresAt = new Date(now.getTime() + REPORT_LIFETIME_MS).toISOString();
        await persistReports();
        broadcast({ type: "reports", reports });
        sendJson(response, 200, { report });
        return;
      }

      if (pathname.startsWith("/api/")) {
        sendJson(response, 404, { error: "Not found." });
        return;
      }
      await serveStatic(request, response);
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
      } else {
        console.error("Request failed:", error);
        if (!response.headersSent) sendJson(response, 500, { error: "The server could not complete that request." });
        else response.end();
      }
    }
  });
}

async function loadReports() {
  try {
    const saved = JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
    reports = Array.isArray(saved) ? saved.filter((report) => report && isActive(report)) : [];
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    reports = [];
  }
}

if (require.main === module) {
  loadReports().then(() => {
    const server = createServer();
    server.listen(PORT, () => console.log(`AccessPulse is running at http://localhost:${PORT}`));
    setInterval(() => cleanExpired(), 30_000).unref();
    setInterval(() => {
      for (const client of clients) client.write(": keep-alive\n\n");
    }, 25_000).unref();
  }).catch((error) => {
    console.error("Could not load reports:", error);
    process.exitCode = 1;
  });
}

module.exports = { createServer, isActive, validateReport, REPORT_LIFETIME_MS };
