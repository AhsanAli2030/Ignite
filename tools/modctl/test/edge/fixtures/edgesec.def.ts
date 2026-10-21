import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * edgesec — runtime confirmation of access-string findings that compile
 * cleanly (Tier 1 shows them CLEAN, so only a running app can show the hole):
 *   - Vault.api.delete: ''        → emits @Roles() — does a plain USER get to delete?
 *   - Ledger.expose: 'readonly'   → are write routes still mounted and usable?
 */
export const edgesec: ModuleDef = {
  name: 'edgesec',
  entities: [
    {
      model: 'Vault',
      expose: 'crud',
      audit: true,
      fields: { label: 'string', secret: 'string?', photo: 'image?', scan: 'image' },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: '' },
      ui: { list: ['label', 'photo'], form: ['label', 'secret', 'photo', 'scan'] },
    },
    {
      model: 'Ledger',
      expose: 'readonly',
      audit: true,
      fields: { entry: 'string', amountCents: 'money' },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN|USER', update: 'ADMIN|USER', delete: 'ADMIN|USER' },
      ui: { list: ['entry', 'amountCents'], form: ['entry', 'amountCents'] },
    },
  ],
  nav: {
    section: 'Edge Sec',
    items: [
      { label: 'Vaults', to: 'vault', roles: ['ADMIN', 'USER'] },
      { label: 'Ledger', to: 'ledger', roles: ['ADMIN', 'USER'] },
    ],
  },
  seed: true,
};
