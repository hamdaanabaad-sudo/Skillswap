# SkillSwap — Peer Skill Exchange & Time-Credit Platform

**Roll Number:** `2601040027`

SkillSwap is a peer-to-peer skill exchange platform powered by a strict time-credit ledger. Every member starts with **10 credits**, spends **1–5 credits** to book 30- or 60-minute sessions, and earns credits only when a booked session is marked completed after its start time.

---

## Feature Checklist by Module

- **Shell & Member Switcher**
  - Visible `Roll No: 2601040027` badge in the sticky header on every view (including 360 px mobile) and in the landing hero.
  - No-login **"Acting as"** switcher with derived live balances per member (`sessionStorage` per tab + `localStorage` fallback).
  - **"New member"** modal (2–40 chars, case-insensitive unique, starts with 10 credits) and **"Reset demo"** confirm modal.
  - Light/Dark theme toggle persisted locally (`prefers-color-scheme` aware).
  - Footer **"Run self-tests"** launcher (runs 20 sandboxed in-memory tests including a 1,000-step fuzz test) and live global credit audit status.
- **Skill Marketplace (`#/market`)**
  - Combined search (title or mentor name, plain substring matching), Category filter, Level filter, and Sort (`Default` soonest slot first / Fully Booked last, Cost low-high/high-low, Rating high-low/low-high) with live count (`Showing X of Y`) and **"Clear filters"**.
  - **"Recommended for you"** row based on a member's booked/completed categories (hidden when no history).
  - Offer cards showing rating + count (or `New`), credit cost, open-slot count, next open slot, `Your offer` tag, and `Fully Booked` state.
  - **Session Booking Modal**: slots grouped by day (`Available` / `Taken`), collapsed `Earlier slots` (`Passed`), `aria-disabled="true"` blocked slots that still run rules and display exact rejection reasons, balance preview (`Cost N, balance after booking M`), double-submit lock, and confirmation screen with unique `BK-XXXXXX` ID.
- **Credit Wallet (`#/wallet`)**
  - Derived balance (`10 + sum(ledger)`), totals (spent, earned, refunded, held in escrow), and explicit equation proof (`10 + (-3) + 1 = 8, matches`).
  - Global **Credits reconcile** audit panel proving `sum(balances) + escrow + pool == 10 × members`.
  - Filterable transaction ledger (newest first, stacked cards on mobile) and CSV export (formula-injection neutralized).
- **My Sessions (`#/sessions`)**
  - Status chips with counts (`All`, `Booked`, `Completed`, `Cancelled`), `List | Calendar` 7-day agenda toggle (learning vs. teaching styled distinctly).
  - **Cancel modal** with live refund preview under the 2-hour rule (`>= 2h` full refund; `< 2h` 50% rounded down; slot reopens if still in future).
  - Accessible 1–5 star rating control for unrated `Completed` sessions; blocked Cancel buttons on `Completed`/`Cancelled` sessions still show exact messages when clicked.
- **Mentor Desk (`#/mentor`)**
  - **Create an offer** form with inline field errors (`aria-describedby`), repeatable `datetime-local` slots, quick time chips (`+1 h`, `+90 min`, `+3 h`, `Tomorrow 10:00`), and mentor cross-offer overlap checks.
  - **My offers** summary (rating, open/total slots, earned credits, pending credits) and **Mentor Leaderboard**.
  - **Bookings on my offers** sorted earliest start time first with **Mark completed** (blocked before start, on Cancelled, or already Completed).

---

## How to Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Production Build & Start

```bash
npm run build
npm start
```

- **Build command:** `npm run build` (`vite build`)
- **Build output folder:** `dist/`
- **Server entry point:** `server.ts` (Express serving `/api/*` and `dist/` in production, or Vite middlewares in development).

---

## How to Run Tests

```bash
npm test
# or directly:
npx --yes tsx --test src/tests/rules.test.ts
```

You can also click **"Run self-tests"** in the app footer to run all 20 scenarios (including the 1,000-step fuzz test) in-browser on a sandboxed in-memory state, or query `GET /api/tests`.

---

## File Map

