import type { User } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Timestamp,
} from "firebase/firestore";
import {
  isSafeAttachmentUrl,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_NAME_LENGTH,
  MAX_ATTACHMENTS_PER_MESSAGE,
  uploadAttachment,
  type MessageAttachment,
} from "@/lib/attachment-types";
import { auth, db, handleFirestoreError, OperationType } from "@/lib/firebase";

// Validation constants synchronized verbatim with firebase-blueprint.json & firestore.rules.
export const MAX_NAME_LENGTH = 80;
export const MAX_EMAIL_LENGTH = 200;
export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_PREVIEW_LENGTH = 140;
export const CONVERSATION_ID_PATTERN = /^[a-zA-Z0-9_-]{32,64}$/;
export const VISITOR_ONLINE_WINDOW_MS = 75_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface SupportConversation {
  id: string;
  visitorName: string;
  hasEmail: boolean;
  adminUnread: boolean;
  lastMessagePreview: string;
  createdAt: Timestamp | null;
  lastMessageAt: Timestamp | null;
  visitorOnline?: boolean;
  visitorLastSeenAt?: Timestamp | null;
  visitorLastReadAt?: Timestamp | null;
}

export function isVisitorCurrentlyOnline(
  conversation: Pick<SupportConversation, "visitorOnline" | "visitorLastSeenAt">,
  nowMs: number = Date.now(),
): boolean {
  if (!conversation.visitorOnline || !conversation.visitorLastSeenAt) return false;
  try {
    return nowMs - conversation.visitorLastSeenAt.toMillis() < VISITOR_ONLINE_WINDOW_MS;
  } catch {
    return false;
  }
}

export interface SupportMessage {
  id: string;
  sender: "visitor" | "admin";
  body: string;
  attachments?: MessageAttachment[];
  adminUid?: string;
  createdAt: Timestamp | null;
  editedAt?: Timestamp | null;
}

export type OwnerClaimStatus =
  | { status: "owner"; newlyClaimed: boolean }
  | { status: "denied" }
  | { status: "unverified" };

export function isValidConversationId(id: string | null): id is string {
  return typeof id === "string" && CONVERSATION_ID_PATTERN.test(id);
}

export function parseAttachments(raw: unknown): MessageAttachment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const parsed: MessageAttachment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj["id"] === "string" ? obj["id"] : "";
    const name = typeof obj["name"] === "string" ? obj["name"].slice(0, MAX_ATTACHMENT_NAME_LENGTH) : "";
    const mimeType = typeof obj["mimeType"] === "string" ? obj["mimeType"] : "";
    const size = typeof obj["size"] === "number" ? obj["size"] : 0;
    const kind =
      obj["kind"] === "image" ||
      obj["kind"] === "video" ||
      obj["kind"] === "audio" ||
      obj["kind"] === "file"
        ? obj["kind"]
        : "file";
    const url = typeof obj["url"] === "string" ? obj["url"] : "";
    if (!id || !name || !mimeType || size < 1 || size > MAX_ATTACHMENT_BYTES || !isSafeAttachmentUrl(url)) {
      continue;
    }
    parsed.push({ id, name, mimeType, size, kind, url });
    if (parsed.length >= MAX_ATTACHMENTS_PER_MESSAGE) break;
  }
  return parsed.length > 0 ? parsed : undefined;
}

function makePreview(body: string, attachments?: MessageAttachment[]): string {
  const collapsed = body.replace(/\s+/g, " ").trim();
  if (collapsed.length > 0) {
    return collapsed.slice(0, MAX_PREVIEW_LENGTH);
  }
  if (attachments && attachments.length > 0) {
    if (attachments.length === 1) {
      const first = attachments[0]!;
      const label =
        first.kind === "image"
          ? "Photo"
          : first.kind === "video"
            ? "Video"
            : first.kind === "audio"
              ? "Voice note"
              : "File";
      return `${label}: ${first.name}`.slice(0, MAX_PREVIEW_LENGTH);
    }
    return `Sent ${attachments.length} attachments`.slice(0, MAX_PREVIEW_LENGTH);
  }
  return "Message";
}

function sanitizeEmail(raw: string): string | null {
  const trimmed = raw.trim().slice(0, MAX_EMAIL_LENGTH);
  if (!trimmed) return null;
  if (trimmed.length < 3 || !EMAIL_PATTERN.test(trimmed)) {
    throw new Error("Please enter a valid email address or leave it blank.");
  }
  return trimmed;
}

