import { CODE_RULES, BUILDFILE_RULES } from './qnx8-rules.mjs';

function toSarifLevel(sev) {
  if (sev === 'error') return 'error';
  if (sev === 'warning') return 'warning';
  return 'note';
}

export function toSARIF(scanResult) {
  const allRules = [...CODE_RULES, ...BUILDFILE_RULES].map((r) => ({
    id: r.id,
    name: r.id.replace(/[^A-Za-z0-9]/g, ''),
    shortDescription: { text: r.title },
    fullDescription: { text: `${r.rationale} Remediation: ${r.remediation}` },
    defaultConfiguration: { level: toSarifLevel(r.severity) },
    properties: { category: r.category, tags: ['qnx8', 'rtos', r.category] },
  }));

  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'PulseCheck QNX8',
            version: scanResult.version,
            informationUri: 'https://github.com/trantai2911-ai/pulsecheck-qnx8',
            rules: allRules,
          },
        },
        results: scanResult.findings.map((f) => ({
          ruleId: f.ruleId,
          level: toSarifLevel(f.severity),
          message: { text: `${f.title} — ${f.remediation}` },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: f.file },
                region: {
                  startLine: f.line,
                  startColumn: f.column,
                },
              },
            },
          ],
        })),
      },
    ],
  };
}
