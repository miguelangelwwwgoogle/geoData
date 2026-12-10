/* ==========================================================================
   geoData GPS — Native Editable Excel (.xlsx) Workbook Exporter
   100% client-side OOXML generator built on bundled JSZip (vendor/jszip.min.js).
   Exports live formulas (SUM, AVERAGE, MAX, IF, IFERROR), frozen headers,
   auto-filters, numeric formats, PMC fitness/fatigue, PRs, 10-period progress
   and GPS segment tables editable in Excel, LibreOffice Calc & Google Sheets.
   ========================================================================== */

(function (global) {
  'use strict';

  function xmlEsc(val) {
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function colLetter(colIdx0) {
    let n = colIdx0 + 1;
    let s = '';
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function cellRef(row1, colIdx0) {
    return `${colLetter(colIdx0)}${row1}`;
  }

  // Cell builders: { v, f, s, t }
  function cStr(val, style = 0) {
    return { t: 'inlineStr', v: val === null || val === undefined ? '' : String(val), s: style };
  }

  function cNum(val, style = 5) {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) {
      return { t: 'empty', s: style };
    }
    return { t: 'n', v: Number(val), s: style };
  }

  function cFormula(formula, cachedVal = null, style = 5) {
    return {
      t: 'f',
      f: String(formula).replace(/^=/, ''),
      v: cachedVal !== null && cachedVal !== undefined && Number.isFinite(Number(cachedVal)) ? Number(cachedVal) : null,
      s: style
    };
  }

  function cFormulaStr(formula, cachedStr = '', style = 0) {
    return {
      t: 'fstr',
      f: String(formula).replace(/^=/, ''),
      v: String(cachedStr || ''),
      s: style
    };
  }

  function buildWorksheetXml(rows, colWidths = [], opts = {}) {
    const freezeTop = opts.freezeTop !== false;
    const autoFilterRef = opts.autoFilterRef || '';

    const colsXml = colWidths.length
      ? `<cols>${colWidths
          .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
          .join('')}</cols>`
      : '';

    const sheetViewsXml = freezeTop
      ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;

    const rowsXml = rows
      .map((row, rIdx) => {
        const rNum = rIdx + 1;
        const cells = (row || [])
          .map((cell, cIdx) => {
            if (!cell || cell.t === 'empty') {
              return cell && cell.s ? `<c r="${cellRef(rNum, cIdx)}" s="${cell.s}"/>` : '';
            }
            const ref = cellRef(rNum, cIdx);
            const sAttr = cell.s ? ` s="${cell.s}"` : '';
            if (cell.t === 'inlineStr') {
              return `<c r="${ref}" t="inlineStr"${sAttr}><is><t xml:space="preserve">${xmlEsc(cell.v)}</t></is></c>`;
            }
            if (cell.t === 'n') {
              return `<c r="${ref}"${sAttr}><v>${cell.v}</v></c>`;
            }
            if (cell.t === 'f') {
              const vTag = cell.v !== null ? `<v>${cell.v}</v>` : '';
              return `<c r="${ref}"${sAttr}><f>${xmlEsc(cell.f)}</f>${vTag}</c>`;
            }
            if (cell.t === 'fstr') {
              return `<c r="${ref}" t="str"${sAttr}><f>${xmlEsc(cell.f)}</f><v>${xmlEsc(cell.v)}</v></c>`;
            }
            return '';
          })
          .filter(Boolean)
          .join('');
        return `<row r="${rNum}">${cells}</row>`;
      })
      .join('');

    const afXml = autoFilterRef ? `<autoFilter ref="${autoFilterRef}"/>` : '';

    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      sheetViewsXml +
      `<sheetFormatPr defaultRowHeight="19"/>` +
      colsXml +
      `<sheetData>${rowsXml}</sheetData>` +
      afXml +
      `</worksheet>`
    );
  }

  function buildStylesXml() {
    // Style indices:
    // 0 = Normal text
    // 1 = Header (bold white on #1B5E4B pine)
    // 2 = Section banner (bold #18231F on #DCEFE8)
    // 3 = Totals label (bold on #E2E8F0)
    // 4 = Integer (#,##0)
    // 5 = Decimal 1 (0.0)
    // 6 = Decimal 2 (0.00)
    // 7 = Percent 1 (0.0%)
    // 8 = Totals Integer (#,##0 bold on #E2E8F0)
    // 9 = Totals Decimal 1 (0.0 bold on #E2E8F0)
    // 10 = Totals Decimal 2 (0.00 bold on #E2E8F0)
    // 11 = Totals Percent 1 (0.0% bold on #E2E8F0)
    // 12 = Bold label (no fill)
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="4">
    <numFmt numFmtId="164" formatCode="#,##0"/>
    <numFmt numFmtId="165" formatCode="0.0"/>
    <numFmt numFmtId="166" formatCode="0.00"/>
    <numFmt numFmtId="167" formatCode="0.0%"/>
  </numFmts>
  <fonts count="3">
    <font><sz val="10"/><color rgb="FF18231F"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF18231F"/><name val="Calibri"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1B5E4B"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDCEFE8"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF94A3B8"/></left>
      <right style="thin"><color rgb="FF94A3B8"/></right>
      <top style="medium"><color rgb="FF1B5E4B"/></top>
      <bottom style="double"><color rgb="FF1B5E4B"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="13">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="2" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="167" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="164" fontId="2" fillId="4" borderId="2" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="165" fontId="2" fillId="4" borderId="2" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="166" fontId="2" fillId="4" borderId="2" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="167" fontId="2" fillId="4" borderId="2" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="1" applyFont="1" applyBorder="1"/>
  </cellXfs>
</styleSheet>`;
  }

  function sanitizeSheetName(name) {
    return String(name || 'Hoja')
      .replace(/[\[\]\*\?\/\\:]/g, '_')
      .slice(0, 31);
  }

  async function buildWorkbookBlob(sheets) {
    if (typeof global.JSZip === 'undefined') {
      throw new Error('JSZip no está disponible para generar el archivo Excel.');
    }
    const zip = new global.JSZip();

    const safeSheets = sheets.map((sh, i) => ({
      id: i + 1,
      name: sanitizeSheetName(sh.name),
      xml: buildWorksheetXml(sh.rows, sh.colWidths || [], sh.opts || {})
    }));

    const sheetOverrides = safeSheets
      .map(
        (sh) =>
          `<Override PartName="/xl/worksheets/sheet${sh.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      )
      .join('');

    zip.file(
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheetOverrides}
</Types>`
    );

    zip.file(
      '_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    );

    const wbSheetsXml = safeSheets
      .map((sh) => `<sheet name="${xmlEsc(sh.name)}" sheetId="${sh.id}" r:id="rId${sh.id}"/>`)
      .join('');

    zip.file(
      'xl/workbook.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <bookViews><workbookView xWindow="0" yWindow="0" windowWidth="22000" windowHeight="14000"/></bookViews>
  <sheets>${wbSheetsXml}</sheets>
  <calcPr calcId="191029" fullCalcOnLoad="1"/>
</workbook>`
    );

    const wbRelsXml = safeSheets
      .map(
        (sh) =>
          `<Relationship Id="rId${sh.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sh.id}.xml"/>`
      )
      .join('');

    zip.file(
      'xl/_rels/workbook.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wbRelsXml}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
    );

    zip.file('xl/styles.xml', buildStylesXml());
    safeSheets.forEach((sh) => {
      zip.file(`xl/worksheets/sheet${sh.id}.xml`, sh.xml);
    });

    return zip.generateAsync({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 }
    });
  }

  /**
   * Build full editable Sports Analysis Excel (.xlsx) workbook with live formulas:
   *  - Sheet 1: Resumen_PMC (editable biometric profile + KPI formulas + PMC CTL/ATL/TSB/ACWR + PRs)
   *  - Sheet 2: Actividades (raw + formula-calculated sports indicators + TOTAL/MEDIA row)
   *  - Sheet 3: Progreso_10_Tramos (10-period buckets + totals + 5v5 trend formulas)
   *  - Sheet 4: Tramos_GPS (per-segment GPS velocity/HR/elevation breakdown)
   */
  async function generateSportsAnalysisXlsx({
    title = 'Análisis Deportivo geoData',
    activities = [],
    buckets = [],
    periodLabel = 'Semanas',
    userProfile = {},
    pmc = null
  }) {
    const SA = global.SportsAnalytics;
    const list = Array.isArray(activities) ? activities : [];
    const profile = {
      weightKg: Number(userProfile.weightKg) || 75,
      age: Number(userProfile.age) || 40,
      gender: userProfile.gender || 'M',
      heightCm: Number(userProfile.heightCm) || 175,
      restHr: Number(userProfile.restHr) || 60
    };
    const pmcData = pmc || (SA && SA.computeTrainingLoadPMC ? SA.computeTrainingLoadPMC(list) : { ctl: 0, atl: 0, tsb: 0, acwr: 0, statusLabel: 'Sin carga', prs: {} });

    // ------------------------------------------------------------------
    // SHEET 2: Actividades (built first so we know exact row bounds)
    // ------------------------------------------------------------------
    const actHeaders = [
      'Fecha', 'Actividad', 'Tipo', 'Zona',
      'Distancia (km)', 'Tiempo total (min)', 'Tiempo mov. (min)', 'Desnivel + (m)', 'Desnivel - (m)',
      'Vel. media (km/h)', 'Vel. mov. (km/h)', 'Vel. máx (km/h)', 'GAP (min/km)', 'VAM (m/h)',
      'Potencia (W)', 'Potencia (W/kg)', 'FC media (lpm)', 'FC máx (lpm)', '% FCmáx',
      'Cadencia', 'Calorías (kcal)', 'Kcal/km', 'TRIMP', 'VO2max est.',
      'Vel/100 lpm', 'EF (m/lat)', 'Deriva (%)', 'FC 1ª mitad', 'FC 2ª mitad',
      'Consist. σ (km/h)', 'CV (%)', 'Split 1ª→2ª (%)', 'Latidos/km', 'Recup. card. (lpm)'
    ];

    const actRows = [actHeaders.map((h) => cStr(h, 1))];

    const sportLabels = { bici: 'Bici / MTB', correr: 'Correr', senderismo: 'Senderismo' };

    list.forEach((it, idx) => {
      const r = idx + 2; // 1-based Excel row
      const m = it.metrics || it;
      const ef = m.efficiency || {};
      const dtStr = it.dateMs
        ? new Date(it.dateMs).toISOString().slice(0, 10)
        : m.date
          ? String(m.date).slice(0, 10)
          : '';
      const distKm = Number(m.totalDistKm) || 0;
      const totMin = Number(((Number(m.totalSec) || 0) / 60).toFixed(2));
      const movMin = Number(((Number(m.movingSec) || Number(m.totalSec) || 0) / 60).toFixed(2));
      const avgSpd = totMin > 0 ? Number((distKm / (totMin / 60)).toFixed(2)) : Number(m.avgSpeedKmh) || 0;
      const movSpd = movMin > 0 ? Number((distKm / (movMin / 60)).toFixed(2)) : Number(m.avgMovingSpeedKmh) || avgSpd;
      const gapMinKm = Number.isFinite(ef.gapSecPerKm) ? Number((ef.gapSecPerKm / 60).toFixed(2)) : null;
      const powW = Number.isFinite(ef.avgPowerW) ? ef.avgPowerW : Number.isFinite(m.avgPowerW) ? m.avgPowerW : null;
      const wKgVal = powW && profile.weightKg > 0 ? Number((powW / profile.weightKg).toFixed(2)) : null;
      const avgHr = Number.isFinite(m.avgHr) ? m.avgHr : null;
      const maxHr = Number.isFinite(m.maxHr) ? m.maxHr : null;
      const estMaxHr = Math.round(208 - 0.7 * profile.age);
      const pctMaxHrDec = avgHr && estMaxHr > 0 ? Number((avgHr / estMaxHr).toFixed(4)) : null;
      const cals = Number.isFinite(m.calories) ? m.calories : null;
      const kcalKm = cals && distKm > 0 ? Number((cals / distKm).toFixed(1)) : null;
      const vel100 = avgHr && avgHr > 0 ? Number(((movSpd / avgHr) * 100).toFixed(2)) : null;
      const efVal = avgHr && avgHr > 0 ? Number((((movSpd * 1000) / 60) / avgHr).toFixed(3)) : null;
      const beatsKm = avgHr && distKm > 0 ? Math.round((avgHr * totMin) / distKm) : null;

      actRows.push([
        cStr(dtStr, 0),
        cStr(it.name || m.name || 'Actividad', 0),
        cStr(sportLabels[it.activity || m.activity] || (it.activity || 'Senderismo'), 0),
        cStr(it.zone || m.zone || '', 0),
        cNum(distKm, 6),
        cNum(totMin, 5),
        cNum(movMin, 5),
        cNum(m.ascentM || 0, 4),
        cNum(m.descentM || 0, 4),
        cFormula(`IF(F${r}>0,E${r}/(F${r}/60),0)`, avgSpd, 5),
        cFormula(`IF(G${r}>0,E${r}/(G${r}/60),0)`, movSpd, 5),
        cNum(m.maxSpeedKmh, 5),
        cNum(gapMinKm, 6),
        cNum(ef.vamMh ?? m.vamMh, 4),
        cNum(powW, 4),
        powW ? cFormula(`IF(AND(O${r}>0,Resumen_PMC!$B$3>0),O${r}/Resumen_PMC!$B$3,"")`, wKgVal, 6) : cNum(null, 6),
        cNum(avgHr, 4),
        cNum(maxHr, 4),
        avgHr ? cFormula(`IF(AND(Q${r}>0,Resumen_PMC!$B$8>0),Q${r}/Resumen_PMC!$B$8,"")`, pctMaxHrDec, 7) : cNum(null, 7),
        cNum(m.avgCadence, 4),
        cNum(cals, 4),
        cals ? cFormula(`IF(AND(E${r}>0,U${r}>0),U${r}/E${r},"")`, kcalKm, 5) : cNum(null, 5),
        cNum(m.trimp, 4),
        cNum(ef.estVo2Max ?? m.estVo2Max, 4),
        avgHr ? cFormula(`IF(Q${r}>0,K${r}/Q${r}*100,"")`, vel100, 6) : cNum(null, 6),
        avgHr ? cFormula(`IF(Q${r}>0,(K${r}*1000/60)/Q${r},"")`, efVal, 6) : cNum(null, 6),
        cNum(ef.cardiacDriftPct, 5),
        cNum(ef.firstHalfHr, 4),
        cNum(ef.secondHalfHr, 4),
        cNum(ef.speedStdDev, 6),
        cNum(ef.speedCvPct, 5),
        cNum(ef.splitPct ?? m.splitPct, 5),
        avgHr ? cFormula(`IF(AND(E${r}>0,Q${r}>0),Q${r}*F${r}/E${r},"")`, beatsKm, 4) : cNum(null, 4),
        cNum(ef.hrRecoveryDrop, 4)
      ]);
    });

    const firstDataRow = 2;
    const lastDataRow = Math.max(2, list.length + 1);
    const hasRows = list.length > 0;

    if (hasRows) {
      actRows.push([
        cStr('TOTAL / MEDIA', 3),
        cFormula(`COUNTA(B${firstDataRow}:B${lastDataRow})`, list.length, 8),
        cStr('', 3),
        cStr('', 3),
        cFormula(`SUM(E${firstDataRow}:E${lastDataRow})`, null, 10),
        cFormula(`SUM(F${firstDataRow}:F${lastDataRow})`, null, 9),
        cFormula(`SUM(G${firstDataRow}:G${lastDataRow})`, null, 9),
        cFormula(`SUM(H${firstDataRow}:H${lastDataRow})`, null, 8),
        cFormula(`SUM(I${firstDataRow}:I${lastDataRow})`, null, 8),
        cFormula(`IFERROR(AVERAGE(J${firstDataRow}:J${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(AVERAGE(K${firstDataRow}:K${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(MAX(L${firstDataRow}:L${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(AVERAGE(M${firstDataRow}:M${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(N${firstDataRow}:N${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(O${firstDataRow}:O${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(P${firstDataRow}:P${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(Q${firstDataRow}:Q${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(MAX(R${firstDataRow}:R${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(S${firstDataRow}:S${lastDataRow}),0)`, null, 11),
        cFormula(`IFERROR(AVERAGE(T${firstDataRow}:T${lastDataRow}),0)`, null, 8),
        cFormula(`SUM(U${firstDataRow}:U${lastDataRow})`, null, 8),
        cFormula(`IFERROR(AVERAGE(V${firstDataRow}:V${lastDataRow}),0)`, null, 9),
        cFormula(`SUM(W${firstDataRow}:W${lastDataRow})`, null, 8),
        cFormula(`IFERROR(AVERAGE(X${firstDataRow}:X${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(Y${firstDataRow}:Y${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(Z${firstDataRow}:Z${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(AA${firstDataRow}:AA${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(AVERAGE(AB${firstDataRow}:AB${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(AC${firstDataRow}:AC${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(AD${firstDataRow}:AD${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(AE${firstDataRow}:AE${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(AVERAGE(AF${firstDataRow}:AF${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(AVERAGE(AG${firstDataRow}:AG${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(AH${firstDataRow}:AH${lastDataRow}),0)`, null, 8)
      ]);
    }

    const actColWidths = [
      12, 28, 12, 18,
      13, 14, 14, 13, 13,
      14, 14, 13, 12, 11,
      12, 13, 13, 12, 10,
      10, 13, 10, 10, 11,
      12, 11, 11, 11, 11,
      13, 9, 13, 11, 13
    ];

    // ------------------------------------------------------------------
    // SHEET 1: Resumen_PMC (Editable Biometrics + Live Formula Dashboard)
    // ------------------------------------------------------------------
    const estMaxHrInit = Math.round(208 - 0.7 * profile.age);
    const rng = (col) => `Actividades!${col}${firstDataRow}:${col}${lastDataRow}`;
    const sumOr0 = (col) => (hasRows ? `SUM(${rng(col)})` : '0');
    const avgOr0 = (col) => (hasRows ? `IFERROR(AVERAGE(${rng(col)}),0)` : '0');
    const maxOr0 = (col) => (hasRows ? `IFERROR(MAX(${rng(col)}),0)` : '0');

    const resumenRows = [
      [cStr(title, 1), cStr('Valor', 1), cStr('Unidad / Nota', 1)], // Row 1
      [cStr('PERFIL BIOMÉTRICO (EDITABLE)', 2), cStr('', 2), cStr('Al editar Peso o Edad se recalculan W/kg, FCmáx y %FCmáx', 2)], // Row 2
      [cStr('Peso corporal', 12), cNum(profile.weightKg, 5), cStr('kg', 0)], // Row 3 -> B3
      [cStr('Edad', 12), cNum(profile.age, 4), cStr('años', 0)], // Row 4 -> B4
      [cStr('Género', 12), cStr(profile.gender === 'F' ? 'Mujer' : profile.gender === 'O' ? 'Otro' : 'Hombre', 0), cStr('M / F / O', 0)], // Row 5
      [cStr('Altura', 12), cNum(profile.heightCm, 4), cStr('cm', 0)], // Row 6 -> B6
      [cStr('FC en reposo', 12), cNum(profile.restHr, 4), cStr('lpm', 0)], // Row 7 -> B7
      [cStr('FCmáx (Tanaka = 208 - 0.7*Edad)', 12), cFormula('ROUND(208-0.7*B4,0)', estMaxHrInit, 4), cStr('lpm (fórmula)', 0)], // Row 8 -> B8
      [cStr('IMC', 12), cFormula('IF(B6>0,B3/((B6/100)^2),0)', Number((profile.weightKg / Math.pow(profile.heightCm / 100, 2)).toFixed(1)), 5), cStr('kg/m² (fórmula)', 0)], // Row 9
      [], // Row 10
      [cStr('RESUMEN GLOBAL DE ACTIVIDADES (FÓRMULAS)', 2), cStr('', 2), cStr('Calculado dinámicamente desde la hoja Actividades', 2)], // Row 11
      [cStr('Total actividades', 12), cFormula(hasRows ? `COUNTA(${rng('B')})` : '0', list.length, 4), cStr('sesiones', 0)], // Row 12
      [cStr('Distancia total', 12), cFormula(sumOr0('E'), null, 6), cStr('km', 0)], // Row 13
      [cStr('Tiempo total', 12), cFormula(sumOr0('F'), null, 5), cStr('min', 0)], // Row 14
      [cStr('Desnivel positivo acumulado', 12), cFormula(sumOr0('H'), null, 4), cStr('m', 0)], // Row 15
      [cStr('Velocidad media', 12), cFormula(avgOr0('J'), null, 5), cStr('km/h', 0)], // Row 16
      [cStr('Calorías totales', 12), cFormula(sumOr0('U'), null, 4), cStr('kcal', 0)], // Row 17
      [cStr('Carga TRIMP total', 12), cFormula(sumOr0('W'), null, 4), cStr('pts TRIMP', 0)], // Row 18
      [cStr('Pulso medio global', 12), cFormula(avgOr0('Q'), null, 4), cStr('lpm', 0)], // Row 19
      [cStr('Potencia media estimada', 12), cFormula(avgOr0('O'), null, 4), cStr('W', 0)], // Row 20
      [cStr('VO₂max estimado medio', 12), cFormula(avgOr0('X'), null, 5), cStr('ml/kg/min', 0)], // Row 21
      [], // Row 22
      [cStr('CONTROL DE CARGA PMC (FORMA / FATIGA)', 2), cStr('', 2), cStr('EWMA Banister/Coggan sobre carga TRIMP diaria', 2)], // Row 23
      [cStr('CTL — Forma crónica (42 días)', 12), cNum(pmcData.ctl, 5), cStr('TRIMP/día (42d)', 0)], // Row 24 -> B24
      [cStr('ATL — Fatiga aguda (7 días)', 12), cNum(pmcData.atl, 5), cStr('TRIMP/día (7d)', 0)], // Row 25 -> B25
      [cStr('TSB — Equilibrio / Frescura (CTL - ATL)', 12), cFormula('B24-B25', pmcData.tsb, 5), cStr('>0 fresco · <0 fatigado', 0)], // Row 26 -> B26
      [cStr('ACWR — Ratio Aguda / Crónica (ATL / CTL)', 12), cFormula('IF(B24>=0.5,B25/B24,IF(B25>0,1,0))', pmcData.acwr, 6), cStr('Zona dulce: 0.80 – 1.30', 0)], // Row 27 -> B27
      [
        cStr('Estado de forma', 12),
        cFormulaStr('IF(AND(B24<0.5,B25<0.5),"Sin carga",IF(B27>1.5,"Sobrecarga",IF(B27>1.3,"Carga alta",IF(B27>=0.8,"Óptimo","Fresco"))))', pmcData.statusLabel, 12),
        cStr('Evaluación automática ACWR', 0)
      ], // Row 28
      [], // Row 29
      [cStr('RÉCORDS PERSONALES (PRs)', 2), cStr('', 2), cStr('Calculados con MAX() sobre Actividades', 2)], // Row 30
      [cStr('Mayor distancia', 12), cFormula(maxOr0('E'), pmcData.prs?.maxDist?.val ?? null, 6), cStr('km', 0)],
      [cStr('Mayor desnivel +', 12), cFormula(maxOr0('H'), pmcData.prs?.maxAscent?.val ?? null, 4), cStr('m', 0)],
      [cStr('Mayor velocidad media', 12), cFormula(maxOr0('J'), pmcData.prs?.maxSpeed?.val ?? null, 5), cStr('km/h', 0)],
      [cStr('Mayor carga TRIMP', 12), cFormula(maxOr0('W'), pmcData.prs?.maxTrimp?.val ?? null, 4), cStr('TRIMP', 0)],
      [cStr('Mejor VO₂max estimado', 12), cFormula(maxOr0('X'), pmcData.prs?.bestVo2?.val ?? null, 4), cStr('ml/kg/min', 0)]
    ];

    // ------------------------------------------------------------------
    // SHEET 3: Progreso_10_Tramos (10 buckets + Totals + 5v5 Trend)
    // ------------------------------------------------------------------
    const progHeaders = [
      `Tramo (${periodLabel})`, 'Actividades', 'Distancia (km)', 'Tiempo (min)', 'Dur. media (min)', 'Desnivel + (m)', 'Calorías (kcal)', 'Carga TRIMP'
    ];
    const progRows = [progHeaders.map((h) => cStr(h, 1))];
    const bList = Array.isArray(buckets) ? buckets : [];
    bList.forEach((b, idx) => {
      const r = idx + 2;
      const avgD = b.count > 0 ? Number((b.min / b.count).toFixed(1)) : 0;
      progRows.push([
        cStr(b.label || `T${idx + 1}`, 0),
        cNum(b.count || 0, 4),
        cNum(Number((b.km || 0).toFixed(2)), 6),
        cNum(Math.round(b.min || 0), 4),
        cFormula(`IF(B${r}>0,D${r}/B${r},0)`, avgD, 5),
        cNum(Math.round(b.ascent || 0), 4),
        cNum(Math.round(b.kcal || 0), 4),
        cNum(Math.round(b.trimp || 0), 4)
      ]);
    });

    if (bList.length > 0) {
      const bEnd = bList.length + 1;
      const rTot = bEnd + 1;
      const rAvg = bEnd + 2;
      progRows.push([
        cStr('TOTAL 10 TRAMOS', 3),
        cFormula(`SUM(B2:B${bEnd})`, null, 8),
        cFormula(`SUM(C2:C${bEnd})`, null, 10),
        cFormula(`SUM(D2:D${bEnd})`, null, 8),
        cFormula(`IF(B${rTot}>0,D${rTot}/B${rTot},0)`, null, 9),
        cFormula(`SUM(F2:F${bEnd})`, null, 8),
        cFormula(`SUM(G2:G${bEnd})`, null, 8),
        cFormula(`SUM(H2:H${bEnd})`, null, 8)
      ]);
      progRows.push([
        cStr('MEDIA POR TRAMO', 3),
        cFormula(`AVERAGE(B2:B${bEnd})`, null, 9),
        cFormula(`AVERAGE(C2:C${bEnd})`, null, 10),
        cFormula(`AVERAGE(D2:D${bEnd})`, null, 9),
        cFormula(`IFERROR(AVERAGE(E2:E${bEnd}),0)`, null, 9),
        cFormula(`AVERAGE(F2:F${bEnd})`, null, 8),
        cFormula(`AVERAGE(G2:G${bEnd})`, null, 8),
        cFormula(`AVERAGE(H2:H${bEnd})`, null, 8)
      ]);
      if (bList.length === 10) {
        const rPrev5 = rAvg + 2;
        const rNext5 = rAvg + 3;
        progRows.push([]);
        progRows.push([
          cStr('5 TRAMOS ANTERIORES', 2),
          cFormula('SUM(B2:B6)', null, 4),
          cFormula('SUM(C2:C6)', null, 6),
          cFormula('SUM(D2:D6)', null, 4),
          cFormula(`IF(B${rPrev5}>0,D${rPrev5}/B${rPrev5},0)`, null, 5),
          cFormula('SUM(F2:F6)', null, 4),
          cFormula('SUM(G2:G6)', null, 4),
          cFormula('SUM(H2:H6)', null, 4)
        ]);
        progRows.push([
          cStr('5 TRAMOS RECIENTES', 2),
          cFormula('SUM(B7:B11)', null, 4),
          cFormula('SUM(C7:C11)', null, 6),
          cFormula('SUM(D7:D11)', null, 4),
          cFormula(`IF(B${rNext5}>0,D${rNext5}/B${rNext5},0)`, null, 5),
          cFormula('SUM(F7:F11)', null, 4),
          cFormula('SUM(G7:G11)', null, 4),
          cFormula('SUM(H7:H11)', null, 4)
        ]);
        progRows.push([
          cStr('TENDENCIA (%)', 3),
          cFormula(`IF(B${rPrev5}>0,(B${rNext5}-B${rPrev5})/B${rPrev5},0)`, null, 11),
          cFormula(`IF(C${rPrev5}>0,(C${rNext5}-C${rPrev5})/C${rPrev5},0)`, null, 11),
          cFormula(`IF(D${rPrev5}>0,(D${rNext5}-D${rPrev5})/D${rPrev5},0)`, null, 11),
          cFormula(`IF(E${rPrev5}>0,(E${rNext5}-E${rPrev5})/E${rPrev5},0)`, null, 11),
          cFormula(`IF(F${rPrev5}>0,(F${rNext5}-F${rPrev5})/F${rPrev5},0)`, null, 11),
          cFormula(`IF(G${rPrev5}>0,(G${rNext5}-G${rPrev5})/G${rPrev5},0)`, null, 11),
          cFormula(`IF(H${rPrev5}>0,(H${rNext5}-H${rPrev5})/H${rPrev5},0)`, null, 11)
        ]);
      }
    }

    // ------------------------------------------------------------------
    // SHEET 4: Tramos_GPS (Per-segment speed/HR/elevation breakdown)
    // ------------------------------------------------------------------
    const segHeaders = [
      'Sesión', 'Tramo', 'Dist. tramo (km)', 'Tiempo (s)', 'Vel. tramo (km/h)', 'Pulso medio (lpm)', 'Subida (m)', 'Bajada (m)', 'Cota (m)'
    ];
    const segRows = [segHeaders.map((h) => cStr(h, 1))];
    list.slice(0, 25).forEach((it) => {
      const m = it.metrics || it;
      const segs = Array.isArray(m.segments) ? m.segments : [];
      const sName = it.name || m.shortLabel || m.name || 'Sesión';
      segs.forEach((sg) => {
        const r = segRows.length + 1;
        const dKm = Number((sg.distKm || 0).toFixed(3));
        const tSec = Math.round(sg.timeSec || 0);
        const spd = tSec > 0 ? Number(((dKm / tSec) * 3600).toFixed(2)) : Number(sg.speedKmh) || 0;
        segRows.push([
          cStr(sName, 0),
          cStr(sg.label || '', 0),
          cNum(dKm, 6),
          cNum(tSec, 4),
          tSec > 0 ? cFormula(`IF(D${r}>0,C${r}/(D${r}/3600),0)`, spd, 5) : cNum(sg.speedKmh, 5),
          cNum(sg.avgHr, 4),
          cNum(sg.gainM || 0, 4),
          cNum(sg.lossM || 0, 4),
          cNum(sg.ele || 0, 4)
        ]);
      });
    });

    const sheets = [
      {
        name: 'Resumen_PMC',
        rows: resumenRows,
        colWidths: [38, 18, 44],
        opts: { freezeTop: true }
      },
      {
        name: 'Actividades',
        rows: actRows,
        colWidths: actColWidths,
        opts: { freezeTop: true, autoFilterRef: `A1:AH${lastDataRow}` }
      }
    ];

    if (bList.length > 0) {
      sheets.push({
        name: 'Progreso_10_Tramos',
        rows: progRows,
        colWidths: [20, 13, 15, 14, 15, 14, 15, 13],
        opts: { freezeTop: true }
      });
    }

    if (segRows.length > 1) {
      sheets.push({
        name: 'Tramos_GPS',
        rows: segRows,
        colWidths: [26, 12, 15, 12, 16, 16, 12, 12, 11],
        opts: { freezeTop: true, autoFilterRef: `A1:I${segRows.length}` }
      });
    }

    return buildWorkbookBlob(sheets);
  }

  global.ExcelExporter = {
    generateSportsAnalysisXlsx
  };
})(window);
