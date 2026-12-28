#!/usr/bin/env node
// Writes a synthetic Claude Code config dir (transcripts + .claude.json) for cctop demos.
// Usage: node gen-demo.mjs [--out <dir>] [--now <ISO time>] [--seed <n>] [--days <n>]
import { mkdirSync, rmSync, renameSync, writeFileSync, utimesSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({
  options: {
    out: { type: 'string', default: join(here, 'demo-claude') },
    now: { type: 'string' },
    seed: { type: 'string', default: '9' },
    days: { type: 'string', default: '60' },
  },
});

const NOW = args.now ? Date.parse(args.now) : Date.now();
const DAYS = Number(args.days);
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

// mulberry32: same seed, same data.
let state = Number(args.seed) >>> 0;
function rand() {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (a, b) => a + rand() * (b - a);
const int = (a, b) => Math.floor(between(a, b + 1));
const chance = (p) => rand() < p;
function pick(weights) {
  const entries = Object.entries(weights);
  let r = rand() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [k, w] of entries) if ((r -= w) <= 0) return k;
  return entries.at(-1)[0];
}
const hex = (n) => Array.from({ length: n }, () => int(0, 15).toString(16)).join('');
const uuid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
const msgId = () => `msg_01${hex(22)}`;
const reqId = () => `req_011${hex(21)}`;
const toolId = () => `toolu_01${hex(22)}`;

const HOME = '/Users/dev/code';
const PROJECTS = { 'api-gateway': 30, 'web-app': 26, infra: 14, 'docs-site': 9, 'billing-service': 12, 'mobile-app': 9 };
const SESSION_MODEL = { 'claude-opus-5-5': 82, 'claude-sonnet-5-5': 13, 'claude-fable-5-1': 5 };
const SKILLS = {
  'writing-plans': 14, 'review-pr': 13, tdd: 11, debug: 10, changelog: 6, 'release-notes': 4,
  'db-migrations': 5, 'ops:deploy-check': 4, 'docs:api-reference': 3, 'grill-me': 3,
  'incident-report': 2, 'perf-profile': 2, 'ui:screenshot-diff': 2, 'dependency-upgrade': 2, 'standup-notes': 3,
  'sql-explain': 1.5, 'k8s:rollout': 1.5, 'security-review': 1, 'commit-message': 4,
  'api-contract-check': 1.5, 'flaky-test-hunt': 1.5, 'docs:tutorial': 1, 'refactor-plan': 2, 'onboarding-notes': 0.8,
  'ops:log-triage': 1.5, 'ui:accessibility-audit': 1, 'terraform-plan': 1.5, 'bisect': 1, 'pr-description': 3,
  'migration-dry-run': 1, 'release:tag': 0.8,
};
// Typed as slash commands by the user; must be in skillUsage or contain ':' to count.
const TYPED = { 'review-pr': 5, 'ops:deploy-check': 3, changelog: 2, 'release-notes': 2, 'standup-notes': 3 };
const TOOLS = {
  Bash: 40, Read: 22, Edit: 16, Grep: 9, Write: 4, Glob: 4, TodoWrite: 3, WebFetch: 1, WebSearch: 0.6,
  ToolSearch: 1.2, AskUserQuestion: 0.3, NotebookEdit: 0.1, mcp__sentry__get_issue: 0.5,
  mcp__github__get_pull_request: 3, mcp__github__create_review_comment: 1.5, mcp__github__search_code: 1,
  mcp__linear__get_issue: 1.6, mcp__linear__update_issue: 0.8,
};
const AGENTS = {
  Explore: { weight: 50, model: 'claude-haiku-4-5', turns: [6, 22] },
  'general-purpose': { weight: 24, model: 'claude-opus-5-5', turns: [10, 40] },
  'code-reviewer': { weight: 16, model: 'claude-opus-5-5', turns: [8, 26] },
  Plan: { weight: 10, model: 'claude-sonnet-5-5', turns: [6, 18] },
};
const AGENT_TOOLS = { Read: 40, Grep: 25, Glob: 15, Bash: 18, WebFetch: 2 };

const out = args.out;
const tmp = `${out}.tmp-${process.pid}`;
rmSync(tmp, { recursive: true, force: true });

const skillCounts = {};
const files = []; // { path, lines, mtime }

function usage(contextTokens, model) {
  const small = model.includes('haiku');
  const write = chance(0.15) ? int(4_000, 22_000) : int(300, 3_500);
  return {
    input_tokens: int(3, small ? 40 : 18),
    cache_creation_input_tokens: write,
    cache_read_input_tokens: contextTokens,
    output_tokens: chance(0.2) ? int(1_200, 6_000) : int(60, 900),
    cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: write },
    service_tier: 'standard',
  };
}

