import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyAuditDiagnostics,
  checkFinancialConsistency,
  checkIcpeDeadlineConsistency,
  checkResolutionCount,
  checkSha256Consistency
} from '../gates/qa-gate.mjs';

function report(chapter12, chapter20) {
  return `<div id="chap-12">${chapter12}</div><div id="chap-20">${chapter20}</div>`;
}

test('requires five sequential Chapter 20 resolutions and a matching declared count', () => {
  const resolutions = 'R-01 R-02 R-03 R-04 R-05';
  assert.deepEqual(checkResolutionCount(report('', `${resolutions}. Cinq résolutions.`)), []);
  assert.ok(checkResolutionCount(report('', `${resolutions}. Quatre résolutions.`)).length > 0);
  assert.ok(checkResolutionCount(report('', 'R-01 R-02 R-03 R-04.')).length > 0);
});

test('blocks a different ICPE deadline in Chapter 12 and resolution R-02', () => {
  const sameDeadline = report('ICPE: dépôt sous 90 jours.', 'R-02: dépôt ICPE sous 90 jours. R-03: suivi.');
  const differentDeadline = report('ICPE: dépôt sous 90 jours.', 'R-02: dépôt ICPE sous 60 jours. R-03: suivi.');
  assert.deepEqual(checkIcpeDeadlineConsistency(sameDeadline), []);
  assert.match(checkIcpeDeadlineConsistency(differentDeadline).join(' '), /differs/);
});

test('allows an absent ICPE deadline only when it is absent from both locations', () => {
  const bothAbsent = report('L’autorisation environnementale reste à confirmer.', 'R-02: poursuivre les échanges avec l’autorité.');
  const oneSided = report('ICPE: dépôt sous 90 jours.', 'R-02: poursuivre les échanges avec l’autorité.');
  assert.deepEqual(checkIcpeDeadlineConsistency(bothAbsent), []);
  assert.ok(checkIcpeDeadlineConsistency(oneSided).length > 0);
});

test('fails when the cover and closing SHA-256 fingerprints differ', () => {
  const html = '<div class="seal-hash">' + 'a'.repeat(64) +
    '</div><div class="seal-hash seal-hash-close">' + 'b'.repeat(64) + '</div>';
  assert.match(checkSha256Consistency(html, '02').join(' '), /differs/);
  assert.deepEqual(checkSha256Consistency(
    '<div class="seal-hash">' + 'a'.repeat(64) + '</div><div class="seal-hash seal-hash-close">' + 'a'.repeat(64) + '</div>',
    '02'
  ), []);
});

test('classifies editorial checks as WARN and evidence-integrity failures as HARD_FAIL', () => {
  assert.equal(classifyAuditDiagnostics([]).status, 'PASS');
  const warning = classifyAuditDiagnostics(['ICPE deadline differs between Chapter 12 and resolution R-02']);
  assert.equal(warning.status, 'WARN');
  assert.equal(warning.warnings[0].severity, 'WARN');
  assert.equal(warning.warnings[0].chapter, '12');

  const hardFail = classifyAuditDiagnostics([
    'Required legal identity field missing: rccm',
    'SHA-256 fingerprint differs between cover and closing'
  ]);
  assert.equal(hardFail.status, 'HARD_FAIL');
  assert.equal(hardFail.hardFailures.length, 2);
});

test('blocks inconsistent Option B financial values and malformed financial tables', () => {
  const conflicting = [
    '<div id="chap-07"><table><tr><th>Indicateur</th><th>Option B</th></tr><tr><td>Résultat Net</td><td>542,01</td></tr><tr><td>CAPEX</td><td>850,00</td></tr></table></div>',
    '<div id="chap-15"><table><tr><th>Indicateur</th><th>Option B</th></tr><tr><td>Résultat Net</td><td>451,50</td></tr></table></div>',
    '<div id="chap-17"><table><tr><th>Indicateur</th><th>Option B</th></tr><tr><td>CAPEX</td><td>1850,00</td></tr></table></div>'
  ].join('');
  assert.match(checkFinancialConsistency(conflicting).join(' '), /Résultat Net/);
  assert.match(checkFinancialConsistency(conflicting).join(' '), /CAPEX/);

  const signedConflict = [
    '<div id="chap-07"><table><tr><th>Indicateur</th><th>Option B</th><th>Unité</th></tr><tr><td>Résultat Net</td><td>-451,50</td><td>M FCFA</td></tr></table></div>',
    '<div id="chap-15"><table><tr><th>Indicateur</th><th>Option B</th><th>Unité</th></tr><tr><td>Résultat Net</td><td>451,50</td><td>M FCFA</td></tr></table></div>'
  ].join('');
  assert.match(checkFinancialConsistency(signedConflict).join(' '), /Résultat Net/);

  const malformed = '<div id="chap-07"><table><tr><td>Résultat Net</td><td>542.01</td><td>465,50</td></tr></table>1 20,00</div>';
  assert.match(checkFinancialConsistency(malformed).join(' '), /Truncated financial amount/);
  assert.match(checkFinancialConsistency(malformed).join(' '), /Mixed decimal separators/);
});

test('accepts nearest-unit rounding and equivalent explicit M FCFA/M€ amounts', () => {
  const rounded = [
    '<div id="chap-07"><table><tr><th>Indicateur</th><th>Option B</th><th>Unité</th></tr><tr><td>Résultat Net</td><td>451,50</td><td>M FCFA</td></tr></table></div>',
    '<div id="chap-15"><table><tr><th>Indicateur</th><th>Option B</th><th>Unité</th></tr><tr><td>Résultat Net</td><td>452,00</td><td>M FCFA</td></tr></table></div>'
  ].join('');
  assert.deepEqual(checkFinancialConsistency(rounded), []);

  const converted = [
    '<div id="chap-07"><table><tr><th>Indicateur</th><th>Option B (M FCFA)</th></tr><tr><td>Résultat Net</td><td>542,01</td></tr></table></div>',
    '<div id="chap-15"><table><tr><th>Indicateur</th><th>Option B (M€)</th></tr><tr><td>Résultat Net</td><td>0,8263</td></tr></table></div>'
  ].join('');
  assert.deepEqual(checkFinancialConsistency(converted), []);
});

test('requires a declared resolution count to equal the resolution IDs present', () => {
  const mismatch = report('', 'R-01 R-02 R-03 R-04. Cinq résolutions.');
  assert.match(checkResolutionCount(mismatch).join(' '), /does not match/);
});
