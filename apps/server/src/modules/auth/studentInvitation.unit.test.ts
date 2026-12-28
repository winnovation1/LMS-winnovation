import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  studentInvitation: { findUnique: vi.fn(), updateMany: vi.fn() },
  user: { update: vi.fn() },
  $transaction: vi.fn(),
}));
const hashed = vi.hoisted(() => ({ hashPassword: vi.fn() }));
vi.mock('../../config/prisma.js', () => ({ prisma: db }));
vi.mock('../../utils/password.js', () => ({ hashPassword: hashed.hashPassword, comparePassword: vi.fn() }));

const { acceptStudentInvitation } = await import('./auth.service.js');

beforeEach(() => {
  vi.resetAllMocks();
  db.studentInvitation.findUnique.mockResolvedValue({
    id: 'invite-1', userId: 'student-1', usedAt: null, expiresAt: new Date(Date.now() + 60_000),
    user: { role: 'student', status: 'active' },
  });
  db.studentInvitation.updateMany.mockResolvedValue({ count: 1 });
  db.user.update.mockResolvedValue({});
  db.$transaction.mockImplementation(async (work) => work(db));
  hashed.hashPassword.mockResolvedValue('bcrypt-hash');
});

describe('acceptStudentInvitation', () => {
  it('hashes the token for lookup and stores only a password hash', async () => {
    await acceptStudentInvitation({ token: 'a'.repeat(48), password: 'secure-password' });
    expect(db.studentInvitation.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { tokenHash: expect.any(String) } }));
    expect(hashed.hashPassword).toHaveBeenCalledWith('secure-password');
    expect(db.studentInvitation.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'invite-1', usedAt: null, expiresAt: { gt: expect.any(Date) } } }));
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: 'student-1' }, data: { passwordHash: 'bcrypt-hash' } });
  });

  it('rejects expired and already used links', async () => {
    db.studentInvitation.findUnique.mockResolvedValue({
      id: 'invite-1', userId: 'student-1', usedAt: new Date(), expiresAt: new Date(Date.now() - 1),
      user: { role: 'student', status: 'active' },
    });
    await expect(acceptStudentInvitation({ token: 'a'.repeat(48), password: 'secure-password' })).rejects.toMatchObject({ statusCode: 400 });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('rejects a concurrent replay when the conditional redeem loses', async () => {
    db.studentInvitation.updateMany.mockResolvedValue({ count: 0 });
    await expect(acceptStudentInvitation({ token: 'a'.repeat(48), password: 'secure-password' })).rejects.toMatchObject({ statusCode: 400 });
    expect(db.user.update).not.toHaveBeenCalled();
  });
});
