// Wipes the database this server points at and reseeds the full demo dataset
// (scripts/demoSeed/data.ts): every role, both colleges, courses with real
// lessons, progress, attendance, certificates, events and the Citadel teams.
//
//   npx tsx src/scripts/resetAndSeed.ts             # dry run: target + row counts, changes nothing
//   npx tsx src/scripts/resetAndSeed.ts --confirm   # back up, wipe, reseed
//   (also: npm run seed / npm run seed -- --confirm)
//   --anchor=2026-12-12T17:00:00+05:30  seed dates relative to that moment
//                                       instead of now (e.g. ahead of a demo)
//
// DESTRUCTIVE with --confirm. apps/server/.env.local points at the team's
// SHARED Neon database, so this resets data for everyone using it. Before
// wiping, every table is exported to JSON under <repo parent>/db-backups/
// (override with --backup-dir=<path>). Only the schema's data is removed:
// tables, migrations and the _prisma_migrations history are untouched.
//
// Rows are written in the same shapes the services write them, and derived
// state is never hand-set: enrollment completion follows the real
// online/offline rules, Builder Scores come from recomputeBuilderScore(),
// and certificate PDFs are rendered by the certificate service's own
// template (Winnovation logo, seal and QR code).

import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OFFLINE_MIN_ATTENDANCE_PERCENT } from '@forge-loom/shared-types';
import { env } from '../config/env.js';
import { prisma, connectPrisma, disconnectPrisma } from '../config/prisma.js';
import { hashPassword } from '../utils/password.js';
import { recomputeBuilderScore } from '../modules/scoring/scoreCalculator.js';
import { regenerateCertificatePdf } from '../modules/certificates/certificate.service.js';
import * as D from './demoSeed/data.js';

const ISSUING_BODY = 'Winnovation';
const MEETING_LINK = 'https://meet.google.com/forgeloom-mentor-1'; // booking.service default
const IST_OFFSET_MS = 330 * 60_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// ─── Time helpers (India Standard Time, relative to the run) ───────────────

/**
 * The moment the dataset treats as "now". Defaults to the real run time;
 * `--anchor=<ISO time>` seeds ahead of a demo, e.g.
 * `--anchor=2026-12-12T17:00:00+05:30` makes "today" that evening.
 */
let anchorMs = Date.now();
function nowMs(): number {
  return anchorMs;
}

/** hh:mm IST on (today + day). */
function at(day: number, hour = 10, minute = 0): Date {
  const istNow = new Date(nowMs() + IST_OFFSET_MS);
  return new Date(
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate() + day, hour, minute) -
      IST_OFFSET_MS
  );
}

/** `hours` from now, rounded up to the next quarter hour. */
function hoursFromNow(hours: number): Date {
  const quarter = 15 * 60_000;
  return new Date(Math.ceil((nowMs() + hours * HOUR) / quarter) * quarter);
}

/** Never later than an hour ago: seeded history must not sit in the future. */
function past(date: Date): Date {
  return new Date(Math.min(date.getTime(), nowMs() - HOUR));
}

function istLabel(date: Date): string {
  return date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
}

function istTime(date: Date): string {
  return date.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
}

/** Older notifications show as read; the last two days stay unread. */
function isRead(createdAt: Date): boolean {
  return nowMs() - createdAt.getTime() > 2 * DAY;
}

// ─── Wipe & backup ─────────────────────────────────────────────────────────

async function listTables(): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ table_name: string }[]>`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name != '_prisma_migrations'
    ORDER BY table_name
  `;
  return rows.map((r) => r.table_name);
}

