import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { validateAudit } from '../gates/qa-gate.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(path.join(root, 'config', 'core_audit.json'), 'utf8'));
const renderer = await readFile(path.join(root, 'cortex_scripts', '02-cortex-assemblage-html.js'), 'utf8');

function renderResult(report, coreAuditConfig = config) {
  const metadata = {
    core_audit_config: coreAuditConfig,
    reference_mission: 'MIS-2026-0086',
    mission_nom: 'Entreprise test',
    palier_mandat: 'Palier_2_Certifie',
    langue: 'fr',
    devise: 'EUR',
    empreinte_sha256: 'a'.repeat(64),
    mission_contexte: 'Données financières sources exprimées en M FCFA.',
    secteur_mandat: 'Agro-industrie',
    zone_geographique: 'Sénégal'
  };
  const context = {
    $input: { item: { json: { candidates: [{ content: { parts: [{ text: report }] } }] } } },
    $: () => ({ first: () => ({ json: metadata }) })
  };
  const wrapped = `(function () {\n${renderer}\n})()`;
  return new vm.Script(wrapped).runInNewContext(context).json;
}

function render(report, coreAuditConfig = config) {
  return renderResult(report, coreAuditConfig).htmlContent;
}

function sampleReport() {
  const chapters = [];
  for (let chapter = 1; chapter <= 20; chapter += 1) {
    chapters.push(`## ${chapter}. Chapitre ${chapter}`);
    if (chapter === 7) {
      chapters.push(
        'RCCM SN STL 2026 8768; ΝΙΝΕΑ; 1-18°C; 1 ε=655,957; 1 M FCFA=1 524,49 E; à+250,00; à+540,00; Loi n°2001–01; ΜΕ/Μ€; 10,00-;',
        '',
        '| Indicateur | Valeur | Unité | Base | Note |',
        '|---|---:|---|---|---|',
        '| Chiffre d’affaires | 4800 | M FCFA | 2026 | Source |'
      );
    } else if (chapter === 12) {
      chapters.push('Le délai ICPE reste à confirmer sur pièces.');
    } else if (chapter === 16) {
      chapters.push(
        '| Pilier | Score actuel (/100) | Cible 12 mois (/100) | Priorité |',
        '|---|---:|---:|---|',
        '| Opérations | 50 | 80 | Haute |',
        '| Finance | 60 | 85 | Haute |',
        '| Gouvernance | 45 | 75 | Moyenne |'
      );
    } else if (chapter === 20) {
      chapters.push('R-01; R-02: ICPE deadline remains to be confirmed; R-03; R-04; R-05.');
    } else {
      chapters.push('Contenu de validation.');
    }
    chapters.push('');
  }
  return chapters.join('\n');
}

test('normalizes OCR text, applies wide-table styling, and separates maturity scores', () => {
  const html = render(sampleReport());
  assert.match(html, /RCCM SN STL 2026 B768/);
  assert.match(html, /NINEA/);
  assert.match(html, /-18°C/);
  assert.match(html, /1 € = 655,957 FCFA/);
  assert.match(html, /1 M FCFA = 1 524,49 €/);
  assert.match(html, /à \+250,00/);
  assert.match(html, /à \+540,00/);
  assert.match(html, /Loi n° 2001-01/);
  assert.match(html, /M€/);
  assert.match(html, /-10,00/);
  assert.match(html, /class="audit-table table-keep table-wide"/);
  assert.match(html, /class="maturity-current"[^>]*>50 \/ 100/);
  assert.match(html, /class="maturity-target"[^>]*>80 \/ 100/);
  assert.match(html, /class="maturity-current" x="530"[^>]*text-anchor="end"/);
  assert.match(html, /class="maturity-target" x="650"[^>]*text-anchor="end"/);
  assert.match(html, /class="[^"]*\bfinancial-table\b/);
  assert.match(html, /<colgroup><col style="width:32%"/);
  assert.match(html, /M FCFA \/ M€/);
  const hashes = [...html.matchAll(/<div class="seal-hash(?: seal-hash-close)?">([^<]+)<\/div>/g)].map((match) => match[1]);
  assert.deepEqual(hashes, ['a'.repeat(64), 'a'.repeat(64)]);
  assert.doesNotMatch(html, /ΝΙΝΕΑ|2026 8768|1-18°C|1 ε=655,957|1 M FCFA=1 524,49 E|à\+250,00|à\+540,00|ΜΕ|Μ€/);
});

