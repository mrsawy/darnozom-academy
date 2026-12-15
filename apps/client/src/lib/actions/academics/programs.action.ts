'use server';

import { createAuthorizedNatsRequest } from '@/lib/utils/createNatsRequest';
import type { IProgram } from '@/lib/types/academics/academics';

export async function getPrograms() {
  return createAuthorizedNatsRequest<IProgram[]>('academics.programs.findAll', {});
}
export async function getProgram(id: string) {
  return createAuthorizedNatsRequest<IProgram>('academics.programs.findOne', { id });
}
export async function createProgram(data: { name: string; description?: string }) {
  return createAuthorizedNatsRequest<IProgram>('academics.programs.create', data);
}
export async function updateProgram(id: string, data: { name?: string; description?: string }) {
  return createAuthorizedNatsRequest<IProgram>('academics.programs.update', { id, data });
}
export async function deleteProgram(id: string) {
  return createAuthorizedNatsRequest<{ message: string }>('academics.programs.delete', { id });
}
