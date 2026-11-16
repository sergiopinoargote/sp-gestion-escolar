import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const LIBRARY_KINDS = ['STUDENT_TEXT', 'TEACHER_GUIDE'] as const;
export type LibraryKindValue = (typeof LIBRARY_KINDS)[number];

export class LibraryUnitDto {
  @IsInt()
  @Min(1)
  @Max(99)
  number: number;

  @IsString()
  @Length(1, 200)
  title: string;

  @IsInt()
  @Min(1)
  startPage: number;

  @IsInt()
  @Min(1)
  endPage: number;
}

export class CreateLibraryResourceDto {
  @IsIn(LIBRARY_KINDS)
  kind: LibraryKindValue;

  @IsString()
  @Length(1, 200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  publisher?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  edition?: string;

  @IsOptional()
  @IsUUID()
  gradeLevelId?: string;

  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @IsOptional()
  @IsUUID()
  courseSubjectId?: string;

  @IsUUID()
  fileId: string;

  /** La institución declara que tiene derecho a usar este material. */
  @IsBoolean()
  rightsConfirmed: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5000)
  pageCount?: number;

  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => LibraryUnitDto)
  units: LibraryUnitDto[];
}

/** Alcance y archivo no cambian: para eso se sube un recurso nuevo. */
export class UpdateLibraryResourceDto {
  @IsOptional()
  @IsIn(LIBRARY_KINDS)
  kind?: LibraryKindValue;

  @IsOptional()
  @IsString()
  @Length(1, 200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  publisher?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  edition?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5000)
  pageCount?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => LibraryUnitDto)
  units?: LibraryUnitDto[];
}

export class LibraryQueryDto {
  @IsOptional()
  @IsIn(LIBRARY_KINDS)
  kind?: LibraryKindValue;

  @IsOptional()
  @IsUUID()
  gradeLevelId?: string;

  @IsOptional()
  @IsUUID()
  subjectId?: string;
}
