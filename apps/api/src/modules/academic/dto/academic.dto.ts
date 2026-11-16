import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

export class CreateGradeLevelDto {
  @Transform(upper)
  @IsString()
  @Length(1, 30)
  levelCode: string;

  @IsInt()
  @Min(1)
  @Max(15)
  yearNumber: number;

  @IsOptional()
  @Transform(upper)
  @IsString()
  @Length(1, 30)
  track?: string;

  /** Si falta, se construye con la plantilla del perfil de país. */
  @IsOptional()
  @IsString()
  @Length(1, 60)
  name?: string;
}

export class GenerateGradeLevelsDto {
  /** Niveles a generar; si falta, todos los del perfil de país. */
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  levelCodes?: string[];
}

export class CreateSubjectDto {
  @Transform(upper)
  @Matches(/^[A-Z0-9_-]{1,12}$/, { message: 'code admite hasta 12 letras, números, guiones o guiones bajos' })
  code: string;

  @IsString()
  @Length(1, 80)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  area?: string;
}

export class UpdateSubjectDto {
  @IsOptional()
  @IsString()
  @Length(1, 80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  area?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateCourseDto {
  @IsUUID()
  academicYearId: string;

  @IsUUID()
  gradeLevelId: string;

  @Transform(upper)
  @IsString()
  @Length(1, 10)
  section: string;

  @IsOptional()
  @IsUUID()
  tutorId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  capacity?: number;
}

export class ListCoursesQueryDto {
  /** Si falta, se usa el año lectivo marcado como actual. */
  @IsOptional()
  @IsUUID()
  academicYearId?: string;
}

export class CourseSubjectItemDto {
  @IsUUID()
  subjectId: string;

  @IsUUID()
  teacherId: string;

  @IsInt()
  @Min(1)
  @Max(40)
  weeklyHours: number;
}

export class SetCourseSubjectsDto {
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => CourseSubjectItemDto)
  items: CourseSubjectItemDto[];
}

export class EnrollStudentsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  studentIds: string[];
}
