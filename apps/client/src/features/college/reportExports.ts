import type {
  CollegeCourseAttendanceDetailDto,
  CollegeProgressRowDto,
} from '@forge-loom/shared-types';

function sessionColumnLabel(session: CollegeCourseAttendanceDetailDto['sessions'][number]): string {
  const date = session.scheduledDate.slice(0, 10);
  return `Day ${session.dayNumber} - ${date} - ${session.title || 'Class session'}`;
}

function statusLabel(status: string): string {
  if (status === 'not_marked') return 'Not Marked';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function attendanceDetailExportRows(
  report: CollegeCourseAttendanceDetailDto
): Record<string, unknown>[] {
  return report.students.map((student) => ({
    College: report.collegeName,
    Course: report.course.title,
    'Course Description': report.course.description ?? '',
    'Student Name': student.name,
    Email: student.email,
    'Student ID': student.studentId,
    'Enrollment Date': student.enrolledAt,
    'Classes Held': report.sessions.length,
    ...Object.fromEntries(
      report.sessions.map((session) => [
        sessionColumnLabel(session),
        statusLabel(student.attendanceBySession[session.id] ?? 'not_marked'),
      ])
    ),
    Present: student.present,
    Absent: student.absent,
    Excused: student.excused,
    'Not Marked': student.notMarked,
    'Attendance %': student.attendancePercent === null ? 'Not recorded' : `${student.attendancePercent}%`,
  }));
}

export function progressExportRows(rows: CollegeProgressRowDto[]): Record<string, unknown>[] {
  return rows.map((row) => ({
    'Student Name': row.name,
    Email: row.email,
    'Student ID': row.studentId,
    Course: row.courseTitle,
    Batch: row.batchNames.join(', '),
    'Enrollment Date': row.enrolledAt,
    Trainer: row.trainerName ?? 'Not available',
    Mentor: row.mentorName ?? 'Not available',
    'Present Records': row.attendancePresent,
    'Absent Records': row.attendanceAbsent,
    'Excused Records': row.attendanceExcused,
    'Attendance %': row.attendancePercent === null ? 'Not recorded' : `${row.attendancePercent}%`,
    'Assignments Submitted': row.assignmentsSubmitted,
    'Assignments Pending': row.assignmentsPending,
    'Assessments Submitted': row.assessmentsSubmitted,
    'Assessments Total': row.assessmentsTotal,
    'Average Assessment %':
      row.averageAssessmentPercent === null ? 'No score available' : `${row.averageAssessmentPercent}%`,
    'Completed Lessons/Classes': row.modulesCompleted,
    'Total Lessons/Classes': row.modulesTotal,
    'Progress %': row.progressPercent,
    'Completion Status': row.isComplete ? 'Complete' : 'In progress',
    'Certificate Status': row.certificateIssued ? 'Issued' : 'Not issued',
  }));
}
