export type ClassResourceType = 'pdf' | 'link' | 'assignment' | 'slides' | 'notes' | 'video';

export interface ClassResourceDto {
  id: string;
  courseId: string;
  courseTitle: string | null;
  cohortId: string | null;
  cohortName: string | null;
  title: string;
  description: string | null;
  type: ClassResourceType;
  url: string;
  uploadedBy: { id: string; name: string } | null;
  createdAt: string;
}

export interface UploadedFileDto {
  url: string;
  fileName: string;
  bytes: number;
}
