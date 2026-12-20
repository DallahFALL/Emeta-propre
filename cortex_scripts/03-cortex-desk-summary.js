try {
  const mission = $json.mission?.body || $json.mission || $json;
  const report = mission.report_text || 'Rapport disponible via le lien sécurisé.';
  const reportSummary = report.replace(/[#*_`>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 620);
  const diagnostics = Array.isArray(mission.quality_gate_diagnostics) ? mission.quality_gate_diagnostics : [];
  const diagnosticSummary = diagnostics
    .filter((entry) => entry && entry.severity === 'WARN')
    .slice(0, 3)
    .map((entry) => `${entry.rule_id}${entry.chapter ? ` (Ch. ${entry.chapter})` : ''}: ${entry.excerpt || ''}`)
    .join('\n')
    .slice(0, 250);
  const summary = [
    `QA ${mission.quality_gate_status || 'WARN'} — revue humaine requise.`,
    reportSummary,
    diagnosticSummary
  ].filter(Boolean).join('\n\n').slice(0, 1000);
  const chatId = String(mission.telegram_chat_id || $json.telegram_chat_id || '8878273150');
  const pdfBase64 = mission.pdf_base64 || $json.pdf_base64 || '';
  const pdfUrl = mission.pdf_url || mission.webViewLink || '';
  const hasBinary = typeof $binary !== 'undefined' && $binary && Object.keys($binary).length > 0;

  if (!pdfUrl && !pdfBase64 && !hasBinary) {
    throw new Error('URL ou fichier binaire du rapport PDF manquant.');
  }

  const fileName = `${mission.reference_mission || mission.Code_Mission || 'Rapport_Audit_eMETA'}.pdf`;
  const binaryOutput = pdfBase64
    ? { data: { data: pdfBase64, mimeType: 'application/pdf', fileName } }
    : (hasBinary ? $binary : undefined);

  return [{
    json: {
      ...mission,
      summary,
      pdf_url: pdfUrl,
      telegram_chat_id: chatId
    },
    ...(binaryOutput ? { binary: binaryOutput } : {})
  }];
} catch (err) {
  throw new Error(`Préparation Desk impossible: ${err.message}`);
}