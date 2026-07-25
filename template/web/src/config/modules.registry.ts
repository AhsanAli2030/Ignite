/**
 * Module registry — the chassis's nav/header "pin board." The AppShell renders
 * `moduleNav` (sidebar sections) and `headerActions` (header widgets) from here.
 *
 * In THIS template (the catalog) it exposes the full showcase nav. When the
 * chassis skeleton is copied into `apps/`, this file is replaced by a minimal
 * one that installed modules append to (see `template/modules/chassis.md`).
 */
import type { ComponentType } from 'react';
import { menuConfig } from './menu.config';
import type { NavSection } from './nav.types';

export const moduleNav: NavSection[] = menuConfig.sections;
export const headerActions: ComponentType[] = [];
