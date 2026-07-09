/**
 * generate-excel.js
 * Generates a styled DAST report Excel workbook with:
 *   Sheet 1: Executive Summary
 *   Sheet 2: Findings (critical/high only)
 *   Sheet 3: Full Test Details (all 300+ rows)
 */

const path = require('path');

async function generateExcelReport(records, summary, outputPath) {
  let ExcelJS;
  try {
    ExcelJS = require('exceljs');
  } catch (e) {
    console.error('  exceljs not installed. Run: npm install exceljs');
    // Write a CSV fallback
    const csvPath = outputPath.replace('.xlsx', '.csv');
    const header = 'ID,Endpoint,Method,Role,Status,Expected,Finding,Severity,ResponseMs,Category,Note,Timestamp\n';
    const rows = records.map(r =>
      [r.id, `"${r.endpoint}"`, r.method, r.role, r.status, r.expected_status, r.finding, r.severity, r.response_time_ms, r.test_category, `"${r.note}"`, r.timestamp].join(',')
    ).join('\n');
    require('fs').writeFileSync(csvPath, header + rows);
    console.log(`  CSV fallback written to: ${csvPath}`);
    return;
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'TravelShield DAST Scanner';
  wb.created = new Date();

  // ─── colour palette ───────────────────────────────────────────────────────
  const CLR = {
    critical: 'FFDC143C',
    high:     'FFFF6B35',
    medium:   'FFFFD700',
    low:      'FF90EE90',
    pass:     'FF32CD32',
    header:   'FF1A1A2E',
    sub:      'FF16213E',
    stripe:   'FFF5F5FA',
    white:    'FFFFFFFF',
    dark:     'FF0F3460',
  };

  const borderAll = {
    top:    { style: 'thin', color: { argb: 'FFD0D0D0' } },
    left:   { style: 'thin', color: { argb: 'FFD0D0D0' } },
    bottom: { style: 'thin', color: { argb: 'FFD0D0D0' } },
    right:  { style: 'thin', color: { argb: 'FFD0D0D0' } },
  };

  function sevColor(sev) {
    if (sev === 'CRITICAL') return CLR.critical;
    if (sev === 'HIGH')     return CLR.high;
    if (sev === 'MEDIUM')   return CLR.medium;
    if (sev === 'LOW')      return CLR.low;
    return CLR.pass;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SHEET 1 — Executive Summary
  // ══════════════════════════════════════════════════════════════════════════
  const ws1 = wb.addWorksheet('Executive Summary', { views: [{ showGridLines: false }] });
  ws1.columns = [
    { key: 'a', width: 35 },
    { key: 'b', width: 20 },
    { key: 'c', width: 40 },
  ];

  function headerRow(ws, row, text, color, fontSize = 14) {
    const r = ws.getRow(row);
    const c = r.getCell(1);
    c.value = text;
    c.font = { bold: true, size: fontSize, color: { argb: CLR.white } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    ws.mergeCells(row, 1, row, 3);
    r.height = fontSize === 18 ? 38 : 28;
  }

  function dataRow(ws, row, label, value, severity) {
    const r = ws.getRow(row);
    r.height = 22;
    const c1 = r.getCell(1);
    c1.value = label;
    c1.font = { bold: true, size: 11, color: { argb: CLR.dark } };
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CLR.stripe } };
    c1.border = borderAll;

    const c2 = r.getCell(2);
    c2.value = value;
    c2.font = { bold: true, size: 12, color: { argb: sevColor(severity) } };
    c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9F9FF' } };
    c2.alignment = { horizontal: 'center' };
    c2.border = borderAll;
  }

  headerRow(ws1, 1,  '🛡️  TravelShield API — DAST Security Report', CLR.header, 18);
  headerRow(ws1, 2,  `Generated: ${new Date().toLocaleString()}  |  Target: http://localhost:5000`, CLR.sub, 11);
  ws1.addRow([]);

  headerRow(ws1, 4, 'EXECUTIVE SUMMARY', CLR.dark, 13);
  dataRow(ws1, 5,  'Total Test Cases Executed', summary.total, 'PASS');
  dataRow(ws1, 6,  'Total Security Findings', summary.findings, summary.findings > 0 ? 'CRITICAL' : 'PASS');
  dataRow(ws1, 7,  '🔴 CRITICAL Findings', summary.bySeverity.CRITICAL || 0, 'CRITICAL');
  dataRow(ws1, 8,  '🟠 HIGH Findings', summary.bySeverity.HIGH || 0, 'HIGH');
  dataRow(ws1, 9,  '🟡 MEDIUM Findings', summary.bySeverity.MEDIUM || 0, 'MEDIUM');
  dataRow(ws1, 10, '🟢 LOW Findings', summary.bySeverity.LOW || 0, 'LOW');
  dataRow(ws1, 11, '✅ Passing Tests', summary.bySeverity.PASS || 0, 'PASS');

  ws1.addRow([]);
  headerRow(ws1, 13, 'TEST CATEGORIES COVERED', CLR.dark, 13);

  const categories = [
    ['1', 'Authentication Bypass (AuthN)', 'Tests all protected endpoints with missing/malformed/expired/tampered tokens'],
    ['2', 'Authorisation / Privilege Escalation', 'USER role token attempts ADMIN-only endpoint access'],
    ['3', 'IDOR (Insecure Direct Object Reference)', 'Cross-user resource access via ID manipulation and path traversal'],
    ['4', 'RBAC Matrix', 'Role × endpoint cross-product verification (anon, user, admin)'],
    ['5', 'JWT Token Tampering', 'Detached sig, alg=none, role flip without re-signing'],
    ['6', 'Injection Probes', "SQL/NoSQL injection in login, search params and filter fields"],
    ['7', 'Rate Limiting', 'Rapid burst of 30+ requests to login/register endpoints'],
    ['8', 'Hardcoded Credentials', 'Static file scan for secrets, passwords, API keys in source'],
    ['BONUS', 'Design Flaw: force-reset-password', 'Public endpoint allows arbitrary account password reset without auth'],
  ];

  let r = 14;
  for (const [num, cat, desc] of categories) {
    const row = ws1.getRow(r++);
    row.height = 22;
    row.getCell(1).value = `#${num}: ${cat}`;
    row.getCell(1).font = { bold: true, size: 10, color: { argb: CLR.dark } };
    row.getCell(1).border = borderAll;
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CLR.stripe } };
    row.getCell(2).value = desc;
    row.getCell(2).font = { size: 10 };
    row.getCell(2).border = borderAll;
    ws1.mergeCells(r - 1, 2, r - 1, 3);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SHEET 2 — Findings Only
  // ══════════════════════════════════════════════════════════════════════════
  const ws2 = wb.addWorksheet('Findings', { views: [{ showGridLines: false }] });
  ws2.columns = [
    { key: 'id',       header: '#',             width: 5  },
    { key: 'sev',      header: 'Severity',       width: 12 },
    { key: 'cat',      header: 'Category',       width: 30 },
    { key: 'method',   header: 'Method',         width: 8  },
    { key: 'endpoint', header: 'Endpoint',       width: 42 },
    { key: 'role',     header: 'Role Tested',    width: 20 },
    { key: 'status',   header: 'Actual Status',  width: 14 },
    { key: 'expected', header: 'Expected Status',width: 14 },
    { key: 'note',     header: 'Finding Detail', width: 70 },
  ];

  // Style the header row
  const ws2Header = ws2.getRow(1);
  ws2Header.height = 28;
  ws2Header.eachCell(cell => {
    cell.fill   = { type: 'pattern', pattern: 'solid', fgColor: { argb: CLR.header } };
    cell.font   = { bold: true, color: { argb: CLR.white }, size: 11 };
    cell.border = borderAll;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  const findings = records.filter(f => f.finding);
  if (findings.length === 0) {
    const noFindRow = ws2.addRow(['No findings detected — all tests passed!']);
    noFindRow.getCell(1).font = { bold: true, color: { argb: CLR.pass }, size: 12 };
    ws2.mergeCells(2, 1, 2, 9);
  } else {
    for (let i = 0; i < findings.length; i++) {
      const f = findings[i];
      const row = ws2.addRow({
        id: i + 1,
        sev: f.severity,
        cat: f.test_category,
        method: f.method,
        endpoint: f.endpoint,
        role: f.role,
        status: f.status,
        expected: f.expected_status,
        note: f.note,
      });
      row.height = 22;
      const sevCell = row.getCell('sev');
      sevCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: sevColor(f.severity) } };
      sevCell.font = { bold: true, color: { argb: CLR.white } };
      row.eachCell(cell => {
        cell.border = borderAll;
        cell.alignment = { vertical: 'middle', wrapText: true };
      });
      row.getCell('note').alignment = { wrapText: true, vertical: 'top' };
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SHEET 3 — Full Test Details
  // ══════════════════════════════════════════════════════════════════════════
  const ws3 = wb.addWorksheet('Full Test Details', { views: [{ showGridLines: false }] });
  ws3.columns = [
    { key: 'id',          header: 'TC#',            width: 6  },
    { key: 'category',    header: 'Test Category',  width: 28 },
    { key: 'endpoint',    header: 'Endpoint',       width: 40 },
    { key: 'method',      header: 'Method',         width: 8  },
    { key: 'role',        header: 'Role',           width: 22 },
    { key: 'status',      header: 'HTTP Status',    width: 12 },
    { key: 'expected',    header: 'Expected',       width: 10 },
    { key: 'finding',     header: 'Finding',        width: 9  },
    { key: 'severity',    header: 'Severity',       width: 11 },
    { key: 'ms',          header: 'Response Ms',    width: 12 },
    { key: 'note',        header: 'Notes',          width: 65 },
    { key: 'timestamp',   header: 'Timestamp',      width: 22 },
  ];

  const ws3Header = ws3.getRow(1);
  ws3Header.height = 28;
  ws3Header.eachCell(cell => {
    cell.fill   = { type: 'pattern', pattern: 'solid', fgColor: { argb: CLR.header } };
    cell.font   = { bold: true, color: { argb: CLR.white }, size: 10 };
    cell.border = borderAll;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const row = ws3.addRow({
      id:        rec.id,
      category:  rec.test_category,
      endpoint:  rec.endpoint,
      method:    rec.method,
      role:      rec.role,
      status:    rec.status,
      expected:  rec.expected_status,
      finding:   rec.finding ? 'YES' : 'no',
      severity:  rec.severity,
      ms:        rec.response_time_ms,
      note:      rec.note,
      timestamp: rec.timestamp,
    });

    row.height = 20;
    // Stripe alternating rows
    const bgColor = i % 2 === 0 ? CLR.white : CLR.stripe;
    row.eachCell(cell => {
      cell.fill   = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor } };
      cell.border = borderAll;
      cell.alignment = { vertical: 'middle' };
    });

    // Colour severity cell
    const sevCell = row.getCell('severity');
    sevCell.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: sevColor(rec.severity) } };
    sevCell.font  = { bold: true, color: { argb: CLR.white }, size: 9 };
    sevCell.alignment = { horizontal: 'center', vertical: 'middle' };

    // Finding cell
    const findCell = row.getCell('finding');
    if (rec.finding) {
      findCell.font = { bold: true, color: { argb: CLR.critical } };
    }
  }

  // Freeze panes on both sheets
  ws2.views = [{ state: 'frozen', ySplit: 1, showGridLines: false }];
  ws3.views = [{ state: 'frozen', ySplit: 1, showGridLines: false }];

  // Auto-filter
  ws3.autoFilter = { from: 'A1', to: 'L1' };
  ws2.autoFilter = { from: 'A1', to: 'I1' };

  await wb.xlsx.writeFile(outputPath);
  console.log(`  ✓ Excel written: ${outputPath}`);
}

module.exports = { generateExcelReport };
