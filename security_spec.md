# Security Specification — Support Chat & First-Login Team Dashboard

## 1. Data Invariants

1. **Single First-Claim Admin Lock**: Only one `/config/admin` document can ever be created, and only by a verified Google-authenticated user (`email_verified == true`) atomically creating their matching `/admins/{uid}` document. Neither document can be updated or deleted.
2. **Identity Integrity**: `config/admin.ownerUid` and `admins/{uid}.email` must match `request.auth.uid` and `request.auth.token.email`. Visitors cannot send messages with `sender: "admin"` or attach `adminUid`.
3. **PII Isolation**: Visitor email addresses are never stored on `/conversations/{conversationId}`. They live exclusively in `/conversations/{conversationId}/private/contact`, which is readable and deletable only by the admin.
4. **Conversation Enumeration Guard**: Visitors cannot `list` or `get` `/conversations`. Visitors can only create their own UUIDv4 conversation, send visitor messages to it (setting `adminUnread: true`), and read messages under that exact UUIDv4 path (`size >= 32`).
5. **Atomicity & Temporal Integrity**: Starting a chat, sending a visitor message, or sending an admin reply must update the parent conversation and write the message in the same atomic batch with `request.time` timestamps.

## 2. The "Dirty Dozen" Payloads

1. **Second Admin Claim**: Signed-in non-admin attempts to create `/admins/{attackerUid}` after `/config/admin` exists -> `PERMISSION_DENIED`.
2. **Admin Lock Overwrite**: Signed-in user attempts to overwrite or delete `/config/admin` -> `PERMISSION_DENIED`.
3. **Unverified Email Admin Claim**: User with `email_verified: false` tries to create `/config/admin` and `/admins/{uid}` -> `PERMISSION_DENIED`.
4. **Email Spoof on Admin Record**: Verified user tries to create `/admins/{uid}` with `email: "other@example.com"` -> `PERMISSION_DENIED`.
5. **Conversation List Scrape**: Unauthenticated visitor or non-admin tries to `list` `/conversations` -> `PERMISSION_DENIED`.
6. **PII Contact Read Leak**: Unauthenticated visitor or non-admin tries to `get` `/conversations/{id}/private/contact` -> `PERMISSION_DENIED`.
7. **Shadow Field Injection**: Visitor creates a conversation with extra ghost field `isVerified: true` -> `PERMISSION_DENIED`.
8. **Visitor Impersonating Admin Message**: Visitor creates a message with `sender: "admin"` -> `PERMISSION_DENIED`.
9. **Visitor Clearing Unread Flag**: Visitor updates conversation setting `adminUnread: false` -> `PERMISSION_DENIED`.
10. **Forged Timestamp**: Visitor creates a message with a client-supplied past timestamp instead of `request.time` -> `PERMISSION_DENIED`.
11. **Oversized Body / Value Poisoning**: Visitor submits a message with `body` length > 2000 characters or invalid `visitorName` length > 80 -> `PERMISSION_DENIED`.
12. **Short/Poisoned Conversation ID**: Visitor attempts to read or create messages at `/conversations/abc/messages` (ID length < 32 or invalid characters) -> `PERMISSION_DENIED`.