| Path | Purpose |
| :--- | :--- |
| `server.ts` | Express backend API (`/api/state`, `/api/bookings`, `/api/offers`, `/api/members`, `/api/reset`, `/api/tests`) + Vite dev/prod serving |
| `src/server/store.ts` | Atomic JSON file persistence (`data/skillswap.json`) with corruption backup (`data/skillswap.backup.json`) |
| `src/core/config.ts` | Constants (`ROLL_NUMBER = "2601040027"`, limits, refund window) and centralized `MSG` strings |
| `src/core/types.ts` | TypeScript interfaces for `Member`, `Offer`, `Booking`, `LedgerEntry`, `AppState`, `AuditResult` |
| `src/core/rules.ts` | Pure business rules (`bookSlot`, `cancelBooking`, `completeSession`, `rateSession`, `createOffer`, `addMember`, `auditCredits`, filtering/sorting) |
| `src/core/seed.ts` | Replay-based demo data generator relative to `Date.now()` satisfying G1–G9 |
| `src/storage/clientStore.ts` | Client persistence syncing `/api/*` with `localStorage` (`skillswap.v1`) and per-tab `sessionStorage` |
| `src/components/*.tsx` | Modular accessible UI components (`Header`, `MobileNav`, `MarketplaceView`, `BookingModal`, `WalletView`, `MySessionsView`, `MentorDeskView`, `SelfTestsModal`, `Modal`, `ToastList`) |
| `src/tests/scenarios.ts` | 20 deterministic scenarios + G1–G9 checks + 1,000-step invariant fuzz test |
| `src/tests/rules.test.ts` | `node:test` runner executing `scenarios.ts` |

---

## Data Model & Credit Accounting

- **Balance Derivation**: `balance(member) = 10 + sum(member.ledger.amount)`. Balances are never stored as mutable fields.
- **Slot Availability Derivation**: A slot is occupied only while a booking for it has status `Booked` or `Completed`. Cancelling reopens the slot while preserving history.
- **Global Conservation Law**:
  $$\sum \text{balances} + \text{escrow (Booked)} + \text{pool (cost} - \text{refund on Cancelled)} = 10 \times |\text{members}|$$
- **Booking (`-cost`)**: Learner's credits move into escrow immediately. Mentor is **not** paid at booking time.
- **Completion (`+cost`)**: Mentor receives an `earning` ledger entry only when marked completed at or after `startsAt`.
- **Cancellation (`+refund`)**: If `startsAt - now >= 7,200,000 ms` (2 hours), `refund = cost`; otherwise `refund = Math.floor(cost * 0.5)`. Forfeited credits (`cost - refund`) remain in the platform pool.

---

## Business Rules Summary

| Action | Validation & Rejection Rules |
| :--- | :--- |
| **Book Slot** | 1. Slot/offer exists; 2. Not mentor's own offer; 3. Slot not in past (`startsAt > now`); 4. Slot not taken (`Booked`/`Completed`); 5. Learner has `< 3` `Booked` bookings; 6. No time overlap (`a.start < b.end && b.start < a.end`) with learner's `Booked` sessions as learner OR mentor; 7. `balance >= cost`. Checks 3–7 are all collected and reported together. |
| **Cancel Booking** | Only the booking's learner while status is `Booked`. `>= 2:00:00` before start = 100% refund; `< 2:00:00` (or already started while `Booked`) = `Math.floor(cost * 0.5)`. Always writes a `refund` ledger entry (even if 0). |
| **Complete Session** | Only the offer's mentor while status is `Booked` and `now >= startsAt`. Credits mentor `+cost` once. |
| **Rate Session** | Only the booking's learner, status `Completed`, integer `1..5`, once per booking. Updates offer average everywhere immediately. |
| **Create Offer** | Title 3–60 chars; valid category/level; duration 30 or 60; integer cost 1–5; 1–10 valid future slots with no duplicates or mentor cross-offer overlaps. |
| **Add Member** | Name 2–40 chars, case-insensitive unique; starts with 10 credits and empty ledger. |

---

## Design Decisions & Assumptions

