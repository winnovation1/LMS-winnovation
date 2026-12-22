import type { AdminUserRowDto, Role, UserStatus } from '@forge-loom/shared-types';
import { fromPrismaEnum } from '../../utils/prismaEnum.js';
import { nameFromEmail } from '../users/displayName.js';
import type { UserRow } from './admin.service.js';

export function toAdminUserRowDto(row: UserRow): AdminUserRowDto {
  return {
    id: row.user.id,
    name: row.name ?? nameFromEmail(row.user.email),
    email: row.user.email,
    role: fromPrismaEnum<Role>(row.user.role),
    collegeName: row.collegeName,
    status: fromPrismaEnum<UserStatus>(row.user.status),
  };
}
