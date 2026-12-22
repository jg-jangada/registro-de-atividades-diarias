export const CATEGORIES = [
  { id: 'rh', name: 'Pessoas & RH', color: '#55b9aa' },
  { id: 'endomarketing', name: 'Endomarketing', color: '#65b6d5' },
  { id: 'administrativo', name: 'Administrativo', color: '#8daed0' },
  { id: 'uniformes', name: 'Uniformes & EPIs', color: '#d6ae70' },
  { id: 'notas', name: 'Notas fiscais', color: '#79bd91' },
  { id: 'reunioes', name: 'Reuniões', color: '#d78f83' },
  { id: 'desenvolvimento', name: 'Desenvolvimento', color: '#8db8bd' },
  { id: 'outros', name: 'Outros', color: '#8799a3' }
];

export function categoryById(id) { return CATEGORIES.find((category) => category.id === id) || CATEGORIES[CATEGORIES.length - 1]; }
export function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}
export function parseLocalDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}
export function localDateISO(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function formatDate(iso, options = { day: '2-digit', month: '2-digit', year: 'numeric' }) {
  return new Intl.DateTimeFormat('pt-BR', options).format(parseLocalDate(iso));
}
export function timeToMinutes(value) {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return 0;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}
export function durationOf(record) {
  if (Number.isFinite(Number(record.durationMinutes)) && Number(record.durationMinutes) > 0) return Number(record.durationMinutes);
  if (!record.endTime) return 0;
  const diff = timeToMinutes(record.endTime) - timeToMinutes(record.time);
  return diff > 0 ? diff : 0;
}
export function formatDuration(minutes) {
  const total = Math.max(0, Math.round(minutes || 0));
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, '0')}m`;
}
export function formatTimer(milliseconds) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, minutes, remainder].map((part) => String(part).padStart(2, '0')).join(':');
}
export function getDayRange(iso, mode) {
  const date = parseLocalDate(iso);
  if (mode === 'month') {
    const start = new Date(date.getFullYear(), date.getMonth(), 1, 12);
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 0, 12);
    return { start: localDateISO(start), end: localDateISO(end), startDate: start, endDate: end };
  }
  const mondayOffset = (date.getDay() + 6) % 7;
  const start = new Date(date);
  start.setDate(date.getDate() - mondayOffset);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start: localDateISO(start), end: localDateISO(end), startDate: start, endDate: end };
}
export function periodRecords(records, range) { return records.filter((record) => record.date >= range.start && record.date <= range.end); }

export function recordsForMetric(records, metric) {
  const filtered = records.filter((record) => {
    if (metric === 'duration') return durationOf(record) > 0;
    if (metric === 'completed') return record.status !== 'pending';
    return true;
  });
  return filtered.sort((a, b) => a.time.localeCompare(b.time) || (a.createdAt || 0) - (b.createdAt || 0));
}

export function buildSmartReport(records, selectedDate) {
  const items = records.filter((item) => item.date === selectedDate)
    .sort((a, b) => a.time.localeCompare(b.time) || a.createdAt - b.createdAt);
  const dateLabel = formatDate(selectedDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const totalMinutes = items.reduce((sum, item) => sum + durationOf(item), 0);
  const completed = items.filter((item) => item.status !== 'pending');
  const pending = items.filter((item) => item.status === 'pending');
  const grouped = new Map();
  items.forEach((item) => {
    const category = categoryById(item.category);
    if (!grouped.has(category.id)) grouped.set(category.id, { category, items: [] });
    grouped.get(category.id).items.push(item);
  });

  const lines = [`Boa tarde! \n\nSeguem as atividades realizadas hoje, ${dateLabel}:`, ''];
  if (!items.length) {
    lines.push('Não há atividades registradas para esta data.');
  } else {
    for (const { category, items: categoryItems } of grouped.values()) {
      lines.push(`${category.name}:`);
      categoryItems.forEach((item) => {
        const period = item.endTime ? `${item.time.replace(':', 'h')} às ${item.endTime.replace(':', 'h')}` : `${item.time.replace(':', 'h')}`;
        const status = item.status === 'pending' ? ' (pendente)' : '';
        lines.push(`• ${period} — ${item.description}${status}`);
      });
      lines.push('');
    }
    lines.push(`Resumo: ${items.length} ${items.length === 1 ? 'atividade registrada' : 'atividades registradas'}, sendo ${completed.length} concluída(s) e ${pending.length} pendente(s).${totalMinutes ? ` Tempo contabilizado: ${formatDuration(totalMinutes)}.` : ''}`);
    if (pending.length) {
      lines.push('', 'Pendências para acompanhamento:');
      pending.forEach((item) => lines.push(`• ${item.description}`));
    }
  }
  lines.push('', 'Qualquer dúvida, estou à disposição.');
  return lines.join('\n');
}

function xmlText(value) {
  const safe = String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  return escapeHTML(safe).replace(/\r\n?/g, '&#10;');
}
function columnName(index) {
  let number = index + 1;
  let result = '';
  while (number > 0) {
    const remainder = (number - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    number = Math.floor((number - 1) / 26);
  }
  return result;
}
function xmlStringCell(reference, value, style = 0) {
  return `<c r="${reference}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
}
function xmlNumberCell(reference, value, style = 5) {
  return `<c r="${reference}" s="${style}"><v>${Number(value) || 0}</v></c>`;
}
function makeWorksheet(rows, widths, options = {}) {
  const rowXml = rows.map((cells, rowIndex) => {
    const cellsXml = cells.map((cell, columnIndex) => cell).join('');
    const height = rowIndex === 0 ? ' ht="26" customHeight="1"' : '';
    return `<row r="${rowIndex + 1}"${height}>${cellsXml}</row>`;
  }).join('');
  const columns = widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('');
  const maxColumn = Math.max(1, ...rows.map((row) => row.length));
  const dimension = `A1:${columnName(maxColumn - 1)}${Math.max(rows.length, 1)}`;
  const freeze = options.freeze ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  const filter = options.filter && rows.length > 1 ? `<autoFilter ref="A1:${columnName(maxColumn - 1)}${rows.length}"/>` : '';
  const merge = options.merge ? `<mergeCells count="1"><mergeCell ref="${options.merge}"/></mergeCells>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="${dimension}"/>${freeze}<sheetFormatPr defaultRowHeight="20"/><cols>${columns}</cols><sheetData>${rowXml}</sheetData>${filter}${merge}<pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/></worksheet>`;
}
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function zipStore(files) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  let centralSize = 0;
  for (const [filename, content] of Object.entries(files)) {
    const name = encoder.encode(filename);
    const data = encoder.encode(content);
    const checksum = crc32(data);
    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, 0, true);
    localView.setUint16(12, 0x0021, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, name.length, true);
    localView.setUint16(28, 0, true);
    local.set(name, 30);
    localParts.push(local, data);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0x0021, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, localOffset, true);
    central.set(name, 46);
    centralParts.push(central);
    localOffset += local.length + data.length;
    centralSize += central.length;
  }
  const centralOffset = localOffset;
  const count = centralParts.length;
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, count, true);
  endView.setUint16(10, count, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, centralOffset, true);
  endView.setUint16(20, 0, true);
  const totalLength = [...localParts, ...centralParts, end].reduce((sum, part) => sum + part.length, 0);
  const archive = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, end]) { archive.set(part, cursor); cursor += part.length; }
  return archive;
}

