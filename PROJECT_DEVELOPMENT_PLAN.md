# Smart Student Management System — Project Development Plan

> **Status:** Planning only (implementation has **not** started; awaiting resolution of workspace path and terminal execution checks).
> **Target Runtime Declared:** Node.js `v26.15.0`, npm `11.21.3`

---

## 1. Project Overview & Goals

The **Smart Student Management System (SSMS)** is a web-based academic administration and student analytics platform designed to centralize student records, attendance, coursework/grades, timetables, fee tracking, and early-warning insights for institutions.

### Primary User Roles
- **Administrator:** Manages academic years, departments, courses, user accounts, role permissions, fee structures, and institution-wide reports.
- **Faculty / Instructor:** Manages assigned courses, marks session attendance, records assessment scores, publishes announcements, and monitors at-risk students.
- **Student:** Views timetable, attendance summary, grades/GPA, announcements, fee invoices, and academic alerts.
- **Parent / Guardian (Optional Phase):** Read-only portal for linked student attendance, grades, and fee status.

---

## 2. Recommended Technology Stack

*(To be confirmed before Phase 1 scaffolding)*

| Layer | Recommended Option | Rationale |
|---|---|---|
| **Language** | TypeScript (strict mode) | End-to-end type safety across DB, API, and UI |
| **Frontend + App Framework** | Next.js (App Router) + React + Tailwind CSS *or* React (Vite) + Express/Fastify API | Fast iteration, component ecosystem, clean REST/server-action boundaries |
| **Database & ORM** | PostgreSQL (or SQLite for local MVP) + Prisma ORM | Schema migrations, strong relational integrity, typed queries |
| **Authentication & RBAC** | JWT / HTTP-only session cookies + role middleware | Secure separation between Admin, Faculty, and Student routes |
| **Validation** | Zod | Runtime request/form validation shared with TypeScript types |
| **Testing** | Vitest / Node test runner + Supertest + Playwright | Unit tests for grading/GPA logic, API integration, and critical E2E flows |
| **Tooling** | ESLint, Prettier, `.env.example` | Consistent code quality and reproducible local setup |

---

## 3. Core Functional Modules

### 3.1 Authentication & Access Control
- Login/logout, password hashing (`argon2` or `bcrypt`), session management.
- Role-based access control (RBAC) enforced on both API endpoints and UI routes.
- Audit log for sensitive operations (grade changes, role updates, fee adjustments).

### 3.2 Student Information & Enrollment
- Student profiles (student ID, personal details, guardian contacts, admission cohort, status).
- Bulk CSV import/export with row-level validation preview.
- Program, department, semester/term, and course enrollment management.

### 3.3 Academic Structure & Timetable
- Departments, subjects/courses, credit hours, faculty assignments.
- Class scheduling with automated **room/instructor/cohort conflict detection**.

### 3.4 Smart Attendance Tracking
- Per-session or daily attendance marking (`Present`, `Absent`, `Late`, `Excused`).
- Real-time attendance percentage calculation per course and overall.
- Automated threshold warnings (e.g., flag students dropping below 75% attendance).

### 3.5 Assessments, Grading & Transcripts
- Configurable assessment weights (quizzes, assignments, midterms, finals).
- Automated letter grade, GPA, and cumulative GPA (CGPA) calculation.
- Exportable academic transcripts / report cards (PDF/printable view).

### 3.6 "Smart" Analytics & Early-Warning Engine
- Rule-based / trend-based at-risk student detection combining:
  - Low or declining attendance rate
  - Failing or sharply dropping assessment scores
  - Missing submissions
- Role-specific dashboards with actionable KPIs and filters.

### 3.7 Fees & Notifications (Secondary / Configurable Scope)
- Fee schedules, invoice generation, payment status tracking, and receipts.
- In-app announcements and targeted alerts (class-wide or student-specific).

---

## 4. High-Level Relational Data Model

