import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(path.join(root, 'config', 'core_audit.json'), 'utf8'));
const workflow = JSON.parse((await readFile(
  path.join(root, 'cortex_workflows', '03_cortex_desk_telegram_hitl.json'),
  'utf8'
)).replace(/^\uFEFF/, ''));
const node = workflow.nodes.find(({ name }) => name === 'Préparer contenu révisé');
const code = node.parameters.jsCode;

function normalizeReport(input, mission = {}) {
  const start = code.indexOf('  const normalizationRules =');
  const end = code.indexOf('  const ref = String(mission.reference_mission', start);
  assert.ok(start >= 0 && end > start, 'normalization block is present before HTML construction');
  const block = code.slice(start, end);
  const script = new vm.Script(`(function (mission, inputText) {\nconst coreAuditConfig = mission.core_audit_config || CORE_AUDIT_CONFIG;\nlet rawMd = inputText;\n${block}\nreturn rawMd;\n})`);
  return script.runInNewContext({ CORE_AUDIT_CONFIG: config })(mission, input);
}

test('revision workflow normalizes RCCM and NINEA even for legacy webhook payloads', () => {
  assert.equal(
    normalizeReport('RCCM SN STL 2026 8768; ΝΙΝΕΑ'),
    'RCCM SN STL 2026 B768; NINEA'
  );
});

test('revision workflow applies all required legal and currency normalizations before fullHtml', () => {
  const reductionIndex = code.indexOf('rawMd = normalizationRules.reduce');
  const htmlIndex = code.indexOf('let fullHtml =');
  assert.ok(reductionIndex >= 0 && reductionIndex < htmlIndex);
  const normalized = normalizeReport('RCCM SN STL 2026 8768; ΝΙΝΕΑ; Μ€');
  assert.equal(normalized, 'RCCM SN STL 2026 B768; NINEA; M€');
});
