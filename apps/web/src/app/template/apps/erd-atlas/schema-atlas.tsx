'use client';
// @ts-nocheck — self-contained provided design (Schema Atlas); untyped by design.

import React, {
  useState,
  useMemo,
  useRef,
  useEffect,
  useCallback,
} from "react";
import {
  Search,
  Maximize2,
  ZoomIn,
  ZoomOut,
  Crosshair,
  RotateCcw,
  X,
  Key,
  Link2,
  Database,
  Layers,
  PanelLeftClose,
  PanelLeft,
  Map as MapIcon,
  Pin,
} from "lucide-react";

/* ═══════════════════════════════════════════════════════════════════
   DESIGN TOKENS
   ═══════════════════════════════════════════════════════════════════ */
const C = {
  bg: "#04060C",
  surface: "#0B1220",
  surfaceHi: "#111C31",
  border: "#1E293B",
  borderHi: "#2C3E5A",
  teal: "#2DD4BF",
  sky: "#38BDF8",
  indigo: "#6366F1",
  text: "#E2E8F0",
  muted: "#64748B",
  dim: "#334155",
};
const MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";
const UI = "'Figtree', ui-sans-serif, system-ui, sans-serif";
const DISPLAY = "'Syne', 'Figtree', ui-sans-serif, sans-serif";

/* ═══════════════════════════════════════════════════════════════════
   SCHEMA DOCUMENT  (shape matches the PRD data contract)
   ═══════════════════════════════════════════════════════════════════ */
const MODULES = [
  { id: "identity", name: "Identity & Access", color: "#6366F1" },
  { id: "patients", name: "Patients", color: "#2DD4BF" },
  { id: "devices", name: "Devices", color: "#38BDF8" },
  { id: "vitals", name: "Vitals & Alerts", color: "#F59E0B" },
  { id: "billing", name: "Billing", color: "#F472B6" },
  { id: "docs", name: "Documentation", color: "#A78BFA" },
];

// spec: "name:TYPE:flags"   flags ∈ pk | u | n | fk=module.table
const RAW_TABLES = [
  [
    "identity",
    "user_account",
    "Login identity for staff and clinicians",
    [
      "id:BIGINT:pk",
      "email:VARCHAR(160):u",
      "password_hash:VARCHAR(255)",
      "provider_id:BIGINT:fk=patients.provider,n",
      "status:VARCHAR(24)",
      "last_login_at:TIMESTAMP:n",
      "created_at:TIMESTAMP",
    ],
  ],
  [
    "identity",
    "role",
    "Named bundle of permissions",
    [
      "id:BIGINT:pk",
      "code:VARCHAR(48):u",
      "name:VARCHAR(96)",
      "description:VARCHAR(255):n",
    ],
  ],
  [
    "identity",
    "permission",
    "Atomic resource + action grant",
    [
      "id:BIGINT:pk",
      "code:VARCHAR(64):u",
      "resource:VARCHAR(48)",
      "action:VARCHAR(24)",
    ],
  ],
  [
    "identity",
    "role_permission",
    "",
    [
      "id:BIGINT:pk",
      "role_id:BIGINT:fk=identity.role",
      "permission_id:BIGINT:fk=identity.permission",
    ],
  ],
  [
    "identity",
    "user_role",
    "",
    [
      "id:BIGINT:pk",
      "user_id:BIGINT:fk=identity.user_account",
      "role_id:BIGINT:fk=identity.role",
      "granted_at:TIMESTAMP",
    ],
  ],
  [
    "identity",
    "audit_log",
    "Append-only access trail",
    [
      "id:BIGINT:pk",
      "user_id:BIGINT:fk=identity.user_account,n",
      "entity:VARCHAR(64)",
      "entity_id:BIGINT",
      "action:VARCHAR(32)",
      "payload:JSON:n",
      "created_at:TIMESTAMP",
    ],
  ],

  [
    "patients",
    "organization",
    "Tenant / practice",
    [
      "id:BIGINT:pk",
      "name:VARCHAR(160)",
      "npi:VARCHAR(16):u,n",
      "timezone:VARCHAR(48)",
      "created_at:TIMESTAMP",
    ],
  ],
  [
    "patients",
    "provider",
    "Treating clinician",
    [
      "id:BIGINT:pk",
      "org_id:BIGINT:fk=patients.organization",
      "npi:VARCHAR(16):u",
      "first_name:VARCHAR(80)",
      "last_name:VARCHAR(80)",
      "specialty:VARCHAR(96):n",
    ],
  ],
  [
    "patients",
    "patient",
    "Master patient record",
    [
      "id:BIGINT:pk",
      "org_id:BIGINT:fk=patients.organization",
      "mrn:VARCHAR(64):u",
      "first_name:VARCHAR(80)",
      "last_name:VARCHAR(80)",
      "dob:DATE",
      "sex:CHAR(1)",
      "status:VARCHAR(24)",
      "created_at:TIMESTAMP",
    ],
  ],
  [
    "patients",
    "patient_address",
    "",
    [
      "id:BIGINT:pk",
      "patient_id:BIGINT:fk=patients.patient",
      "line1:VARCHAR(160)",
      "line2:VARCHAR(160):n",
      "city:VARCHAR(80)",
      "state:CHAR(2)",
      "postal_code:VARCHAR(12)",
      "is_primary:TINYINT",
    ],
  ],
  [
    "patients",
    "patient_contact",
    "",
    [
      "id:BIGINT:pk",
      "patient_id:BIGINT:fk=patients.patient",
      "kind:VARCHAR(24)",
      "value:VARCHAR(160)",
      "verified_at:TIMESTAMP:n",
    ],
  ],
  [
    "patients",
    "patient_consent",
    "Enrollment and data-sharing consent",
    [
      "id:BIGINT:pk",
      "patient_id:BIGINT:fk=patients.patient",
      "consent_type:VARCHAR(48)",
      "signed_at:TIMESTAMP",
      "revoked_at:TIMESTAMP:n",
      "document_url:VARCHAR(255):n",
    ],
  ],
  [
    "patients",
    "care_team",
    "",
    [
      "id:BIGINT:pk",
      "patient_id:BIGINT:fk=patients.patient",
      "name:VARCHAR(96)",
      "active:TINYINT",
    ],
  ],
  [
    "patients",
    "care_team_member",
    "",
    [
      "id:BIGINT:pk",
      "care_team_id:BIGINT:fk=patients.care_team",
      "provider_id:BIGINT:fk=patients.provider",
      "role:VARCHAR(48)",
    ],
  ],

  [
    "devices",
    "device_model",
    "Approved hardware catalogue",
    [
      "id:BIGINT:pk",
      "manufacturer:VARCHAR(96)",
      "model_code:VARCHAR(48):u",
      "modality:VARCHAR(32)",
      "firmware_baseline:VARCHAR(32):n",
    ],
  ],
  [
    "devices",
    "device",
    "Physical unit in the field",
    [
      "id:BIGINT:pk",
      "model_id:BIGINT:fk=devices.device_model",
      "serial_number:VARCHAR(64):u",
      "status:VARCHAR(24)",
      "last_seen_at:TIMESTAMP:n",
    ],
  ],
  [
    "devices",
    "device_assignment",
    "Device ↔ patient over time",
    [
      "id:BIGINT:pk",
      "device_id:BIGINT:fk=devices.device",
      "patient_id:BIGINT:fk=patients.patient",
      "assigned_at:TIMESTAMP",
      "returned_at:TIMESTAMP:n",
    ],
  ],
  [
    "devices",
    "device_telemetry_batch",
    "Raw upload envelope",
    [
      "id:BIGINT:pk",
      "device_id:BIGINT:fk=devices.device",
      "received_at:TIMESTAMP",
      "payload_hash:CHAR(64)",
      "reading_count:INT",
    ],
  ],
  [
    "devices",
    "device_alert",
    "Hardware-level fault",
    [
      "id:BIGINT:pk",
      "device_id:BIGINT:fk=devices.device",
      "code:VARCHAR(32)",
      "severity:VARCHAR(16)",
      "raised_at:TIMESTAMP",
      "cleared_at:TIMESTAMP:n",
    ],
  ],

  [
    "vitals",
    "vital_type",
    "LOINC-mapped measurement kind",
    [
      "id:BIGINT:pk",
      "code:VARCHAR(32):u",
      "display:VARCHAR(96)",
      "unit:VARCHAR(24)",
      "loinc_code:VARCHAR(16):n",
    ],
  ],
  [
    "vitals",
    "vital_reading",
    "Single measurement",
    [
      "id:BIGINT:pk",
      "patient_id:BIGINT:fk=patients.patient",
      "vital_type_id:BIGINT:fk=vitals.vital_type",
      "batch_id:BIGINT:fk=devices.device_telemetry_batch,n",
      "value:DECIMAL(10,2)",
      "measured_at:TIMESTAMP",
      "source:VARCHAR(24)",
    ],
  ],
  [
    "vitals",
    "reading_flag",
    "",
    [
      "id:BIGINT:pk",
      "reading_id:BIGINT:fk=vitals.vital_reading",
      "flag:VARCHAR(32)",
      "note:VARCHAR(255):n",
    ],
  ],
  [
    "vitals",
    "threshold_rule",
    "Per-org escalation threshold",
    [
      "id:BIGINT:pk",
      "org_id:BIGINT:fk=patients.organization",
      "vital_type_id:BIGINT:fk=vitals.vital_type",
      "min_value:DECIMAL(10,2):n",
      "max_value:DECIMAL(10,2):n",
      "severity:VARCHAR(16)",
    ],
  ],
  [
    "vitals",
    "alert",
    "Clinical alert raised by a rule",
    [
      "id:BIGINT:pk",
      "patient_id:BIGINT:fk=patients.patient",
      "rule_id:BIGINT:fk=vitals.threshold_rule",
      "reading_id:BIGINT:fk=vitals.vital_reading,n",
      "status:VARCHAR(24)",
      "raised_at:TIMESTAMP",
      "resolved_at:TIMESTAMP:n",
    ],
  ],
  [
    "vitals",
    "alert_action",
    "",
    [
      "id:BIGINT:pk",
      "alert_id:BIGINT:fk=vitals.alert",
      "actor_id:BIGINT:fk=identity.user_account",
      "action:VARCHAR(32)",
      "note:VARCHAR(255):n",
      "created_at:TIMESTAMP",
    ],
  ],

  [
    "billing",
    "payer",
    "",
    [
      "id:BIGINT:pk",
      "name:VARCHAR(160)",
      "payer_id_code:VARCHAR(24):u",
      "clearinghouse:VARCHAR(48):n",
    ],
  ],
  [
    "billing",
    "coverage",
    "Eligibility from 270/271",
    [
      "id:BIGINT:pk",
      "patient_id:BIGINT:fk=patients.patient",
      "payer_id:BIGINT:fk=billing.payer",
      "member_id:VARCHAR(64)",
      "effective_from:DATE",
      "effective_to:DATE:n",
    ],
  ],
  [
    "billing",
    "cpt_code",
    "",
    [
      "id:BIGINT:pk",
      "code:VARCHAR(8):u",
      "description:VARCHAR(255)",
      "unit_minutes:INT:n",
    ],
  ],
  [
    "billing",
    "encounter_billing",
    "Monitored-minutes accumulator",
    [
      "id:BIGINT:pk",
      "patient_id:BIGINT:fk=patients.patient",
      "provider_id:BIGINT:fk=patients.provider",
      "period_start:DATE",
      "period_end:DATE",
      "monitored_minutes:INT",
      "status:VARCHAR(24)",
    ],
  ],
  [
    "billing",
    "claim",
    "837 submission",
    [
      "id:BIGINT:pk",
      "encounter_billing_id:BIGINT:fk=billing.encounter_billing",
      "coverage_id:BIGINT:fk=billing.coverage",
      "control_number:VARCHAR(32):u",
      "submitted_at:TIMESTAMP:n",
      "total_amount:DECIMAL(10,2)",
    ],
  ],
  [
    "billing",
    "claim_line",
    "",
    [
      "id:BIGINT:pk",
      "claim_id:BIGINT:fk=billing.claim",
      "cpt_code_id:BIGINT:fk=billing.cpt_code",
      "units:INT",
      "charge_amount:DECIMAL(10,2)",
    ],
  ],
  [
    "billing",
    "remittance",
    "835 posting",
    [
      "id:BIGINT:pk",
      "claim_id:BIGINT:fk=billing.claim",
      "paid_amount:DECIMAL(10,2)",
      "adjustment_amount:DECIMAL(10,2)",
      "remit_date:DATE",
      "denial_code:VARCHAR(16):n",
    ],
  ],

  [
    "docs",
    "note_template",
    "",
    [
      "id:BIGINT:pk",
      "org_id:BIGINT:fk=patients.organization",
      "name:VARCHAR(120)",
      "specialty:VARCHAR(96):n",
      "body_schema:JSON",
    ],
  ],
  [
    "docs",
    "transcription_job",
    "Audio in, transcript out",
    [
      "id:BIGINT:pk",
      "patient_id:BIGINT:fk=patients.patient",
      "provider_id:BIGINT:fk=patients.provider",
      "audio_url:VARCHAR(255)",
      "status:VARCHAR(24)",
      "duration_seconds:INT",
      "created_at:TIMESTAMP",
    ],
  ],
  [
    "docs",
    "soap_draft",
    "Model-generated SOAP structure",
    [
      "id:BIGINT:pk",
      "job_id:BIGINT:fk=docs.transcription_job,u",
      "model_version:VARCHAR(48)",
      "confidence:DECIMAL(4,3)",
      "generated_at:TIMESTAMP",
    ],
  ],
  [
    "docs",
    "note",
    "Clinical note of record",
    [
      "id:BIGINT:pk",
      "patient_id:BIGINT:fk=patients.patient",
      "provider_id:BIGINT:fk=patients.provider",
      "template_id:BIGINT:fk=docs.note_template,n",
      "draft_id:BIGINT:fk=docs.soap_draft,n",
      "status:VARCHAR(24)",
      "created_at:TIMESTAMP",
    ],
  ],
  [
    "docs",
    "note_section",
    "",
    [
      "id:BIGINT:pk",
      "note_id:BIGINT:fk=docs.note",
      "section:VARCHAR(24)",
      "content:TEXT",
      "sequence:INT",
    ],
  ],
  [
    "docs",
    "signature",
    "Attestation, one per note",
    [
      "id:BIGINT:pk",
      "note_id:BIGINT:fk=docs.note,u",
      "signed_by:BIGINT:fk=identity.user_account",
      "signed_at:TIMESTAMP",
      "attestation:TEXT:n",
    ],
  ],
];