- `User` (`id`, `email`, `passwordHash`, `role`, `isActive`, `createdAt`)
- `StudentProfile` (`id`, `userId`, `studentCode`, `fullName`, `dob`, `guardianName`, `guardianPhone`, `departmentId`, `admissionYear`, `status`)
- `FacultyProfile` (`id`, `userId`, `employeeCode`, `fullName`, `departmentId`)
- `Department` (`id`, `code`, `name`)
- `AcademicTerm` (`id`, `name`, `startDate`, `endDate`, `isCurrent`)
- `Course` (`id`, `code`, `title`, `credits`, `departmentId`)
- `CourseOffering` (`id`, `courseId`, `termId`, `facultyId`, `scheduleSlot`, `room`)
- `Enrollment` (`id`, `studentId`, `offeringId`, `enrolledAt`, `status`)
- `AttendanceRecord` (`id`, `enrollmentId`, `sessionDate`, `status`, `markedById`, `remarks`)
- `Assessment` (`id`, `offeringId`, `title`, `type`, `maxScore`, `weightPercent`, `dueDate`)
- `GradeEntry` (`id`, `assessmentId`, `studentId`, `score`, `gradedById`, `gradedAt`)
- `FeeInvoice` (`id`, `studentId`, `termId`, `amountDue`, `amountPaid`, `dueDate`, `status`)
- `Announcement` (`id`, `authorId`, `title`, `body`, `targetRole`, `offeringId`, `createdAt`)
- `AuditLog` (`id`, `actorId`, `action`, `entityType`, `entityId`, `metadata`, `createdAt`)

---

## 5. Phased Implementation Plan

### Phase 0: Environment & Workspace Verification *(Current Gate)*
- Confirm the intended project root (`D:\smart-student-management-system` vs `D:\Projects\smart-student-management-system`).
- Restore working terminal execution (`run_command` currently fails with `Access is denied.`) and verify `node -v` and `npm -v` inside the workspace.
- Initialize Git repository and baseline `.gitignore`.

### Phase 1: Foundation & Project Scaffolding
- Initialize Node/TypeScript project, linter, formatter, and test runner.
- Set up database schema (Prisma + SQLite/PostgreSQL), initial migration, and deterministic seed script (`admin`, sample `faculty`, `students`, `courses`).
- Implement health-check endpoint and centralized error/validation middleware.

### Phase 2: Authentication, RBAC & Core Directory
- Implement auth flow, session/JWT handling, and role guards.
- Build Admin management CRUD for Departments, Terms, Courses, Faculty, and Students.
- Build Student CSV import with dry-run validation.

### Phase 3: Enrollments, Timetable & Attendance
- Build CourseOffering & Enrollment workflows with capacity/conflict checks.
- Build Faculty attendance marking UI & API plus Student attendance history view.
- Add automated low-attendance threshold flags.

### Phase 4: Assessments, Grading & Transcripts
- Build configurable grading rubrics/weights per course offering.
- Implement score entry, validation (`0 <= score <= maxScore`), and GPA/CGPA computation.
- Add printable/exportable student grade reports.

### Phase 5: Smart Analytics, Announcements & Fees
- Build Admin & Faculty dashboards (attendance trends, pass/fail distribution, at-risk student list).
- Implement announcements/notifications and fee invoice/payment tracking (if in MVP scope).

### Phase 6: Verification, Hardening & Release Readiness
- Achieve comprehensive unit test coverage on GPA, attendance percentage, and conflict detection logic.
- Run API integration tests verifying strict RBAC isolation (students cannot access/modify other students' data or grades).
- Run end-to-end smoke tests, security/input-validation audit, and update `README.md` with setup instructions.

---

## 6. Open Decisions Before Starting Build

1. **Workspace Path:** Confirm whether development should live in `D:\smart-student-management-system` (currently opened) or `D:\Projects\smart-student-management-system`.
2. **Architecture Preference:** Monolithic Next.js app vs. separate React (Vite) frontend + Express/NestJS backend.
3. **Database:** SQLite (zero external setup for local dev) vs. PostgreSQL.
4. **MVP Scope:** Confirm whether Fee Management and Parent Portal are required in v1 or deferred to v2.
