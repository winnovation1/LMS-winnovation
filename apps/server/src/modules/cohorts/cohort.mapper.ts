import type { CohortDetailDto, CohortDto, CohortMemberDto } from '@forge-loom/shared-types';
import type { NamedUser } from '../users/displayName.js';
import type { CohortView } from './cohort.service.js';

function personRef(id: string | null, names: Map<string, NamedUser>) {
  if (!id) return null;
  return names.get(id) ?? null;
}

export function toCohortDto(view: CohortView, names: Map<string, NamedUser>): CohortDto {
  const { cohort } = view;
  return {
    id: cohort.id,
    collegeId: cohort.collegeId,
    collegeName: cohort.college?.name ?? null,
    name: cohort.name,
    description: cohort.description,
    startDate: cohort.startDate.toISOString(),
    endDate: cohort.endDate.toISOString(),
    phase: cohort.phase,
    status: cohort.status,
    course: cohort.course
      ? {
          id: cohort.course.id,
          title: cohort.course.title,
          deliveryMode: cohort.course.deliveryMode,
          status: cohort.course.status,
        }
      : null,
    // A batch without its own trainer falls back to the course's trainer.
    trainer: personRef(cohort.trainerId ?? cohort.course?.trainerId ?? null, names),
    mentor: personRef(cohort.mentorId, names),
    studentCount: cohort.members.length,
    progressPercent: view.progressPercent,
    createdAt: cohort.createdAt.toISOString(),
  };
}

export function toCohortDetailDto(
  view: CohortView,
  names: Map<string, NamedUser>,
  enrollmentStatusByStudent: Map<string, CohortMemberDto['enrollmentStatus']>
): CohortDetailDto {
  const members: CohortMemberDto[] = view.cohort.members
    .map((member) => {
      const person = names.get(member.studentId);
      const completion = view.completions.get(member.studentId);
      return {
        studentId: member.studentId,
        name: person?.name ?? 'Unknown student',
        email: person?.email ?? '',
        joinedAt: member.createdAt.toISOString(),
        enrollmentStatus: enrollmentStatusByStudent.get(member.studentId) ?? null,
        progressPercent: completion?.percent ?? 0,
        modulesCompleted: completion?.modulesCompleted ?? 0,
        modulesTotal: completion?.modulesTotal ?? 0,
        attendancePercent: completion?.attendance ? completion.attendance.percent : null,
        isComplete: completion?.isComplete ?? false,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return { ...toCohortDto(view, names), members };
}

/** Every user id a list of cohort views needs a display name for. */
export function cohortPeopleIds(views: CohortView[], includeMembers = false): string[] {
  return views.flatMap(({ cohort }) => [
    ...(cohort.trainerId ? [cohort.trainerId] : []),
    ...(cohort.course?.trainerId ? [cohort.course.trainerId] : []),
    ...(cohort.mentorId ? [cohort.mentorId] : []),
    ...(includeMembers ? cohort.members.map((m) => m.studentId) : []),
  ]);
}