/* ── build normalised schema ────────────────────────────────────── */
const SCHEMA = (() => {
  const tables = [],
    relationships = [];
  for (const [moduleId, name, comment, cols] of RAW_TABLES) {
    const id = `${moduleId}.${name}`;
    const columns = cols.map((spec) => {
      const parts = spec.split(":");
      const cname = parts[0],
        type = parts[1];
      const flags = parts[2] ? parts[2].split(",") : [];
      const fkFlag = flags.find((f) => f.startsWith("fk="));
      return {
        name: cname,
        type,
        isPrimaryKey: flags.includes("pk"),
        isUnique: flags.includes("u"),
        nullable: flags.includes("n"),
        isForeignKey: !!fkFlag,
        ref: fkFlag ? fkFlag.slice(3) : null,
      };
    });
    tables.push({ id, name, moduleId, comment, columns });
    for (const c of columns) {
      if (!c.ref) continue;
      relationships.push({
        id: `fk_${name}_${c.name}`,
        fromTable: id,
        fromColumn: c.name,
        toTable: c.ref,
        toColumn: "id",
        optional: c.nullable,
        oneToOne: c.isUnique,
        crossModule: c.ref.split(".")[0] !== moduleId,
      });
    }
  }
  tables.sort((a, b) => a.id.localeCompare(b.id));
  relationships.sort((a, b) => a.id.localeCompare(b.id));
  return {
    modules: MODULES,
    tables,
    relationships,
    generatedAt: "24 Jul 2026, 09:00 PKT",
  };
})();

const TABLE_BY_ID = new Map(SCHEMA.tables.map((t) => [t.id, t]));
const MODULE_BY_ID = new Map(SCHEMA.modules.map((m) => [m.id, m]));

/* ═══════════════════════════════════════════════════════════════════
   NODE SIZING — deterministic, computed before layout (never measured)
   ═══════════════════════════════════════════════════════════════════ */
const HEADER_H = 40,
  ROW_H = 26,
  MAX_ROWS = 18;
const tw = (s, fs, mono = true) => (s || "").length * fs * (mono ? 0.6 : 0.52);
const clamp = (lo, v, hi) => Math.max(lo, Math.min(v, hi));

