// Shared attachment constants and helpers synchronized with firebase-blueprint.json & firestore.rules.

export const MAX_ATTACHMENTS_PER_MESSAGE = 5;
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MiB
export const MAX_ATTACHMENT_NAME_LENGTH = 120;
export const MAX_ATTACHMENT_URL_LENGTH = 300;
export const ATTACHMENT_ACCEPT =
  "image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime,audio/webm,audio/mp4,audio/mpeg,audio/ogg,audio/wav,audio/aac,.m4a,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.zip";
export const SAFE_ATTACHMENT_URL_PATTERN =
  /^\/api\/attachments\/[a-zA-Z0-9_-]{32,64}\/[a-zA-Z0-9_-]{32,64}$/;

export type AttachmentKind = "image" | "video" | "audio" | "file";

export interface MessageAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  url: string;
}

export const ALLOWED_MIME_TYPES = new Map<string, { ext: string; kind: AttachmentKind }>([
  ["image/jpeg", { ext: ".jpg", kind: "image" }],
  ["image/png", { ext: ".png", kind: "image" }],
  ["image/gif", { ext: ".gif", kind: "image" }],
  ["image/webp", { ext: ".webp", kind: "image" }],
  ["video/mp4", { ext: ".mp4", kind: "video" }],
  ["video/webm", { ext: ".webm", kind: "video" }],
  ["video/quicktime", { ext: ".mov", kind: "video" }],
  ["audio/webm", { ext: ".webm", kind: "audio" }],
  ["audio/mp4", { ext: ".m4a", kind: "audio" }],
  ["audio/x-m4a", { ext: ".m4a", kind: "audio" }],
  ["audio/mpeg", { ext: ".mp3", kind: "audio" }],
  ["audio/ogg", { ext: ".ogg", kind: "audio" }],
  ["audio/wav", { ext: ".wav", kind: "audio" }],
  ["audio/aac", { ext: ".aac", kind: "audio" }],
  ["application/pdf", { ext: ".pdf", kind: "file" }],
  ["text/plain", { ext: ".txt", kind: "file" }],
  ["text/csv", { ext: ".csv", kind: "file" }],
  ["application/msword", { ext: ".doc", kind: "file" }],
  [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    { ext: ".docx", kind: "file" },
  ],
  ["application/vnd.ms-excel", { ext: ".xls", kind: "file" }],
  [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    { ext: ".xlsx", kind: "file" },
  ],
  ["application/zip", { ext: ".zip", kind: "file" }],
  ["application/x-zip-compressed", { ext: ".zip", kind: "file" }],
]);

export function normalizeMimeType(raw: string): string {
  return (raw.split(";")[0] ?? "").toLowerCase().trim();
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isSafeAttachmentUrl(url: string): boolean {
  return SAFE_ATTACHMENT_URL_PATTERN.test(url);
}

export function inferAttachmentMime(file: File): string | null {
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

export function validatePendingFiles(
  existingCount: number,
  incoming: FileList | File[],
): { accepted: File[]; error: string | null } {
  const files = Array.from(incoming);
  const remaining = MAX_ATTACHMENTS_PER_MESSAGE - existingCount;
  if (remaining <= 0) {
    return {
      accepted: [],
      error: `You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`,
    };
  }
  const accepted: File[] = [];
  let error: string | null = null;
  for (const file of files) {
    if (accepted.length >= remaining) {
      error = `Maximum ${MAX_ATTACHMENTS_PER_MESSAGE} attachments per message.`;
      break;
    }
    if (file.size === 0) {
      error = `"${file.name}" is empty.`;
      continue;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      error = `"${file.name}" exceeds the 25 MB limit.`;
      continue;
    }
    if (!inferAttachmentMime(file)) {
      error = `"${file.name}" is not a supported image, video, audio, or document format.`;
      continue;
    }
    accepted.push(file);
  }
  return { accepted, error };
}

export async function uploadAttachment(
  conversationId: string,
  file: File,
): Promise<MessageAttachment> {
  const form = new FormData();
  form.append("conversationId", conversationId);
  form.append("file", file);

  const response = await fetch("/api/attachments", {
    method: "POST",
    body: form,
  });

  const payload = (await response.json().catch(() => null)) as {
    attachment?: MessageAttachment;
    error?: string;
  } | null;

  if (!response.ok || !payload?.attachment) {
    throw new Error(payload?.error || `Could not upload "${file.name}".`);
  }
  return payload.attachment;
}
