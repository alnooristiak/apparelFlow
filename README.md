# ApparelFlow

Multi-tenant garment manufacturing costing, tech pack, RBAC governance, and buyer FOB quotation platform built with Next.js (App Router), TypeScript, Tailwind CSS, Prisma, PostgreSQL, and `@react-pdf/renderer`.

## Core Capabilities
- **Costing Engine** (`src/lib/costingEngine.ts`): Knit (`kg/dz`) and Woven (`yds/dz`) fabric consumption, SMV/CM (`BDT/dz`), commercial overhead, profit margin, dual-currency FOB/pc (`USD` & `BDT`), and reverse target FOB net margin calculation.
- **RBAC & Maker-Checker Governance** (`src/lib/permissions.ts`):
  - `PLATFORM_SUPER_ADMIN`: Pre- and post-access-grant section inspection with `AuditLog`, subscription plan tiers, and per-org `allowedSectionsJson` toggles.
  - `ORG_ROOT_ADMIN`: Assigns `COSTING_ADMIN`, `APPROVAL_ADMIN`, `INVENTORY_ADMIN`, `TECHPACK_ADMIN`, and `MERCHANDISER` plus granular section permissions.
  - Maker-checker enforcement prevents self-approval and locks `APPROVED` versions (`v1.0` -> `v1.1+`).
- **Reports & PDF Quotations** (`/dashboard/reports` & `/api/reports`): FOB Costing Quotation (PDF + CSV), Fabric & Trim Consumption, Version Diff, Approval & Margin Audit, and Org Usage / Master Rate.

## Local Setup

1. **Install dependencies** (keeping cache/temp off `C:\`):
   ```powershell
   $env:npm_config_cache="E:\AntigravitY\cache\npm"
   $env:TEMP="E:\AntigravitY\temp"
   $env:TMP="E:\AntigravitY\temp"
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env` and set `DATABASE_URL` to your Neon or Supabase PostgreSQL connection string:
   ```env
   DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/apparealflow?sslmode=require"
   ```

3. **Push Prisma schema & seed PostgreSQL**:
   ```bash
   npx prisma generate
   npx prisma db push
   npx tsx prisma/seed.ts
   ```

4. **Run locally & verify**:
   ```bash
   npx tsc --noEmit
   npm run lint
   npm run build
   npm run dev
   ```

## Deploying Free on Vercel (with Neon or Supabase)

1. Provision a free PostgreSQL database on **Neon** or **Supabase** and copy its `DATABASE_URL`.
2. Push this repository (`E:\AntigravitY\ApparelFlow`) to **GitHub**.
3. Import the GitHub repository into **Vercel**:
   - **Framework Preset**: Next.js
   - **Build Command**: `npx prisma generate && next build`
   - **Environment Variables**: Add `DATABASE_URL` (and `DIRECT_URL` if using PgBouncer pooling).
4. Run `npx prisma db push` and `npx tsx prisma/seed.ts` once against your production `DATABASE_URL` to initialize tables and demo seed records.
# apparelFlow