function visibleRows(table, level) {
  if (level === "compact") return { rows: [], more: 0 };
  let cols = table.columns;
  if (level === "keys")
    cols = cols.filter((c) => c.isPrimaryKey || c.isForeignKey);
  if (cols.length === 0) cols = table.columns.slice(0, 1);
  const more = Math.max(0, cols.length - MAX_ROWS);
  return { rows: cols.slice(0, MAX_ROWS), more };
}

function sizeNode(table, level, isGhost) {
  const lvl = isGhost ? "compact" : level;
  const { rows, more } = visibleRows(table, lvl);
  const headerW = 30 + tw(table.name, 13) + 34;
  let bodyW = 0;
  for (const c of rows)
    bodyW = Math.max(bodyW, 30 + tw(c.name, 12) + 18 + tw(c.type, 11) + 18);
  const bounds =
    lvl === "compact" ? [170, 300] : lvl === "keys" ? [210, 360] : [230, 420];
  const w = Math.round(clamp(bounds[0], Math.max(headerW, bodyW), bounds[1]));
  const h =
    lvl === "compact"
      ? 44
      : HEADER_H + ROW_H * rows.length + (more > 0 ? ROW_H : 0) + 6;
  return { w, h, rows, more, level: lvl };
}

/* ═══════════════════════════════════════════════════════════════════
   LAYERED LAYOUT  (Sugiyama: layer → order → coordinate)
   Deterministic. Non-overlap guaranteed by construction:
     · layers occupy disjoint vertical x-bands
     · nodes inside a layer are stacked with an enforced gap
   ═══════════════════════════════════════════════════════════════════ */
const HGAP = 120,
  VGAP = 40,
  COMP_GAP = 80;

function layeredLayout(nodes, edges) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const E = [
    ...new Map(
      edges
        .filter((e) => byId.has(e.from) && byId.has(e.to) && e.from !== e.to)
        .map((e) => [`${e.from}>${e.to}`, e]),
    ).values(),
  ].sort((a, b) => `${a.from}>${a.to}`.localeCompare(`${b.from}>${b.to}`));

  /* connected components (undirected) — deterministic ordering */
  const adj = new Map(nodes.map((n) => [n.id, []]));
  for (const e of E) {
    adj.get(e.from).push(e.to);
    adj.get(e.to).push(e.from);
  }
  const seen = new Set(),
    comps = [];
  for (const n of [...nodes].sort((a, b) => a.id.localeCompare(b.id))) {
    if (seen.has(n.id)) continue;
    const stack = [n.id],
      group = [];
    seen.add(n.id);
    while (stack.length) {
      const cur = stack.pop();
      group.push(cur);
      for (const nb of [...adj.get(cur)].sort())
        if (!seen.has(nb)) {
          seen.add(nb);
          stack.push(nb);
        }
    }
    comps.push(group.sort());
  }

  const placed = new Map();
  const blocks = [];

  for (const group of comps) {
    const gset = new Set(group);
    const gEdges = E.filter((e) => gset.has(e.from) && gset.has(e.to));

    /* 1 · break cycles — DFS, drop back edges from the layering graph only */
    const out = new Map(group.map((id) => [id, []]));
    for (const e of gEdges) out.get(e.from).push(e.to);
    const color = new Map(group.map((id) => [id, 0]));
    const dropped = new Set();
    const dfs = (u) => {
      color.set(u, 1);
      for (const v of [...out.get(u)].sort()) {
        if (color.get(v) === 1) dropped.add(`${u}>${v}`);
        else if (color.get(v) === 0) dfs(v);
      }
      color.set(u, 2);
    };
    for (const id of group) if (color.get(id) === 0) dfs(id);
    const dag = gEdges.filter((e) => !dropped.has(`${e.from}>${e.to}`));

    /* 2 · longest-path layering (Kahn) */
    const indeg = new Map(group.map((id) => [id, 0]));
    const succ = new Map(group.map((id) => [id, []]));
    for (const e of dag) {
      indeg.set(e.to, indeg.get(e.to) + 1);
      succ.get(e.from).push(e.to);
    }
    const layer = new Map(group.map((id) => [id, 0]));
    const queue = group.filter((id) => indeg.get(id) === 0).sort();
    while (queue.length) {
      const u = queue.shift();
      for (const v of succ.get(u)) {
        layer.set(v, Math.max(layer.get(v), layer.get(u) + 1));
        indeg.set(v, indeg.get(v) - 1);
        if (indeg.get(v) === 0) queue.push(v);
      }
      queue.sort((a, b) => layer.get(a) - layer.get(b) || a.localeCompare(b));
    }

    const maxL = Math.max(...group.map((id) => layer.get(id)));
    const layers = Array.from({ length: maxL + 1 }, () => []);
    for (const id of group) layers[layer.get(id)].push(id);
    layers.forEach((l) => l.sort());

    /* 3 · crossing reduction — barycentre sweeps (permutation only) */
    const nbUp = new Map(group.map((id) => [id, []]));
    const nbDown = new Map(group.map((id) => [id, []]));
    for (const e of dag) {
      nbUp.get(e.to).push(e.from);
      nbDown.get(e.from).push(e.to);
    }
    const pos = new Map();
    const reindex = () =>
      layers.forEach((l) => l.forEach((id, i) => pos.set(id, i)));
    reindex();
    for (let sweep = 0; sweep < 6; sweep++) {
      const down = sweep % 2 === 0;
      const order = down
        ? layers.map((_, i) => i)
        : layers.map((_, i) => layers.length - 1 - i);
      for (const li of order) {
        const nb = down ? nbUp : nbDown;
        layers[li] = layers[li]
          .map((id) => {
            const ns = nb
              .get(id)
              .map((x) => pos.get(x))
              .filter((v) => v !== undefined);
            return {
              id,
              b: ns.length
                ? ns.reduce((a, c) => a + c, 0) / ns.length
                : pos.get(id),
            };
          })
          .sort((a, b) => a.b - b.b || a.id.localeCompare(b.id))
          .map((o) => o.id);
        reindex();
      }
    }

    /* 4 · coordinates */
    const layerW = layers.map((l) =>
      Math.max(...l.map((id) => byId.get(id).w)),
    );
    const layerX = [];
    let cx = 0;
    layerW.forEach((w, i) => {
      layerX[i] = cx;
      cx += w + HGAP;
    });

    const Y = new Map();
    layers.forEach((l, li) => {
      let y = 0;
      for (const id of l) {
        Y.set(id, y);
        y += byId.get(id).h + VGAP;
      }
    });

    // pull nodes toward the barycentre of their neighbours, gaps strictly enforced
    const enforce = (l) => {
      for (let i = 1; i < l.length; i++) {
        const prev = l[i - 1];
        Y.set(
          l[i],
          Math.max(Y.get(l[i]), Y.get(prev) + byId.get(prev).h + VGAP),
        );
      }
    };
    for (let pass = 0; pass < 4; pass++) {
      const order =
        pass % 2 === 0
          ? layers.map((_, i) => i)
          : layers.map((_, i) => layers.length - 1 - i);
      for (const li of order) {
        const nb = pass % 2 === 0 ? nbUp : nbDown;
        for (const id of layers[li]) {
          const ns = nb.get(id).filter((x) => Y.has(x));
          if (!ns.length) continue;
          const target =
            ns.reduce((a, x) => a + Y.get(x) + byId.get(x).h / 2, 0) /
              ns.length -
            byId.get(id).h / 2;
          Y.set(id, (Y.get(id) + target) / 2);
        }
        // re-sort is not allowed here (ordering is fixed); just re-enforce gaps
        layers[li].sort((a, b) => Y.get(a) - Y.get(b) || a.localeCompare(b));
        enforce(layers[li]);
      }
    }
    layers.forEach(enforce); // final guarantee

    // vertically centre each layer
    const spans = layers.map((l) =>
      l.length
        ? Math.max(...l.map((id) => Y.get(id) + byId.get(id).h)) -
          Math.min(...l.map((id) => Y.get(id)))
        : 0,
    );
    const tallest = Math.max(...spans, 0);
    layers.forEach((l, li) => {
      if (!l.length) return;
      const top = Math.min(...l.map((id) => Y.get(id)));
      const shift = (tallest - spans[li]) / 2 - top;
      l.forEach((id) => Y.set(id, Y.get(id) + shift));
    });

    const local = group.map((id) => ({
      id,
      x: layerX[layer.get(id)] + (layerW[layer.get(id)] - byId.get(id).w) / 2,
      y: Y.get(id),
    }));
    const minX = Math.min(...local.map((p) => p.x));
    const minY = Math.min(...local.map((p) => p.y));
    const w = Math.max(...local.map((p) => p.x + byId.get(p.id).w)) - minX;
    const h = Math.max(...local.map((p) => p.y + byId.get(p.id).h)) - minY;
    blocks.push({
      w,
      h,
      items: local.map((p) => ({ id: p.id, x: p.x - minX, y: p.y - minY })),
    });
  }

  /* 5 · shelf-pack the disconnected components */
  blocks.sort((a, b) => b.items.length - a.items.length || b.w - a.w);
  const totalArea = blocks.reduce((a, b) => a + b.w * b.h, 0);
  const targetW = Math.max(Math.sqrt(totalArea * 1.9), blocks[0]?.w || 0);
  let curX = 0,
    curY = 0,
    rowH = 0;
  for (const b of blocks) {
    if (curX > 0 && curX + b.w > targetW) {
      curX = 0;
      curY += rowH + COMP_GAP;
      rowH = 0;
    }
    for (const it of b.items)
      placed.set(it.id, { x: curX + it.x, y: curY + it.y });
    curX += b.w + COMP_GAP;
    rowH = Math.max(rowH, b.h);
  }
  return placed;
}