async function uploadBatch(conversationId: string, files?: File[]): Promise<MessageAttachment[]> {
  if (!files || files.length === 0) return [];
  const limited = files.slice(0, MAX_ATTACHMENTS_PER_MESSAGE);
  const uploaded: MessageAttachment[] = [];
  for (const file of limited) {
    uploaded.push(await uploadAttachment(conversationId, file));
  }
  return uploaded;
}

export async function startConversation(input: {
  name: string;
  email: string;
  body: string;
  files?: File[];
}): Promise<string> {
  const visitorName = input.name.trim().slice(0, MAX_NAME_LENGTH);
  const body = input.body.trim().slice(0, MAX_MESSAGE_LENGTH);
  const hasFiles = (input.files?.length ?? 0) > 0;
  if (!visitorName) throw new Error("Please enter your name.");
  if (!body && !hasFiles) throw new Error("Please enter a message or attach a file.");

  const email = sanitizeEmail(input.email);
  const conversationId = crypto.randomUUID();
  const messageId = crypto.randomUUID();
  const path = `conversations/${conversationId}`;

  const attachments = await uploadBatch(conversationId, input.files);

  const batch = writeBatch(db);
  batch.set(doc(db, "conversations", conversationId), {
    visitorName,
    hasEmail: email !== null,
    adminUnread: true,
    lastMessagePreview: makePreview(body, attachments),
    createdAt: serverTimestamp(),
    lastMessageAt: serverTimestamp(),
    visitorOnline: true,
    visitorLastSeenAt: serverTimestamp(),
  });

  if (email !== null) {
    batch.set(doc(db, "conversations", conversationId, "private", "contact"), {
      email,
      createdAt: serverTimestamp(),
    });
  }

  const messageData: Record<string, unknown> = {
    sender: "visitor",
    body,
    createdAt: serverTimestamp(),
  };
  if (attachments.length > 0) {
    messageData["attachments"] = attachments;
  }

  batch.set(doc(db, "conversations", conversationId, "messages", messageId), messageData);

  try {
    await batch.commit();
    return conversationId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function sendVisitorMessage(
  conversationId: string,
  rawBody: string,
  files?: File[],
): Promise<void> {
  if (!isValidConversationId(conversationId)) {
    throw new Error("Invalid conversation.");
  }
  const body = rawBody.trim().slice(0, MAX_MESSAGE_LENGTH);
  const hasFiles = (files?.length ?? 0) > 0;
  if (!body && !hasFiles) throw new Error("Please enter a message or attach a file.");

  const attachments = await uploadBatch(conversationId, files);

  const messageId = crypto.randomUUID();
  const path = `conversations/${conversationId}/messages/${messageId}`;
  const batch = writeBatch(db);

  const messageData: Record<string, unknown> = {
    sender: "visitor",
    body,
    createdAt: serverTimestamp(),
  };
  if (attachments.length > 0) {
    messageData["attachments"] = attachments;
  }

  batch.set(doc(db, "conversations", conversationId, "messages", messageId), messageData);
  batch.update(doc(db, "conversations", conversationId), {
    adminUnread: true,
    lastMessagePreview: makePreview(body, attachments),
    lastMessageAt: serverTimestamp(),
    visitorOnline: true,
    visitorLastSeenAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function sendAdminReply(
  conversationId: string,
  rawBody: string,
  adminUid: string,
  files?: File[],
): Promise<void> {
  if (!isValidConversationId(conversationId)) {
    throw new Error("Invalid conversation.");
  }
  const body = rawBody.trim().slice(0, MAX_MESSAGE_LENGTH);
  const hasFiles = (files?.length ?? 0) > 0;
  if (!body && !hasFiles) throw new Error("Please enter a reply or attach a file.");

  const attachments = await uploadBatch(conversationId, files);

  const messageId = crypto.randomUUID();
  const path = `conversations/${conversationId}/messages/${messageId}`;
  const batch = writeBatch(db);

  const messageData: Record<string, unknown> = {
    sender: "admin",
    body,
    adminUid,
    createdAt: serverTimestamp(),
  };
  if (attachments.length > 0) {
    messageData["attachments"] = attachments;
  }

  batch.set(doc(db, "conversations", conversationId, "messages", messageId), messageData);
  batch.update(doc(db, "conversations", conversationId), {
    adminUnread: false,
    lastMessagePreview: makePreview(body, attachments),
    lastMessageAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function editChatMessage(input: {
  conversationId: string;
  messageId: string;
  rawBody: string;
  attachments?: MessageAttachment[];
  updatePreview?: boolean;
}): Promise<void> {
  if (!isValidConversationId(input.conversationId)) {
    throw new Error("Invalid conversation.");
  }
  const body = input.rawBody.trim().slice(0, MAX_MESSAGE_LENGTH);
  const hasAttachments = (input.attachments?.length ?? 0) > 0;
  if (!body && !hasAttachments) {
    throw new Error("Message cannot be empty.");
  }

  const path = `conversations/${input.conversationId}/messages/${input.messageId}`;
  const batch = writeBatch(db);
  batch.update(doc(db, "conversations", input.conversationId, "messages", input.messageId), {
    body,
    editedAt: serverTimestamp(),
  });
  if (input.updatePreview) {
    batch.update(doc(db, "conversations", input.conversationId), {
      lastMessagePreview: makePreview(body, input.attachments),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const path = `conversations/${conversationId}`;
  const batch = writeBatch(db);
  batch.update(doc(db, "conversations", conversationId), {
    adminUnread: false,
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateVisitorPresence(
  conversationId: string,
  online: boolean,
): Promise<void> {
  if (!isValidConversationId(conversationId)) return;
  try {
    await updateDoc(doc(db, "conversations", conversationId), {
      visitorOnline: online,
      visitorLastSeenAt: serverTimestamp(),
    });
  } catch (error) {
    if (online) {
      console.warn(`Could not update visitor presence for conversations/${conversationId}:`, error);
    }
  }
}

export async function markVisitorRead(conversationId: string): Promise<void> {
  if (!isValidConversationId(conversationId)) return;
  try {
    await updateDoc(doc(db, "conversations", conversationId), {
      visitorOnline: true,
      visitorLastSeenAt: serverTimestamp(),
      visitorLastReadAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn(`Could not update read receipt for conversations/${conversationId}:`, error);
  }
}

export async function fetchConversationEmail(conversationId: string): Promise<string | null> {
  const path = `conversations/${conversationId}/private/contact`;
  try {
    const snap = await getDoc(doc(db, "conversations", conversationId, "private", "contact"));
    if (!snap.exists()) return null;
    const data = snap.data() as { email?: unknown };
    return typeof data.email === "string" ? data.email : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function deleteConversation(conversationId: string): Promise<void> {
  const path = `conversations/${conversationId}`;
  try {
    const messagesSnap = await getDocs(
      query(collection(db, "conversations", conversationId, "messages"), limit(200)),
    );
    const batch = writeBatch(db);
    for (const msg of messagesSnap.docs) {
      batch.delete(msg.ref);
    }
    batch.delete(doc(db, "conversations", conversationId, "private", "contact"));
    batch.delete(doc(db, "conversations", conversationId));
    await batch.commit();

    const idToken = await auth.currentUser?.getIdToken().catch(() => null);
    if (idToken) {
      await fetch(`/api/attachments/${encodeURIComponent(conversationId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${idToken}` },
      }).catch(() => {
        // Best-effort cleanup of stored files.
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Checks whether the dashboard owner has already been recorded.
 * The very first verified Google login atomically claims /config/admin and /admins/{uid}.
 */
export async function claimOrVerifyOwner(user: User): Promise<OwnerClaimStatus> {
  if (!user.emailVerified || !user.email) {
    return { status: "unverified" };
  }

  const configRef = doc(db, "config", "admin");
  const adminRef = doc(db, "admins", user.uid);

  let configSnap;
  try {
    configSnap = await getDoc(configRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, "config/admin");
  }

  if (configSnap.exists()) {
    const data = configSnap.data() as { ownerUid?: unknown };
    if (data.ownerUid === user.uid) {
      return { status: "owner", newlyClaimed: false };
    }
    return { status: "denied" };
  }

  const batch = writeBatch(db);
  batch.set(configRef, {
    ownerUid: user.uid,
    claimedAt: serverTimestamp(),
  });
  batch.set(adminRef, {
    email: user.email.slice(0, MAX_EMAIL_LENGTH),
    role: "admin",
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { status: "owner", newlyClaimed: true };
  } catch (error) {
    // Handle a simultaneous first-login race cleanly by re-checking the lock doc.
    try {
      const retrySnap = await getDoc(configRef);
      if (retrySnap.exists()) {
        const data = retrySnap.data() as { ownerUid?: unknown };
        if (data.ownerUid === user.uid) {
          return { status: "owner", newlyClaimed: false };
        }
        return { status: "denied" };
      }
    } catch {
      // Fall through to structured error reporting below.
    }
    handleFirestoreError(error, OperationType.WRITE, "config/admin");
  }
}
