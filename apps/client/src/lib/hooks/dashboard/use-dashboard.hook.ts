'use client';

import { useQuery } from '@tanstack/react-query';
import {
  getAdminDashboard,
  getAdminOverview,
  getAttentionItems,
  getTeacherDashboard,
  getParentDashboard,
} from '@/lib/actions/dashboard/dashboard.action';
import type { AttentionKey } from '@darnozom/shared-types';
import { unwrap } from '@/lib/utils/academics/unwrap';

const ROOT = 'dashboard';

export const dashboardKeys = {
  all: [ROOT] as const,
  admin: () => [ROOT, 'admin'] as const,
  attention: (key: AttentionKey) => [ROOT, 'attention', key] as const,
  adminOverview: () => [ROOT, 'admin-overview'] as const,
  teacher: () => [ROOT, 'teacher'] as const,
  parent: () => [ROOT, 'parent'] as const,
};

export const useAdminDashboard = (enabled = true) =>
  useQuery({ queryKey: dashboardKeys.admin(), queryFn: () => getAdminDashboard(), enabled });

export const useAdminOverview = (enabled = true) =>
  useQuery({ queryKey: dashboardKeys.adminOverview(), queryFn: () => getAdminOverview(), enabled });

export const useTeacherDashboard = (enabled = true) =>
  useQuery({
    queryKey: dashboardKeys.teacher(),
    queryFn: async () => unwrap(await getTeacherDashboard()),
    enabled,
  });

export const useParentDashboard = (enabled = true) =>
  useQuery({
    queryKey: dashboardKeys.parent(),
    queryFn: async () => unwrap(await getParentDashboard()),
    enabled,
  });

export const useAttentionItems = (key: AttentionKey | null) =>
  useQuery({
    queryKey: dashboardKeys.attention(key ?? 'overdueTasks'),
    queryFn: async () => {
      const res = await getAttentionItems(key as AttentionKey);
      return 'err' in res ? [] : res;
    },
    enabled: key !== null,
  });