/* overlap assertion + separation fallback (PRD §8.4) */
function resolveOverlaps(nodes) {
  let violations = 0;
  for (let iter = 0; iter < 20; iter++) {
    let hit = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i],
          b = nodes[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > -8 && oy > -8) {
          hit = true;
          violations++;
          const push = (Math.min(ox, oy) + 12) / 2;
          if (ox < oy) {
            const s = a.x < b.x ? -1 : 1;
            a.x += s * push;
            b.x -= s * push;
          } else {
            const s = a.y < b.y ? -1 : 1;
            a.y += s * push;
            b.y -= s * push;
          }
        }
      }
    }
    if (!hit) break;
  }
  return violations;
}

/* ═══════════════════════════════════════════════════════════════════
   VIEW BUILDER
   ═══════════════════════════════════════════════════════════════════ */
function buildView(moduleId, level) {
  const all = moduleId === "all";
  const owned = all
    ? SCHEMA.tables
    : SCHEMA.tables.filter((t) => t.moduleId === moduleId);
  const ownedIds = new Set(owned.map((t) => t.id));

  // ghosts: external tables referenced by (or referencing) this module
  const ghostIds = new Set();
  if (!all) {
    for (const r of SCHEMA.relationships) {
      if (ownedIds.has(r.fromTable) && !ownedIds.has(r.toTable))
        ghostIds.add(r.toTable);
      if (ownedIds.has(r.toTable) && !ownedIds.has(r.fromTable))
        ghostIds.add(r.fromTable);
    }
  }

  const mkNode = (t, ghost) => {
    const s = sizeNode(t, level, ghost);
    return { id: t.id, table: t, ghost, x: 0, y: 0, ...s };
  };

  const nodes = [
    ...owned.map((t) => mkNode(t, false)),
    ...[...ghostIds].sort().map((id) => mkNode(TABLE_BY_ID.get(id), true)),
  ];
  const present = new Set(nodes.map((n) => n.id));
  const edges = SCHEMA.relationships.filter(
    (r) => present.has(r.fromTable) && present.has(r.toTable),
  );
  // layering direction: parent (referenced) → child (referencing)
  const layoutEdges = edges.map((r) => ({ from: r.toTable, to: r.fromTable }));

  const groups = [];

  if (all) {
    // layout each module independently, then shelf-pack the module blocks
    const blocks = [];
    for (const m of SCHEMA.modules) {
      const mNodes = nodes.filter((n) => n.table.moduleId === m.id);
      if (!mNodes.length) continue;
      const ids = new Set(mNodes.map((n) => n.id));
      const inner = layoutEdges.filter((e) => ids.has(e.from) && ids.has(e.to));
      const pos = layeredLayout(mNodes, inner);
      mNodes.forEach((n) => {
        const p = pos.get(n.id);
        n.x = p.x;
        n.y = p.y;
      });
      const minX = Math.min(...mNodes.map((n) => n.x));
      const minY = Math.min(...mNodes.map((n) => n.y));
      mNodes.forEach((n) => {
        n.x -= minX;
        n.y -= minY;
      });
      blocks.push({
        m,
        nodes: mNodes,
        w: Math.max(...mNodes.map((n) => n.x + n.w)),
        h: Math.max(...mNodes.map((n) => n.y + n.h)),
      });
    }
    const PAD = 26,
      HEAD = 44,
      BGAP = 90;
    const targetW = Math.sqrt(
      blocks.reduce((a, b) => a + (b.w + PAD * 2) * (b.h + PAD * 2 + HEAD), 0) *
        1.9,
    );
    let cx = 0,
      cy = 0,
      rowH = 0;
    for (const b of blocks) {
      const bw = b.w + PAD * 2,
        bh = b.h + PAD * 2 + HEAD;
      if (cx > 0 && cx + bw > targetW) {
        cx = 0;
        cy += rowH + BGAP;
        rowH = 0;
      }
      b.nodes.forEach((n) => {
        n.x += cx + PAD;
        n.y += cy + HEAD + PAD;
      });
      groups.push({
        ...b.m,
        x: cx,
        y: cy,
        w: bw,
        h: bh,
        count: b.nodes.length,
      });
      cx += bw + BGAP;
      rowH = Math.max(rowH, bh);
    }
  } else {
    const pos = layeredLayout(nodes, layoutEdges);
    nodes.forEach((n) => {
      const p = pos.get(n.id);
      n.x = p.x;
      n.y = p.y;
    });
  }

  const violations = resolveOverlaps(nodes);

  const xs = nodes.flatMap((n) => [n.x, n.x + n.w]);
  const ys = nodes.flatMap((n) => [n.y, n.y + n.h]);
  const gxs = groups.flatMap((g) => [g.x, g.x + g.w]);
  const gys = groups.flatMap((g) => [g.y, g.y + g.h]);
  const bbox = {
    x: Math.min(...xs, ...gxs),
    y: Math.min(...ys, ...gys),
    x2: Math.max(...xs, ...gxs),
    y2: Math.max(...ys, ...gys),
  };
  bbox.w = bbox.x2 - bbox.x;
  bbox.h = bbox.y2 - bbox.y;

  return {
    nodes,
    edges,
    groups,
    bbox,
    violations,
    nodeMap: new Map(nodes.map((n) => [n.id, n])),
  };
}

/* ═══════════════════════════════════════════════════════════════════
   EDGE GEOMETRY
   ═══════════════════════════════════════════════════════════════════ */
function anchorY(node, colName, effLevel) {
  if (effLevel === "compact" || node.ghost) return node.y + node.h / 2;
  const i = node.rows.findIndex((c) => c.name === colName);
  if (i < 0) return node.y + node.h / 2;
  return node.y + HEADER_H + i * ROW_H + ROW_H / 2;
}

function rounded(pts, r = 10) {
  if (pts.length < 3)
    return `M ${pts.map((p) => `${p[0]} ${p[1]}`).join(" L ")}`;
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1],
      [cx, cy] = pts[i],
      [nx, ny] = pts[i + 1];
    const d1 = Math.hypot(cx - px, cy - py),
      d2 = Math.hypot(nx - cx, ny - cy);
    const r1 = Math.min(r, d1 / 2),
      r2 = Math.min(r, d2 / 2);
    d += ` L ${cx + ((px - cx) / (d1 || 1)) * r1} ${cy + ((py - cy) / (d1 || 1)) * r1}`;
    d += ` Q ${cx} ${cy} ${cx + ((nx - cx) / (d2 || 1)) * r2} ${cy + ((ny - cy) / (d2 || 1)) * r2}`;
  }
  const last = pts[pts.length - 1];
  return d + ` L ${last[0]} ${last[1]}`;
}

