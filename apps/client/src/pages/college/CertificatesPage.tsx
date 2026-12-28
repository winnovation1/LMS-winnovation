import { useState } from 'react';
import { ArrowLeft, Award, ExternalLink } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState, PageHeader } from '../../components/ui/PageHeader';
import { QueryState } from '../../components/ui/QueryState';
import {
  useCollegeCertificates,
  useCollegeCourses,
  useCollegeProgress,
} from '../../features/college/api';
import { formatDate } from '../../features/batches/format';

export function CertificatesPage() {
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const courses = useCollegeCourses();
  const certs = useCollegeCertificates({});
  const progress = useCollegeProgress({});
  const selectedCourse = (courses.data ?? []).find(
    (course) => course.courseId === selectedCourseId
  );
  const issued = (certs.data ?? []).filter((certificate) => certificate.courseId === selectedCourseId);
  const awaiting = (progress.data ?? []).filter(
    (row) =>
      row.courseId === selectedCourseId &&
      row.isComplete &&
      !row.certificateIssued
  );
  const error = courses.error ?? certs.error ?? progress.error;
  const retry = () => {
    void courses.refetch();
    void certs.refetch();
    void progress.refetch();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Certificates"
        subtitle="Browse certificates and certificate-eligible students by course. Issuance remains with trainers and course admins."
        actions={
          selectedCourseId ? (
            <Button variant="secondary" onClick={() => setSelectedCourseId(null)}>
              <ArrowLeft size={15} /> All courses
            </Button>
          ) : undefined
        }
      />

      <QueryState
        isLoading={courses.isLoading || certs.isLoading || progress.isLoading}
        error={error}
        onRetry={retry}
      >
        {selectedCourseId ? (
          <div className="space-y-6">
            <h2 className="font-semibold text-slate-900">{selectedCourse?.title ?? 'Course certificates'}</h2>
            <Card>
              <h3 className="mb-3 font-semibold text-slate-900">Issued certificates</h3>
              {issued.length === 0 ? (
                <EmptyState icon={<Award size={24} />} title="No certificates issued for this course" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-sm">
                    <thead className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Student</th>
                        <th className="px-3 py-2">Issued</th>
                        <th className="py-2 pl-3 text-right">Verification</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {issued.map((certificate) => (
                        <tr key={certificate.id}>
                          <td className="py-2.5 pr-3">
                            <p className="font-medium text-slate-800">{certificate.studentName}</p>
                            <p className="text-xs text-slate-500">{certificate.studentEmail}</p>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-slate-600">
                            {formatDate(certificate.issuedAt)}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            <a
                              href={certificate.verifyPath}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                            >
                              Verify <ExternalLink size={11} />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card>
              <h3 className="font-semibold text-slate-900">Completed, awaiting certificate</h3>
              <p className="mb-3 mt-1 text-xs text-slate-500">
                These students met the course completion rule. Their trainer or course admin can issue a certificate.
              </p>
              {awaiting.length === 0 ? (
                <EmptyState title="No students are waiting for a certificate" />
              ) : (
                <div className="divide-y divide-slate-100">
                  {awaiting.map((row) => (
                    <div
                      key={`${row.courseId}-${row.studentId}`}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-medium text-slate-800">{row.name}</p>
                        <p className="text-xs text-slate-500">{row.email}</p>
                      </div>
                      <Badge tone="amber">Awaiting certificate</Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        ) : (courses.data ?? []).length === 0 ? (
          <Card>
            <EmptyState icon={<Award size={24} />} title="No courses to report on" />
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {(courses.data ?? []).map((course) => {
              const issuedCount = (certs.data ?? []).filter(
                (certificate) => certificate.courseId === course.courseId
              ).length;
              const awaitingCount = (progress.data ?? []).filter(
                (row) =>
                  row.courseId === course.courseId &&
                  row.isComplete &&
                  !row.certificateIssued
              ).length;
              return (
                <Card key={course.courseId}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="font-semibold text-slate-900">{course.title}</h2>
                      <p className="mt-1 text-xs text-slate-500">
                        {course.trainer?.name ? `Trainer: ${course.trainer.name}` : 'Trainer not assigned'}
                      </p>
                    </div>
                    <Badge tone={course.status === 'published' ? 'green' : 'slate'}>{course.status}</Badge>
                  </div>
                  <div className="my-4 grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="font-semibold text-slate-800">{course.completed}</p>
                      <p className="text-slate-500">Completed</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="font-semibold text-slate-800">{issuedCount}</p>
                      <p className="text-slate-500">Issued</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="font-semibold text-slate-800">{awaitingCount}</p>
                      <p className="text-slate-500">Awaiting</p>
                    </div>
                  </div>
                  <Button variant="primary" onClick={() => setSelectedCourseId(course.courseId)}>
                    View course certificates
                  </Button>
                </Card>
              );
            })}
          </div>
        )}
      </QueryState>
    </div>
  );
}
