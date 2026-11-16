import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { DATE_ONLY, DATE_ONLY_MESSAGE } from '../../../common/dates';
import { PaginationQueryDto } from '../../../common/pagination';

/** Roles que un director puede asignar. SUPER_ADMIN queda fuera a propósito. */
export const ASSIGNABLE_ROLES = ['DIRECTOR', 'TEACHER', 'STUDENT', 'GUARDIAN'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export class GuardianInputDto {
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @Length(1, 80)
  firstName: string;

  @IsString()
  @Length(1, 80)
  lastName: string;

  @IsString()
  @Length(1, 40)
  relationship: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @IsOptional()
  @IsBoolean()
  canJustify?: boolean;
}

export class StudentInputDto {
  @IsOptional()
  @Matches(DATE_ONLY, DATE_ONLY_MESSAGE)
  birthDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  studentCode?: string;
}

export class CreateUserDto {
  @IsIn(ASSIGNABLE_ROLES)
  role: AssignableRole;

  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @Length(1, 80)
  firstName: string;

  @IsString()
  @Length(1, 80)
  lastName: string;

  @IsOptional()
  @IsString()
  @Length(1, 30)
  nationalId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  /** Contraseña inicial. Sin ella la cuenta queda INVITED y no puede iniciar sesión. */
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(200)
  password?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => StudentInputDto)
  student?: StudentInputDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => GuardianInputDto)
  guardians?: GuardianInputDto[];
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @Length(1, 80)
  firstName?: string;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  lastName?: string;

  @IsOptional()
  @IsString()
  @Length(1, 30)
  nationalId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status?: 'ACTIVE' | 'SUSPENDED';

  /** Nueva contraseña. Activa una cuenta invitada y cierra las sesiones abiertas. */
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(200)
  password?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => StudentInputDto)
  student?: StudentInputDto;
}

export class ListUsersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(ASSIGNABLE_ROLES)
  role?: AssignableRole;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;
}

export class SetGuardiansDto {
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => GuardianInputDto)
  guardians: GuardianInputDto[];
}
