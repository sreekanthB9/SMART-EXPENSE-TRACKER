# SmartSpend — Smart Personal Finance & Expense Tracker

SmartSpend is a full-stack personal finance management web application for tracking income, expenses, budgets, savings goals, monthly progress, analytics, smart financial insights, and downloadable multi-page PDF financial reports in **INR (₹)** or **USD ($)**.

## Architecture & Technology Stack

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 + Lucide Icons
- **Charts**: Recharts (Pie, Bar, Line, and Cumulative Savings Growth visualizations)
- **PDF & CSV Export**: `jsPDF` + `jspdf-autotable` with bundled Unicode `DejaVuSans` TTF fonts for crisp `₹` and `$` symbol rendering, embedded chart canvases, multi-page pagination, and page numbers
- **Backend**: Node.js (v24) + Express v5 + TypeScript + `zod` schema validation
- **Database**:
  - Local runtime: Built-in `node:sqlite` (`data/smartspend.db`) storing monetary values in exact integer minor units (paise / cents) alongside original currency codes
  - Cloud deployment schema: [`supabase/schema.sql`](supabase/schema.sql) with PostgreSQL tables and Row-Level Security (RLS) policies
- **Authentication**: Password hashing via `crypto.scrypt` with random salts, timing-safe comparison, `HttpOnly` session cookies backed by `sessions`, and single-use expiring password reset tokens

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run both the API server (`http://127.0.0.1:5000`) and Vite frontend (`http://127.0.0.1:5173`):
   ```bash
   npm run dev
   ```
3. Run TypeScript typechecking, production build, and automated API tests:
   ```bash
   npm run typecheck
   npm run build
   npm test
   ```
4. Production start (serves API + built static `dist/`):
   ```bash
   npm start
   ```
