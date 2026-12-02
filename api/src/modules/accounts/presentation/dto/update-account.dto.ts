import { IsOptionalButNotNull } from '@/common/decorators/is-optional-but-not-null.decorator';
import { ACCOUNT_NAME_MAX_LENGTH, ACCOUNT_NAME_MIN_LENGTH } from '@/common/models/constants';
import { AccountType } from '@/common/models/enums';
import { ApiExtraModels, ApiProperty, ApiPropertyOptional, getSchemaPath } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsNotEmpty, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { parseBooleanTransformValue } from '@/common/utils/parse-boolean-query-param';
import {
  AccountTemplateInputDto,
  CustomAccountTemplateInputDto,
  InstitutionalAccountTemplateInputDto,
} from '@/modules/accounts/presentation/dto/account-template-input.dto';

@ApiExtraModels(InstitutionalAccountTemplateInputDto, CustomAccountTemplateInputDto)
export class UpdateAccountDto {
  @ApiPropertyOptional({
    description: 'Identidade visual da conta (institucional ou customizada).',
    oneOf: [
      { $ref: getSchemaPath(InstitutionalAccountTemplateInputDto) },
      { $ref: getSchemaPath(CustomAccountTemplateInputDto) },
    ],
    discriminator: {
      propertyName: 'type',
      mapping: {
        institutional: getSchemaPath(InstitutionalAccountTemplateInputDto),
        custom: getSchemaPath(CustomAccountTemplateInputDto),
      },
    },
  })
  @IsOptionalButNotNull()
  @ValidateNested()
  @Type(() => AccountTemplateInputDto, {
    discriminator: {
      property: 'type',
      subTypes: [
        { value: InstitutionalAccountTemplateInputDto, name: 'institutional' },
        { value: CustomAccountTemplateInputDto, name: 'custom' },
      ],
    },
    keepDiscriminatorProperty: true,
  })
  template?: InstitutionalAccountTemplateInputDto | CustomAccountTemplateInputDto;

  @ApiProperty({ example: 'Conta principal' })
  @IsOptionalButNotNull()
  @IsString()
  @IsNotEmpty()
  @MinLength(ACCOUNT_NAME_MIN_LENGTH)
  @MaxLength(ACCOUNT_NAME_MAX_LENGTH)
  name?: string;

  @ApiProperty({ enum: AccountType, example: AccountType.BANK })
  @IsOptionalButNotNull()
  @IsEnum(AccountType)
  type?: AccountType;

  @ApiPropertyOptional({ example: false, default: false })
  @IsOptionalButNotNull()
  @Transform(parseBooleanTransformValue)
  @IsBoolean()
  includeInTotal?: boolean;
}