- **Full-Stack Architecture**: Added an Express backend (`server.ts` + `data/skillswap.json`) per the explicit user prompt (*"make backend also"*), enforcing the exact same pure `src/core/rules.ts` functions on both server and client, with `localStorage` (`skillswap.v1`) fallback for offline resilience.
- **React + Vite Framework**: Kept the workspace's React 19 + Vite + Tailwind v4 stack while preserving strict separation between pure rules (`src/core/`) and thin UI (`src/components/`).
- **Pre-Check on Blocked UI Actions**: UI clicks on `aria-disabled="true"` controls run the pure rule locally first so reviewers see every rejection message cleanly without browser HTTP 400 console noise, while direct API calls to `/api/*` still return `400` on invalid actions.
- **Per-Tab Acting Member**: Kept `Acting as` in `sessionStorage` (with `localStorage` last-used fallback) so two browser tabs can act as two different members simultaneously against the same shared state.

---

## Known Issues

- Static-only hosts (such as GitHub Pages or Netlify Drop) serve only the compiled `dist/` frontend without the Express `/api/*` server; in that environment, the app automatically falls back to browser `localStorage` (`skillswap.v1`).
- If `localStorage` and backend are both unreachable (e.g., private mode with storage disabled and no server), state runs in memory and displays a persistent warning banner.

---

## AI Tools Used

- Built with Google AI Studio Build (`Gemini`).

---

## Deployment Steps

### Option A: Full-Stack Node Hosting (Render / Railway / Cloud Run)
1. Push repository to GitHub.
2. Set **Build Command**: `npm install && npm run build`
3. Set **Start Command**: `npm start` (`node server.ts`)
4. Expose port `3000` (or platform `PORT` env var).

### Option B: Static Frontend Hosting (with automatic `localStorage` fallback)
- **Netlify Drop**: Run `npm run build`, then drag the `dist/` folder onto `app.netlify.com/drop` and claim the site.
- **GitHub Pages**: Build `dist/` and publish `dist/` to `gh-pages` branch, or configure GitHub Actions Pages workflow to deploy `dist/`.
- **Vercel**: Import the repo, Framework Preset `Vite`, Build Command `npm run build`, Output Directory `dist`, and disable Deployment Protection so visitors are not prompted to log in.

> After deploying, open the final URL in a **private/incognito window**, verify `Roll No: 2601040027` is visible, and click **"Run self-tests"** in the footer.

---

## Requirement Compliance Table

| Requirement | Implementation File(s) & Function(s) |
| :--- | :--- |
| **R1** Five modules | `src/components/MarketplaceView.tsx`, `WalletView.tsx`, `BookingModal.tsx`, `MySessionsView.tsx`, `MentorDeskView.tsx` |
| **R2** No login + switcher | `src/components/Header.tsx`, `src/storage/clientStore.ts` (`resolveSelectedMemberId`) |
| **R3** 10 start credits + derived balance + cost 1–5 | `src/core/config.ts`, `src/core/rules.ts` (`getMemberBalance`, `auditCredits`) |
| **R4** Max 3 active bookings | `src/core/rules.ts` (`bookSlot` check #5 `LIMIT`) |
| **R5** 2-hour cancellation rule | `src/core/rules.ts` (`cancelBooking`, `previewCancellation`) |
| **R6** Refresh persistence | `server.ts`, `src/server/store.ts`, `src/storage/clientStore.ts` |
| **R7** Public access + visible Roll No | `src/components/Header.tsx`, `src/components/MarketplaceView.tsx`, `index.html` |
| **R8** Real `Date.now()` checks | `src/App.tsx` (30s ticker + `Date.now()` at click time), `server.ts` |
| **R9** Reject invalid actions cleanly | `src/core/rules.ts` (immutable `cloneState`), `src/components/ToastList.tsx` |
| **R10** Responsive 360px+ & accessible | `src/components/Header.tsx`, `MobileNav.tsx`, `Modal.tsx`, `WalletView.tsx` |
| **R11** Reset demo | `src/App.tsx` (`handleResetDemo`), `server.ts` (`POST /api/reset`), `src/core/seed.ts` |
