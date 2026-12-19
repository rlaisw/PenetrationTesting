import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import fs from 'node:fs';
import { isIP } from 'node:net';
import { sha256 } from '@pt/contracts';
import type { Hint, VerifiedFinding } from '@pt/contracts';
import type { CallContext, Result, VerifyAdapter } from './types.js';

const execFileAsync = promisify(execFile);

export type ArtexClientOptions = {
  baseUrl: string;
  token?: string;
  username?: string;
  password?: string;
  pollMs?: number;
  stallMs?: number;
  timeoutMs?: number;
  proxyNetwork?: string;
  attachTimeoutMs?: number;
  dockerAttach?: (container: string, network: string) => Promise<boolean>;
};

type Company = { id?: number; ID?: number; name?: string; Name?: string };
type Task = {
  id?: string | number;
  ID?: string | number;
  status?: string;
  Status?: string;
  goals_met?: number;
  goals_total?: number;
};
type RawFinding = {
  name?: string;
  vulnclass?: string;
  summary?: string;
  severity?: string;
  status?: string;
  assets?: { label?: string }[];
};

export class ArtexClient implements VerifyAdapter {
  private token: string;
  private lastFailure: 'auth_failed' | 'transport_error' | 'bad_response' = 'transport_error';
  private lastAttachError: string | undefined;

  constructor(private readonly opts: ArtexClientOptions) {
    this.token = opts.token ?? '';
  }

