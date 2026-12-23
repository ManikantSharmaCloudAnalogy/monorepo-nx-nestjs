import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreatePosterQuestionDto {
  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  question!: string;
}

export class UpdatePosterQuestionDto {
  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  question!: string;
}

export class CreatePosterQuestionAnswerDto {
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  text!: string;
}

export class UpdatePosterQuestionVisibilityDto {
  @IsBoolean()
  isVisible!: boolean;
}
