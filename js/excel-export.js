/* ==========================================================================
   geoData GPS — Native Editable Excel (.xlsx) Workbook + Charts Exporter
   100% client-side OOXML generator built on bundled JSZip (vendor/jszip.min.js).
   Creates a 6-sheet sports-science workbook with live Excel formulas AND
   8 native embedded DrawingML interactive charts (PMC 42d, 10-Period Progress,
   Time Comparison, Heart Rate, Speed vs HR Scatter, Effort TSS/TRIMP/Durability,
   HR Zones Z1-Z5 Polarized 80/20, and GPS Segment Speed/HR Profile).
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

  // Cell builders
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

  /* ========================================================================
     OOXML DrawingML Native Charts Builder (Bar, Horizontal Bar, Line, Scatter)
     ======================================================================== */

  function chartTitleXml(titleText) {
    return (
      `<c:title><c:tx><c:rich>` +
      `<a:bodyPr/><a:lstStyle/>` +
      `<a:p><a:pPr><a:defRPr sz="1150" b="1"><a:solidFill><a:srgbClr val="18231F"/></a:solidFill></a:defRPr></a:pPr>` +
      `<a:r><a:rPr lang="es-ES" sz="1150" b="1"><a:solidFill><a:srgbClr val="18231F"/></a:solidFill></a:rPr><a:t>${xmlEsc(titleText)}</a:t></a:r></a:p>` +
      `</c:rich></c:tx><c:overlay val="0"/></c:title>`
    );
  }

  function axisTitleXml(label) {
    if (!label) return '';
    return (
      `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/>` +
      `<a:p><a:r><a:rPr lang="es-ES" sz="900" b="1"><a:solidFill><a:srgbClr val="475569"/></a:solidFill></a:rPr><a:t>${xmlEsc(label)}</a:t></a:r></a:p>` +
      `</c:rich></c:tx><c:overlay val="0"/></c:title>`
    );
  }

  function buildChartXml(cfg) {
    const type = cfg.type || 'col'; // 'col' | 'hbar' | 'line' | 'scatter'
    const catAxId = 100100;
    const valAxId = 100200;
    let plotInner = '';

    if (type === 'col' || type === 'hbar') {
      const barDir = type === 'hbar' ? 'bar' : 'col';
      const serXml = (cfg.series || [])
        .map(
          (s, idx) =>
            `<c:ser>` +
            `<c:idx val="${idx}"/><c:order val="${idx}"/>` +
            `<c:tx><c:v>${xmlEsc(s.name)}</c:v></c:tx>` +
            `<c:spPr><a:solidFill><a:srgbClr val="${s.color || '1B5E4B'}"/></a:solidFill></c:spPr>` +
            `<c:invertIfNegative val="0"/>` +
            `<c:cat><c:strRef><c:f>${xmlEsc(s.catRef)}</c:f></c:strRef></c:cat>` +
            `<c:val><c:numRef><c:f>${xmlEsc(s.valRef)}</c:f></c:numRef></c:val>` +
            `</c:ser>`
        )
        .join('');

      plotInner =
        `<c:barChart><c:barDir val="${barDir}"/><c:grouping val="clustered"/><c:varyColors val="0"/>` +
        serXml +
        `<c:gapWidth val="75"/><c:axId val="${catAxId}"/><c:axId val="${valAxId}"/></c:barChart>` +
        `<c:catAx><c:axId val="${catAxId}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/>` +
        `<c:axPos val="${type === 'hbar' ? 'l' : 'b'}"/><c:tickLblPos val="nextTo"/><c:crossAx val="${valAxId}"/><c:crosses val="autoZero"/>` +
        `<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx>` +
        `<c:valAx><c:axId val="${valAxId}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/>` +
        `<c:axPos val="${type === 'hbar' ? 'b' : 'l'}"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>` +
        axisTitleXml(cfg.yTitle) +
        `<c:tickLblPos val="nextTo"/><c:crossAx val="${catAxId}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
    } else if (type === 'line') {
      const serXml = (cfg.series || [])
        .map(
          (s, idx) =>
            `<c:ser>` +
            `<c:idx val="${idx}"/><c:order val="${idx}"/>` +
            `<c:tx><c:v>${xmlEsc(s.name)}</c:v></c:tx>` +
            `<c:spPr><a:ln w="${s.width || 22225}" cap="rnd"><a:solidFill><a:srgbClr val="${s.color || '2563EB'}"/></a:solidFill></a:ln></c:spPr>` +
            `<c:marker><c:symbol val="${s.marker || 'none'}"/></c:marker>` +
            `<c:cat><c:strRef><c:f>${xmlEsc(s.catRef)}</c:f></c:strRef></c:cat>` +
            `<c:val><c:numRef><c:f>${xmlEsc(s.valRef)}</c:f></c:numRef></c:val>` +
            `<c:smooth val="1"/>` +
            `</c:ser>`
        )
        .join('');

      plotInner =
        `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>` +
        serXml +
        `<c:marker val="0"/><c:smooth val="1"/><c:axId val="${catAxId}"/><c:axId val="${valAxId}"/></c:lineChart>` +
        `<c:catAx><c:axId val="${catAxId}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/>` +
        `<c:axPos val="b"/><c:tickLblPos val="nextTo"/><c:crossAx val="${valAxId}"/><c:crosses val="autoZero"/>` +
        `<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx>` +
        `<c:valAx><c:axId val="${valAxId}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/>` +
        `<c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>` +
        axisTitleXml(cfg.yTitle) +
        `<c:tickLblPos val="nextTo"/><c:crossAx val="${catAxId}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
    } else if (type === 'scatter') {
      const serXml = (cfg.series || [])
        .map(
          (s, idx) =>
            `<c:ser>` +
            `<c:idx val="${idx}"/><c:order val="${idx}"/>` +
            `<c:tx><c:v>${xmlEsc(s.name)}</c:v></c:tx>` +
            `<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>` +
            `<c:marker><c:symbol val="circle"/><c:size val="8"/><c:spPr><a:solidFill><a:srgbClr val="${s.color || 'DC2626'}"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:marker>` +
            `<c:xVal><c:numRef><c:f>${xmlEsc(s.xRef)}</c:f></c:numRef></c:xVal>` +
            `<c:yVal><c:numRef><c:f>${xmlEsc(s.yRef)}</c:f></c:numRef></c:yVal>` +
            `</c:ser>`
        )
        .join('');

      plotInner =
        `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>` +
        serXml +
        `<c:axId val="${catAxId}"/><c:axId val="${valAxId}"/></c:scatterChart>` +
        `<c:valAx><c:axId val="${catAxId}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/>` +
        `<c:axPos val="b"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>` +
        axisTitleXml(cfg.xTitle) +
        `<c:tickLblPos val="nextTo"/><c:crossAx val="${valAxId}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>` +
        `<c:valAx><c:axId val="${valAxId}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/>` +
        `<c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>` +
        axisTitleXml(cfg.yTitle) +
        `<c:tickLblPos val="nextTo"/><c:crossAx val="${catAxId}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
    }

    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ` +
      `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
      `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<c:roundedCorners val="1"/>` +
      `<c:chart>` +
      chartTitleXml(cfg.title || 'Gráfica') +
      `<c:autoTitleDeleted val="0"/>` +
      `<c:plotArea><c:layout/>${plotInner}</c:plotArea>` +
      `<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>` +
      `<c:plotVisOnly val="1"/>` +
      `</c:chart>` +
      `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr>` +
      `</c:chartSpace>`
    );
  }

  function buildDrawingXml(chartPlacements) {
    const anchors = chartPlacements
      .map(
        (p, idx) =>
          `<xdr:twoCellAnchor>` +
          `<xdr:from><xdr:col>${p.fromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${p.fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
          `<xdr:to><xdr:col>${p.toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${p.toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
          `<xdr:graphicFrame macro="">` +
          `<xdr:nvGraphicFramePr><xdr:cNvPr id="${idx + 2}" name="Grafica ${idx + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
          `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>` +
          `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">` +
          `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId${idx + 1}"/>` +
          `</a:graphicData></a:graphic>` +
          `</xdr:graphicFrame>` +
          `<xdr:clientData/>` +
          `</xdr:twoCellAnchor>`
      )
      .join('');

    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" ` +
      `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
      anchors +
      `</xdr:wsDr>`
    );
  }

  function buildWorksheetXml(rows, colWidths = [], opts = {}) {
    const freezeTop = opts.freezeTop !== false;
    const autoFilterRef = opts.autoFilterRef || '';
    const hasDrawing = Boolean(opts.hasDrawing);

    const colsXml = colWidths.length
      ? `<cols>${colWidths
          .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
          .join('')}</cols>`
      : '';

    const sheetViewsXml = freezeTop
      ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      : `<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>`;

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
    const drawXml = hasDrawing ? `<drawing r:id="rId1"/>` : '';

    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
      `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      sheetViewsXml +
      `<sheetFormatPr defaultRowHeight="19"/>` +
      colsXml +
      `<sheetData>${rowsXml}</sheetData>` +
      afXml +
      drawXml +
      `</worksheet>`
    );
  }

  function buildStylesXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="4">
    <numFmt numFmtId="164" formatCode="#,##0"/>
    <numFmt numFmtId="165" formatCode="0.0"/>
    <numFmt numFmtId="166" formatCode="0.00"/>
    <numFmt numFmtId="167" formatCode="0.0%"/>
  </numFmts>
  <fonts count="4">
    <font><sz val="10"/><color rgb="FF18231F"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF18231F"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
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
  <cellXfs count="14">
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
    <xf numFmtId="0" fontId="3" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;
  }

  function sanitizeSheetName(name) {
    return String(name || 'Hoja')
      .replace(/[\[\]\*\?\/\\:]/g, '_')
      .slice(0, 31);
  }

  async function buildWorkbookBlob(sheets, dashboardCharts = []) {
    if (typeof global.JSZip === 'undefined') {
      throw new Error('JSZip no está disponible para generar el archivo Excel.');
    }
    const zip = new global.JSZip();

    const safeSheets = sheets.map((sh, i) => ({
      id: i + 1,
      name: sanitizeSheetName(sh.name),
      hasDrawing: Boolean(sh.opts && sh.opts.hasDrawing),
      xml: buildWorksheetXml(sh.rows, sh.colWidths || [], sh.opts || {})
    }));

    const sheetOverrides = safeSheets
      .map(
        (sh) =>
          `<Override PartName="/xl/worksheets/sheet${sh.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      )
      .join('');

    const hasCharts = dashboardCharts.length > 0;
    const drawingOverride = hasCharts
      ? `<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`
      : '';
    const chartOverrides = dashboardCharts
      .map(
        (_, i) =>
          `<Override PartName="/xl/charts/chart${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`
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
  ${drawingOverride}
  ${chartOverrides}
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
  <bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="15000"/></bookViews>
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
      if (sh.hasDrawing && hasCharts) {
        zip.file(
          `xl/worksheets/_rels/sheet${sh.id}.xml.rels`,
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`
        );
      }
    });

    if (hasCharts) {
      zip.file('xl/drawings/drawing1.xml', buildDrawingXml(dashboardCharts.map((c) => c.pos)));
      const drawRels = dashboardCharts
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${i + 1}.xml"/>`
        )
        .join('');
      zip.file(
        'xl/drawings/_rels/drawing1.xml.rels',
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${drawRels}
</Relationships>`
      );
      dashboardCharts.forEach((ch, i) => {
        zip.file(`xl/charts/chart${i + 1}.xml`, buildChartXml(ch.cfg));
      });
    }

    return zip.generateAsync({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 }
    });
  }

  /**
   * Generates a complete editable Sports Science Excel (.xlsx) workbook with:
   *  - Sheet 1: Graficas_Dashboard (8 native interactive charts linked to data sheets)
   *  - Sheet 2: Resumen_PMC (editable biometrics + KPIs + PMC + Foster Monotony/Strain + Z1-Z5 Polarized 80/20 + PRs)
   *  - Sheet 3: Actividades (37 columns incl. TSS, IF, Durability, VAM, GAP, W/kg, VO2max, Drift, σ, Split + formulas)
   *  - Sheet 4: PMC_42_Dias (42-day recursive live EWMA CTL/ATL/TSB/ACWR + 7d Monotony/Strain)
   *  - Sheet 5: Progreso_10_Tramos (10-period buckets + totals + 5v5 trend formulas)
   *  - Sheet 6: Tramos_GPS (per-segment GPS velocity/HR/elevation breakdown)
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
      weightKg: Number(userProfile.weightKg) || 85,
      age: Number(userProfile.age) || 57,
      gender: userProfile.gender || 'M',
      heightCm: Number(userProfile.heightCm) || 175,
      restHr: Number(userProfile.restHr) || 60
    };
    const pmcData =
      pmc ||
      (SA && SA.computeTrainingLoadPMC
        ? SA.computeTrainingLoadPMC(list)
        : {
            ctl: 0,
            atl: 0,
            tsb: 0,
            acwr: 0,
            statusLabel: 'Sin carga',
            weeklyLoad: 0,
            monotony: 0,
            strain: 0,
            zonesMin: [0, 0, 0, 0, 0],
            zonesPct: [0, 0, 0, 0, 0],
            polarizationIndex: null,
            polarizationLabel: 'Sin pulso',
            dailySeries: [],
            prs: {}
          });

    // ------------------------------------------------------------------
    // SHEET 3: Actividades (37 columns — A..AK)
    // ------------------------------------------------------------------
    const actHeaders = [
      'Fecha', 'Actividad', 'Tipo', 'Zona',
      'Distancia (km)', 'Tiempo total (min)', 'Tiempo mov. (min)', 'Desnivel + (m)', 'Desnivel - (m)',
      'Vel. media (km/h)', 'Vel. mov. (km/h)', 'Vel. máx (km/h)', 'GAP (min/km)', 'VAM (m/h)',
      'Potencia (W)', 'Potencia (W/kg)', 'FC media (lpm)', 'FC máx (lpm)', '% FCmáx',
      'Cadencia', 'Calorías (kcal)', 'Kcal/km', 'TRIMP', 'TSS (hr/rTSS)', 'Factor Int. (IF)',
      'VO2max est.', 'Vel/100 lpm', 'EF (m/lat)', 'Deriva (%)', 'FC 1ª mitad', 'FC 2ª mitad',
      'Consist. σ (km/h)', 'CV (%)', 'Split 1ª→2ª (%)', 'Durabilidad (%)', 'Latidos/km', 'Recup. card. (lpm)'
    ];

    const actRows = [actHeaders.map((h) => cStr(h, 1))];
    const sportLabels = { bici: 'Bici', correr: 'Correr', senderismo: 'Andar' };
    const normSportKey = (raw) => {
      const v = String(raw || '').toLowerCase();
      if (v === 'bici' || v.includes('bici') || v.includes('mtb') || v.includes('cicl')) return 'bici';
      if (v === 'correr' || v.includes('corr') || v.includes('run')) return 'correr';
      return 'senderismo';
    };

    const sportCounts = { senderismo: 0, correr: 0, bici: 0 };
    list.forEach((it) => {
      const sk = normSportKey(it.activity || (it.metrics && it.metrics.activity));
      sportCounts[sk] = (sportCounts[sk] || 0) + 1;
    });
    const presentSports = Object.keys(sportCounts).filter((k) => sportCounts[k] > 0);
    const uniformSport = presentSports.length === 1 ? presentSports[0] : null;

    list.forEach((it, idx) => {
      const r = idx + 2;
      const m = it.metrics || it;
      const ef = m.efficiency || {};
      const sportKey = normSportKey(it.activity || m.activity);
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
      const tssVal = ef.tss ?? m.tss ?? null;
      const ifVal = ef.intensityFactor ?? m.intensityFactor ?? null;
      const durVal = ef.durabilityPct ?? m.durabilityPct ?? null;
      const vel100 = avgHr && avgHr > 0 ? Number(((movSpd / avgHr) * 100).toFixed(2)) : null;
      const efVal = avgHr && avgHr > 0 ? Number((((movSpd * 1000) / 60) / avgHr).toFixed(3)) : null;
      const beatsKm = avgHr && distKm > 0 ? Math.round((avgHr * totMin) / distKm) : null;

      actRows.push([
        cStr(dtStr, 0), // A
        cStr(it.name || m.name || 'Actividad', 0), // B
        cStr(sportLabels[sportKey] || 'Andar', 0), // C
        cStr(it.zone || m.zone || '', 0), // D
        cNum(distKm, 6), // E
        cNum(totMin, 5), // F
        cNum(movMin, 5), // G
        cNum(m.ascentM || 0, 4), // H
        cNum(m.descentM || 0, 4), // I
        cFormula(`IF(F${r}>0,E${r}/(F${r}/60),0)`, avgSpd, 5), // J
        cFormula(`IF(G${r}>0,E${r}/(G${r}/60),0)`, movSpd, 5), // K
        cNum(m.maxSpeedKmh, 5), // L
        cNum(gapMinKm, 6), // M
        cNum(ef.vamMh ?? m.vamMh, 4), // N
        cNum(powW, 4), // O
        powW ? cFormula(`IF(AND(O${r}>0,Resumen_PMC!$B$3>0),O${r}/Resumen_PMC!$B$3,"")`, wKgVal, 6) : cNum(null, 6), // P
        cNum(avgHr, 4), // Q
        cNum(maxHr, 4), // R
        avgHr ? cFormula(`IF(AND(Q${r}>0,Resumen_PMC!$B$8>0),Q${r}/Resumen_PMC!$B$8,"")`, pctMaxHrDec, 7) : cNum(null, 7), // S
        cNum(m.avgCadence, 4), // T
        cNum(cals, 4), // U
        cals ? cFormula(`IF(AND(E${r}>0,U${r}>0),U${r}/E${r},"")`, kcalKm, 5) : cNum(null, 5), // V
        cNum(m.trimp, 4), // W
        ifVal !== null ? cFormula(`ROUND((G${r}/60)*Y${r}*Y${r}*100,0)`, tssVal, 4) : cNum(tssVal, 4), // X
        cNum(ifVal, 6), // Y
        cNum(ef.estVo2Max ?? m.estVo2Max, 4), // Z
        avgHr ? cFormula(`IF(Q${r}>0,K${r}/Q${r}*100,"")`, vel100, 6) : cNum(null, 6), // AA
        avgHr ? cFormula(`IF(Q${r}>0,(K${r}*1000/60)/Q${r},"")`, efVal, 6) : cNum(null, 6), // AB
        cNum(ef.cardiacDriftPct, 5), // AC
        cNum(ef.firstHalfHr, 4), // AD
        cNum(ef.secondHalfHr, 4), // AE
        cNum(ef.speedStdDev, 6), // AF
        cNum(ef.speedCvPct, 5), // AG
        cNum(ef.splitPct ?? m.splitPct, 5), // AH
        cNum(durVal, 5), // AI
        avgHr ? cFormula(`IF(AND(E${r}>0,Q${r}>0),Q${r}*F${r}/E${r},"")`, beatsKm, 4) : cNum(null, 4), // AJ
        cNum(ef.hrRecoveryDrop, 4) // AK
      ]);
    });

    const firstDataRow = 2;
    const lastDataRow = Math.max(2, list.length + 1);
    const hasRows = list.length > 0;

    if (hasRows) {
      actRows.push([
        cStr('TOTAL / MEDIA', 3),
        cFormula(`COUNTA(B${firstDataRow}:B${lastDataRow})`, list.length, 8),
        cStr(uniformSport ? sportLabels[uniformSport] : 'Mixto', 3),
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
        cFormula(`SUM(X${firstDataRow}:X${lastDataRow})`, null, 8),
        cFormula(`IFERROR(AVERAGE(Y${firstDataRow}:Y${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(Z${firstDataRow}:Z${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(AA${firstDataRow}:AA${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(AB${firstDataRow}:AB${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(AC${firstDataRow}:AC${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(AVERAGE(AD${firstDataRow}:AD${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(AE${firstDataRow}:AE${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(AF${firstDataRow}:AF${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(AG${firstDataRow}:AG${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(AVERAGE(AH${firstDataRow}:AH${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(AVERAGE(AI${firstDataRow}:AI${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(AVERAGE(AJ${firstDataRow}:AJ${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(AK${firstDataRow}:AK${lastDataRow}),0)`, null, 8)
      ]);
    }

    const actColWidths = [
      12, 26, 12, 17,
      13, 14, 14, 12, 12,
      14, 14, 13, 12, 11,
      12, 13, 12, 12, 10,
      10, 13, 10, 10, 13, 13,
      11, 12, 11, 11, 11, 11,
      13, 9, 13, 13, 11, 13
    ];

    // ------------------------------------------------------------------
    // SPORT-SPECIFIC SHEET (when all exported activities share 1 type)
    // ------------------------------------------------------------------
    let sportSheet = null;
    if (hasRows && uniformSport === 'senderismo') {
      const h = [
        'Fecha', 'Actividad', 'Distancia (km)', 'Desnivel + (m)', 'Tiempo real (min)',
        'Ritmo marcha (min/km)', 'Tiempo Naismith (min)', 'Rend. vs Naismith (%)',
        'Desnivel/km (m/km)', 'Km Esfuerzo (llano eq.)', 'Dureza MIDE/IBP est.',
        'VAM ascenso (m/h)', 'Pasos estimados', 'Zancada (cm)', 'Hidratación est. (L)', 'Nivel Esfuerzo MIDE'
      ];
      const rows = [h.map((x) => cStr(x, 1))];
      list.forEach((it, idx) => {
        const r = idx + 2;
        const m = it.metrics || it;
        const dist = Number(m.totalDistKm) || 0;
        const asc = Number(m.ascentM) || 0;
        const tMin = Number(((Number(m.totalSec) || 0) / 60).toFixed(2));
        const pace = dist > 0 ? Number((tMin / dist).toFixed(2)) : 0;
        const naismith = Number(((dist / 5 + asc / 600) * 60).toFixed(1));
        const rend = tMin > 0 ? Number((naismith / tMin).toFixed(4)) : 0;
        const mPerKm = dist > 0 ? Math.round(asc / dist) : 0;
        const kmEff = Number((dist + asc / 100).toFixed(2));
        const hardness = Math.round(dist * 2.2 + asc * 0.045 + (dist > 0 ? (asc / dist) * 0.18 : 0));
        const realSteps = it.health && Number.isFinite(Number(it.health.steps)) && Number(it.health.steps) > 0 ? Math.round(Number(it.health.steps)) : null;
        const estSteps = realSteps || Math.round((dist * 1000) / ((profile.heightCm / 100) * 0.415));
        const strideCm = estSteps > 0 ? Number(((dist * 100000) / estSteps).toFixed(1)) : 0;
        const hydroL = Number(((tMin / 60) * 0.55 + (asc / 500) * 0.2).toFixed(2));
        const mideLvl = hardness >= 95 ? '5 Muy Alto' : hardness >= 65 ? '4 Alto' : hardness >= 40 ? '3 Medio' : hardness >= 20 ? '2 Moderado' : '1 Suave';

        rows.push([
          cFormulaStr(`Actividades!A${r}`, '', 0),
          cFormulaStr(`Actividades!B${r}`, it.name || 'Ruta', 0),
          cFormula(`Actividades!E${r}`, dist, 6),
          cFormula(`Actividades!H${r}`, asc, 4),
          cFormula(`Actividades!F${r}`, tMin, 5),
          cFormula(`IF(C${r}>0,E${r}/C${r},0)`, pace, 6),
          cFormula(`ROUND((C${r}/5+D${r}/600)*60,1)`, naismith, 5),
          cFormula(`IF(E${r}>0,G${r}/E${r},0)`, rend, 7),
          cFormula(`IF(C${r}>0,ROUND(D${r}/C${r},0),0)`, mPerKm, 4),
          cFormula(`ROUND(C${r}+D${r}/100,2)`, kmEff, 6),
          cFormula(`ROUND(C${r}*2.2+D${r}*0.045+IF(C${r}>0,(D${r}/C${r})*0.18,0),0)`, hardness, 4),
          cFormula(`IF(ISNUMBER(Actividades!N${r}),Actividades!N${r},0)`, (m.efficiency && m.efficiency.vamMh) || m.vamMh || 0, 4),
          realSteps ? cNum(realSteps, 4) : cFormula(`ROUND((C${r}*1000)/(Resumen_PMC!$B$6/100*0.415),0)`, estSteps, 4),
          cFormula(`IF(M${r}>0,ROUND((C${r}*100000)/M${r},1),0)`, strideCm, 5),
          cFormula(`ROUND((E${r}/60)*0.55+(D${r}/500)*0.2,2)`, hydroL, 6),
          cFormulaStr(`IF(K${r}>=95,"5 Muy Alto",IF(K${r}>=65,"4 Alto",IF(K${r}>=40,"3 Medio",IF(K${r}>=20,"2 Moderado","1 Suave"))))`, mideLvl, 12)
        ]);
      });
      rows.push([
        cStr('TOTAL / MEDIA', 3),
        cFormula(`COUNTA(B2:B${lastDataRow})`, list.length, 8),
        cFormula(`SUM(C2:C${lastDataRow})`, null, 10),
        cFormula(`SUM(D2:D${lastDataRow})`, null, 8),
        cFormula(`SUM(E2:E${lastDataRow})`, null, 9),
        cFormula(`IFERROR(AVERAGE(F2:F${lastDataRow}),0)`, null, 10),
        cFormula(`SUM(G2:G${lastDataRow})`, null, 9),
        cFormula(`IFERROR(AVERAGE(H2:H${lastDataRow}),0)`, null, 11),
        cFormula(`IFERROR(AVERAGE(I2:I${lastDataRow}),0)`, null, 8),
        cFormula(`SUM(J2:J${lastDataRow})`, null, 10),
        cFormula(`IFERROR(AVERAGE(K2:K${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(L2:L${lastDataRow}),0)`, null, 8),
        cFormula(`SUM(M2:M${lastDataRow})`, null, 8),
        cFormula(`IFERROR(AVERAGE(N2:N${lastDataRow}),0)`, null, 9),
        cFormula(`SUM(O2:O${lastDataRow})`, null, 10),
        cStr('Senderismo', 3)
      ]);
      sportSheet = {
        key: 'senderismo',
        name: 'Especifico_Andar',
        rows,
        colWidths: [12, 26, 13, 13, 14, 16, 16, 16, 14, 16, 15, 14, 14, 12, 15, 15],
        opts: { freezeTop: true, autoFilterRef: `A1:P${lastDataRow}` }
      };
    } else if (hasRows && uniformSport === 'correr') {
      const h = [
        'Fecha', 'Actividad', 'Distancia (km)', 'Tiempo mov. (min)', 'Desnivel + (m)',
        'Ritmo real (min/km)', 'GAP (min/km)', 'Ganancia GAP (s/km)',
        'Potencia Carrera (W)', 'Potencia (W/kg)', 'Cadencia (ppm)', 'Zancada (m)',
        'VO₂max / VDOT', 'Proy. 5K (min)', 'Proy. 10K (min)', 'Proy. 21K (min)', 'Eficiencia EF (m/lat)', 'rTSS'
      ];
      const rows = [h.map((x) => cStr(x, 1))];
      list.forEach((it, idx) => {
        const r = idx + 2;
        const m = it.metrics || it;
        const ef = m.efficiency || {};
        const dist = Number(m.totalDistKm) || 0;
        const movMin = Number(((Number(m.movingSec) || Number(m.totalSec) || 0) / 60).toFixed(2));
        const asc = Number(m.ascentM) || 0;
        const pace = dist > 0 ? Number((movMin / dist).toFixed(2)) : 0;
        const gap = Number.isFinite(ef.gapSecPerKm) ? Number((ef.gapSecPerKm / 60).toFixed(2)) : pace;
        const gapDiffSec = Math.round((pace - gap) * 60);
        const powW = Number.isFinite(ef.avgPowerW) ? ef.avgPowerW : Number.isFinite(m.avgPowerW) ? m.avgPowerW : 0;
        const wKg = powW && profile.weightKg > 0 ? Number((powW / profile.weightKg).toFixed(2)) : 0;
        const cad = Number.isFinite(m.avgCadence) && m.avgCadence > 0 ? Math.round(m.avgCadence) : 168;
        const strideM = cad > 0 && movMin > 0 ? Number(((dist * 1000) / (cad * movMin)).toFixed(2)) : 0;
        const vo2 = ef.estVo2Max ?? m.estVo2Max ?? null;
        const p5 = dist >= 1 && movMin > 0 ? Number((movMin * Math.pow(5 / dist, 1.06)).toFixed(1)) : null;
        const p10 = dist >= 1 && movMin > 0 ? Number((movMin * Math.pow(10 / dist, 1.06)).toFixed(1)) : null;
        const p21 = dist >= 3 && movMin > 0 ? Number((movMin * Math.pow(21.097 / dist, 1.06)).toFixed(1)) : null;

        rows.push([
          cFormulaStr(`Actividades!A${r}`, '', 0),
          cFormulaStr(`Actividades!B${r}`, it.name || 'Carrera', 0),
          cFormula(`Actividades!E${r}`, dist, 6),
          cFormula(`Actividades!G${r}`, movMin, 5),
          cFormula(`Actividades!H${r}`, asc, 4),
          cFormula(`IF(C${r}>0,D${r}/C${r},0)`, pace, 6),
          cFormula(`IF(ISNUMBER(Actividades!M${r}),Actividades!M${r},F${r})`, gap, 6),
          cFormula(`IF(AND(F${r}>0,G${r}>0),ROUND((F${r}-G${r})*60,0),0)`, gapDiffSec, 4),
          cFormula(`IF(ISNUMBER(Actividades!O${r}),Actividades!O${r},0)`, powW, 4),
          cFormula(`IF(ISNUMBER(Actividades!P${r}),Actividades!P${r},0)`, wKg, 6),
          Number.isFinite(m.avgCadence) && m.avgCadence > 0 ? cFormula(`Actividades!T${r}`, cad, 4) : cNum(cad, 4),
          cFormula(`IF(AND(K${r}>0,D${r}>0),ROUND((C${r}*1000)/(K${r}*D${r}),2),0)`, strideM, 6),
          cFormula(`IF(ISNUMBER(Actividades!Z${r}),Actividades!Z${r},"")`, vo2, 4),
          p5 !== null ? cFormula(`IF(AND(C${r}>=1,D${r}>0),ROUND(D${r}*POWER(5/C${r},1.06),1),"")`, p5, 5) : cNum(null, 5),
          p10 !== null ? cFormula(`IF(AND(C${r}>=1,D${r}>0),ROUND(D${r}*POWER(10/C${r},1.06),1),"")`, p10, 5) : cNum(null, 5),
          p21 !== null ? cFormula(`IF(AND(C${r}>=3,D${r}>0),ROUND(D${r}*POWER(21.097/C${r},1.06),1),"")`, p21, 5) : cNum(null, 5),
          cFormula(`IF(ISNUMBER(Actividades!AB${r}),Actividades!AB${r},"")`, null, 6),
          cFormula(`IF(ISNUMBER(Actividades!X${r}),Actividades!X${r},0)`, ef.tss ?? m.tss ?? 0, 4)
        ]);
      });
      rows.push([
        cStr('TOTAL / MEDIA', 3),
        cFormula(`COUNTA(B2:B${lastDataRow})`, list.length, 8),
        cFormula(`SUM(C2:C${lastDataRow})`, null, 10),
        cFormula(`SUM(D2:D${lastDataRow})`, null, 9),
        cFormula(`SUM(E2:E${lastDataRow})`, null, 8),
        cFormula(`IFERROR(AVERAGE(F2:F${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(G2:G${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(H2:H${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(I2:I${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(J2:J${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(K2:K${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(L2:L${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(MAX(M2:M${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(MIN(N2:N${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(MIN(O2:O${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(MIN(P2:P${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(AVERAGE(Q2:Q${lastDataRow}),0)`, null, 10),
        cFormula(`SUM(R2:R${lastDataRow})`, null, 8)
      ]);
      sportSheet = {
        key: 'correr',
        name: 'Especifico_Correr',
        rows,
        colWidths: [12, 26, 13, 14, 13, 15, 13, 15, 15, 13, 13, 12, 13, 13, 13, 13, 15, 10],
        opts: { freezeTop: true, autoFilterRef: `A1:R${lastDataRow}` }
      };
    } else if (hasRows && uniformSport === 'bici') {
      const h = [
        'Fecha', 'Actividad', 'Distancia (km)', 'Tiempo mov. (min)', 'Desnivel + (m)',
        'Vel. mov. (km/h)', 'Vel. máx (km/h)', 'Potencia (W)', 'W/kg (Coggan)',
        'Trabajo (kJ)', 'VAM Puertos (m/h)', 'm / 100 km', 'Dureza Etapa (IBP)',
        'Efic. (W/lpm)', 'Cadencia (rpm)', 'Vel. equiv. llano (km/h)', 'TSS Ciclista', 'Categoría Coggan'
      ];
      const rows = [h.map((x) => cStr(x, 1))];
      list.forEach((it, idx) => {
        const r = idx + 2;
        const m = it.metrics || it;
        const ef = m.efficiency || {};
        const dist = Number(m.totalDistKm) || 0;
        const movMin = Number(((Number(m.movingSec) || Number(m.totalSec) || 0) / 60).toFixed(2));
        const asc = Number(m.ascentM) || 0;
        const movSpd = movMin > 0 ? Number((dist / (movMin / 60)).toFixed(2)) : Number(m.avgMovingSpeedKmh) || 0;
        const powW = Number.isFinite(ef.avgPowerW) ? ef.avgPowerW : Number.isFinite(m.avgPowerW) ? m.avgPowerW : 0;
        const wKg = powW && profile.weightKg > 0 ? Number((powW / profile.weightKg).toFixed(2)) : 0;
        const kj = Math.round((powW * movMin * 60) / 1000);
        const m100 = dist > 0 ? Math.round((asc / dist) * 100) : 0;
        const ibp = Math.round(asc * 0.04 + dist * 0.55 + (dist > 0 ? (asc / dist) * 0.5 : 0));
        const avgHr = Number.isFinite(m.avgHr) ? m.avgHr : null;
        const wBpm = powW > 0 && avgHr ? Number((powW / avgHr).toFixed(2)) : null;
        const eqFlatSpd = movMin > 0 ? Number(((dist + asc / 100) / (movMin / 60)).toFixed(1)) : 0;
        const cogganCat = wKg >= 4 ? 'Cat 1 / Élite' : wKg >= 3.2 ? 'Avanzado' : wKg >= 2.4 ? 'Intermedio' : wKg >= 1.6 ? 'Recreativo' : 'Base';

        rows.push([
          cFormulaStr(`Actividades!A${r}`, '', 0),
          cFormulaStr(`Actividades!B${r}`, it.name || 'Ruta Bici', 0),
          cFormula(`Actividades!E${r}`, dist, 6),
          cFormula(`Actividades!G${r}`, movMin, 5),
          cFormula(`Actividades!H${r}`, asc, 4),
          cFormula(`Actividades!K${r}`, movSpd, 5),
          cFormula(`IF(ISNUMBER(Actividades!L${r}),Actividades!L${r},0)`, m.maxSpeedKmh || 0, 5),
          cFormula(`IF(ISNUMBER(Actividades!O${r}),Actividades!O${r},0)`, powW, 4),
          cFormula(`IF(ISNUMBER(Actividades!P${r}),Actividades!P${r},0)`, wKg, 6),
          cFormula(`ROUND(H${r}*D${r}*60/1000,0)`, kj, 4),
          cFormula(`IF(ISNUMBER(Actividades!N${r}),Actividades!N${r},0)`, ef.vamMh ?? m.vamMh ?? 0, 4),
          cFormula(`IF(C${r}>0,ROUND(E${r}/C${r}*100,0),0)`, m100, 4),
          cFormula(`ROUND(E${r}*0.04+C${r}*0.55+IF(C${r}>0,(E${r}/C${r})*0.5,0),0)`, ibp, 4),
          avgHr ? cFormula(`IF(AND(H${r}>0,Actividades!Q${r}>0),ROUND(H${r}/Actividades!Q${r},2),"")`, wBpm, 6) : cNum(null, 6),
          cFormula(`IF(ISNUMBER(Actividades!T${r}),Actividades!T${r},"")`, m.avgCadence || null, 4),
          cFormula(`IF(D${r}>0,ROUND((C${r}+E${r}/100)/(D${r}/60),1),0)`, eqFlatSpd, 5),
          cFormula(`IF(ISNUMBER(Actividades!X${r}),Actividades!X${r},0)`, ef.tss ?? m.tss ?? 0, 4),
          cFormulaStr(`IF(I${r}>=4,"Cat 1 / Élite",IF(I${r}>=3.2,"Avanzado",IF(I${r}>=2.4,"Intermedio",IF(I${r}>=1.6,"Recreativo","Base"))))`, cogganCat, 12)
        ]);
      });
      rows.push([
        cStr('TOTAL / MEDIA', 3),
        cFormula(`COUNTA(B2:B${lastDataRow})`, list.length, 8),
        cFormula(`SUM(C2:C${lastDataRow})`, null, 10),
        cFormula(`SUM(D2:D${lastDataRow})`, null, 9),
        cFormula(`SUM(E2:E${lastDataRow})`, null, 8),
        cFormula(`IFERROR(AVERAGE(F2:F${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(MAX(G2:G${lastDataRow}),0)`, null, 9),
        cFormula(`IFERROR(AVERAGE(H2:H${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(I2:I${lastDataRow}),0)`, null, 10),
        cFormula(`SUM(J2:J${lastDataRow})`, null, 8),
        cFormula(`IFERROR(AVERAGE(K2:K${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(L2:L${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(M2:M${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(N2:N${lastDataRow}),0)`, null, 10),
        cFormula(`IFERROR(AVERAGE(O2:O${lastDataRow}),0)`, null, 8),
        cFormula(`IFERROR(AVERAGE(P2:P${lastDataRow}),0)`, null, 9),
        cFormula(`SUM(Q2:Q${lastDataRow})`, null, 8),
        cStr('Ciclismo', 3)
      ]);
      sportSheet = {
        key: 'bici',
        name: 'Especifico_Bici',
        rows,
        colWidths: [12, 26, 13, 14, 13, 14, 13, 12, 13, 12, 14, 12, 15, 13, 13, 17, 12, 15],
        opts: { freezeTop: true, autoFilterRef: `A1:R${lastDataRow}` }
      };
    }

    // ------------------------------------------------------------------
    // SHEET 4: PMC_42_Dias (Live recursive EWMA CTL/ATL/TSB/ACWR + Foster 7d)
    // ------------------------------------------------------------------
    const pmcHeaders = ['Fecha', 'Carga TRIMP', 'CTL (Forma 42d)', 'ATL (Fatiga 7d)', 'TSB (Frescura)', 'ACWR (ATL/CTL)'];
    const pmcRows = [pmcHeaders.map((h) => cStr(h, 1))];
    const dSeries = Array.isArray(pmcData.dailySeries) && pmcData.dailySeries.length ? pmcData.dailySeries : [];
    dSeries.forEach((d, idx) => {
      const r = idx + 2;
      if (idx === 0) {
        pmcRows.push([
          cStr(d.date, 0),
          cNum(d.trimp, 4),
          cNum(d.ctl, 5),
          cNum(d.atl, 5),
          cFormula(`C${r}-D${r}`, d.tsb, 5),
          cFormula(`IF(C${r}>=0.5,D${r}/C${r},IF(D${r}>0,1,0))`, d.acwr, 6)
        ]);
      } else {
        const prev = r - 1;
        pmcRows.push([
          cStr(d.date, 0),
          cNum(d.trimp, 4),
          cFormula(`C${prev}+(B${r}-C${prev})/42`, d.ctl, 5),
          cFormula(`D${prev}+(B${r}-D${prev})/7`, d.atl, 5),
          cFormula(`C${r}-D${r}`, d.tsb, 5),
          cFormula(`IF(C${r}>=0.5,D${r}/C${r},IF(D${r}>0,1,0))`, d.acwr, 6)
        ]);
      }
    });
    const pmcLastRow = Math.max(2, dSeries.length + 1);
    const pmc7Start = Math.max(2, pmcLastRow - 6);

    // ------------------------------------------------------------------
    // SHEET 2: Resumen_PMC (Biometrics + KPIs + PMC + Foster + Zones 80/20 + PRs + Sport Section)
    // ------------------------------------------------------------------
    const estMaxHrInit = Math.round(208 - 0.7 * profile.age);
    const rng = (col) => `Actividades!${col}${firstDataRow}:${col}${lastDataRow}`;
    const sumOr0 = (col) => (hasRows ? `SUM(${rng(col)})` : '0');
    const avgOr0 = (col) => (hasRows ? `IFERROR(AVERAGE(${rng(col)}),0)` : '0');
    const maxOr0 = (col) => (hasRows ? `IFERROR(MAX(${rng(col)}),0)` : '0');

    const zMin = Array.isArray(pmcData.zonesMin) && pmcData.zonesMin.length >= 5 ? pmcData.zonesMin : [0, 0, 0, 0, 0];
    const zTot = zMin.reduce((a, b) => a + b, 0);

    const resumenRows = [
      [cStr(title, 1), cStr('Valor', 1), cStr('Unidad / Interpretación', 1)], // Row 1
      [cStr('PERFIL BIOMÉTRICO (EDITABLE)', 2), cStr('', 2), cStr('Editar Peso o Edad recalcula W/kg, FCmáx y %FCmáx', 2)], // Row 2
      [cStr('Peso corporal', 12), cNum(profile.weightKg, 5), cStr('kg', 0)], // Row 3 -> B3
      [cStr('Edad', 12), cNum(profile.age, 4), cStr('años', 0)], // Row 4 -> B4
      [cStr('Género', 12), cStr(profile.gender === 'F' ? 'Mujer' : profile.gender === 'O' ? 'Otro' : 'Hombre', 0), cStr('M / F / O', 0)], // Row 5
      [cStr('Altura', 12), cNum(profile.heightCm, 4), cStr('cm', 0)], // Row 6 -> B6
      [cStr('FC en reposo', 12), cNum(profile.restHr, 4), cStr('lpm', 0)], // Row 7 -> B7
      [cStr('FCmáx (Tanaka = 208 - 0.7×Edad)', 12), cFormula('ROUND(208-0.7*B4,0)', estMaxHrInit, 4), cStr('lpm (fórmula)', 0)], // Row 8 -> B8
      [cStr('IMC', 12), cFormula('IF(B6>0,B3/((B6/100)^2),0)', Number((profile.weightKg / Math.pow(profile.heightCm / 100, 2)).toFixed(1)), 5), cStr('kg/m² (fórmula)', 0)], // Row 9
      [], // Row 10
      [cStr('RESUMEN GLOBAL DE ACTIVIDADES (FÓRMULAS)', 2), cStr('', 2), cStr('Calculado desde la hoja Actividades', 2)], // Row 11
      [cStr('Total actividades', 12), cFormula(hasRows ? `COUNTA(${rng('B')})` : '0', list.length, 4), cStr(uniformSport ? `sesiones · Modalidad única: ${sportLabels[uniformSport]}` : 'sesiones (modalidades mixtas)', 0)], // Row 12
      [cStr('Distancia total', 12), cFormula(sumOr0('E'), null, 6), cStr('km', 0)], // Row 13
      [cStr('Tiempo total', 12), cFormula(sumOr0('F'), null, 5), cStr('min', 0)], // Row 14
      [cStr('Desnivel positivo acumulado', 12), cFormula(sumOr0('H'), null, 4), cStr('m', 0)], // Row 15
      [cStr('Velocidad media', 12), cFormula(avgOr0('J'), null, 5), cStr('km/h', 0)], // Row 16
      [cStr('Calorías totales', 12), cFormula(sumOr0('U'), null, 4), cStr('kcal', 0)], // Row 17
      [cStr('Carga TRIMP total', 12), cFormula(sumOr0('W'), null, 4), cStr('TRIMP', 0)], // Row 18
      [cStr('Estrés total TSS (Coggan)', 12), cFormula(sumOr0('X'), null, 4), cStr('TSS (100 = 1h umbral)', 0)], // Row 19
      [cStr('Pulso medio global', 12), cFormula(avgOr0('Q'), null, 4), cStr('lpm', 0)], // Row 20
      [cStr('Potencia media estimada', 12), cFormula(avgOr0('O'), null, 4), cStr('W', 0)], // Row 21
      [cStr('VO₂max estimado medio', 12), cFormula(avgOr0('Z'), null, 5), cStr('ml/kg/min', 0)], // Row 22
      [cStr('Durabilidad media (3er tercio)', 12), cFormula(avgOr0('AI'), null, 5), cStr('% retención de rendimiento', 0)], // Row 23
      [], // Row 24
      [cStr('CONTROL DE CARGA PMC + FOSTER (7 DÍAS)', 2), cStr('', 2), cStr('Enlazado a la serie diaria PMC_42_Dias', 2)], // Row 25
      [cStr('CTL — Forma crónica (42 días)', 12), dSeries.length ? cFormula(`PMC_42_Dias!C${pmcLastRow}`, pmcData.ctl, 5) : cNum(pmcData.ctl, 5), cStr('Base aeróbica crónica', 0)], // Row 26 -> B26
      [cStr('ATL — Fatiga aguda (7 días)', 12), dSeries.length ? cFormula(`PMC_42_Dias!D${pmcLastRow}`, pmcData.atl, 5) : cNum(pmcData.atl, 5), cStr('Fatiga reciente', 0)], // Row 27 -> B27
      [cStr('TSB — Frescura / Equilibrio (CTL - ATL)', 12), cFormula('B26-B27', pmcData.tsb, 5), cStr('>0 fresco · <0 fatigado', 0)], // Row 28 -> B28
      [cStr('ACWR — Ratio Aguda / Crónica', 12), cFormula('IF(B26>=0.5,B27/B26,IF(B27>0,1,0))', pmcData.acwr, 6), cStr('Zona dulce: 0.80 – 1.30', 0)], // Row 29 -> B29
      [
        cStr('Estado de forma (ACWR)', 12),
        cFormulaStr('IF(AND(B26<0.5,B27<0.5),"Sin carga",IF(B29>1.5,"Sobrecarga",IF(B29>1.3,"Carga alta",IF(B29>=0.8,"Óptimo","Fresco"))))', pmcData.statusLabel, 12),
        cStr('Evaluación automática', 0)
      ], // Row 30
      [cStr('Carga semanal (últimos 7 días)', 12), dSeries.length ? cFormula(`SUM(PMC_42_Dias!B${pmc7Start}:B${pmcLastRow})`, pmcData.weeklyLoad, 4) : cNum(pmcData.weeklyLoad, 4), cStr('TRIMP / 7d', 0)], // Row 31 -> B31
      [cStr('Monotonía de Foster (7d)', 12), dSeries.length ? cFormula(`IFERROR(MIN(5,AVERAGE(PMC_42_Dias!B${pmc7Start}:B${pmcLastRow})/STDEV(PMC_42_Dias!B${pmc7Start}:B${pmcLastRow})),0)`, pmcData.monotony, 6) : cNum(pmcData.monotony, 6), cStr('< 2.0 saludable · > 2.0 riesgo sobreentrenamiento', 0)], // Row 32 -> B32
      [cStr('Strain de Foster (Carga × Monotonía)', 12), cFormula('ROUND(B31*B32,0)', pmcData.strain, 4), cStr('Índice de tensión semanal', 0)], // Row 33
      [], // Row 34
      [cStr('ZONAS CARDÍACAS Z1–Z5 (MODELO POLARIZADO 80/20 SEILER)', 2), cStr('Minutos', 2), cStr('% del tiempo (fórmula)', 2)], // Row 35
      [cStr('Z1 Recuperación (<60% FCmáx)', 12), cNum(zMin[0], 5), cFormula('IF(SUM($B$36:$B$40)>0,B36/SUM($B$36:$B$40),0)', zTot > 0 ? zMin[0] / zTot : 0, 7)], // Row 36
      [cStr('Z2 Aeróbico Base (60–70%)', 12), cNum(zMin[1], 5), cFormula('IF(SUM($B$36:$B$40)>0,B37/SUM($B$36:$B$40),0)', zTot > 0 ? zMin[1] / zTot : 0, 7)], // Row 37
      [cStr('Z3 Tempo / Zona Gris (70–80%)', 12), cNum(zMin[2], 5), cFormula('IF(SUM($B$36:$B$40)>0,B38/SUM($B$36:$B$40),0)', zTot > 0 ? zMin[2] / zTot : 0, 7)], // Row 38
      [cStr('Z4 Umbral Anaeróbico (80–90%)', 12), cNum(zMin[3], 5), cFormula('IF(SUM($B$36:$B$40)>0,B39/SUM($B$36:$B$40),0)', zTot > 0 ? zMin[3] / zTot : 0, 7)], // Row 39
      [cStr('Z5 VO₂max / Máximo (>90%)', 12), cNum(zMin[4], 5), cFormula('IF(SUM($B$36:$B$40)>0,B40/SUM($B$36:$B$40),0)', zTot > 0 ? zMin[4] / zTot : 0, 7)], // Row 40
      [cStr('Baja Intensidad (Z1+Z2 · Objetivo ~80%)', 12), cFormula('B36+B37', zMin[0] + zMin[1], 5), cFormula('C36+C37', zTot > 0 ? (zMin[0] + zMin[1]) / zTot : 0, 7)], // Row 41
      [cStr('Alta Intensidad (Z4+Z5 · Objetivo ~20%)', 12), cFormula('B39+B40', zMin[3] + zMin[4], 5), cFormula('C39+C40', zTot > 0 ? (zMin[3] + zMin[4]) / zTot : 0, 7)], // Row 42
      [cStr('Índice de Polarización Seiler (PI)', 12), cNum(pmcData.polarizationIndex, 6), cStr(`${pmcData.polarizationLabel} (>2.0 = Polarizado 80/20)`, 0)], // Row 43
      [], // Row 44
      [cStr('RÉCORDS PERSONALES (PRs)', 2), cStr('', 2), cStr('Calculados con MAX() sobre Actividades', 2)], // Row 45
      [cStr('Mayor distancia', 12), cFormula(maxOr0('E'), pmcData.prs?.maxDist?.val ?? null, 6), cStr('km', 0)], // Row 46
      [cStr('Mayor desnivel +', 12), cFormula(maxOr0('H'), pmcData.prs?.maxAscent?.val ?? null, 4), cStr('m', 0)], // Row 47
      [cStr('Mayor velocidad media', 12), cFormula(maxOr0('J'), pmcData.prs?.maxSpeed?.val ?? null, 5), cStr('km/h', 0)], // Row 48
      [cStr('Mayor carga TRIMP', 12), cFormula(maxOr0('W'), pmcData.prs?.maxTrimp?.val ?? null, 4), cStr('TRIMP', 0)], // Row 49
      [cStr('Mejor VO₂max estimado', 12), cFormula(maxOr0('Z'), pmcData.prs?.bestVo2?.val ?? null, 4), cStr('ml/kg/min', 0)] // Row 50
    ];

    // Append Sport-Specific Summary Section in Resumen_PMC (Row 52+)
    if (hasRows && uniformSport === 'senderismo') {
      resumenRows.push([]); // Row 51
      resumenRows.push([cStr('SECCIÓN ESPECÍFICA: 🥾 ANDAR / SENDERISMO', 2), cStr('Valor', 2), cStr('Enlazado a la hoja Especifico_Andar', 2)]);
      resumenRows.push([cStr('Km Esfuerzo acumulados (Dist + Desn/100)', 12), cFormula(`SUM(Especifico_Andar!J2:J${lastDataRow})`, null, 6), cStr('km equivalentes en llano', 0)]);
      resumenRows.push([cStr('Ritmo medio de marcha', 12), cFormula(`IFERROR(AVERAGE(Especifico_Andar!F2:F${lastDataRow}),0)`, null, 6), cStr('min/km', 0)]);
      resumenRows.push([cStr('Rendimiento medio vs Regla Naismith', 12), cFormula(`IFERROR(AVERAGE(Especifico_Andar!H2:H${lastDataRow}),0)`, null, 7), cStr('>100% = más ágil que tiempo Naismith', 0)]);
      resumenRows.push([cStr('Dureza media MIDE/IBP estimada', 12), cFormula(`IFERROR(AVERAGE(Especifico_Andar!K2:K${lastDataRow}),0)`, null, 4), cStr('índice de dificultad senderista', 0)]);
      resumenRows.push([cStr('Pasos totales estimados', 12), cFormula(`SUM(Especifico_Andar!M2:M${lastDataRow})`, null, 4), cStr('pasos (calibrado por altura B6)', 0)]);
      resumenRows.push([cStr('Hidratación total recomendada', 12), cFormula(`SUM(Especifico_Andar!O2:O${lastDataRow})`, null, 6), cStr('litros totales en las rutas', 0)]);
    } else if (hasRows && uniformSport === 'correr') {
      resumenRows.push([]); // Row 51
      resumenRows.push([cStr('SECCIÓN ESPECÍFICA: 🏃 CORRER / RUNNING', 2), cStr('Valor', 2), cStr('Enlazado a la hoja Especifico_Correr', 2)]);
      resumenRows.push([cStr('Ritmo real medio', 12), cFormula(`IFERROR(AVERAGE(Especifico_Correr!F2:F${lastDataRow}),0)`, null, 6), cStr('min/km', 0)]);
      resumenRows.push([cStr('GAP medio (ajustado a pendiente)', 12), cFormula(`IFERROR(AVERAGE(Especifico_Correr!G2:G${lastDataRow}),0)`, null, 6), cStr('min/km equivalente en llano', 0)]);
      resumenRows.push([cStr('Mejor proyección 5K (Riegel)', 12), cFormula(`IFERROR(MIN(Especifico_Correr!N2:N${lastDataRow}),0)`, null, 5), cStr('min estimados en 5 km', 0)]);
      resumenRows.push([cStr('Mejor proyección 10K (Riegel)', 12), cFormula(`IFERROR(MIN(Especifico_Correr!O2:O${lastDataRow}),0)`, null, 5), cStr('min estimados en 10 km', 0)]);
      resumenRows.push([cStr('Mejor proyección Media Maratón (21K)', 12), cFormula(`IFERROR(MIN(Especifico_Correr!P2:P${lastDataRow}),0)`, null, 5), cStr('min estimados en 21.1 km', 0)]);
      resumenRows.push([cStr('Cadencia / Zancada media', 12), cFormula(`IFERROR(AVERAGE(Especifico_Correr!L2:L${lastDataRow}),0)`, null, 6), cStr('metros por zancada', 0)]);
      resumenRows.push([cStr('Potencia relativa media', 12), cFormula(`IFERROR(AVERAGE(Especifico_Correr!J2:J${lastDataRow}),0)`, null, 6), cStr('W/kg', 0)]);
    } else if (hasRows && uniformSport === 'bici') {
      resumenRows.push([]); // Row 51
      resumenRows.push([cStr('SECCIÓN ESPECÍFICA: 🚴 BICI / CICLISMO', 2), cStr('Valor', 2), cStr('Enlazado a la hoja Especifico_Bici', 2)]);
      resumenRows.push([cStr('Trabajo mecánico total acumulado', 12), cFormula(`SUM(Especifico_Bici!J2:J${lastDataRow})`, null, 4), cStr('kJ (≈ kcal metabólicas)', 0)]);
      resumenRows.push([cStr('Potencia relativa media (Coggan)', 12), cFormula(`IFERROR(AVERAGE(Especifico_Bici!I2:I${lastDataRow}),0)`, null, 6), cStr('W/kg', 0)]);
      resumenRows.push([cStr('Velocidad equivalente en llano media', 12), cFormula(`IFERROR(AVERAGE(Especifico_Bici!P2:P${lastDataRow}),0)`, null, 5), cStr('km/h compensando desnivel', 0)]);
      resumenRows.push([cStr('VAM medio en puertos', 12), cFormula(`IFERROR(AVERAGE(Especifico_Bici!K2:K${lastDataRow}),0)`, null, 4), cStr('m/h de ascensión', 0)]);
      resumenRows.push([cStr('Desnivel medio por 100 km', 12), cFormula(`IFERROR(AVERAGE(Especifico_Bici!L2:L${lastDataRow}),0)`, null, 4), cStr('m / 100 km', 0)]);
      resumenRows.push([cStr('Dureza media de etapa (IBP/Fiets)', 12), cFormula(`IFERROR(AVERAGE(Especifico_Bici!M2:M${lastDataRow}),0)`, null, 4), cStr('índice de etapa ciclista', 0)]);
    } else if (hasRows) {
      // Mixed sports: Row 52 header, Rows 53..55 = Andar / Correr / Bici
      resumenRows.push([]); // Row 51
      resumenRows.push([cStr('DESGLOSE POR MODALIDAD (ACTIVIDADES MIXTAS)', 2), cStr('Distancia (km)', 2), cStr('Sesiones (fórmula)', 2)]); // Row 52
      resumenRows.push([
        cStr('Andar', 12),
        cFormula(`SUMIF(${rng('C')},"Andar",${rng('E')})`, null, 6),
        cFormula(`COUNTIF(${rng('C')},"Andar")`, sportCounts.senderismo, 4)
      ]); // Row 53
      resumenRows.push([
        cStr('Correr', 12),
        cFormula(`SUMIF(${rng('C')},"Correr",${rng('E')})`, null, 6),
        cFormula(`COUNTIF(${rng('C')},"Correr")`, sportCounts.correr, 4)
      ]); // Row 54
      resumenRows.push([
        cStr('Bici', 12),
        cFormula(`SUMIF(${rng('C')},"Bici",${rng('E')})`, null, 6),
        cFormula(`COUNTIF(${rng('C')},"Bici")`, sportCounts.bici, 4)
      ]); // Row 55
    }

    // ------------------------------------------------------------------
    // SHEET 5: Progreso_10_Tramos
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

    const progEndRow = Math.max(2, bList.length + 1);
    if (bList.length > 0) {
      const rTot = progEndRow + 1;
      const rAvg = progEndRow + 2;
      progRows.push([
        cStr('TOTAL 10 TRAMOS', 3),
        cFormula(`SUM(B2:B${progEndRow})`, null, 8),
        cFormula(`SUM(C2:C${progEndRow})`, null, 10),
        cFormula(`SUM(D2:D${progEndRow})`, null, 8),
        cFormula(`IF(B${rTot}>0,D${rTot}/B${rTot},0)`, null, 9),
        cFormula(`SUM(F2:F${progEndRow})`, null, 8),
        cFormula(`SUM(G2:G${progEndRow})`, null, 8),
        cFormula(`SUM(H2:H${progEndRow})`, null, 8)
      ]);
      progRows.push([
        cStr('MEDIA POR TRAMO', 3),
        cFormula(`AVERAGE(B2:B${progEndRow})`, null, 9),
        cFormula(`AVERAGE(C2:C${progEndRow})`, null, 10),
        cFormula(`AVERAGE(D2:D${progEndRow})`, null, 9),
        cFormula(`IFERROR(AVERAGE(E2:E${progEndRow}),0)`, null, 9),
        cFormula(`AVERAGE(F2:F${progEndRow})`, null, 8),
        cFormula(`AVERAGE(G2:G${progEndRow})`, null, 8),
        cFormula(`AVERAGE(H2:H${progEndRow})`, null, 8)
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
    // SHEET 6: Tramos_GPS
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

    // ------------------------------------------------------------------
    // SHEET 1: Graficas_Dashboard — 8 to 10 Native Embedded Interactive Excel Charts
    // ------------------------------------------------------------------
    const sportBanner = uniformSport
      ? ` · Modalidad: ${sportLabels[uniformSport].toUpperCase()}`
      : ' · Modalidades Mixtas';
    const dashRows = [
      [cStr(`📊 ${title}${sportBanner} — Panel de Gráficas Dinámicas (Editables)`, 13)]
    ];

    const charts = [];
    const actChartEnd = Math.min(lastDataRow, firstDataRow + 24);
    const segChartEnd = Math.min(segRows.length, 61);

    // Chart 1 (Row 2..17, Col 0..9): PMC 42 Days
    if (dSeries.length >= 2) {
      charts.push({
        pos: { fromCol: 0, fromRow: 2, toCol: 9, toRow: 17 },
        cfg: {
          type: 'line',
          title: '1. Control de Carga PMC (42 días): Forma CTL · Fatiga ATL · Frescura TSB',
          yTitle: 'Carga TRIMP/día',
          series: [
            { name: 'CTL Forma (42d)', color: '2563EB', catRef: `PMC_42_Dias!$A$2:$A$${pmcLastRow}`, valRef: `PMC_42_Dias!$C$2:$C$${pmcLastRow}` },
            { name: 'ATL Fatiga (7d)', color: 'DC2626', catRef: `PMC_42_Dias!$A$2:$A$${pmcLastRow}`, valRef: `PMC_42_Dias!$D$2:$D$${pmcLastRow}` },
            { name: 'TSB Frescura', color: '16A34A', catRef: `PMC_42_Dias!$A$2:$A$${pmcLastRow}`, valRef: `PMC_42_Dias!$E$2:$E$${pmcLastRow}` }
          ]
        }
      });
    }

    // Chart 2 (Row 2..17, Col 10..19): 10-Period Progress
    if (bList.length >= 2) {
      charts.push({
        pos: { fromCol: 10, fromRow: 2, toCol: 19, toRow: 17 },
        cfg: {
          type: 'col',
          title: `2. Progreso 10 Tramos (${periodLabel}): Distancia (km) y Carga TRIMP`,
          yTitle: 'km / TRIMP',
          series: [
            { name: 'Distancia (km)', color: '0EA5E9', catRef: `Progreso_10_Tramos!$A$2:$A$${progEndRow}`, valRef: `Progreso_10_Tramos!$C$2:$C$${progEndRow}` },
            { name: 'Carga TRIMP', color: 'F97316', catRef: `Progreso_10_Tramos!$A$2:$A$${progEndRow}`, valRef: `Progreso_10_Tramos!$H$2:$H$${progEndRow}` }
          ]
        }
      });
    }

    if (hasRows) {
      // Chart 3: Total vs Moving Time
      charts.push({
        pos: { fromCol: 0, fromRow: 18, toCol: 9, toRow: 33 },
        cfg: {
          type: 'col',
          title: '3. Tiempo Total vs Tiempo en Movimiento por Actividad (min)',
          yTitle: 'Minutos',
          series: [
            { name: 'Tiempo total (min)', color: '1B5E4B', catRef: `Actividades!$B$2:$B$${actChartEnd}`, valRef: `Actividades!$F$2:$F$${actChartEnd}` },
            { name: 'Tiempo mov. (min)', color: '34D399', catRef: `Actividades!$B$2:$B$${actChartEnd}`, valRef: `Actividades!$G$2:$G$${actChartEnd}` }
          ]
        }
      });

      // Chart 4: Average & Max Heart Rate
      charts.push({
        pos: { fromCol: 10, fromRow: 18, toCol: 19, toRow: 33 },
        cfg: {
          type: 'col',
          title: '4. Pulsaciones Medias y Máximas por Sesión (lpm)',
          yTitle: 'lpm',
          series: [
            { name: 'FC media (lpm)', color: 'F43F5E', catRef: `Actividades!$B$2:$B$${actChartEnd}`, valRef: `Actividades!$Q$2:$Q$${actChartEnd}` },
            { name: 'FC máx (lpm)', color: '9F1239', catRef: `Actividades!$B$2:$B$${actChartEnd}`, valRef: `Actividades!$R$2:$R$${actChartEnd}` }
          ]
        }
      });

      // Chart 5: Scatter Speed vs HR
      charts.push({
        pos: { fromCol: 0, fromRow: 34, toCol: 9, toRow: 49 },
        cfg: {
          type: 'scatter',
          title: '5. Dispersión: Eficiencia Velocidad (km/h) vs Pulsaciones (lpm)',
          xTitle: 'Pulsaciones medias (lpm)',
          yTitle: 'Vel. movimiento (km/h)',
          series: [
            { name: 'Sesiones (Vel vs FC)', color: 'E11D48', xRef: `Actividades!$Q$2:$Q$${actChartEnd}`, yRef: `Actividades!$K$2:$K$${actChartEnd}` }
          ]
        }
      });

      // Chart 6: Modern Effort Metrics — TSS, TRIMP & Durability %
      charts.push({
        pos: { fromCol: 10, fromRow: 34, toCol: 19, toRow: 49 },
        cfg: {
          type: 'col',
          title: '6. Ciencia del Esfuerzo: TSS (Coggan) · TRIMP · Durabilidad (%)',
          yTitle: 'Índice / %',
          series: [
            { name: 'TRIMP', color: 'F59E0B', catRef: `Actividades!$B$2:$B$${actChartEnd}`, valRef: `Actividades!$W$2:$W$${actChartEnd}` },
            { name: 'TSS (hr/rTSS)', color: '8B5CF6', catRef: `Actividades!$B$2:$B$${actChartEnd}`, valRef: `Actividades!$X$2:$X$${actChartEnd}` },
            { name: 'Durabilidad (%)', color: '10B981', catRef: `Actividades!$B$2:$B$${actChartEnd}`, valRef: `Actividades!$AI$2:$AI$${actChartEnd}` }
          ]
        }
      });

      // Chart 7: Polarized 80/20 HR Zones Distribution
      charts.push({
        pos: { fromCol: 0, fromRow: 50, toCol: 9, toRow: 65 },
        cfg: {
          type: 'hbar',
          title: '7. Distribución de Zonas Cardíacas Z1–Z5 (Modelo Polarizado 80/20)',
          yTitle: 'Minutos acumulados',
          series: [
            { name: 'Minutos en Zona', color: '0284C7', catRef: 'Resumen_PMC!$A$36:$A$40', valRef: 'Resumen_PMC!$B$36:$B$40' }
          ]
        }
      });
    }

    // Chart 8: GPS Segment Speed & HR Profile
    if (segRows.length >= 3) {
      charts.push({
        pos: { fromCol: 10, fromRow: 50, toCol: 19, toRow: 65 },
        cfg: {
          type: 'line',
          title: '8. Evolución por Tramos GPS: Velocidad (km/h) y Pulso (lpm)',
          yTitle: 'km/h · lpm',
          series: [
            { name: 'Velocidad (km/h)', color: '0EA5E9', catRef: `Tramos_GPS!$B$2:$B$${segChartEnd}`, valRef: `Tramos_GPS!$E$2:$E$${segChartEnd}` },
            { name: 'Pulso (lpm)', color: 'F43F5E', catRef: `Tramos_GPS!$B$2:$B$${segChartEnd}`, valRef: `Tramos_GPS!$F$2:$F$${segChartEnd}` }
          ]
        }
      });
    } else if (hasRows) {
      charts.push({
        pos: { fromCol: 10, fromRow: 50, toCol: 19, toRow: 65 },
        cfg: {
          type: 'col',
          title: '8. Rendimiento Fisiológico: Potencia (W) y VO₂max Estimado',
          yTitle: 'W / ml·kg⁻¹·min⁻¹',
          series: [
            { name: 'Potencia (W)', color: '7C3AED', catRef: `Actividades!$B$2:$B$${actChartEnd}`, valRef: `Actividades!$O$2:$O$${actChartEnd}` },
            { name: 'VO2max est.', color: '14B8A6', catRef: `Actividades!$B$2:$B$${actChartEnd}`, valRef: `Actividades!$Z$2:$Z$${actChartEnd}` }
          ]
        }
      });
    }

    // Charts 9 & 10 (Row 66..81): Sport-Specific Discipline Charts (or Modality Breakdown if Mixed)
    if (hasRows && uniformSport === 'senderismo') {
      charts.push({
        pos: { fromCol: 0, fromRow: 66, toCol: 9, toRow: 81 },
        cfg: {
          type: 'col',
          title: '9. 🥾 Andar: Tiempo Real vs Regla de Naismith (min)',
          yTitle: 'Minutos',
          series: [
            { name: 'Tiempo real (min)', color: '1B5E4B', catRef: `Especifico_Andar!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Andar!$E$2:$E$${actChartEnd}` },
            { name: 'Tiempo Naismith (min)', color: 'D97706', catRef: `Especifico_Andar!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Andar!$G$2:$G$${actChartEnd}` }
          ]
        }
      });
      charts.push({
        pos: { fromCol: 10, fromRow: 66, toCol: 19, toRow: 81 },
        cfg: {
          type: 'col',
          title: '10. 🥾 Andar: Km Reales vs Km Esfuerzo y Dureza MIDE/IBP',
          yTitle: 'km / Índice',
          series: [
            { name: 'Distancia (km)', color: '0284C7', catRef: `Especifico_Andar!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Andar!$C$2:$C$${actChartEnd}` },
            { name: 'Km Esfuerzo', color: '0D9488', catRef: `Especifico_Andar!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Andar!$J$2:$J$${actChartEnd}` },
            { name: 'Dureza MIDE/IBP', color: 'EA580C', catRef: `Especifico_Andar!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Andar!$K$2:$K$${actChartEnd}` }
          ]
        }
      });
    } else if (hasRows && uniformSport === 'correr') {
      charts.push({
        pos: { fromCol: 0, fromRow: 66, toCol: 9, toRow: 81 },
        cfg: {
          type: 'col',
          title: '9. 🏃 Correr: Ritmo Real vs GAP Ajustado a Pendiente (min/km)',
          yTitle: 'min/km',
          series: [
            { name: 'Ritmo real (min/km)', color: '2563EB', catRef: `Especifico_Correr!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Correr!$F$2:$F$${actChartEnd}` },
            { name: 'GAP llano eq. (min/km)', color: '16A34A', catRef: `Especifico_Correr!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Correr!$G$2:$G$${actChartEnd}` }
          ]
        }
      });
      charts.push({
        pos: { fromCol: 10, fromRow: 66, toCol: 19, toRow: 81 },
        cfg: {
          type: 'col',
          title: '10. 🏃 Correr: Proyección Riegel 5K y 10K (min)',
          yTitle: 'Minutos estimados',
          series: [
            { name: 'Proyección 5K (min)', color: '0EA5E9', catRef: `Especifico_Correr!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Correr!$N$2:$N$${actChartEnd}` },
            { name: 'Proyección 10K (min)', color: '7C3AED', catRef: `Especifico_Correr!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Correr!$O$2:$O$${actChartEnd}` }
          ]
        }
      });
    } else if (hasRows && uniformSport === 'bici') {
      charts.push({
        pos: { fromCol: 0, fromRow: 66, toCol: 9, toRow: 81 },
        cfg: {
          type: 'col',
          title: '9. 🚴 Bici: Potencia Media (W) y Trabajo Mecánico (kJ)',
          yTitle: 'W / kJ',
          series: [
            { name: 'Potencia media (W)', color: '7C3AED', catRef: `Especifico_Bici!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Bici!$H$2:$H$${actChartEnd}` },
            { name: 'Trabajo (kJ)', color: 'EA580C', catRef: `Especifico_Bici!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Bici!$J$2:$J$${actChartEnd}` }
          ]
        }
      });
      charts.push({
        pos: { fromCol: 10, fromRow: 66, toCol: 19, toRow: 81 },
        cfg: {
          type: 'col',
          title: '10. 🚴 Bici: Vel. Movimiento vs Vel. Equivalente en Llano (km/h)',
          yTitle: 'km/h',
          series: [
            { name: 'Vel. mov. (km/h)', color: '0284C7', catRef: `Especifico_Bici!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Bici!$F$2:$F$${actChartEnd}` },
            { name: 'Vel. equiv. llano (km/h)', color: '16A34A', catRef: `Especifico_Bici!$B$2:$B$${actChartEnd}`, valRef: `Especifico_Bici!$P$2:$P$${actChartEnd}` }
          ]
        }
      });
    } else if (hasRows) {
      charts.push({
        pos: { fromCol: 0, fromRow: 66, toCol: 9, toRow: 81 },
        cfg: {
          type: 'col',
          title: '9. Desglose por Modalidad: Distancia Total (km) y Sesiones',
          yTitle: 'km / sesiones',
          series: [
            { name: 'Distancia total (km)', color: '1B5E4B', catRef: 'Resumen_PMC!$A$53:$A$55', valRef: 'Resumen_PMC!$B$53:$B$55' },
            { name: 'Sesiones', color: 'F59E0B', catRef: 'Resumen_PMC!$A$53:$A$55', valRef: 'Resumen_PMC!$C$53:$C$55' }
          ]
        }
      });
    }

    const sheets = [
      {
        name: 'Graficas_Dashboard',
        rows: dashRows,
        colWidths: Array(20).fill(11),
        opts: { freezeTop: false, hasDrawing: charts.length > 0 }
      },
      {
        name: 'Resumen_PMC',
        rows: resumenRows,
        colWidths: [42, 18, 48],
        opts: { freezeTop: true }
      },
      {
        name: 'Actividades',
        rows: actRows,
        colWidths: actColWidths,
        opts: { freezeTop: true, autoFilterRef: `A1:AK${lastDataRow}` }
      }
    ];

    if (sportSheet) {
      sheets.push({
        name: sportSheet.name,
        rows: sportSheet.rows,
        colWidths: sportSheet.colWidths,
        opts: sportSheet.opts
      });
    }

    if (dSeries.length > 0) {
      sheets.push({
        name: 'PMC_42_Dias',
        rows: pmcRows,
        colWidths: [14, 14, 16, 16, 15, 16],
        opts: { freezeTop: true }
      });
    }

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

    return buildWorkbookBlob(sheets, charts);
  }

  global.ExcelExporter = {
    generateSportsAnalysisXlsx
  };
})(window);
