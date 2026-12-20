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

export async function validateAudit({ report, language, tier, workflowsDirectory, sourceRoot } = {}) {
  const errors = [];
  const checkedWorkflows = await checkWorkflowJson(workflowsDirectory ?? path.join(root, 'cortex_workflows'));
  errors.push(...checkedWorkflows.errors);

  if (language && !findLanguage(language)) {
    errors.push(`Unsupported language: ${language}`);
  }
  if (tier && !config.tiers.includes(tier)) {
    errors.push(`Unsupported tier: ${tier}`);
  }

  if (report !== undefined) {
    const content = String(report);
    if (!tier) errors.push('Specify --tier to apply the tier-specific chapter requirements');
    for (const [field, value] of Object.entries(config.identity)) {
      if (!content.includes(value)) errors.push(`Required legal identity field missing: ${field}`);
    }
    for (const residue of config.qa.forbiddenResidues) {
      if (content.includes(residue)) errors.push(`Forbidden OCR/LaTeX residue found: ${residue}`);
    }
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

  return {
    ok: errors.length === 0,
    errors,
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

  console.log(`${result.ok ? 'PASS' : 'FAIL'} QA gate`);
  console.log(`Validated workflow JSON files: ${result.checkedWorkflowCount}`);
  console.log(`Scanned executable JS files: ${result.checkedSourceCount}`);
  for (const error of result.errors) console.error(`- ${error}`);
  if (!result.ok) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`QA gate failed: ${error.message}`);
    process.exitCode = 1;
  });
}