test('reports financial inconsistencies for HITL instead of aborting HTML rendering', () => {
  const conflict = sampleReport()
    .replace('## 7. Chapitre 7', '## 7. Chapitre 7\n\n| Indicateur | Option A | Option B |\n|---|---:|---:|\n| Résultat Net | 465,50 | 542,01 |\n| CAPEX | 2900,00 | 850,00 |')
    .replace('## 15. Chapitre 15', '## 15. Chapitre 15\n\n| Indicateur | Option A | Option B |\n|---|---:|---:|\n| Résultat Net | 452,00 | 451,50 |')
    .replace('## 17. Chapitre 17', '## 17. Chapitre 17\n\n| Indicateur | Option A | Option B |\n|---|---:|---:|\n| CAPEX | 2900,00 | 1850,00 |');
  const conflictResult = renderResult(conflict);
  assert.ok(conflictResult.render_diagnostics.some(({ rule_id }) => rule_id === 'FINANCIAL_OPTION_B_NET_INCOME_CONFLICT'));
  assert.ok(conflictResult.render_diagnostics.some(({ rule_id }) => rule_id === 'FINANCIAL_OPTION_B_CAPEX_CONFLICT'));

  const signedConflict = sampleReport()
    .replace('## 7. Chapitre 7', '## 7. Chapitre 7\n\n| Indicateur | Option B | Unité |\n|---|---:|---|\n| Résultat Net | -451,50 | M FCFA |')
    .replace('## 15. Chapitre 15', '## 15. Chapitre 15\n\n| Indicateur | Option B | Unité |\n|---|---:|---|\n| Résultat Net | 451,50 | M FCFA |');
  assert.ok(renderResult(signedConflict).render_diagnostics.some(
    ({ rule_id }) => rule_id === 'FINANCIAL_OPTION_B_NET_INCOME_CONFLICT'
  ));

  const truncated = sampleReport().replace('## 7. Chapitre 7', '## 7. Chapitre 7\n\nFormule : 1 00,00.');
  assert.ok(renderResult(truncated).render_diagnostics.some(({ rule_id }) => rule_id === 'FINANCIAL_FORMULA_TRUNCATED'));

  const mixedDecimals = sampleReport().replace(
    '| Chiffre d’affaires | 4800 | M FCFA | 2026 | Source |',
    '| Résultat Net | 542.01 | M FCFA | 2026 | Source |\n| CAPEX | 465,50 | M FCFA | 2026 | Source |'
  );
  assert.ok(renderResult(mixedDecimals).render_diagnostics.some(({ rule_id }) => rule_id === 'FINANCIAL_DECIMAL_FORMAT_MIXED'));
});

test('allows documented rounding and equivalent M FCFA/M€ presentations', () => {
  const rounded = sampleReport()
    .replace('## 7. Chapitre 7', '## 7. Chapitre 7\n\n| Indicateur | Option B | Unité |\n|---|---:|---|\n| Résultat Net | 451,50 | M FCFA |')
    .replace('## 15. Chapitre 15', '## 15. Chapitre 15\n\n| Indicateur | Option B | Unité |\n|---|---:|---|\n| Résultat Net | 452,00 | M FCFA |');
  assert.doesNotThrow(() => render(rounded));

  const converted = sampleReport()
    .replace('## 7. Chapitre 7', '## 7. Chapitre 7\n\n| Indicateur | Option B (M FCFA) |\n|---|---:|\n| Résultat Net | 542,01 |')
    .replace('## 15. Chapitre 15', '## 15. Chapitre 15\n\n| Indicateur | Option B (M€) |\n|---|---:|\n| Résultat Net | 0,8263 |');
  assert.doesNotThrow(() => render(converted));
});

test('passes the configured QA gate for a corrected Tier 02 report', async () => {
  const result = await validateAudit({
    report: render(sampleReport()),
    language: 'FR',
    tier: '02',
    sourceRoot: path.join(root, 'gates')
  });
  assert.equal(result.ok, true, result.errors.join('\n'));
});

test('uses legal identity fields from core_audit.json in the PDF footer', () => {
  const alternateConfig = JSON.parse(JSON.stringify(config));
  alternateConfig.identity = {
    legalName: 'Test Legal SASU',
    rccm: 'SN TEST 2026 Z123',
    ninea: '999999999'
  };
  const result = renderResult(sampleReport(), alternateConfig);
  assert.match(result.pdfOptions.footerTemplate, /Test Legal SASU \(RCCM SN TEST 2026 Z123; NINEA 999999999\)/);
  assert.match(result.htmlContent, /Test Legal SASU &bull; RCCM SN TEST 2026 Z123 &bull; NINEA 999999999/);
});

test('normalizes identity and currency artifacts in HTML and PDF templates', () => {
  const nonCanonicalConfig = JSON.parse(JSON.stringify(config));
  nonCanonicalConfig.identity.legalName = 'e-META LABS Μ€';
  nonCanonicalConfig.identity.rccm = 'SN STL 2026 8768';
  nonCanonicalConfig.identity.ninea = 'ΝΙΝΕΑ 012887553';
  nonCanonicalConfig.qa.financialPresentation.closingLabel = 'Μ€';
  const result = renderResult(sampleReport(), nonCanonicalConfig);
  assert.match(result.htmlContent, /e-META LABS M€/);
  assert.match(result.htmlContent, /RCCM SN STL 2026 B768/);
  assert.match(result.htmlContent, /NINEA 012887553/);
  assert.match(result.pdfOptions.footerTemplate, /e-META LABS M€ \(RCCM SN STL 2026 B768; NINEA 012887553\)/);
  assert.doesNotMatch(`${result.htmlContent}${result.pdfOptions.footerTemplate}`, /ΝΙΝΕΑ|2026 8768|Μ€/);
});
