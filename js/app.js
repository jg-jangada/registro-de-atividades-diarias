import {
  CATEGORIES, categoryById, buildSmartReport, createXlsxBytes, buildPrintableReport,
  durationOf, formatDate, formatDuration, formatTimer, getDayRange, localDateISO, recordsForMetric,
  parseLocalDate, periodRecords
} from './reports.js';
import {
  getStorageBackend, importBackup, loadRecords, loadTimer, normalizeRecords, saveRecords, saveTimer
} from './storage.js';

const $ = (id) => document.getElementById(id);
const els = {
  selectedDate: $('selectedDate'), todayButton: $('todayButton'), activityForm: $('activityForm'),
  activityTime: $('activityTime'), activityEndTime: $('activityEndTime'), activityDescription: $('activityDescription'),
  activityCategory: $('activityCategory'), activityStatus: $('activityStatus'), saveButton: $('saveButton'),
  cancelEdit: $('cancelEdit'), formTitle: $('formTitle'), activityList: $('activityList'), emptyState: $('emptyState'),
  activityCount: $('activityCount'), activitySummary: $('activitySummary'), emailPreview: $('emailPreview'), copyButton: $('copyButton'),
  generateReportButton: $('generateReportButton'), reportStatus: $('reportStatus'), reportDateLabel: $('reportDateLabel'),
  timerDescription: $('timerDescription'), timerCategory: $('timerCategory'), timerClock: $('timerClock'), timerState: $('timerState'),
  timerBadge: $('timerBadge'), timerStart: $('timerStart'), timerPause: $('timerPause'), timerFinish: $('timerFinish'),
  statActivities: $('statActivities'), statActivitiesHint: $('statActivitiesHint'), statDuration: $('statDuration'),
  statCompleted: $('statCompleted'), statPendingHint: $('statPendingHint'), listDateLabel: $('listDateLabel'),
  statActivitiesButton: $('statActivitiesButton'), statDurationButton: $('statDurationButton'), statCompletedButton: $('statCompletedButton'),
  metricDialog: $('metricDialog'), metricDialogTitle: $('metricDialogTitle'), metricDialogDescription: $('metricDialogDescription'),
  metricDialogTotal: $('metricDialogTotal'), metricDialogList: $('metricDialogList'), metricDialogClose: $('metricDialogClose'), metricDialogDone: $('metricDialogDone'),
  weekTab: $('weekTab'), monthTab: $('monthTab'), historyTitle: $('historyTitle'), historyRange: $('historyRange'),
  historyTotal: $('historyTotal'), historyChart: $('historyChart'), categoryBreakdown: $('categoryBreakdown'),
  exportExcelButton: $('exportExcelButton'), exportPdfButton: $('exportPdfButton'), backupButton: $('backupButton'), restoreButton: $('restoreButton'),
  backupInput: $('backupInput'), storageStatus: $('storageStatus'), appBanner: $('appBanner'), bannerMessage: $('bannerMessage'),
  bannerClose: $('bannerClose'), descriptionCounter: $('descriptionCounter')
};

let records = [];
let editingId = null;
let timerState = null;
let timerInterval = null;
let bannerTimeout = null;
let historyMode = 'week';
let reportDirty = false;
let isReady = false;
let metricDialogTrigger = null;

