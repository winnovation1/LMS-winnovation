import { PeopleDirectory } from '../../features/batches/PeopleDirectory';

export function StudentsPage() {
  return <PeopleDirectory key="student" role="student" />;
}

export function TrainersPage() {
  return <PeopleDirectory key="trainer" role="trainer" />;
}

export function MentorsPage() {
  return <PeopleDirectory key="mentor" role="mentor" />;
}

export function CourseAdminsPage() {
  return <PeopleDirectory key="course_admin" role="course_admin" />;
}
