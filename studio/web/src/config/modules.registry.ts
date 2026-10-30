/**
 * Module registry. STUDIO draws its own top bar (components/studio/shell), so the chassis
 * sidebar sections stay empty; kept so chassis components that read it still compile.
 */
import type { ComponentType } from 'react';
import type { NavSection } from './nav.types';

export const moduleNav: NavSection[] = [];
export const headerActions: ComponentType[] = [];
