# FORGE Loom LMS

> **Enterprise Multi-Tenant Learning Management System, Innovation Incubator & Career Launchpad**  
> **Official Repository:** [https://github.com/Winnovationforge/Forge-loom](https://github.com/Winnovationforge/Forge-loom)  
> **Universal Development Password:** `test1234`

[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18.3-61dafb.svg)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5.4-646cff.svg)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-v4.0-38bdf8.svg)](https://tailwindcss.com/)
[![Express](https://img.shields.io/badge/Express-4.21-lightgrey.svg)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Multi--Tenant-336791.svg)](https://www.postgresql.org/)
[![Prisma](https://img.shields.io/badge/Prisma-5.22-2d3748.svg)](https://www.prisma.io/)
[![Redis](https://img.shields.io/badge/Redis-6379-dc382d.svg)](https://redis.io/)

---

## 📚 Essential PDF Documentation & Specifications

The repository includes publication-ready, beautifully styled PDF technical documents featuring embedded SVG flowcharts, architectural diagrams, wireframe mockups, and database schemas. All PDFs are collected in the **[`essential-docs/`](file:///Users/winnovation/Downloads/loom-main/essential-docs)** (also accessible as **[`essential docs/`](file:///Users/winnovation/Downloads/loom-main/essential%20docs)**) directory:

| Document | Format | Description |
| :--- | :---: | :--- |
| **[The 12 Roles & Access Control Directory](file:///Users/winnovation/Downloads/loom-main/essential-docs/FORGE_LOOM_ROLES_AND_PERMISSIONS_DIRECTORY.pdf)** | `PDF` | Detailed guide explaining all 12 platform roles (College-Scoped, Cross-Ecosystem, Governance), data boundaries, seed accounts, and complete permissions matrix. |
| **[Product Requirements Document (PRD)](file:///Users/winnovation/Downloads/loom-main/essential-docs/FORGE_LOOM_PRD.pdf)** | `PDF` | Core strategic product specification detailing market vision, multi-role user journeys, Citadel Innovation Incubator, and algorithmic Builder Scoring. |
| **[Software Requirements Specification (SRS)](file:///Users/winnovation/Downloads/loom-main/essential-docs/FORGE_LOOM_SRS.pdf)** | `PDF` | IEEE 830 standard engineering specification covering functional features, system interfaces, non-functional latency/scale benchmarks, and security rules. |
| **[Master Architecture & Operational Manual](file:///Users/winnovation/Downloads/loom-main/essential-docs/FORGE_LOOM_LMS_ARCHITECTURE_MANUAL.pdf)** | `PDF` | Definitive system manual covering the active tech stack, 13 production modules, multi-role seed credentials, flow diagrams, and operational commands. |
| **[Wireframe & Screen Specification](file:///Users/winnovation/Downloads/loom-main/essential-docs/FORGE_LOOM_WIREFRAMES_SPECIFICATION.pdf)** | `PDF` | Visual wireframe blueprints, layout regions, responsive drawer rules, and data bindings for all 11 user portals and glassmorphic modals. |
| **[System Architecture & Scaling Guide](file:///Users/winnovation/Downloads/loom-main/essential-docs/FORGE_LOOM_SYSTEM_ARCHITECTURE.pdf)** | `PDF` | Engineering guide detailing the PERN stack, BullMQ asynchronous score recomputation, multi-tenant row isolation, and horizontal scaling to 50k users. |
| **[Master Architecture Manual (Markdown)](file:///Users/winnovation/Downloads/loom-main/docs/FORGE_LOOM_LMS_ARCHITECTURE_MANUAL.md)** | `MD` | Direct markdown version of the master platform manual. |
| **[Wireframes Specification (Markdown)](file:///Users/winnovation/Downloads/loom-main/docs/forge-loom-wireframes.md)** | `MD` | Original screen-by-screen component and data binding specifications. |
| **[PostgreSQL Database Design (Markdown)](file:///Users/winnovation/Downloads/loom-main/docs/postgres-database-design.md)** | `MD` | Detailed Prisma schema, foreign key relations, indexing strategy, and college scoping. |

---

## 🌟 Platform Highlights

* **Dual-Engine Learning Experience**: Seamlessly pairs structured video syllabus delivery with the **Citadel Innovation Incubator** (Sprint 1, 2, and 3 project cycles).
* **Multi-Tenant College Isolation**: Strict campus boundaries ensure student rosters, cohort schedules, and faculty assignments remain private between institutions (e.g., Forge Institute vs Riverside College).
* **Asynchronous Builder Score Engine**: Dynamic student XP algorithm derived from Attendance (20%), Projects (40%), Mentor Reviews (30%), and Peer Teamwork (10%) calculated via BullMQ and Redis.
* **1-on-1 Mentor Advisory**: Real-time slot availability queries, glassmorphic booking modals, calendar integration, and post-session milestone grading.
* **Corporate HR Talent Pool**: Pre-screened student profiles with skill tags, Builder Score range sliders, verified GitHub project portfolios, and interview scheduling.
* **Dynamic Verifiable PDF Certificates**: On-the-fly certificate generation with cryptographically signed tokens and public QR code verification (`/verify/:token`).
* **Batch Management (Cohorts)**: Super Admin creates batches that link a college, course, trainer, mentor and students (search, email, or Excel/CSV bulk import that can create missing student accounts). Batch members are enrolled in the batch course automatically; every panel shows students per batch and batch progress.
* **Role Panels with Sidebars**: Super Admin (Dashboard, Batches, Courses, Students, Trainers, Mentors, Course Admins, Colleges, Access Control), Course Admin (Dashboard, Courses, Batches, Course Content, Assessments, Progress & Certificates), Trainer (Dashboard, Batches, Courses & Content, Sessions & Attendance, Assessments, Teams), College Admin (Dashboard, Batches, Teams, Events) and Mentor (adds Batches plus Add/Edit student info).
* **Class Content & Assignments**: Trainers share PDFs, slides, notes and links with a course or one batch (Cloudinary upload or link); assignments with due dates and max scores, student submissions (file/link/text), grading with feedback, Excel grade export; Excel attendance import/export.
* **100% 2D Flat Vector Visuals**: Clean, modern SVG iconography across all student, mentor, college, and admin dashboards (free of dated 3D or emoji artifacts).

---

## 🛠️ Active Technology Stack

### Frontend Client (`apps/client` — Port `5173`)
* **Core Framework**: React 18.3.1 with TypeScript 5.6.3
* **Build Engine**: Vite 5.4.8 with Hot Module Replacement (HMR)
* **Styling**: Tailwind CSS v4.0 with custom glassmorphism design tokens and royal-blue brand palette
* **Routing**: React Router DOM 6.27.0 with dynamic role-guarded nesting (`RequireAuth`, `RequireRole`, `ROLE_HOME_PATH`)
* **Data Caching**: `@tanstack/react-query 5.59.16` for optimistic updates and caching
* **Visuals**: `lucide-react 0.454.0` icons and dedicated flat 2D vector illustrations (`.svg`)

### Backend API Server (`apps/server` — Port `4000`)
* **Runtime**: Node.js v22 (native ESM) executed via `tsx watch`
* **Web Framework**: Express 4.21.1 with `helmet`, `cors`, `cookie-parser`, and `morgan`
* **Database & ORM**: PostgreSQL (Port `5433`) queried via Prisma ORM 5.22.0
* **Cache & Queues**: Redis (Port `6379`) via `ioredis 5.4.1` and `bullmq 5.21.2`
* **Authentication**: `jsonwebtoken 9.0.2` (JWT session cookies) and `bcryptjs 2.4.3` password hashing
* **Validation**: `zod 3.23.8` schema validation for all endpoints
* **Documents & Media**: `pdfkit 0.20.1` + `qrcode 1.5.4` for automated certificates; AWS S3 SDK for uploads

### Shared Core (`packages/shared-types`)
* Unified TypeScript interfaces shared between client and server for all 11 roles, sprint states, and API contracts.

---

## 🔑 Seed User Directory & Credentials

All test accounts across all 11 roles use the **universal development password**:

```
Password: test1234
```

Seeded by `apps/server/src/scripts/resetAndSeed.ts` (data in `apps/server/src/scripts/demoSeed/data.ts`).

### Multi-Tenant College Clusters (Institution-Scoped Fixtures)

| College | Role | Name | Login Email | Demo state |
| :--- | :--- | :--- | :--- | :--- |
| **Forge Institute of Technology**<br>*(Greater Noida)* | **CollegeAdmin** | Sanjay Gupta | `sanjay.gupta@forgeloom.dev` | 2 pending trainer enrollment requests |
| | **Mentor** | Meera Iyer | `meera.iyer@forgeloom.dev` | 9 mentees, Teams Alpha / Beta / Gamma |
| | **Trainer** | Rahul Deshmukh | `rahul.deshmukh@forgeloom.dev` | Full Stack (offline), AWS, Data Analytics (draft) |
| | **Trainer** | Kavya Reddy | `kavya.reddy@forgeloom.dev` | Machine Learning (offline, session today), Generative AI |
| | **Student** | Arjun Malhotra | `arjun.malhotra@forgeloom.dev` | Main demo student: Team Alpha (Sprint 1 submitted), 3 certificates, Unity not started |
| | **Student** | Ishita Sharma | `ishita.sharma@forgeloom.dev` | Team Beta (Sprint 3 submitted → investor unlock) |
| | **Student** | Aarav Mehta | `aarav.mehta@forgeloom.dev` | Team Gamma, HR shortlisted |
| | **Student** | Priya Nair | `priya.nair@forgeloom.dev` | Team Beta, HR shortlisted |
| | **Student** | Rohan Verma | `rohan.verma@forgeloom.dev` | Team Gamma, below attendance threshold |
| | **Student** | Ananya Kapoor | `ananya.kapoor@forgeloom.dev` | Team Alpha |
| | **Student** | Kabir Singh | `kabir.singh@forgeloom.dev` | Team Alpha |
| | **Student** | Sneha Patel | `sneha.patel@forgeloom.dev` | Team Beta, Generative AI finished (certificate not yet issued) |
| | **Student** | Nikhil Yadav | `nikhil.yadav@forgeloom.dev` | New student, no team yet |
| **Riverside College of Engineering**<br>*(Pune)* | **CollegeAdmin** | Lakshmi Pillai | `lakshmi.pillai@forgeloom.dev` | |
| | **Mentor** | Vikram Rao | `vikram.rao@forgeloom.dev` | Team Delta (investor access granted) |
| | **Trainer** | Pooja Bansal | `pooja.bansal@forgeloom.dev` | Python for Beginners |
| | **Student** | Aditya Kulkarni | `aditya.kulkarni@forgeloom.dev` | Team Delta |
| | **Student** | Riya Joshi | `riya.joshi@forgeloom.dev` | Team Delta |
| | **Student** | Siddharth Jain | `siddharth.jain@forgeloom.dev` | Team Delta, Python finished (certificate not yet issued) |

### Cross-Ecosystem & Platform Governance Accounts

| Role | Name / Organization | Login Email | Default Route |
| :--- | :--- | :--- | :--- |
| **ForgeAdmin** | Anil Saxena | `anil.saxena@forgeloom.dev` | `/admin` |
| **CourseAdmin** | Neha Sharma (Academic Programs) | `neha.sharma@forgeloom.dev` | `/course-admin` |
| **Hr** | Divya Bhatia (Winnovation) | `divya.bhatia@forgeloom.dev` | `/hr` |
| **Speaker** | Karan Oberoi | `karan.oberoi@forgeloom.dev` | `/speaker` |
| **Sponsor** | Rohit Agarwal (Aravali Capital Partners) | `rohit.agarwal@forgeloom.dev` | `/sponsor` |
| **CommunityLeader** | Aman Chauhan (Greater Noida Developers Circle) | `aman.chauhan@forgeloom.dev` | `/community` |
| **MediaPartner** | Shreya Menon (TechPulse India) | `shreya.menon@forgeloom.dev` | `/media` |
| **Member** | Manish Tiwari | `manish.tiwari@forgeloom.dev` | `/member` |
| **Member** | Tanvi Arora | `tanvi.arora@forgeloom.dev` | `/member` |

---

## 🚀 Quick Start Guide

### 1. Prerequisites
* Node.js v20+ or v22
* Docker Desktop (for PostgreSQL & Redis)

### 2. Start Infrastructure Containers
```bash
docker compose -f infra/docker-compose.yml up -d
```
* PostgreSQL running on port `5433`
* Redis running on port `6379`

### 3. Run Database Migrations & Seed Accounts

> Troubleshooting `npm run dev`:
> * `Can't reach database server` (P1001) — no internet, Wi-Fi blocking port 5432 (try a hotspot), Neon project suspended, or an old `DATABASE_URL` in `apps/server/.env.local` (must end with `?sslmode=require`).
> * `EADDRINUSE :::4000` — another server is still running; stop it (`npx kill-port 4000`).
> * Pages show "The database is not up to date" (HTTP 503) — run `npm run db:migrate`, then restart.
```bash
# Apply Prisma migrations (includes 20261211120000_batches_resources_submissions:
# Cohort course/trainer/mentor, CohortMember, ClassResource, AssessmentSubmission).
# Databases that were kept in sync with `prisma db push` can run it too — the
# catch-up statements in it are idempotent. Or use `npx prisma db push`.
npm run db:migrate

# Dry run: shows the target database and its row counts, changes nothing
npm run seed --workspace=@forge-loom/server

# DESTRUCTIVE: backs up every table to ../db-backups/, wipes all data and
# reseeds the full demo dataset (all roles, password 'test1234').
# Check DATABASE_URL first: it may point at the team's shared database.
npm run seed --workspace=@forge-loom/server -- --confirm
```

### 4. Start the Application
```bash
# Concurrently builds shared-types, starts backend API (:4000) and frontend client (:5173)
npm run dev
```

Visit the application in your browser:
* **Frontend Application**: `http://localhost:5173`
* **Backend API Health Check**: `http://localhost:4000/health`

### 5. Typecheck & Verification
```bash
npm run typecheck
```

---

## 📐 LMS Wireframe Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Topbar: [Logo] [Role Badge]                 [Notifications 3] [Avatar]  │
├───────────────────┬─────────────────────────────────────────────────────┤
│ Sidebar           │ Main Content Viewport                               │
│                   │                                                     │
│ • Dashboard       │  [Greeting Header & College Department Info]        │
│ • Courses         │  ┌───────────┐ ┌───────────┐ ┌───────────┐ ┌──────┐ │
│ • Citadel Hub     │  │ Score XP  │ │ Courses   │ │ Attend %  │ │ Sess │ │
│ • Mentor Advisory │  └───────────┘ └───────────┘ └───────────┘ └──────┘ │
│ • Certifications  │                                                     │
│ • Events          │  [Active Course Banner]      [Mentor Advisory Card] │
│ • Sign Out        │  [Course Progress Bar 68%]   [Book 1-on-1 Session]  │
└───────────────────┴─────────────────────────────────────────────────────┘
```

* **Global Shell**: Shared header, responsive mobile drawer (`<768px`), and route-specific viewport canvas.
* **Student (`/student`)**: Stats cards, enrolled courses, Citadel 3-sprint stepper, and 1-on-1 mentor booking.
* **Mentor (`/mentor`)**: Student progress drill-down, Citadel team milestone grading, and weekly session availability.
* **Trainer (`/trainer`)**: Batch scheduling, attendance matrices, module assignments, and tests.
* **HR Recruiter (`/hr`)**: Searchable candidate talent pool with multi-skill filters and score range sliders.
* **College Admin (`/college`)**: Institutional student rosters, faculty counts, and department-level completion analytics.
* **Forge Super Admin (`/admin`)**: Cross-college registry, platform performance, and system health.

---

## 📦 Monorepo Directory Layout

```
loom-main/
├── apps/
│   ├── client/                  # React 18 + Vite + Tailwind CSS SPA
│   │   ├── public/images/       # Flat 2D vector assets (.svg)
│   │   └── src/
│   │       ├── auth/            # AuthContext, RequireAuth, RequireRole, roleHome
│   │       ├── components/      # Glassmorphic UI components, modals, charts
│   │       └── pages/           # 11 distinct role portal page suites
│   └── server/                  # Express 4.21 + Prisma API Server
│       ├── src/
│       │   ├── config/          # Prisma client, Redis connection, env config
│       │   ├── modules/         # 13 active production domain routers & services
│       │   ├── prisma/          # schema.prisma & PostgreSQL migrations
│       │   └── scripts/         # seed.ts idempotent database fixtures
├── packages/
│   └── shared-types/            # Unified TypeScript interfaces & Role enums
├── docs/                        # Complete technical specs and compiled PDFs
│   ├── FORGE_LOOM_LMS_ARCHITECTURE_MANUAL.pdf
│   ├── FORGE_LOOM_WIREFRAMES_SPECIFICATION.pdf
│   ├── FORGE_LOOM_SYSTEM_ARCHITECTURE.pdf
│   └── *.md
└── infra/
    └── docker-compose.yml       # Local PostgreSQL (5433) & Redis (6379)
```

---

## 🔒 Security & Architecture Integrity

* **Stateless Token Transport**: Session cookies are signed, HTTP-only, and verified per request.
* **Tenant Partitioning**: Prisma queries strictly filter on `collegeId` preventing cross-institution data leaks.
* **Rate Limiting & Helmet**: Hardened HTTP headers, CORS whitelisting, and brute-force protection.
* **Clean Git Hygiene**: Zero committed `.env` secrets, database dumps (`dump.rdb`), or build artifacts.

---
*Maintained by Forge Engineering &bull; [Winnovationforge/Forge-loom](https://github.com/Winnovationforge/Forge-loom)*
