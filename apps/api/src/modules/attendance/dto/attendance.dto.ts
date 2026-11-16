import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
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
import { DATE_ONLY, DATE_ONLY_MESSAGE } from '../../../common/dates';
import { PaginationQueryDto } from '../../../common/pagination';

export const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'EARLY_EXIT', 'JUSTIFIED'] as const;
export type AttendanceStatusInput = (typeof ATTENDANCE_STATUSES)[number];

export class SignLessonDto {
  @Matches(DATE_ONLY, DATE_ONLY_MESSAGE)
  date: string;

  @IsInt()
  @Min(1)
  @Max(12)
  hourIndex: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  topic?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  homeworkNote?: string;
}

export class AttendanceRecordDto {
  @IsUUID()
  enrollmentId: string;

  @IsIn(ATTENDANCE_STATUSES)
  status: AttendanceStatusInput;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(600)
  minutesLate?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class BulkAttendanceDto {
  @IsUUID()
  courseId: string;

  @Matches(DATE_ONLY, DATE_ONLY_MESSAGE)
  date: string;

  /** Obligatorio cuando el país registra por hora de clase; prohibido si registra por día. */
  @IsOptional()
  @IsUUID()
  lessonSessionId?: string;

  /** Solo las excepciones: quien no aparezca queda como PRESENT. */
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => AttendanceRecordDto)
  records: AttendanceRecordDto[];
}

export class SheetQueryDto {
  @Matches(DATE_ONLY, DATE_ONLY_MESSAGE)
  date: string;

  @IsOptional()
  @IsUUID()
  lessonSessionId?: string;
}

export class DateRangeQueryDto {
  @IsOptional()
  @Matches(DATE_ONLY, DATE_ONLY_MESSAGE)
  from?: string;

  @IsOptional()
  @Matches(DATE_ONLY, DATE_ONLY_MESSAGE)
  to?: string;
}

export class CreateJustificationDto {
  @Matches(DATE_ONLY, DATE_ONLY_MESSAGE)
  fromDate: string;

  @Matches(DATE_ONLY, DATE_ONLY_MESSAGE)
  toDate: string;

  @IsString()
  @Length(3, 1000)
  reason: string;

  @IsOptional()
  @IsUUID()
  attachmentId?: string;
}

export class ListJustificationsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['PENDING', 'APPROVED', 'REJECTED'])
  status?: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export class ReviewJustificationDto {
  @IsIn(['APPROVED', 'REJECTED'])
  status: 'APPROVED' | 'REJECTED';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reviewNote?: string;
}
