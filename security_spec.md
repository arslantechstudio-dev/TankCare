# TankCare Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict PII Isolation**: `/orders/{orderId}` holds customer name, phone, email, and Bahria Town house address. Only the owning `customerUid` or a verified admin may `get` or `list` an order.
2. **One Booking Per Slot (Atomicity)**: Creating an order must atomically create `/slotLocks/{date}__{slotId}` with `kind: 'booked'` and matching `orderId`, `date`, and `slotId`. Overwriting an existing lock via `update` is denied for all users.
3. **Zero-PII Public Schedule**: `/slotLocks/{lockId}` never stores customer names, phones, emails, or addresses, allowing safe schedule availability checks for guests and signed-in customers.
4. **Immutable Ownership & Timestamps**: `customerUid`, `customerEmail`, `date`, `slotId`, `lockId`, and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.
5. **Strict Order State Machine**:
   - Customer creates with `status: 'requested'`, `quoteAmount: null`, `adminNote: ''`.
   - Only admin can transition `requested`/`quoted` -> `quoted` (setting positive `quoteAmount`), `accepted` -> `on_the_way`, and `on_the_way` -> `completed`.
   - Only the owning customer can transition `quoted` -> `accepted` or `quoted` -> `declined`.
   - Terminal states (`completed`, `declined`) reject all customer mutations.
6. **Verified Email Admin Check**: Admin privileges require `request.auth.token.email_verified == true` when checking the bootstrapped admin email (`arslanhyder028@gmail.com`) or an `/admins/{uid}` record.

## 2. The "Dirty Dozen" Attack Payloads
1. **Spoofed Owner on Create**: Customer A creates `/orders/o1` with `customerUid: 'victimUid'`. -> DENIED.
2. **Self-Quoting on Create**: Customer creates `/orders/o2` with `status: 'quoted'` and `quoteAmount: 100`. -> DENIED.
3. **Shadow Field Injection**: Customer creates `/orders/o3` with extra ghost field `isAdmin: true`. -> DENIED.
4. **Orphan Order Without Slot Lock**: Customer creates `/orders/o4` without atomically creating `/slotLocks/{lockId}`. -> DENIED.
5. **Double Booking Overwrite**: Customer B attempts to overwrite an existing `/slotLocks/2026-12-26__0600_0800` via `update`. -> DENIED.
6. **PII Cross-Read**: Customer B calls `get` on Customer A's `/orders/o1`. -> DENIED.
7. **Unscoped List Query**: Customer B calls `list` on `/orders` without `where('customerUid', '==', auth.uid)`. -> DENIED.
8. **Customer Price Tampering**: Customer updates their own `quoted` order to change `quoteAmount` from `4500` to `100`. -> DENIED.
9. **State Shortcutting**: Customer updates a `requested` order directly to `accepted` or `completed`. -> DENIED.
10. **Terminal State Mutation**: Customer tries to update a `completed` or `declined` order back to `accepted`. -> DENIED.
11. **Unverified Admin Spoof**: Attacker signs in with `email: 'arslanhyder028@gmail.com'` and `email_verified: false` to list all orders or block slots. -> DENIED.
12. **Resource Poisoning / Oversized ID**: Attacker sends a 1,500-char document ID or a 5,000-char `notes` string. -> DENIED.
