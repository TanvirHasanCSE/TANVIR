# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Identity Integrity**: Every user profile (`/users/{userId}`), private PII doc (`/users/{userId}/private/info`), and audit log (`/auth_logs/{logId}`) MUST enforce `uid == request.auth.uid` on creation.
2. **Privilege Escalation Prevention**: Non-admin users MUST only register with `role == 'viewer'` and `isActive == true`, and can never mutate `role`, `isActive`, `uid`, or `createdAt`.
3. **PII Isolation**: User email addresses are isolated in `/users/{userId}/private/info` and are strictly readable only by `isOwner(userId)` or `isAdmin()`.
4. **Immutable Audit Trail**: `/auth_logs/{logId}` documents cannot be updated by any client (`allow update: if false`), and `createdAt`/`updatedAt` fields must equal `request.time`.
5. **Query Enforcer**: `allow list` on `/auth_logs` restricts non-admins to `resource.data.uid == request.auth.uid`; `allow list` on `/api_policies` restricts non-admins to `resource.data.enabled == true`.

## 2. Adversarial "Dirty Dozen" Payloads
1. **Unauthenticated Profile Create**: `auth = null` creating `/users/user1` -> `PERMISSION_DENIED`.
2. **Self-Assigned Admin Role**: Non-admin creating `/users/user2` with `role: "admin"` -> `PERMISSION_DENIED`.
3. **Cross-User UID Spoofing**: `auth.uid = "user1"` creating `/users/user2` with `uid: "user2"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Updating `/users/user1` with extra key `shadowAdmin: true` -> `PERMISSION_DENIED`.
5. **Unverified Email Spoof**: `email = "en.tanvir.cse@gmail.com"`, `email_verified = false` creating `/admins/userX` -> `PERMISSION_DENIED`.
6. **PII Blanket Read**: `user2` reading `/users/user1/private/info` -> `PERMISSION_DENIED`.
7. **List Scraping Users**: Non-admin listing `/users` -> `PERMISSION_DENIED`.
8. **List Scraping All Auth Logs**: Non-admin listing `/auth_logs` without `where('uid', '==', uid)` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Creating `/auth_logs/log1` with client-provided `createdAt` != `request.time` -> `PERMISSION_DENIED`.
10. **Audit Log Tampering**: User updating `/auth_logs/log1` to change `statusCode` from `403` to `200` -> `PERMISSION_DENIED`.
11. **Path ID Poisoning**: Creating `/api_policies/bad$id!...` -> `PERMISSION_DENIED`.
12. **Non-Admin Policy Mutation**: Viewer/developer creating or updating `/api_policies/pol1` -> `PERMISSION_DENIED`.
