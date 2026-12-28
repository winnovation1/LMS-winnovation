import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Role } from '@forge-loom/shared-types';
import { buildApp, connectDb, createTestUser, disconnectDb, TEST_PASSWORD } from './helpers.js';
import { prisma } from '../config/prisma.js';

const app = buildApp();

beforeAll(async () => { await connectDb(); });
afterAll(async () => { await disconnectDb(); });

async function login(email: string): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ email, password: TEST_PASSWORD });
  expect(response.status).toBe(200);
  return response.body.accessToken as string;
}

async function userInCollege(role: Role, collegeId: string) {
  const created = await createTestUser(role);
  await prisma.user.update({ where: { id: created.user.id }, data: { collegeId } });
  return created;
}

describe('college notices', () => {
  it('publishes idempotently and scopes notices and notifications to the selected college', async () => {
    const college = await prisma.college.create({ data: { name: 'Notice College One' } });
    const otherCollege = await prisma.college.create({ data: { name: 'Notice College Two' } });
    const trainer = await userInCollege(Role.Trainer, college.id);
    const student = await userInCollege(Role.Student, college.id);
    const otherStudent = await userInCollege(Role.Student, otherCollege.id);
    const collegeAdmin = await userInCollege(Role.CollegeAdmin, college.id);
    const superAdmin = await createTestUser(Role.ForgeAdmin);
    const trainerToken = await login(trainer.email);
    const studentToken = await login(student.email);
    const otherStudentToken = await login(otherStudent.email);
    const collegeAdminToken = await login(collegeAdmin.email);
    const superAdminToken = await login(superAdmin.email);
    const idempotencyKey = 'notice-request-123456789';

    const unauthorized = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${trainerToken}`)
      .set('Idempotency-Key', idempotencyKey)
      .field('title', 'Not for this college')
      .field('description', 'This must not publish.')
      .field('collegeId', otherCollege.id)
      .field('category', 'general_announcement')
      .field('priority', 'normal');
    expect(unauthorized.status).toBe(403);

    const published = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${trainerToken}`)
      .set('Idempotency-Key', idempotencyKey)
      .field('title', 'Exam timetable')
      .field('description', 'The timetable has been published.')
      .field('collegeId', college.id)
      .field('category', 'examination')
      .field('priority', 'important');
    expect(published.status).toBe(201);
    const noticeId = published.body.notice.id as string;

    const retried = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${trainerToken}`)
      .set('Idempotency-Key', idempotencyKey)
      .field('title', 'Exam timetable')
      .field('description', 'The timetable has been published.')
      .field('collegeId', college.id)
      .field('category', 'examination')
      .field('priority', 'important');
    expect(retried.status).toBe(200);
    expect(retried.body.notice.id).toBe(noticeId);
    expect(await prisma.notice.count()).toBe(1);

    const [studentFeed, otherFeed, adminFeed, superFeed] = await Promise.all([
      request(app).get('/api/notices/mine').set('Authorization', `Bearer ${studentToken}`),
      request(app).get('/api/notices/mine').set('Authorization', `Bearer ${otherStudentToken}`),
      request(app).get('/api/notices/mine').set('Authorization', `Bearer ${collegeAdminToken}`),
      request(app).get('/api/notices/mine').set('Authorization', `Bearer ${superAdminToken}`),
    ]);
    expect(studentFeed.body.notices.map((notice: { id: string }) => notice.id)).toContain(noticeId);
    expect(otherFeed.body.notices).toHaveLength(0);
    expect(adminFeed.body.notices.map((notice: { id: string }) => notice.id)).toContain(noticeId);
    expect(superFeed.body.notices.map((notice: { id: string }) => notice.id)).toContain(noticeId);

    const notifications = await prisma.notification.findMany({ where: { noticeId }, select: { userId: true, read: true } });
    // Every Super Admin is notified, including ones other test files created.
    const otherSuperAdmins = await prisma.user.findMany({
      where: { role: 'forge_admin', id: { not: superAdmin.user.id } },
      select: { id: true },
    });
    const ignored = new Set(otherSuperAdmins.map(({ id }) => id));
    expect(new Set(notifications.map(({ userId }) => userId).filter((id) => !ignored.has(id)))).toEqual(
      new Set([student.user.id, collegeAdmin.user.id, superAdmin.user.id])
    );
    const studentNotification = await request(app).get('/api/notifications/mine').set('Authorization', `Bearer ${studentToken}`);
    const noticeNotification = studentNotification.body.notifications.find((notification: { noticeId?: string }) => notification.noticeId === noticeId);
    expect(noticeNotification).toBeDefined();
    const markedRead = await request(app).patch(`/api/notifications/${noticeNotification.id}/read`).set('Authorization', `Bearer ${studentToken}`);
    expect(markedRead.status).toBe(204);
    expect((await prisma.notification.findFirst({ where: { noticeId, userId: student.user.id } }))?.read).toBe(true);

    const second = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${trainerToken}`)
      .set('Idempotency-Key', 'notice-request-223456789')
      .field('title', 'Campus holiday')
      .field('description', 'The college is closed Monday.')
      .field('collegeId', college.id)
      .field('category', 'holiday')
      .field('priority', 'normal');
    expect(second.status).toBe(201);
    expect(second.body.notice.id).not.toBe(noticeId);
    expect(await prisma.notice.count()).toBe(2);
  });
});
