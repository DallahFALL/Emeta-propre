import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configPath = path.join(root, 'config', 'core_audit.json');
const config = JSON.parse(await readFile(configPath, 'utf8'));

function parseJson(contents) {
  return JSON.parse(contents.replace(/^\uFEFF/, ''));
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--input') {
      options.input = argv[index + 1];
      if (!options.input) throw new Error('Missing value for --input');
      index += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return options;
}

export function buildNodePayload(input, coreAuditConfig = config) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('Expected the node input to be a JSON object');
  }
  const identity = coreAuditConfig.identity;
  const qa = coreAuditConfig.qa;
  const financial = qa.financialPresentation;
  const rawLanguage = input.langue_dossier ?? input.langue ?? input.language;
  const language = rawLanguage === undefined
    ? undefined
    : coreAuditConfig.languages.find(({ code, htmlLang }) =>
        code.toUpperCase() === String(rawLanguage).toUpperCase() ||
        htmlLang.toUpperCase() === String(rawLanguage).toUpperCase()
      );
  if (rawLanguage !== undefined && !language) {
    throw new Error(`Unsupported report language: ${rawLanguage}`);
  }
  const systemText = [
    `Legal entity: ${identity.legalName}; RCCM ${identity.rccm}; NINEA ${identity.ninea}.`,
    `Allowed service tiers: ${coreAuditConfig.tiers.join(', ')}.`,
    `Supported report languages: ${coreAuditConfig.languages.map(({ code }) => code).join(', ')}.`,
    ...(language ? [`Write the report in ${language.code}.`] : []),
    `Quality requirements: ${qa.requiredActs} acts and ${qa.requiredChapters} numbered chapters.`,
    `Chapter 20 must contain exactly ${qa.requiredResolutions} sequential resolutions, R-01 through R-${String(qa.requiredResolutions).padStart(2, '0')}.`,
    `Tables with at least ${qa.tableWideMinimumColumns} columns must carry the CSS class table-wide.`,
    `Reject these OCR/LaTeX residues: ${qa.forbiddenResidues.join(', ')}.`,
    `Apply these configured OCR normalizations before rendering: ${qa.textNormalizations.map(({ name, replacement }) => `${name} -> ${replacement}`).join('; ')}.`,
    ...(financial ? [`For FCFA financial source data, preserve M FCFA and show M€ only with the documented reference ${financial.fcfaPerEuroText} (${financial.millionFcfaEuroText}); use "${financial.closingLabel}" in the closing currency label.`] : [])
  ].join('\n');
  const userText = String(
    input.gemini_user_prompt ??
    input.audit_prompt ??
    input.mission_contexte ??
    ''
  );

  return {
    systemInstruction: {
      parts: [{ text: systemText }]
    },
    contents: [{
      role: 'user',
      parts: [{ text: userText }]
    }],
    generationConfig: coreAuditConfig.generation
  };
}

async function validateWorkflowExports() {
  const directory = path.join(root, 'cortex_workflows');
  const names = (await readdir(directory)).filter((name) => name.toLowerCase().endsWith('.json')).sort();
  const errors = [];
  const baselines = [];
  for (const name of names) {
    try {
      const contents = await readFile(path.join(directory, name), 'utf8');
      parseJson(contents);
      baselines.push({
        name,
        sha256: createHash('sha256').update(contents).digest('hex')
      });
    } catch (error) {
      errors.push(`${name}: ${error.message}`);
    }
  }
  return { baselines, errors };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options.dryRun) throw new Error('This builder is non-destructive; invoke it with --dry-run.');

  const input = options.input
    ? parseJson(await readFile(path.resolve(options.input), 'utf8'))
    : {};
  const workflows = await validateWorkflowExports();
  if (workflows.errors.length) {
    throw new Error(`Workflow JSON validation failed:\n${workflows.errors.join('\n')}`);
  }

  const payload = buildNodePayload(input);
  const serializedPayload = JSON.stringify(payload, null, 2);
  const report = {
    mode: 'dry-run',
    config: path.relative(root, configPath),
    configSha256: createHash('sha256').update(JSON.stringify(config)).digest('hex'),
    workflowJsonCount: workflows.baselines.length,
    workflowBaselines: workflows.baselines,
    candidatePayloadSha256: createHash('sha256').update(serializedPayload).digest('hex'),
    baselineWritten: false
  };

  console.log('DRY-RUN REPORT');
  console.log(JSON.stringify(report, null, 2));
  console.log('CANDIDATE NODE PAYLOAD');
  console.log(serializedPayload);
  console.log('No workflow baseline was modified.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`Payload build failed: ${error.message}`);
    process.exitCode = 1;
  });
}
