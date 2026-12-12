import { useState } from 'react';
import { Search, ShieldCheck } from 'lucide-react';
import { useAdminUsers, useUpdateUserStatus } from '../../features/admin/data';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PageLoading } from '../../components/ui/PageLoading';
import { PageHeader } from '../../components/ui/PageHeader';

const STATUS_BADGE = {
  active: { tone: 'green' as const, label: 'Active' },
  pending_verification: { tone: 'amber' as const, label: 'Pending' },
  suspended: { tone: 'red' as const, label: 'Suspended' },
};

/** Every account on the platform (all roles) with suspend / reinstate. */
export function UsersPage() {
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [collegeFilter, setCollegeFilter] = useState('all');
  const { data: userList, isLoading: usersLoading } = useAdminUsers();
  const updateUserStatus = useUpdateUserStatus();

  const trimmedQuery = query.trim().toLowerCase();
  const filteredUsers = (userList ?? []).filter((u) => {
    const matchesSearch =
      !trimmedQuery ||
      u.name.toLowerCase().includes(trimmedQuery) ||
      u.email.toLowerCase().includes(trimmedQuery) ||
      u.role.toLowerCase().includes(trimmedQuery);
    const matchesRole = roleFilter === 'all' || u.role === roleFilter;
    const matchesStatus = statusFilter === 'all' || u.status === statusFilter;
    const matchesCollege = collegeFilter === 'all' || u.college === collegeFilter;
    return matchesSearch && matchesRole && matchesStatus && matchesCollege;
  });
  const roles = [...new Set((userList ?? []).map((u) => u.role))];
  const colleges = [...new Set((userList ?? []).map((u) => u.college))];

  if (usersLoading) return <PageLoading />;

  function toggleSuspend(id: string, currentStatus: string) {
    updateUserStatus.mutate({ id, status: currentStatus === 'suspended' ? 'active' : 'suspended' });
  }

  return (
    <div>
      <PageHeader title="Access Control" subtitle="All accounts across every role. Suspend or reinstate access." />
      <div className="max-w-4xl">
        {/* User Management */}
        <Card>
          <h2 className="mb-4 font-semibold text-slate-900">All Users</h2>

          <div className="relative mb-4">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <Input
              className="pl-9"
              placeholder="Search by name, email, or role"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          {/* User filters */}
          <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              className="rounded-lg border border-slate-200 p-2 text-sm"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="all">All Roles</option>
              {roles.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>

            <select
              className="rounded-lg border border-slate-200 p-2 text-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="pending_verification">Pending</option>
              <option value="suspended">Suspended</option>
            </select>

            <select
              className="rounded-lg border border-slate-200 p-2 text-sm"
              value={collegeFilter}
              onChange={(e) => setCollegeFilter(e.target.value)}
            >
              <option value="all">All Colleges</option>
              {colleges.map((college) => (
                <option key={college} value={college}>
                  {college}
                </option>
              ))}
            </select>
          </div>

          <p className="mb-3 text-xs text-slate-500">
            Showing {filteredUsers.length} of {(userList ?? []).length} users
          </p>

          <div className="flex flex-col divide-y divide-slate-100">
            {filteredUsers.length === 0 ? (
              <p className="py-5 text-center text-sm text-slate-500">
                No users found matching these filters.
              </p>
            ) : (
              filteredUsers.map((user) => {
                const badge = STATUS_BADGE[user.status];

                return (
                  <div
                    key={user.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800">
                        {user.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {user.email} · {user.role} · {user.college}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      <Button
                        variant="secondary"
                        disabled={updateUserStatus.isPending}
                        onClick={() => toggleSuspend(user.id, user.status)}
                      >
                        <ShieldCheck size={14} />
                        {user.status === 'suspended' ? 'Reinstate' : 'Suspend'}
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>

      </div>
    </div>
  );
}
