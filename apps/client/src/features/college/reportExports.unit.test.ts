import { describe, expect, it } from 'vitest';
import type {
  CollegeCourseAttendanceDetailDto,
  CollegeProgressRowDto,
} from '@forge-loom/shared-types';
import { attendanceDetailExportRows, progressExportRows } from './reportExports';

describe('College report Excel rows', () => {
  it('exports actual sessions, enrollment details and all attendance statuses for the selected course', () => {
    const report: CollegeCourseAttendanceDetailDto = {
      collegeName: 'College A',
      course: {
        id: 'course-a',
        title: 'Course A',
        description: 'Course description',
        durationHours: 20,
        durationDays: 4,
        deliveryMode: 'offline',
        status: 'published',
      },
      sessions: [
        {
          id: 'session-a',
          dayNumber: 1,
          title: 'Introduction',
          scheduledDate: '2026-09-01T10:00:00.000Z',
        },
        {
          id: 'session-b',
          dayNumber: 2,
          title: null,
          scheduledDate: '2026-09-02T10:00:00.000Z',
        },
      ],
      studentsEnrolled: 1,
      present: 1,
      absent: 0,
      excused: 0,
      notMarked: 1,
      attendancePercent: 100,
      students: [
        {
          studentId: 'student-a',
          name: 'Asha',
          email: 'asha@example.test',
          enrolledAt: '2026-08-25T00:00:00.000Z',
          attendanceBySession: { 'session-a': 'present', 'session-b': 'not_marked' },
          present: 1,
          absent: 0,
          excused: 0,
          notMarked: 1,
          attendancePercent: 100,
        },
      ],
    };

    expect(attendanceDetailExportRows(report)).toEqual([
      {
        College: 'College A',
        Course: 'Course A',
        'Course Description': 'Course description',
        'Student Name': 'Asha',
        Email: 'asha@example.test',
        'Student ID': 'student-a',
        'Enrollment Date': '2026-08-25T00:00:00.000Z',
        'Classes Held': 2,
        'Day 1 - 2026-09-01 - Introduction': 'Present',
        'Day 2 - 2026-09-02 - Class session': 'Not Marked',
        Present: 1,
        Absent: 0,
        Excused: 0,
        'Not Marked': 1,
        'Attendance %': '100%',
      },
    ]);
  });

  it('exports progress, assignment, quiz, attendance and faculty details', () => {
    const row: CollegeProgressRowDto = {
      studentId: 'student-a',
      name: 'Asha',
      email: 'asha@example.test',
      courseId: 'course-a',
      courseTitle: 'Course A',
      deliveryMode: 'offline',
      enrolledAt: '2026-08-25T00:00:00.000Z',
      batchIds: ['batch-1'],
      batchNames: ['Batch 1'],
      progressPercent: 75,
      modulesCompleted: 3,
      modulesTotal: 4,
      isComplete: false,
      certificateIssued: false,
      attendancePresent: 2,
      attendanceAbsent: 1,
      attendanceExcused: 1,
      attendancePercent: 67,
      assignmentsSubmitted: 2,
      assignmentsPending: 1,
      assessmentsSubmitted: 1,
      assessmentsTotal: 2,
      averageAssessmentPercent: 80,
      trainerName: 'Trainer T',
      mentorName: 'Mentor M',
    };
    expect(progressExportRows([row])).toEqual([
      {
        'Student Name': 'Asha',
        Email: 'asha@example.test',
        'Student ID': 'student-a',
        Course: 'Course A',
        Batch: 'Batch 1',
        'Enrollment Date': '2026-08-25T00:00:00.000Z',
        Trainer: 'Trainer T',
        Mentor: 'Mentor M',
        'Present Records': 2,
        'Absent Records': 1,
        'Excused Records': 1,
        'Attendance %': '67%',
        'Assignments Submitted': 2,
        'Assignments Pending': 1,
        'Assessments Submitted': 1,
        'Assessments Total': 2,
        'Average Assessment %': '80%',
        'Completed Lessons/Classes': 3,
        'Total Lessons/Classes': 4,
        'Progress %': 75,
        'Completion Status': 'In progress',
        'Certificate Status': 'Not issued',
      },
    ]);
  });
});
