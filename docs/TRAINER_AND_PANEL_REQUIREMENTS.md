# FORGE Loom LMS — Trainer Dashboard, Team Assignment, Batch & Mentor Panel Requirements

**Prepared for:** Rahul Sir & Development Agent  
**Context:** Post-Demo Feedback & Client Requirements (Dec 11, 2026)  
**Target Repo:** `winnovation1/LMS-winnovation` (`apps/client`, `apps/server`, `packages/shared-types`)

---

## 1. Executive Summary & Demo Gaps Observed

During the Trainer Portal demo (`apps/client/src/pages/trainer/DashboardPage.tsx`), multiple UI sections were incomplete, read-only, or stubbed out:
- **Sidebar Navigation:** Trainer currently has only **1** sidebar item (`Dashboard` in `apps/client/src/layout/roleNav.ts`), unlike Student (9 items) and Mentor (4 items).
- **Assignment Submissions & Grading:** `Pending Grading` shows `—`, and the **Assignment Submissions** card explicitly renders a placeholder (`"Assignment submission and grading APIs are not connected yet"`).
- **Batch / Cohort Visibility:** No batch management view exists to see **students per batch**, **batch details (course, trainer, overall progress)**, or bulk **Excel enrollment**.
- **Class Content Sharing:** Trainers have no way to upload/share class materials (**assignment PDFs, reference links, notes**) directly to students in a course/batch.
- **Excel Attendance:** Trainer offline attendance (`CourseSessionsPage.tsx`) supports manual marking only — Excel sheet import/export is missing (whereas Mentor `StudentRankingsPanel` already uses `xlsx` + `attendanceImport.ts`).
- **Team Assignment UI:** `Teams Connection` is read-only; there is no UI for assigning Students, Mentors, and Trainers to Teams.
- **Mentor Panel Student Editing:** Mentors can view student details, but cannot **add or edit student information** directly from the Mentor Panel.

---

## 2. How Teams Are Currently Assigned (Architecture Reference)

Before implementing the new UI, here is how `Team` and `Cohort` currently work in `apps/server/prisma/schema.prisma`:

- **`Team` (`schema.prisma#L688-L710`):**
  - **`collegeId`:** Scopes the team to a `College`.
  - **`mentorId`:** Optional FK to `User` (`"TeamMentor"`) — determines which Mentor sees the team in `/mentor/teams` and `/mentor`. Also, `StudentProfile.mentorId` links individual students to a `MentorProfile` for `/mentor/rankings`.
  - **`trainerId`:** Optional FK to `User` (`"TeamTrainer"`) — determines which Trainer sees the team in `Teams Connection` (`/trainer`).
  - **`problemStatementId`:** Optional FK to `ProblemStatement`.
  - **`TeamMember` (`schema.prisma#L714`):** Join table (`teamId`, `studentUserId`, `studentProfileId`) linking **Students** to a `Team`.
  - **Existing API (`apps/server/src/modules/teams/team.routes.ts`):** `POST /api/teams` and `PATCH /api/teams/:id` already exist for `CollegeAdmin` and `Trainer`, **but no frontend UI calls them yet** — teams are currently only populated via `seedMentorDemo.ts`.

- **`Cohort` (`schema.prisma#L674-L686`):**
  - Currently only stores `collegeId`, `name`, `startDate`, `endDate`, and `phase` (`apps/server/src/modules/cohorts/`).
  - **Gap:** `Cohort` is **not** connected to `Course`, `Trainer`, or `Enrollment`, so it cannot yet represent a course batch with student counts and batch progress.

---

## 3. Client & Product Requirements (Implementation Spec)

### 3.1 Split Trainer Side Navbar (`roleNav.ts` + `App.tsx`)
Update `Role.Trainer` in `apps/client/src/layout/roleNav.ts` and routes in `apps/client/src/App.tsx` so the Trainer Panel has a clean multi-page sidebar matching Student & Mentor panels:
1. **Dashboard** (`/trainer`) — KPIs, quick actions, pending grading, today's sessions, notifications.
2. **Batches** (`/trainer/batches`) — Batch list, student counts, course/trainer/progress details, Excel batch enrollment.
3. **Courses & Content** (`/trainer/courses`, `/trainer/courses/:id`) — Assigned courses, shared class resources (PDFs/links), and sessions.
4. **Sessions & Attendance** (`/trainer/sessions`) — Offline/live sessions, individual/bulk marking, Excel attendance import/export.
5. **Assessments** (`/trainer/assessments`) — Create assignments/quizzes, view student submissions, grade & give feedback.
6. **Teams** (`/trainer/teams`) — View & manage assigned teams (Students, Mentor, Trainer).

---

### 3.2 Trainer Dashboard Fixes (`apps/client/src/pages/trainer/DashboardPage.tsx`)
- Wire **Pending Grading** KPI and **Assignment Submissions** card to real backend submission/grading counts (remove the `"APIs are not connected yet"` placeholder).
- Verify **Sessions Today**, **View Course**, **Take Attendance**, and **Request Student Enrollment** buttons/flows work cleanly without dead states or broken redirects.
- Improve **Assigned Students** list with search/course filter and deduplication/grouping so students enrolled in multiple courses stay easy to scan.

---

### 3.3 Batch / Cohort Management & Details
- **Database / Backend (`schema.prisma` + `modules/cohorts/`):**
  - Extend `Cohort` (or introduce `Batch` + `BatchMember` / `Enrollment.cohortId`) to link:
    - `courseId` (Course taught in the batch)
    - `trainerId` (Assigned Trainer `User`)
    - Enrolled students (via `Enrollment` or join table)
  - Compute and return per-batch metrics in API DTOs:
    - **Number of students per batch** (`studentCount`)
    - **Batch details:** Course title/mode, assigned Trainer name/email, start/end dates, phase/status
    - **Batch progress %:** Average course/video completion across students in that batch.
