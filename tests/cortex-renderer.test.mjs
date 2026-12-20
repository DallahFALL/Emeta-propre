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
  assert.match(html, /M FCFA \/ M€/);
  assert.doesNotMatch(html, /ΝΙΝΕΑ|2026 8768|1-18°C|1 ε=655,957|1 M FCFA=1 524,49 E|à\+250,00|à\+540,00|ΜΕ|Μ€/);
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
