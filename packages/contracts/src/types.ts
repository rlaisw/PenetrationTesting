/* Generated from packages/contracts/schemas. Do not edit by hand. */
export interface Approval {
  approval_id: string;
  slug: string;
  scope_hash: string;
  action: "recon" | "scan" | "verify" | "retest";
  approver: string;
  issued_at: string;
  expires_at: string;
  signature: string;
}

export type AuditEntry = {
  [k: string]: unknown;
} & {
  seq: number;
  prev_hash: string;
  entry_hash: string;
  correlation_id: string;
  timestamp: string;
  slug: string | "_system";
  actor: string;
  action: string;
  phase: ("recon" | "scan" | "verify" | "sop" | "report" | "retest") | null;
  input_hash: string | null;
  decision: "allow" | "deny";
  reason: string;
};

export interface Hint {
  hint_id: string;
  phase: "recon" | "scan" | "sop";
  slug: string;
  scope_hash: string;
  target: string;
  source_package: "strix-recon" | "strix-scan" | "cybermes" | "artex-scan";
  title: string;
  evidence_ref: string;
  detail: {};
  created_at: string;
  lane?: "recon" | "scan" | "scan-artex" | "sop";
  endpoint?: string;
  weakness_class?: string;
  sources?: string[];
}

export interface PhaseRun {
  phase_run_id: string;
  slug: string;
  scope_hash: string;
  phase: "recon" | "scan" | "verify";
  status: "running" | "completed" | "failed";
  started_at: string;
  finished_at: string | null;
  output_hash: string | null;
  error: {
    code: string;
    message: string;
  } | null;
}

/**
 * RFC 9457 problem document used by Gateway and Orchestrator.
 */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  code:
    | "invalid_payload"
    | "unauthenticated"
    | "forbidden"
    | "not_found"
    | "phase_conflict"
    | "stale_scope"
    | "approval_required"
    | "artifact_too_large"
    | "rate_limited"
    | "assessment_failed"
    | "audit_unavailable"
    | "storage_unavailable"
    | "assessment_timeout"
    | "internal_error";
  correlation_id: string;
  /**
   * @maxItems 100
   */
  errors?: {
    field: string;
    message: string;
  }[];
  [k: string]: unknown;
}

export interface ReportManifest {
  report_id: string;
  kind: "initial" | "retest";
  slug: string;
  scope_hash: string;
  /**
   * @minItems 2
   */
  phase_run_ids: [string, string, ...string[]];
  published_at: string;
  artifacts: {
    summary_md: Artifact;
    report_html: Artifact;
  };
  draft_included: boolean;
  excluded_unverified?: number;
  guidance?: {
    available: boolean;
  };
  scanners?: {
    strix?: {
      status: "ran" | "failed" | "disabled";
      candidates: number;
      confirmed: number;
    };
    artex?: {
      status: "ran" | "failed" | "disabled";
      candidates: number;
      confirmed: number;
    };
  };
}
export interface Artifact {
  path: string;
  sha256: string;
}

export interface Scope {
  scope_id: string;
  version: number;
  slug: string;
  /**
   * @minItems 1
   * @maxItems 100
   */
  targets: [string, ...string[]];
  /**
   * @maxItems 100
   */
  exclusions: string[];
  /**
   * @minItems 1
   */
  assessment_types: ["web" | "network" | "cloud-config", ...("web" | "network" | "cloud-config")[]];
  /**
   * @minItems 1
   * @maxItems 2
   */
  allowed_phases: ["recon" | "scan"] | ["recon" | "scan", "recon" | "scan"];
  window: {
    start: string;
    end: string;
  };
  created_by: string;
  created_at: string;
  scope_hash: string;
}

export interface VerifiedFinding {
  finding_id: string;
  slug: string;
  scope_hash: string;
  /**
   * @minItems 1
   */
  hint_ids: [string, ...string[]];
  title: string;
  description: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  target: string;
  endpoint: string;
  evidence_ref: string;
  verified_at: string;
  verifier: string;
  retest_status: ("still-reproducible" | "fixed" | "cannot-confirm") | null;
  verification_mode?: "independent" | "self-verified";
}

