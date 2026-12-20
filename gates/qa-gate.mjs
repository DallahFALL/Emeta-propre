import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(path.join(root, 'config', 'core_audit.json'), 'utf8'));

function parseJson(contents) {
  return JSON.parse(contents.replace(/^\uFEFF/, ''));
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--check-workflows') {
      options.checkWorkflows = true;
    } else if (['--report', '--language', '--tier', '--workflows', '--source-root'].includes(arg)) {
      const value = argv[index + 1];
      if (!value) throw new Error(`Missing value for ${arg}`);
      options[arg.slice(2)] = value;
      index += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return options;
}

function findLanguage(code) {
  const normalized = code.toUpperCase();
  return config.languages.find(({ code: itemCode, htmlLang }) =>
    itemCode.toUpperCase() === normalized || htmlLang.toUpperCase() === normalized
  );
}

async function listFiles(directory, extensions) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }

  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory() && entry.name !== '.git' && entry.name !== 'node_modules') {
      files.push(...await listFiles(fullPath, extensions));
    } else if (entry.isFile() && extensions.has(path.extname(entry.name).toLowerCase())) {
      files.push(fullPath);
    }
  }
  return files;
}

async function checkWorkflowJson(directory) {
  const files = await listFiles(directory, new Set(['.json']));
  const errors = [];
  for (const file of files) {
    try {
      parseJson(await readFile(file, 'utf8'));
    } catch (error) {
      errors.push(`${path.relative(root, file)}: ${error.message}`);
    }
  }
  return { files, errors };
}

function findWorkflowNode(workflow, name) {
  return workflow.nodes?.find((node) => node.name === name);
}

async function checkWorkflowSync(directory) {
  const errors = [];
  const workflow02Path = path.join(directory, '02_cortex_analyse_rag_pdf.json');
  const workflow03Path = path.join(directory, '03_cortex_desk_telegram_hitl.json');
  const rendererPath = path.join(root, 'cortex_scripts', '02-cortex-assemblage-html.js');

  const workflow02 = parseJson(await readFile(workflow02Path, 'utf8'));
  const contextCode = findWorkflowNode(workflow02, 'Assembler contexte et audit 20 chapitres')?.parameters?.jsCode || '';
  const renderedCode = findWorkflowNode(workflow02, 'Assemblage HTML du rapport')?.parameters?.jsCode || '';
  const rendererSource = await readFile(rendererPath, 'utf8');
  if (renderedCode.replace(/\r\n/g, '\n') !== rendererSource.replace(/\r\n/g, '\n')) {
    errors.push('Workflow 02 renderer is out of sync with cortex_scripts/02-cortex-assemblage-html.js');
  }
  if (!contextCode.includes(JSON.stringify(config)) || !contextCode.includes('core_audit_config: CORE_AUDIT_CONFIG')) {
    errors.push('Workflow 02 does not pass the canonical core_audit_config to the renderer');
  }
  if (
    !contextCode.includes('CORE_AUDIT_CONFIG.languages') ||
    ![0, 1, 2].every((index) => contextCode.includes(`CORE_AUDIT_CONFIG.tiers[${index}]`))
  ) {
    errors.push('Workflow 02 language and tier selection must use the canonical config');
  }

  const workflow03 = parseJson(await readFile(workflow03Path, 'utf8'));
  const revisionCode = findWorkflowNode(workflow03, 'Préparer contenu révisé')?.parameters?.jsCode || '';
  const normalizationIndex = revisionCode.indexOf('rawMd = normalizationRules.reduce');
  const htmlIndex = revisionCode.indexOf('let fullHtml =');
  const requiredNormalizationRules = ['Greek NINEA', 'incorrect RCCM suffix', 'Greek M euro'];
  if (
    !revisionCode.includes(JSON.stringify(config)) ||
    !revisionCode.includes('core_audit_config: coreAuditConfig') ||
    normalizationIndex < 0 ||
    htmlIndex < 0 ||
    normalizationIndex >= htmlIndex ||
    !requiredNormalizationRules.every((name) =>
      config.qa.textNormalizations.some((rule) => rule.name === name)
    ) ||
    ![0, 1, 2].every((index) => revisionCode.includes(`coreAuditConfig.tiers[${index}]`))
  ) {
    errors.push('Workflow 03 must normalize canonical RCCM/NINEA/M€ text before constructing fullHtml and use canonical tiers');
  }
  return errors;
}

