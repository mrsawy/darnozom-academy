import { ConflictException } from '@nestjs/common';
import { Roles } from '@darnozom/shared-types';
import { GroupImportJobs, GroupImportProcessor } from './group-import.queue';

const actor = { _id: 'admin', organizationId: 'academy', roleName: Roles.ADMIN, additionalRoles: [] };
const requestId = 'bbdee844-f361-4a5d-a986-a9a992da6874';
const workbook = { acknowledgeAccounts: true as const, groups: [], contentSent: true };
const result = { groupIds: ['group'], updatedGroups: 1 };

it('queues the workbook once per requester and returns its request ID immediately', async () => {
  const queue = {
    getJob: jest
      .fn()
      .mockResolvedValueOnce(undefined as never)
      .mockResolvedValueOnce({ isFailed: async () => false }),
    add: jest.fn(),
  };
  const jobs = new GroupImportJobs(queue as never);

  await expect(jobs.start(actor, { ...workbook, requestId })).resolves.toEqual({ requestId });
  await expect(jobs.start(actor, { ...workbook, requestId })).resolves.toEqual({ requestId });
  expect(queue.add).toHaveBeenCalledTimes(1);
  expect(queue.add).toHaveBeenCalledWith(
    'import-workbook',
    { actor, workbook },
    expect.objectContaining({
      jobId: `academy-admin-${requestId}`,
    })
  );
  expect(queue.getJob).toHaveBeenCalledWith(`academy-admin-${requestId}`);
});

it('returns the result when the worker finishes during a status check', async () => {
  const queue = {
    getJob: jest
      .fn()
      .mockResolvedValueOnce({ getState: async () => 'completed', returnvalue: null })
      .mockResolvedValueOnce({ returnvalue: result }),
  };
  const jobs = new GroupImportJobs(queue as never);
  await expect(jobs.status(actor, requestId)).resolves.toEqual({
    state: 'completed',
    result,
    progress: { phase: 'completed', outcomes: [] },
  });
});

it('runs the actual importer and preserves actionable validation failures', async () => {
  const service = {
    createQueuedWorkbook: jest
      .fn()
      .mockImplementationOnce(async (_actor, _workbook, report) => {
        await report({ phase: 'processing', currentIndex: 0, outcomes: [] });
        await report({ phase: 'saving', outcomes: [{ index: 0, state: 'created' }] });
        return result;
      })
      .mockRejectedValueOnce(new ConflictException('groupImportAmbiguous')),
  };
  const worker = new GroupImportProcessor(service as never);
  const updateProgress = jest.fn();
  const job = { data: { actor, workbook }, updateProgress } as never;

  await expect(worker.process(job)).resolves.toEqual({
    ...result,
    progress: { phase: 'completed', outcomes: [{ index: 0, state: 'created' }] },
  });
  expect(service.createQueuedWorkbook).toHaveBeenCalledWith(actor, workbook, expect.any(Function));
  expect(updateProgress.mock.calls).toEqual([
    [{ phase: 'validating', committedByGroup: true, outcomes: [] }],
    [{ phase: 'processing', currentIndex: 0, outcomes: [] }],
    [{ phase: 'saving', outcomes: [{ index: 0, state: 'created' }] }],
  ]);
  await expect(worker.process(job)).rejects.toThrow('import-error:groupImportAmbiguous');
});

it('finishes with group errors when a failed group does not stop the rest of the workbook', async () => {
  const outcomes = [
    { index: 0, state: 'failed', error: 'groupImportTransactionAborted' },
    { index: 1, state: 'created' },
  ];
  const service = {
    createQueuedWorkbook: jest.fn(async (_actor, _workbook, report) => {
      await report({ phase: 'processing', committedByGroup: true, outcomes });
      return result;
    }),
  };
  const worker = new GroupImportProcessor(service as never);
  const job = { data: { actor, workbook }, updateProgress: jest.fn() } as never;
  await expect(worker.process(job)).resolves.toMatchObject({
    progress: { phase: 'completedWithErrors', committedByGroup: true, outcomes },
  });
});

it('returns the active group even when zero have finished', async () => {
  const progress = { phase: 'processing', currentIndex: 0, outcomes: [] };
  const queue = { getJob: jest.fn().mockResolvedValue({ getState: async () => 'active', progress }) };
  const jobs = new GroupImportJobs(queue as never);
  await expect(jobs.status(actor, requestId)).resolves.toEqual({ state: 'active', progress });
});

it('identifies a queued import with no connected worker', async () => {
  const queue = {
    getJob: jest.fn().mockResolvedValue({ getState: async () => 'waiting', timestamp: Date.now() - 6000 }),
    getWorkersCount: jest.fn().mockResolvedValue(0),
  };
  const jobs = new GroupImportJobs(queue as never);
  await expect(jobs.status(actor, requestId)).resolves.toEqual({
    state: 'waiting',
    progress: { phase: 'waitingForWorker', outcomes: [] },
  });
});

it('returns the failed group and previously staged outcomes at the end of an unsuccessful import', async () => {
  const outcomes = [
    { index: 0, state: 'created' },
    { index: 1, state: 'failed', error: 'groupImportAmbiguous' },
  ];
  const queue = {
    getJob: jest
      .fn()
      .mockResolvedValueOnce({ getState: async () => 'failed' })
      .mockResolvedValueOnce({
        progress: { phase: 'processing', outcomes },
        failedReason: 'import-error:groupImportAmbiguous',
      }),
  };
  const jobs = new GroupImportJobs(queue as never);
  await expect(jobs.status(actor, requestId)).resolves.toEqual({
    state: 'failed',
    error: 'groupImportAmbiguous',
    progress: { phase: 'failed', error: 'groupImportAmbiguous', outcomes },
  });
});

it('returns a readable final error when an older job has no saved failure reason', async () => {
  const queue = {
    getJob: jest
      .fn()
      .mockResolvedValueOnce({ getState: async () => 'failed' })
      .mockResolvedValueOnce({}),
  };
  const jobs = new GroupImportJobs(queue as never);
  await expect(jobs.status(actor, requestId)).resolves.toMatchObject({
    state: 'failed',
    error: 'groupImportJobFailed',
    progress: { phase: 'failed', error: 'groupImportJobFailed' },
  });
});
