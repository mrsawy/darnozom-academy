import { PickType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import { IsArray, IsEnum, IsMongoId, IsObject, IsOptional, Matches, MinLength, ValidateNested } from 'class-validator';
import { Country, Roles } from '@darnozom/shared-types';
import { CreateUserDto } from '@darnozom/shared-types/dto';
import { PutAvailabilityDto } from 'src/academics/teacher-availability/dto/teacher-availability.dto';

export class CsvUserDto extends PickType(CreateUserDto, [
  'firstName',
  'lastName',
  'username',
  'email',
  'phone',
  'status',
  'preferences',
  'profile',
  'preferredCurrency',
  'categoriesIds',
  'ageRangesIds',
] as const) {
  @IsEnum(Roles)
  roleName!: Roles;

  @MinLength(8)
  @Matches(/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/s)
  password!: string;

  @IsEnum(Country)
  country!: Country;

  @IsOptional()
  @IsMongoId()
  parentUserId?: CreateUserDto['parentUserId'];

  @IsOptional()
  @IsArray()
  @IsMongoId({ each: true })
  childUsersIds?: CreateUserDto['childUsersIds'];
}

export class ImportUserCsvRowDto {
  @IsObject()
  @ValidateNested()
  @Type(() => CsvUserDto)
  user!: CsvUserDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => PutAvailabilityDto)
  availability?: PutAvailabilityDto;
}

export class ExportUsersCsvDto {
  @IsOptional()
  @IsMongoId()
  cursor?: string;
}

export interface UserCsvExportPage {
  rows: Record<string, unknown>[];
  nextCursor: string | null;
}
