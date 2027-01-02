const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const root = __dirname;
const port = Number(process.env.PORT) || 3000;

// Tool suggestions from visitors are saved on disk. The folder is private to the server.
const suggestionsDir = path.join(root, "suggestions");
const uploadsDir = path.join(suggestionsDir, "uploads");
const suggestionsFile = path.join(suggestionsDir, "suggestions.json");

const MAX_TEXT = 1000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on("data", (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) reject(Object.assign(new Error("Too large"), { status: 413 }));
      else resolve(Buffer.concat(chunks));
    });
    req.on("error", reject);
  });
}

async function handleSuggestion(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  let body;
  try {
    const raw = await readBody(req, MAX_BODY_BYTES);
    body = JSON.parse(raw.toString("utf8"));
  } catch (err) {
    if (err.status === 413) {
      return sendJson(res, 413, { error: "That image is too big. Use an image up to 5 MB." });
    }
    return sendJson(res, 400, { error: "Bad request." });
  }
  if (!body || typeof body !== "object") {
    return sendJson(res, 400, { error: "Bad request." });
  }

  const text = typeof body.suggestion === "string" ? body.suggestion.trim() : "";
  if (!text) return sendJson(res, 400, { error: "Type your suggestion first." });
  if (text.length > MAX_TEXT) {
    return sendJson(res, 400, { error: `Keep your suggestion under ${MAX_TEXT} characters.` });
  }

  let imageFile = null;
  let imageBuffer = null;
  if (body.image != null) {
    const img = body.image;
    const ext = img && IMAGE_TYPES[img.type];
    const match =
      typeof img?.data === "string" &&
      img.data.match(/^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=\s]+)$/);
    if (!ext || !match || match[1] !== img.type) {
      return sendJson(res, 400, { error: "Use a PNG, JPG, GIF or WebP image." });
    }
    imageBuffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
    if (imageBuffer.length === 0) {
      return sendJson(res, 400, { error: "The image is empty." });
    }
    if (imageBuffer.length > MAX_IMAGE_BYTES) {
      return sendJson(res, 413, { error: "That image is too big. Use an image up to 5 MB." });
    }
    imageFile = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  }

  try {
    await fs.promises.mkdir(uploadsDir, { recursive: true });

    let list = [];
    try {
      list = JSON.parse(await fs.promises.readFile(suggestionsFile, "utf8"));
      if (!Array.isArray(list)) list = [];
    } catch {
      list = [];
    }

    if (imageBuffer && imageFile) {
      await fs.promises.writeFile(path.join(uploadsDir, imageFile), imageBuffer);
    }

    const record = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      text,
      image: imageFile ? `uploads/${imageFile}` : null,
    };
    list.push(record);
    await fs.promises.writeFile(suggestionsFile, JSON.stringify(list, null, 2) + "\n");

    return sendJson(res, 201, { ok: true, id: record.id });
  } catch (err) {
    console.error(err);
    return sendJson(res, 500, { error: "Could not save the suggestion. Try again." });
  }
}

http
  .createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain" });
      return res.end("Bad request");
    }

    if (pathname === "/api/suggestions") {
      handleSuggestion(req, res);
      return;
    }

    // Saved suggestions stay in the server folder and are not served as public files.
    if (pathname === "/suggestions" || pathname.startsWith("/suggestions/")) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not found");
    }

    const filePath = path.join(root, pathname === "/" ? "index.html" : pathname);
    if (filePath !== root && !filePath.startsWith(root + path.sep)) {
      res.writeHead(403, { "Content-Type": "text/plain" });
      return res.end("Forbidden");
    }

    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("Not found");
      }
      res.writeHead(200, {
        "Content-Type": types[path.extname(filePath)] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(data);
    });
  })
  .listen(port, "0.0.0.0", () => {
    console.log(`Server running at http://localhost:${port}`);
  });
