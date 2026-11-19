/**
 * Each palette's colours for what CSS cannot reach: the creature's bodies, the lineup and Home's glass
 * (docs/superpowers/specs/2026-11-18-character-palettes-design.md §3, UI Contract "Canvas heat"). Kept apart from
 * palette.ts so the root layout never imports three.js; reads the creature's `Heat` through `creature/body.ts`, which
 * imports three.js only as types.
 */
import { KILN_HEAT, type Heat } from '@/creature/body';
import type { Palette } from './palette';

export const HEAT: Record<Palette, Heat> = {
  kiln: KILN_HEAT,
  clinker: {
    ramp: ['#0f2a5c', '#1846a8', '#2468ec', '#3f8fff', '#5cc8ff', '#e6f6ff'],
    glow: ['#3f8fff', '#2b7fff'],
    spark: '#5cc8ff',
    bounce: '#4c8fff',
    glass: ['#08183a', '#2b7fff', '#5cc8ff', '#e6f6ff'],
  },
  gather: {
    ramp: ['#024243', '#037677', '#02a2a3', '#11c6c6', '#0cd8f2', '#ddfaff'],
    glow: ['#11c6c6', '#08bcbc'],
    spark: '#0cd8f2',
    bounce: '#0cc7c7',
    glass: ['#023939', '#08bcbc', '#0cd8f2', '#ddfaff'],
  },
  bisque: {
    ramp: ['#3a3259', '#6959a3', '#917cdb', '#b09cfe', '#e3a5f9', '#faeffe'],
    glow: ['#b09cfe', '#9c80f8'],
    spark: '#e3a5f9',
    bounce: '#b09ff9',
    glass: ['#332857', '#9c80f8', '#e3a5f9', '#faeffe'],
  },
};
