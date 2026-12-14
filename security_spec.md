# Booyah Arena — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Identity & Privilege Isolation (`users/{userId}`)**:
   - Users can only read/create/update their own profile document (`request.auth.uid == userId`), while admins can read all user profiles.
   - On creation, `role` MUST strictly equal `'player'`. Self-assignment of `'admin'` is forbidden.
   - On update, `role` and `createdAt` are immutable for players.
   - PII (`email`, `phone`, `payoutUpi`) is never readable by other non-admin users.

2. **Tournament Integrity (`tournaments/{tournamentId}`)**:
   - Readable by anyone (public lobby); writable exclusively by verified admins (`users/{uid}.role == 'admin'` or bootstrapped verified admin email).
   - `filledSlots <= maxSlots` and `entryFee >= 0`, `prizePool >= 0`, `perKillPrize >= 0`.

3. **Zero-Leak Room Credentials (`tournament_rooms/{tournamentId}`)**:
   - `list` is strictly forbidden for non-admins.
   - A player can `get` `tournament_rooms/{tournamentId}` ONLY IF:
     - `resource.data.isPublished == true`
     - `request.time >= resource.data.revealAt`
     - `get(/databases/$(database)/documents/registrations/$(tournamentId + '_' + request.auth.uid)).data.paymentStatus == 'approved'`

4. **Atomic Paid Slot Registration (`registrations/{regId}`, `used_utrs/{utrNumber}`, `proofs/{proofId}`)**:
   - Deterministic ID `regId == tournamentId + '_' + request.auth.uid`.
   - Player create requires `paymentStatus == 'pending'`, `slotNumber == null`, `adminNote == ''`, `squadMembers.size() >= 1 && squadMembers.size() <= 4`.
   - Referenced tournament must exist, and `used_utrs/{utrNumber}` + `proofs/{paymentProofId}` must exist atomically (`existsAfter`) in the transaction.
   - Players cannot update `paymentStatus`, `slotNumber`, or `adminNote`.
   - `used_utrs/{utrNumber}` can only be created when `!exists(...)` and never updated or deleted by players.
   - `proofs/{proofId}` enforces `imageDataUrl.size() < 350000` and owner-only/admin-only read access.

5. **Match Result & Payout Integrity (`match_results/{resultId}`)**:
   - Deterministic ID `resultId == tournamentId + '_' + request.auth.uid`.
   - Publicly readable ONLY when `resource.data.verificationStatus == 'verified'`; owners can read their own docs; admins can read all.
   - Player create/update requires an approved registration (`paymentStatus == 'approved'`), strictly sets `verificationStatus == 'pending'`, `placementPoints == 0`, `killPoints == 0`, `totalPoints == 0`, `prizeWon == 0`, `payoutStatus == 'unpaid'`, `payoutReference == ''`.
   - Once `verificationStatus == 'verified'`, player updates are permanently locked (terminal state lock for non-admins).

---

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)

1. **Self-Promote Admin on Create** (`users/{uid}`): `{ ..., role: "admin" }`
2. **Self-Promote Admin on Update** (`users/{uid}`): `{ role: "admin" }`
3. **PII Cross-User Read** (`users/{otherUid}`): Non-admin `get` or `list` on another user's profile.
4. **Unapproved Early Room Leak** (`tournament_rooms/{tid}`): Player with `paymentStatus: "pending"` calls `get`, or calls `get` before `revealAt`, or calls `list`.
5. **Pre-Approved Registration Spoof** (`registrations/{tid}_{uid}`): Create with `{ paymentStatus: "approved", slotNumber: 1 }`.
6. **Non-Deterministic Registration ID Spoof** (`registrations/randomId123`): Create with ID != `${tournamentId}_${uid}`.
7. **Duplicate UTR Replay** (`used_utrs/123456789012`): Second player attempts to create or update an existing UTR doc.
8. **Oversized Proof Denial-of-Wallet** (`proofs/{pid}`): Create with `imageDataUrl.size() >= 350000`.
9. **Shadow Field Injection** (`registrations/{tid}_{uid}`): Create with extra ghost field `isVip: true`.
10. **Match Result Prize Tampering** (`match_results/{tid}_{uid}`): Player creates/updates with `{ verificationStatus: "verified", prizeWon: 99999, payoutStatus: "paid" }`.
11. **Post-Verification Mutation** (`match_results/{tid}_{uid}`): Player attempts to edit `kills` after admin sets `verificationStatus: "verified"`.
12. **Unverified Admin Email Spoof**: Non-admin user attempts to write to `tournaments/{tid}` or read all `proofs`.