let produced = 0;

function assistantLine({ ts, session, cwd, model, content, context, sidechain, agentId, skill }) {
  const u = usage(context, model);
  produced += u.input_tokens + u.output_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens;
  return JSON.stringify({
    parentUuid: uuid(),
    isSidechain: sidechain,
    userType: 'external',
    cwd,
    sessionId: session,
    version: '2.4.12',
    gitBranch: 'main',
    ...(agentId && { agentId }),
    ...(skill && { attributionSkill: skill }),
    message: { id: msgId(), type: 'message', role: 'assistant', model, content, stop_reason: content.some((c) => c.type === 'tool_use') ? 'tool_use' : 'end_turn', usage: u },
    requestId: reqId(),
    type: 'assistant',
    uuid: uuid(),
    timestamp: new Date(ts).toISOString(),
  });
}

function toolBlock(name, input = {}) {
  return { type: 'tool_use', id: toolId(), name, input };
}

function subagent({ start, session, cwd, dir, type }) {
  const spec = AGENTS[type];
  const agentId = hex(8);
  const turns = int(...spec.turns);
  const lines = [];
  let ts = start;
  let context = int(9_000, 16_000);
  for (let i = 0; i < turns && ts < NOW; i++) {
    const content = chance(0.85) ? [toolBlock(pick(AGENT_TOOLS))] : [{ type: 'text', text: '' }];
    lines.push(assistantLine({ ts, session, cwd, model: spec.model, content, context, sidechain: true, agentId }));
    context += int(800, 4_000);
    ts += int(4, 25) * 1000;
  }
  if (lines.length) files.push({ path: join(dir, session, 'subagents', `agent-${agentId}.jsonl`), lines, mtime: ts });
  return ts;
}

function session(start, intensity) {
  const project = pick(PROJECTS);
  const cwd = `${HOME}/${project}`;
  const dir = join(tmp, 'projects', cwd.replaceAll('/', '-'));
  const id = uuid();
  const model = pick(SESSION_MODEL);
  const turns = Math.round(int(40, 170) * intensity);
  const lines = [];
  let ts = start;
  let context = int(22_000, 34_000);
  let skill = null;
  let skillLeft = 0;

  if (chance(0.22)) {
    const name = pick(TYPED);
    lines.push(JSON.stringify({
      parentUuid: null, isSidechain: false, userType: 'external', cwd, sessionId: id, version: '2.4.12', gitBranch: 'main', type: 'user',
      message: { role: 'user', content: `<command-name>/${name}</command-name>\n<command-message>${name}</command-message>\n<command-args></command-args>` },
      uuid: uuid(), timestamp: new Date(ts).toISOString(),
    }));
    skill = name;
    skillCounts[name] = (skillCounts[name] ?? 0) + 1;
    skillLeft = int(10, 40);
    ts += 2000;
  }
  const agentTurns = new Set(Array.from({ length: chance(0.6) ? int(1, 4) : 0 }, () => int(1, turns)));

  for (let i = 0; i < turns && ts < NOW; i++) {
    const content = [{ type: 'text', text: '' }];
    if (!skill && chance(0.03)) {
      skill = pick(SKILLS);
      skillLeft = int(8, 45);
      content.push(toolBlock('Skill', { skill }));
      skillCounts[skill] = (skillCounts[skill] ?? 0) + 1;
    } else if (agentTurns.has(i)) {
      const type = pick(Object.fromEntries(Object.entries(AGENTS).map(([k, v]) => [k, v.weight])));
      const n = chance(0.3) ? int(2, 3) : 1;
      let end = ts;
      for (let k = 0; k < n; k++) {
        content.push(toolBlock('Agent', { subagent_type: type, description: '' }));
        end = Math.max(end, subagent({ start: ts + 1500, session: id, cwd, dir, type }));
      }
      lines.push(assistantLine({ ts, session: id, cwd, model, content, context, sidechain: false, skill: skillLeft > 0 ? skill : null }));
      ts = end + 3000;
      context += int(1_500, 6_000);
      continue;
    } else if (chance(0.78)) {
      content.push(toolBlock(pick(TOOLS)));
      if (chance(0.18)) content.push(toolBlock(pick(TOOLS)));
    }
    lines.push(assistantLine({ ts, session: id, cwd, model, content, context, sidechain: false, skill: skillLeft > 0 ? skill : null }));
    if (skillLeft > 0 && --skillLeft === 0) skill = null;
    context += int(400, 3_200);
    // Auto-compact near the window.
    if (context > 170_000) context = int(30_000, 45_000);
    ts += int(6, 70) * 1000 + (chance(0.08) ? int(1, 6) * MIN : 0);
  }
  if (lines.length) files.push({ path: join(dir, `${id}.jsonl`), lines, mtime: ts });
}

