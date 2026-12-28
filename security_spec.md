# AB Bot License Key & Admin Panel — Security Specification

## 1. Data Invariants
1. **Default Deny**: All unspecified Firestore paths deny read and write (`/{document=**}`).
2. **Split Collection Isolation**: Readable key codes and customer labels live ONLY in `/adminLicenseRecords/{keyHash}` (strictly `isAdmin()` read/write). Regular clients never receive plaintext keys or notes from the database.
3. **No Enumeration**: `allow list` on `/licenseKeys` is strictly restricted to `isAdmin()`. Regular clients may only fetch (`get`) a single document using the exact 64-char lowercase hex SHA-256 hash of a high-entropy 80-bit random key.
4. **Immutable Key Terms**: After creation by an admin, `keyHash`, `durationMs`, `durationLabel`, `maxDevices`, `ownerUid`, and `createdAt` cannot be modified by non-admins.
5. **Bounded Activation Window**: On first activation (`UNUSED` -> `ACTIVE`), `activatedAt` must equal `request.time`, `expiresAt` must be strictly greater than `request.time` and at most `request.time + durationMs + 60s`, and the client must append exactly 1 valid device ID within `maxDevices`.
6. **Terminal & Expiry Locking**: Once `status` becomes `REVOKED` or `EXPIRED` (or `request.time >= existing().expiresAt`), non-admins cannot perform any further updates. Only `isAdmin()` can revoke, extend, or delete.
7. **Verified Admin Identity**: Bootstrap admin check mandates BOTH `request.auth.token.email == 'abubakericloud777@gmail.com'` AND `request.auth.token.email_verified == true`.
8. **Atomicity Guarantee**: Admin creation of `/adminLicenseRecords/{keyHash}` enforces `existsAfter(/databases/$(database)/documents/licenseKeys/$(keyHash))` so admin records cannot orphan without a backing enforcement doc.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **List Enumeration Attack**: Unauthenticated `list` on `/licenseKeys`.
2. **Admin Record Leak**: Unauthenticated `get` or `list` on `/adminLicenseRecords`.
3. **Admin Spoofing (Unverified Email)**: Signed-in user with `email: 'abubakericloud777@gmail.com'` and `email_verified: false` creating a key.
4. **Shadow Field Injection**: Updating `/licenseKeys/{hash}` with extra field `{ isAdmin: true }`.
5. **Duration Tampering on Activation**: Activating an `UNUSED` 1h key while setting `durationMs: 2592000000` (30d).
6. **Expiry Extension Attack**: Activating a 1h key with `expiresAt = request.time + 30 days`.
7. **Fake Activation Timestamp**: Activating with `activatedAt` in the future or past (`!= request.time`).
8. **Re-activating a Revoked Key**: Updating a `REVOKED` key back to `ACTIVE`.
9. **Re-activating an Expired Key**: Updating an `ACTIVE` key past `expiresAt` to reset `activatedAt`/`expiresAt`.
10. **Device Array Overflow**: Pushing a 2nd device ID into a `maxDevices: 1` key or >5 items into `deviceIds`.
11. **Device Kick / Replacement**: Overwriting `deviceIds` on an active key to remove an existing device ID.
12. **Path ID Poisoning**: Creating or reading `/licenseKeys/short_or_malformed_id` (not 64 lowercase hex chars).
