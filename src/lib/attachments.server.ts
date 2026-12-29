import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import firebaseConfig from "../../firebase-applet-config.json";
import {
  ALLOWED_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_NAME_LENGTH,
  normalizeMimeType,
  type AttachmentKind,
  type MessageAttachment,
} from "./attachment-types";

const ATTACHMENTS_ROOT = process.env["VERCEL"]
  ? path.resolve("/tmp", "fas-attachments")
  : path.resolve(process.cwd(), ".data", "attachments");
const ID_PATTERN = /^[a-zA-Z0-9_-]{32,64}$/;

interface StoredMeta {
  id: string;
  conversationId: string;
  name: string;
  mimeType: string;
  ext: string;
  size: number;
  kind: AttachmentKind;
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
    },
  });
}

function sanitizeFilename(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "file";
  const cleaned = base
    .split("")
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("")
    .replace(/["<>:|?*]/g, "_")
    .trim();
  const sliced = cleaned.slice(0, MAX_ATTACHMENT_NAME_LENGTH);
  return sliced.length > 0 ? sliced : "attachment";
}

function resolveSafePath(...segments: string[]): string | null {
  const resolved = path.resolve(ATTACHMENTS_ROOT, ...segments);
  if (!resolved.startsWith(ATTACHMENTS_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

function inferMimeFromUpload(file: File): string | null {
  const normalized = normalizeMimeType(file.type);
  if (ALLOWED_MIME_TYPES.has(normalized)) return normalized;
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".m4a")) return "audio/mp4";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".ogg")) return "audio/ogg";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".aac")) return "audio/aac";
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".txt")) return "text/plain";
  if (lower.endsWith(".csv")) return "text/csv";
  if (lower.endsWith(".doc")) return "application/msword";
  if (lower.endsWith(".docx"))
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (lower.endsWith(".xls")) return "application/vnd.ms-excel";
  if (lower.endsWith(".xlsx"))
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (lower.endsWith(".zip")) return "application/zip";
  return null;
}

function toAsciiFilename(name: string): string {
  return name.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
}