  private async login(): Promise<boolean> {
    if (!this.opts.username || !this.opts.password) {
      this.lastFailure = 'auth_failed';
      return false;
    }
    try {
      const response = await fetch(`${this.opts.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: this.opts.username, password: this.opts.password })
      });
      if (!response.ok) {
        this.lastFailure = 'auth_failed';
        return false;
      }
      const data = (await response.json().catch(() => null)) as { token?: string } | null;
      if (!data?.token) {
        this.lastFailure = 'bad_response';
        return false;
      }
      this.token = data.token;
      return true;
    } catch {
      this.lastFailure = 'transport_error';
      return false;
    }
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response | null> {
    if (!this.token && !(await this.login())) return null;
    const call = () =>
      fetch(`${this.opts.baseUrl}${path}`, {
        ...init,
        headers: {
          ...(init.headers ?? {}),
          authorization: `Bearer ${this.token}`,
          'content-type': 'application/json'
        }
      }).catch(() => null);
    let response = await call();
    if (!response) {
      this.lastFailure = 'transport_error';
      return null;
    }
    if (response.status === 401 && (await this.login())) response = await call();
    if (!response) {
      this.lastFailure = 'transport_error';
      return null;
    }
    if (response.status === 401 || response.status === 403) this.lastFailure = 'auth_failed';
    return response;
  }

  private async companyId(slug: string): Promise<number | null> {
    const listed = await this.request('/api/companies');
    if (!listed?.ok) return null;
    const parsed = await listed.json().catch(() => null);
    if (!parsed) {
      this.lastFailure = 'bad_response';
      return null;
    }
    const companies = parsed as Company[];
    const existing = companies.find(
      (company) => (company.name ?? company.Name) === slug
    );
    if (existing) return existing.id ?? existing.ID ?? null;
    const created = await this.request('/api/companies', {
      method: 'POST',
      body: JSON.stringify({ name: slug })
    });
    if (!created?.ok) return null;
    const company = (await created.json().catch(() => null)) as Company | null;
    if (!company) {
      this.lastFailure = 'bad_response';
      return null;
    }
    return company.id ?? company.ID ?? null;
  }

  async verify(
    ctx: CallContext & { hints: Hint[] }
  ): Promise<Result<{ outputHash: string; findings: VerifiedFinding[] }>> {
    const company = await this.companyId(ctx.slug);
    if (!company) {
      return { ok: false, code: this.lastFailure, message: 'artex company lookup failed' };
    }

    const targets = [...new Set(ctx.hints.map((hint) => hint.target))].filter(Boolean);
    const scope = targets
      .map((target) => {
        let value = target;
        if (value.includes('://')) {
          try {
            value = new URL(value).hostname;
          } catch {
            value = '';
          }
        }
        if (value.includes('/')) return { kind: 'cidr', value };
        if (isIP(value)) return { kind: 'ip', value };
        return { kind: 'domain', value };
      })
      .filter((entry) => entry.value);
    if (scope.length) {
      await this.request(`/api/companies/${company}/scope`, {
        method: 'POST',
        body: JSON.stringify({ scope, reason: 'orchestrator verification' })
      });
    }

    const candidateLines = ctx.hints.map(
      (hint, index) => `${index + 1}. ${hint.title} @ ${hint.target}`
    );
    const created = await this.request('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        name: `${ctx.slug}-${ctx.scopeHash.slice(0, 8)}`,
        description: `Verify ${ctx.hints.length} findings for ${ctx.slug}`,
        goal: `Verify exactly these candidate findings for the approved scope ${ctx.scopeHash} on ${[
          ...new Set(ctx.hints.map((hint) => hint.target).filter(Boolean))
        ].join(', ')}. For each, confirm or reject with reproducible evidence; do not scan outside the approved scope and do not look for other findings. Verification is live against the target through the task's egress proxy; do not read local files or artifact paths. Candidates:\n${candidateLines.join('\n')}`,
        company_ids: [company],
        turbo: false,
        target_gate: true,
        timeout_seconds: Math.floor(ctx.timeoutMs / 1000)
      })
    });
    if (!created) return { ok: false, code: this.lastFailure, message: 'artex unreachable' };
    if (created.status === 401 || created.status === 403) {
      return { ok: false, code: 'auth_failed', message: 'artex auth failed' };
    }
    if (!created.ok) {
      return { ok: false, code: this.lastFailure, message: `artex task create ${created.status}` };
    }
    const task = await created.json().catch(() => null) as Task | null;
    if (!task) return { ok: false, code: 'bad_response', message: 'artex task response malformed' };
    const taskId = String(task.id ?? task.ID ?? '');
    if (!taskId) return { ok: false, code: 'invalid_output', message: 'artex task id missing' };
    await this.attachProxy(taskId);

    const deadline = Date.now() + (this.opts.timeoutMs ?? ctx.timeoutMs);
    const waited = await this.waitForTask(taskId, deadline);
    if (!waited.ok) return waited;
    const goalsMet = waited.value.goalsTotal > 0 && waited.value.goalsMet >= waited.value.goalsTotal;

    const listed = await this.request(`/api/exploration/findings?task=${taskId}`);
    if (!listed?.ok) {
      return { ok: false, code: this.lastFailure, message: 'artex findings export failed' };
    }
    const exported = await listed.json().catch(() => null);
    if (!Array.isArray(exported)) {
      return { ok: false, code: 'bad_response', message: 'artex findings payload malformed' };
    }
    const raw = exported as RawFinding[];
    // ARTEX exports a completed task's findings with triage status 'pending' by default;
    // the task only reaches this export path after its goals are met, so a pending
    // finding from it is the verifier's confirmed evidence.
    const CONFIRMED = ['confirmed', 'resolved', 'fixed', 'still-reproducible', 'still_reproducible'];
    const UNCONFIRMED = [
      'cannot-confirm',
      'cannot_confirm',
      'not-reproducible',
      'not_reproducible',
      'rejected',
      'false_positive',
      'false-positive',
      'ignored',
      'duplicate',
      'risk_accepted'
    ];
    const candidates = raw.filter((finding) => {
      const status = (finding.status ?? '').toLowerCase();
      // 'pending' is ARTEX's default triage state for findings filed by a completed
      // task; it only counts as confirmed when the task reports every goal met.
      return CONFIRMED.includes(status) || UNCONFIRMED.includes(status) || status === 'pending';
    });
    const findings: VerifiedFinding[] = [];
    for (const finding of candidates) {
      const target = finding.assets?.[0]?.label ?? '';
      const byClass = (finding.vulnclass ?? '').trim().toLowerCase();
      const targetMatches = ctx.hints.filter(
        (hint) => hint.target === target || target.includes(hint.target)
      );
      const classMatches =
        byClass === ''
          ? []
          : targetMatches.filter(
              (hint) => (hint.weakness_class ?? '').trim().toLowerCase() === byClass
            );
      const matching = classMatches.length > 0 ? classMatches : targetMatches;
      if (matching.length === 0) continue;
      findings.push({
        finding_id: randomUUID(),
        slug: ctx.slug,
        scope_hash: ctx.scopeHash,
        hint_ids: matching.map((hint) => hint.hint_id) as [string, ...string[]],
        title: (finding.name ?? finding.vulnclass ?? 'Verified finding').slice(0, 200),
        description: (finding.summary ?? '').slice(0, 2000),
        severity: (['critical', 'high', 'medium', 'low', 'info'].includes(finding.severity ?? '')
          ? finding.severity
          : 'info') as VerifiedFinding['severity'],
        target,
        endpoint: '',
        evidence_ref: `artex:task/${taskId}`,
        verified_at: new Date().toISOString(),
        verifier: 'artex',
        retest_status:
          CONFIRMED.includes((finding.status ?? '').toLowerCase()) ||
          ((finding.status ?? '').toLowerCase() === 'pending' && goalsMet)
            ? 'still-reproducible'
            : 'cannot-confirm'
      });
    }
    return { ok: true, value: { outputHash: sha256(findings), findings } };
  }



  private async attachProxy(taskId: string): Promise<void> {
    const network = this.opts.proxyNetwork;
    if (!network) return;
    const container = `artex-egress-${taskId}`;
    const attach =
      this.opts.dockerAttach ??
      (async (name: string, net: string): Promise<boolean> => {
        try {
          await execFileAsync('docker', ['network', 'connect', net, name]);
          return true;
        } catch (error) {
          this.lastAttachError = (error as Error).message.split('\n')[0];
          return /already exists/i.test(this.lastAttachError);
        }
      });
    const deadline = Date.now() + (this.opts.attachTimeoutMs ?? 120_000);
    while (Date.now() < deadline) {
      if (await attach(container, network)) {
        console.warn(`artex_egress_attach task=${taskId} network=${network}`);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    console.warn(
      `artex_egress_attach_failed task=${taskId} network=${network} reason=${this.lastAttachError ?? 'timeout'}`
    );
  }

  private async waitForTask(
    taskId: string,
    deadline: number
  ): Promise<Result<{ status: string; goalsMet: number; goalsTotal: number }>> {
    let status = '';
    let lastTokens = -1;
    let frozenSince = Date.now();
    let resumes = 0;
    while (Date.now() < deadline) {
      const polled = await this.request(`/api/tasks/${taskId}`);
      if (!polled) return { ok: false, code: this.lastFailure, message: 'artex poll failed' };
      if (!polled.ok) return { ok: false, code: this.lastFailure, message: `artex poll ${polled.status}` };
      const current = (await polled.json().catch(() => null)) as Task | null;
      if (!current) return { ok: false, code: 'bad_response', message: 'artex task status malformed' };
      status = (current.status ?? current.Status ?? '').toLowerCase();
      if (['done', 'succeeded', 'completed'].includes(status)) {
        return {
          ok: true,
          value: {
            status,
            goalsMet: Number(current.goals_met ?? 0),
            goalsTotal: Number(current.goals_total ?? 0)
          }
        };
      }
      if (['failed', 'timeout', 'cancelled'].includes(status)) {
        return {
          ok: false,
          code: status === 'timeout' ? 'timeout' : 'transport_error',
          message: `artex task ${status}`
        };
      }
      const progress = current as unknown as {
        tokens?: { input_tokens?: number };
        in_flight?: number;
      };
      const tokens = Number(progress.tokens?.input_tokens ?? 0);
      const inFlight = Number(progress.in_flight ?? 0);
      if (inFlight === 0 && tokens === lastTokens) {
        if (Date.now() - frozenSince >= (this.opts.stallMs ?? 120_000) && resumes < 3) {
          resumes += 1;
          const control = await this.request(`/api/tasks/${taskId}/control`, {
            method: 'POST',
            body: JSON.stringify({ action: 'resume' })
          });
          if (!control?.ok) {
            await this.request(`/api/tasks/${taskId}/control`, {
              method: 'POST',
              body: JSON.stringify({ action: 'resume_planning' })
            });
          }
          console.warn(`artex_resume task=${taskId} attempt=${resumes}`);
          frozenSince = Date.now();
        }
      } else {
        lastTokens = tokens;
        frozenSince = Date.now();
      }
      await new Promise((resolve) => setTimeout(resolve, this.opts.pollMs ?? 1000));
    }
    return { ok: false, code: 'timeout', message: 'artex task timed out' };
  }

  async scan(
    ctx: CallContext & { assetsManifestPath: string }
  ): Promise<Result<{ outputHash: string; hints: Hint[] }>> {
    const company = await this.companyId(ctx.slug);
    if (!company) {
      return { ok: false, code: this.lastFailure, message: 'artex company lookup failed' };
    }
    let targets: string[] = [];
    try {
      const manifest = JSON.parse(fs.readFileSync(ctx.assetsManifestPath, 'utf8')) as { targets?: string[] };
      targets = (manifest.targets ?? []).filter(Boolean);
    } catch {
      targets = [];
    }
    if (targets.length === 0) {
      return { ok: false, code: 'invalid_output', message: 'no scan targets in recon manifest' };
    }
    const created = await this.request('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        name: `${ctx.slug}-scan-${ctx.scopeHash.slice(0, 8)}`,
        description: `Read-only discovery for ${ctx.slug}`,
        goal: `Perform a single read-only discovery pass for the approved scope ${ctx.scopeHash}. Targets under test: ${targets.join(', ')}. First confirm the target answers through the task egress proxy; if it does not, wait and retry up to three times before concluding. Report at most 12 candidate weaknesses with target, endpoint, and weakness class, then stop. Record every candidate as a finding (vulnerability) in this task's findings tool, not only as a fact, so it can be exported. Do not verify findings, do not exploit or change state, do not re-scan, and stay inside scope.`,
        company_ids: [company],
        turbo: false,
        target_gate: true,
        timeout_seconds: Math.floor(ctx.timeoutMs / 1000)
      })
    });
    if (!created) return { ok: false, code: this.lastFailure, message: 'artex unreachable' };
    if (created.status === 401 || created.status === 403) {
      return { ok: false, code: 'auth_failed', message: 'artex auth failed' };
    }
    if (!created.ok) {
      return { ok: false, code: this.lastFailure, message: `artex task create ${created.status}` };
    }
    const task = (await created.json().catch(() => null)) as Task | null;
    if (!task) return { ok: false, code: 'bad_response', message: 'artex task response malformed' };
    const taskId = String(task.id ?? task.ID ?? '');
    if (!taskId) return { ok: false, code: 'invalid_output', message: 'artex task id missing' };
    await this.attachProxy(taskId);

    const deadline = Date.now() + (this.opts.timeoutMs ?? ctx.timeoutMs);
    const waited = await this.waitForTask(taskId, deadline);
    if (!waited.ok) return waited;

    const listed = await this.request(`/api/exploration/findings?task=${taskId}`);
    if (!listed?.ok) return { ok: false, code: this.lastFailure, message: 'artex findings export failed' };
    const exported = await listed.json().catch(() => null);
    if (!Array.isArray(exported)) {
      return { ok: false, code: 'bad_response', message: 'artex findings payload malformed' };
    }
    const raw = exported as RawFinding[];
    const hints: Hint[] = [];
    for (const finding of raw) {
      const target = finding.assets?.[0]?.label ?? '';
      if (!target) continue;
      hints.push({
        hint_id: randomUUID(),
        phase: 'scan',
        lane: 'scan-artex',
        slug: ctx.slug,
        scope_hash: ctx.scopeHash,
        target,
        source_package: 'artex-scan',
        title: (finding.name ?? finding.vulnclass ?? 'ARTEX finding').slice(0, 200),
        evidence_ref: `artex:task/${taskId}`,
        detail: {
          description: (finding.summary ?? '').slice(0, 2000),
          severity: finding.severity ?? 'info'
        },
        endpoint: '',
        weakness_class: (finding.vulnclass ?? '').slice(0, 100),
        sources: ['artex-scan'],
        created_at: new Date().toISOString()
      });
    }
    return { ok: true, value: { outputHash: sha256(hints), hints } };
  }
}
