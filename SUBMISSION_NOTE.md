# Submission Note — SkillSwap (Roll No: 2601040027)

**Completed Features:**
Built the full-stack SkillSwap peer skill exchange and time-credit platform with an Express backend (`server.ts` + atomic JSON store) and React/Vite frontend sharing one pure rules module (`src/core/rules.ts`). Implemented all five modules: Skill Marketplace (combined search, category/level filters, sorting, recommendations), Booking Modal (day-grouped slots, collapsed past slots, multi-error alerts, unique `BK-XXXXXX` IDs), Credit Wallet (derived `10 + ledger` balance, proof line, green global audit reconciliation, CSV export), My Sessions (status counts, List/7-day Calendar views, 2-hour refund preview modal, 1–5 star ratings), and Mentor Desk (offer creation with quick slots and overlap checks, earliest-first bookings, completion payout, leaderboard). Verified 20/20 unit/fuzz tests (`rules.test.ts`) and live desktop/mobile browser journeys.

**AI Tools Used:**
- Google AI Studio Build (`Gemini`)
- Other tools: <I will add>

**Known Issues:**
- Static-only hosts (GitHub Pages / Netlify Drop) serve `dist/` without the Express API and automatically use browser `localStorage` fallback.
