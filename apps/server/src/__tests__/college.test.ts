import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Role } from '@forge-loom/shared-types';
import { buildApp, connectDb, disconnectDb, createTestUser, TEST_PASSWORD } from './helpers.js';
import { prisma } from '../config/prisma.js';

const app = buildApp();

beforeAll(async () => {
  await connectDb();
});

afterAll(async () => {
  await disconnectDb();
});

async function login(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password: TEST_PASSWORD });
  expect(res.status).toBe(200);
  return res.body.accessToken as string;
}

async function inCollege(role: Role, collegeId: string, name = 'Person') {
  const created = await createTestUser(role);
  await prisma.user.update({ where: { id: created.user.id }, data: { collegeId } });
  if (role === Role.Student) {
    await prisma.studentProfile.create({ data: { userId: created.user.id, name, collegeId } });
  }
  if (role === Role.CollegeAdmin) {
    await prisma.collegeProfile.create({ data: { userId: created.user.id, collegeId, collegeName: 'C' } });
  }
  return created;
}

describe('College Admin reports and read-only access', () => {
  it('scopes reports to the own college and cannot manage teams or events', async () => {
    const a = await prisma.college.create({ data: { name: 'College A' } });
    const b = await prisma.college.create({ data: { name: 'College B' } });
    const adminA = await inCollege(Role.CollegeAdmin, a.id);
    const adminB = await inCollege(Role.CollegeAdmin, b.id);
    const trainer = await inCollege(Role.Trainer, a.id);
    const trainerB = await inCollege(Role.Trainer, b.id);
    const mentor = await inCollege(Role.Mentor, a.id);
    await prisma.mentorProfile.create({
      data: { userId: mentor.user.id, collegeId: a.id, expertise: [] },
    });
    const student = await inCollege(Role.Student, a.id, 'Asha Student');
    const otherStudent = await inCollege(Role.Student, b.id, 'Other College Student');

    const owner = await createTestUser(Role.CourseAdmin);
    const profile = await prisma.courseAdminProfile.create({ data: { userId: owner.user.id, name: 'Owner' } });
    const course = await prisma.course.create({
      data: {
        title: 'Offline Course',
        createdBy: profile.id,
        deliveryMode: 'offline',
        durationHours: 2,
        durationDays: 1,
        price: 0,
        status: 'published',
        trainerId: trainer.user.id,
        syllabus: { create: [{ dayNumber: 1, title: 'Day 1' }] },
      },
    });

    const tokenA = await login(adminA.email);
    const tokenB = await login(adminB.email);

    const facultyA = await request(app)
      .get('/api/colleges/mine/faculty-details')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(facultyA.status).toBe(200);
    expect(facultyA.body.faculty.map((member: { userId: string }) => member.userId).sort()).toEqual(
      [trainer.user.id, mentor.user.id].sort()
    );
    const facultyB = await request(app)
      .get('/api/colleges/mine/faculty-details')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(facultyB.body.faculty.map((member: { userId: string }) => member.userId)).toEqual([
      trainerB.user.id,
    ]);
    const cannotMutateFaculty = await request(app)
      .patch('/api/colleges/mine/faculty-details')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'suspended' });
    expect(cannotMutateFaculty.status).toBe(404);
    const cannotCreateOrEditFaculty = await request(app)
      .post('/api/admin/people')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ role: 'trainer', email: 'new-trainer@example.test' });
    expect(cannotCreateOrEditFaculty.status).toBe(403);
    const cannotEditAdminDirectory = await request(app)
      .patch(`/api/admin/people/${trainer.user.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'suspended' });
    expect(cannotEditAdminDirectory.status).toBe(403);
    const cannotChangeAccountStatus = await request(app)
      .patch(`/api/admin/users/${trainer.user.id}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'suspended' });
    expect(cannotChangeAccountStatus.status).toBe(403);
    const cannotDeleteFaculty = await request(app)
      .delete(`/api/admin/people/${trainer.user.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(cannotDeleteFaculty.status).toBe(404);

    const studentsA = await request(app).get('/api/colleges/mine/students?q=asha').set('Authorization', `Bearer ${tokenA}`);
    expect(studentsA.status).toBe(200);
    expect(studentsA.body.total).toBe(1);
    expect(studentsA.body.students[0].name).toBe('Asha Student');

    const studentsB = await request(app).get('/api/colleges/mine/students?q=asha').set('Authorization', `Bearer ${tokenB}`);
    expect(studentsB.body.total).toBe(0);

    // Trainers cannot create enrollment requests directly; Course Admin owns enrollment.
    const trainerToken = await login(trainer.email);
    const trainerRequest = await request(app)
      .post(`/api/courses/${course.id}/enrollment-requests`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ studentId: student.user.id });
    expect(trainerRequest.status).toBe(404);
    const bulkPreview = await request(app)
      .post(`/api/courses/${course.id}/enrollment-requests/bulk/preview`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({});
    const bulkConfirm = await request(app)
      .post(`/api/courses/${course.id}/enrollment-requests/bulk/confirm`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ studentIds: [student.user.id] });
    expect(bulkPreview.status).toBe(404);
    expect(bulkConfirm.status).toBe(404);
    const historicalRequest = await prisma.trainerEnrollmentRequest.create({
      data: { trainerId: trainer.user.id, studentId: student.user.id, courseId: course.id, collegeId: a.id },
    });
    const requestId = historicalRequest.id;

    const wrongCollege = await request(app)
      .post(`/api/colleges/mine/enrollment-requests/${requestId}/decision`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ decision: 'approved' });
    expect(wrongCollege.status).toBe(404);

    const results = await Promise.all(
      [1, 2, 3].map(() =>
        request(app)
          .post(`/api/colleges/mine/enrollment-requests/${requestId}/decision`)
          .set('Authorization', `Bearer ${tokenA}`)
          .send({ decision: 'approved' })
      )
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);
    expect(await prisma.enrollment.count({ where: { studentId: student.user.id, courseId: course.id } })).toBe(1);

    const pending = await request(app)
      .get('/api/colleges/mine/enrollment-requests?status=pending')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(pending.body.requests).toHaveLength(0);

    // Offline course with nothing recorded: attendance is null, not 0%.
    const attendance = await request(app).get('/api/colleges/mine/attendance').set('Authorization', `Bearer ${tokenA}`);
    const row = attendance.body.attendanceReport.find((r: { courseId: string }) => r.courseId === course.id);
    expect(row.attendancePercentage).toBeNull();

    const summary = await request(app).get('/api/colleges/mine/summary').set('Authorization', `Bearer ${tokenA}`);
    expect(summary.body.summary).toMatchObject({ students: 1, courses: 1, pendingRequests: 0, attendancePercent: null });

    const assignmentSummaries = await request(app)
      .get('/api/colleges/mine/assignments')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(assignmentSummaries.status).toBe(200);
    expect(assignmentSummaries.body.courses).toEqual([]);
    const trainerAssignmentAccess = await request(app)
      .get('/api/colleges/mine/assignments')
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(trainerAssignmentAccess.status).toBe(403);

    await prisma.enrollment.create({
      data: {
        studentId: otherStudent.user.id,
        courseId: course.id,
        status: 'active',
        paymentAmount: 0,
      },
    });
    const session = await prisma.courseSession.create({
      data: {
        courseId: course.id,
        dayNumber: 99,
        title: 'Integration held class',
        scheduledDate: new Date('2026-09-10T10:00:00.000Z'),
        mode: 'offline',
      },
    });
    const marked = await request(app)
      .post(`/api/sessions/${session.id}/attendance`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        records: [
          { studentId: student.user.id, status: 'present' },
          { studentId: otherStudent.user.id, status: 'absent' },
        ],
      });
    expect(marked.status).toBe(200);
    const studentToken = await login(student.email);
    const studentAttendance = await request(app)
      .get(`/api/students/me/attendance?courseId=${course.id}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentAttendance.body.attendance).toContainEqual(
      expect.objectContaining({ session: expect.objectContaining({ id: session.id }), status: 'present' })
    );
    const collegeAttendance = await request(app)
      .get(`/api/colleges/mine/attendance/courses/${course.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(collegeAttendance.status).toBe(200);
    expect(collegeAttendance.body.report).toMatchObject({
      sessions: [{ id: session.id }],
      students: [{ studentId: student.user.id, attendanceBySession: { [session.id]: 'present' } }],
    });
    expect(collegeAttendance.body.report.students.map((row: { studentId: string }) => row.studentId)).not.toContain(
      otherStudent.user.id
    );

    // College admins read batches but cannot change their members.
    const batch = await prisma.cohort.create({
      data: { collegeId: a.id, name: 'A-01', startDate: new Date(), endDate: new Date(), courseId: course.id },
    });
    const add = await request(app)
      .post(`/api/cohorts/${batch.id}/members`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ studentIds: [student.user.id] });
    expect(add.status).toBe(403);

    const teamA = await prisma.team.create({ data: { collegeId: a.id, name: 'A team' } });
    const teamB = await prisma.team.create({ data: { collegeId: b.id, name: 'B team' } });
    const teams = await request(app)
      .get(`/api/teams?collegeId=${b.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(teams.status).toBe(200);
    expect(teams.body.teams.map((team: { id: string }) => team.id)).toEqual([teamA.id]);
    const createTeam = await request(app)
      .post('/api/teams')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(createTeam.status).toBe(403);
    const updateTeam = await request(app)
      .patch(`/api/teams/${teamA.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Changed by college admin' });
    expect(updateTeam.status).toBe(403);
    expect(teamB.id).not.toBe(teamA.id);

    const eventA = await prisma.event.create({
      data: {
        title: 'College A Event',
        type: 'workshop',
        hostedBy: adminA.user.id,
        collegeId: a.id,
        scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    const eventB = await prisma.event.create({
      data: {
        title: 'College B Event',
        type: 'workshop',
        hostedBy: trainerB.user.id,
        collegeId: b.id,
        scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    const events = await request(app)
      .get(`/api/events?collegeId=${b.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(events.status).toBe(200);
    expect(events.body.events.map((event: { id: string }) => event.id)).toEqual([eventA.id]);
    const createEvent = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(createEvent.status).toBe(403);
    const registerForEvent = await request(app)
      .post(`/api/events/${eventA.id}/register`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(registerForEvent.status).toBe(403);
    const eventAccessRequest = await prisma.accessRequest.create({
      data: { requesterId: student.user.id, eventId: eventA.id },
    });
    const requestEventAccess = await request(app)
      .post(`/api/access-requests/events/${eventA.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(requestEventAccess.status).toBe(403);
    const decideEventAccess = await request(app)
      .post(`/api/access-requests/${eventAccessRequest.id}/decide`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ approve: true });
    expect(decideEventAccess.status).toBe(403);
    expect(eventB.id).not.toBe(eventA.id);

    // Trainers cannot read college reports.
    const forbidden = await request(app).get('/api/colleges/mine/summary').set('Authorization', `Bearer ${trainerToken}`);
    expect(forbidden.status).toBe(403);
  });
});

describe('Trainer dashboard statistics', () => {
  it('counts scoped students, assigned courses, today sessions, and ungraded assessment submissions', async () => {
    const college = await prisma.college.create({ data: { name: 'Trainer Stats College' } });
    const trainer = await inCollege(Role.Trainer, college.id);
    const otherTrainer = await inCollege(Role.Trainer, college.id);
    const studentA = await inCollege(Role.Student, college.id, 'Stats Student A');
    const studentB = await inCollege(Role.Student, college.id, 'Stats Student B');
    const inactiveCandidate = await inCollege(Role.Student, college.id, 'Stats Student C');
    const owner = await createTestUser(Role.CourseAdmin);
    const profile = await prisma.courseAdminProfile.create({ data: { userId: owner.user.id, name: 'Stats Owner' } });
    const course = await prisma.course.create({
      data: { title: 'Trainer Stats Course', createdBy: profile.id, deliveryMode: 'offline', durationHours: 2, durationDays: 1, price: 0, status: 'published', trainerId: trainer.user.id },
    });
    await prisma.enrollment.createMany({ data: [
      { courseId: course.id, studentId: studentA.user.id, status: 'active', paymentAmount: 0 },
      { courseId: course.id, studentId: studentB.user.id, status: 'completed', paymentAmount: 0 },
      { courseId: course.id, studentId: inactiveCandidate.user.id, status: 'refunded', paymentAmount: 0 },
    ] });
    const batch = await prisma.cohort.create({
      data: { collegeId: college.id, name: 'Stats Batch', startDate: new Date(), endDate: new Date(), courseId: course.id, trainerId: trainer.user.id },
    });
    await prisma.cohortMember.createMany({ data: [
      { cohortId: batch.id, studentId: studentA.user.id },
      { cohortId: batch.id, studentId: studentB.user.id },
    ] });
    const now = new Date();
    await prisma.courseSession.createMany({ data: [
      { courseId: course.id, dayNumber: 1, scheduledDate: now, mode: 'offline', status: 'scheduled', trainerId: trainer.user.id },
      { courseId: course.id, dayNumber: 2, scheduledDate: now, mode: 'offline', status: 'completed', trainerId: trainer.user.id },
      { courseId: course.id, dayNumber: 3, scheduledDate: now, mode: 'offline', status: 'cancelled', trainerId: trainer.user.id },
      { courseId: course.id, dayNumber: 4, scheduledDate: now, mode: 'offline', status: 'scheduled', trainerId: otherTrainer.user.id },
    ] });
    const assessment = await prisma.assessment.create({ data: { courseId: course.id, title: 'Needs grading', type: 'assignment', scheduledDate: now } });
    const alreadyGraded = await prisma.assessment.create({ data: { courseId: course.id, title: 'Graded', type: 'quiz', scheduledDate: now } });
    await prisma.assessmentSubmission.createMany({ data: [
      { assessmentId: assessment.id, studentId: studentA.user.id, status: 'submitted' },
      { assessmentId: alreadyGraded.id, studentId: studentB.user.id, status: 'graded' },
    ] });

    const token = await login(trainer.email);
    const response = await request(app).get('/api/courses/trainer-dashboard-stats').set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.body.stats).toEqual({ studentsAssigned: 2, coursesTeaching: 1, sessionsToday: 2, pendingGrading: 1 });
    const adminToken = await login(owner.email);
    const forbidden = await request(app).get('/api/courses/trainer-dashboard-stats').set('Authorization', `Bearer ${adminToken}`);
    expect(forbidden.status).toBe(403);
  });
});