async function verifyDashboardOwnerToken(authHeader: string | null): Promise<boolean> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return false;

  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken }),
    },
  );
  if (!lookupRes.ok) return false;
  const lookupData = (await lookupRes.json()) as {
    users?: Array<{ localId?: string; emailVerified?: boolean }>;
  };
  const user = lookupData.users?.[0];
  if (!user?.localId || user.emailVerified !== true) return false;

  const configUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents/config/admin`;
  const configRes = await fetch(configUrl, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!configRes.ok) return false;
  const configDoc = (await configRes.json()) as {
    fields?: { ownerUid?: { stringValue?: string } };
  };
  return configDoc.fields?.ownerUid?.stringValue === user.localId;
}

async function handleUpload(request: Request): Promise<Response> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_ATTACHMENT_BYTES + 1024 * 1024) {
      return jsonResponse({ error: "File exceeds the 25 MB limit." }, 413);
    }
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ error: "Invalid multipart upload request." }, 400);
  }

  const rawConvId = formData.get("conversationId");
  const conversationId = typeof rawConvId === "string" ? rawConvId.trim() : "";
  if (!ID_PATTERN.test(conversationId)) {
    return jsonResponse({ error: "Invalid conversation ID." }, 400);
  }

  const rawFile = formData.get("file");
  if (!(rawFile instanceof File)) {
    return jsonResponse({ error: "Missing file." }, 400);
  }
  if (rawFile.size <= 0) {
    return jsonResponse({ error: "File is empty." }, 400);
  }
  if (rawFile.size > MAX_ATTACHMENT_BYTES) {
    return jsonResponse({ error: "File exceeds the 25 MB limit." }, 413);
  }

  const mimeType = inferMimeFromUpload(rawFile);
  if (!mimeType) {
    return jsonResponse({ error: "Unsupported file type." }, 415);
  }
  const typeInfo = ALLOWED_MIME_TYPES.get(mimeType);
  if (!typeInfo) {
    return jsonResponse({ error: "Unsupported file type." }, 415);
  }

  const attachmentId = crypto.randomUUID();
  const convDir = resolveSafePath(conversationId);
  const filePath = resolveSafePath(conversationId, `${attachmentId}${typeInfo.ext}`);
  const metaPath = resolveSafePath(conversationId, `${attachmentId}.meta.json`);
  if (!convDir || !filePath || !metaPath) {
    return jsonResponse({ error: "Invalid storage path." }, 400);
  }

  const safeName = sanitizeFilename(rawFile.name);
  const meta: StoredMeta = {
    id: attachmentId,
    conversationId,
    name: safeName,
    mimeType,
    ext: typeInfo.ext,
    size: rawFile.size,
    kind: typeInfo.kind,
  };

  await mkdir(convDir, { recursive: true });
  const bytes = Buffer.from(await rawFile.arrayBuffer());
  await writeFile(filePath, bytes);
  await writeFile(metaPath, JSON.stringify(meta), "utf8");

  const attachment: MessageAttachment = {
    id: attachmentId,
    name: safeName,
    mimeType,
    size: rawFile.size,
    kind: typeInfo.kind,
    url: `/api/attachments/${conversationId}/${attachmentId}`,
  };

  return jsonResponse({ attachment }, 201);
}

async function handleDownload(
  request: Request,
  conversationId: string,
  attachmentId: string,
): Promise<Response> {
  if (!ID_PATTERN.test(conversationId) || !ID_PATTERN.test(attachmentId)) {
    return jsonResponse({ error: "Invalid attachment path." }, 400);
  }

  const metaPath = resolveSafePath(conversationId, `${attachmentId}.meta.json`);
  if (!metaPath) {
    return jsonResponse({ error: "Invalid attachment path." }, 400);
  }

  let meta: StoredMeta;
  try {
    const rawMeta = await readFile(metaPath, "utf8");
    meta = JSON.parse(rawMeta) as StoredMeta;
  } catch {
    return jsonResponse({ error: "Attachment not found." }, 404);
  }

  const filePath = resolveSafePath(conversationId, `${attachmentId}${meta.ext}`);
  if (!filePath) {
    return jsonResponse({ error: "Invalid attachment path." }, 400);
  }

  let fileStat;
  try {
    fileStat = await stat(filePath);
  } catch {
    return jsonResponse({ error: "Attachment not found." }, 404);
  }

  const url = new URL(request.url);
  const forceDownload = url.searchParams.get("download") === "1";
  const isInlineSafe =
    !forceDownload && (meta.kind === "image" || meta.kind === "video" || meta.kind === "audio");
  const asciiName = toAsciiFilename(meta.name);
  const headers = new Headers({
    "content-type": meta.kind === "file" ? "application/octet-stream" : meta.mimeType,
    "content-disposition": `${isInlineSafe ? "inline" : "attachment"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(meta.name)}`,
    "accept-ranges": "bytes",
    "x-content-type-options": "nosniff",
    "cache-control": "private, max-age=3600",
  });

  const rangeHeader = request.headers.get("range");
  if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader.trim())) {
    const [startRaw, endRaw] = rangeHeader.trim().slice(6).split("-");
    const total = fileStat.size;
    let start = startRaw ? Number.parseInt(startRaw, 10) : 0;
    let end = endRaw ? Number.parseInt(endRaw, 10) : total - 1;
    if (!Number.isFinite(start) || start < 0) start = 0;
    if (!Number.isFinite(end) || end >= total) end = total - 1;
    if (start > end || start >= total) {
      headers.set("content-range", `bytes */${total}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("content-range", `bytes ${start}-${end}/${total}`);
    headers.set("content-length", String(end - start + 1));
    const stream = createReadStream(filePath, { start, end });
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      status: 206,
      headers,
    });
  }

  headers.set("content-length", String(fileStat.size));
  const stream = createReadStream(filePath);
  return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
    status: 200,
    headers,
  });
}

async function handleDeleteConversationFiles(
  request: Request,
  conversationId: string,
): Promise<Response> {
  if (!ID_PATTERN.test(conversationId)) {
    return jsonResponse({ error: "Invalid conversation ID." }, 400);
  }
  const authorized = await verifyDashboardOwnerToken(request.headers.get("authorization"));
  if (!authorized) {
    return jsonResponse({ error: "Unauthorized." }, 401);
  }
  const convDir = resolveSafePath(conversationId);
  if (!convDir) {
    return jsonResponse({ error: "Invalid storage path." }, 400);
  }
  await rm(convDir, { recursive: true, force: true });
  return jsonResponse({ deleted: true }, 200);
}

export async function handleAttachmentsRequest(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/attachments")) {
    return null;
  }

  const segments = url.pathname.split("/").filter(Boolean);
  // POST /api/attachments
  if (segments.length === 2 && request.method === "POST") {
    return handleUpload(request);
  }
  // GET /api/attachments/:conversationId/:attachmentId
  if (segments.length === 4 && (request.method === "GET" || request.method === "HEAD")) {
    return handleDownload(request, segments[2] ?? "", segments[3] ?? "");
  }
  // DELETE /api/attachments/:conversationId
  if (segments.length === 3 && request.method === "DELETE") {
    return handleDeleteConversationFiles(request, segments[2] ?? "");
  }

  return jsonResponse({ error: "Not found." }, 404);
}