function localMidnight(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

const today = localMidnight(NOW);
const M = 1_000_000;
for (let back = DAYS - 1; back >= 0; back--) {
  const day = new Date(today - back * DAY + 12 * HOUR);
  const midnight = localMidnight(day.getTime());
  const weekday = day.getDay();
  let target;
  if (weekday === 6) target = chance(0.55) ? between(12, 45) * M : 0;
  else if (weekday === 0) target = chance(0.4) ? between(6, 28) * M : 0;
  else target = between(85, 145) * M * (weekday === 5 ? 0.8 : 1);
  // Session sizes vary a lot, so add sessions until the day reaches its target.
  let total = 0;
  for (let n = 0; total < target && n < 40; n++) {
    const weekend = weekday === 0 || weekday === 6;
    const hour = weekend ? between(10, 21) : chance(0.88) ? between(8.3, 18.5) : between(19, 23);
    const start = midnight + hour * HOUR;
    if (start >= NOW) {
      total += 10 * M; // a session that has not happened yet still fills the plan
      continue;
    }
    const before = produced;
    session(start, weekend ? between(0.4, 0.8) : between(0.8, 1.2));
    total += produced - before;
  }
}

for (const f of files) {
  mkdirSync(dirname(f.path), { recursive: true });
  writeFileSync(f.path, f.lines.join('\n') + '\n');
  const t = new Date(Math.min(f.mtime, NOW));
  utimesSync(f.path, t, t);
}

// Lifetime counts outlive the 60 days of transcripts.
const skillUsage = {};
for (const name of new Set([...Object.keys(SKILLS), ...Object.keys(TYPED)])) {
  const count = Math.round((skillCounts[name] ?? 0) * between(1.4, 2.2)) + int(2, 12);
  skillUsage[name] = { usageCount: count, lastUsedAt: NOW - int(1, 48) * HOUR };
}
const iso = (ts) => new Date(ts).toISOString();
const claudeJson = {
  numStartups: 412,
  cachedUsageUtilization: {
    fetchedAtMs: NOW - 4 * MIN,
    utilization: {
      five_hour: { utilization: 38, resets_at: iso(NOW + 2 * HOUR + 14 * MIN) },
      seven_day: { utilization: 22, resets_at: iso(NOW + 3 * DAY + 6 * HOUR) },
      extra_usage: { is_enabled: false },
      limits: [
        { kind: 'session', group: 'session', percent: 38, resets_at: iso(NOW + 2 * HOUR + 14 * MIN), is_active: true },
        { kind: 'weekly_all', group: 'weekly', percent: 22, resets_at: iso(NOW + 3 * DAY + 6 * HOUR), is_active: false },
        { kind: 'weekly_scoped', group: 'weekly', percent: 9, resets_at: iso(NOW + 3 * DAY + 6 * HOUR), scope: { model: { display_name: 'Fable' } } },
      ],
    },
  },
  skillUsage,
};
writeFileSync(join(tmp, '.claude.json'), JSON.stringify(claudeJson, null, 2));
writeFileSync(join(tmp, '.generated'), `${iso(NOW)}\n`);

// Swap in place so a concurrent reader sees either the old or the new dir.
const old = `${out}.old-${process.pid}`;
if (existsSync(out)) renameSync(out, old);
renameSync(tmp, out);
rmSync(old, { recursive: true, force: true });

const lines = files.reduce((s, f) => s + f.lines.length, 0);
process.stderr.write(`demo-claude: ${files.length} files, ${lines} records, now=${iso(NOW)} -> ${out}\n`);
