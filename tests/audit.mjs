import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  CATEGORIES, buildSmartReport, createXlsxBytes, buildPrintableReport,
  durationOf, formatDuration, getDayRange, periodRecords, recordsForMetric
} from '../js/reports.js';

const storage = new Map();
globalThis.localStorage = {
  getItem(key) { return storage.has(key) ? storage.get(key) : null; },
  setItem(key, value) { storage.set(key, String(value)); },
  removeItem(key) { storage.delete(key); }
};
const persistence = await import('../js/storage.js');
const date = '2026-12-22';
const legacy = [{ id: 'legacy-id', date, time: '08:00', endTime: '08:30', description: 'Atividade antiga migrada', createdAt: 1 }];
localStorage.setItem('registro-atividades-v1', JSON.stringify(legacy));
const loaded = await persistence.loadRecords();
assert.equal(loaded.length, 1);
assert.equal(loaded[0].category, 'outros');
assert.equal(loaded[0].status, 'completed');
assert.equal(loaded[0].durationMinutes, 30);

const sample = [
  ...loaded,
  { id: 'a2', date, time: '09:00', endTime: '10:30', description: 'Organização de planilhas e arquivos', category: 'administrativo', status: 'completed', durationMinutes: 90, createdAt: 2 },
  { id: 'a3', date, time: '11:00', endTime: '', description: 'Aguardar retorno de documentação', category: 'rh', status: 'pending', durationMinutes: 0, createdAt: 3 }
];
assert.equal(CATEGORIES.length, 8);
assert.equal(durationOf(sample[1]), 90);
assert.equal(formatDuration(90), '1h 30m');
const range = getDayRange(date, 'week');
assert.equal(range.start, '2026-12-21');
assert.equal(range.end, '2026-12-27');
assert.equal(periodRecords(sample, range).length, 3);
const monthRange = getDayRange(date, 'month');
assert.equal(monthRange.start, '2026-12-01');
assert.equal(monthRange.end, '2026-12-31');

const smart = buildSmartReport(sample, date);
assert(smart.includes('Administrativo:'));
assert(smart.includes('Pessoas & RH:'));
assert(smart.includes('Aguardar retorno de documentação (pendente)'));
assert(smart.includes('2h 00m'));
assert(smart.includes('Qualquer dúvida, estou à disposição.'));

const excel = createXlsxBytes(sample);
assert(excel instanceof Uint8Array && excel[0] === 0x50 && excel[1] === 0x4b, 'Exportação deve gerar um pacote ZIP XLSX válido');
assert(Buffer.from(excel).includes(Buffer.from('Atividade antiga migrada')));
assert(Buffer.from(excel).includes(Buffer.from('Organização de planilhas e arquivos')));
fs.writeFileSync(path.join(os.tmpdir(), 'daily-workspace-audit.xlsx'), excel);
const printable = buildPrintableReport(sample);
assert(printable.includes('Relatório de atividades'));
assert(printable.includes('Atividade antiga migrada'));
assert(printable.includes('Pendente'));
assert(printable.includes('window.print()'));

assert.equal(await persistence.saveRecords(sample), true);
assert.equal((await persistence.loadRecords()).length, 3);
assert.equal(persistence.saveTimer({ description: 'Teste de cronômetro', startedAtMs: 1, elapsedMs: 0, isRunning: false }), true);
assert.equal(persistence.loadTimer().description, 'Teste de cronômetro');
assert.equal(persistence.saveTimer(null), true);
assert.equal(persistence.loadTimer(), null);
const imported = await persistence.importBackup({ records: sample.slice(0, 2) });
assert.equal(imported.length, 2);
assert.equal((await persistence.loadRecords()).length, 2);

