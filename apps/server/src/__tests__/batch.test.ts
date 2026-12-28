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

async function collegeUser(role: Role, collegeId: string, name?: string) {
  const created = await createTestUser(role);
  await prisma.user.update({ where: { id: created.user.id }, data: { collegeId } });
  if (role === Role.Student) {
    await prisma.studentProfile.create({ data: { userId: created.user.id, name: name ?? 'Student', collegeId } });
  }
  if (role === Role.Mentor) {
    await prisma.mentorProfile.create({ data: { userId: created.user.id, collegeId } });
  }
  return created;
}

describe('batches: Super Admin creates, trainer shares content and grades, student submits', () => {
  it('runs the full batch workflow with role scoping', async () => {
    const college = await prisma.college.create({ data: { name: 'Batch Test College' } });
    const other = await prisma.college.create({ data: { name: 'Other College' } });

    const admin = await createTestUser(Role.ForgeAdmin);
    const trainer = await collegeUser(Role.Trainer, college.id);
    const mentor = await collegeUser(Role.Mentor, college.id);
    const replacementMentor = await collegeUser(Role.Mentor, college.id);
    const s1 = await collegeUser(Role.Student, college.id, 'Student One');
    const s2 = await collegeUser(Role.Student, college.id, 'Student Two');
    const outsider = await collegeUser(Role.Student, other.id, 'Outsider');

    const adminToken = await login(admin.email);

    // Super Admin authors a course (gets a course-admin profile on first use) and publishes it.
    const courseRes = await request(app)
      .post('/api/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Batch Course',
        description: 'x',
        deliveryMode: 'offline',
        durationHours: 2,
        durationDays: 1,
        price: 0,
        trainerEmail: trainer.email,
        syllabus: [{ dayNumber: 1, title: 'Intro', description: 'Intro lesson' }],
      });
    expect(courseRes.status).toBe(201);
    const courseId = courseRes.body.course.id as string;

    // Batch with one selected student.
    const batchRes = await request(app)
      .post('/api/cohorts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        collegeId: college.id,
        name: 'Test Batch 01',
        startDate: '2027-01-10',
        endDate: '2027-03-10',
        courseId,
        trainerId: trainer.user.id,
        mentorId: mentor.user.id,
        studentIds: [s1.user.id],
      });
    expect(batchRes.status).toBe(201);
    expect(batchRes.body.cohort.studentCount).toBe(1);
    expect(batchRes.body.cohort.trainer.id).toBe(trainer.user.id);
    const batchId = batchRes.body.cohort.id as string;
    expect(await prisma.courseSession.count({ where: { courseId } })).toBe(1);
    const classSession = await prisma.courseSession.create({
      data: {
        courseId,
        dayNumber: 2,
        title: 'Data cleaning',
        scheduledDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
        mode: 'live_online',
        trainerId: trainer.user.id,
      },
    });

    // Membership granted an active enrollment and set the mentor.
    const enrollment = await prisma.enrollment.findFirst({ where: { studentId: s1.user.id, courseId } });
    expect(enrollment?.status).toBe('active');
    const profile = await prisma.studentProfile.findUnique({ where: { userId: s1.user.id } });
    const mentorProfile = await prisma.mentorProfile.findUnique({ where: { userId: mentor.user.id } });
    expect(profile?.mentorId).toBe(mentorProfile?.id);

    const courseAdmin = await createTestUser(Role.CourseAdmin);
    await prisma.courseAdminProfile.create({ data: { userId: courseAdmin.user.id, name: 'Batch owner' } });
    const courseAdminToken = await login(courseAdmin.email);
    const ownedCourseRes = await request(app)
      .post('/api/courses')
      .set('Authorization', `Bearer ${courseAdminToken}`)
      .send({
        title: 'Course Admin Batch Course',
        description: 'x',
        deliveryMode: 'online',
        durationHours: 2,
        durationDays: 1,
        price: 0,
        syllabus: [{ dayNumber: 1, title: 'Intro', description: 'Intro lesson' }],
      });
    expect(ownedCourseRes.status).toBe(201);
    const ownedCourseId = ownedCourseRes.body.course.id as string;

    const options = await request(app)
      .get(`/api/cohorts/options?collegeId=${college.id}`)
      .set('Authorization', `Bearer ${courseAdminToken}`);
    expect(options.status).toBe(200);
    expect(options.body.options.courses.map((course: { id: string }) => course.id)).toEqual([
      ownedCourseId,
    ]);
    expect(options.body.options.students.map((student: { id: string }) => student.id)).toContain(
      s1.user.id
    );
    expect(options.body.options.students.map((student: { id: string }) => student.id)).not.toContain(
      outsider.user.id
    );

    await prisma.enrollment.create({
      data: {
        studentId: s1.user.id,
        courseId: ownedCourseId,
        status: 'active',
        paymentAmount: 0,
      },
    });
    const courseAdminBatchRes = await request(app)
      .post('/api/cohorts')
      .set('Authorization', `Bearer ${courseAdminToken}`)
      .send({
        collegeId: college.id,
        name: 'Course Admin Batch 01',
        startDate: '2027-01-10',
        endDate: '2027-03-10',
        courseId: ownedCourseId,
        trainerId: trainer.user.id,
        mentorId: mentor.user.id,
        studentIds: [s1.user.id],
      });
    expect(courseAdminBatchRes.status).toBe(201);
    expect(courseAdminBatchRes.body.cohort.status).toBe('active');
    const courseAdminBatchId = courseAdminBatchRes.body.cohort.id as string;
    expect(
      await prisma.enrollment.count({ where: { studentId: s1.user.id, courseId: ownedCourseId } })
    ).toBe(1);

    const duplicateMember = await request(app)
      .post(`/api/cohorts/${courseAdminBatchId}/members`)
      .set('Authorization', `Bearer ${courseAdminToken}`)
      .send({ studentIds: [s1.user.id] });
    expect(duplicateMember.status).toBe(200);
    expect(duplicateMember.body.result.alreadyMembers).toBe(1);
    expect(
      await prisma.enrollment.count({ where: { studentId: s1.user.id, courseId: ownedCourseId } })
    ).toBe(1);

    const addStudent = await request(app)
      .post(`/api/cohorts/${courseAdminBatchId}/members`)
      .set('Authorization', `Bearer ${courseAdminToken}`)
      .send({ studentIds: [s2.user.id] });
    expect(addStudent.status).toBe(200);
    expect(
      await prisma.enrollment.count({ where: { studentId: s2.user.id, courseId: ownedCourseId } })
    ).toBe(1);

    const outsiderMentor = await collegeUser(Role.Mentor, other.id);
    const rejectForeignMentor = await request(app)
      .patch(`/api/cohorts/${courseAdminBatchId}`)
      .set('Authorization', `Bearer ${courseAdminToken}`)
      .send({ mentorId: outsiderMentor.user.id });
    expect(rejectForeignMentor.status).toBe(400);

    const rejectForeignCourse = await request(app)
      .post('/api/cohorts')
      .set('Authorization', `Bearer ${courseAdminToken}`)
      .send({
        collegeId: college.id,
        name: 'Unauthorized Course Batch',
        startDate: '2027-01-10',
        endDate: '2027-03-10',
        courseId,
      });
    expect(rejectForeignCourse.status).toBe(403);

    const rejectUnownedBatchEdit = await request(app)
      .patch(`/api/cohorts/${batchId}`)
      .set('Authorization', `Bearer ${courseAdminToken}`)
      .send({ name: 'Attempted unauthorized edit' });
    expect(rejectUnownedBatchEdit.status).toBe(403);

    const duplicateName = await request(app)
      .post('/api/cohorts')
      .set('Authorization', `Bearer ${courseAdminToken}`)
      .send({
        collegeId: college.id,
        name: 'Course Admin Batch 01',
        startDate: '2027-04-10',
        endDate: '2027-06-10',
        courseId: ownedCourseId,
      });
    expect(duplicateName.status).toBe(409);

    const reassignMentor = await request(app)
      .patch(`/api/cohorts/${courseAdminBatchId}`)
      .set('Authorization', `Bearer ${courseAdminToken}`)
      .send({ mentorId: replacementMentor.user.id });
    expect(reassignMentor.status).toBe(200);
    expect(reassignMentor.body.cohort.mentor.id).toBe(replacementMentor.user.id);

    const previousMentorToken = await login(mentor.email);
    const previousMentorBatches = await request(app)
      .get('/api/cohorts')
      .set('Authorization', `Bearer ${previousMentorToken}`);
    expect(
      previousMentorBatches.body.cohorts.map((batch: { id: string }) => batch.id)
    ).not.toContain(courseAdminBatchId);
    const replacementMentorToken = await login(replacementMentor.email);
    const replacementMentorBatches = await request(app)
      .get('/api/cohorts')
      .set('Authorization', `Bearer ${replacementMentorToken}`);
    expect(
      replacementMentorBatches.body.cohorts.map((batch: { id: string }) => batch.id)
    ).toContain(courseAdminBatchId);

    const archive = await request(app)
      .patch(`/api/cohorts/${courseAdminBatchId}`)
      .set('Authorization', `Bearer ${courseAdminToken}`)
      .send({ status: 'archived' });
    expect(archive.status).toBe(200);
    expect(archive.body.cohort.status).toBe('archived');
    const addToArchived = await request(app)
      .post(`/api/cohorts/${courseAdminBatchId}/members`)
      .set('Authorization', `Bearer ${courseAdminToken}`)
      .send({ studentIds: [s1.user.id] });
    expect(addToArchived.status).toBe(409);

    const courseAdminBatches = await request(app)
      .get('/api/cohorts')
      .set('Authorization', `Bearer ${courseAdminToken}`);
    expect(courseAdminBatches.body.cohorts.map((batch: { id: string }) => batch.id)).toContain(
      courseAdminBatchId
    );
    expect(courseAdminBatches.body.cohorts.map((batch: { id: string }) => batch.id)).not.toContain(
      batchId
    );
    const courseAdminStudentToken = await login(s1.email);
    const studentBatches = await request(app)
      .get('/api/cohorts')
      .set('Authorization', `Bearer ${courseAdminStudentToken}`);
    expect(studentBatches.body.cohorts.map((batch: { id: string }) => batch.id)).toContain(
      courseAdminBatchId
    );
    const unauthorizedBatch = await request(app)
      .get(`/api/cohorts/${courseAdminBatchId}`)
      .set('Authorization', `Bearer ${await login(outsider.email)}`);
    expect(unauthorizedBatch.status).toBe(404);

    const otherCollegeBatch = await prisma.cohort.create({
      data: {
        collegeId: other.id,
        name: 'Other College Batch',
        startDate: new Date('2027-01-10'),
        endDate: new Date('2027-03-10'),
      },
    });
    const collegeAdmin = await collegeUser(Role.CollegeAdmin, college.id);
    const collegeAdminToken = await login(collegeAdmin.email);
    const collegeAdminBatches = await request(app)
      .get('/api/cohorts')
      .set('Authorization', `Bearer ${collegeAdminToken}`);
    expect(
      collegeAdminBatches.body.cohorts.map((batch: { id: string }) => batch.id)
    ).toContain(courseAdminBatchId);
    expect(
      collegeAdminBatches.body.cohorts.map((batch: { id: string }) => batch.id)
    ).not.toContain(otherCollegeBatch.id);
    const otherCollegeDetails = await request(app)
      .get(`/api/cohorts/${otherCollegeBatch.id}`)
      .set('Authorization', `Bearer ${collegeAdminToken}`);
    expect(otherCollegeDetails.status).toBe(404);

    // Course Admin enrollment is the only path that can change batch membership.
    const trainerToken = await login(trainer.email);
    const classSchedule = {
      scheduledDate: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
      meetingLink: 'https://meet.example.com/batch-test',
    };
    const scheduleRes = await request(app)
      .patch(`/api/sessions/${classSession.id}`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send(classSchedule);
    expect(scheduleRes.status).toBe(200);
    expect(scheduleRes.body.session.meetingLink).toBe(classSchedule.meetingLink);
    const repeatSchedule = await request(app)
      .patch(`/api/sessions/${classSession.id}`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send(classSchedule);
    expect(repeatSchedule.status).toBe(200);

    const importRes = await request(app)
      .post(`/api/cohorts/${batchId}/members/import`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        rows: [
          { email: s2.email.toUpperCase() },
          { email: outsider.email },
          { name: 'Brand New', email: 'brand.new.student@gmail.com' },
          { email: 'not-an-email' },
        ],
        createMissing: true,
      });
    expect(importRes.status).toBe(403);
    const addMemberRes = await request(app)
      .post(`/api/cohorts/${batchId}/members`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ studentIds: [s2.user.id] });
    expect(addMemberRes.status).toBe(403);
    await prisma.cohortMember.create({ data: { cohortId: batchId, studentId: s2.user.id } });
    await prisma.enrollment.create({ data: { studentId: s2.user.id, courseId, status: 'active', paymentAmount: 0 } });

    // Trainer cannot create batches.
    const forbidden = await request(app)
      .post('/api/cohorts')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({});
    expect(forbidden.status).toBe(403);

    // Trainer shares a batch-only resource and creates a batch assignment.
    const resource = await request(app)
      .post('/api/class-resources')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ courseId, cohortId: batchId, title: 'Week 1 brief', type: 'pdf', url: 'https://example.com/brief.pdf' });
    expect(resource.status).toBe(201);

    const assessment = await request(app)
      .post(`/api/courses/${courseId}/assessments`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        title: 'Assignment 1',
        type: 'assignment',
        scheduledDate: '2026-12-01',
        maxScore: 20,
        cohortId: batchId,
        sessionId: classSession.id,
        topic: 'Data cleaning',
      });
    expect(assessment.status).toBe(201);
    const assessmentId = assessment.body.assessment.id as string;
    const quizQuestions = Array.from({ length: 5 }, (_, index) => ({
      prompt: `Question ${index + 1}`,
      options: ['A', 'B', 'C', 'D'],
      correctOption: index % 4,
    }));
    const quiz = await request(app)
      .post(`/api/courses/${courseId}/assessments`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        title: 'Five question quiz',
        type: 'quiz',
        scheduledDate: '2026-12-01',
        maxScore: 20,
        cohortId: batchId,
        quizQuestions,
      });
    expect(quiz.status).toBe(201);
    const invalidQuiz = await request(app)
      .post(`/api/courses/${courseId}/assessments`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        title: 'Incomplete quiz',
        type: 'quiz',
        scheduledDate: '2026-12-01',
        quizQuestions: quizQuestions.slice(0, 4),
      });
    expect(invalidQuiz.status).toBe(400);

    // Student sees the resource and the assignment, submits it.
    const studentToken = await login(s1.email);
    const notifications = await request(app)
      .get('/api/notifications/mine')
      .set('Authorization', `Bearer ${studentToken}`);
    const classNotifications = notifications.body.notifications.filter(
      (notification: { type: string }) => notification.type === 'class_updated'
    );
    expect(classNotifications).toHaveLength(1);
    expect(classNotifications[0].body).toContain(classSchedule.meetingLink);
    const resources = await request(app).get('/api/class-resources').set('Authorization', `Bearer ${studentToken}`);
    expect(resources.body.resources.map((r: { title: string }) => r.title)).toContain('Week 1 brief');
    const mine = await request(app).get('/api/assessments/mine').set('Authorization', `Bearer ${studentToken}`);
    expect(mine.body.assessments).toHaveLength(2);
    const studentQuiz = mine.body.assessments.find(
      (row: { id: string }) => row.id === quiz.body.assessment.id
    );
    expect(studentQuiz.quizQuestions[0].correctOption).toBeUndefined();
    const quizSubmission = await request(app)
      .post(`/api/assessments/${quiz.body.assessment.id}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ quizAnswers: [0, 1, 1, 3, 0] });
    expect(quizSubmission.status).toBe(201);
    expect(quizSubmission.body.submission.status).toBe('graded');
    expect(quizSubmission.body.submission.score).toBe(16);

    const submission = await request(app)
      .post(`/api/assessments/${assessmentId}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ responseUrl: 'https://github.com/example/repo' });
    expect(submission.status).toBe(201);

    // Pending grading shows up for the trainer; grading above max is refused.
    const managed = await request(app).get('/api/assessments/managed').set('Authorization', `Bearer ${trainerToken}`);
    const row = managed.body.assessments.find((a: { id: string }) => a.id === assessmentId);
    expect(row.pendingGradingCount).toBe(1);
    expect(row.eligibleCount).toBe(2);

    const tooHigh = await request(app)
      .patch(`/api/assessments/${assessmentId}/submissions/${submission.body.submission.id}`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ score: 25 });
    expect(tooHigh.status).toBe(400);

    const graded = await request(app)
      .patch(`/api/assessments/${assessmentId}/submissions/${submission.body.submission.id}`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ score: 18, feedback: 'Good work' });
    expect(graded.status).toBe(200);
    expect(graded.body.submission.status).toBe('graded');

    // A graded submission can no longer be changed by the student.
    const resubmit = await request(app)
      .post(`/api/assessments/${assessmentId}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ notes: 'changed' });
    expect(resubmit.status).toBe(409);

    // The outsider student sees neither the batch nor its content.
    const outsiderToken = await login(outsider.email);
    const outsiderBatches = await request(app).get('/api/cohorts').set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderBatches.body.cohorts).toHaveLength(0);
    const outsiderResources = await request(app).get('/api/class-resources').set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderResources.body.resources).toHaveLength(0);

    // Batch detail lists both members for the mentor.
    const mentorToken = await login(mentor.email);
    const detail = await request(app).get(`/api/cohorts/${batchId}`).set('Authorization', `Bearer ${mentorToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.cohort.members).toHaveLength(2);
  });
});
