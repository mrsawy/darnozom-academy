import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { BadRequestException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AcademicsErrors, UserErrors, WorkbookImportProgress } from '@darnozom/shared-types';
import { Job, Queue, UnrecoverableError } from 'bullmq';
import type { AcademicsActor } from '../common/actor';
import type { GroupWorkbookImportDto, QueueGroupWorkbookImportDto } from './dto/group-import.dto';
import { GroupImportService } from './group-import.service';

export const GROUP_IMPORT_QUEUE = 'academic-workbook-import';
const JOB_NAME = 'import-workbook';
const USER_ERROR = 'import-error:';
const JOB_FAILED = AcademicsErrors.GROUP_IMPORT_JOB_FAILED ?? 'groupImportJobFailed';
interface WorkbookJobData {
  actor: AcademicsActor;
  workbook: GroupWorkbookImportDto;
}
type WorkbookResult = Awaited<ReturnType<GroupImportService['createWorkbook']>> & { progress: WorkbookImportProgress };

function readProgress(job: Job<WorkbookJobData, WorkbookResult>): WorkbookImportProgress {
  const value = job.progress as Partial<WorkbookImportProgress> | number;
  return typeof value === 'object' && value?.phase && Array.isArray(value.outcomes)
    ? { ...value, phase: value.phase, outcomes: value.outcomes }
    : { phase: 'validating', outcomes: [] };
}

function jobKey(actor: AcademicsActor, requestId: string) {
  if (!actor.organizationId) throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
  return `${actor.organizationId}-${actor._id}-${requestId}`;
}

@Injectable()
export class GroupImportJobs {
  constructor(@InjectQueue(GROUP_IMPORT_QUEUE) private readonly queue: Queue<WorkbookJobData, WorkbookResult>) {}

  async start(actor: AcademicsActor, { requestId, ...workbook }: QueueGroupWorkbookImportDto) {
    const jobId = jobKey(actor, requestId);
    const previous = await this.queue.getJob(jobId);
    if (previous) {
      if (await previous.isFailed()) await previous.retry();
      return { requestId };
    }
    await this.queue.add(
      JOB_NAME,
      { actor, workbook },
      {
        jobId,
        removeOnComplete: { age: 3600, count: 250 },
        removeOnFail: { age: 3600, count: 250 },
      }
    );
    return { requestId };
  }

  async status(actor: AcademicsActor, requestId: string) {
    const id = jobKey(actor, requestId);
    const job = await this.queue.getJob(id);
    if (!job) throw new NotFoundException(AcademicsErrors.GROUP_IMPORT_JOB_NOT_FOUND);
    const state = await job.getState();
    if (state === 'completed' || state === 'failed') {
      // The worker can finish after getJob reads the snapshot but before getState runs.
      const finished = await this.queue.getJob(id);
      if (!finished) throw new NotFoundException(AcademicsErrors.GROUP_IMPORT_JOB_NOT_FOUND);
      if (state === 'completed' && finished.returnvalue) {
        const progress = finished.returnvalue.progress ?? { phase: 'completed', outcomes: [] };
        return { state, result: finished.returnvalue, progress };
      }
      if (state === 'failed') {
        const error = finished.failedReason?.startsWith(USER_ERROR) ? finished.failedReason.slice(USER_ERROR.length) || JOB_FAILED : JOB_FAILED;
        return { state, error, progress: { ...readProgress(finished), phase: 'failed', error } };
      }
    }
    if (state === 'active') return { state, progress: readProgress(job) };
    const noWorker = Date.now() - job.timestamp > 5000 && (await this.queue.getWorkersCount().catch(() => -1)) === 0;
    const progress: WorkbookImportProgress = { phase: noWorker ? 'waitingForWorker' : 'queued', outcomes: [] };
    return { state: 'waiting', progress } as const;
  }
}

@Processor(GROUP_IMPORT_QUEUE)
export class GroupImportProcessor extends WorkerHost {
  private readonly logger = new Logger(GroupImportProcessor.name);

  constructor(private readonly imports: GroupImportService) {
    super();
  }

  async process(job: Job<WorkbookJobData, WorkbookResult>): Promise<WorkbookResult> {
    let progress: WorkbookImportProgress = { phase: 'validating', committedByGroup: true, outcomes: [] };
    let progressErrorLogged = false;
    const publish = async (next: WorkbookImportProgress) => {
      progress = next;
      try {
        await job.updateProgress(next);
      } catch {
        if (!progressErrorLogged) this.logger.warn(`Could not report progress for workbook import ${job.id}`);
        progressErrorLogged = true;
      }
    };
    try {
      await publish(progress);
      const result = await this.imports.createQueuedWorkbook(job.data.actor, job.data.workbook, publish);
      const phase = progress.outcomes.some(({ state }) => state === 'failed') ? 'completedWithErrors' : 'completed';
      return { ...result, progress: { ...progress, phase } };
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500) {
        throw new UnrecoverableError(USER_ERROR + error.message);
      }
      this.logger.error(`Workbook import failed for job ${job.id}`, error instanceof Error ? error.stack : undefined);
      throw new UnrecoverableError(JOB_FAILED);
    }
  }
}