const root = new URL('../', import.meta.url);
const read = (relative) => fs.readFileSync(new URL(relative, root), 'utf8');
const html = read('index.html');
const app = read('js/app.js');
const css = read('css/styles.css');
const jsSources = ['js/app.js', 'js/storage.js', 'js/reports.js'].map(read).join('\n');
const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
const refs = [...app.matchAll(/\$\('([^']+)'\)/g)].map((match) => match[1]);
const missing = [...new Set(refs)].filter((id) => !ids.has(id));
assert.deepEqual(missing, [], `IDs usados no JS devem existir no HTML: ${missing.join(', ')}`);
const staticButtons = [...html.matchAll(/<button\b[^>]*id=\"([^\"]+)\"[^>]*>/g)].map((match) => match[1]);
const unboundButtons = staticButtons.filter((id) => id !== 'saveButton' && !app.includes(`els.${id}.addEventListener`));
assert.deepEqual(unboundButtons, [], `Botões estáticos sem callback: ${unboundButtons.join(', ')}`);
assert(app.includes("els.activityForm.addEventListener('submit', saveActivity)"), 'Botão de salvar está ligado ao envio do formulário');
assert(app.includes('timerState?.isRunning ? pauseTimer() : resumeTimer()'), 'Botão do cronômetro alterna entre pausar e retomar');
assert(app.includes("els.timerFinish.addEventListener('click', finishTimer)"), 'Finalização do cronômetro possui ação');
for (const asset of ['css/styles.css', 'js/app.js']) assert(fs.existsSync(new URL(asset, root)), `Arquivo local obrigatório existe: ${asset}`);
const forbiddenConsoleCalls = ['console.', 'log(', 'warn(', 'error('].join('');
assert(!jsSources.includes(forbiddenConsoleCalls), 'O código principal não deve chamar métodos de console.');
assert(html.includes('assets/favicon.svg'));
assert(fs.existsSync(new URL('assets/favicon.svg', root)), 'Favicon SVG local existe');
assert(html.includes('<dialog id="metricDialog"') && html.includes('aria-labelledby="metricDialogTitle"'), 'Dialog de métricas existe com rótulo acessível');
for (const id of ['statActivitiesButton', 'statDurationButton', 'statCompletedButton']) {
  assert(html.includes(`id="${id}" type="button"`) && html.includes('aria-haspopup="dialog"'), `Card de métrica interativo e acessível: ${id}`);
  assert(app.includes(`els.${id}.addEventListener('click'`), `Ação da métrica ligada: ${id}`);
}
assert(html.includes('id="exportExcelButton"') && html.includes('id="exportPdfButton"'));
assert(!html.includes('class="export-section"'), 'Seção de exportação antiga removida');
assert(html.indexOf('id="exportExcelButton"') < html.indexOf('id="activityList"'), 'Exportações reposicionadas junto ao cabeçalho da lista');
assert(css.includes('.stat-card:focus-visible') && css.includes('.export-button:focus-visible'), 'Foco visível nos botões interativos');
for (const type of ['success', 'error', 'warning', 'info']) assert(css.includes(`.app-banner.is-${type}`), `Estilo de banner ${type} existe`);
assert(app.includes("'info'"), 'Tipo de banner informativo utilizado');
assert(app.includes("els.metricDialog.addEventListener('close'"), 'Diálogo devolve o foco ao botão acionador');
assert(app.includes("els.metricDialog.addEventListener('click'"), 'Diálogo pode ser fechado clicando fora do painel');
assert(app.includes("els.appBanner.setAttribute('aria-live'"), 'Banners atualizam a prioridade de leitura acessível');
assert(html.includes('id="bannerClose"') && app.includes("els.bannerClose.addEventListener('click'"), 'Banners podem ser dispensados');
assert(html.includes('rel="icon" type="image/svg+xml" href="assets/favicon.svg"'), 'Favicon SVG local definido no HTML');
assert(html.includes('type="module" src="js/app.js"'));
assert((html.match(/id="activity(?:End)?Time" type="time" step="60"/g) || []).length === 2, 'Início e fim devem aceitar qualquer minuto');
assert(!app.includes('fillTimeSelect') && !app.includes('roundToFiveMinutes'), 'Não deve existir arredondamento nem lista de horários em intervalos');
const organizeIndex = html.indexOf('Organize suas atividades');
const workspaceEndIndex = html.indexOf('</section>\n\n    <section class="timer-panel panel"', organizeIndex);
assert(organizeIndex >= 0 && workspaceEndIndex > organizeIndex, 'Cronômetro deve aparecer depois da seção de organização de atividades');
assert(html.includes('id="restoreButton"') && app.includes('restoreButton.addEventListener'), 'Restauração de backup possui botão funcional');
assert(css.includes('#07151d') && css.includes('#55c2b6'));
assert(!/(#7b2cbf|#8b5cf6|violet|purple)/i.test(css), 'Não deve restar tema roxo no CSS');

process.stdout.write('AUDIT_OK\n');
process.stdout.write(`Registros e migração: ${loaded.length} legado + ${sample.length - loaded.length} atuais\n`);
process.stdout.write(`Categorias: ${CATEGORIES.length}; semana: ${range.start} a ${range.end}; mês: ${monthRange.start} a ${monthRange.end}\n`);
process.stdout.write('Relatório inteligente, pacote XLSX, HTML de impressão/PDF, persistência e backup: OK\n');
process.stdout.write(`Referências DOM: ${new Set(refs).size}; IDs ausentes: ${missing.length}; chamadas console: 0\n`);