function edgeGeometry(parent, child, rel, effLevel) {
  if (parent.id === child.id) {
    const y = anchorY(parent, rel.toColumn, effLevel);
    const x = parent.x + parent.w;
    return {
      d: `M ${x} ${y - 8} C ${x + 44} ${y - 24}, ${x + 44} ${y + 24}, ${x} ${y + 8}`,
      start: [x, y - 8],
      end: [x, y + 8],
      endDir: -1,
    };
  }
  const sy = anchorY(parent, rel.toColumn, effLevel);
  const ty = anchorY(child, rel.fromColumn, effLevel);
  const sx = parent.x + parent.w,
    tx = child.x;

  if (tx > sx + 40) {
    const mx = (sx + tx) / 2;
    return {
      d: rounded([
        [sx, sy],
        [mx, sy],
        [mx, ty],
        [tx, ty],
      ]),
      start: [sx, sy],
      end: [tx, ty],
      endDir: 1,
    };
  }
  const below = Math.max(parent.y + parent.h, child.y + child.h) + 34;
  const pts = [
    [sx, sy],
    [sx + 26, sy],
    [sx + 26, below],
    [tx - 34, below],
    [tx - 34, ty],
    [tx, ty],
  ];
  return { d: rounded(pts), start: [sx, sy], end: [tx, ty], endDir: 1 };
}

/* ═══════════════════════════════════════════════════════════════════
   SUB-COMPONENTS
   ═══════════════════════════════════════════════════════════════════ */
function KeyBadge({ pk }) {
  return (
    <g>
      <rect
        x={0}
        y={-5.5}
        width={11}
        height={11}
        rx={2.5}
        fill={pk ? C.teal : "none"}
        stroke={pk ? C.teal : C.sky}
        strokeWidth={1.2}
        opacity={pk ? 0.95 : 0.9}
      />
      <circle cx={5.5} cy={0} r={1.8} fill={pk ? C.bg : C.sky} />
    </g>
  );
}

const TableNode = React.memo(function TableNode({
  n,
  effLevel,
  state,
  moduleColor,
  onSelect,
  onHover,
  onDragStart,
  pinned,
}) {
  const dim = state === "dim";
  const active = state === "selected";
  const compact = effLevel === "compact" || n.ghost;

  return (
    <g
      transform={`translate(${n.x} ${n.y})`}
      opacity={dim ? 0.16 : 1}
      style={{ transition: "opacity .16s ease", cursor: "pointer" }}
      onPointerDown={(e) => onDragStart(e, n)}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(n.id);
      }}
      onPointerEnter={() => onHover(n.id)}
      onPointerLeave={() => onHover(null)}
    >
      {active && (
        <rect
          x={-4}
          y={-4}
          width={n.w + 8}
          height={n.h + 8}
          rx={12}
          fill="none"
          stroke={C.teal}
          strokeWidth={1.5}
          opacity={0.55}
        />
      )}
      <rect
        width={n.w}
        height={n.h}
        rx={9}
        fill={n.ghost ? "rgba(11,18,32,.55)" : C.surface}
        stroke={active ? C.teal : n.ghost ? C.dim : C.border}
        strokeWidth={active ? 1.6 : 1}
        strokeDasharray={n.ghost ? "5 4" : undefined}
      />
      {/* module colour cap */}
      <path
        d={`M 0 9 A 9 9 0 0 1 9 0 L ${n.w - 9} 0 A 9 9 0 0 1 ${n.w} 9 L ${n.w} 3.5 L 0 3.5 Z`}
        fill={moduleColor}
        opacity={n.ghost ? 0.35 : 0.95}
      />

      <text
        x={13}
        y={compact ? 28 : 26}
        fontFamily={MONO}
        fontSize={13}
        fontWeight={600}
        fill={n.ghost ? C.muted : C.text}
        letterSpacing="-0.2"
      >
        {n.table.name}
      </text>
      {n.ghost && (
        <text
          x={n.w - 12}
          y={compact ? 28 : 26}
          textAnchor="end"
          fontFamily={UI}
          fontSize={9.5}
          fill={C.dim}
          letterSpacing="0.6"
          style={{ textTransform: "uppercase" }}
        >
          {MODULE_BY_ID.get(n.table.moduleId)?.name}
        </text>
      )}
      {pinned && (
        <g transform={`translate(${n.w - 16} 14)`}>
          <circle r={3} fill={C.teal} opacity={0.8} />
        </g>
      )}

      {!compact && (
        <>
          <line
            x1={0}
            y1={HEADER_H - 4}
            x2={n.w}
            y2={HEADER_H - 4}
            stroke={C.border}
            strokeWidth={1}
          />
          {n.rows.map((c, i) => {
            const y = HEADER_H + i * ROW_H + ROW_H / 2;
            return (
              <g key={c.name} transform={`translate(0 ${y})`}>
                {(c.isPrimaryKey || c.isForeignKey) && (
                  <g transform="translate(12 0)">
                    <KeyBadge pk={c.isPrimaryKey} />
                  </g>
                )}
                <text
                  x={30}
                  y={4}
                  fontFamily={MONO}
                  fontSize={12}
                  fill={
                    c.isPrimaryKey ? C.teal : c.isForeignKey ? C.sky : C.text
                  }
                  opacity={c.isPrimaryKey || c.isForeignKey ? 1 : 0.82}
                >
                  {c.name}
                </text>
                <text
                  x={n.w - 12}
                  y={4}
                  textAnchor="end"
                  fontFamily={MONO}
                  fontSize={10.5}
                  fill={C.muted}
                  fontStyle={c.nullable ? "italic" : "normal"}
                  opacity={0.85}
                >
                  {c.type}
                </text>
              </g>
            );
          })}
          {n.more > 0 && (
            <text
              x={n.w / 2}
              y={HEADER_H + n.rows.length * ROW_H + 16}
              textAnchor="middle"
              fontFamily={UI}
              fontSize={10.5}
              fill={C.dim}
            >
              +{n.more} more columns
            </text>
          )}
        </>
      )}
    </g>
  );
});

function EdgeShape({ rel, parent, child, effLevel, state }) {
  const g = useMemo(
    () => edgeGeometry(parent, child, rel, effLevel),
    [parent, child, rel, effLevel],
  );
  const hot = state === "hot";
  const color = hot ? C.teal : rel.crossModule ? C.indigo : C.borderHi;
  const [ex, ey] = g.end;
  const dir = g.endDir;

  return (
    <g
      opacity={state === "dim" ? 0.1 : 1}
      style={{ transition: "opacity .16s ease" }}
    >
      <path
        d={g.d}
        fill="none"
        stroke={color}
        strokeWidth={hot ? 1.9 : 1.2}
        strokeDasharray={rel.crossModule ? "6 4" : undefined}
      />
      {/* "one" tick at the parent end */}
      <line
        x1={g.start[0] + 9}
        y1={g.start[1] - 5}
        x2={g.start[0] + 9}
        y2={g.start[1] + 5}
        stroke={color}
        strokeWidth={hot ? 1.9 : 1.2}
      />
      {/* crow's foot at the child end */}
      {rel.oneToOne ? (
        <line
          x1={ex - dir * 9}
          y1={ey - 5}
          x2={ex - dir * 9}
          y2={ey + 5}
          stroke={color}
          strokeWidth={hot ? 1.9 : 1.2}
        />
      ) : (
        <g stroke={color} strokeWidth={hot ? 1.9 : 1.2} fill="none">
          <line x1={ex - dir * 13} y1={ey} x2={ex} y2={ey - 6} />
          <line x1={ex - dir * 13} y1={ey} x2={ex} y2={ey + 6} />
        </g>
      )}
      {rel.optional && (
        <circle
          cx={ex - dir * 19}
          cy={ey}
          r={3.2}
          fill={C.bg}
          stroke={color}
          strokeWidth={hot ? 1.6 : 1.1}
        />
      )}
    </g>
  );
}

/* ═══════════════════════════════════════════════════════════════════
   MAIN
   ═══════════════════════════════════════════════════════════════════ */
