# SkillSwap 5-Minute Demo Script & Viva Guide

**Roll Number:** `2601040027`

## Part 1: Click-by-Click Walkthrough (~5 minutes)

1. **Landing & Roll Number (0:00–0:30)**
   - Open the app (`#/market`). Confirm **`Roll No: 2601040027`** is visible in the sticky header and hero, **"Acting as"** defaults to **Aarav Mehta (10 cr)**, and **15 offers** load.
   - Use **Search** (`"python"`), **Category** (`Programming`), **Level** (`Beginner`), and **Sort** (`Cost: Low to High`) together; confirm count updates (`Showing 1 of 15`). Click **Clear filters**.

2. **Successful Booking & Wallet Proof (0:30–1:15)**
   - On **Calculus: Limits & Derivatives** (Rohan Das, 3 credits), click **Book session**, pick a slot **more than 6 hours away** (e.g. tomorrow 12:00 PM), verify *"Cost 3, balance after booking 7"*, and click **Confirm booking**.
   - Confirm modal shows a unique `BK-XXXXXX` ID. Click **View in My Sessions**.
   - Click **Wallet** in the nav: balance is **7**, Held in escrow is **3**, equation proof reads **`10 + (-3) = 7, matches`**, and **Credits reconcile** shows `60 / 60`.

3. **Blocked Booking Gates (1:15–2:30)**
   - **Own offer**: In Marketplace, click **Your offer** on *Python Basics for Absolute Beginners* -> red toast: `"You can't book your own offer."`
   - **Fully Booked / Taken / Past slot**: Click **Fully Booked** on *Poster Design with Canva* -> `"Fully booked: every slot is taken or has passed."` Open *IELTS Speaking Practice* or *Linear Algebra Crash Course*, expand **Earlier slots**, and click a **Passed** / **Passed · Taken** slot -> `"This slot is in the past (or has already started), so it can't be booked."`
   - **Insufficient credits**: Switch **Acting as** to **Sana Khan (4 cr)**. Open *Build a REST API with Flask* (5 credits) and click **Confirm booking** -> alert: `"Not enough credits: this session costs 5 but you have 4."`
   - **3-booking limit & Overlap**: Switch to **Aarav Mehta**. Book 2 more non-overlapping 1–2 credit sessions (e.g. *Resume & LinkedIn Review* and *Notion Study Planner Setup*) so Aarav holds **3 Booked** sessions. Try booking a 4th session (especially one overlapping an existing booked time) -> both `"Booking limit reached: you already have 3 active bookings..."` and `"Time clash: ..."` appear together.

4. **Full-Refund & 50%-Refund Cancellations (2:30–3:15)**
   - **Full refund (>= 2h)**: In **My Sessions**, click **Cancel session** on Aarav's *Calculus: Limits & Derivatives* (>6h away). Confirm modal says *"full refund"*. Confirm -> balance rises by +3 and the slot reopens in Marketplace.
   - **50% refund (< 2h)**: Book the near-term (75–110 min) slot on **Figma: Design Your First App Screen** (cost 3). Go to **My Sessions**, click **Cancel session** -> modal previews *"You'll get 1 credit back (50% of 3, rounded down...)"*. Confirm -> +1 refunded, 2 retained in platform pool.
   - *(Tip: If the seeded 75–110-minute slots have already passed because the demo sat open, switch to Diya Nair in **Mentor Desk**, create a quick offer using the **`+90 min`** chip with cost 3, then switch back to Aarav to book and cancel it!)*

5. **Mentor Completion & Rating (3:15–4:15)**
   - Switch **Acting as** to **Diya Nair** -> open **Mentor Desk**. Under **Bookings on my offers**, click **Mark completed** on Kabir Singh's past-start *Poster Design with Canva* -> Diya's balance increases by +1 and Wallet records an **Earning** entry. Click **Mark completed** on a future or Cancelled row -> blocked with exact reason.
   - Switch to **Sana Khan** -> open **My Sessions**. On *Linear Algebra Crash Course* (`Completed`), select **5 stars** and click **Submit rating** -> rating updates in Marketplace immediately. Click **Cancel session** on that Completed row -> blocked (`"Completed sessions can't be cancelled."`).

6. **Persistence, Self-Tests & Reset (4:15–5:00)**
   - Refresh the browser (`F5`) -> balances, bookings, and ratings remain intact.
   - Click **Run self-tests** in the footer -> verify **20 / 20** scenarios pass.
   - Click **Reset demo** -> confirm -> Aarav Mehta returns to **10 credits** and fresh slots are restored.

---

## Part 2: 10 Viva Questions & Short Spoken Answers

1. **Why is balance derived instead of stored as a column?**
   "If we stored balance separately, a bug could make the balance and ledger disagree. Deriving `10 + sum(ledger)` guarantees the wallet and transaction history can never drift."

2. **How is time overlap computed?**
   "Two intervals `[aStart, aEnd)` and `[bStart, bEnd)` overlap if and only if `aStart < bEnd && bStart < aEnd`. Using strict `<` lets back-to-back sessions like 10:00–11:00 and 11:00–12:00 succeed."

3. **Where does the 2-hour cancellation rule live?**
   "In `src/core/rules.ts` inside `cancelBooking` and `previewCancellation`, using `FULL_REFUND_WINDOW_MS = 7200000` from `src/core/config.ts`. Both the server and UI call that same pure function."

4. **What happens at exactly 2:00:00 before start?**
   "We check `startsAt - now >= 7200000`, so at exactly 2 hours (`7,200,000 ms`) the learner still gets the full 100% refund."

5. **Why use `localStorage` alongside the Express backend?**
   "The Express backend (`data/skillswap.json`) gives true server-side persistence across browsers and sessions, while `localStorage` (`skillswap.v1`) enables instant multi-tab sync via the `storage` event and offline static fallback."

6. **How does persistence work across refreshes and tabs?**
   "Every valid mutation writes atomically to `data/skillswap.json` on the server and mirrors to `localStorage` on the client, while `sessionStorage` stores each tab's `Acting as` member independently so two tabs can act as different users."

7. **How does a cancelled slot become free again?**
   "Slot availability is derived rather than stored: a slot is occupied only while a booking for it is `Booked` or `Completed`. Changing status to `Cancelled` automatically makes the slot `Available` again (if still in the future) while keeping the cancelled record for history."

8. **How is credit integrity guaranteed globally?**
   "Every action passes through `auditCredits(state)`, which verifies each member's balance equals `10 + sum(ledger)` and globally `sum(balances) + escrow + pool == 10 × members`—credits are never created or destroyed."

9. **Where do forfeited credits go on a late cancellation?**
   "The non-refunded portion (`cost - refund`) stays in the platform pool, never going to the mentor, so the global sum remains conserved."

10. **How was the application tested?**
    "With 20 automated tests in `src/tests/scenarios.ts` (all 14 official scenarios, edge boundaries, seed guarantees G1–G9, and a 1,000-step randomized fuzz test with a moving clock), plus end-to-end headless Chromium verification at desktop and 360 px mobile viewports."
