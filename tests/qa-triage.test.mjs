import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(path.join(root, 'config', 'core_audit.json'), 'utf8'));
const preGateSource = await readFile(path.join(root, 'cortex_scripts', '02-cortex-pre-gate.js'), 'utf8');
const blockSource = await readFile(path.join(root, 'cortex_scripts', '02-cortex-qa-block.js'), 'utf8');
const hash = 'a'.repeat(64);

function runNodeScript(source, input) {
  const context = {
    $input: { item: { json: input, binary: { data: { fileName: 'report.pdf' } } } }
  };
  return new vm.Script(`(function () {\n${source}\n})()`).runInNewContext(context);
}

function reportHtml({ mismatchedHash = false, financialConflict = false } = {}) {
  const chapter15NetIncome = financialConflict ? '451,50' : '542,01';
  return [
    '<!DOCTYPE html><html><body>',
    `<div class="seal-hash">${hash}</div>`,
    `<div class="seal-hash seal-hash-close">${mismatchedHash ? 'b'.repeat(64) : hash}</div>`,
    '<p>e-META LABS SASU — RCCM SN STL 2026 8768 — ΝΙΝΕΑ 012887553 — Μ€</p>',
    '<div id="chap-07"><table><tr><th>Indicateur</th><th>Option B (M FCFA)</th></tr><tr><td>Résultat Net</td><td>542,01</td></tr></table></div>',
    `<div id="chap-15"><table><tr><th>Indicateur</th><th>Option B (M FCFA)</th></tr><tr><td>Résultat Net</td><td>${chapter15NetIncome}</td></tr></table></div>`,
    '<div id="chap-17"><table><tr><th>Indicateur</th><th>Option B (M FCFA)</th></tr><tr><td>CAPEX</td><td>1 850,00</td></tr></table></div>',
    '</body></html>'
  ].join('');
}

function runPreGate(options) {
  return runNodeScript(preGateSource, {
    core_audit_config: config,
    palier_mandat: 'Palier_2_Certifie',
    htmlContent: reportHtml(options)
  }).json;
}

test('pre-gate applies canonical identity repairs and injects one financial truth table', () => {
  const result = runPreGate({});
  assert.equal(result.pre_gate.status, 'PASS');
  assert.equal(result.htmlContent.includes('2026 B768'), true);
  assert.equal(result.htmlContent.includes('NINEA 012887553'), true);
  assert.equal(result.htmlContent.includes('M€'), true);
  assert.ok(result.pre_gate.repairs.some(({ rule_id }) => rule_id === 'INCORRECT_RCCM_SUFFIX'));
  assert.equal(result.financial_truth.metrics.netIncome.canonical_value_mfcfa, 542.01);
  assert.equal(result.financial_truth.metrics.capex.canonical_value_mfcfa, 1850);
});

test('pre-gate returns structured WARN diagnostics for financial conflicts', () => {
  const result = runPreGate({ financialConflict: true });
  assert.equal(result.pre_gate.status, 'WARN');
  const issue = result.pre_gate.warnings.find(({ rule_id }) => rule_id === 'FINANCIAL_OPTION_B_NET_INCOME_CONFLICT');
  assert.ok(issue);
  assert.equal(issue.severity, 'WARN');
  assert.equal(issue.chapter, '07/15');
  assert.match(issue.excerpt, /542\.01 vs 451\.50/);
  assert.equal(result.financial_truth.metrics.netIncome.canonical_value_mfcfa, null);
});

test('pre-gate hard-fails a SHA-256 cover/closing mismatch', () => {
  const result = runPreGate({ mismatchedHash: true });
  assert.equal(result.pre_gate.status, 'HARD_FAIL');
  assert.ok(result.pre_gate.hard_failures.some(({ rule_id }) => rule_id === 'SHA256_COVER_CLOSING_MISMATCH'));
});

test('block node returns a structured hard-fail payload and preserves the PDF binary', () => {
  const binary = { data: { fileName: 'report.pdf' } };
  const result = runNodeScript(blockSource, {
    quality_gate_status: 'HARD_FAIL',
    quality_gate_diagnostics: [{
      rule_id: 'SHA256_COVER_CLOSING_MISMATCH',
      chapter: null,
      severity: 'HARD_FAIL',
      excerpt: 'Cover and closing hashes differ.'
    }],
    quality_gate_reasons: ['SHA mismatch'],
    reference_mission: 'MIS-2026-0086',
    quality_score: 80
  });
  assert.equal(result.json.status, 'blocked');
  assert.equal(result.json.blocking_payload.code, 'QUALITY_GATE_HARD_FAIL');
  assert.equal(result.json.blocking_payload.reference_mission, 'MIS-2026-0086');
  assert.equal(result.json.blocking_payload.hard_failures[0].rule_id, 'SHA256_COVER_CLOSING_MISMATCH');
  assert.deepEqual(result.binary, binary);
});
