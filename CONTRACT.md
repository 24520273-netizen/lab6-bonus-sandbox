# Lab 6 Bonus contract (slides 36–39)

This isolated workspace never changes the deployed Mini Project or Homework1–3.
Contract → RED → GREEN → Refactor applies. Test reports name their actual boundaries.

1. React 19 useOptimistic, UUID per intent, IndexedDB queue with Pending Sync,
   online flush, retry/cancel, realtime reconciliation by clientRequestId.
   MongoDB unique clientRequestId index, concurrent retry returns identical HTTP
   200 cached record, rejects different payload/owner with 409. Firebase verifies
   protected mutations. No tokens in IndexedDB. Queue belongs to the signed-in user.
2. Prisma PostgreSQL normalized users/roles/user_roles with indexed FKs, immutable
   audit ledger enforced by database trigger, parameterized inserts and composite
   target/time index. MongoDB remains live content; fullDocument Change Streams
   relay to Pusher. Separate database names required for destructive test cleanup.
3. Stateless POST /mcp, exact Origin allowlist including missing-Origin rejection,
   protocol/method validation. Read-only tools. Gemini Interactions API uses
   snake_case MCP server declaration over HTTP only. Fork preview has no secrets.
   A separate trusted job can publish a Markdown review, with no merge permission.
   Human review required; repository protection is a live configuration blocker
   until checked. Never substitute a mock for live model proof.
4. Raw bounded avatar buffer with JPEG/PNG/WebP magic validation, CSP/HSTS/nosniff
   and exact CORS origins. Main media remains direct upload. Token stream batches
   in requestAnimationFrame. 44px targets, >=4.5:1 contrast and focus rings.
   Real keyboard/browser timings are recorded separately from unit scheduling tests.

External evidence needs actual PostgreSQL, isolated MongoDB replica set, Firebase,
Pusher, public HTTPS MCP hosting reachable by Gemini, and an authorized test PR.
Missing external proof remains BLOCKED. No paid services, deployment overwrite,
push, merge or credential rotation is authorized by this contract.
