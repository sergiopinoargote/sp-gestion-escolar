import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { DATE_ONLY, DATE_ONLY_MESSAGE } from '../../../common/dates';

const score = { maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false };
const notNull = (_: unknown, value: unknown) => value !== null;

export class CreateGradeItemDto {
  @IsUUID()
  periodId: string;

  @IsUUID()
  categoryId: string;

  @IsString()
  @Length(1, 150)
  title: string;

  @IsNumber(score)
  @Min(0.01)
  @Max(1000)
  maxScore: number;

  /** Peso de la columna dentro de su categoría (por defecto 1). */
  @IsOptional()
  @IsNumber(score)
  @Min(0.01)
  @Max(100)
  weight?: number;

  @Matches(DATE_ONLY, DATE_ONLY_MESSAGE)
  date: string;
}

export class UpdateGradeItemDto {
  @IsOptional()
  @IsString()
  @Length(1, 150)
  title?: string;

  @IsOptional()
  @IsNumber(score)
  @Min(0.01)
  @Max(100)
  weight?: number;

  @IsOptional()
  @Matches(DATE_ONLY, DATE_ONLY_MESSAGE)
  date?: string;
}

export class GradeEntryDto {
  @IsUUID()
  enrollmentId: string;

  /** null deja la nota pendiente. */
  @IsOptional()
  @ValidateIf(notNull)
  @IsNumber(score)
  @Min(0)
  score?: number | null;

  /** Exonerado: la columna no cuenta en su promedio. */
  @IsOptional()
  @IsBoolean()
  isExempt?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;
}

export class BulkGradesDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => GradeEntryDto)
  grades: GradeEntryDto[];
}

export class GradebookQueryDto {
  @IsUUID()
  periodId: string;
}

export class OverrideDto {
  /** null quita la nota propuesta y vuelve a la calculada. */
  @ValidateIf(notNull)
  @IsNumber(score)
  score: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class SupplementaryDto {
  /** null borra la nota del examen de recuperación. */
  @ValidateIf(notNull)
  @IsNumber(score)
  @Min(0)
  score: number | null;
}

export class ReportQueryDto {
  @IsOptional()
  @IsUUID()
  academicYearId?: string;
}

export class ConductItemDto {
  @IsUUID()
  enrollmentId: string;

  @IsOptional()
  @IsNumber(score)
  score?: number;

  @IsOptional()
  @IsString()
  @Length(1, 20)
  qualitativeCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;
}

export class ConductDto {
  @IsUUID()
  periodId: string;

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ConductItemDto)
  items: ConductItemDto[];
}