export function createXlsxBytes(records) {
  const byDate = [...records].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const totalMinutes = byDate.reduce((sum, item) => sum + durationOf(item), 0);
  const completed = byDate.filter((item) => item.status !== 'pending').length;
  const pending = byDate.length - completed;
  const categoryTotals = CATEGORIES.map((category) => {
    const categoryItems = byDate.filter((item) => item.category === category.id);
    return { category, count: categoryItems.length, minutes: categoryItems.reduce((sum, item) => sum + durationOf(item), 0) };
  }).filter((item) => item.count);

  const activityRows = [[
    'Data', 'Início', 'Fim', 'Categoria', 'Atividade / entrega', 'Status', 'Duração (min)'
  ].map((value, index) => xmlStringCell(`${columnName(index)}1`, value, 2))];
  byDate.forEach((item, index) => {
    const rowNumber = index + 2;
    activityRows.push([
      xmlStringCell(`A${rowNumber}`, formatDate(item.date)),
      xmlStringCell(`B${rowNumber}`, item.time),
      xmlStringCell(`C${rowNumber}`, item.endTime || '—'),
      xmlStringCell(`D${rowNumber}`, categoryById(item.category).name),
      xmlStringCell(`E${rowNumber}`, item.description),
      xmlStringCell(`F${rowNumber}`, item.status === 'pending' ? 'Pendente' : 'Concluída', item.status === 'pending' ? 4 : 3),
      xmlNumberCell(`G${rowNumber}`, durationOf(item))
    ]);
  });

  const summaryRows = [];
  summaryRows.push([xmlStringCell('A1', 'REGISTRO DE ATIVIDADES · RESUMO', 1)]);
  summaryRows.push([xmlStringCell('A2', `Gerado em ${new Date().toLocaleString('pt-BR')}`, 7)]);
  summaryRows.push([xmlStringCell('A3', 'INDICADOR', 2), xmlStringCell('B3', 'RESULTADO', 2)]);
  summaryRows.push([xmlStringCell('A4', 'Total de atividades'), xmlNumberCell('B4', byDate.length)]);
  summaryRows.push([xmlStringCell('A5', 'Concluídas'), xmlNumberCell('B5', completed, 3)]);
  summaryRows.push([xmlStringCell('A6', 'Pendentes'), xmlNumberCell('B6', pending, 4)]);
  summaryRows.push([xmlStringCell('A7', 'Tempo contabilizado'), xmlStringCell('B7', formatDuration(totalMinutes))]);
  summaryRows.push([xmlStringCell('A9', 'DISTRIBUIÇÃO POR CATEGORIA', 1)]);
  summaryRows.push([xmlStringCell('A10', 'CATEGORIA', 2), xmlStringCell('B10', 'ATIVIDADES', 2), xmlStringCell('C10', 'TEMPO', 2)]);
  categoryTotals.forEach((item, index) => {
    const rowNumber = index + 11;
    summaryRows.push([
      xmlStringCell(`A${rowNumber}`, item.category.name),
      xmlNumberCell(`B${rowNumber}`, item.count),
      xmlStringCell(`C${rowNumber}`, formatDuration(item.minutes))
    ]);
  });

  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="5"><font><sz val="10"/><name val="Aptos"/><color rgb="FF243B43"/></font><font><b/><sz val="16"/><name val="Aptos Display"/><color rgb="FF124652"/></font><font><b/><sz val="10"/><name val="Aptos"/><color rgb="FFFFFFFF"/></font><font><b/><sz val="10"/><color rgb="FF26724F"/></font><font><b/><sz val="10"/><color rgb="FF95641D"/></font></fonts><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF155465"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDF0EC"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE5F4EB"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFBF0DC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFD7E5E5"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/><xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Atividades" sheetId="1" r:id="rId1"/><sheet name="Resumo" sheetId="2" r:id="rId2"/></sheets><calcPr calcId="191029"/></workbook>`;
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': workbook,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles,
    'xl/worksheets/sheet1.xml': makeWorksheet(activityRows, [13, 10, 10, 21, 58, 14, 16], { freeze: true, filter: true }),
    'xl/worksheets/sheet2.xml': makeWorksheet(summaryRows, [31, 20, 20], { merge: 'A1:B1' })
  };
  return zipStore(files);
}

