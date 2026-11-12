# VastraFlow ERP

Production-quality **Shirt Manufacturing & Wholesale Distribution ERP** built with Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Auth.js v5, Zod, and MongoDB Atlas (Mongoose).

---

## Core Technology Stack

- **Framework**: Next.js 16 App Router (`TypeScript`, `React 19`)
- **Styling & UI**: Tailwind CSS v4 + shadcn/ui (Radix UI primitives & `lucide-react`)
- **Database**: MongoDB Atlas with Mongoose ODM & transactional helpers (`withTransaction`)
- **Authentication**: Auth.js v5 Credentials provider (`bcryptjs` password hashing + JWT sessions + Edge proxy protection)
- **Validation**: Zod schemas (`src/lib/validation/`)
- **Testing**: Vitest + `mongodb-memory-server` (replica-set integration testing)
- **Deployment**: Vercel

---

## Project Architecture

```text
src/
  app/
    (auth)/
      login/              # Sign-in & one-time first administrator bootstrap UI
    (dashboard)/          # Authenticated ERP shell (sidebar + mobile bottom nav)
      dashboard/          # Live MongoDB operational overview
      products/           # Shirt styles & size-wise wholesale pricing
      size-sets/          # Configurable wholesale size sets (placeholder ready)
      inventory/          # Finished-goods size-wise stock (placeholder ready)
      raw-materials/      # Fabric & trim inventory + inward adjustments
      job-work/           # External stitching challans (placeholder ready)
      purchases/          # Fabric purchase bills & inward ledger (placeholder ready)
      customers/          # Retail shop directory & khata (placeholder ready)
      billing/            # Wholesale size-set invoicing (placeholder ready)
      outstanding/        # Retailer receivables & receipts (placeholder ready)
      suppliers/          # Fabric suppliers & job-workers directory
      expenses/           # Factory overheads & P&L (placeholder ready, RBAC)
      reports/            # GST, Day Book & Stock exports (placeholder ready, RBAC)
      audit-logs/         # System-wide security & mutation audit trail
      settings/           # Company profile, prefixes, user RBAC & password settings
    api/
      health/             # Secure MongoDB connectivity check (no secrets leaked)
      auth/[...nextauth]/ # Auth.js endpoints
      bootstrap/          # One-time first-admin setup endpoint
      ...
  components/
    layout/               # Responsive sidebar + mobile navigation shell
    dashboard/            # Dashboard overview cards & activity feed
    products/             # Shirt style UI components
    raw-materials/        # Fabric & trim UI components
    suppliers/            # Supplier & job-worker UI components
    inventory/            # Finished-goods UI scaffold
    billing/              # Wholesale billing UI scaffold
    customers/            # Retailer ledger UI scaffold
    settings/             # Company & staff settings UI
    audit/                # Audit trail UI
    shared/               # PageHeader, StatCard, ConfirmDialog, EmptyState, Loaders
    ui/                   # Reusable buttons, inputs, tables, dialogs, selects, badges, cards
  lib/
    db/                   # Cached Mongoose connection & transaction wrapper
    auth/                 # Auth.js exports & server auth/RBAC guards
    validation/           # Zod request & domain schemas
    utils/                # Client-safe formatting & class-name utilities
    domain/               # Server-verified pricing & business logic helpers
  models/                 # Mongoose schemas & transactional sequence counters
  services/               # Health, settings & audit services
  hooks/                  # Reusable client hooks (`useDebounce`, `useApiMutation`)
  types/                  # Strict ERP & NextAuth TypeScript declarations
```

---

## Setup Instructions

### 1. Prerequisites

- Node.js **20+** (tested on Node 24)
- npm **10+**
- A MongoDB Atlas cluster (M0 free tier or higher, replica set enabled for transactions)

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Update `.env.local` with your server-only secrets:

- `MONGODB_URI`: Your MongoDB Atlas `mongodb+srv://...` connection string
- `AUTH_SECRET`: Generate a strong random secret with:
  ```bash
  openssl rand -base64 32
  ```
- `AUTH_TRUST_HOST=true`

> **Security Note:** Never expose `MONGODB_URI` or `AUTH_SECRET` via `NEXT_PUBLIC_*` variables or client components.

### 4. Bootstrap Initial Administrator

You have two options on a fresh database:

- **Option A (CLI Seed):** Configure `INITIAL_ADMIN_*` in `.env.local` and run:
  ```bash
  npm run seed:admin
  ```
- **Option B (Web Bootstrap):** Start the app and open `/login` — when the `users` collection is empty, VastraFlow ERP presents a one-time setup form for your business profile and primary `ADMIN` user.

### 5. Run Development Server & Verify Health

```bash
npm run dev
```

Verify database connectivity via the health endpoint:

```bash
curl http://localhost:3000/api/health
```

Expected response when MongoDB Atlas is connected (`HTTP 200`):

```json
{
  "ok": true,
  "service": "VastraFlow ERP",
  "database": {
    "configured": true,
    "connected": true,
    "latencyMs": 24
  },
  "timestamp": "..."
}
```

If `MONGODB_URI` is not yet configured or unreachable, `/api/health` returns `HTTP 503` without exposing credentials.

---

## Verification & Quality Checks

```bash
# TypeScript type generation & strict check
npx next typegen && npx tsc --noEmit

# ESLint check
npm run lint

# Vitest transactional integration suite (mongodb-memory-server replica set)
npm test

# Production build
npm run build
```

---

## Deploying to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket and import it into Vercel.
2. Add `MONGODB_URI`, `AUTH_SECRET`, and `AUTH_TRUST_HOST=true` under **Project Settings -> Environment Variables**.
3. Ensure your MongoDB Atlas **Network Access** allowlist permits Vercel's egress IPs (or configure VPC peering / Atlas Private Endpoint).
4. Deploy — Vercel automatically builds with Next.js App Router and runs health checks on `/api/health`.
