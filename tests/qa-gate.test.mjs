import assert from 'node:assert/strict';
import test from 'node:test';
import { checkIcpeDeadlineConsistency, checkResolutionCount } from '../gates/qa-gate.mjs';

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
