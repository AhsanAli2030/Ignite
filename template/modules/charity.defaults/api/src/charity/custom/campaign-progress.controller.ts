import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CampaignProgressService } from './campaign-progress.service';

/**
 * Campaign totals. Hand-written because the generator's public surface
 * (`ui.public`) lists every row whatever its workflow state, and has no way to
 * attach a figure summed from another entity.
 *
 *   GET /apis/v1/charity/public/campaigns   @Public — running campaigns only
 *   GET /apis/v1/charity/campaign-progress  ADMIN|USER — active + closed
 */
@Controller('charity')
export class CampaignProgressController {
  constructor(private progress: CampaignProgressService) {}

  @Public()
  @Get('public/campaigns')
  publicCampaigns() {
    return this.progress.publicCampaigns();
  }

  @Roles('ADMIN', 'USER')
  @Get('campaign-progress')
  staffProgress() {
    return this.progress.staffProgress();
  }
}
