import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Role } from '@forge-loom/shared-types';
import { connectDb, disconnectDb, createTestUser } from './helpers.js';
import { recomputeBuilderScore } from '../jobs/scoreWorker.js';
import { prisma } from '../config/prisma.js';

beforeAll(async () => {
  await connectDb();
});

afterAll(async () => {
  await disconnectDb();
});

async function makeStudentProfile(): Promise<string> {
  const { user } = await createTestUser(Role.Student);
  await prisma.studentProfile.create({ data: { userId: user.id, name: 'Score Test Student' } });
  return user.id;
}

// builderScore = 0.2*events + 0.4*project + 0.3*mentor + 0.1*team
// (architecture doc §9), computed by summing/capping project|events|team at
// 100; mentor reviews (rating*20 each) are summed and spread over the 3 sprint
// cycles, so each reviewed cycle is worth up to a third of the Mentor category.
describe('score-recompute job', () => {
  it('matches the formula by hand for a realistic single-sprint-cycle student', async () => {
    const studentId = await makeStudentProfile();
    await prisma.scoreEvent.createMany({
      data: [
        { studentId, category: 'project', points: 100 / 3, reason: 'sprint cycle 1/3 complete' },
        { studentId, category: 'mentor', points: 100, reason: '5-star feedback' },
      ],
    });

    await recomputeBuilderScore(studentId);

    const profile = await prisma.studentProfile.findUnique({ where: { userId: studentId } });
    // project 33.33*0.4 = 13.33; mentor 100/3 = 33.33 -> *0.3 = 10 -> 23.33 -> 23
    expect(profile?.builderScore).toBe(23);
  });

  it('counts each reviewed cycle as a third of the Mentor category', async () => {
    const studentId = await makeStudentProfile();
    await prisma.scoreEvent.createMany({
      data: [
        { studentId, category: 'mentor', points: 100, reason: '5-star' },
        { studentId, category: 'mentor', points: 60, reason: '3-star' },
      ],
    });

    const result = await recomputeBuilderScore(studentId);

    // (100 + 60) / 3 = 53.33 -> breakdown 53; 53.33*0.3 = 16
    expect(result.breakdown.mentor).toBe(53);
    const profile = await prisma.studentProfile.findUnique({ where: { userId: studentId } });
    expect(profile?.builderScore).toBe(16);
  });

  it('equals the average rating once all 3 cycles are reviewed', async () => {
    const studentId = await makeStudentProfile();
    await prisma.scoreEvent.createMany({
      data: [
        { studentId, category: 'mentor', points: 100, reason: 'cycle 1: 5-star' },
        { studentId, category: 'mentor', points: 80, reason: 'cycle 2: 4-star' },
        { studentId, category: 'mentor', points: 100, reason: 'cycle 3: 5-star' },
      ],
    });

    const result = await recomputeBuilderScore(studentId);

    // (100 + 80 + 100) / 3 = 93.33 -> breakdown 93; 93.33*0.3 = 28
    expect(result.breakdown.mentor).toBe(93);
    expect(result.builderScore).toBe(28);
  });

  it('caps summed categories (project/events/team) at 100 even when points exceed it', async () => {
    const studentId = await makeStudentProfile();
    await prisma.scoreEvent.createMany({
      data: [
        { studentId, category: 'project', points: 60, reason: 'a' },
        { studentId, category: 'project', points: 60, reason: 'b' },
      ],
    });

    await recomputeBuilderScore(studentId);

    const profile = await prisma.studentProfile.findUnique({ where: { userId: studentId } });
    // 120 capped to 100 -> 100*0.4 = 40
    expect(profile?.builderScore).toBe(40);
  });

  it('scores 0 for a student with no score events at all', async () => {
    const studentId = await makeStudentProfile();
    await recomputeBuilderScore(studentId);
    const profile = await prisma.studentProfile.findUnique({ where: { userId: studentId } });
    expect(profile?.builderScore).toBe(0);
  });
});
