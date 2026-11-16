import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';

const DATE_ONLY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const dateMessage = { message: '$property debe tener el formato AAAA-MM-DD' };

export class PeriodDatesDto {
  @IsInt()
  @Min(1)
  order: number;

  @Matches(DATE_ONLY, dateMessage)
  startDate: string;

  @Matches(DATE_ONLY, dateMessage)
  endDate: string;
}

export class CreateAcademicYearDto {
  @IsString()
  @Length(1, 40)
  name: string;

  /** Clave de un esquema del perfil de país; si falta, se usa el predeterminado. */
  @IsOptional()
  @IsString()
  periodScheme?: string;

  @Matches(DATE_ONLY, dateMessage)
  startDate: string;

  @Matches(DATE_ONLY, dateMessage)
  endDate: string;

  /** Fechas de cada periodo; si faltan, el servidor reparte el año. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => PeriodDatesDto)
  periods?: PeriodDatesDto[];

  @IsOptional()
  @IsBoolean()
  isCurrent?: boolean;
}
