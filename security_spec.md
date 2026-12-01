# Security Specification — Bismillah Enterprise Digital Halkhata

## Data Invariants
1. Every document under `/shops/{shopId}/**` is strictly isolated to the authenticated, email-verified shop owner (`request.auth.uid == shopId && request.auth.token.email_verified == true`).
2. Every subcollection create checks parent ownership (`shopOwned(shopId)` or `halkhataActive(shopId, halkhataId)`).
3. Closed Halkhata sessions (`status == 'closed'`) are terminal and read-only; no customers or transactions can be created, updated, or deleted inside a closed Halkhata.
4. Transactions (`transactions`, `supplierTransactions`) enforce atomic relational integrity via `existsAfter(...)` on the referenced parent customer/supplier.
5. Every `allow list` rule explicitly enforces `resource.data.ownerId == request.auth.uid` without `get()`/`exists()` calls inside list rules.
6. Every string field has strict `.size()` bounds; every array (`CashMemo.items`) enforces `.size() <= 20` and validates element type.
7. Every create enforces `createdAt == request.time` (or `deletedAt == request.time`) and every update enforces `updatedAt == request.time`, immutable `ownerId`/`createdAt`, and `isValid[Entity](incoming())` + `affectedKeys().hasOnly(...)`.

## The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unverified Email Spoof**: Signed-in user with `email_verified: false` attempting `get` or `create` on `/shops/{uid}`.
2. **Cross-Tenant Read**: User B attempting `get` or `list` on `/shops/{userA}/expenses`.
3. **Ghost / Shadow Field on Shop**: Owner updating `/shops/{uid}` with `{ isAdmin: true, updatedAt: serverTimestamp() }`.
4. **Ghost / Shadow Field on Customer**: Owner creating a customer with an undeclared field `{ creditScore: 999 }`.
5. **OwnerId Spoofing on Supplier**: Owner creating `/shops/{uid}/suppliers/s1` with `ownerId: "victimUid"`.
6. **Negative Expense Amount**: Owner creating `/shops/{uid}/expenses/e1` with `amount: -500`.
7. **Orphan Supplier Transaction**: Owner creating `/shops/{uid}/supplierTransactions/st1` referencing a non-existent `supplierId: "ghost_supplier"`.
8. **Unbounded Array Poisoning on CashMemo**: Owner creating `/shops/{uid}/cashMemos/cm1` with `items` array of length 25 (exceeds max 20) or non-map element.
9. **Closed Halkhata Mutation**: Owner attempting to create a customer or update `promiseDate` inside a `status == 'closed'` Halkhata.
10. **Timestamp Forgery**: Owner creating a stock item with client-supplied past `createdAt` instead of `request.time`.
11. **Path ID Poisoning**: Owner creating `/shops/{uid}/expenses/bad..id$%` with invalid characters in document ID.
12. **Immutable Field Overwrite**: Owner updating `/shops/{uid}/suppliers/s1` while altering `createdAt` or `ownerId`.
