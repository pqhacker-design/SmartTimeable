# Smart Timetable — Security Specification

## 1. Roles & Authorization Matrix
| Role | Capabilities |
| :--- | :--- |
| **Teacher (`teacher`)** | Full CRUD on own `/users/{uid}`, `entries`, `dailyNotes`, `notifications`, `devices`, `shareKeys`; full CRUD on own `/share_links/{token}`. Cannot read or write other users' private data. Cannot self-assign `admin`. |
| **Student (`student`)** | Full CRUD on own `/users/{uid}`, `entries`, `dailyNotes`, `notifications`, `devices`; creates/manages own `/student_invites/{code}`; approves/revokes `/parent_student_links/{parentUid}_{studentUid}`. Can read active teacher `/share_links/{token}` (read-only) and copy entries to own collection. |
| **Parent (`parent`)** | Full CRUD on own `/users/{uid}`, `notifications`, `devices`; requests link in `/parent_student_links/{parentUid}_{studentUid}` using an active `/student_invites/{code}`; **read-only (`get`, `list`)** on approved child's `/users/{studentUid}/entries/{entryId}`. Cannot write, edit, or delete student entries, and cannot read student's `dailyNotes`, `notifications`, or `devices`. |
| **Admin (`admin`)** | Bootstrapped verified email (`pqhacker@gmail.com`) or explicit `/admins/{uid}` record. Manages `/systemConfig/{configId}` and `/users` role assignments. |
| **Public / Unauthenticated** | Strictly denied everywhere EXCEPT `get` on `/share_links/{token}` when `status == 'active'` and `(expiresAt == null || expiresAt > request.time)`, plus atomic `viewCount + 1` increment only. Cannot `list` `/share_links`. |

## 2. Hardened Safeguards Enforced in `firestore.rules`
1. **Default Deny Safety Net**: `match /{document=**} { allow read, write: if false; }`.
2. **No Plaintext Passwords**: Share link passwords use PBKDF2-SHA256 (100,000 iterations) + AES-GCM-256 encryption. Rules enforce that when `hasPassword == true`, `entries.size() == 0`, `passwordHash.size() >= 32`, and `encryptedPayload.size() >= 1`. Teacher re-encryption keys are isolated in owner-only `/users/{uid}/shareKeys/{token}`.
3. **Cryptographic Share Tokens**: `isValidToken(token)` enforces 24–64 URL-safe random characters; sequential IDs or UIDs are never exposed as share tokens.
4. **Revocation & Expiration at Rules Layer**: Paused, revoked, or expired `/share_links/{token}` documents are immediately unreadable to non-owners at the Firestore Rules layer.
5. **Parent Read-Only Isolation**: `isApprovedParentOf(studentUid)` verifies `/parent_student_links/{parentUid}_{studentUid}.status == 'approved'`. Only `studentUid` can transition status to `'approved'`. Parents are strictly blocked from `create`/`update`/`delete` on child entries.
6. **Multi-Device Remote Sign-Out**: Each device registers in `/users/{uid}/devices/{deviceId}` with `revoked: false`. Setting `revoked: true` from any device immediately signs out the target device in real time.
7. **Server-Time Anchoring & Immutable Keys**: `createdAt`, `updatedAt`, `ownerId`, `uid`, `email`, `parentUid`, and `studentUid` are anchored against tampering on every write.
