import { Type } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, Length, MaxLength, MinLength, ValidateNested } from 'class-validator';

export class DirectorInputDto {
  @IsString()
  @Length(1, 80)
  firstName: string;

  @IsString()
  @Length(1, 80)
  lastName: string;

  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @MinLength(10)
  @MaxLength(200)
  password: string;
}

export class CreateInstitutionDto {
  @IsString()
  @Length(2, 150)
  name: string;

  @IsIn(['EC', 'IT'])
  countryCode: 'EC' | 'IT';

  @IsOptional()
  @IsString()
  @MaxLength(40)
  officialCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @ValidateNested()
  @Type(() => DirectorInputDto)
  director: DirectorInputDto;
}
