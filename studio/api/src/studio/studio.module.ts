import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AssetsService } from './assets.service';
import { FirstReadController } from './first-read.controller';
import { InterviewRuns } from './interview-runs';
import { InterviewService } from './interview.service';
import { JobsController } from './jobs/jobs.controller';
import { JobsService } from './jobs/jobs.service';
import { WorkerService } from './jobs/worker.service';
import { PreviewService } from './preview.service';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { SettingsService } from './settings.service';
import { SiteInterviewService } from './site/site-interview.service';
import { SiteWorker } from './site/site-worker';
import { SiteService } from './site/site.service';
import { SpecService } from './spec.service';
import { UsageService } from './usage.service';

/** STUDIO: projects, the interview, briefs, builds (the worker), specs and previews. */
@Module({
  controllers: [ProjectsController, JobsController, AdminController, FirstReadController],
  providers: [InterviewRuns, SettingsService, PreviewService, ProjectsService, InterviewService, JobsService, WorkerService, SpecService, UsageService, SiteService, SiteInterviewService, SiteWorker, AssetsService],
})
export class StudioModule {}
