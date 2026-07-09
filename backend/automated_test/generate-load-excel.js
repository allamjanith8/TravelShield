/**
 * generate-load-excel.js
 * Generates a styled load-test Excel report:
 *   Sheet 1 — Executive Summary   (test run stats + infographic table)
 *   Sheet 2 — Per-Endpoint Stats   (RPS, avg, p95, p99 per endpoint)
 *   Sheet 3 — Full Test Details    (all 305 scenario rows with metrics)
 */

'use strict';

async function generateLoadExcel(summary, scenarios, outputPath) {
  let ExcelJS;
  try { ExcelJS = require('exceljs'); }
  catch {
    console.error('  exceljs not installed. Run: npm install exceljs');
    return;
  }

  const wb = new ExcelJS.Workbook();
  wb.creator    = 'TravelShield Load Test Runner';
  wb.created    = new Date();

  // ── Palette ─────────────────────────────────────────────────────────────────
  const C = {
    headerBg  : 'FF0F3460',   // deep navy
    subBg     : 'FF16213E',   // dark navy
    accentBg  : 'FF1A1A2E',   // charcoal
    gold      : 'FFFFD700',
    green     : 'FF32CD32',
    red       : 'FFDC143C',
    orange    : 'FFFF6B35',
    blue      : 'FF4FC3F7',
    white     : 'FFFFFFFF',
    stripe    : 'FFF5F5FA',
    passGreen : 'FF28A745',
    failRed   : 'FFDC3545',
    partialAmb: 'FFFFC107',
    textDark  : 'FF1A1A2E',
  };

  const thin = {
    top: { style:'thin', color:{argb:'FFCCCCCC'} },
    left: { style:'thin', color:{argb:'FFCCCCCC'} },
    bottom: { style:'thin', color:{argb:'FFCCCCCC'} },
    right: { style:'thin', color:{argb:'FFCCCCCC'} },
  };

  function fill(color) { return { type:'pattern', pattern:'solid', fgColor:{argb:color} }; }
  function verdictColor(v) {
    if (v === 'PASS')    return C.passGreen;
    if (v === 'FAIL')    return C.failRed;
    if (v === 'PARTIAL') return C.partialAmb;
    return C.white;
  }

  // ────────────────────────────────────────────────────────────────────────────
  // SHEET 1 — Executive Summary
  // ────────────────────────────────────────────────────────────────────────────
  const ws1 = wb.addWorksheet('Executive Summary', { views:[{showGridLines:false}] });
  ws1.columns = [
    {width:32},{width:22},{width:22},{width:20}
  ];

  function bigHeader(ws, row, text, bg, fontSize=16) {
    const r = ws.getRow(row);
    r.height = fontSize === 20 ? 44 : 32;
    ws.mergeCells(row,1,row,4);
    const c = r.getCell(1);
    c.value     = text;
    c.font      = {bold:true, size:fontSize, color:{argb:C.white}};
    c.fill      = fill(bg);
    c.alignment = {vertical:'middle', horizontal:'center'};
  }

  function metricRow(ws, row, label, value, unit='', valueFontColor=null) {
    const r = ws.getRow(row);
    r.height = 24;
    const c1 = r.getCell(1);
    c1.value     = label;
    c1.font      = {bold:true, size:11, color:{argb:C.textDark}};
    c1.fill      = fill(C.stripe);
    c1.border    = thin;
    c1.alignment = {vertical:'middle'};

    const c2 = r.getCell(2);
    c2.value     = `${value}${unit ? ' ' + unit : ''}`;
    c2.font      = {bold:true, size:12, color:{argb: valueFontColor || C.textDark}};
    c2.fill      = fill('FFFFFFFF');
    c2.border    = thin;
    c2.alignment = {horizontal:'center', vertical:'middle'};

    ws.mergeCells(row,2,row,4);
  }

  bigHeader(ws1, 1, '🚀  TravelShield API — Baseline / Load Test Report', C.headerBg, 18);
  bigHeader(ws1, 2, `${summary.vus} Virtual Users  ·  ${summary.duration_s}s Duration  ·  ${summary.rps} RPS`, C.subBg, 12);
  ws1.addRow([]);

  bigHeader(ws1, 4, 'THROUGHPUT', C.accentBg, 13);
  metricRow(ws1, 5,  '📊 Total Requests Sent',          summary.total_requests.toLocaleString(), 'requests');
  metricRow(ws1, 6,  '⚡ Requests Per Second (RPS)',     summary.rps, 'req/sec', C.gold);
  metricRow(ws1, 7,  '❌ Total Errors',                  summary.total_errors, `(${summary.error_pct}%)`, summary.error_pct > 1 ? C.red : C.passGreen);
  metricRow(ws1, 8,  '✅ Success Rate',                  (100 - summary.error_pct).toFixed(2), '%', C.passGreen);
  ws1.addRow([]);

  bigHeader(ws1, 10, 'RESPONSE TIME DISTRIBUTION', C.accentBg, 13);
  metricRow(ws1, 11, '⚡ Fastest Response (Min)',  summary.response_ms_min, 'ms', C.passGreen);
  metricRow(ws1, 12, '📈 Average Response (Avg)',  summary.response_ms_avg, 'ms', C.blue);
  metricRow(ws1, 13, '📊 Median Response (P50)',   summary.response_ms_median, 'ms', C.blue);
  metricRow(ws1, 14, '⚠️  95th Percentile (P95)',  summary.response_ms_p95, 'ms', summary.response_ms_p95 > 1000 ? C.orange : C.blue);
  metricRow(ws1, 15, '🔴 99th Percentile (P99)',   summary.response_ms_p99, 'ms', summary.response_ms_p99 > 2000 ? C.red : C.orange);
  metricRow(ws1, 16, '🐢 Slowest Response (Max)',  summary.response_ms_max, 'ms', C.red);
  ws1.addRow([]);

  bigHeader(ws1, 18, 'PERFORMANCE GRADE', C.accentBg, 13);
  const grade = summary.response_ms_avg < 200 ? 'A+ (Excellent)'
              : summary.response_ms_avg < 500 ? 'A  (Good)'
              : summary.response_ms_avg < 1000 ? 'B  (Acceptable)'
              : 'C  (Needs Improvement)';
  const gradeColor = summary.response_ms_avg < 200 ? C.passGreen
                   : summary.response_ms_avg < 500 ? C.gold
                   : summary.response_ms_avg < 1000 ? C.orange : C.red;
  metricRow(ws1, 19, '🎯 Performance Grade', grade, '', gradeColor);

  // Category breakdown table
  ws1.addRow([]);
  bigHeader(ws1, 21, 'TEST CATEGORIES BREAKDOWN', C.accentBg, 12);
  const catRow = ws1.getRow(22);
  catRow.height = 22;
  ['Category','Test Cases','Avg Response (ms)','Pass Rate %'].forEach((h,i) => {
    const c = catRow.getCell(i+1);
    c.value = h; c.font = {bold:true, size:10, color:{argb:C.white}};
    c.fill  = fill(C.headerBg); c.border = thin;
    c.alignment = {horizontal:'center', vertical:'middle'};
  });

  const catMap = {};
  for (const sc of scenarios) {
    if (!catMap[sc.category]) catMap[sc.category] = {count:0, totalMs:0, passes:0, total:0};
    catMap[sc.category].count++;
    catMap[sc.category].totalMs += sc.avg_ms;
    catMap[sc.category].passes  += sc.passes;
    catMap[sc.category].total   += sc.total_executions;
  }
  let r23 = 23;
  for (const [cat, d] of Object.entries(catMap)) {
    const row = ws1.getRow(r23++);
    row.height = 20;
    const passRate = d.total > 0 ? ((d.passes/d.total)*100).toFixed(1) : '0.0';
    [cat, d.count, Math.round(d.totalMs/d.count), `${passRate}%`].forEach((v,i) => {
      const c = row.getCell(i+1);
      c.value  = v;
      c.border = thin;
      c.fill   = fill(r23 % 2 === 0 ? C.stripe : C.white);
      c.alignment = {horizontal: i === 0 ? 'left' : 'center', vertical:'middle'};
      if (i === 3) {
        const pr = parseFloat(passRate);
        c.font = {bold:true, color:{argb: pr >= 95 ? C.passGreen : pr >= 80 ? C.orange : C.red}};
      }
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // SHEET 2 — Per-Endpoint Stats
  // ────────────────────────────────────────────────────────────────────────────
  const ws2 = wb.addWorksheet('Endpoint Stats', { views:[{showGridLines:false}] });
  ws2.columns = [
    {key:'id',       header:'TC#',        width:8},
    {key:'name',     header:'Test Case Name', width:42},
    {key:'method',   header:'Method',     width:8},
    {key:'endpoint', header:'Endpoint',   width:42},
    {key:'category', header:'Category',  width:18},
    {key:'sub',      header:'Sub-Cat',   width:16},
    {key:'expected', header:'Expected',  width:12},
    {key:'last',     header:'Last Status',width:12},
    {key:'execs',    header:'Executions',width:12},
    {key:'passes',   header:'Passes',    width:10},
    {key:'fails',    header:'Fails',     width:8},
    {key:'passPct',  header:'Pass %',    width:9},
    {key:'min',      header:'Min ms',    width:9},
    {key:'avg',      header:'Avg ms',    width:9},
    {key:'p95',      header:'P95 ms',    width:9},
    {key:'p99',      header:'P99 ms',    width:9},
    {key:'max',      header:'Max ms',    width:9},
    {key:'verdict',  header:'Verdict',   width:10},
  ];

  const hRow2 = ws2.getRow(1);
  hRow2.height = 28;
  hRow2.eachCell(c => {
    c.fill  = fill(C.headerBg);
    c.font  = {bold:true, size:10, color:{argb:C.white}};
    c.border = thin;
    c.alignment = {vertical:'middle', horizontal:'center'};
  });

  scenarios.forEach((sc, i) => {
    const row = ws2.addRow({
      id:       sc.id,
      name:     sc.name,
      method:   sc.method,
      endpoint: sc.endpoint,
      category: sc.category,
      sub:      sc.sub_category,
      expected: sc.expected_status,
      last:     sc.last_status,
      execs:    sc.total_executions,
      passes:   sc.passes,
      fails:    sc.fails,
      passPct:  sc.pass_rate_pct,
      min:      sc.min_ms,
      avg:      sc.avg_ms,
      p95:      sc.p95_ms,
      p99:      sc.p99_ms,
      max:      sc.max_ms,
      verdict:  sc.verdict,
    });
    row.height = 20;
    const bg = i % 2 === 0 ? C.white : C.stripe;
    row.eachCell(c => {
      c.fill  = fill(bg);
      c.border = thin;
      c.alignment = {vertical:'middle', horizontal:'center'};
    });
    row.getCell('name').alignment     = {wrapText:false, vertical:'middle', horizontal:'left'};
    row.getCell('endpoint').alignment = {wrapText:false, vertical:'middle', horizontal:'left'};

    const vc = row.getCell('verdict');
    vc.fill  = fill(verdictColor(sc.verdict));
    vc.font  = {bold:true, size:9, color:{argb:C.white}};

    const mc = row.getCell('method');
    const mColor = sc.method === 'GET' ? 'FF4FC3F7' : sc.method === 'POST' ? 'FF28A745' :
                   sc.method === 'PATCH' ? 'FFFFC107' : sc.method === 'DELETE' ? 'FFDC3545' : C.textDark;
    mc.font = {bold:true, size:9, color:{argb:mColor}};

    // colour avg by speed
    const avgCell = row.getCell('avg');
    if (sc.avg_ms > 1000) avgCell.font = {bold:true, color:{argb:C.red}};
    else if (sc.avg_ms > 500) avgCell.font = {bold:true, color:{argb:C.orange}};

    const passCell = row.getCell('passPct');
    if (sc.pass_rate_pct < 80)      passCell.font = {bold:true, color:{argb:C.red}};
    else if (sc.pass_rate_pct < 95) passCell.font = {bold:true, color:{argb:C.orange}};
    else                             passCell.font = {bold:true, color:{argb:C.passGreen}};
  });

  ws2.views = [{state:'frozen', ySplit:1, showGridLines:false}];
  ws2.autoFilter = {from:'A1', to:'R1'};

  // ────────────────────────────────────────────────────────────────────────────
  // SHEET 3 — Full Test Details (same columns + more data)
  // ────────────────────────────────────────────────────────────────────────────
  const ws3 = wb.addWorksheet('Full Test Details', { views:[{showGridLines:false}] });
  ws3.columns = [
    {key:'id',        header:'TC#',           width:8},
    {key:'name',      header:'Test Case',     width:50},
    {key:'category',  header:'Category',      width:18},
    {key:'sub',       header:'Sub-Category',  width:16},
    {key:'method',    header:'Method',        width:8},
    {key:'endpoint',  header:'Endpoint',      width:42},
    {key:'expected',  header:'Expected HTTP', width:14},
    {key:'last',      header:'Last Status',   width:12},
    {key:'execs',     header:'Total Runs',    width:11},
    {key:'passes',    header:'Passes',        width:9},
    {key:'fails',     header:'Fails',         width:8},
    {key:'passPct',   header:'Pass %',        width:9},
    {key:'min',       header:'Min (ms)',      width:10},
    {key:'avg',       header:'Avg (ms)',      width:10},
    {key:'median',    header:'Median (ms)',   width:12},
    {key:'p95',       header:'P95 (ms)',      width:10},
    {key:'p99',       header:'P99 (ms)',      width:10},
    {key:'max',       header:'Max (ms)',      width:10},
    {key:'errors',    header:'Errors',        width:8},
    {key:'verdict',   header:'Verdict',       width:10},
    {key:'slaPass',   header:'SLA <1s Pass',  width:13},
  ];

  const hRow3 = ws3.getRow(1);
  hRow3.height = 28;
  hRow3.eachCell(c => {
    c.fill  = fill(C.headerBg);
    c.font  = {bold:true, size:10, color:{argb:C.white}};
    c.border = thin;
    c.alignment = {vertical:'middle', horizontal:'center'};
  });

  scenarios.forEach((sc, i) => {
    const slaPass = sc.p95_ms < 1000 ? 'YES' : 'NO';
    const row = ws3.addRow({
      id:       sc.id,
      name:     sc.name,
      category: sc.category,
      sub:      sc.sub_category,
      method:   sc.method,
      endpoint: sc.endpoint,
      expected: sc.expected_status,
      last:     sc.last_status,
      execs:    sc.total_executions,
      passes:   sc.passes,
      fails:    sc.fails,
      passPct:  `${sc.pass_rate_pct}%`,
      min:      sc.min_ms,
      avg:      sc.avg_ms,
      median:   sc.median_ms,
      p95:      sc.p95_ms,
      p99:      sc.p99_ms,
      max:      sc.max_ms,
      errors:   sc.error_count,
      verdict:  sc.verdict,
      slaPass,
    });
    row.height = 20;
    const bg = i % 2 === 0 ? C.white : C.stripe;
    row.eachCell(c => {
      c.fill  = fill(bg);
      c.border = thin;
      c.alignment = {vertical:'middle', horizontal:'center'};
    });
    row.getCell('name').alignment     = {vertical:'middle', horizontal:'left', wrapText:false};
    row.getCell('endpoint').alignment = {vertical:'middle', horizontal:'left'};

    // Verdict colour
    const vc = row.getCell('verdict');
    vc.fill  = fill(verdictColor(sc.verdict));
    vc.font  = {bold:true, size:9, color:{argb:C.white}};

    // SLA colour
    const sc2 = row.getCell('slaPass');
    sc2.fill = fill(slaPass === 'YES' ? C.passGreen : C.failRed);
    sc2.font = {bold:true, color:{argb:C.white}, size:9};

    // Avg colour
    const avgC = row.getCell('avg');
    const avgV = sc.avg_ms;
    if (avgV > 1000)      avgC.font = {bold:true, color:{argb:C.red}};
    else if (avgV > 500)  avgC.font = {bold:true, color:{argb:C.orange}};
    else                  avgC.font = {color:{argb:C.textDark}};

    // Method colour
    const mc = row.getCell('method');
    const mC = sc.method === 'GET' ? 'FF4FC3F7' : sc.method === 'POST' ? 'FF28A745' :
               sc.method === 'PATCH' ? 'FFFFC107' : sc.method === 'DELETE' ? 'FFDC3545' : C.textDark;
    mc.font = {bold:true, size:9, color:{argb:mC}};

    // Fails highlight
    if (sc.fails > 0) {
      row.getCell('fails').font = {bold:true, color:{argb:C.red}};
    }
  });

  ws3.views = [{state:'frozen', ySplit:1, showGridLines:false}];
  ws3.autoFilter = {from:'A1', to:'U1'};

  await wb.xlsx.writeFile(outputPath);
  console.log(`  ✓ Excel written: ${outputPath}`);
}

module.exports = { generateLoadExcel };
