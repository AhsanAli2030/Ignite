/** Site brief patches: the same path rules as ../patch.ts, validated against the site Brief. */
import { walkPatch, type BriefPatch } from '../patch';
import { siteBriefSchema, type SiteBrief } from './brief';

export const applySitePatch = (brief: SiteBrief, patch: BriefPatch): SiteBrief => siteBriefSchema.parse(walkPatch(brief, patch));
