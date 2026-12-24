import { IsDateString, IsMongoId, IsOptional, IsString, MaxLength } from 'class-validator';

export class ListSupervisorVisitsPayload {
  @IsOptional()
  @IsMongoId()
  supervisorId?: string;

  @IsOptional()
  @IsMongoId()
  groupId?: string;

  /** Inclusive lower bound on the visit's first join. */
  @IsOptional()
  @IsDateString()
  from?: string;

  /** Exclusive upper bound on the visit's first join. */
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class AddSupervisorVisitPayload {
  @IsMongoId()
  sessionId!: string;

  @IsMongoId()
  userId!: string;

  @IsDateString()
  joinedAt!: string;

  @IsDateString()
  leftAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class EditSupervisorVisitPayload {
  @IsMongoId()
  id!: string;

  @IsDateString()
  joinedAt!: string;

  @IsDateString()
  leftAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
