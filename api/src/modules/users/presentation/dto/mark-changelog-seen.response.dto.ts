import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { MarkChangelogSeenOutput } from '@/modules/users/application/use-cases/mark-changelog-seen/mark-changelog-seen.dto';
import { ApiProperty } from '@nestjs/swagger';

export class MarkChangelogSeenResponseDto {
  @ApiProperty({ example: RESPONSE_OBJECT_TYPES.USER_CHANGELOG_SEEN })
  object!: typeof RESPONSE_OBJECT_TYPES.USER_CHANGELOG_SEEN;

  @ApiProperty({
    description: 'Instante UTC da última visualização do changelog confirmada pelo usuário',
    format: 'date-time',
    example: '2026-12-01T18:05:00.000Z',
  })
  lastChangelogSeenAt!: Date;

  static fromOutput(output: MarkChangelogSeenOutput): MarkChangelogSeenResponseDto {
    const dto = new MarkChangelogSeenResponseDto();
    dto.object = RESPONSE_OBJECT_TYPES.USER_CHANGELOG_SEEN;
    dto.lastChangelogSeenAt = output.lastChangelogSeenAt;
    return dto;
  }
}
