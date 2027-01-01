import fs from 'node:fs';
import path from 'node:path';

const wfPath = path.join(process.cwd(), 'workflows/09b-cortex-entretien-flash-hitl.json');
const wf = JSON.parse(fs.readFileSync(wfPath, 'utf8'));
const errors = [];

const ids = new Set();
const names = new Set();
const whIds = new Set();
const nodeMap = new Map();
const genericNames = new Set(['HTTP Request', 'Respond to Webhook', 'Code', 'If', 'Switch', 'Set', 'Webhook', 'Telegram', 'Send Email', 'AWS S3']);

for (const n of wf.nodes || []) {
  if (ids.has(n.id)) errors.push(`ID duplique: ${n.id}`);
  ids.add(n.id);
  if (names.has(n.name)) errors.push(`Nom duplique: ${n.name}`);
  names.add(n.name);
  nodeMap.set(n.name, n);
  if (n.webhookId) {
    if (whIds.has(n.webhookId)) errors.push(`webhookId duplique: ${n.webhookId}`);
    whIds.add(n.webhookId);
  }
  if (genericNames.has(n.name)) errors.push(`Nom generique interdit: ${n.name}`);
}

const adj = new Map();
for (const n of wf.nodes) adj.set(n.name, []);

for (const [from, conn] of Object.entries(wf.connections || {})) {
  if (!nodeMap.has(from)) errors.push(`Source de connexion inexistante: ${from}`);
  for (const branch of conn.main || []) {
    for (const edge of branch || []) {
      if (!nodeMap.has(edge.node)) errors.push(`Cible inexistante: ${from} -> ${edge.node}`);
      else adj.get(from)?.push(edge.node);
    }
  }
}

const isTrigger = (n) => n.type.endsWith('.webhook') || n.type.endsWith('.scheduleTrigger');
const reachableFrom = (start) => {
  const seen = new Set();
  const stack = [...(adj.get(start) || [])];
  while (stack.length) {
    const cur = stack.pop();
    if (!seen.has(cur)) { seen.add(cur); stack.push(...(adj.get(cur) || [])); }
  }
  return seen;
};

const allFromTriggers = new Set();
for (const n of wf.nodes) {
  if (isTrigger(n)) {
    allFromTriggers.add(n.name);
    for (const r of reachableFrom(n.name)) allFromTriggers.add(r);
  }
}
for (const n of wf.nodes) {
  if (n.type !== 'n8n-nodes-base.stickyNote' && !allFromTriggers.has(n.name)) {
    errors.push(`Noeud non atteignable depuis un trigger: ${n.name}`);
  }
}

const checkStrings = (nodeName, val, isJsCode = false) => {
  if (typeof val === 'string') {
    const refRe = /\$\(\s*['"]([^'"]+)['"]\s*\)/g;
    let m;
    while ((m = refRe.exec(val)) !== null) {
      const target = m[1];
      if (!nodeMap.has(target)) errors.push(`${nodeName}: $('${target}') pointe vers un noeud inexistant`);
      else if (!reachableFrom(target).has(nodeName)) errors.push(`${nodeName}: $('${target}') n'est pas en amont`);
    }
    if (!isJsCode && val.includes('{{')) {
      const opens = (val.match(/\{\{/g) || []).length;
      const closes = (val.match(/\}\}/g) || []).length;
      if (opens !== closes) errors.push(`${nodeName}: delimiteurs {{ }} desequilibres`);
    }
    const secretRes = [
      /sk-[A-Za-z0-9_-]{20,}/,
      /\b\d{8,10}:[A-Za-z0-9_-]{30,}\b/,
      /Bearer\s+[A-Za-z0-9._-]{20,}/i,
      /["']password["']\s*:\s*["'][^"']{4,}/i
    ];
    for (const re of secretRes) {
      if (re.test(val)) errors.push(`${nodeName}: secret potentiel detecte (${re})`);
    }
    return;
  }
  if (Array.isArray(val)) val.forEach((v) => checkStrings(nodeName, v));
  else if (val && typeof val === 'object') Object.entries(val).forEach(([k, v]) => checkStrings(nodeName, v, k === 'jsCode'));
};

for (const n of wf.nodes) {
  if (n.type === 'n8n-nodes-base.code') {
    try { new Function('return (async () => {\n' + (n.parameters?.jsCode || '') + '\n})'); }
    catch (e) { errors.push(`${n.name}: erreur syntaxe JS -> ${e.message}`); }
  }
  checkStrings(n.name, n.parameters || {});
}

const a7b = nodeMap.get('A7b_WA_Optional');
if (!a7b || a7b.parameters?.method !== 'POST' || a7b.disabled !== true) {
  errors.push('A7b_WA_Optional doit etre en POST et disabled: true');
}
const c7 = nodeMap.get('C7_Prepare_Emails');
if (!c7 || !/NDA_En_Attente/.test(c7.parameters?.jsCode || '') || /status:\s*['"]Accredite['"]/.test(c7.parameters?.jsCode || '')) {
  errors.push('C7_Prepare_Emails doit basculer vers NDA_En_Attente (jamais Accredite)');
}
for (const dName of ['D2a_Update_H36', 'D2c_Update_Refus']) {
  const dn = nodeMap.get(dName);
  if (!String(dn?.parameters?.jsonBody || '').includes('.item.json')) {
    errors.push(`${dName} doit utiliser .item.json pour gerer plusieurs items`);
  }
}

if (errors.length) {
  console.error(`ECHEC validate-09b (${errors.length} erreur(s)):`);
  errors.forEach((e) => console.error(' - ' + e));
  process.exit(1);
}
console.log(`SUCCES validate-09b: ${wf.nodes.length} noeuds verifies, 0 erreur.`);