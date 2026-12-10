import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { AcademicsErrors, UserErrors } from '@darnozom/shared-types';
import { Connection } from 'mongoose';
import { AcademicsActor } from '../common/actor';
import { countScheduledSessions } from '../domain/session-generation';
import { isValidSchedule } from '../domain/time';
import { LevelService } from '../level/level.service';
import { ProgramService } from '../program/program.service';
import { QuickGroupDto } from './dto/quick-group.dto';
import { GroupService } from './group.service';

@Injectable()
export class QuickGroupService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly programs: ProgramService,
    private readonly levels: LevelService,
    private readonly groups: GroupService
  ) {}

  async create(actor: AcademicsActor, dto: QuickGroupDto) {
    if (!actor.organizationId) throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    const { programId, levelId, programName, courseName, levelName, ...groupFields } = dto;
    if (levelId && !programId) throw new BadRequestException(AcademicsErrors.LEVEL_NOT_IN_PROGRAM);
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
          : await this.programs.create(actor, { name: programName! }, session);
        let selectedLevelId = levelId;
        if (selectedLevelId) {
          const level = await this.levels.findOne(actor, selectedLevelId, session);
          await this.programs.assertCourseInProgram(actor, program._id, level.courseId, session);
        } else {
          const course = await this.programs.createCourse(actor, courseName!, { programId: program._id, session });
          const level = await this.levels.create(actor, { courseId: String(course._id), name: levelName!, order: 1 }, session);
          selectedLevelId = String(level._id);
        }
        const group = await this.groups.createDocument(
          actor,
          { ...groupFields, levelId: selectedLevelId, minStudents: 1, maxStudents: 1000, totalSessions },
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
