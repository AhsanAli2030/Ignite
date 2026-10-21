import { Module } from '@nestjs/common';
import { CampaignProgressController } from './campaign-progress.controller';
import { CampaignProgressService } from './campaign-progress.service';

/**
 * [owned] Bespoke API code for the "charity" module. The generator
 * NEVER writes into custom/ — this file is scaffolded once and is yours.
 *
 * CharityModule imports this unconditionally, so anything registered here is
 * wired from the first line. It carries the one thing the def cannot express:
 * campaign totals summed live from RECEIVED donations, served to staff and —
 * narrowed to running campaigns and public columns — to the public page.
 */
@Module({
  controllers: [CampaignProgressController],
  providers: [CampaignProgressService],
})
export class CharityCustomModule {}
