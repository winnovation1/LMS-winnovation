import { prisma, connectPrisma, disconnectPrisma } from '../config/prisma.js';
import { hashPassword } from '../utils/password.js';
import { recomputeBuilderScore } from '../modules/scoring/scoreCalculator.js';

async function seedMentorDemo() {
  await connectPrisma();
  console.log('Connected to database. Starting mentor demo seed...');

  // 1. Find Mentor
  const mentor = await prisma.user.findUnique({
    where: { email: 'mentor1@forgeloom.dev' },
    include: { mentorProfile: true },
  });
  if (!mentor || !mentor.collegeId) {
    throw new Error('mentor1@forgeloom.dev not found or has no collegeId.');
  }

  // 2. Find Student
  const student = await prisma.user.findUnique({
    where: { email: 'student1@forgeloom.dev' },
    include: { studentProfile: true },
  });
  if (!student || !student.studentProfile) {
    throw new Error('student1@forgeloom.dev not found or has no studentProfile.');
  }

  // 3. Find Trainer
  const trainer = await prisma.user.findUnique({
    where: { email: 'trainer1@forgeloom.dev' },
  });

  // Ensure Student is linked to Mentor
  if (mentor.mentorProfile && student.studentProfile.mentorId !== mentor.mentorProfile.id) {
    await prisma.studentProfile.update({
      where: { id: student.studentProfile.id },
      data: { mentorId: mentor.mentorProfile.id },
    });
    console.log('Linked student1 to mentor1 profile.');
  }

  // 4. Upsert Problem Statement
  let problemStatement = await prisma.problemStatement.findFirst({
    where: { title: 'AI-Driven FinTech Portfolio Platform' },
  });
  if (!problemStatement) {
    problemStatement = await prisma.problemStatement.create({
      data: {
        title: 'AI-Driven FinTech Portfolio Platform',
        description: 'Scalable portfolio analytics, algorithmic trading indicators, and risk monitoring.',
        overview: 'An institutional-grade web app built with React, Node.js, and Postgres.',
        source: 'industry',
        domain: 'FinTech & AI',
        tags: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'AI/ML'],
        teamSize: 4,
        durationWeeks: 6,
        difficulty: 'hard',
        status: 'open',
        featured: true,
        postedBy: mentor.id,
      },
    });
    console.log('Created Problem Statement:', problemStatement.title);
  } else {
    console.log('Problem Statement already exists:', problemStatement.title);
  }

  // 5. Upsert Team Alpha
  let team = await prisma.team.findFirst({
    where: { name: 'Team Alpha', collegeId: mentor.collegeId },
    include: { members: true, sprints: true },
  });

  if (!team) {
    team = await prisma.team.create({
      data: {
        name: 'Team Alpha',
        collegeId: mentor.collegeId,
        mentorId: mentor.id,
        trainerId: trainer?.id ?? null,
        problemStatementId: problemStatement.id,
        members: {
          create: [
            {
              studentUserId: student.id,
              studentProfileId: student.studentProfile.id,
            },
          ],
        },
      },
      include: { members: true, sprints: true },
    });
    console.log('Created Team Alpha for mentor1.');
  } else {
    // Update team to ensure mentorId, trainerId, problemStatementId are set
    team = await prisma.team.update({
      where: { id: team.id },
      data: {
        mentorId: mentor.id,
        trainerId: trainer?.id ?? null,
        problemStatementId: problemStatement.id,
      },
      include: { members: true, sprints: true },
    });

    // Ensure student1 is a member
    const isMember = team.members.some((m) => m.studentUserId === student.id);
    if (!isMember) {
      await prisma.teamMember.create({
        data: {
          teamId: team.id,
          studentUserId: student.id,
          studentProfileId: student.studentProfile.id,
        },
      });
      console.log('Added student1 to Team Alpha.');
    }
  }

  // 6. Ensure Sprints for Team Alpha
  const sprintCount = await prisma.sprint.count({ where: { teamId: team.id } });
  if (sprintCount === 0) {
    const now = new Date();
    await prisma.sprint.createMany({
      data: [
        {
          teamId: team.id,
          cycleNumber: 1,
          status: 'in_progress',
          startDate: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000),
          endDate: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
          progressPercent: 75,
        },
        {
          teamId: team.id,
          cycleNumber: 2,
          status: 'not_started',
          startDate: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
          endDate: new Date(now.getTime() + 21 * 24 * 60 * 60 * 1000),
          progressPercent: 0,
        },
        {
          teamId: team.id,
          cycleNumber: 3,
          status: 'not_started',
          startDate: new Date(now.getTime() + 21 * 24 * 60 * 60 * 1000),
          endDate: new Date(now.getTime() + 35 * 24 * 60 * 60 * 1000),
          progressPercent: 0,
        },
      ],
    });
    console.log('Created 3 sprints for Team Alpha.');
  } else {
    // Ensure sprint 1 is submitted with 75% progress
    await prisma.sprint.updateMany({
      where: { teamId: team.id, cycleNumber: 1 },
      data: { status: 'submitted', progressPercent: 75 },
    });
    console.log('Verified Sprint 1 status is submitted (ready for mentor review).');

    const sprint1 = await prisma.sprint.findFirst({
      where: { teamId: team.id, cycleNumber: 1 },
    });
    if (sprint1) {
      const existingSub = await prisma.milestoneSubmission.findFirst({
        where: { sprintId: sprint1.id },
      });
      if (!existingSub) {
        await prisma.milestoneSubmission.create({
          data: {
            sprintId: sprint1.id,
            teamId: team.id,
            artifactUrls: ['https://github.com/forgeloom/alpha-fintech-demo'],
            demoDate: new Date(),
          },
        });
        console.log('Created milestone submission for Team Alpha Sprint 1.');
      }
    }
  }

  // 6b. Ensure Student Two and Team Beta (for real 50% On Track / 50% At Risk distribution)
  let student2 = await prisma.user.findUnique({
    where: { email: 'student2@forgeloom.dev' },
    include: { studentProfile: true },
  });

  if (!student2) {
    const passwordHash = await hashPassword('test1234');
    student2 = await prisma.user.create({
      data: {
        email: 'student2@forgeloom.dev',
        passwordHash,
        role: 'student',
        collegeId: mentor.collegeId,
        studentProfile: {
          create: {
            name: 'Student Two',
            mentorId: mentor.mentorProfile?.id,
            builderScore: 0,
          },
        },
      },
      include: { studentProfile: true },
    });
    console.log('Created student2@forgeloom.dev.');
  } else {
    if (student2.collegeId !== mentor.collegeId) {
      await prisma.user.update({
        where: { id: student2.id },
        data: { collegeId: mentor.collegeId },
      });
    }
    if (mentor.mentorProfile && student2.studentProfile && student2.studentProfile.mentorId !== mentor.mentorProfile.id) {
      await prisma.studentProfile.update({
        where: { id: student2.studentProfile.id },
        data: { mentorId: mentor.mentorProfile.id },
      });
    }
    console.log('Verified student2 is linked to mentor1.');
  }

  let problemStatement2 = await prisma.problemStatement.findFirst({
    where: { title: 'Autonomous Multi-Agent Coordination Protocol' },
  });
  if (!problemStatement2) {
    problemStatement2 = await prisma.problemStatement.create({
      data: {
        title: 'Autonomous Multi-Agent Coordination Protocol',
        description: 'Decentralized agent communication, task auctions, and Byzantine fault consensus.',
        overview: 'An institutional-grade multi-agent engine built with TypeScript, Node.js, and Postgres.',
        source: 'industry',
        domain: 'Distributed Systems & AI',
        tags: ['TypeScript', 'Node.js', 'Distributed Systems', 'AI Agents'],
        teamSize: 4,
        durationWeeks: 6,
        difficulty: 'hard',
        status: 'open',
        featured: true,
        postedBy: mentor.id,
      },
    });
    console.log('Created Problem Statement 2:', problemStatement2.title);
  }

  let teamBeta = await prisma.team.findFirst({
    where: { name: 'Team Beta', collegeId: mentor.collegeId },
    include: { members: true, sprints: true },
  });

  if (!teamBeta) {
    const now = new Date();
    teamBeta = await prisma.team.create({
      data: {
        name: 'Team Beta',
        collegeId: mentor.collegeId,
        mentorId: mentor.id,
        trainerId: trainer?.id ?? null,
        problemStatementId: problemStatement2.id,
        members: student2.studentProfile ? {
          create: [
            {
              studentUserId: student2.id,
              studentProfileId: student2.studentProfile.id,
            },
          ],
        } : undefined,
        sprints: {
          create: [
            {
              cycleNumber: 1,
              status: 'reviewed',
              startDate: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000),
              endDate: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
              progressPercent: 100,
            },
            {
              cycleNumber: 2,
              status: 'in_progress',
              startDate: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
              endDate: new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000),
              progressPercent: 50,
            },
            {
              cycleNumber: 3,
              status: 'not_started',
              startDate: new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000),
              endDate: new Date(now.getTime() + 24 * 24 * 60 * 60 * 1000),
              progressPercent: 0,
            },
          ],
        },
      },
      include: { members: true, sprints: true },
    });
    console.log('Created Team Beta for mentor1 with student2.');
  } else {
    // Ensure student2 is in Team Beta
    if (student2.studentProfile && !teamBeta.members.some((m) => m.studentUserId === student2.id)) {
      await prisma.teamMember.create({
        data: {
          teamId: teamBeta.id,
          studentUserId: student2.id,
          studentProfileId: student2.studentProfile.id,
        },
      });
      console.log('Added student2 to Team Beta.');
    }
  }

  // 6c. Ensure Team Beta Sprint 1 has a submission + mentor feedback for review/demo coherence
  const betaSprint1 = await prisma.sprint.findFirst({
    where: { teamId: teamBeta.id, cycleNumber: 1 },
  });
  if (betaSprint1) {
    let betaSub = await prisma.milestoneSubmission.findFirst({
      where: { sprintId: betaSprint1.id },
      include: { mentorFeedback: true },
    });
    if (!betaSub) {
      betaSub = await prisma.milestoneSubmission.create({
        data: {
          sprintId: betaSprint1.id,
          teamId: teamBeta.id,
          artifactUrls: ['https://github.com/forgeloom/beta-multi-agent-protocol'],
          demoDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        },
        include: { mentorFeedback: true },
      });
      console.log('Created milestone submission for Team Beta Sprint 1.');
    }
    if (betaSub.mentorFeedback.length === 0) {
      await prisma.milestoneFeedback.create({
        data: {
          milestoneSubmissionId: betaSub.id,
          mentorId: mentor.id,
          comment: 'Clean consensus state machine and test coverage. Ready to mark Sprint 1 complete.',
          rating: 5,
        },
      });
      console.log('Created milestone feedback for Team Beta Sprint 1.');
    }
  }

  // 6d. Ensure realistic Builder Score Event logs (0–100 scale) for both students
  const student1ScoreCount = await prisma.scoreEvent.count({ where: { studentId: student.id } });
  if (student1ScoreCount === 0) {
    await prisma.scoreEvent.createMany({
      data: [
        {
          studentId: student.id,
          category: 'events',
          points: 50,
          reason: 'Attended Sprint Kickoff & Architecture Workshop',
        },
        {
          studentId: student.id,
          category: 'team',
          points: 60,
          reason: 'Active Sprint 1 task collaboration in Team Alpha',
        },
      ],
    });
    console.log('Seeded initial ScoreEvents for student1.');
  }

  const student2ScoreCount = await prisma.scoreEvent.count({ where: { studentId: student2.id } });
  if (student2ScoreCount === 0) {
    await prisma.scoreEvent.createMany({
      data: [
        {
          studentId: student2.id,
          category: 'events',
          points: 65,
          reason: 'Attended Distributed Systems Seminar & Demo Day Prep',
        },
        {
          studentId: student2.id,
          category: 'project',
          points: 50,
          reason: 'Team Beta Sprint 1 deliverables submitted & reviewed',
        },
        {
          studentId: student2.id,
          category: 'mentor',
          points: 100,
          reason: 'Mentor feedback (5/5) on Sprint Cycle 1',
        },
        {
          studentId: student2.id,
          category: 'team',
          points: 80,
          reason: 'Consistent peer collaboration in Team Beta',
        },
      ],
    });
    console.log('Seeded initial ScoreEvents for student2.');
  }

  const s1Score = await recomputeBuilderScore(student.id);
  const s2Score = await recomputeBuilderScore(student2.id);

  // Backfill demo skills & domains on student1 / student2 if empty
  if (student.studentProfile.skills.length === 0) {
    await prisma.studentProfile.update({
      where: { id: student.studentProfile.id },
      data: {
        skills: ['TypeScript', 'React', 'Prisma', 'Tailwind CSS'],
        domain: 'FinTech & AI',
        linkedIn: 'https://linkedin.com/in/student-one-forgeloom',
      },
    });
  }
  if (student2.studentProfile && student2.studentProfile.skills.length === 0) {
    await prisma.studentProfile.update({
      where: { id: student2.studentProfile.id },
      data: {
        skills: ['Node.js', 'PostgreSQL', 'Distributed Systems', 'TypeScript'],
        domain: 'Distributed Systems & AI',
        linkedIn: 'https://linkedin.com/in/student-two-forgeloom',
      },
    });
  }

  // 6e. Ensure Team Gamma + 4 additional diverse mentees for leaderboard & attendance demos
  let teamGamma = await prisma.team.findFirst({
    where: { name: 'Team Gamma', collegeId: mentor.collegeId },
    include: { members: true, sprints: true },
  });
  if (!teamGamma) {
    const now = new Date();
    teamGamma = await prisma.team.create({
      data: {
        name: 'Team Gamma',
        collegeId: mentor.collegeId,
        mentorId: mentor.id,
        trainerId: trainer?.id ?? null,
        problemStatementId: problemStatement.id,
        sprints: {
          create: [
            {
              cycleNumber: 1,
              status: 'complete',
              startDate: new Date(now.getTime() - 28 * 24 * 60 * 60 * 1000),
              endDate: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000),
              progressPercent: 100,
            },
            {
              cycleNumber: 2,
              status: 'submitted',
              startDate: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000),
              endDate: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000),
              progressPercent: 90,
            },
            {
              cycleNumber: 3,
              status: 'not_started',
              startDate: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000),
              endDate: new Date(now.getTime() + 16 * 24 * 60 * 60 * 1000),
              progressPercent: 0,
            },
          ],
        },
      },
      include: { members: true, sprints: true },
    });
    console.log('Created Team Gamma for mentor1.');
  }

  const gammaSprint1 = await prisma.sprint.findFirst({
    where: { teamId: teamGamma.id, cycleNumber: 1 },
  });
  if (gammaSprint1) {
    let gammaSub1 = await prisma.milestoneSubmission.findFirst({
      where: { sprintId: gammaSprint1.id },
      include: { mentorFeedback: true },
    });
    if (!gammaSub1) {
      gammaSub1 = await prisma.milestoneSubmission.create({
        data: {
          sprintId: gammaSprint1.id,
          teamId: teamGamma.id,
          artifactUrls: ['https://github.com/forgeloom/gamma-saas-foundations'],
          demoDate: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
        },
        include: { mentorFeedback: true },
      });
    }
    if (gammaSub1.mentorFeedback.length === 0) {
      await prisma.milestoneFeedback.create({
        data: {
          milestoneSubmissionId: gammaSub1.id,
          mentorId: mentor.id,
          comment: 'Strong multi-tenant schema design and test suite. Cleared to begin Cycle 2.',
          rating: 5,
        },
      });
    }
  }

  const gammaSprint2 = await prisma.sprint.findFirst({
    where: { teamId: teamGamma.id, cycleNumber: 2 },
  });
  if (gammaSprint2) {
    const existingGammaSub = await prisma.milestoneSubmission.findFirst({
      where: { sprintId: gammaSprint2.id },
    });
    if (!existingGammaSub) {
      await prisma.milestoneSubmission.create({
        data: {
          sprintId: gammaSprint2.id,
          teamId: teamGamma.id,
          artifactUrls: ['https://github.com/forgeloom/gamma-cloud-saas-mvp'],
          demoDate: new Date(),
        },
      });
    }
  }

  // Seed realistic milestone tasks on sprints that don't have any yet
  const sprintTaskBlueprints: Array<{
    teamId: string;
    cycleNumber: number;
    tasks: Array<{ title: string; status: 'completed' | 'in_progress' | 'pending'; offsetDays: number }>;
  }> = [
    {
      teamId: team.id,
      cycleNumber: 1,
      tasks: [
        { title: 'Design FinTech data schema & auth API', status: 'completed', offsetDays: -3 },
        { title: 'Build interactive portfolio dashboard charts', status: 'completed', offsetDays: -1 },
        { title: 'Implement risk metric calculation engine', status: 'completed', offsetDays: 1 },
        { title: 'Finalize live demo deployment & documentation', status: 'in_progress', offsetDays: 3 },
      ],
    },
    {
      teamId: teamBeta.id,
      cycleNumber: 1,
      tasks: [
        { title: 'Define multi-agent message passing spec', status: 'completed', offsetDays: -6 },
        { title: 'Implement consensus quorum & retry worker', status: 'completed', offsetDays: -4 },
        { title: 'Record Sprint 1 protocol walkthrough video', status: 'completed', offsetDays: -2 },
      ],
    },
    {
      teamId: teamBeta.id,
      cycleNumber: 2,
      tasks: [
        { title: 'Add peer fault-injection simulation harness', status: 'completed', offsetDays: 1 },
        { title: 'Benchmark tail latency across 8 agent nodes', status: 'in_progress', offsetDays: 4 },
      ],
    },
    {
      teamId: teamGamma.id,
      cycleNumber: 1,
      tasks: [
        { title: 'Bootstrap SaaS workspace & PostgreSQL migrations', status: 'completed', offsetDays: -18 },
        { title: 'Implement RBAC guards & billing webhook mocks', status: 'completed', offsetDays: -15 },
      ],
    },
    {
      teamId: teamGamma.id,
      cycleNumber: 2,
      tasks: [
        { title: 'Launch live telemetry analytics stream', status: 'completed', offsetDays: -1 },
        { title: 'Complete end-to-end Docker staging setup', status: 'completed', offsetDays: 1 },
      ],
    },
  ];

  for (const bp of sprintTaskBlueprints) {
    const targetSprint = await prisma.sprint.findFirst({
      where: { teamId: bp.teamId, cycleNumber: bp.cycleNumber },
      include: { tasks: { select: { id: true } } },
    });
    if (targetSprint && targetSprint.tasks.length === 0) {
      await prisma.sprintTask.createMany({
        data: bp.tasks.map((t, idx) => ({
          sprintId: targetSprint.id,
          title: t.title,
          status: t.status,
          dueDate: new Date(Date.now() + t.offsetDays * 24 * 60 * 60 * 1000),
          order: idx,
        })),
      });
    }
  }

  const demoPasswordHash = await hashPassword('test1234');
  const EXTRA_MENTEES = [
    {
      email: 'aarav.mehta@forgeloom.dev',
      name: 'Aarav Mehta',
      skills: ['TypeScript', 'React', 'PostgreSQL', 'Docker', 'GraphQL'],
      domain: 'Cloud & SaaS',
      linkedIn: 'https://linkedin.com/in/aarav-mehta-demo',
      teamId: teamGamma.id,
      scores: { events: 90, project: 90, mentor: 90, team: 80 },
    },
    {
      email: 'priya.nair@forgeloom.dev',
      name: 'Priya Nair',
      skills: ['Python', 'FastAPI', 'PyTorch', 'Distributed Systems'],
      domain: 'Distributed Systems & AI',
      linkedIn: 'https://linkedin.com/in/priya-nair-demo',
      teamId: teamBeta.id,
      scores: { events: 75, project: 80, mentor: 85, team: 80 },
    },
    {
      email: 'rohan.verma@forgeloom.dev',
      name: 'Rohan Verma',
      skills: ['React', 'Tailwind CSS', 'Node.js', 'Figma'],
      domain: 'Product & UI Engineering',
      linkedIn: 'https://linkedin.com/in/rohan-verma-demo',
      teamId: teamGamma.id,
      scores: { events: 60, project: 65, mentor: 60, team: 50 },
    },
    {
      email: 'ananya.kapoor@forgeloom.dev',
      name: 'Ananya Kapoor',
      skills: ['JavaScript', 'HTML/CSS', 'REST APIs'],
      domain: 'FinTech & AI',
      linkedIn: null,
      teamId: team.id,
      scores: { events: 35, project: 30, mentor: 45, team: 30 },
    },
  ] as const;

  const extraScoresSummary: Record<string, number> = {};
  const extraUserIdsByEmail: Record<string, string> = {};
  for (const spec of EXTRA_MENTEES) {
    let extraUser = await prisma.user.findUnique({
      where: { email: spec.email },
      include: { studentProfile: true },
    });

    if (!extraUser) {
      extraUser = await prisma.user.create({
        data: {
          email: spec.email,
          passwordHash: demoPasswordHash,
          role: 'student',
          collegeId: mentor.collegeId,
          studentProfile: {
            create: {
              name: spec.name,
              mentorId: mentor.mentorProfile?.id,
              skills: [...spec.skills],
              domain: spec.domain,
              linkedIn: spec.linkedIn,
              builderScore: 0,
            },
          },
        },
        include: { studentProfile: true },
      });
    } else if (extraUser.studentProfile && extraUser.studentProfile.mentorId !== mentor.mentorProfile?.id) {
      await prisma.studentProfile.update({
        where: { id: extraUser.studentProfile.id },
        data: { mentorId: mentor.mentorProfile?.id },
      });
    }

    if (extraUser.studentProfile) {
      const existingMember = await prisma.teamMember.findFirst({
        where: { teamId: spec.teamId, studentUserId: extraUser.id },
      });
      if (!existingMember) {
        await prisma.teamMember.create({
          data: {
            teamId: spec.teamId,
            studentUserId: extraUser.id,
            studentProfileId: extraUser.studentProfile.id,
          },
        });
      }
    }

    const scoreCount = await prisma.scoreEvent.count({ where: { studentId: extraUser.id } });
    if (scoreCount === 0) {
      await prisma.scoreEvent.createMany({
        data: [
          { studentId: extraUser.id, category: 'events', points: spec.scores.events, reason: 'Workshop & Demo Day attendance' },
          { studentId: extraUser.id, category: 'project', points: spec.scores.project, reason: 'Sprint deliverables & code quality' },
          { studentId: extraUser.id, category: 'mentor', points: spec.scores.mentor, reason: 'Mentor review & feedback score' },
          { studentId: extraUser.id, category: 'team', points: spec.scores.team, reason: 'Team sprint collaboration' },
        ],
      });
    }

    const computed = await recomputeBuilderScore(extraUser.id);
    extraScoresSummary[spec.name] = computed.builderScore;
    extraUserIdsByEmail[spec.email] = extraUser.id;
  }

  console.log('Recomputed Builder Scores:', {
    student1: s1Score.builderScore,
    student2: s2Score.builderScore,
    ...extraScoresSummary,
  });

  // 7. Clean up stale ad-hoc test bookings and seed upcoming multi-student demo sessions
  await prisma.booking.deleteMany({
    where: {
      mentorId: mentor.id,
      title: { in: ['test session', 'test session 2', 'test session 2 ', 'test session 3'] },
    },
  });

  // Mark any expired "upcoming" demo bookings in the past as completed so Upcoming stays clean
  await prisma.booking.updateMany({
    where: {
      mentorId: mentor.id,
      status: 'upcoming',
      scheduledAt: { lt: new Date() },
    },
    data: { status: 'completed' },
  });

  const aaravId = extraUserIdsByEmail['aarav.mehta@forgeloom.dev']!;
  const priyaId = extraUserIdsByEmail['priya.nair@forgeloom.dev']!;
  const rohanId = extraUserIdsByEmail['rohan.verma@forgeloom.dev']!;
  const ananyaId = extraUserIdsByEmail['ananya.kapoor@forgeloom.dev']!;

  const nowTs = Date.now();
  const futureGroupSessions = [
    {
      title: 'Team Alpha — Sprint 1 Milestone Review',
      scheduledAt: new Date(nowTs + 2 * 60 * 60 * 1000),
      durationMinutes: 45,
      requesterId: student.id,
      attendeeIds: [student.id, ananyaId],
      agenda: [
        'Review Sprint 1 GitHub deliverables',
        'Unblock demo deployment & risk engine tasks',
        'Set Sprint 2 milestones',
      ],
      meetingLink: 'https://meet.google.com/abc-demo-loom',
    },
    {
      title: 'Citadel Cross-Team Demo Prep (Beta & Gamma)',
      scheduledAt: new Date(Math.max(new Date('2026-12-08T15:00:00+05:30').getTime(), nowTs + 24 * 60 * 60 * 1000)),
      durationMinutes: 60,
      requesterId: aaravId,
      attendeeIds: [aaravId, priyaId, student2.id, rohanId],
      agenda: [
        'Live walkthrough of multi-agent & SaaS demos',
        'Review Builder Score readiness before Dec 8–9 evaluation',
        'Q&A and slide timing check',
      ],
      meetingLink: 'https://meet.google.com/forgeloom-demo-prep',
    },
    {
      title: 'Citadel Cohort Calibration & Final Pitch Check',
      scheduledAt: new Date(Math.max(new Date('2026-12-09T11:30:00+05:30').getTime(), nowTs + 48 * 60 * 60 * 1000)),
      durationMinutes: 45,
      requesterId: aaravId,
      attendeeIds: [aaravId, student2.id, student.id],
      agenda: [
        'Final architecture & metrics review',
        'Verify repository branches and demo seed state',
      ],
      meetingLink: 'https://meet.google.com/forgeloom-mentor-1',
    },
  ];

  for (const sessionSpec of futureGroupSessions) {
    const existingFuture = await prisma.booking.findFirst({
      where: {
        mentorId: mentor.id,
        title: sessionSpec.title,
      },
    });
    if (!existingFuture) {
      await prisma.booking.create({
        data: {
          requesterId: sessionSpec.requesterId,
          mentorId: mentor.id,
          attendeeIds: sessionSpec.attendeeIds,
          title: sessionSpec.title,
          scheduledAt: sessionSpec.scheduledAt,
          durationMinutes: sessionSpec.durationMinutes,
          mode: 'Google Meet',
          status: 'upcoming',
          agenda: sessionSpec.agenda,
          meetingLink: sessionSpec.meetingLink,
        },
      });
      console.log('Seeded upcoming group session:', sessionSpec.title);
    } else if (existingFuture.scheduledAt.getTime() < nowTs || existingFuture.attendeeIds.length === 0) {
      await prisma.booking.update({
        where: { id: existingFuture.id },
        data: {
          requesterId: sessionSpec.requesterId,
          attendeeIds: sessionSpec.attendeeIds,
          scheduledAt: sessionSpec.scheduledAt,
          durationMinutes: sessionSpec.durationMinutes,
          status: 'upcoming',
          agenda: sessionSpec.agenda,
          meetingLink: sessionSpec.meetingLink,
        },
      });
      console.log('Refreshed upcoming group session:', sessionSpec.title);
    }
  }

  // 8. Ensure a completed session with initial 6-mentee attendance exists for rankings/stats
  const DEMO_ATTENDANCE_NOTE =
    'Attendance: Aarav Mehta (aarav.mehta@forgeloom.dev) [Present], Priya Nair (priya.nair@forgeloom.dev) [Present], Student Two (student2@forgeloom.dev) [Present], Rohan Verma (rohan.verma@forgeloom.dev) [Present], Ananya Kapoor (ananya.kapoor@forgeloom.dev) [Absent], Student One (student1@forgeloom.dev) [Present] · Recorded at 4:30 PM';

  const pastSession = await prisma.booking.findFirst({
    where: {
      mentorId: mentor.id,
      status: 'completed',
      title: 'Initial Project Ideation & Scope Definition',
    },
  });

  if (!pastSession) {
    const pastTime = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    await prisma.booking.create({
      data: {
        requesterId: student.id,
        mentorId: mentor.id,
        title: 'Initial Project Ideation & Scope Definition',
        scheduledAt: pastTime,
        durationMinutes: 30,
        mode: 'Google Meet',
        status: 'completed',
        agenda: ['Discuss product requirements', 'Identify tech stack components'],
        note: DEMO_ATTENDANCE_NOTE,
      },
    });
    console.log('Created completed past session with attendance.');
  } else if (!pastSession.note || !pastSession.note.includes('ananya.kapoor@forgeloom.dev')) {
    await prisma.booking.update({
      where: { id: pastSession.id },
      data: { note: DEMO_ATTENDANCE_NOTE },
    });
    console.log('Updated initial completed session with 6-mentee attendance record.');
  }

  // 9. Ensure Notifications
  const existingNotifications = await prisma.notification.findMany({
    where: { userId: mentor.id },
  });

  if (existingNotifications.length === 0) {
    await prisma.notification.createMany({
      data: [
        {
          userId: mentor.id,
          type: 'booking_created',
          title: 'New session booked by Student One',
          body: 'Scheduled for Sprint 1 architecture review.',
        },
        {
          userId: mentor.id,
          type: 'milestone_reviewed',
          title: 'Team Alpha reached 75% on Sprint 1',
          body: 'Check the teams dashboard to review progress and provide feedback.',
        },
      ],
    });
    console.log('Created seed notifications for mentor1.');
  }

  console.log('Mentor demo seed completed successfully!');
  await disconnectPrisma();
}

seedMentorDemo()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Error seeding mentor demo data:', err);
    process.exit(1);
  });