function checkTables(html) {
  const errors = [];
  const tablePattern = /<table\b([^>]*)>([\s\S]*?)<\/table\s*>/gi;
  let match;
  while ((match = tablePattern.exec(html)) !== null) {
    const headerCount = [...match[2].matchAll(/<th\b/gi)].length;
    if (headerCount < config.qa.tableWideMinimumColumns) continue;
    const classMatch = match[1].match(/\bclass\s*=\s*["']([^"']*)["']/i);
    const classes = classMatch ? classMatch[1].split(/\s+/) : [];
    if (!classes.includes('table-wide')) {
      errors.push(`Table with ${headerCount} columns is missing class .table-wide`);
    }
  }
  return errors;
}

function chapterHtml(html, chapterNumber) {
  const anchor = new RegExp(`id=["']chap-${String(chapterNumber).padStart(2, '0')}["']`, 'i');
  const start = html.search(anchor);
  if (start < 0) return '';
  const nextAnchor = /id=["']chap-\d{2}["']/gi;
  nextAnchor.lastIndex = start + 1;
  const next = nextAnchor.exec(html);
  return html.slice(start, next ? next.index : html.length);
}

function visibleText(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function checkSha256Consistency(html, tier) {
  const hashes = [...String(html).matchAll(/<div\b(?=[^>]*\bclass=["'][^"']*\bseal-hash\b[^"']*["'])[^>]*>([\s\S]*?)<\/div\s*>/gi)]
    .map((match) => visibleText(match[1]));
  if (tier && tier !== config.tiers[0] && hashes.length !== 2) {
    return [`Tier ${tier} must contain one SHA-256 fingerprint on the cover and one at closing; found ${hashes.length}`];
  }
  if (hashes.length >= 2 && hashes[0] !== hashes[hashes.length - 1]) {
    return ['SHA-256 fingerprint differs between cover and closing'];
  }
  return [];
}

function parseTableCells(row) {
  return [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)]
    .map((match) => visibleText(match[1]));
}

function parseFinancialAmount(text, unitContext = '', defaultUnit = '') {
  const compact = String(text).replace(/\s/g, '');
  const match = compact.match(/[-−]?(?:\d{1,3}(?:[,.]\d{3})+|\d+)(?:[,.]\d{1,6})?(?!\d)/);
  if (!match) return null;
  const amount = match[0];
  const separator = Math.max(amount.lastIndexOf(','), amount.lastIndexOf('.'));
  const decimals = separator >= 0 ? amount.length - separator - 1 : 0;
  const hasComma = amount.includes(',');
  const hasDot = amount.includes('.');
  const separatorCount = (amount.match(/[,.]/g) || []).length;
  const thousandsOnly = hasComma !== hasDot &&
    (separatorCount > 1 || (decimals === 3 && !/^[-−]?0[,.]/.test(amount)));
  const hasDecimals = !thousandsOnly && decimals > 0 && decimals <= 6;
  const integer = (hasDecimals ? amount.slice(0, separator) : amount).replace(/[,.]/g, '');
  const numericValue = Number(`${integer}${hasDecimals ? `.${amount.slice(separator + 1)}` : ''}`);
  const context = `${text} ${unitContext}`;
  const hasMillionFcfa = /\bM\s*(?:FCFA|XOF)\b/i.test(context);
  const hasMillionEuro = /\bM\s*EUR\b|\bM€/i.test(context);
  const hasFcfa = /\b(?:FCFA|XOF)\b/i.test(context) && !hasMillionFcfa;
  const hasEuro = /\bEUR\b|€/i.test(context) && !hasMillionEuro;
  if ([hasMillionFcfa, hasMillionEuro, hasFcfa, hasEuro].filter(Boolean).length > 1) {
    throw new Error('Ambiguous currency units for an Option B amount');
  }

  const rate = Number(config.qa.financialPresentation?.fcfaPerEuro);
  let multiplier = 1;
  let unit = defaultUnit || 'unspecified';
  if (hasMillionFcfa) unit = 'M FCFA';
  else if (hasMillionEuro) {
    unit = 'M FCFA';
    multiplier = rate;
  } else if (hasFcfa) {
    unit = 'M FCFA';
    multiplier = 1 / 1_000_000;
  } else if (hasEuro) {
    unit = 'M FCFA';
    multiplier = rate / 1_000_000;
  }
  return {
    value: numericValue * multiplier,
    unit,
    roundingAllowance: multiplier === 1 ? 0 : 0.5 * (10 ** -(hasDecimals ? decimals : 0)) * multiplier
  };
}

export function checkFinancialConsistency(html) {
  const errors = [];
  const optionBValues = new Map();
  const defaultFinancialUnit = String(config.qa.financialConsistency?.canonicalUnit || '');
  const maximumSpread = Number(config.qa.financialConsistency?.maximumOptionBSpreadMFCFA);
  if (defaultFinancialUnit !== 'M FCFA' || !Number.isFinite(maximumSpread) || maximumSpread < 0 ||
      !Number.isFinite(Number(config.qa.financialPresentation?.fcfaPerEuro)) ||
      Number(config.qa.financialPresentation.fcfaPerEuro) <= 0) {
    errors.push('Canonical financial conversion rate or rounding tolerance is missing or invalid');
    return errors;
  }
  const metricPatterns = {
    netIncome: /r[eé]sultat\s+net|net\s+income|net\s+profit|resultado\s+neto/i,
    capex: /\bcapex\b|d[eé]penses?\s+d['’]investissement/i
  };
  for (const chapterNumber of [7, 15, 17]) {
    const section = chapterHtml(html, chapterNumber);
    if (!section) continue;
    const text = visibleText(section);
    if (/\b1\s+(?:00|20),00\b/i.test(text)) {
      errors.push(`Truncated financial amount found in Chapter ${String(chapterNumber).padStart(2, '0')}`);
    }

    for (const tableMatch of section.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi)) {
      const table = tableMatch[1];
      const tableText = visibleText(table);
      const commaDecimals = [...tableText.matchAll(/(?<![\d.,])\d{1,3}(?:[ \u00a0]\d{3})*,\d{1,2}(?!\d)/g)];
      const dotDecimals = [...tableText.matchAll(/(?<![\d.,])\d{1,3}(?:,\d{3})*\.\d{1,2}(?!\d)/g)];
      if (commaDecimals.length && dotDecimals.length) {
        errors.push(`Mixed decimal separators in a financial table in Chapter ${String(chapterNumber).padStart(2, '0')}`);
      }

      const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)].map((match) => parseTableCells(match[1]));
      const headers = rows[0] || [];
      const optionColumns = headers
        .map((header, index) => /option\s*b|opci[oó]n\s*b/i.test(header) ? index : -1)
        .filter((index) => index >= 0);
      const unitColumns = headers
        .map((header, index) => /unit[eé]|devise|currency|monnaie/i.test(header) ? index : -1)
        .filter((index) => index >= 0);
      const metricColumns = Object.fromEntries(
        Object.entries(metricPatterns).map(([metric, pattern]) => [metric, headers.findIndex((header) => pattern.test(header))])
      );

      for (const row of rows.slice(1)) {
        const rowLabel = row[0] || '';
        for (const [metric, pattern] of Object.entries(metricPatterns)) {
          let valueColumns = [];
          if (pattern.test(rowLabel) && optionColumns.length) {
            valueColumns = optionColumns;
          } else if (metricColumns[metric] >= 0 && row.some((value) => /option\s*b|opci[oó]n\s*b/i.test(value))) {
            valueColumns = [metricColumns[metric]];
          } else if (pattern.test(rowLabel) && /option\s*b|opci[oó]n\s*b/i.test(rowLabel)) {
            valueColumns = row.slice(1).map((_, index) => index + 1);
          }
          const amounts = valueColumns.map((index) => parseFinancialAmount(
            row[index],
            [rowLabel, headers[index], ...unitColumns.map((unitIndex) => row[unitIndex])].join(' '),
            defaultFinancialUnit
          )).filter(Boolean);
          if (!amounts.length) continue;
          if (!optionBValues.has(metric)) optionBValues.set(metric, new Set());
          for (const amount of amounts) optionBValues.get(metric).add(amount);
        }
      }
    }
  }
  for (const [metric, values] of optionBValues) {
    const amounts = [...values];
    for (let left = 0; left < amounts.length; left += 1) {
      for (let right = left + 1; right < amounts.length; right += 1) {
        const first = amounts[left];
        const second = amounts[right];
        const tolerance = Math.max(maximumSpread, first.roundingAllowance + second.roundingAllowance);
        if (first.unit !== second.unit || Math.abs(first.value - second.value) > tolerance) {
          errors.push(
            `Conflicting Option B values for ${metric === 'netIncome' ? 'Résultat Net' : 'CAPEX'}: ` +
            `${first.value.toFixed(2)} and ${second.value.toFixed(2)} ${first.unit} ` +
            `(maximum spread ${tolerance.toFixed(2)} M FCFA)`
          );
          left = amounts.length;
          break;
        }
      }
    }
  }
  return errors;
}

export function checkResolutionCount(html) {
  const errors = [];
  const text = visibleText(chapterHtml(html, 20));
  const resolutionIds = [...text.matchAll(/\bR\s*[-–—]?\s*0?(\d+)\b/gi)]
    .map((match) => Number(match[1]));
  const uniqueIds = [...new Set(resolutionIds)].sort((left, right) => left - right);
  const expected = config.qa.requiredResolutions;
  const countWords = {
    one: 1, un: 1, une: 1,
    two: 2, deux: 2,
    three: 3, trois: 3,
    four: 4, quatre: 4, cuatro: 4,
    five: 5, cinco: 5, cinq: 5,
    six: 6, seis: 6,
    seven: 7, sept: 7, siete: 7,
    eight: 8, huit: 8, ocho: 8,
    nine: 9, neuf: 9, nueve: 9,
    ten: 10, dix: 10, diez: 10
  };
  const declaredCounts = [...text.matchAll(/\b(\d+|one|un|une|two|deux|three|trois|four|quatre|cuatro|five|cinq|cinco|six|seis|seven|sept|siete|eight|huit|ocho|nine|neuf|nueve|ten|dix|diez)\s+(?:projets?\s+de\s+)?(?:draft\s+)?r[eé]solutions?\b/gi)]
    .map((match) => /^\d+$/.test(match[1]) ? Number(match[1]) : countWords[match[1].toLowerCase()]);
  if (uniqueIds.length !== expected) {
    errors.push(`Chapter 20 must contain ${expected} resolutions; found ${uniqueIds.length}`);
  }
  if (uniqueIds.some((id, index) => id !== index + 1)) {
    errors.push(`Chapter 20 resolution IDs must be sequential R-01 through R-${String(expected).padStart(2, '0')}`);
  }
  if (declaredCounts.some((count) => count !== expected)) {
    errors.push(`Chapter 20 contains a declared resolution count that differs from ${expected}`);
  }
  if (declaredCounts.some((count) => count !== uniqueIds.length)) {
    errors.push(`Chapter 20 declared resolution count does not match the ${uniqueIds.length} distinct resolution IDs`);
  }
  return errors;
}

function normalizeDurationUnit(unit) {
  const normalized = unit.toLowerCase();
  if (/^(?:j|jour|jours|day|days|día|días)$/.test(normalized)) return 'days';
  if (/^(?:semaine|semaines|week|weeks|semana|semanas)$/.test(normalized)) return 'weeks';
  if (/^(?:mois|month|months|mes|meses)$/.test(normalized)) return 'months';
  return normalized;
}

function getDurations(text) {
  const pattern = /\b(\d+)\s*(jours?|j(?:ours?)?|mois|semaines?|days?|weeks?|months?|días?|semanas?|meses?)\b/gi;
  return [...text.matchAll(pattern)]
    .map((match) => `${Number(match[1])} ${normalizeDurationUnit(match[2])}`);
}

export function checkIcpeDeadlineConsistency(html) {
  const chapter12 = visibleText(chapterHtml(html, 12));
  const chapter20 = visibleText(chapterHtml(html, 20));
  const icpeIndex = chapter12.search(/\bICPE\b/i);
  const resolutionIndex = chapter20.search(/\bR\s*[-–—]?\s*02\b/i);
  if (resolutionIndex < 0) return [];

  const resolutionEnd = chapter20.slice(resolutionIndex).search(/\bR\s*[-–—]?\s*03\b/i);
  const resolutionText = chapter20.slice(
    resolutionIndex,
    resolutionEnd < 0 ? undefined : resolutionIndex + resolutionEnd
  );
  const mentionsIcpeInResolution = /\bICPE\b/i.test(resolutionText);
  if (icpeIndex < 0 && !mentionsIcpeInResolution) return [];
  if (icpeIndex < 0 || !mentionsIcpeInResolution) {
    return ['ICPE must be addressed consistently in Chapter 12 and resolution R-02'];
  }

  const icpeWindows = [...chapter12.matchAll(/\bICPE\b/gi)]
    .map((match) => chapter12.slice(Math.max(0, match.index - 150), match.index + 250));
  const icpeDurations = [...new Set(icpeWindows.flatMap(getDurations))];
  const resolutionDurations = [...new Set(getDurations(resolutionText))];
  if (icpeDurations.length === 0 && resolutionDurations.length === 0) return [];
  if (icpeDurations.length !== 1 || resolutionDurations.length !== 1) {
    return ['ICPE deadline must be stated once in both Chapter 12 and resolution R-02, or omitted from both'];
  }
  if (icpeDurations[0] !== resolutionDurations[0]) {
    return [`ICPE deadline differs between Chapter 12 (${icpeDurations[0]}) and resolution R-02 (${resolutionDurations[0]})`];
  }
  return [];
}

function checkUniqueDeclarations(files, sources) {
  const errors = [];
  for (const name of config.qa.uniqueDeclarations) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const declaration = new RegExp(`(?:\\b(?:const|let|var)\\s+${escaped}\\b|\\bfunction\\s+${escaped}\\s*\\()`, 'g');
    for (const file of files) {
      const source = sources.get(file);
      if (!source) continue;
      const count = [...source.matchAll(declaration)].length;
      if (count > 1) errors.push(`${path.relative(root, file)} declares ${name} ${count} times`);
    }
  }
  return errors;
}

export function classifyAuditDiagnostics(errors) {
  const diagnostics = errors.map((message) => {
    const hardFail = /Required legal identity field missing|SHA-256 fingerprint differs|must contain one SHA-256 fingerprint|Report HTML (?:is )?(?:malformed|incomplete|corrupt)|\.json:/i.test(message);
    const chapterMatch = message.match(/(?:Chapter|Chapitre)\s*0?(\d{1,2})/i);
    const normalized = message.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const ruleId = normalized.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase().slice(0, 80);
    return {
      rule_id: ruleId || 'QA_DIAGNOSTIC',
      chapter: chapterMatch ? chapterMatch[1].padStart(2, '0') : null,
      severity: hardFail ? 'HARD_FAIL' : 'WARN',
      excerpt: String(message).slice(0, 320)
    };
  });
  const hardFailures = diagnostics.filter(({ severity }) => severity === 'HARD_FAIL');
  const warnings = diagnostics.filter(({ severity }) => severity === 'WARN');
  return {
    status: hardFailures.length ? 'HARD_FAIL' : warnings.length ? 'WARN' : 'PASS',
    diagnostics,
    hardFailures,
    warnings
  };
}

export async function validateAudit({ report, language, tier, workflowsDirectory, sourceRoot } = {}) {
  const errors = [];
  const workflowDirectory = workflowsDirectory ?? path.join(root, 'cortex_workflows');
  const checkedWorkflows = await checkWorkflowJson(workflowDirectory);
  errors.push(...checkedWorkflows.errors);
  if (!workflowsDirectory) errors.push(...await checkWorkflowSync(workflowDirectory));

  if (language && !findLanguage(language)) {
    errors.push(`Unsupported language: ${language}`);
  }
  if (tier && !config.tiers.includes(tier)) {
    errors.push(`Unsupported tier: ${tier}`);
  }

  if (report !== undefined) {
    const content = String(report);
    const reportText = visibleText(content);
    if (!tier) errors.push('Specify --tier to apply the tier-specific chapter requirements');
    if (!/<html\b[^>]*>/i.test(content) || !/<\/html\s*>/i.test(content)) {
      errors.push('Report HTML is malformed or incomplete');
    }
    for (const [field, value] of Object.entries(config.identity)) {
      if (!reportText.includes(value)) errors.push(`Required legal identity field missing: ${field}`);
    }
    for (const residue of config.qa.forbiddenResidues) {
      if (reportText.includes(residue)) errors.push(`Forbidden OCR/LaTeX residue found: ${residue}`);
    }
    for (const rule of config.qa.forbiddenPatterns || []) {
      if (new RegExp(rule.pattern, rule.flags || 'i').test(reportText)) {
        errors.push(`Forbidden text pattern found: ${rule.name}`);
      }
    }
    errors.push(...checkSha256Consistency(content, tier));
    errors.push(...checkFinancialConsistency(content));
    errors.push(...checkTables(content));
    if (tier && tier !== config.tiers[0]) {
      const chapterCount = [...content.matchAll(/\bclass\s*=\s*["'][^"']*\bchapter-head\b/gi)].length;
      const actCount = [...content.matchAll(/\bclass\s*=\s*["'][^"']*\bact-divider\b/gi)].length;
      if (chapterCount !== config.qa.requiredChapters) {
        errors.push(`Expected ${config.qa.requiredChapters} chapters, found ${chapterCount}`);
      }
      if (actCount !== config.qa.requiredActs) {
        errors.push(`Expected ${config.qa.requiredActs} acts, found ${actCount}`);
      }
      if (tier === config.tiers[1]) {
        errors.push(...checkResolutionCount(content));
        errors.push(...checkIcpeDeadlineConsistency(content));
      }
    }
  }

  const sourceFiles = await listFiles(sourceRoot ?? root, new Set(['.js', '.mjs']));
  const sourceContents = new Map();
  for (const file of sourceFiles) {
    const content = await readFile(file, 'utf8');
    sourceContents.set(file, content);
    if (new RegExp(String.fromCharCode(61) + String.fromCharCode(123, 123)).test(content)) {
      errors.push(`${path.relative(root, file)} contains a raw n8n expression`);
    }
  }
  errors.push(...checkUniqueDeclarations(sourceFiles, sourceContents));
  const classification = classifyAuditDiagnostics(errors);

  return {
    ok: classification.status !== 'HARD_FAIL',
    status: classification.status,
    errors,
    diagnostics: classification.diagnostics,
    hardFailures: classification.hardFailures,
    warnings: classification.warnings,
    checkedWorkflowCount: checkedWorkflows.files.length,
    checkedSourceCount: sourceFiles.length
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options.checkWorkflows && !options.report) {
    throw new Error('Usage: node gates/qa-gate.mjs --report <path> --tier <01|02|03> [--language FR|EN|ES|AR-RTL], or --check-workflows');
  }

  const report = options.report
    ? await readFile(path.resolve(options.report), 'utf8')
    : undefined;
  const result = await validateAudit({
    report,
    language: options.language,
    tier: options.tier,
    workflowsDirectory: options.workflows ? path.resolve(options.workflows) : undefined,
    sourceRoot: options['source-root'] ? path.resolve(options['source-root']) : undefined
  });

  console.log(`${result.status} QA gate`);
  console.log(`Validated workflow JSON files: ${result.checkedWorkflowCount}`);
  console.log(`Scanned executable JS files: ${result.checkedSourceCount}`);
  for (const error of result.errors) console.error(`- ${error}`);
  if (result.status === 'HARD_FAIL') process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`QA gate failed: ${error.message}`);
    process.exitCode = 1;
  });
}