function makeId() {
  try { if (window.crypto?.randomUUID) return window.crypto.randomUUID(); } catch (_) { /* fallback */ }
  return `log-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
function timeFromDate(date = new Date()) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
function fillCategorySelect(select) {
  select.replaceChildren();
  CATEGORIES.forEach((category) => {
    const option = document.createElement('option');
    option.value = category.id;
    option.textContent = category.name;
    select.append(option);
  });
}
function showBanner(message, type = 'success', duration = 4200) {
  const allowedTypes = ['success', 'error', 'warning', 'info'];
  const bannerType = allowedTypes.includes(type) ? type : 'info';
  window.clearTimeout(bannerTimeout);
  els.appBanner.classList.remove('is-success', 'is-error', 'is-warning', 'is-info', 'is-visible');
  els.appBanner.classList.add(`is-${bannerType}`);
  els.appBanner.setAttribute('role', bannerType === 'error' ? 'alert' : 'status');
  els.appBanner.setAttribute('aria-live', bannerType === 'error' ? 'assertive' : 'polite');
  els.bannerMessage.textContent = message;
  requestAnimationFrame(() => els.appBanner.classList.add('is-visible'));
  if (duration > 0) bannerTimeout = window.setTimeout(() => els.appBanner.classList.remove('is-visible'), duration);
}
function selectedRecords() {
  return records.filter((item) => item.date === els.selectedDate.value)
    .sort((a, b) => a.time.localeCompare(b.time) || a.createdAt - b.createdAt);
}
function openMetricDetails(metric, trigger) {
  const items = recordsForMetric(selectedRecords(), metric);
  const selectedDateLabel = formatDate(els.selectedDate.value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const titles = {
    activities: ['Atividades do dia', `Todas as atividades registradas em ${selectedDateLabel}.`],
    duration: ['Tempo registrado', `Atividades com duração contabilizada em ${selectedDateLabel}.`],
    completed: ['Entregas concluídas', `Atividades marcadas como concluídas em ${selectedDateLabel}.`]
  };
  const [title, description] = titles[metric] || titles.activities;
  metricDialogTrigger = trigger;
  els.metricDialogTitle.textContent = title;
  els.metricDialogDescription.textContent = description;
  const minutes = items.reduce((sum, item) => sum + durationOf(item), 0);
  els.metricDialogTotal.textContent = metric === 'duration'
    ? `${formatDuration(minutes)} contabilizados · ${items.length} ${items.length === 1 ? 'atividade' : 'atividades'}`
    : `${items.length} ${items.length === 1 ? 'registro encontrado' : 'registros encontrados'}`;
  els.metricDialogList.replaceChildren();

  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'metric-dialog-empty';
    empty.textContent = metric === 'duration'
      ? 'Ainda não há atividades com duração registrada nesta data.'
      : metric === 'completed'
        ? 'Ainda não há entregas concluídas nesta data.'
        : 'Nenhuma atividade foi registrada nesta data.';
    els.metricDialogList.append(empty);
  } else {
    items.forEach((item) => {
      const category = categoryById(item.category);
      const row = document.createElement('article');
      row.className = 'metric-dialog-item';
      const time = document.createElement('div');
      time.className = 'metric-dialog-time';
      time.textContent = item.endTime ? `${item.time} – ${item.endTime}` : item.time;
      const content = document.createElement('div');
      content.className = 'metric-dialog-content';
      const task = document.createElement('strong');
      task.textContent = item.description;
      const meta = document.createElement('div');
      meta.className = 'metric-dialog-meta';
      const categoryBadge = document.createElement('span');
      categoryBadge.className = 'category-badge';
      categoryBadge.textContent = category.name;
      categoryBadge.style.setProperty('--cat-color', category.color);
      const status = document.createElement('span');
      status.className = `status-badge ${item.status === 'pending' ? 'pending' : 'completed'}`;
      status.textContent = item.status === 'pending' ? 'Pendente' : 'Concluída';
      meta.append(categoryBadge, status);
      content.append(task, meta);
      const duration = document.createElement('span');
      duration.className = 'metric-dialog-duration';
      duration.textContent = durationOf(item) ? formatDuration(durationOf(item)) : '—';
      row.append(time, content, duration);
      els.metricDialogList.append(row);
    });
  }

  if (!els.metricDialog.open) els.metricDialog.showModal();
  els.metricDialogClose.focus();
}
function closeMetricDetails() {
  if (els.metricDialog.open) els.metricDialog.close();
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function setReportAuto() {
  els.emailPreview.value = buildSmartReport(records, els.selectedDate.value);
  reportDirty = false;
  els.reportStatus.innerHTML = '<i></i> PRÉVIA EDITÁVEL';
  els.copyButton.disabled = selectedRecords().length === 0;
}
function render() {
  if (!els.selectedDate.value) return;
  const items = selectedRecords();
  const totalMinutes = items.reduce((sum, item) => sum + durationOf(item), 0);
  const completed = items.filter((item) => item.status !== 'pending').length;
  const pending = items.length - completed;
  const dateLabel = formatDate(els.selectedDate.value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const capitalDate = dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1);

  els.statActivities.textContent = String(items.length);
  els.statActivitiesHint.textContent = items.length === 1 ? '1 atividade no dia' : 'No dia selecionado';
  els.statDuration.textContent = formatDuration(totalMinutes);
  els.statCompleted.textContent = String(completed);
  els.statPendingHint.textContent = `${pending} ${pending === 1 ? 'pendência' : 'pendências'}`;
  els.activityCount.innerHTML = `${String(items.length).padStart(2, '0')} <small>ITENS</small>`;
  els.activitySummary.textContent = items.length ? `${items.length} ${items.length === 1 ? 'atividade registrada' : 'atividades registradas'} neste dia` : 'Nenhuma atividade registrada';
  els.listDateLabel.textContent = capitalDate;
  els.reportDateLabel.textContent = capitalDate;

  els.activityList.replaceChildren();
  els.emptyState.classList.toggle('is-hidden', items.length > 0);
  items.forEach((item) => {
    const category = categoryById(item.category);
    const row = document.createElement('article');
    row.className = 'activity-row';

    const time = document.createElement('div');
    time.className = 'activity-time';
    const timeLabel = document.createElement('span');
    timeLabel.textContent = item.time;
    time.append(timeLabel);
    if (item.endTime) {
      const end = document.createElement('small');
      end.textContent = `até ${item.endTime}`;
      time.append(end);
    }

    const content = document.createElement('div');
    content.className = 'activity-content';
    const description = document.createElement('div');
    description.className = 'activity-description';
    description.textContent = item.description;
    const meta = document.createElement('div');
    meta.className = 'activity-meta';
    const categoryBadge = document.createElement('span');
    categoryBadge.className = 'category-badge';
    categoryBadge.textContent = category.name;
    categoryBadge.style.setProperty('--cat-color', category.color);
    const statusBadge = document.createElement('span');
    statusBadge.className = `status-badge ${item.status === 'pending' ? 'pending' : 'completed'}`;
    statusBadge.textContent = item.status === 'pending' ? 'Pendente' : 'Concluída';
    meta.append(categoryBadge, statusBadge);
    if (durationOf(item)) {
      const duration = document.createElement('span');
      duration.className = 'activity-duration';
      duration.textContent = formatDuration(durationOf(item));
      meta.append(duration);
    }
    content.append(description, meta);

    const actions = document.createElement('div');
    actions.className = 'row-actions';
    const edit = document.createElement('button');
    edit.type = 'button'; edit.className = 'icon-btn'; edit.title = 'Editar atividade'; edit.setAttribute('aria-label', 'Editar atividade');
    edit.innerHTML = '<svg viewBox="0 0 24 24" fill="none"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>';
    edit.addEventListener('click', () => startEdit(item));
    const remove = document.createElement('button');
    remove.type = 'button'; remove.className = 'icon-btn delete'; remove.title = 'Excluir atividade'; remove.setAttribute('aria-label', 'Excluir atividade');
    remove.innerHTML = '<svg viewBox="0 0 24 24" fill="none"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>';
    remove.addEventListener('click', () => deleteRecord(item.id));
    actions.append(edit, remove);
    row.append(time, content, actions);
    els.activityList.append(row);
  });

  if (!reportDirty) setReportAuto();
  els.copyButton.disabled = items.length === 0;
  renderHistory();
  updateStorageLabel();
}
function updateStorageLabel() {
  const backend = getStorageBackend();
  const labels = { localStorage: 'Armazenamento local ativo', indexedDB: 'Armazenamento alternativo ativo', memory: 'Modo temporário — faça backup' };
  els.storageStatus.textContent = labels[backend] || labels.localStorage;
}
function resetForm() {
  editingId = null;
  els.activityForm.reset();
  els.activityTime.value = timeFromDate();
  els.activityEndTime.value = '';
  els.activityCategory.value = 'outros';
  els.activityStatus.value = 'completed';
  els.formTitle.textContent = 'Nova atividade';
  els.saveButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12h14"/></svg> Adicionar atividade';
  els.cancelEdit.classList.add('is-hidden');
  updateDescriptionCounter();
}
function startEdit(item) {
  editingId = item.id;
  els.activityTime.value = item.time;
  els.activityEndTime.value = item.endTime || '';
  els.activityDescription.value = item.description;
  els.activityCategory.value = CATEGORIES.some((category) => category.id === item.category) ? item.category : 'outros';
  els.activityStatus.value = item.status || 'completed';
  els.formTitle.textContent = 'Editar atividade';
  els.saveButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none"><path d="m5 12 4 4L19 6"/></svg> Salvar alterações';
  els.cancelEdit.classList.remove('is-hidden');
  updateDescriptionCounter();
  els.activityDescription.focus();
  document.querySelector('.form-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
async function deleteRecord(id) {
  const item = records.find((record) => record.id === id);
  if (!item || !window.confirm('Excluir esta atividade do histórico?')) return;
  const next = records.filter((record) => record.id !== id);
  const saved = await saveRecords(next);
  records = next;
  if (editingId === id) resetForm();
  reportDirty = false;
  render();
  showBanner(saved ? 'Atividade excluída do histórico.' : 'Exclusão aplicada apenas nesta sessão. Faça um backup antes de fechar.', saved ? 'success' : 'warning');
}
function updateDescriptionCounter() {
  els.descriptionCounter.textContent = `${els.activityDescription.value.length} / 300`;
}
function validateActivity() {
  const start = els.activityTime.value;
  const end = els.activityEndTime.value;
  const description = els.activityDescription.value.trim();
  if (!els.selectedDate.value) { showBanner('Selecione uma data para o registro.', 'warning'); els.selectedDate.focus(); return null; }
  if (!start) { showBanner('Escolha o horário de início.', 'warning'); els.activityTime.focus(); return null; }
  if (end && end <= start) { showBanner('O horário final precisa ser posterior ao início.', 'warning'); els.activityEndTime.focus(); return null; }
  if (!description) { showBanner('Descreva a atividade antes de salvar.', 'warning'); els.activityDescription.focus(); return null; }
  const duration = end ? Math.max(0, (Number(end.slice(0, 2)) * 60 + Number(end.slice(3))) - (Number(start.slice(0, 2)) * 60 + Number(start.slice(3)))) : 0;
  return { time: start, endTime: end, description, category: els.activityCategory.value || 'outros', status: els.activityStatus.value || 'completed', durationMinutes: duration };
}
async function saveActivity(event) {
  event.preventDefault();
  if (!isReady || els.saveButton.disabled) return;
  const values = validateActivity();
  if (!values) return;
  els.saveButton.disabled = true;
  const wasEditing = Boolean(editingId);
  let next;
  if (wasEditing) {
    next = records.map((item) => item.id === editingId ? { ...item, date: els.selectedDate.value, ...values } : item);
  } else {
    next = [...records, { id: makeId(), date: els.selectedDate.value, ...values, createdAt: Date.now() }];
  }
  const saved = await saveRecords(next);
  records = next;
  resetForm();
  reportDirty = false;
  render();
  els.saveButton.disabled = false;
  showBanner(saved ? (wasEditing ? 'Alterações salvas com sucesso.' : 'Atividade adicionada com sucesso.') : 'Registro mantido nesta sessão, mas não foi possível salvar no navegador. Faça um backup.', saved ? 'success' : 'warning');
}

function timerElapsed(now = Date.now()) {
  if (!timerState) return 0;
  return timerState.elapsedMs + (timerState.isRunning ? Math.max(0, now - timerState.runningSince) : 0);
}
function updateTimerUI() {
  if (!timerState) {
    els.timerClock.textContent = '00:00:00';
    els.timerState.textContent = 'Pronto para começar';
    els.timerBadge.textContent = 'PRONTO';
    els.timerBadge.className = 'live-badge';
    els.timerStart.disabled = false;
    els.timerPause.disabled = true;
    els.timerPause.textContent = 'Ⅱ Pausar';
    els.timerFinish.disabled = true;
    els.timerDescription.disabled = false;
    els.timerCategory.disabled = false;
    return;
  }
  const elapsed = timerElapsed();
  els.timerClock.textContent = formatTimer(elapsed);
  els.timerState.textContent = timerState.isRunning ? `Em andamento · ${timerState.description}` : `Pausado · ${timerState.description}`;
  els.timerBadge.innerHTML = `<i></i> ${timerState.isRunning ? 'EM ANDAMENTO' : 'PAUSADO'}`;
  els.timerBadge.className = `live-badge ${timerState.isRunning ? 'is-running' : 'is-paused'}`;
  els.timerStart.disabled = true;
  els.timerPause.disabled = false;
  els.timerPause.textContent = timerState.isRunning ? 'Ⅱ Pausar' : '▶ Retomar';
  els.timerFinish.disabled = false;
  els.timerDescription.disabled = true;
  els.timerCategory.disabled = true;
}
function beginTimer() {
  if (timerState) return;
  const description = els.timerDescription.value.trim();
  if (!description) { showBanner('Escreva o nome da atividade antes de iniciar o cronômetro.', 'warning'); els.timerDescription.focus(); return; }
  const now = Date.now();
  timerState = { description, category: els.timerCategory.value || 'outros', startedAtMs: now, runningSince: now, elapsedMs: 0, isRunning: true };
  const persisted = saveTimer(timerState);
  updateTimerUI();
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = window.setInterval(updateTimerUI, 500);
  showBanner(persisted ? 'Cronômetro iniciado. Bom trabalho!' : 'Cronômetro iniciado, mas o estado não pôde ser salvo entre sessões.', persisted ? 'success' : 'warning');
}
function pauseTimer() {
  if (!timerState || !timerState.isRunning) return;
  timerState.elapsedMs = timerElapsed();
  timerState.isRunning = false;
  timerState.runningSince = 0;
  const persisted = saveTimer(timerState);
  updateTimerUI();
  showBanner(persisted ? 'Cronômetro pausado.' : 'Cronômetro pausado; estado não persistido.', persisted ? 'success' : 'warning');
}
function resumeTimer() {
  if (!timerState || timerState.isRunning) return;
  timerState.isRunning = true;
  timerState.runningSince = Date.now();
  saveTimer(timerState);
  updateTimerUI();
  if (!timerInterval) timerInterval = window.setInterval(updateTimerUI, 500);
  showBanner('Cronômetro retomado.', 'success');
}
async function finishTimer() {
  if (!timerState) return;
  const endMs = Date.now();
  const elapsedMs = timerElapsed(endMs);
  const startDate = new Date(timerState.startedAtMs);
  const endDate = new Date(endMs);
  const record = {
    id: makeId(), date: localDateISO(startDate), time: timeFromDate(startDate), endTime: timeFromDate(endDate),
    description: timerState.description, category: timerState.category, status: 'completed',
    durationMinutes: elapsedMs > 0 ? Math.max(1, Math.round(elapsedMs / 60000)) : 0, durationMs: Math.round(elapsedMs), createdAt: endMs, source: 'timer'
  };
  const next = [...records, record];
  const saved = await saveRecords(next);
  records = next;
  timerState = null;
  saveTimer(null);
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = null;
  els.timerDescription.value = '';
  els.timerCategory.value = 'outros';
  updateTimerUI();
  reportDirty = false;
  render();
  if (record.date !== els.selectedDate.value) {
    showBanner(`Atividade registrada em ${formatDate(record.date)}. Selecione essa data para visualizá-la.`, saved ? 'success' : 'warning', 5200);
  } else {
    showBanner(saved ? `Atividade concluída e registrada · ${formatDuration(record.durationMinutes)}.` : 'Atividade concluída nesta sessão; não foi possível salvar permanentemente.', saved ? 'success' : 'warning');
  }
}

function renderHistory() {
  const range = getDayRange(els.selectedDate.value, historyMode);
  const items = periodRecords(records, range);
  const maxDate = range.endDate;
  els.historyTitle.textContent = historyMode === 'week' ? 'Resumo da semana' : 'Resumo do mês';
  els.historyRange.textContent = `${formatDate(range.start)} – ${formatDate(range.end)}`;
  els.historyTotal.textContent = `${items.length} ${items.length === 1 ? 'atividade' : 'atividades'}`;
  els.historyChart.replaceChildren();
  const data = [];
  for (let date = new Date(range.startDate); date <= maxDate; date.setDate(date.getDate() + 1)) {
    const iso = localDateISO(date);
    const dayItems = items.filter((item) => item.date === iso);
    const dayDone = dayItems.filter((item) => item.status !== 'pending').length;
    const dayPending = dayItems.length - dayDone;
    data.push({ iso, dayItems, done: dayDone, pending: dayPending, label: historyMode === 'week'
      ? new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(date).replace('.', '')
      : String(date.getDate()) });
  }
  const maxCount = Math.max(1, ...data.map((item) => item.dayItems.length));
  data.forEach((day) => {
    const column = document.createElement('div'); column.className = 'bar-column';
    const value = document.createElement('span'); value.className = 'bar-value'; value.textContent = day.dayItems.length ? String(day.dayItems.length) : '';
    const track = document.createElement('div'); track.className = 'bar-track';
    if (day.dayItems.length) {
      const done = document.createElement('div'); done.className = 'bar-segment bar-done'; done.style.height = `${(day.done / maxCount) * 100}%`;
      const pending = document.createElement('div'); pending.className = 'bar-segment bar-pending'; pending.style.height = `${(day.pending / maxCount) * 100}%`;
      track.append(done, pending);
    }
    const label = document.createElement('span'); label.className = 'bar-label'; label.textContent = day.label;
    column.title = `${formatDate(day.iso)}: ${day.dayItems.length} atividade(s), ${day.done} concluída(s), ${day.pending} pendente(s)`;
    column.append(value, track, label);
    els.historyChart.append(column);
  });
  const counts = CATEGORIES.map((category) => ({
    category,
    count: items.filter((item) => item.category === category.id).length,
    duration: items.filter((item) => item.category === category.id).reduce((sum, item) => sum + durationOf(item), 0)
  })).filter((item) => item.count).sort((a, b) => b.count - a.count);
  els.categoryBreakdown.replaceChildren();
  if (!counts.length) {
    const empty = document.createElement('div'); empty.className = 'category-empty'; empty.textContent = 'As categorias utilizadas no período aparecerão aqui.';
    els.categoryBreakdown.append(empty);
  } else {
    counts.forEach(({ category, count }) => {
      const wrapper = document.createElement('div');
      const head = document.createElement('div'); head.className = 'category-line-head';
      const label = document.createElement('span');
      const dot = document.createElement('i'); dot.className = 'category-dot'; dot.style.setProperty('--cat-color', category.color);
      const name = document.createElement('span'); name.textContent = category.name;
      label.append(dot, name);
      const value = document.createElement('strong'); value.textContent = `${count} · ${Math.round((count / items.length) * 100)}%`;
      head.append(label, value);
      const track = document.createElement('div'); track.className = 'category-track';
      const progress = document.createElement('div'); progress.className = 'category-progress'; progress.style.setProperty('--cat-color', category.color); progress.style.width = `${(count / items.length) * 100}%`;
      track.append(progress); wrapper.append(head, track); els.categoryBreakdown.append(wrapper);
    });
  }
}
function setHistoryMode(mode) {
  historyMode = mode;
  els.weekTab.classList.toggle('is-active', mode === 'week');
  els.monthTab.classList.toggle('is-active', mode === 'month');
  els.weekTab.setAttribute('aria-selected', String(mode === 'week'));
  els.monthTab.setAttribute('aria-selected', String(mode === 'month'));
  renderHistory();
}

async function copyReport() {
  const value = els.emailPreview.value.trim();
  if (!value) { showBanner('O relatório está vazio.', 'warning'); return; }
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
    else throw new Error('Clipboard indisponível');
    showBanner('Relatório copiado. Agora é só colar no e-mail.', 'success');
  } catch (_) {
    const temporary = document.createElement('textarea');
    temporary.value = value; temporary.setAttribute('readonly', '');
    temporary.style.position = 'fixed'; temporary.style.opacity = '0'; temporary.style.pointerEvents = 'none';
    document.body.append(temporary); temporary.select(); temporary.setSelectionRange(0, value.length);
    let copied = false;
    try { copied = document.execCommand('copy'); } catch (_) { copied = false; }
    temporary.remove();
    showBanner(copied ? 'Relatório copiado. Agora é só colar no e-mail.' : 'Não foi possível copiar automaticamente. Selecione o texto e copie manualmente.', copied ? 'success' : 'warning');
  }
}
function exportExcel() {
  if (!records.length) { showBanner('Ainda não existem atividades para exportar.', 'warning'); return; }
  const workbook = createXlsxBytes(records);
  const blob = new Blob([workbook], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  downloadBlob(blob, `relatorio-atividades-${localDateISO()}.xlsx`);
  showBanner('Arquivo Excel .xlsx gerado com abas de atividades e resumo.', 'success');
}
function exportPdf() {
  if (!records.length) { showBanner('Ainda não existem atividades para exportar.', 'warning'); return; }
  const reportWindow = window.open('', '_blank');
  if (!reportWindow) { showBanner('O navegador bloqueou a janela do PDF. Permita pop-ups para este site e tente novamente.', 'warning', 5200); return; }
  reportWindow.document.open();
  reportWindow.document.write(buildPrintableReport(records));
  reportWindow.document.close();
  showBanner('Relatório preparado. Na impressão, escolha “Salvar como PDF”.', 'success', 5200);
}
function exportBackup() {
  const backup = { app: 'Daily Workspace', version: 2, exportedAt: new Date().toISOString(), records, timer: timerState };
  downloadBlob(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' }), `backup-daily-workspace-${localDateISO()}.json`);
  showBanner('Backup JSON exportado com sucesso.', 'success');
}
async function handleBackupImport(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const payload = JSON.parse(text);
    if (!window.confirm('Importar este backup substituirá os registros existentes neste navegador. Deseja continuar?')) return;
    records = await importBackup(payload);
    const importedTimer = payload.timer;
    const validTimer = importedTimer && typeof importedTimer.description === 'string' && importedTimer.description.trim() &&
      Number.isFinite(Number(importedTimer.startedAtMs)) && Number.isFinite(Number(importedTimer.elapsedMs));
    timerState = validTimer ? {
      description: importedTimer.description.slice(0, 300),
      category: CATEGORIES.some((category) => category.id === importedTimer.category) ? importedTimer.category : 'outros',
      startedAtMs: Number(importedTimer.startedAtMs),
      elapsedMs: Math.max(0, Number(importedTimer.elapsedMs)),
      isRunning: importedTimer.isRunning === true,
      runningSince: importedTimer.isRunning === true && Number.isFinite(Number(importedTimer.runningSince)) ? Number(importedTimer.runningSince) : 0
    } : null;
    saveTimer(timerState);
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = timerState?.isRunning ? window.setInterval(updateTimerUI, 500) : null;
    reportDirty = false;
    updateTimerUI();
    render();
    showBanner(`${records.length} registros importados com sucesso.`, 'success');
  } catch (error) {
    showBanner(error?.message || 'Não foi possível importar este arquivo.', 'error', 5000);
  } finally { els.backupInput.value = ''; }
}

function bindEvents() {
  els.statActivitiesButton.addEventListener('click', () => openMetricDetails('activities', els.statActivitiesButton));
  els.statDurationButton.addEventListener('click', () => openMetricDetails('duration', els.statDurationButton));
  els.statCompletedButton.addEventListener('click', () => openMetricDetails('completed', els.statCompletedButton));
  els.metricDialogClose.addEventListener('click', closeMetricDetails);
  els.metricDialogDone.addEventListener('click', closeMetricDetails);
  els.metricDialog.addEventListener('click', (event) => { if (event.target === els.metricDialog) closeMetricDetails(); });
  els.metricDialog.addEventListener('close', () => { metricDialogTrigger?.focus(); metricDialogTrigger = null; });
  els.activityForm.addEventListener('submit', saveActivity);
  els.cancelEdit.addEventListener('click', resetForm);
  els.activityDescription.addEventListener('input', updateDescriptionCounter);
  els.todayButton.addEventListener('click', () => {
    els.selectedDate.value = localDateISO();
    if (editingId) resetForm();
    reportDirty = false;
    render();
  });
  els.selectedDate.addEventListener('change', () => {
    if (editingId) resetForm();
    reportDirty = false;
    render();
  });
  els.timerStart.addEventListener('click', beginTimer);
  els.timerPause.addEventListener('click', () => timerState?.isRunning ? pauseTimer() : resumeTimer());
  els.timerFinish.addEventListener('click', finishTimer);
  els.generateReportButton.addEventListener('click', () => {
    els.emailPreview.value = buildSmartReport(records, els.selectedDate.value);
    reportDirty = false;
    els.reportStatus.innerHTML = '<i></i> RELATÓRIO REGERADO';
    els.copyButton.disabled = selectedRecords().length === 0;
    showBanner('Relatório inteligente atualizado com categorias, tempos e pendências.', 'success');
  });
  els.emailPreview.addEventListener('input', () => {
    reportDirty = true;
    els.reportStatus.textContent = 'TEXTO EDITADO';
  });
  els.copyButton.addEventListener('click', copyReport);
  els.weekTab.addEventListener('click', () => setHistoryMode('week'));
  els.monthTab.addEventListener('click', () => setHistoryMode('month'));
  els.exportExcelButton.addEventListener('click', exportExcel);
  els.exportPdfButton.addEventListener('click', exportPdf);
  els.backupButton.addEventListener('click', exportBackup);
  els.restoreButton.addEventListener('click', () => els.backupInput.click());
  els.backupInput.addEventListener('change', (event) => handleBackupImport(event.target.files?.[0]));
  els.bannerClose.addEventListener('click', () => els.appBanner.classList.remove('is-visible'));
  window.addEventListener('storage', (event) => {
    if (event.key === 'registro-atividades-v1' && event.newValue) {
      try { records = normalizeRecords(JSON.parse(event.newValue)); reportDirty = false; render(); showBanner('O histórico foi atualizado em outra aba.', 'success'); }
      catch (_) { showBanner('Não foi possível sincronizar os registros de outra aba.', 'warning'); }
    }
  });
}

async function initialize() {
  fillCategorySelect(els.activityCategory);
  fillCategorySelect(els.timerCategory);
  els.selectedDate.value = localDateISO();
  els.activityTime.value = timeFromDate();
  els.activityCategory.value = 'outros';
  els.timerCategory.value = 'outros';
  bindEvents();
  records = await loadRecords();
  timerState = loadTimer();
  if (timerState?.isRunning && !Number.isFinite(timerState.runningSince)) timerState.runningSince = Date.now();
  isReady = true;
  els.saveButton.disabled = false;
  updateTimerUI();
  if (timerState?.isRunning) timerInterval = window.setInterval(updateTimerUI, 500);
  render();
  const backend = getStorageBackend();
  if (backend === 'memory') showBanner('O navegador não liberou o armazenamento permanente. Exporte um backup para não perder os registros.', 'warning', 6500);
  else showBanner('Painel pronto. Seu histórico local foi carregado.', 'info', 3600);
}

initialize().catch(() => {
  isReady = true;
  els.saveButton.disabled = false;
  els.selectedDate.value = els.selectedDate.value || localDateISO();
  updateTimerUI();
  render();
  showBanner('O painel abriu parcialmente. Recarregue a página se algum recurso não responder.', 'error', 6500);
});

// Gancho de diagnóstico usado somente pela página de testes automatizados do projeto.
if (new URLSearchParams(location.search).has('test')) {
  window.__DAILY_APP_TEST__ = {
    get records() { return [...records]; },
    get timerState() { return timerState ? { ...timerState } : null; },
    render, exportExcel, buildSmartReport: () => buildSmartReport(records, els.selectedDate.value)
  };
}