- **Frontend (`/trainer/batches` & Batch Detail View):**
  - Display batch cards/table with student count, course, trainer, and progress bar.
  - Clicking a batch opens its student roster, progress breakdown, and enrollment actions.

---

### 3.4 Share Class Content to Students (PDFs, Links, Assignments)
- **Database / Backend:**
  - Add a `CourseResource` / `ClassContent` model (linked to `courseId` and optionally `cohortId`/`sessionId`, `uploadedById`) supporting:
    - `title`, `description`, `type` (`pdf` | `link` | `assignment` | `slides`)
    - `url` (uploaded via existing Cloudinary/storage upload pipeline or external URL)
    - `createdAt`
  - Endpoints for Trainer (`POST / DELETE /api/courses/:id/resources`) and Student (`GET /api/courses/:id/resources` for enrolled students).
- **Frontend:**
  - Trainer UI under **Courses & Content** to upload assignment PDFs or attach external links (Google Drive, GitHub, Docs, etc.) scoped to a course/batch.
  - Student UI inside Course Detail / Course Player (`CourseDetailPage.tsx`) to view and download shared PDFs and links.

---

### 3.5 Batch Enrollment & Attendance via Excel Sheet (`.xlsx` / `.csv`)
Reuse the existing `xlsx` library and parsing pattern in `apps/client/src/lib/attendanceImport.ts`:
1. **Batch Enrollment via Excel (`/trainer/batches`):**
   - Provide a downloadable `.xlsx` template (`name`, `email`, optional `batch`/`course`).
   - Trainer (or College Admin) uploads `.xlsx` / `.csv` -> preview matched/new students & validation errors -> confirm bulk enrollment into the selected Batch & Course.
   - Backend endpoint (e.g. `POST /api/cohorts/:id/enroll-import`) creates/links `Enrollment` records idempotently in a transaction and logs summary counts (`enrolled`, `alreadyEnrolled`, `invalid`).
2. **Attendance via Excel (`/trainer/sessions` & `CourseSessionsPage.tsx`):**
   - Add **Import Excel** and **Export Excel** buttons to Trainer session attendance (matching `StudentRankingsPanel.tsx`).
   - Parse `email` + `status` (`present` / `absent` / `excused`) from `.xlsx`/`.csv`, pre-fill the session attendance state, and persist via `markAttendance`.

---

### 3.6 Assessments & Grading Workflow
Extend `apps/server/src/modules/assessments/`:
- **Trainer:** Create/edit assessments (`quiz`, `exam`, `assignment`) with title, instructions, max score, due date, and optional attachment URL; view all student submissions; grade (`score`, `feedback`) with status (`pending` -> `submitted` -> `graded`).
- **Student:** View course/batch assessments, submit response links/PDFs, and see grades & feedback.
- **Trainer Dashboard:** Populate `Pending Grading` KPI and `Assignment Submissions` card with real counts and direct links to ungraded submissions.

---

### 3.7 Team Assignment Workflow (Students, Mentor & Trainer)
- Expose a clean **Manage Teams** UI (in College Admin and/or Trainer **Teams** page) backed by `POST /api/teams` and `PATCH /api/teams/:id`:
  - Create a team (`name`, `collegeId`, `problemStatementId`).
  - Assign/change **Mentor** (`mentorId`) and **Trainer** (`trainerId`) from college users with those roles.
  - Add/remove **Students** (`TeamMember` rows), syncing `StudentProfile.mentorId` cleanly when a Mentor is assigned so Mentor Rankings (`StudentRankingsPanel`) and Citadel (`CitadelHubPage`) stay consistent.

---

### 3.8 Mentor Panel — Add & Edit Student Information
- **Requirement:** Mentors requested the ability to add new student info or update existing mentee information directly from the Mentor Panel (`apps/client/src/components/mentor/StudentRankingsPanel.tsx` / Mentor Dashboard).
- **Backend (`apps/server/src/modules/teams/` or `modules/mentor/`):**
  - Add endpoints authorized for `Role.Mentor` (scoped to `viewer.collegeId`):
    - `POST /api/mentor/students` — Add a student to the mentor's college/roster (creating `User` + `StudentProfile` linked to the mentor's `MentorProfile.id`, or linking an existing student by email) + optionally assign to a team.
    - `PATCH /api/mentor/students/:studentProfileId` — Update student profile details (`name`, `domain`, `skills`, `linkedIn`, optional `teamId`).
- **Frontend (`StudentRankingsPanel.tsx`):**
  - Add an **+ Add Student** button in the Rankings toolbar opening a modal form (`Name`, `Email`, `Domain`, `Skills`, `LinkedIn`, `Team`).
  - Add an **Edit Info** button inside the Student Detail Modal (`detailRow`) so mentors can update any mentee's name, domain, skills, or LinkedIn URL live in the UI.

---

## 4. Verification & Quality Checklist for Implementation

Before merging any PR from this spec:
1. Run Prisma migration + `npm run prisma:generate --workspace=apps/server` and push schema to Neon DB.
2. Verify all forms enforce client + Zod validation (empty/invalid inputs, Excel bad columns/rows).
3. Ensure **zero** mock/placeholder messages remain on Trainer Dashboard, Batches, Assessments, or Teams.
4. Run:
   - `npm run typecheck`
   - `npm run test:unit --workspace=apps/client` & `apps/server`
   - `npm run build --workspace=packages/shared-types --workspace=apps/client --workspace=apps/server`
5. Verify responsive layout on Desktop (`1440px`) and Mobile (`390px`), and test end-to-end across **Trainer**, **Student**, **Mentor**, and **College Admin** accounts.
