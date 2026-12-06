import fs from 'node:fs';
import path from 'node:path';
import { CODE_RULES, BUILDFILE_RULES } from './qnx8-rules.mjs';

const CODE_EXTS = new Set(['.c', '.h', '.cc', '.cpp', '.hpp', '.cxx', '.mk', '.cmake']);
const BUILD_EXTS = new Set(['.build']);

function findLineCol(text, index) {
  const prefix = text.slice(0, index);
  const lines = prefix.split('\n');
  return {
    line: lines.length,
    column: lines[lines.length - 1].length + 1,
    excerpt: text.split('\n')[lines.length - 1]?.trim().slice(0, 140) || '',
  };
}

function stripCCommentsPreserveLines(src) {
  // Replace block comments with equivalent newlines and strip // comments
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
}

export function analyzeCodeSource(filePath, rawContent) {
  const findings = [];
  const ext = path.extname(filePath).toLowerCase();
  const content = (ext === '.mk' || ext === '.cmake' || path.basename(filePath).toLowerCase() === 'makefile' || path.basename(filePath).toLowerCase() === 'cmakelists.txt')
    ? rawContent.replace(/#[^\n]*/g, (m) => ' '.repeat(m.length))
    : stripCCommentsPreserveLines(rawContent);

  for (const rule of CODE_RULES) {
    if (rule.contextRequire && !rule.contextRequire.test(content)) continue;
    if (rule.negativeContext && rule.negativeContext.test(content)) continue;

    const rx = new RegExp(rule.pattern.source, rule.pattern.flags);
    let m;
    while ((m = rx.exec(content)) !== null) {
      const loc = findLineCol(rawContent, m.index);
      findings.push({
        ruleId: rule.id,
        category: rule.category,
        severity: rule.severity,
        title: rule.title,
        file: filePath,
        line: loc.line,
        column: loc.column,
        match: m[0],
        excerpt: loc.excerpt,
        rationale: rule.rationale,
        remediation: rule.remediation,
      });
      if (!rx.global) break;
    }
  }

  return findings;
}

export function analyzeBuildfileSource(filePath, rawContent) {
  const findings = [];
  // Strip full-line # comments for structural checks
  const cleaned = rawContent
    .split('\n')
    .map((l) => (l.trimStart().startsWith('#') ? '' : l))
    .join('\n');

  for (const rule of BUILDFILE_RULES) {
    if (rule.check(cleaned)) {
      findings.push({
        ruleId: rule.id,
        category: rule.category,
        severity: rule.severity,
        title: rule.title,
        file: filePath,
        line: 1,
        column: 1,
        match: path.basename(filePath),
        excerpt: rawContent.split('\n').find((l) => l.trim().length > 0)?.trim().slice(0, 140) || '',
        rationale: rule.rationale,
        remediation: rule.remediation,
      });
    }
  }

  return findings;
}

export function collectTargetFiles(targetPath) {
  const resolved = path.resolve(targetPath);
  const stat = fs.statSync(resolved);
  if (stat.isFile()) return [resolved];

  const out = [];
  const skipDirs = new Set(['.git', 'node_modules', 'dist', 'build', '.cache']);

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skipDirs.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        const base = entry.name.toLowerCase();
        if (CODE_EXTS.has(ext) || BUILD_EXTS.has(ext) || base === 'makefile' || base === 'cmakelists.txt') {
          out.push(full);
        }
      }
    }
  }

  walk(resolved);
  return out.sort();
}

export function computeReadinessScore(findings, fileCount) {
  if (fileCount === 0) return { score: 100, grade: 'A', errors: 0, warnings: 0, infos: 0 };
  let errors = 0;
  let warnings = 0;
  let infos = 0;
  for (const f of findings) {
    if (f.severity === 'error') errors++;
    else if (f.severity === 'warning') warnings++;
    else infos++;
  }
  const penalty = errors * 18 + warnings * 6 + infos * 2;
  const score = Math.max(0, 100 - penalty);
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 55 ? 'C' : score >= 35 ? 'D' : 'F';
  return { score, grade, errors, warnings, infos };
}

export function scanPath(targetPath) {
  const baseDir = fs.statSync(path.resolve(targetPath)).isDirectory()
    ? path.resolve(targetPath)
    : path.dirname(path.resolve(targetPath));

  const files = collectTargetFiles(targetPath);
  const allFindings = [];
  const fileSummaries = [];

  for (const absFile of files) {
    const relFile = path.relative(baseDir, absFile).replace(/\\/g, '/');
    const content = fs.readFileSync(absFile, 'utf8');
    const ext = path.extname(absFile).toLowerCase();

    const fileFindings = BUILD_EXTS.has(ext)
      ? analyzeBuildfileSource(relFile, content)
      : analyzeCodeSource(relFile, content);

    allFindings.push(...fileFindings);
    const summary = computeReadinessScore(fileFindings, 1);
    fileSummaries.push({
      file: relFile,
      kind: BUILD_EXTS.has(ext) ? 'mkifs-buildfile' : 'qnx8-source',
      lines: content.split('\n').length,
      ...summary,
    });
  }

  const summary = computeReadinessScore(allFindings, files.length);
  return {
    tool: 'PulseCheck QNX8',
    version: '1.0.0',
    qnxTarget: 'QNX SDP 8.0 (x86_64 / aarch64le)',
    scannedAt: new Date().toISOString(),
    filesScanned: files.length,
    summary,
    fileSummaries,
    findings: allFindings,
  };
}