async function countRows(tables: string[]): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const [row] = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT COUNT(*)::int AS n FROM "${table}"`);
    counts[table] = row?.n ?? 0;
  }
  return counts;
}

async function backup(tables: string[], dir: string): Promise<void> {
  fs.mkdirSync(dir, { recursive: true });
  for (const table of tables) {
    const rows = await prisma.$queryRawUnsafe<unknown[]>(`SELECT * FROM "${table}"`);
    fs.writeFileSync(
      path.join(dir, `${table}.json`),
      JSON.stringify(rows, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2)
    );
  }
}

function databaseLabel(): string {
  try {
    const url = new URL(env.databaseUrl);
    return `${url.hostname}${url.pathname}`;
  } catch {
    return '(unparseable DATABASE_URL)';
  }
}

// ─── Seed ──────────────────────────────────────────────────────────────────

interface Person {
  userId: string;
  email: string;
  name: string;
  role: D.RoleName;
  college?: D.CollegeKey;
  /** Role-profile id (StudentProfile, MentorProfile, CourseAdminProfile, ...). */
  profileId?: string;
}

const people: Record<string, Person> = {};
const collegeIds: Record<D.CollegeKey, string> = { fit: '', rce: '' };

function person(key: string): Person {
  const p = people[key];
  if (!p) throw new Error(`Seed data references unknown person "${key}"`);
  return p;
}

function emailFor(spec: D.PersonSpec): string {
  return `${spec.first}.${spec.last}@${D.EMAIL_DOMAIN}`.toLowerCase();
}

async function notify(
  userKey: string,
  type:
    | 'booking_created'
    | 'booking_cancelled'
    | 'milestone_reviewed'
    | 'investor_access_granted'
    | 'session_cancelled'
    | 'certificate_issued'
    | 'hr_message',
  title: string,
  body: string | null,
  createdAt: Date
): Promise<void> {
  const when = past(createdAt);
  await prisma.notification.create({
    data: { userId: person(userKey).userId, type, title, body, createdAt: when, read: isRead(when) },
  });
}

async function seedCollegesAndPeople(): Promise<void> {
  for (const [key, college] of Object.entries(D.COLLEGES) as [D.CollegeKey, (typeof D.COLLEGES)[D.CollegeKey]][]) {
    const created = await prisma.college.create({
      data: {
        name: college.name,
        location: college.location,
        partnerTier: college.partnerTier,
        createdAt: at(college.createdDay, 9),
      },
    });
    collegeIds[key] = created.id;
  }

  for (const cohort of D.COHORTS) {
    await prisma.cohort.create({
      data: {
        collegeId: collegeIds[cohort.college],
        name: cohort.name,
        startDate: new Date(`${cohort.start}T09:00:00+05:30`),
        endDate: new Date(`${cohort.end}T18:00:00+05:30`),
        phase: cohort.phase,
        createdAt: at(-90, 10),
      },
    });
  }

  const passwordHash = await hashPassword(D.DEMO_PASSWORD);
  // Students last: their profile links to the college's mentor profile.
  const ordered = [...D.PEOPLE.filter((p) => p.role !== 'student'), ...D.PEOPLE.filter((p) => p.role === 'student')];

  for (const spec of ordered) {
    const name = spec.displayName ?? `${spec.first} ${spec.last}`;
    const email = emailFor(spec);
    const collegeId = spec.college ? collegeIds[spec.college] : undefined;
    const createdAt = at(spec.createdDay, 9, 30);
    const user = await prisma.user.create({
      data: { email, passwordHash, role: spec.role, collegeId, createdAt },
    });
    const entry: Person = { userId: user.id, email, name, role: spec.role, college: spec.college };
    const base = { userId: user.id, createdAt };

    switch (spec.role) {
      case 'student': {
        const extra = D.STUDENTS[spec.key];
        if (!extra) throw new Error(`No student profile data for ${spec.key}`);
        const mentorKey = D.PEOPLE.find((p) => p.role === 'mentor' && p.college === spec.college)?.key;
        const profile = await prisma.studentProfile.create({
          data: {
            ...base,
            collegeId,
            name,
            course: extra.course,
            skills: extra.skills,
            domain: extra.domain,
            mentorId: mentorKey ? person(mentorKey).profileId : undefined,
          },
        });
        entry.profileId = profile.id;
        break;
      }
      case 'mentor': {
        const m = D.MENTOR_PROFILES[spec.key];
        const profile = await prisma.mentorProfile.create({
          data: { ...base, collegeId, expertise: m?.expertise ?? [], bio: m?.bio },
        });
        entry.profileId = profile.id;
        break;
      }
      case 'trainer': {
        const profile = await prisma.trainerProfile.create({
          data: { ...base, collegeId, expertise: D.TRAINER_EXPERTISE[spec.key] ?? [] },
        });
        entry.profileId = profile.id;
        break;
      }
      case 'college_admin': {
        // Same rule as collegeProvisioning: the admin's display name is the college's.
        const collegeName = D.COLLEGES[spec.college!].name;
        const profile = await prisma.collegeProfile.create({
          data: { ...base, collegeId: collegeId!, collegeName, accreditationInfo: 'NAAC A+ accredited' },
        });
        entry.profileId = profile.id;
        break;
      }
      case 'course_admin': {
        const profile = await prisma.courseAdminProfile.create({
          data: { ...base, name, department: D.PARTNER_PROFILES.neha.department },
        });
        entry.profileId = profile.id;
        break;
      }
      case 'hr': {
        const hr = D.PARTNER_PROFILES.divya;
        const profile = await prisma.hrProfile.create({
          data: { ...base, companyName: hr.companyName, industry: hr.industry, companyDetails: hr.companyDetails },
        });
        entry.profileId = profile.id;
        break;
      }
      case 'speaker': {
        const s = D.PARTNER_PROFILES.karan;
        const profile = await prisma.speakerProfile.create({ data: { ...base, topics: [...s.topics], bio: s.bio } });
        entry.profileId = profile.id;
        break;
      }
      case 'sponsor': {
        const s = D.PARTNER_PROFILES.rohit;
        const profile = await prisma.sponsorProfile.create({
          data: { ...base, orgName: s.orgName, sponsorshipTier: s.sponsorshipTier },
        });
        entry.profileId = profile.id;
        break;
      }
      case 'community_leader': {
        const profile = await prisma.communityLeaderProfile.create({
          data: { ...base, orgName: D.PARTNER_PROFILES.aman.orgName },
        });
        entry.profileId = profile.id;
        break;
      }
      case 'media_partner': {
        const s = D.PARTNER_PROFILES.shreya;
        const profile = await prisma.mediaPartnerProfile.create({
          data: { ...base, outlet: s.outlet, accessLevel: s.accessLevel },
        });
        entry.profileId = profile.id;
        break;
      }
      case 'member': {
        const interests = spec.key === 'manish' ? D.PARTNER_PROFILES.manish.interests : D.PARTNER_PROFILES.tanvi.interests;
        const profile = await prisma.memberProfile.create({ data: { ...base, interests: [...interests] } });
        entry.profileId = profile.id;
        break;
      }
      case 'forge_admin':
        break; // no profile table for this role
    }
    people[spec.key] = entry;
  }
}

// ─── Courses, progress, attendance, certificates ───────────────────────────

interface SeededCourse {
  id: string;
  spec: D.CourseSpec;
  sessionIds: string[];
  sessionDates: Date[];
}
const courses = {} as Record<D.CourseKey, SeededCourse>;
const certificatesToRender: string[] = [];

async function seedCourses(): Promise<void> {
  const courseAdmin = person('neha');
  for (const spec of D.COURSES) {
    const created = await prisma.course.create({
      data: {
        title: spec.title,
        description: spec.description,
        createdBy: courseAdmin.profileId!,
        deliveryMode: spec.deliveryMode,
        durationHours: spec.durationHours,
        durationDays: spec.durationDays,
        price: 0,
        currency: 'INR',
        status: spec.status,
        trainerId: spec.trainer ? person(spec.trainer).userId : null,
        createdAt: at(spec.createdDay, 11),
        syllabus: {
          create: spec.lessons.map((lesson, i) => ({
            dayNumber: i + 1,
            title: lesson.title,
            description: lesson.description,
            youtubeVideoId: lesson.youtubeVideoId,
          })),
        },
      },
    });
    courses[spec.key] = { id: created.id, spec, sessionIds: [], sessionDates: [] };
  }

  for (const key of ['fullstack', 'ml'] as const) {
    const course = courses[key];
    const trainerId = course.spec.trainer ? person(course.spec.trainer).userId : null;
    for (const [i, s] of D.SESSIONS[key].entries()) {
      const scheduledDate = at(s.day, s.hour);
      const session = await prisma.courseSession.create({
        data: {
          courseId: course.id,
          dayNumber: i + 1,
          scheduledDate,
          mode: 'offline',
          status: s.status,
          trainerId,
          createdAt: at(course.spec.createdDay, 12),
        },
      });
      course.sessionIds.push(session.id);
      course.sessionDates.push(scheduledDate);
    }
  }

  for (const a of D.ASSESSMENTS) {
    await prisma.assessment.create({
      data: { courseId: courses[a.course].id, title: a.title, type: a.type, scheduledDate: at(a.day, 10) },
    });
  }
}

async function issueSeedCertificate(
  studentKey: string,
  course: SeededCourse,
  enrollmentId: string,
  completedAt: Date
): Promise<void> {
  const issuedAt = past(new Date(completedAt.getTime() + DAY));
  const token = randomBytes(24).toString('hex');
  const certificate = await prisma.certificate.create({
    data: {
      studentId: person(studentKey).userId,
      courseId: course.id,
      enrollmentId,
      courseTitle: course.spec.title,
      issuingBody: ISSUING_BODY,
      token,
      pdfKey: `certificates/${token}.pdf`,
      issuedAt,
      createdAt: issuedAt,
    },
  });
  certificatesToRender.push(certificate.id);
  await notify(studentKey, 'certificate_issued', `Certificate issued for ${course.spec.title}`, `Issued by ${ISSUING_BODY}`, issuedAt);
}

async function seedOfflineLearning(): Promise<void> {
  for (const e of D.OFFLINE_ENROLLMENTS) {
    const course = courses[e.course];
    const sessions = D.SESSIONS[e.course];
    const marks = D.OFFLINE_ATTENDANCE[e.course][e.student] ?? [];
    const trainerId = person(course.spec.trainer!).userId;

    for (const [i, present] of marks.entries()) {
      const markedAt = new Date(course.sessionDates[i]!.getTime() + 2 * HOUR);
      await prisma.attendanceRecord.create({
        data: {
          sessionId: course.sessionIds[i]!,
          studentId: person(e.student).userId,
          status: present ? 'present' : 'absent',
          markedBy: trainerId,
          markedAt,
          createdAt: markedAt,
        },
      });
    }

    // The real offline policy (courseCompletion.offlineAttendance).
    const held = sessions.filter((s) => s.status === 'completed').length;
    const remaining = sessions.filter((s) => s.status === 'scheduled').length;
    const attended = marks.filter((present, i) => present && sessions[i]?.status === 'completed').length;
    const complete = held > 0 && remaining === 0 && attended * 100 >= OFFLINE_MIN_ATTENDANCE_PERCENT * held;
    if (e.certificate && !complete) {
      throw new Error(`Seed data gives ${e.student} a ${e.course} certificate without meeting attendance`);
    }
    const lastHeld = course.sessionDates[held - 1];
    const completedAt = complete && lastHeld ? new Date(lastHeld.getTime() + 3 * HOUR) : null;

    const enrollment = await prisma.enrollment.create({
      data: {
        studentId: person(e.student).userId,
        courseId: course.id,
        status: complete ? 'completed' : 'active',
        paymentAmount: 0,
        enrolledAt: at(e.enrolledDay, 12),
        createdAt: at(e.enrolledDay, 12),
        completedAt,
      },
    });
    if (e.certificate && completedAt) {
      await issueSeedCertificate(e.student, course, enrollment.id, completedAt);
    }
  }
}

async function seedOnlineLearning(): Promise<void> {
  for (const e of D.ONLINE_PROGRESS) {
    const course = courses[e.course];
    const lessons = course.spec.lessons;
    const studentId = person(e.student).userId;
    const span = Math.max(1, -e.enrolledDay - 1);
    let lastCompletion: Date | null = null;

    for (const [i, pct] of e.lessons.entries()) {
      const lesson = lessons[i]!;
      const completed = pct >= 90; // videoProgress.policy COMPLETION_THRESHOLD_PERCENT
      const when = past(at(e.enrolledDay + Math.round((span * (i + 1)) / lessons.length), 19, 15));
      await prisma.videoProgress.create({
        data: {
          studentId,
          courseId: course.id,
          dayNumber: i + 1,
          durationSeconds: lesson.seconds,
          lastPositionSeconds: completed ? lesson.seconds : Math.floor((lesson.seconds * pct) / 100),
          percentWatched: pct,
          completed,
          createdAt: when,
          updatedAt: when,
        },
      });
      if (completed) lastCompletion = when;
    }

    // The real online rule: every lesson on the syllabus complete.
    const complete = e.lessons.length === lessons.length && e.lessons.every((p) => p >= 90);
    if (e.certificate && !complete) {
      throw new Error(`Seed data gives ${e.student} a ${e.course} certificate without finishing every lesson`);
    }
    const enrollment = await prisma.enrollment.create({
      data: {
        studentId,
        courseId: course.id,
        status: complete ? 'completed' : 'active',
        paymentAmount: 0,
        enrolledAt: at(e.enrolledDay, 18),
        createdAt: at(e.enrolledDay, 18),
        completedAt: complete ? lastCompletion : null,
      },
    });
    if (e.certificate && lastCompletion) {
      await issueSeedCertificate(e.student, course, enrollment.id, lastCompletion);
    }
  }
}

/**
 * Batches: one batch per (published course, college) that has enrolled
 * students, linked to the course trainer and the college mentor, with the
 * enrolled students as members — plus shared class content and a graded /
 * pending assignment so the batch, trainer and student panels have real data.
 */
async function seedBatches(): Promise<void> {
  const courses = await prisma.course.findMany({
    where: { status: 'published', trainerId: { not: null } },
    include: { enrollments: { where: { status: { in: ['active', 'completed'] } } } },
    orderBy: { createdAt: 'asc' },
  });
  const students = await prisma.user.findMany({
    where: { role: 'student' },
    select: { id: true, collegeId: true },
  });
  const collegeOf = new Map(students.map((u) => [u.id, u.collegeId]));
  const mentors = await prisma.user.findMany({ where: { role: 'mentor' }, include: { mentorProfile: true } });
  const colleges = await prisma.college.findMany();

  let batchNo = 0;
  for (const course of courses) {
    const byCollege = new Map<string, string[]>();
    for (const e of course.enrollments) {
      const collegeId = collegeOf.get(e.studentId);
      if (!collegeId) continue;
      byCollege.set(collegeId, [...new Set([...(byCollege.get(collegeId) ?? []), e.studentId])]);
    }
    for (const [collegeId, memberIds] of byCollege) {
      batchNo += 1;
      const college = colleges.find((c) => c.id === collegeId);
      const mentor = mentors.find((m) => m.collegeId === collegeId);
      const code = course.title.split(/\s+/).map((w) => w[0]).join('').replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase();
      const batch = await prisma.cohort.create({
        data: {
          collegeId,
          name: `${code}-${String(batchNo).padStart(2, '0')} · ${college?.name.split(' ')[0] ?? 'Batch'}`,
          description: `${course.title} batch at ${college?.name ?? 'the college'}.`,
          startDate: at(-30, 9),
          endDate: at(45, 18),
          phase: 'bootcamp',
          courseId: course.id,
          trainerId: course.trainerId,
          mentorId: mentor?.id ?? null,
          createdAt: at(-32, 11),
          members: {
            create: memberIds.map((studentId) => ({ studentId, createdAt: at(-30, 10) })),
          },
        },
      });

      await prisma.classResource.createMany({
        data: [
          {
            courseId: course.id,
            cohortId: null,
            uploadedById: course.trainerId,
            title: `${course.title} — course handbook`,
            description: 'Syllabus, schedule and grading policy.',
            type: 'pdf',
            url: 'https://www.africau.edu/images/default/sample.pdf',
            createdAt: at(-29, 12),
          },
          {
            courseId: course.id,
            cohortId: batch.id,
            uploadedById: course.trainerId,
            title: 'Starter code repository',
            description: 'Clone this before the next class.',
            type: 'link',
            url: 'https://github.com/github/gitignore',
            createdAt: at(-10, 18),
          },
        ],
      });

      const assignment = await prisma.assessment.create({
        data: {
          courseId: course.id,
          cohortId: batch.id,
          title: 'Mini project — submit your repository',
          type: 'assignment',
          instructions: 'Build the module exercise and share your GitHub repository link.',
          maxScore: 50,
          scheduledDate: at(-7, 9),
          dueDate: at(3, 23, 59),
          createdById: course.trainerId,
          createdAt: at(-7, 9),
        },
      });
      // First member graded, second submitted (pending grading), rest to do.
      const [first, second] = memberIds;
      if (first) {
        await prisma.assessmentSubmission.create({
          data: {
            assessmentId: assignment.id,
            studentId: first,
            responseUrl: 'https://github.com/github/gitignore',
            notes: 'Completed all tasks.',
            status: 'graded',
            score: 44,
            feedback: 'Clean structure — add tests next time.',
            submittedAt: at(-2, 20),
            gradedAt: at(-1, 11),
            gradedById: course.trainerId,
          },
        });
      }
      if (second) {
        await prisma.assessmentSubmission.create({
          data: {
            assessmentId: assignment.id,
            studentId: second,
            responseUrl: 'https://github.com/github/docs',
            submittedAt: at(-1, 21),
          },
        });
      }
    }
  }
}

async function seedTrainerRequests(): Promise<void> {
  for (const r of D.TRAINER_REQUESTS) {
    const trainer = person(r.trainer);
    const admin = D.PEOPLE.find((p) => p.role === 'college_admin' && p.college === trainer.college)!;
    const requestedAt = past(at(r.requestedDay, 10, 30));
    const decidedAt = r.decidedDay !== undefined ? past(at(r.decidedDay, 15)) : null;
    await prisma.trainerEnrollmentRequest.create({
      data: {
        trainerId: trainer.userId,
        studentId: person(r.student).userId,
        courseId: courses[r.course].id,
        collegeId: collegeIds[trainer.college!],
        reviewerId: decidedAt ? person(admin.key).userId : null,
        status: r.status,
        requestedAt,
        decidedAt,
        createdAt: requestedAt,
      },
    });
  }
}

// ─── Citadel ───────────────────────────────────────────────────────────────

const problemIds: Record<string, string> = {};
const eventIds: Record<string, string> = {};

async function seedProblemStatements(): Promise<void> {
  for (const ps of D.PROBLEM_STATEMENTS) {
    const created = await prisma.problemStatement.create({
      data: {
        title: ps.title,
        description: ps.description,
        overview: ps.overview,
        source: ps.source,
        domain: ps.domain,
        tags: ps.tags,
        teamSize: ps.teamSize,
        durationWeeks: ps.durationWeeks,
        difficulty: ps.difficulty,
        status: 'open',
        featured: ps.featured,
        postedBy: person(ps.postedBy).userId,
        createdAt: at(ps.createdDay, 11),
        deliverables: { create: ps.deliverables.map((title, order) => ({ title, order })) },
      },
    });
    problemIds[ps.key] = created.id;
  }
}

/** Score events are written exactly as sprint.service writes them. */
async function seedTeams(): Promise<void> {
  for (const t of D.TEAMS) {
    const mentor = person(t.mentor);
    const team = await prisma.team.create({
      data: {
        name: t.name,
        collegeId: collegeIds[t.college],
        mentorId: mentor.userId,
        trainerId: person(t.trainer).userId,
        problemStatementId: problemIds[t.problem],
        createdAt: at(t.createdDay, 10),
        members: {
          create: t.members.map((key) => ({
            studentUserId: person(key).userId,
            studentProfileId: person(key).profileId,
            createdAt: at(t.createdDay, 10),
          })),
        },
      },
    });

    for (const s of t.sprints) {
      const done = s.tasks.filter((task) => task.status === 'completed').length;
      const progressPercent =
        s.status === 'complete' ? 100 : s.tasks.length > 0 ? Math.round((done / s.tasks.length) * 100) : 0;
      const sprint = await prisma.sprint.create({
        data: {
          teamId: team.id,
          cycleNumber: s.cycle,
          status: s.status,
          startDate: at(s.startDay, 9),
          endDate: at(s.startDay + 14, 18),
          progressPercent,
          createdAt: at(t.createdDay, 10),
          tasks: {
            create: s.tasks.map((task, order) => ({
              title: task.title,
              status: task.status,
              dueDate: at(task.dueDay, 18),
              order,
            })),
          },
        },
      });

      if (s.submission) {
        const submittedAt = past(at(s.submission.demoDay, 17));
        const submission = await prisma.milestoneSubmission.create({
          data: {
            sprintId: sprint.id,
            teamId: team.id,
            artifactUrls: s.submission.artifactUrls,
            demoDate: at(s.submission.demoDay, 15),
            createdAt: submittedAt,
          },
        });
        if (s.feedback) {
          const reviewedAt = at(s.feedback.day, 12);
          await prisma.milestoneFeedback.create({
            data: {
              milestoneSubmissionId: submission.id,
              mentorId: mentor.userId,
              comment: s.feedback.comment,
              rating: s.feedback.rating,
              createdAt: reviewedAt,
            },
          });
          for (const key of t.members) {
            await prisma.scoreEvent.create({
              data: {
                studentId: person(key).userId,
                category: 'mentor',
                points: s.feedback.rating * 20,
                reason: `Mentor feedback (${s.feedback.rating}/5) on Sprint Cycle ${s.cycle}`,
                sourceRef: sprint.id,
                createdAt: reviewedAt,
              },
            });
            await notify(key, 'milestone_reviewed', `Sprint Cycle ${s.cycle} reviewed`, s.feedback.comment, reviewedAt);
          }
        }
      }

      if (s.status === 'complete') {
        const completedAt = at(s.feedback?.day ?? s.startDay + 14, 13);
        for (const key of t.members) {
          // sprint.service records 100/3 per cycle; the Int column stores 33.
          await prisma.scoreEvent.create({
            data: {
              studentId: person(key).userId,
              category: 'project',
              points: 33,
              reason: `Completed Sprint Cycle ${s.cycle}`,
              sourceRef: sprint.id,
              createdAt: completedAt,
            },
          });
          await prisma.scoreEvent.create({
            data: {
              studentId: person(key).userId,
              category: 'team',
              points: 30,
              reason: `Peer collaboration in ${t.name} — Sprint Cycle ${s.cycle}`,
              sourceRef: sprint.id,
              createdAt: completedAt,
            },
          });
        }
      } else if (s.status === 'submitted' && !t.sprints.some((x) => x.status === 'complete' && x.cycle > s.cycle)) {
        // Team effort on the cycle currently under review.
        for (const key of t.members) {
          await prisma.scoreEvent.create({
            data: {
              studentId: person(key).userId,
              category: 'team',
              points: 20,
              reason: `Sprint Cycle ${s.cycle} task collaboration in ${t.name}`,
              sourceRef: sprint.id,
              createdAt: past(at(s.submission?.demoDay ?? -1, 18)),
            },
          });
        }
      }
    }

    if (t.grantDay !== undefined) {
      const grantedAt = at(t.grantDay, 13);
      await prisma.investorAccessGrant.create({
        data: { teamId: team.id, reason: '3 sprint cycles complete', grantedAt, createdAt: grantedAt },
      });
      await prisma.problemStatement.update({ where: { id: problemIds[t.problem] }, data: { status: 'closed' } });
      for (const key of [...t.members, t.mentor]) {
        await notify(
          key,
          'investor_access_granted',
          `${t.name} unlocked investor access!`,
          'All 3 sprint cycles are complete — investors can now view your team.',
          grantedAt
        );
      }
    }
  }
}

// ─── Mentor sessions (bookings) ────────────────────────────────────────────

interface BookingSpec {
  title: string;
  mentor: string;
  requester: string;
  /** Group invitees (mentor-scheduled). Empty for a student-booked 1:1. */
  attendees: string[];
  when: Date;
  durationMinutes: number;
  status: 'upcoming' | 'completed' | 'cancelled';
  agenda: string[];
  /** For completed group sessions: who attended (others = absent). */
  absent?: string[];
  note?: string;
  createdAt: Date;
}

function attendanceNote(spec: BookingSpec): string {
  const recordedAt = new Date(spec.when.getTime() + spec.durationMinutes * 60_000);
  const entries = spec.attendees.map((key) => {
    const p = person(key);
    return `${p.name} (${p.email}) [${spec.absent?.includes(key) ? 'Absent' : 'Present'}]`;
  });
  return `Attendance: ${entries.join(', ')} · Recorded at ${istTime(recordedAt)}`;
}

async function seedBookings(): Promise<void> {
  const alpha = ['arjun', 'ananya', 'kabir'];
  const beta = ['ishita', 'priya', 'sneha'];
  const gamma = ['aarav', 'rohan'];
  const delta = ['aditya', 'riya', 'siddharth'];
  // Three hours after "now": stays upcoming (joinable) through an evening demo.
  const reviewSoon = hoursFromNow(3);

  const bookings: BookingSpec[] = [
    {
      title: 'Project Ideation & Scope Definition',
      mentor: 'meera', requester: 'arjun', attendees: [...alpha, ...beta, ...gamma],
      when: at(-20, 11), durationMinutes: 60, status: 'completed', absent: ['kabir'],
      agenda: ['Walk through open problem statements', 'Agree team scopes and success metrics', 'Set Sprint 1 goals'],
      createdAt: at(-23, 10),
    },
    {
      title: 'Sprint 1 Review — Team Gamma',
      mentor: 'meera', requester: 'aarav', attendees: gamma,
      when: at(-17, 15), durationMinutes: 45, status: 'completed',
      agenda: ['Demo tenant isolation', 'Review RBAC test coverage', 'Plan Cycle 2 telemetry work'],
      createdAt: at(-19, 10),
    },
    {
      title: 'Sprint 2 Checkpoint — Team Beta',
      mentor: 'meera', requester: 'ishita', attendees: beta,
      when: at(-15, 16), durationMinutes: 45, status: 'completed', absent: ['sneha'],
      agenda: ['Fault-injection results', 'p99 latency deep dive', 'Final cycle scope'],
      createdAt: at(-18, 10),
    },
    {
      title: 'Resume & Interview Prep',
      mentor: 'meera', requester: 'ananya', attendees: [],
      when: at(-7, 17), durationMinutes: 30, status: 'completed',
      agenda: ['Resume walkthrough', 'Mock behavioural questions'],
      note: 'Reviewed resume for the Winnovation graduate role. Action items: quantify project impact and add the Team Alpha demo link.',
      createdAt: at(-9, 20),
    },
    {
      title: 'Sprint 1 Architecture Review — Team Alpha',
      mentor: 'meera', requester: 'arjun', attendees: alpha,
      when: at(-6, 11), durationMinutes: 45, status: 'completed',
      agenda: ['Schema & auth API review', 'Risk engine design', 'Deployment plan'],
      createdAt: at(-8, 10),
    },
    {
      title: 'Weekly Sync — Team Alpha',
      mentor: 'meera', requester: 'arjun', attendees: alpha,
      when: at(-3, 11), durationMinutes: 30, status: 'cancelled',
      agenda: ['Blockers', 'Next steps'],
      createdAt: at(-5, 10),
    },
    {
      title: 'Team Alpha — Sprint 1 Milestone Review',
      mentor: 'meera', requester: 'arjun', attendees: alpha,
      when: reviewSoon, durationMinutes: 45, status: 'upcoming',
      agenda: ['Review Sprint 1 GitHub deliverables', 'Unblock demo deployment & risk engine tasks', 'Set Sprint 2 milestones'],
      createdAt: at(-2, 10),
    },
    {
      title: 'Team Beta — Final Cycle Review & Investor Readiness',
      mentor: 'meera', requester: 'ishita', attendees: beta,
      when: at(1, 15), durationMinutes: 60, status: 'upcoming',
      agenda: ['Live demo of the task auction marketplace', 'Pitch deck feedback', 'Investor Q&A rehearsal'],
      createdAt: at(-1, 11),
    },
    {
      title: '1:1 Career Guidance',
      mentor: 'meera', requester: 'arjun', attendees: [],
      when: at(2, 11, 30), durationMinutes: 30, status: 'upcoming',
      agenda: ['Internship vs. full-time roles', 'Building a FinTech portfolio'],
      createdAt: at(-1, 21),
    },
    {
      title: 'Citadel Demo Day Dry Run',
      mentor: 'meera', requester: 'arjun', attendees: [...alpha, ...beta, ...gamma],
      when: at(5, 10), durationMinutes: 90, status: 'upcoming',
      agenda: ['8-minute pitch run-through per team', 'Slide and timing feedback', 'Live demo backup plans'],
      createdAt: at(-1, 12),
    },
    {
      title: 'Pilot Results Review — Team Delta',
      mentor: 'vikram', requester: 'aditya', attendees: delta,
      when: at(-9, 14), durationMinutes: 45, status: 'completed',
      agenda: ['Pilot savings report', 'Alert threshold tuning', 'Investor-readiness checklist'],
      createdAt: at(-11, 10),
    },
    {
      title: 'Investor Intro Prep — Team Delta',
      mentor: 'vikram', requester: 'aditya', attendees: delta,
      when: at(3, 12), durationMinutes: 45, status: 'upcoming',
      agenda: ['Refine the pitch narrative', 'Unit economics of the pilot', 'Next pilot sites'],
      createdAt: at(-2, 10),
    },
    {
      // Sponsor → College Admin "book a meet" (booking.service: Sponsor branch).
      title: 'Partnership discussion: Citadel Demo Day sponsorship',
      mentor: 'sanjay', requester: 'rohit', attendees: [],
      when: at(2, 16), durationMinutes: 30, status: 'upcoming',
      agenda: ['Sponsorship tiers', 'Prize pool and mentoring hours', 'Brand placement at Demo Day'],
      createdAt: at(-3, 15),
    },
  ];

  const ids: Record<string, string> = {};
  for (const b of bookings) {
    const group = b.attendees.length > 0;
    const created = await prisma.booking.create({
      data: {
        requesterId: person(b.requester).userId,
        mentorId: person(b.mentor).userId,
        attendeeIds: b.attendees.map((k) => person(k).userId),
        title: b.title,
        scheduledAt: b.when,
        durationMinutes: b.durationMinutes,
        mode: 'Google Meet',
        status: b.status,
        agenda: b.agenda,
        note: b.note ?? (b.status === 'completed' && group ? attendanceNote(b) : null),
        meetingLink: MEETING_LINK,
        createdAt: past(b.createdAt),
      },
    });
    ids[b.title] = created.id;

    // Notifications exactly as booking.service sends them.
    const recipients = group ? b.attendees : [b.mentor];
    for (const key of recipients) {
      await notify(key, 'booking_created', `New session scheduled: ${b.title}`, `Scheduled for ${istLabel(b.when)}`, b.createdAt);
    }
    if (b.status === 'cancelled') {
      for (const key of b.attendees) {
        await notify(key, 'booking_cancelled', `Session cancelled: ${b.title}`, null, new Date(b.when.getTime() - DAY));
      }
    }
  }

  // An in-app "Message Mentor" from the demo student (POST /bookings/:id/message).
  const reviewTitle = 'Team Alpha — Sprint 1 Milestone Review';
  await notify(
    'meera',
    'booking_created',
    `Message from ${person('arjun').email} (${reviewTitle})`,
    'Hi Dr. Iyer, we have pushed the risk-engine fixes to the repo. Could we also cover the demo deployment plan in today’s review?',
    new Date(nowMs() - 40 * 60_000)
  );
}

// ─── Events, community, HR & partners ──────────────────────────────────────

async function seedEventsAndCommunity(): Promise<void> {
  for (const e of D.EVENTS) {
    const scheduledAt = at(e.day, e.hour);
    const created = await prisma.event.create({
      data: {
        title: e.title,
        description: e.description,
        type: e.type,
        hostedBy: person(e.host).userId,
        collegeId: e.college ? collegeIds[e.college] : null,
        venue: e.venue,
        scheduledAt,
        agenda: e.agenda,
        featured: e.featured,
        createdAt: past(at(Math.min(e.day - 14, -1), 11)),
        registrations: {
          create: e.registrations.map((key, i) => ({
            userId: person(key).userId,
            registeredAt: past(at(Math.min(e.day - 6 + (i % 4), -1), 12 + (i % 6))),
          })),
        },
      },
    });
    eventIds[e.key] = created.id;

    // Attending a past event earns Events-category points for students.
    if (e.day < 0) {
      for (const key of e.registrations) {
        if (person(key).role !== 'student') continue;
        await prisma.scoreEvent.create({
          data: {
            studentId: person(key).userId,
            category: 'events',
            points: 25,
            reason: `Attended ${e.title}`,
            sourceRef: created.id,
            createdAt: new Date(scheduledAt.getTime() + 3 * HOUR),
          },
        });
      }
    }
  }

  for (const r of D.ACCESS_REQUESTS) {
    await prisma.accessRequest.create({
      data: {
        requesterId: person(r.requester).userId,
        eventId: eventIds[r.event]!,
        status: r.status,
        requestedAt: past(at(r.requestedDay, 11)),
        decidedAt: r.decidedDay !== undefined ? past(at(r.decidedDay, 15)) : null,
      },
    });
  }

  for (const topic of D.SPEAKER_TOPICS) {
    const event = topic.eventKey ? D.EVENTS.find((e) => e.key === topic.eventKey) : undefined;
    await prisma.speakerTopic.create({
      data: {
        speakerId: person('karan').userId,
        title: topic.title,
        description: topic.description,
        status: topic.status,
        scheduledAt: event ? at(event.day, event.hour) : null,
        venue: event?.venue ?? null,
        createdAt: at(-20, 12),
      },
    });
  }

  const leaderProfileId = person('aman').profileId!;
  for (const m of D.COMMUNITY_MEMBERS) {
    await prisma.communityMember.create({
      data: { communityLeaderProfileId: leaderProfileId, userId: person(m.user).userId, role: m.role, createdAt: at(-30, 12) },
    });
  }
  for (const post of D.COMMUNITY_POSTS) {
    await prisma.communityPost.create({
      data: { authorId: person(post.author).userId, content: post.content, createdAt: at(post.day, 18) },
    });
  }

  const hr = person('divya');
  for (const key of D.HR_SHORTLIST) {
    await prisma.talentShortlist.create({
      data: { hrUserId: hr.userId, studentProfileId: person(key).profileId!, createdAt: at(-6, 11) },
    });
  }
  for (const m of D.HR_MESSAGES) {
    const sentAt = at(m.day, 11);
    await prisma.hrMessage.create({
      data: { hrUserId: hr.userId, studentUserId: person(m.student).userId, body: m.body, createdAt: sentAt },
    });
    // Same title talentPool.service.sendMessage uses.
    await notify(m.student, 'hr_message', `New message from ${D.PARTNER_PROFILES.divya.companyName}`, m.body, sentAt);
  }

  for (const b of D.BOOKMARKS) {
    await prisma.bookmark.create({
      data: { userId: person(b.user).userId, problemStatementId: problemIds[b.problem]!, createdAt: at(-5, 20) },
    });
  }
  for (const i of D.INTERESTS) {
    await prisma.interestExpression.create({
      data: { userId: person(i.user).userId, problemStatementId: problemIds[i.problem]!, createdAt: at(-4, 20) },
    });
  }
}

// ─── Main ──────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const confirm = args.includes('--confirm');
  const anchorArg = args.find((a) => a.startsWith('--anchor='))?.slice('--anchor='.length);
  if (anchorArg) {
    const anchor = new Date(anchorArg);
    if (Number.isNaN(anchor.getTime())) {
      throw new Error(`--anchor is not a valid date/time: ${anchorArg}`);
    }
    anchorMs = anchor.getTime();
  }
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir =
    args.find((a) => a.startsWith('--backup-dir='))?.slice('--backup-dir='.length) ??
    path.resolve(scriptDir, '../../../../..', 'db-backups', `forgeloom-${stamp}`);

  await connectPrisma();
  try {
    const tables = await listTables();
    const before = await countRows(tables);
    const total = Object.values(before).reduce((a, b) => a + b, 0);
    console.log(`Target database : ${databaseLabel()}`);
    console.log(`Dataset "now"   : ${istLabel(new Date(nowMs()))} IST${anchorArg ? ' (--anchor)' : ' (current time)'}`);
    console.log(`Current rows    : ${total} across ${tables.length} tables`);
    console.log(
      Object.entries(before)
        .filter(([, n]) => n > 0)
        .map(([t, n]) => `  ${t.padEnd(30)} ${n}`)
        .join('\n')
    );

    if (!confirm) {
      console.log('\nDry run: nothing was changed. Re-run with --confirm to back up, wipe and reseed.');
      return;
    }

    console.log(`\n1/9 Backing up every table to ${backupDir}`);
    await backup(tables, backupDir);

    console.log('2/9 Wiping all data (schema and migrations untouched)');
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE ${tables.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE;`
    );

    console.log('3/9 Colleges, cohorts and accounts');
    await seedCollegesAndPeople();
    console.log('4/9 Courses, lessons, sessions and assessments');
    await seedCourses();
    console.log('5/9 Enrollments, attendance, video progress, certificates and batches');
    await seedOfflineLearning();
    await seedOnlineLearning();
    await seedTrainerRequests();
    await seedBatches();
    console.log('6/9 Problem statements, teams, sprints and reviews');
    await seedProblemStatements();
    await seedTeams();
    console.log('7/9 Mentor sessions, events, community and HR');
    await seedBookings();
    await seedEventsAndCommunity();

    console.log('8/9 Builder Scores (scoreCalculator.recomputeBuilderScore)');
    const scores: Array<[string, number]> = [];
    for (const p of Object.values(people).filter((x) => x.role === 'student')) {
      const { builderScore } = await recomputeBuilderScore(p.userId);
      scores.push([p.name, builderScore]);
    }

    console.log(`9/9 Rendering ${certificatesToRender.length} certificate PDFs with the Winnovation template`);
    let rendered = 0;
    for (const id of certificatesToRender) {
      try {
        await regenerateCertificatePdf(id, { dryRun: false });
        rendered += 1;
      } catch (err) {
        console.warn(
          `  Could not pre-render ${id} (${err instanceof Error ? err.message : String(err)}). It will be rendered on first download.`
        );
      }
    }

    const after = await countRows(tables);
    console.log(`\nDone. ${Object.values(after).reduce((a, b) => a + b, 0)} rows seeded; ${rendered}/${certificatesToRender.length} certificate PDFs stored.`);
    console.log(`Backup of the previous data: ${backupDir}`);
    console.log('\nBuilder Scores:');
    for (const [name, score] of scores.sort((a, b) => b[1] - a[1])) console.log(`  ${name.padEnd(20)} ${score}`);

    console.log(`\nLogin credentials (password for every account: ${D.DEMO_PASSWORD})`);
    for (const spec of D.PEOPLE) {
      const p = person(spec.key);
      const college = p.college ? D.COLLEGES[p.college].name : '—';
      console.log(`  ${p.role.padEnd(17)} ${p.name.padEnd(18)} ${p.email.padEnd(36)} ${college}`);
    }
  } finally {
    await disconnectPrisma();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error('Reset & seed failed:', error);
    process.exit(1);
  });