export default function SchemaAtlas() {
  const [moduleId, setModuleId] = useState("patients");
  const [level, setLevel] = useState("keys");
  const [selected, setSelected] = useState(null);
  const [hovered, setHovered] = useState(null);
  const [query, setQuery] = useState("");
  const [railOpen, setRailOpen] = useState(true);
  const [showMap, setShowMap] = useState(true);
  const [pins, setPins] = useState({});
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [size, setSize] = useState({ w: 1200, h: 800 });
  const [pendingFocus, setPendingFocus] = useState(null);

  const wrapRef = useRef(null);
  const drag = useRef(null);

  /* container size */
  useEffect(() => {
    if (!wrapRef.current) return;
    const ro = new ResizeObserver(([e]) =>
      setSize({ w: e.contentRect.width, h: e.contentRect.height }),
    );
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  /* layout */
  const layout = useMemo(() => buildView(moduleId, level), [moduleId, level]);

  /* apply pins on top of computed layout */
  const nodes = useMemo(
    () =>
      layout.nodes.map((n) =>
        pins[n.id] ? { ...n, x: pins[n.id].x, y: pins[n.id].y } : n,
      ),
    [layout, pins],
  );
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const bbox = useMemo(() => {
    const xs = nodes.flatMap((n) => [n.x, n.x + n.w]);
    const ys = nodes.flatMap((n) => [n.y, n.y + n.h]);
    const gxs = layout.groups.flatMap((g) => [g.x, g.x + g.w]);
    const gys = layout.groups.flatMap((g) => [g.y, g.y + g.h]);
    const x = Math.min(...xs, ...gxs),
      y = Math.min(...ys, ...gys);
    const x2 = Math.max(...xs, ...gxs),
      y2 = Math.max(...ys, ...gys);
    return { x, y, w: x2 - x, h: y2 - y };
  }, [nodes, layout.groups]);

  const fit = useCallback(
    (box = bbox, pad = 56) => {
      if (!box.w || !box.h) return;
      const k = clamp(
        0.1,
        Math.min((size.w - pad * 2) / box.w, (size.h - pad * 2) / box.h),
        1.4,
      );
      setView({
        k,
        x: size.w / 2 - (box.x + box.w / 2) * k,
        y: size.h / 2 - (box.y + box.h / 2) * k,
      });
    },
    [bbox, size],
  );

  /* auto-fit on module change (PRD FR-4.7); detail change keeps the viewport */
  useEffect(() => {
    fit(); /* eslint-disable-next-line */
  }, [moduleId, size.w, size.h]);

  /* wheel: ctrl/⌘ = zoom about cursor, plain = pan */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        const mx = e.clientX - r.left,
          my = e.clientY - r.top;
        setView((v) => {
          const k = clamp(0.1, v.k * Math.exp(-e.deltaY * 0.0022), 2.5);
          return {
            k,
            x: mx - (mx - v.x) * (k / v.k),
            y: my - (my - v.y) * (k / v.k),
          };
        });
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  /* keyboard */
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === "INPUT") {
        if (e.key === "Escape") e.target.blur();
        return;
      }
      if (e.key === "f" || e.key === "F") fit();
      if (e.key === "0") setView((v) => ({ ...v, k: 1 }));
      if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fit]);

  /* pointer: pan background, drag nodes */
  const onBgDown = (e) => {
    if (e.button !== 0) return;
    drag.current = {
      mode: "pan",
      sx: e.clientX,
      sy: e.clientY,
      ox: view.x,
      oy: view.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onNodeDown = (e, n) => {
    e.stopPropagation();
    drag.current = {
      mode: "node",
      id: n.id,
      sx: e.clientX,
      sy: e.clientY,
      ox: n.x,
      oy: n.y,
      moved: false,
    };
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    if (d.mode === "pan") {
      setView((v) => ({
        ...v,
        x: d.ox + (e.clientX - d.sx),
        y: d.oy + (e.clientY - d.sy),
      }));
    } else {
      const dx = (e.clientX - d.sx) / view.k,
        dy = (e.clientY - d.sy) / view.k;
      if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
      if (d.moved)
        setPins((p) => ({ ...p, [d.id]: { x: d.ox + dx, y: d.oy + dy } }));
    }
  };
  const onUp = () => {
    drag.current = null;
  };

  /* focus a table */
  const focusTable = (id) => {
    const n = nodeMap.get(id);
    if (!n) return;
    setSelected(id);
    setView((v) => ({
      ...v,
      x: size.w / 2 - (n.x + n.w / 2) * v.k,
      y: size.h / 2 - (n.y + n.h / 2) * v.k,
    }));
  };

  /* a navigation target may need a re-layout first — resolve once it exists */
  useEffect(() => {
    if (!pendingFocus) return;
    if (nodeMap.has(pendingFocus)) {
      focusTable(pendingFocus);
      setPendingFocus(null);
    }
    /* eslint-disable-next-line */
  }, [pendingFocus, nodeMap]);

  /* relationship neighbourhood for hover/selection emphasis */
  const focusId = hovered || selected;
  const near = useMemo(() => {
    if (!focusId) return null;
    const s = new Set([focusId]);
    for (const r of layout.edges) {
      if (r.fromTable === focusId) s.add(r.toTable);
      if (r.toTable === focusId) s.add(r.fromTable);
    }
    return s;
  }, [focusId, layout.edges]);

  const effLevel = view.k < 0.4 ? "compact" : level;
  const selectedTable = selected ? TABLE_BY_ID.get(selected) : null;

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return SCHEMA.tables
      .filter(
        (t) => t.name.includes(q) || t.columns.some((c) => c.name.includes(q)),
      )
      .slice(0, 8);
  }, [query]);

  const counts = useMemo(() => {
    const m = {};
    for (const t of SCHEMA.tables) m[t.moduleId] = (m[t.moduleId] || 0) + 1;
    return m;
  }, []);

  return (
    <div
      className="w-full h-full flex overflow-hidden select-none"
      style={{ background: C.bg, color: C.text, fontFamily: UI }}
    >
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Syne:wght@600;800&family=Figtree:wght@400;500;600&family=JetBrains+Mono:ital,wght@0,400;0,600;1,400&display=swap');
        ::-webkit-scrollbar{width:8px;height:8px}
        ::-webkit-scrollbar-thumb{background:${C.border};border-radius:8px}
        ::-webkit-scrollbar-track{background:transparent}`}</style>

      {/* ══ LEFT RAIL ══ */}
      {railOpen && (
        <aside
          className="flex flex-col shrink-0"
          style={{ width: 268, borderRight: `1px solid ${C.border}` }}
        >
          <div
            className="px-5 pt-5 pb-4"
            style={{ borderBottom: `1px solid ${C.border}` }}
          >
            <div className="flex items-center gap-2">
              <Database size={15} style={{ color: C.teal }} />
              <span
                style={{
                  fontFamily: DISPLAY,
                  fontWeight: 800,
                  fontSize: 15,
                  letterSpacing: "-0.3px",
                }}
              >
                Schema Atlas
              </span>
            </div>
            <div
              className="mt-1"
              style={{ fontSize: 10.5, color: C.muted, letterSpacing: "0.3px" }}
            >
              Generated {SCHEMA.generatedAt}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="relative">
              <Search
                size={13}
                style={{
                  color: C.muted,
                  position: "absolute",
                  left: 10,
                  top: 9,
                }}
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find a table or column"
                className="w-full outline-none rounded-md"
                style={{
                  background: C.surface,
                  border: `1px solid ${C.border}`,
                  color: C.text,
                  fontSize: 12,
                  padding: "6px 10px 6px 30px",
                  fontFamily: MONO,
                }}
              />
            </div>
            {results.length > 0 && (
              <div
                className="mt-2 rounded-md overflow-hidden"
                style={{ border: `1px solid ${C.border}` }}
              >
                {results.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      if (moduleId !== "all" && t.moduleId !== moduleId)
                        setModuleId(t.moduleId);
                      setQuery("");
                      setPendingFocus(t.id);
                    }}
                    className="w-full text-left px-3 py-2 flex items-center gap-2"
                    style={{
                      background: C.surface,
                      borderBottom: `1px solid ${C.border}`,
                    }}
                  >
                    <span
                      style={{
                        width: 5,
                        height: 5,
                        borderRadius: 5,
                        background: MODULE_BY_ID.get(t.moduleId).color,
                      }}
                    />
                    <span style={{ fontFamily: MONO, fontSize: 11.5 }}>
                      {t.name}
                    </span>
                    <span
                      className="ml-auto"
                      style={{ fontSize: 9.5, color: C.muted }}
                    >
                      {MODULE_BY_ID.get(t.moduleId).name}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div
            className="px-4 pb-2"
            style={{
              fontSize: 9.5,
              color: C.dim,
              letterSpacing: "1.2px",
              fontWeight: 600,
            }}
          >
            MODULES
          </div>
          <nav className="flex-1 overflow-y-auto px-3 pb-4">
            <RailItem
              active={moduleId === "all"}
              onClick={() => setModuleId("all")}
              color={C.text}
              label="All modules"
              count={SCHEMA.tables.length}
              icon
            />
            {SCHEMA.modules.map((m) => (
              <RailItem
                key={m.id}
                active={moduleId === m.id}
                onClick={() => setModuleId(m.id)}
                color={m.color}
                label={m.name}
                count={counts[m.id] || 0}
              />
            ))}
          </nav>

          <div
            className="px-5 py-3"
            style={{
              borderTop: `1px solid ${C.border}`,
              fontSize: 10.5,
              color: C.muted,
            }}
          >
            <div className="flex justify-between">
              <span>Tables in view</span>
              <span style={{ fontFamily: MONO, color: C.text }}>
                {nodes.filter((n) => !n.ghost).length}
              </span>
            </div>
            <div className="flex justify-between mt-1">
              <span>Relationships</span>
              <span style={{ fontFamily: MONO, color: C.text }}>
                {layout.edges.length}
              </span>
            </div>
            <div className="flex justify-between mt-1">
              <span>Overlaps</span>
              <span
                style={{
                  fontFamily: MONO,
                  color: layout.violations ? "#F59E0B" : C.teal,
                }}
              >
                {layout.violations}
              </span>
            </div>
          </div>
        </aside>
      )}

      {/* ══ CANVAS ══ */}
      <main className="relative flex-1" ref={wrapRef} style={{ minWidth: 0 }}>
        <svg
          width="100%"
          height="100%"
          onPointerDown={onBgDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onClick={() => setSelected(null)}
          style={{
            display: "block",
            cursor: drag.current?.mode === "pan" ? "grabbing" : "grab",
          }}
        >
          <defs>
            <pattern
              id="dots"
              width={24}
              height={24}
              patternUnits="userSpaceOnUse"
              patternTransform={`translate(${view.x} ${view.y}) scale(${view.k})`}
            >
              <circle
                cx={1}
                cy={1}
                r={1}
                fill={C.border}
                opacity={clamp(0, (view.k - 0.4) * 1.4, 0.8)}
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={C.bg} />
          <rect width="100%" height="100%" fill="url(#dots)" />

          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {/* module frames (all-modules view) */}
            {layout.groups.map((g) => (
              <g key={g.id}>
                <rect
                  x={g.x}
                  y={g.y}
                  width={g.w}
                  height={g.h}
                  rx={14}
                  fill={g.color}
                  fillOpacity={0.028}
                  stroke={g.color}
                  strokeOpacity={0.22}
                  strokeWidth={1}
                />
                <text
                  x={g.x + 20}
                  y={g.y + 28}
                  fontFamily={DISPLAY}
                  fontWeight={800}
                  fontSize={15}
                  fill={g.color}
                  letterSpacing="-0.2"
                >
                  {g.name}
                </text>
                <text
                  x={g.x + g.w - 20}
                  y={g.y + 28}
                  textAnchor="end"
                  fontFamily={MONO}
                  fontSize={11}
                  fill={g.color}
                  opacity={0.6}
                >
                  {g.count}
                </text>
              </g>
            ))}

            {/* edges below nodes */}
            {layout.edges.map((r) => {
              const parent = nodeMap.get(r.toTable),
                child = nodeMap.get(r.fromTable);
              if (!parent || !child) return null;
              const state = !near
                ? "base"
                : r.fromTable === focusId || r.toTable === focusId
                  ? "hot"
                  : "dim";
              return (
                <EdgeShape
                  key={r.id}
                  rel={r}
                  parent={parent}
                  child={child}
                  effLevel={effLevel}
                  state={state}
                />
              );
            })}

            {nodes.map((n) => (
              <TableNode
                key={n.id}
                n={n}
                effLevel={effLevel}
                state={
                  selected === n.id
                    ? "selected"
                    : near && !near.has(n.id)
                      ? "dim"
                      : "base"
                }
                moduleColor={MODULE_BY_ID.get(n.table.moduleId).color}
                pinned={!!pins[n.id]}
                onSelect={(id) => {
                  const gh = nodeMap.get(id)?.ghost;
                  if (gh && moduleId !== "all") {
                    setModuleId(TABLE_BY_ID.get(id).moduleId);
                    setPendingFocus(id);
                  } else setSelected(id);
                }}
                onHover={setHovered}
                onDragStart={onNodeDown}
              />
            ))}
          </g>
        </svg>

        {/* ══ TOOLBAR ══ */}
        <div
          className="absolute flex items-center gap-2"
          style={{ top: 16, left: 16, right: 16 }}
        >
          <IconBtn
            onClick={() => setRailOpen((v) => !v)}
            title="Toggle module rail"
          >
            {railOpen ? <PanelLeftClose size={14} /> : <PanelLeft size={14} />}
          </IconBtn>

          <div
            className="flex rounded-lg overflow-hidden"
            style={{ border: `1px solid ${C.border}`, background: C.surface }}
          >
            {[
              ["compact", "Compact"],
              ["keys", "Keys"],
              ["full", "Full"],
            ].map(([v, label]) => (
              <button
                key={v}
                onClick={() => setLevel(v)}
                className="px-3 py-1.5"
                style={{
                  fontSize: 11.5,
                  fontWeight: 500,
                  background: level === v ? C.surfaceHi : "transparent",
                  color: level === v ? C.teal : C.muted,
                  borderRight: v !== "full" ? `1px solid ${C.border}` : "none",
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-2">
            {effLevel !== level && (
              <span
                className="px-2.5 py-1 rounded-md"
                style={{
                  background: C.surface,
                  border: `1px solid ${C.border}`,
                  fontSize: 10.5,
                  color: C.muted,
                }}
              >
                <Layers
                  size={10}
                  style={{ display: "inline", marginRight: 5, marginTop: -2 }}
                />
                names only below 40%
              </span>
            )}
            {Object.keys(pins).length > 0 && (
              <button
                onClick={() => setPins({})}
                className="px-2.5 py-1.5 rounded-lg flex items-center gap-1.5"
                style={{
                  background: C.surface,
                  border: `1px solid ${C.border}`,
                  fontSize: 11,
                  color: C.teal,
                }}
              >
                <RotateCcw size={12} /> Reset layout ({Object.keys(pins).length}
                )
              </button>
            )}
            <div
              className="flex rounded-lg overflow-hidden"
              style={{ border: `1px solid ${C.border}`, background: C.surface }}
            >
              <IconBtn
                flat
                onClick={() =>
                  setView((v) => ({ ...v, k: clamp(0.1, v.k / 1.25, 2.5) }))
                }
                title="Zoom out"
              >
                <ZoomOut size={14} />
              </IconBtn>
              <span
                className="px-2 flex items-center"
                style={{
                  fontFamily: MONO,
                  fontSize: 11,
                  color: C.muted,
                  minWidth: 46,
                  justifyContent: "center",
                }}
              >
                {Math.round(view.k * 100)}%
              </span>
              <IconBtn
                flat
                onClick={() =>
                  setView((v) => ({ ...v, k: clamp(0.1, v.k * 1.25, 2.5) }))
                }
                title="Zoom in"
              >
                <ZoomIn size={14} />
              </IconBtn>
            </div>
            <IconBtn onClick={() => fit()} title="Fit to view (F)">
              <Maximize2 size={14} />
            </IconBtn>
            <IconBtn
              onClick={() => {
                const n = nodeMap.get(selected);
                if (n) fit({ x: n.x, y: n.y, w: n.w, h: n.h }, 220);
              }}
              title="Zoom to selection"
              disabled={!selected}
            >
              <Crosshair size={14} />
            </IconBtn>
            <IconBtn
              onClick={() => setShowMap((v) => !v)}
              title="Toggle minimap"
              on={showMap}
            >
              <MapIcon size={14} />
            </IconBtn>
          </div>
        </div>

        {/* ══ MINIMAP ══ */}
        {showMap && bbox.w > 0 && (
          <Minimap
            bbox={bbox}
            nodes={nodes}
            groups={layout.groups}
            view={view}
            size={size}
            onJump={(wx, wy) =>
              setView((v) => ({
                ...v,
                x: size.w / 2 - wx * v.k,
                y: size.h / 2 - wy * v.k,
              }))
            }
          />
        )}

        {/* ══ INSPECTOR ══ */}
        {selectedTable && (
          <aside
            className="absolute top-0 right-0 h-full overflow-y-auto"
            style={{
              width: 340,
              background: C.surface,
              borderLeft: `1px solid ${C.border}`,
              boxShadow: "-24px 0 48px rgba(0,0,0,.5)",
            }}
          >
            <div
              className="px-5 py-4 sticky top-0"
              style={{
                background: C.surface,
                borderBottom: `1px solid ${C.border}`,
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 7,
                        background: MODULE_BY_ID.get(selectedTable.moduleId)
                          .color,
                      }}
                    />
                    <span
                      style={{
                        fontSize: 10,
                        color: C.muted,
                        letterSpacing: "0.8px",
                        textTransform: "uppercase",
                      }}
                    >
                      {MODULE_BY_ID.get(selectedTable.moduleId).name}
                    </span>
                  </div>
                  <div
                    className="mt-1.5"
                    style={{ fontFamily: MONO, fontSize: 15, fontWeight: 600 }}
                  >
                    {selectedTable.name}
                  </div>
                  {selectedTable.comment && (
                    <div
                      className="mt-1"
                      style={{
                        fontSize: 11.5,
                        color: C.muted,
                        lineHeight: 1.5,
                      }}
                    >
                      {selectedTable.comment}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => setSelected(null)}
                  style={{ color: C.muted }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <Section title={`Columns · ${selectedTable.columns.length}`}>
              {selectedTable.columns.map((c) => (
                <div
                  key={c.name}
                  className="flex items-center gap-2 py-1.5"
                  style={{ borderBottom: `1px solid ${C.bg}` }}
                >
                  <span style={{ width: 14 }}>
                    {c.isPrimaryKey ? (
                      <Key size={11} style={{ color: C.teal }} />
                    ) : c.isForeignKey ? (
                      <Link2 size={11} style={{ color: C.sky }} />
                    ) : null}
                  </span>
                  <span
                    style={{
                      fontFamily: MONO,
                      fontSize: 11.5,
                      color: c.isPrimaryKey
                        ? C.teal
                        : c.isForeignKey
                          ? C.sky
                          : C.text,
                    }}
                  >
                    {c.name}
                  </span>
                  <span
                    className="ml-auto"
                    style={{
                      fontFamily: MONO,
                      fontSize: 10.5,
                      color: C.muted,
                      fontStyle: c.nullable ? "italic" : "normal",
                    }}
                  >
                    {c.type}
                    {c.nullable ? " ?" : ""}
                    {c.isUnique ? " · uq" : ""}
                  </span>
                </div>
              ))}
            </Section>

            <Section title="References">
              {SCHEMA.relationships
                .filter((r) => r.fromTable === selectedTable.id)
                .map((r) => (
                  <RelRow
                    key={r.id}
                    left={r.fromColumn}
                    right={r.toTable}
                    optional={r.optional}
                    onClick={() => {
                      const mod = r.toTable.split(".")[0];
                      if (moduleId !== "all" && mod !== moduleId)
                        setModuleId(mod);
                      setPendingFocus(r.toTable);
                    }}
                  />
                ))}
              {SCHEMA.relationships.filter(
                (r) => r.fromTable === selectedTable.id,
              ).length === 0 && <Empty text="No outbound foreign keys." />}
            </Section>

            <Section title="Referenced by">
              {SCHEMA.relationships
                .filter((r) => r.toTable === selectedTable.id)
                .map((r) => (
                  <RelRow
                    key={r.id}
                    left={r.fromTable}
                    right={r.fromColumn}
                    optional={r.optional}
                    reverse
                    onClick={() => {
                      const mod = r.fromTable.split(".")[0];
                      if (moduleId !== "all" && mod !== moduleId)
                        setModuleId(mod);
                      setPendingFocus(r.fromTable);
                    }}
                  />
                ))}
              {SCHEMA.relationships.filter(
                (r) => r.toTable === selectedTable.id,
              ).length === 0 && <Empty text="Nothing points here." />}
            </Section>

            <div className="px-5 py-4" style={{ fontSize: 10.5, color: C.dim }}>
              <Pin
                size={10}
                style={{ display: "inline", marginRight: 5, marginTop: -2 }}
              />
              Drag any table to pin it. Pinned tables hold position through
              re-layout.
            </div>
          </aside>
        )}
      </main>
    </div>
  );
}

/* ═══ small pieces ═══ */
function RailItem({ active, onClick, color, label, count, icon }) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md mb-0.5"
      style={{
        background: active ? C.surfaceHi : "transparent",
        border: `1px solid ${active ? C.borderHi : "transparent"}`,
        color: active ? C.text : C.muted,
        fontSize: 12.5,
        textAlign: "left",
      }}
    >
      {icon ? (
        <Layers size={12} style={{ color: active ? C.teal : C.muted }} />
      ) : (
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: 7,
            background: color,
            opacity: active ? 1 : 0.65,
          }}
        />
      )}
      <span className="flex-1 truncate">{label}</span>
      <span
        style={{
          fontFamily: MONO,
          fontSize: 10.5,
          color: active ? C.teal : C.dim,
        }}
      >
        {count}
      </span>
    </button>
  );
}

function IconBtn({ children, onClick, title, disabled, flat, on }) {
  return (
    <button
      onClick={onClick}
      title={title}
      disabled={disabled}
      className="flex items-center justify-center"
      style={{
        width: 32,
        height: 30,
        background: flat ? "transparent" : C.surface,
        border: flat ? "none" : `1px solid ${C.border}`,
        borderRadius: flat ? 0 : 8,
        color: disabled ? C.dim : on ? C.teal : C.muted,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      {children}
    </button>
  );
}

function Section({ title, children }) {
  return (
    <div
      className="px-5 py-4"
      style={{ borderBottom: `1px solid ${C.border}` }}
    >
      <div
        className="mb-2"
        style={{
          fontSize: 9.5,
          letterSpacing: "1.2px",
          color: C.dim,
          fontWeight: 600,
          textTransform: "uppercase",
        }}
      >
        {title}
      </div>
      {children}
    </div>
  );
}

function RelRow({ left, right, optional, reverse, onClick }) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-2 py-1.5 text-left"
      style={{ borderBottom: `1px solid ${C.bg}` }}
    >
      <span
        style={{
          fontFamily: MONO,
          fontSize: 11,
          color: reverse ? C.text : C.sky,
        }}
      >
        {left.split(".").pop()}
      </span>
      <span style={{ color: C.dim, fontSize: 11 }}>{reverse ? "←" : "→"}</span>
      <span
        style={{
          fontFamily: MONO,
          fontSize: 11,
          color: reverse ? C.sky : C.text,
        }}
      >
        {right.split(".").pop()}
      </span>
      {optional && (
        <span className="ml-auto" style={{ fontSize: 9.5, color: C.dim }}>
          optional
        </span>
      )}
    </button>
  );
}

function Empty({ text }) {
  return <div style={{ fontSize: 11, color: C.dim }}>{text}</div>;
}

function Minimap({ bbox, nodes, groups, view, size, onJump }) {
  const W = 190,
    H = 128,
    P = 8;
  const k = Math.min((W - P * 2) / bbox.w, (H - P * 2) / bbox.h);
  const tx = P - bbox.x * k + (W - P * 2 - bbox.w * k) / 2;
  const ty = P - bbox.y * k + (H - P * 2 - bbox.h * k) / 2;
  const vp = {
    x: -view.x / view.k,
    y: -view.y / view.k,
    w: size.w / view.k,
    h: size.h / view.k,
  };

  return (
    <div
      className="absolute rounded-lg overflow-hidden"
      style={{
        right: 16,
        bottom: 16,
        width: W,
        height: H,
        background: "rgba(4,6,12,.9)",
        border: `1px solid ${C.border}`,
      }}
    >
      <svg
        width={W}
        height={H}
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          onJump((e.clientX - r.left - tx) / k, (e.clientY - r.top - ty) / k);
        }}
      >
        <g transform={`translate(${tx} ${ty}) scale(${k})`}>
          {groups.map((g) => (
            <rect
              key={g.id}
              x={g.x}
              y={g.y}
              width={g.w}
              height={g.h}
              rx={6 / k}
              fill={g.color}
              fillOpacity={0.06}
              stroke={g.color}
              strokeOpacity={0.3}
              strokeWidth={1 / k}
            />
          ))}
          {nodes.map((n) => (
            <rect
              key={n.id}
              x={n.x}
              y={n.y}
              width={n.w}
              height={n.h}
              rx={3 / k}
              fill={MODULE_BY_ID.get(n.table.moduleId).color}
              fillOpacity={n.ghost ? 0.18 : 0.55}
            />
          ))}
          <rect
            x={vp.x}
            y={vp.y}
            width={vp.w}
            height={vp.h}
            fill={C.teal}
            fillOpacity={0.07}
            stroke={C.teal}
            strokeOpacity={0.7}
            strokeWidth={1.5 / k}
          />
        </g>
      </svg>
    </div>
  );
}
