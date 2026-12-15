import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { AcademicsErrors, UserErrors } from '@darnozom/shared-types';
import { Connection, Types } from 'mongoose';
import { AcademicsActor } from '../common/actor';
import { countScheduledSessions } from '../domain/session-generation';
import { isValidSchedule } from '../domain/time';
import { LevelService } from '../level/level.service';
import { ProgramService } from '../program/program.service';
import { TrainingCourseService } from '../training-course/training-course.service';
import { QuickGroupDto } from './dto/quick-group.dto';
import { GroupService } from './group.service';

@Injectable()
export class QuickGroupService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly programs: ProgramService,
    private readonly levels: LevelService,
    private readonly courses: TrainingCourseService,
    private readonly groups: GroupService
  ) {}

  /**
   * Creates a group in one step, creating its program, level and a course on the way when they are
   * given by name. The group then starts with every course of its program and level, and its
   * sessions (counted from the schedule and dates) are split between them by their suggested counts.
   */
  async create(actor: AcademicsActor, dto: QuickGroupDto) {
    if (!actor.organizationId) throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    const { programId, levelId, programName, courseName, levelName, ...groupFields } = dto;
    if (groupFields.estimatedEndDate < groupFields.startDate) {
      throw new BadRequestException(AcademicsErrors.INVALID_GROUP_DATE_RANGE);
    }
    if (!isValidSchedule(groupFields.schedule)) throw new BadRequestException(AcademicsErrors.INVALID_SCHEDULE);
    const totalSessions = countScheduledSessions(groupFields.schedule, groupFields.startDate, groupFields.estimatedEndDate);
    if (totalSessions < 1 || totalSessions > 500) throw new BadRequestException(AcademicsErrors.INVALID_GROUP_SESSION_RANGE);

    const session = await this.connection.startSession();
    try {
      return await session.withTransaction(async () => {
        const program = programId
          ? await this.programs.findOne(actor, programId, session)
          : await this.programs.findOrCreateByName(actor, programName!, session);
        const level = levelId ? await this.levels.findOne(actor, levelId, session) : await this.levels.findOrCreateByName(actor, levelName!, session);
        const programOid = new Types.ObjectId(String(program._id));
        const levelOid = new Types.ObjectId(String(level._id));
        if (courseName) await this.courses.findOrCreateByName(actor, { programId: programOid, levelId: levelOid, name: courseName }, session);
        const group = await this.groups.createDocument(
          actor,
          { ...groupFields, programId: String(programOid), levelId: String(levelOid), minStudents: 1, maxStudents: 1000, totalSessions },
          session
        );
        return { groupId: String(group._id) };
      });
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 11_000 &&
        'keyPattern' in error &&
        error.keyPattern &&
        typeof error.keyPattern === 'object' &&
        'organizationId' in error.keyPattern &&
        'name' in error.keyPattern
      ) {
        throw new ConflictException(AcademicsErrors.PROGRAM_NAME_ALREADY_EXISTS);
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }
}
