/**
 * [owned] Bespoke web-side seam functions for the "cloud" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./cloud.seams.contract.md
 * for what each function below is expected to do.
 *
 * Both functions below are pure reads over the control-plane record. Neither
 * talks to real infrastructure — a live health check would replace
 * `instanceHealth` with a probe against the hypervisor/agent, and
 * `exposureRisk` with a policy-evaluation call. Keeping them pure means the
 * table stays renderable without a provisioning backend.
 */
import type { BucketDto, InstanceDto } from './cloud.schema';

/**
 * Operational read on an instance, derived from its lifecycle state alone.
 * `attention` marks the states a human should look at: a transition that has
 * stalled, or a stop that may be unintentional spend.
 */
export function instanceHealth(instance: InstanceDto): {
  status: 'healthy' | 'transitioning' | 'attention' | 'gone';
  detail: string;
} {
  switch (instance.state) {
    case 'RUNNING':
      return { status: 'healthy', detail: 'Running' };
    case 'PENDING':
      return { status: 'transitioning', detail: 'Launching — awaiting first heartbeat' };
    case 'STOPPING':
      return { status: 'transitioning', detail: 'Shutting down' };
    case 'STOPPED':
      // Stopped compute is free, but its attached volumes are not.
      return { status: 'attention', detail: 'Stopped — attached storage still billing' };
    case 'TERMINATED':
      return { status: 'gone', detail: 'Terminated' };
  }
}

/**
 * Data-exposure assessment for a bucket. Public access is the dominant factor;
 * unencrypted-at-rest and unversioned are aggravating, not sufficient alone.
 * Returns the reasons so a UI can explain the rating rather than just colour it.
 */
export function exposureRisk(bucket: BucketDto): {
  level: 'critical' | 'elevated' | 'low';
  reasons: string[];
} {
  const reasons: string[] = [];
  if (bucket.publicAccess) reasons.push('Publicly readable');
  if (!bucket.encrypted) reasons.push('Not encrypted at rest');
  if (!bucket.versioning) reasons.push('Versioning off — no recovery from overwrite');

  if (bucket.publicAccess && !bucket.encrypted) return { level: 'critical', reasons };
  if (bucket.publicAccess || !bucket.encrypted) return { level: 'elevated', reasons };
  return { level: 'low', reasons };
}