export function buildPrintableReport(records) {
  const byDate = [...records].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const totalMinutes = byDate.reduce((sum, item) => sum + durationOf(item), 0);
  const completed = byDate.filter((item) => item.status !== 'pending').length;
  const pending = byDate.length - completed;
  const rows = byDate.map((item) => `<tr><td>${escapeHTML(formatDate(item.date))}</td><td>${escapeHTML(item.time)}</td><td>${escapeHTML(item.endTime || '—')}</td><td><span class="cat"><i style="background:${categoryById(item.category).color}"></i>${escapeHTML(categoryById(item.category).name)}</span></td><td>${escapeHTML(item.description)}</td><td><span class="status ${item.status === 'pending' ? 'pending' : 'done'}">${item.status === 'pending' ? 'Pendente' : 'Concluída'}</span></td><td>${durationOf(item) ? escapeHTML(formatDuration(durationOf(item))) : '—'}</td></tr>`).join('');
  const generated = new Date().toLocaleString('pt-BR');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório de Atividades</title><style>
    @page{size:A4 landscape;margin:16mm}*{box-sizing:border-box}body{margin:0;color:#20343a;font:10px/1.5 Arial,sans-serif;background:#fff}.head{display:flex;justify-content:space-between;align-items:flex-start;padding:0 0 18px;border-bottom:3px solid #1d6672}.brand{font-size:9px;letter-spacing:2px;color:#4b7d84;font-weight:bold}.title{font-size:25px;line-height:1.2;margin:7px 0 4px;color:#123d47}.sub{margin:0;color:#658087;font-size:10px}.date{color:#657c81;text-align:right;font-size:9px}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:18px 0}.metric{padding:12px 14px;border:1px solid #dce8e8;border-radius:8px;background:#f5f9f8}.metric small{display:block;color:#688087;font-size:8px;letter-spacing:1px;text-transform:uppercase}.metric strong{display:block;color:#174c57;font-size:20px;margin-top:4px}table{width:100%;border-collapse:collapse;margin-top:10px}thead{display:table-header-group}th{text-align:left;background:#155465;color:white;padding:9px 8px;font-size:8px;letter-spacing:.5px}td{padding:8px;border-bottom:1px solid #e4ecec;vertical-align:top;font-size:9px}tbody tr:nth-child(even){background:#f5f9f9}.cat{white-space:nowrap}.cat i{display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:6px}.status{display:inline-block;padding:3px 6px;border-radius:99px;font-size:8px;font-weight:bold}.done{background:#e7f4ed;color:#287650}.pending{background:#fbf1df;color:#91661f}.foot{margin-top:17px;padding-top:9px;border-top:1px solid #dbe7e7;display:flex;justify-content:space-between;color:#819497;font-size:8px}.empty{padding:26px;text-align:center;color:#6a8388;background:#f6f9f9;border-radius:8px}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.no-print{display:none!important}}
    </style></head><body><header class="head"><div><div class="brand">DAILY WORKSPACE · REGISTRO DE ATIVIDADES</div><h1 class="title">Relatório de atividades</h1><p class="sub">Histórico consolidado de entregas, categorias e tempo dedicado.</p></div><div class="date">Gerado em<br><strong>${escapeHTML(generated)}</strong></div></header><section class="metrics"><div class="metric"><small>Atividades</small><strong>${byDate.length}</strong></div><div class="metric"><small>Concluídas</small><strong>${completed}</strong></div><div class="metric"><small>Pendências</small><strong>${pending}</strong></div><div class="metric"><small>Tempo contabilizado</small><strong>${escapeHTML(formatDuration(totalMinutes))}</strong></div></section>${byDate.length ? `<table><thead><tr><th>DATA</th><th>INÍCIO</th><th>FIM</th><th>CATEGORIA</th><th>DESCRIÇÃO / ENTREGA</th><th>STATUS</th><th>DURAÇÃO</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty">Nenhuma atividade registrada para exportação.</div>'}<footer class="foot"><span>Documento gerado pelo Daily Workspace.</span><span>Dados armazenados localmente no dispositivo.</span></footer><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),300));</script></body></html>`;
}
