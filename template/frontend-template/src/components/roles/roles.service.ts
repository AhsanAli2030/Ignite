/**
 * Roles Service
 */

import { BaseCrudService } from '@/lib/services';
import { Role, RolePayload, RoleFilters, RoleStats } from './role.types';

class RolesService extends BaseCrudService<Role, RolePayload, Partial<RolePayload>, RoleFilters> {
    constructor() {
        super('/roles');
    }

    async getStats(): Promise<RoleStats> {
        return this.findAll().then((res) => ({
            total: res.pagination.total,
            active: res.data.filter((r) => r.isActive).length,
            inactive: res.data.filter((r) => !r.isActive).length,
        }));
    }
}

export const rolesService = new RolesService();
