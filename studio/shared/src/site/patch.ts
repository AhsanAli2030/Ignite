/** Site brief patches: the same path rules as ../patch.ts, validated against the site Brief. */
import { settledQuestions, walkPatch, type BriefPatch } from '../patch';
import { siteBriefSchema, type SiteBrief } from './brief';

export const applySitePatch = (brief: SiteBrief, patch: BriefPatch): SiteBrief => settledQuestions(brief, siteBriefSchema.parse(walkPatch(brief, patch)), patch);
