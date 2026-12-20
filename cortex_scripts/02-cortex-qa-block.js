const item = $input.item || {};
const data = item.json && typeof item.json === 'object' ? item.json : {};
const diagnostics = Array.isArray(data.quality_gate_diagnostics) ? data.quality_gate_diagnostics : [];
const preGateFailures = Array.isArray(data.pre_gate?.hard_failures) ? data.pre_gate.hard_failures : [];
const hardFailures = [
  ...diagnostics.filter((entry) => entry && entry.severity === 'HARD_FAIL'),
  ...preGateFailures.filter((entry) => entry && entry.severity === 'HARD_FAIL')
];

if (data.quality_gate_status !== 'HARD_FAIL') {
  throw new Error('Blocage Quality Gate appelé sans statut HARD_FAIL.');
}
if (!hardFailures.length) {
  hardFailures.push({
    rule_id: 'HARD_FAIL_DIAGNOSTIC_MISSING',
    chapter: null,
    severity: 'HARD_FAIL',
    excerpt: 'Échec dur déclaré sans diagnostic structuré.'
  });
}

const reference = String(data.reference_mission || data.Mission_Ref || data.Code_Mission || '').trim();
const reasons = Array.isArray(data.quality_gate_reasons) ? data.quality_gate_reasons : [];
const blockingPayload = {
  code: 'QUALITY_GATE_HARD_FAIL',
  status: 'HARD_FAIL',
  reference_mission: reference,
  quality_score: Number.isFinite(Number(data.quality_score)) ? Number(data.quality_score) : null,
  diagnosed_at: data.quality_gate?.checked_at || new Date().toISOString(),
  hard_failures: hardFailures,
  diagnostics,
  reasons
};

return {
  json: {
    ...data,
    status: 'blocked',
    quality_gate_status: 'HARD_FAIL',
    quality_gate_passed: false,
    quality_gate_rejected: true,
    blocking_payload: blockingPayload,
    rejection: blockingPayload
  },
  binary: item.binary
};
