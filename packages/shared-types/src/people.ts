import type { Role } from './role.js';
import type { UserStatus } from './user.js';

/** One row of the Super Admin's Students / Trainers / Mentors lists. */
export interface PersonRowDto {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: UserStatus;
  collegeId: string | null;
  collegeName: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  /** Batches the person is in (student), trains or mentors. */
  batchCount: number;
  /** Student: courses enrolled · Trainer: courses teaching · Mentor: mentees. */
  primaryCount: number;
  /** Student only. */
  builderScore: number | null;
  domain: string | null;
  skills: string[];
  linkedIn: string | null;
}

export interface CreatePersonResultDto {
  person: PersonRowDto;
  /** Present only when the server generated the password. */
  temporaryPassword: string | null;
}

/** Super Admin course list row (every course, any owner). */
export interface AdminCourseRowDto {
  id: string;
  title: string;
  status: 'draft' | 'published' | 'archived';
  deliveryMode: 'online' | 'offline';
  price: number;
  currency: string;
  ownerName: string | null;
  trainer: { id: string; name: string; email: string } | null;
  modules: number;
  activeStudents: number;
  batchCount: number;
  createdAt: string;
  /** Whether the signed-in admin authored it (and can open it in the editor). */
  ownedByMe: boolean;
}
