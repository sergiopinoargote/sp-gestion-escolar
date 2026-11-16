import { Type } from 'class-transformer';
import {
  Allow,
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const QUESTION_KINDS = ['TEXT', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'FILE'] as const;
export type QuestionKindValue = (typeof QUESTION_KINDS)[number];

export const ASSIGNMENT_TYPES = ['HOMEWORK', 'LESSON', 'PROJECT', 'EXAM', 'OTHER'] as const;
// Fecha y hora con zona explícita: "2026-10-20T23:59:00-05:00" o terminada en Z.
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const dateTimeMessage = { message: '$property debe ser fecha y hora ISO 8601 con zona horaria' };
const score = { maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false };

export class RubricCriterionDto {
  @IsString()
  @Length(1, 120)
  criterion: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsNumber(score)
  @Min(0.01)
  @Max(1000)
  maxPoints: number;
}

export class AttachmentDto {
  @IsString()
  @Length(1, 150)
  title: string;

  @IsOptional()
  @IsUUID()
  fileId?: string;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2000)
  url?: string;
}

/** Pregunta de una tarea en línea. Las reglas por tipo se validan en questions.ts. */
export class QuestionDto {
  @IsIn(QUESTION_KINDS)
  kind: QuestionKindValue;

  @IsString()
  @Length(1, 4000)
  prompt: string;

  @IsNumber(score)
  @Min(0.01)
  @Max(1000)
  points: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @Length(1, 500, { each: true })
  options?: string[];

  /** Índice de la opción correcta (opción múltiple) o booleano (verdadero/falso). */
  @Allow()
  correct?: number | boolean;

  @IsOptional()
  @IsUUID()
  resourceId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  pageFrom?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  pageTo?: number;
}

export class AnswerDto {
  @IsUUID()
  questionId: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  text?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  choice?: number;

  @IsOptional()
  @IsBoolean()
  value?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  fileIds?: string[];
}

export class QuestionScoreDto {
  @IsUUID()
  questionId: string;

  @IsNumber(score)
  @Min(0)
  points: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}

export class CreateAssignmentDto {
  @IsUUID()
  periodId: string;

  /** Con categoría y puntaje la tarea cuenta para el promedio; sin ambos, no se califica. */
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsString()
  @Length(1, 150)
  title: string;

  @IsString()
  @Length(1, 10000)
  instructions: string;

  @IsOptional()
  @IsIn(ASSIGNMENT_TYPES)
  type?: (typeof ASSIGNMENT_TYPES)[number];

  @IsOptional()
  @IsNumber(score)
  @Min(0.01)
  @Max(1000)
  maxScore?: number;

  @Matches(DATE_TIME, dateTimeMessage)
  dueAt: string;

  @IsOptional()
  @IsBoolean()
  allowLate?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RubricCriterionDto)
  rubric?: RubricCriterionDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => AttachmentDto)
  attachments?: AttachmentDto[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => QuestionDto)
  questions?: QuestionDto[];
}

export class UpdateAssignmentDto {
  @IsOptional()
  @IsString()
  @Length(1, 150)
  title?: string;

  @IsOptional()
  @IsString()
  @Length(1, 10000)
  instructions?: string;

  @IsOptional()
  @IsIn(ASSIGNMENT_TYPES)
  type?: (typeof ASSIGNMENT_TYPES)[number];

  @IsOptional()
  @Matches(DATE_TIME, dateTimeMessage)
  dueAt?: string;

  @IsOptional()
  @IsBoolean()
  allowLate?: boolean;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsNumber(score)
  @Min(0.01)
  @Max(1000)
  maxScore?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RubricCriterionDto)
  rubric?: RubricCriterionDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => AttachmentDto)
  attachments?: AttachmentDto[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => QuestionDto)
  questions?: QuestionDto[];
}

export class StudentAssignmentsQueryDto {
  @IsOptional()
  @IsIn(['pending', 'submitted', 'graded'])
  status?: 'pending' | 'submitted' | 'graded';
}

export class SaveSubmissionDto {
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  textAnswer?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  fileIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AnswerDto)
  answers?: AnswerDto[];

  /** false guarda un borrador; true entrega al docente. */
  @IsBoolean()
  submit: boolean;
}

export class RubricScoreDto {
  @IsString()
  @Length(1, 120)
  criterion: string;

  @IsNumber(score)
  @Min(0)
  points: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;
}

export class GradeSubmissionDto {
  /** Opcional si se envía rubricScores: entonces es la suma de los criterios. */
  @IsOptional()
  @IsNumber(score)
  @Min(0)
  score?: number;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  feedback?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RubricScoreDto)
  rubricScores?: RubricScoreDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => QuestionScoreDto)
  questionScores?: QuestionScoreDto[];
}

export class ReturnSubmissionDto {
  @IsString()
  @Length(1, 5000)
  feedback: string;
}
