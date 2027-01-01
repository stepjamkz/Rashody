// Запускает страницу учёта расходов и подключает обработчики событий.
(() => {
  const secondaryAction = 'action-button border-outline bg-surface-container-lowest text-primary enabled:hover:bg-secondary-container';
  const deleteAction = 'action-button border-error bg-surface-container-lowest text-error enabled:hover:bg-error-container enabled:hover:text-on-error-container';
  'use strict';

  const tips = [
    'Записывайте траты сразу после покупки.',
    'Учитывайте даже мелкие покупки.',
    'Добавляйте комментарии к необычным тратам.',
    'Раз в неделю просматривайте историю трат.',
    'Сверяйте расходы с лимитами по категориям.',
  ];
  let tipIndex = 0;
  const dailyTip = document.querySelector('#daily-tip');

  // Показывает приветствие по местному времени и случайный совет.
  function showGreeting() {
    const hour = new Date().getHours();
    let greeting;

    if (hour < 12) {
      greeting = 'Доброе утро';
    } else if (hour < 18) {
      greeting = 'Добрый день';
    } else {
      greeting = 'Добрый вечер';
    }

    tipIndex = Math.floor(Math.random() * tips.length);

    document.querySelector('#greeting').textContent = greeting;
    dailyTip.textContent = tips[tipIndex];
  }

  // Показывает следующий совет, а после последнего возвращается к первому.
  function showNextTip() {
    tipIndex += 1;
    if (tipIndex >= tips.length) {
      tipIndex = 0;
    }
    dailyTip.textContent = tips[tipIndex];
  }

  showGreeting();
  document.querySelector('#next-tip').addEventListener("click", showNextTip);

  const STORAGE_KEY = 'rashody.expenses.v1';
  const THEME_KEY = 'rashody.theme.v1';
  const root = document.querySelector('html');
  const themeButton = document.querySelector('#theme-toggle');

  // Читает выбор темы, оставляя тёмную при первом запуске или запрете хранения.
  function readTheme() {
    try {
      return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  }

  // Обновляет оформление и подпись следующего действия.
  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    themeButton.textContent = theme === 'light' ? 'Тёмная тема' : 'Светлая тема';
  }

  // Переключает тему даже при недоступном хранилище.
  function toggleTheme() {
    const theme = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    applyTheme(theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Выбор действует до перезагрузки.
    }
  }

  applyTheme(readTheme());
  themeButton.addEventListener("click", toggleTheme);
  const categories = { 'Еда': ['♧', 'food'], 'Транспорт': ['↗', 'transport'], 'Дом': ['⌂', 'home'], 'Другое': ['◇', 'other'] };
  const form = document.querySelector('#expense-form');
  const amountInput = document.querySelector('#amount');
  const dateInput = document.querySelector('#date');
  const commentInput = document.querySelector('#comment');
  const commentCount = document.querySelector('#comment-count');
  const error = document.querySelector('#form-error');
  const money = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
  const dateFormatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
  let expenses = [];
  let storageReadable = true;
  let periodDays = 0;
  let editing = null;
  let editingTemplate = null;
  let deleting = null;
  let deleteOpener = null;
  const deleteDialog = document.querySelector('#delete-dialog');

  const BUDGET_KEY = 'rashody.budgets.v1';
  const defaultLimits = { 'Еда': 80000, 'Транспорт': 30000, 'Дом': 60000, 'Другое': 20000 };
  const budgetMoney = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
  let budgetLimits = { ...defaultLimits };
  const budgetIndicators = new Map();
  const budgetToggle = document.querySelector('#toggle-budget');
  const budgetContent = document.querySelector('#budget-content');

  // Сворачивает или разворачивает содержимое раздела бюджета.
  function toggleBudget() {
    if (budgetContent.hidden) {
      budgetContent.hidden = false;
      budgetToggle.textContent = 'Свернуть';
      budgetToggle.setAttribute('aria-expanded', 'true');
    } else {
      budgetContent.hidden = true;
      budgetToggle.textContent = 'Развернуть';
      budgetToggle.setAttribute('aria-expanded', 'false');
    }
  }

  budgetToggle.addEventListener("click", toggleBudget);

  // Применяет новые лимиты и обновляет поля без незавершённых правок.
  function applyBudgetLimits(updated) {
    for (const [category, nodes] of budgetIndicators) {
      const previous = budgetMoney.format(budgetLimits[category]).replace(/\u00a0/g, ' ');
      // Keep unfinished input and failed saves available for another attempt.
      if (nodes.input.value === previous && nodes.message.textContent === '') {
        nodes.input.value = budgetMoney.format(updated[category]).replace(/\u00a0/g, ' ');
        if (updated[category] !== budgetLimits[category]) nodes.status.textContent = '';
      }
    }
    budgetLimits = updated;
    document.querySelector('#budget-error').textContent = '';
  }

  // Заново читает лимиты из хранилища и показывает ошибку при сбое.
  function refreshBudgetLimits() {
    try { applyBudgetLimits(readBudgetLimits()); } catch {
      document.querySelector('#budget-error').textContent = 'Не удалось обновить лимиты. Показаны последние доступные значения. Попробуйте вернуться на вкладку ещё раз.';
    }
  }

  // Проверяет, что лимит задан целым числом в допустимом диапазоне.
  function validLimit(value) {
    return Number.isSafeInteger(value) && value >= 0 && value <= 9999999999;
  }

  // Читает сохранённые лимиты и дополняет их значениями по умолчанию.
  function readBudgetLimits() {
    const saved = JSON.parse(localStorage.getItem(BUDGET_KEY) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved) ||
        // Ищет неизвестную категорию или недопустимый лимит.
        Object.entries(saved).some(([category, value]) => !Object.hasOwn(defaultLimits, category) || !validLimit(value))) {
      throw new Error('Invalid budget limits');
    }
    return { ...defaultLimits, ...saved };
  }

  // Загружает лимиты и создаёт формы по категориям.
  function initBudgetLimits() {
    try { budgetLimits = readBudgetLimits(); } catch {
      document.querySelector('#budget-error').textContent = 'Не удалось прочитать лимиты. Показаны базовые значения. Сохранённые настройки не изменены.';
    }
    const container = document.querySelector('#budget-limits');
    // Создаёт форму лимита и показатели для одной категории.
    Object.keys(defaultLimits).forEach((category, index) => {
      const limitForm = document.createElement('form');
      limitForm.className = 'min-w-0 border-t border-outline-variant pt-4';
      limitForm.noValidate = true;
      const heading = document.createElement('h3');
      heading.className = 'm-0 mb-4 text-body font-bold';
      heading.textContent = category;
      const field = document.createElement('div');
      field.className = 'min-w-0';
      const label = document.createElement('label');
      label.className = 'mb-2 block text-label font-bold text-on-surface-variant';
      label.htmlFor = `budget-limit-${index}`;
      label.textContent = 'Лимит, ₸';
      const input = document.createElement('input');
      input.className = 'h-11 w-full min-w-0 rounded-sm border border-outline bg-surface-container-lowest px-4 text-body text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-2 focus:outline-offset-2 focus:outline-primary disabled:bg-surface-container disabled:text-on-surface-variant aria-invalid:border-error aria-invalid:focus:border-error aria-invalid:focus:outline-error';
      input.id = label.htmlFor;
      input.type = 'text';
      input.inputMode = 'numeric';
      input.autocomplete = 'off';
      input.value = budgetMoney.format(budgetLimits[category]).replace(/\u00a0/g, ' ');
      input.setAttribute('aria-label', `Лимит: ${category}, ₸`);
      input.setAttribute('aria-describedby', `budget-limit-error-${index}`);
      const message = document.createElement('p');
      message.id = `budget-limit-error-${index}`;
      message.className = 'm-0 wrap-anywhere text-label text-error not-empty:mt-2';
      message.setAttribute('aria-live', 'polite');
      const status = document.createElement('p');
      status.className = 'm-0 wrap-anywhere text-label text-success not-empty:mt-2';
      status.setAttribute('role', 'status');
      const button = document.createElement('button');
      button.className = 'action-button mt-4 border-transparent bg-primary text-on-primary font-semibold enabled:shadow-neon enabled:hover:shadow-neon';
      button.type = 'submit';
      button.textContent = 'Сохранить';
      field.append(label, input, message);
      limitForm.append(heading, field, button, status);
      const figures = element('dl', 'm-0 mt-4 text-body [&_dt]:text-on-surface-variant [&_dd]:m-0 [&_dd]:min-w-0 [&_dd]:wrap-anywhere [&_dd]:text-right [&_dd]:font-bold [&_dd]:tabular-nums');
      const spent = element('dd', '');
      const remaining = element('dd', '');
      const warning = element('p', 'm-0 wrap-anywhere text-body font-bold text-on-surface-variant not-empty:mt-2 data-[overrun=true]:text-error');
      warning.setAttribute('role', 'status');
      for (const [label, value] of [['Потрачено', spent], ['Осталось', remaining]]) {
        const pair = element('div', 'mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2');
        pair.append(element('dt', '', label), value);
        figures.append(pair);
      }
      limitForm.append(figures, warning);
      budgetIndicators.set(category, { spent, remaining, warning, input, message, status });
      // Проверяет и сохраняет лимит категории при отправке формы.
      limitForm.addEventListener('submit', event => {
        event.preventDefault();
        status.textContent = '';
        const text = input.value;
        const value = Number(text.replace(/ /g, ''));
        const valid = /^(?:[0-9]+|[0-9]{1,3}(?: [0-9]{3})+)$/.test(text) && validLimit(value);
        input.setAttribute('aria-invalid', String(!valid));
        message.textContent = valid ? '' : 'Введите целый лимит от 0 до 9 999 999 999 ₸.';
        if (!valid) { input.focus(); return; }
        try {
          // Read the latest settings so saving one category preserves the others.
          const updated = { ...readBudgetLimits(), [category]: value };
          localStorage.setItem(BUDGET_KEY, JSON.stringify(updated));
          applyBudgetLimits(updated);
          renderBudgetCategories();
          input.value = budgetMoney.format(value).replace(/\u00a0/g, ' ');
          document.querySelector('#budget-error').textContent = '';
          status.textContent = `Сохранено: ${budgetMoney.format(value).replace(/\u00a0/g, ' ')} ₸`;
        } catch {
          message.textContent = 'Не удалось сохранить лимит. Проверьте хранилище браузера и попробуйте снова.';
        }
      });
      container.append(limitForm);
    });
  }

  // Обновляет месячные показатели лимитов.
  // По умолчанию отбирает траты текущего месяца.
  function renderBudgetCategories(monthly = expenses.filter(item => item.date.startsWith(localDate().slice(0, 7)))) {
    // Считает категории с положительным лимитом.
    const budgetCount = Object.values(budgetLimits).filter(limit => limit > 0).length;
    document.getElementById('budget-summary').textContent = 'Категорий с бюджетом: ' + budgetCount;
    // Задаёт нулевую сумму для каждой категории.
    const sums = Object.fromEntries(Object.keys(defaultLimits).map(category => [category, 0n]));
    for (const item of monthly) sums[item.category] += BigInt(item.cents);
    // Форматирует сумму в целых тенге со знаком минус при необходимости.
    const format = value => `${value < 0n ? '−' : ''}${budgetMoney.format(value < 0n ? -value : value).replace(/\u00a0/g, ' ')} ₸`;
    let totalSpent = 0n;
    // Показывает остаток и предупреждение о достижении или превышении лимита.
    const showBalance = (remainingNode, warningNode, remaining) => {
      remainingNode.textContent = format(remaining);
      warningNode.textContent = remaining < 0n ? `Перерасход: ${format(-remaining)}`
        : remaining === 0n ? 'Лимит исчерпан' : '';
      warningNode.setAttribute('data-overrun', String(remaining < 0n));
    };
    for (const [category, nodes] of budgetIndicators) {
      // Sum legacy fractional amounts exactly before rounding to whole tenge.
      const spent = (sums[category] + 50n) / 100n;
      totalSpent += spent;
      const remaining = BigInt(budgetLimits[category]) - spent;
      nodes.spent.textContent = format(spent);
      showBalance(nodes.remaining, nodes.warning, remaining);
    }
    // Складывает лимиты всех категорий.
    const totalLimit = Object.values(budgetLimits).reduce((sum, value) => sum + BigInt(value), 0n);
    document.querySelector('#budget-total').textContent = format(totalLimit);
    document.querySelector('#budget-spent').textContent = format(totalSpent);
    showBalance(document.querySelector('#budget-remaining'), document.querySelector('#budget-warning'), totalLimit - totalSpent);
  }

  // All expense/template writers share this lock across tabs, including file://.
  // Keep each read-modify-write operation inside the callback.
  // Выполняет операцию с хранилищем под общей блокировкой вкладок, если она доступна.
  function withStorageLock(callback) {
    if (!globalThis.navigator?.locks) return callback();
    // Показывает ошибку, если не удалось получить блокировку хранилища.
    return navigator.locks.request('rashody.expenses', callback).catch(() => {
      error.textContent = 'Не удалось получить доступ к хранилищу. Обновите страницу и попробуйте снова.';
    });
  }

  // Legacy records get distinct identities without changing their amounts or timestamps.
  // Identities are persisted with the next successful user change.
  // Читает и проверяет траты, отдавая приоритет сохранённому снимку при незавершённой записи.
  function readExpenses() {
    const saved = readAutopayState().pendingExpenses ?? JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return expenseRecords(saved);
  }

  // Проверяет записи и присваивает идентификаторы старым тратам.
  function expenseRecords(saved) {
    if (!Array.isArray(saved) || !saved.every(validExpense)) throw new Error('Invalid saved data');
    // Добавляет идентификатор к записи, если у неё его ещё нет.
    const records = saved.map((item, index) => ({ ...item, id: item.id || `legacy:${index}:${JSON.stringify(item)}` }));
    // Ищет запись с идентификатором, который не является строкой.
    // Собирает идентификаторы записей для проверки уникальности.
    if (records.some(item => typeof item.id !== 'string') || new Set(records.map(item => item.id)).size !== records.length) throw new Error('Invalid identities');
    return records;
  }

  // Сравнивает сохранённые поля двух записей о трате.
  function sameRecord(a, b) {
    // Проверяет, совпадают ли значения каждого сравниваемого поля.
    return a && b && ['id', 'cents', 'category', 'date', 'comment', 'createdAt', 'templateId', 'cardId', 'cardLabel', 'autopayMonth'].every(key => a[key] === b[key]);
  }

  // Убирает подсказку об ошибке и сбрасывает отметки об ошибках суммы и даты.
  function clearExpenseError() {
    error.textContent = '';
    document.querySelector('#expense-feedback').append(error);
    amountInput.setAttribute('aria-invalid', 'false');
    dateInput.setAttribute('aria-invalid', 'false');
  }

  // Показывает длину комментария и допустимый максимум.
  function updateCommentCount() {
    commentCount.textContent = `${commentInput.value.length} / ${commentInput.maxLength}`;
  }

  commentInput.addEventListener("input", updateCommentCount);
  updateCommentCount();

  const feedbackForm = document.querySelector('#feedback-form');
  const feedbackMessage = document.querySelector('#feedback-message');
  const feedbackMessageCount = document.querySelector('#feedback-message-count');

  // Показывает длину сообщения и допустимый максимум.
  function updateFeedbackMessageCount() {
    feedbackMessageCount.textContent = `${feedbackMessage.value.length} / ${feedbackMessage.maxLength}`;
  }

  // Обновляет счётчик после того, как браузер очистит поля формы.
  function updateFeedbackCountAfterReset() {
    queueMicrotask(updateFeedbackMessageCount);
  }

  feedbackMessage.addEventListener("input", updateFeedbackMessageCount);
  feedbackForm.addEventListener("reset", updateFeedbackCountAfterReset);
  updateFeedbackMessageCount();

  // Возвращает форму в режим добавления траты.
  function resetEditor() {
    editing = null;
    editingTemplate = null;
    form.reset();
    updateCommentCount();
    autopayEnabled.checked = false;
    autopayDay.value = '';
    autopayCard.value = '';
    updateAutopayFields();
    clearAutopayErrors();
    dateInput.value = localDate();
    document.querySelector('#form-heading').textContent = 'Добавить трату';
    document.querySelector('#submit-expense').textContent = 'Добавить трату';
    document.querySelector('#cancel-edit').hidden = true;
    clearExpenseError();
  }

  // Заполняет форму данными выбранной траты и её шаблона автосписания.
  function beginEdit(item) {
    showWidget('form-heading');
    if (editing) {
      error.textContent = 'Сначала сохраните текущие правки или нажмите «Отмена».';
      amountInput.focus({ preventScroll: true });
      return;
    }
    let template;
    try {
      // Находит шаблон, связанный с редактируемой тратой.
      template = readAutopayState().templates.find(template => template.id === item.templateId);
    } catch {
      error.textContent = 'Не удалось прочитать шаблоны. Прежние данные не перезаписаны.';
      return;
    }
    editing = { ...item };
    editingTemplate = template ? JSON.stringify(template) : null;
    autopayEnabled.checked = Boolean(template?.active);
    autopayDay.value = template ? String(template.day) : '';
    refreshCards();
    autopayCard.value = template?.cardId || '';
    updateAutopayFields();
    clearAutopayErrors();
    amountInput.value = `${Math.floor(item.cents / 100)},${String(item.cents % 100).padStart(2, '0')}`;
    form.elements.category.value = item.category;
    dateInput.value = item.date;
    commentInput.value = item.comment;
    updateCommentCount();
    document.querySelector('#form-heading').textContent = 'Изменить трату';
    document.querySelector('#submit-expense').textContent = 'Сохранить';
    document.querySelector('#cancel-edit').hidden = false;
    clearExpenseError();
    amountInput.focus({ preventScroll: true });
  }

  // Сохраняет обновлённые траты и при необходимости шаблоны автосписаний.
  function persist(updated, messageNode, templates = null) {
    try {
      const state = readAutopayState();
      if (templates !== null || state.pendingExpenses) {
        const nextTemplates = templates ?? state.templates;
        // A single durable write commits both parts. If mirroring fails, reads
        // use this snapshot until a later save can finish the mirror safely.
        localStorage.setItem(AUTOPAY_KEY, JSON.stringify({ templates: nextTemplates, pendingExpenses: updated }));
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
          localStorage.setItem(AUTOPAY_KEY, JSON.stringify({ templates: nextTemplates }));
        } catch { /* The committed snapshot remains authoritative. */ }
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      }
      expenses = updated;
      storageReadable = true;
      return true;
    } catch {
      messageNode.textContent = 'Не удалось сохранить трату. Проверьте доступность и свободное место в хранилище браузера.';
      return false;
    }
  }

  // Читает актуальные траты и отклоняет действие, если выбранная запись уже изменилась.
  function latestRecords(snapshot, messageNode) {
    try {
      const latest = readExpenses();
      // Находит актуальную версию выбранной записи по идентификатору.
      if (snapshot && !sameRecord(snapshot, latest.find(item => item.id === snapshot.id))) {
        expenses = latest;
        render();
        messageNode.textContent = 'Трата изменена или удалена в другой вкладке. Отмените действие и откройте актуальную запись заново.';
        return null;
      }
      return latest;
    } catch {
      messageNode.textContent = 'Не удалось прочитать сохранённые траты. Прежние данные не перезаписаны.';
      return null;
    }
  }

  // Открывает подтверждение удаления с данными выбранной траты.
  function beginDelete(item, opener) {
    deleting = { ...item };
    deleteOpener = opener;
    document.querySelector('#delete-details').textContent = `${money.format(item.cents / 100)} ₸ · ${item.category} · ${dateFormatter.format(new Date(`${item.date}T12:00:00`))}`;
    document.querySelector('#delete-error').textContent = '';
    deleteDialog.showModal();
  }

  // Возвращает местную дату в формате ГГГГ-ММ-ДД.
  function localDate(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  // Проверяет формат даты и её наличие в календаре.
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T12:00:00`);
    return Number.isFinite(parsed.getTime()) && localDate(parsed) === value;
  }

  // Проверяет сумму, категорию, дату, комментарий и время создания траты.
  function validExpense(item) {
    return item && Number.isSafeInteger(item.cents) && item.cents > 0 &&
      Object.hasOwn(categories, item.category) && validDate(item.date) &&
      typeof item.comment === 'string' && item.comment.length <= 250 && Number.isFinite(item.createdAt);
  }

  // Создаёт элемент страницы с заданными классами и необязательным текстом.
  function element(tag, className, value) {
    const node = document.createElement(tag);
    node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  }

  // Форматирует сумму из тиынов в тенге для показа на странице.
  function formatCents(cents) {
    const whole = new Intl.NumberFormat('ru-RU').format(cents / 100n);
    const fraction = cents % 100n;
    return `${whole}${fraction ? ',' + String(fraction).padStart(2, '0') : ''} ₸`;
  }

  // Cards are bookkeeping labels only and never share the expenses storage key.
  const CARDS_KEY = 'rashody.cards.v1';
  const cardForm = document.querySelector('#card-form');
  const cardName = document.querySelector('#card-name');
  const cardDigits = document.querySelector('#card-last-four');
  const cardsError = document.querySelector('#cards-error');
  const cardsStatus = document.querySelector('#cards-status');
  const AUTOPAY_KEY = 'rashody.autopay.v1';
  const autopayEnabled = document.querySelector('#autopay-enabled');
  const autopayDay = document.querySelector('#autopay-day');
  const autopayCard = document.querySelector('#autopay-card');
  const templateDialog = document.querySelector('#delete-template-dialog');
  const templateButtons = new Map();
  let deletingTemplate = null;

  // Проверяет, что строка содержит год и допустимый номер месяца.
  function validMonth(value) {
    return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
  }

  // Читает и проверяет шаблоны автосписаний и сохранённый снимок трат.
  function readAutopayState() {
    const raw = localStorage.getItem(AUTOPAY_KEY);
    if (raw === null) return { templates: [] };
    const state = JSON.parse(raw);
    // Проверяет поля каждого сохранённого шаблона автосписания.
    if (!state || !Array.isArray(state.templates) || !state.templates.every(template =>
      template && typeof template.id === 'string' && template.id.length > 0 &&
      Number.isSafeInteger(template.cents) && template.cents > 0 && template.cents % 100 === 0 &&
      Object.hasOwn(categories, template.category) && typeof template.comment === 'string' && template.comment.length <= 250 &&
      Number.isInteger(template.day) && template.day >= 1 && template.day <= 31 &&
      typeof template.cardId === 'string' && template.cardId.length > 0 && typeof template.cardLabel === 'string' &&
      typeof template.active === 'boolean' && validMonth(template.startMonth) &&
      Array.isArray(template.accountedMonths) && template.accountedMonths.every(validMonth)) ||
      // Собирает идентификаторы шаблонов для проверки уникальности.
      new Set(state.templates.map(template => template.id)).size !== state.templates.length) {
      throw new Error('Invalid saved templates');
    }
    if (state.pendingExpenses !== undefined) expenseRecords(state.pendingExpenses);
    return state;
  }

  // Показывает или скрывает поля автосписания и меняет их обязательность.
  function updateAutopayFields() {
    const enabled = Boolean(autopayEnabled.checked);
    document.querySelector('#autopay-fields').hidden = !enabled;
    autopayDay.disabled = autopayCard.disabled = !enabled;
    autopayDay.required = autopayCard.required = enabled;
  }

  // Убирает сообщения и отметки об ошибках в полях автосписания.
  function clearAutopayErrors() {
    for (const [input, selector] of [[autopayDay, '#autopay-day-error'], [autopayCard, '#autopay-card-error']]) {
      input.setAttribute('aria-invalid', 'false');
      document.querySelector(selector).textContent = '';
    }
  }

  // Обновляет список шаблонов автосписаний и кнопки управления ими.
  function renderAutopay() {
    const message = document.querySelector('#autopay-error');
    try {
      const templates = readAutopayState().templates;
      document.getElementById('autopay-summary').textContent = 'Шаблонов: ' + templates.length;
      const list = document.querySelector('#autopay-list');
      list.replaceChildren();
      templateButtons.clear();
      for (const template of templates) {
        const row = element('li', '');
        row.append(element('p', 'm-0 text-body font-bold', template.comment || template.category),
          element('p', 'm-0 mt-2 text-label text-on-surface-variant', `${formatCents(BigInt(template.cents))} · ${template.category}\nКаждый месяц, день ${template.day}\n${template.cardLabel}${template.active ? '' : '\nНа паузе'}`));
        const actions = element('div', 'mt-4 flex flex-wrap gap-2');
        const toggle = element('button', secondaryAction, template.active ? 'На паузу' : 'Возобновить');
        const remove = element('button', deleteAction, 'Удалить');
        toggle.type = remove.type = 'button';
        const name = template.comment || template.category;
        toggle.setAttribute('aria-label', `${template.active ? 'На паузу' : 'Возобновить'}: ${name}`);
        remove.setAttribute('aria-label', `Удалить шаблон: ${name}`);
        // При нажатии получает блокировку хранилища.
        // Под блокировкой ставит шаблон на паузу или возобновляет его.
        toggle.addEventListener('click', () => withStorageLock(() => {
          if (!changeTemplate(template, false, message)) return;
          document.querySelector('#autopay-status').textContent = template.active ? 'Шаблон на паузе' : 'Автосписание возобновлено';
          templateButtons.get(template.id)?.toggle.focus();
        }));
        // Открывает подтверждение удаления выбранного шаблона.
        remove.addEventListener('click', () => {
          deletingTemplate = JSON.parse(JSON.stringify(template));
          document.querySelector('#delete-template-details').textContent = `${name} · ${formatCents(BigInt(template.cents))} · ${template.cardLabel}`;
          document.querySelector('#delete-template-error').textContent = '';
          document.querySelector('#autopay-status').textContent = '';
          templateDialog.showModal();
        });
        templateButtons.set(template.id, { toggle, remove });
        actions.append(toggle, remove);
        row.append(actions);
        list.append(row);
      }
      document.querySelector('#autopay-empty').hidden = templates.length > 0;
      message.textContent = '';
    } catch {
      message.textContent = 'Не удалось прочитать шаблоны. Прежние данные не перезаписаны.';
    }
  }

  // Удаляет шаблон или меняет его состояние, если сохранённая версия совпадает с выбранной.
  function changeTemplate(snapshot, remove, messageNode) {
    messageNode.textContent = '';
    document.querySelector('#autopay-status').textContent = '';
    try {
      const state = readAutopayState();
      // Находит актуальную версию выбранного шаблона.
      const latest = state.templates.find(template => template.id === snapshot.id);
      if (!latest || JSON.stringify(latest) !== JSON.stringify(snapshot)) {
        renderAutopay();
        messageNode.textContent = 'Шаблон изменён или удалён в другой вкладке. Отмените действие и выберите его заново.';
        return false;
      }
      const records = readExpenses();
      // Исключает выбранный шаблон из списка при удалении.
      const templates = remove ? state.templates.filter(template => template.id !== snapshot.id)
        // Меняет состояние только у выбранного шаблона при паузе или возобновлении.
        : state.templates.map(template => template.id === snapshot.id ? { ...template, active: !template.active } : template);
      if (!persist(records, messageNode, templates)) {
        messageNode.textContent = 'Не удалось сохранить шаблон. Проверьте доступность и свободное место в хранилище браузера.';
        return false;
      }
      render();
      if (editing?.templateId === snapshot.id) {
        error.textContent = 'Шаблон изменён. Нажмите «Отмена» и откройте трату заново.';
      }
      return true;
    } catch {
      messageNode.textContent = 'Не удалось прочитать сохранённые данные. Прежние данные не перезаписаны.';
      return false;
    }
  }

  // Закрывает окно подтверждения удаления шаблона по кнопке отмены.
  document.querySelector('#cancel-delete-template').addEventListener('click', () => templateDialog.close());
  // Сбрасывает выбор шаблона и возвращает фокус после закрытия окна.
  templateDialog.addEventListener('close', () => {
    const opener = templateButtons.get(deletingTemplate?.id)?.remove;
    deletingTemplate = null;
    if (opener) opener.focus();
    else document.querySelector('#autopay-heading').focus();
  });
  // При подтверждении получает блокировку хранилища.
  // Под блокировкой удаляет выбранный шаблон и закрывает окно.
  document.querySelector('#confirm-delete-template').addEventListener('click', () => withStorageLock(() => {
    if (!deletingTemplate || !changeTemplate(deletingTemplate, true, document.querySelector('#delete-template-error'))) return;
    document.querySelector('#autopay-status').textContent = 'Шаблон удалён. Траты сохранены в истории.';
    templateDialog.close();
  }));

  // Обновляет поля автосписания и убирает их ошибки при переключении.
  autopayEnabled.addEventListener('change', () => { updateAutopayFields(); clearAutopayErrors(); });
  updateAutopayFields();

  // Читает и проверяет список сохранённых карт.
  function readCards() {
    const saved = JSON.parse(localStorage.getItem(CARDS_KEY) || '[]');
    // Проверяет обязательные поля каждой карты.
    if (!Array.isArray(saved) || !saved.every(card => card &&
      typeof card.id === 'string' && card.id.length > 0 &&
      typeof card.name === 'string' && card.name.trim().length > 0 &&
      typeof card.lastFour === 'string' && /^[0-9]{4}$/.test(card.lastFour)) ||
      // Собирает идентификаторы карт для проверки уникальности.
      new Set(saved.map(card => card.id)).size !== saved.length) {
      throw new Error('Invalid saved cards');
    }
    // Подготавливает данные карт и убирает лишние пробелы в названиях.
    return saved.map(card => ({ id: card.id, name: card.name.trim(), lastFour: card.lastFour }));
  }

  // Обновляет список карт и варианты выбора для автосписаний.
  function renderCards(cards) {
    document.getElementById('cards-summary').textContent = 'Карт: ' + cards.length;
    const list = document.querySelector('#cards-list');
    list.replaceChildren();
    for (const card of cards) list.append(element('li', '', `${card.name} •• ${card.lastFour}`));
    document.querySelector('#cards-empty').hidden = cards.length > 0;
    const selected = autopayCard.value;
    const placeholder = element('option', '', 'Выберите карту');
    placeholder.value = '';
    autopayCard.replaceChildren(placeholder);
    for (const card of cards) {
      const option = element('option', '', `${card.name} •• ${card.lastFour}`);
      option.value = card.id;
      autopayCard.append(option);
    }
    // Проверяет, есть ли ранее выбранная карта в обновлённом списке.
    autopayCard.value = cards.some(card => card.id === selected) ? selected : '';
    document.querySelector('#autopay-card-hint').textContent = cards.length ? '' : 'Сначала сохраните карту в блоке «Карты».';
  }

  // Перечитывает карты и обновляет их отображение.
  function refreshCards() {
    try {
      renderCards(readCards());
      cardsError.textContent = '';
    } catch {
      cardsError.textContent = 'Не удалось прочитать сохранённые карты. Прежние данные не перезаписаны.';
    }
  }

  // Проверяет форму карты и сохраняет корректные данные.
  cardForm.addEventListener('submit', event => {
    event.preventDefault();
    cardsError.textContent = '';
    cardsStatus.textContent = '';
    const name = cardName.value.trim();
    const lastFour = cardDigits.value;
    const nameValid = name.length > 0;
    const digitsValid = /^[0-9]{4}$/.test(lastFour);
    document.querySelector('#card-name-error').textContent = nameValid ? '' : 'Введите название карты.';
    document.querySelector('#card-digits-error').textContent = digitsValid ? '' : 'Введите ровно 4 цифры.';
    cardName.setAttribute('aria-invalid', String(!nameValid));
    cardDigits.setAttribute('aria-invalid', String(!digitsValid));
    if (!nameValid || !digitsValid) {
      (nameValid ? cardDigits : cardName).focus();
      return;
    }
    let cards;
    try {
      cards = readCards();
    } catch {
      cardsError.textContent = 'Не удалось прочитать сохранённые карты. Прежние данные не перезаписаны.';
      return;
    }
    let id;
    do {
      id = globalThis.crypto?.randomUUID?.() || `card:${Date.now()}:${Math.random()}`;
    // Проверяет, занят ли новый идентификатор другой картой.
    } while (cards.some(card => card.id === id));
    const updated = [...cards, { id, name, lastFour }];
    try {
      localStorage.setItem(CARDS_KEY, JSON.stringify(updated));
    } catch {
      cardsError.textContent = 'Не удалось сохранить карту. Проверьте доступность и свободное место в хранилище браузера.';
      return;
    }
    renderCards(updated);
    cardForm.reset();
    cardsStatus.textContent = `Карта сохранена: ${name} •• ${lastFour}`;
    cardName.focus();
  });
  refreshCards();
  // Обновляет карты при изменении их списка в другой вкладке.
  window.addEventListener('storage', event => {
    if (event.key === CARDS_KEY || event.key === null) refreshCards();
  });

  // Показывает суммы и доли расходов по категориям за выбранный период.
  function renderCategoryTotals(visible, periodLabel) {
    // Задаёт нулевую сумму расходов для каждой категории.
    const sums = Object.fromEntries(Object.keys(categories).map(category => [category, 0n]));
    for (const item of visible) sums[item.category] += BigInt(item.cents);
    // Складывает суммы расходов по всем категориям.
    const total = Object.values(sums).reduce((sum, cents) => sum + cents, 0n);
    const amount = formatCents(total);
    const totalNode = document.querySelector('#category-total');
    totalNode.textContent = amount;
    totalNode.setAttribute('data-long', String(amount.length > 16));
    document.querySelector('#category-period').textContent = periodLabel;
    document.querySelector('#category-empty').hidden = total !== 0n;
    document.querySelector('#category-chart-svg').setAttribute('aria-label', `Расходы по категориям. ${periodLabel}. Всего ${amount}. Подробные суммы и доли — в списке.`);
    const list = document.querySelector('#category-totals');
    const segments = document.querySelector('#category-segments');
    list.replaceChildren();
    segments.replaceChildren();
    let offset = 0;
    for (const [category, [, color]] of Object.entries(categories)) {
      const cents = sums[category];
      const colorToken = `var(--color-category-${color})`;
      // Round labels in tenths of a percent; segment geometry uses unrounded ratios.
      const tenths = total ? (cents * 1000n + total / 2n) / total : 0n;
      const percent = `${tenths / 10n},${tenths % 10n}%`;
      const row = element('li', 'flex min-h-7 items-center justify-between gap-2 border-b border-outline-variant last:border-b-0');
      const name = element('span', 'flex min-w-0 items-center gap-2 wrap-anywhere text-body');
      const marker = element('span', 'inline-block size-2.5 shrink-0 rounded-full');
      marker.style.backgroundColor = colorToken;
      marker.setAttribute('aria-hidden', 'true');
      name.append(marker, element('span', '', category));
      const values = element('div', 'flex min-w-0 max-w-[65%] flex-wrap items-baseline justify-end gap-x-2 wrap-anywhere text-right tabular-nums');
      values.append(element('span', 'min-w-0 text-body font-bold', formatCents(cents)), element('span', 'text-label text-on-surface-variant', percent));
      row.append(name, values);
      list.append(row);
      if (!cents) continue;
      const share = Number(cents) / Number(total) * 100;
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      const attributes = { cx: 120, cy: 120, r: 96, fill: 'none', stroke: colorToken, 'stroke-width': 24, pathLength: 100,
        'stroke-dasharray': `${share} ${100 - share}`, 'stroke-dashoffset': -offset };
      for (const [key, value] of Object.entries(attributes)) circle.setAttribute(key, String(value));
      segments.append(circle);
      offset += share;
    }
  }

  // Обновляет сводку, диаграмму и историю трат.
  function render() {
    renderAutopay();
    const currentMonth = localDate().slice(0, 7);
    // Отбирает траты текущего месяца.
    const monthly = expenses.filter(item => item.date.startsWith(currentMonth));
    document.getElementById('history-summary').textContent = 'Трат за месяц: ' + monthly.length;
    document.getElementById('expense-summary').textContent = monthly.length
      ? 'Последняя: ' + formatCents(BigInt(monthly[0].cents))
      : 'Трат пока нет';
    renderBudgetCategories(monthly);
    // Складывает суммы трат текущего месяца в тиынах.
    const total = monthly.reduce((sum, item) => sum + BigInt(item.cents), 0n);
    const totalWhole = new Intl.NumberFormat('ru-RU').format(total / 100n);
    const fraction = Number(total % 100n);
    document.querySelector('#month-total').textContent = `${totalWhole}${fraction ? ',' + String(fraction).padStart(2, '0') : ''} ₸`;
    document.querySelector('#current-month').textContent = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(new Date());
    document.querySelector('#budget-month').textContent = document.querySelector('#current-month').textContent;
    document.querySelector('#month-count').textContent = monthly.length ? `Записей за месяц: ${monthly.length}` : 'Пока без трат';
    const today = localDate();
    const start = new Date(`${today}T12:00:00`);
    start.setDate(start.getDate() - Math.max(0, periodDays - 1));
    const startDate = localDate(start);
    // Отбирает траты, даты которых входят в выбранный период.
    const visible = periodDays ? expenses.filter(item => item.date >= startDate && item.date <= today) : expenses;
    renderCategoryTotals(visible, periodDays ? `С ${startDate.split('-').reverse().join('.')} по ${today.split('-').reverse().join('.')}` : 'Всё время');
    document.querySelector('#expense-count').textContent = periodDays ? `${visible.length} из ${expenses.length}` : expenses.length;
    document.querySelector('#period-hint').textContent = periodDays
      ? `С ${startDate.split('-').reverse().join('.')} по ${today.split('-').reverse().join('.')}. Итог сверху — за текущий месяц.`
      : 'Все траты. Итог сверху — за текущий месяц.';
    const list = document.querySelector('#expense-list');
    list.replaceChildren();
    if (!visible.length) {
      const empty = element('div', 'px-4 py-8 text-center');
      const icon = element('div', 'mx-auto mb-4 grid size-11 place-items-center rounded-md bg-primary-container text-headline text-on-primary-container', '↗');
      icon.setAttribute('aria-hidden', 'true');
      empty.append(icon, element('h3', 'm-0 mb-2 text-body font-bold', expenses.length ? 'За этот период трат нет' : 'Здесь начнётся ваша история'), element('p', 'm-0 text-label text-on-surface-variant', expenses.length ? 'Выберите другой период или всё время.' : 'Добавьте первую трату — она появится в этом списке.'));
      list.append(empty);
      return;
    }
    const fragment = document.createDocumentFragment();
    // Сортирует траты по дате и времени создания, от новых к старым.
    // Создаёт строку истории для каждой отсортированной траты.
    [...visible].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).forEach(item => {
      const row = element('article', 'flex flex-wrap items-center gap-2 border-b border-outline-variant p-4 last:border-b-0 sm:gap-4 sm:px-6');
      const [symbol, color] = categories[item.category];
      const icon = element('span', 'grid size-10 shrink-0 place-items-center rounded-md bg-surface-container text-title font-bold', symbol);
      icon.style.color = `var(--color-category-${color})`;
      icon.setAttribute('aria-hidden', 'true');
      const info = element('div', 'min-w-0 flex-1');
      info.append(element('div', 'wrap-anywhere text-body font-bold', item.category));
      const detailClass = 'mt-2 wrap-anywhere text-label whitespace-pre-wrap text-on-surface-variant';
      if (item.comment) info.append(element('div', detailClass, item.comment));
      if (item.automatic) info.append(element('div', detailClass, 'Автосписание'));
      if (item.cardLabel) info.append(element('div', detailClass, item.cardLabel));
      const meta = element('div', 'w-full shrink-0 text-right sm:w-auto sm:max-w-[50%]');
      const date = element('time', 'mt-2 block text-label text-on-surface-variant', dateFormatter.format(new Date(`${item.date}T12:00:00`)));
      date.dateTime = item.date;
      meta.append(element('div', 'wrap-anywhere text-body font-extrabold tabular-nums', `${money.format(item.cents / 100)} ₸`), date);
      row.append(icon, info, meta);
      const actions = element('div', 'grid w-full grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end');
      const editButton = element('button', secondaryAction, 'Изменить');
      const deleteButton = element('button', deleteAction, 'Удалить');
      editButton.type = deleteButton.type = 'button';
      // Открывает форму редактирования выбранной траты.
      editButton.addEventListener('click', () => beginEdit(item));
      // Открывает подтверждение удаления выбранной траты.
      deleteButton.addEventListener('click', () => beginDelete(item, deleteButton));
      actions.append(editButton, deleteButton);
      row.append(actions);
      fragment.append(row);
    });
    list.append(fragment);
  }

  try {
    expenses = readExpenses();
  } catch {
    storageReadable = false;
    error.textContent = 'Не удалось прочитать сохранённые траты. Проверьте настройки хранилища браузера.';
  }
  dateInput.value = localDate();
  initBudgetLimits();
  render();

  // Добавляет наступившие автосписания текущего месяца и отмечает их в шаблонах.
  function addDueExpenses() {
    // Without a cross-tab lock, automatic writes cannot safely be deduplicated.
    if (globalThis.navigator && !navigator.locks) {
      error.textContent = 'Для автосписаний откройте страницу в актуальном Chrome или Edge с доступом к хранилищу.';
      return;
    }
    try {
      const state = readAutopayState();
      const latest = readExpenses();
      const today = localDate();
      const month = today.slice(0, 7);
      const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
      const added = [];
      // Обрабатывает автосписание по одному шаблону и отмечает учтённый месяц.
      const templates = state.templates.map(template => {
        const date = `${month}-${String(Math.min(template.day, lastDay)).padStart(2, '0')}`;
        if (!template.active || month < template.startMonth || date > today || template.accountedMonths.includes(month)) return template;
        const id = `autopay:${template.id}:${month}`;
        // Проверяет, есть ли уже автосписание по этому шаблону за текущий месяц.
        if (!latest.some(item => item.id === id || (item.templateId === template.id && item.autopayMonth === month))) {
          added.push({ id, cents: template.cents, category: template.category, comment: template.comment,
            date, createdAt: Date.now(), templateId: template.id, cardId: template.cardId,
            cardLabel: template.cardLabel, autopayMonth: month, automatic: true });
        }
        return { ...template, accountedMonths: [...template.accountedMonths, month] };
      });
      // Проверяет, изменился ли хотя бы один шаблон после учёта автосписаний.
      if (templates.some((template, index) => template !== state.templates[index])) {
        // persist commits the records and the accounted months in one write.
        if (!persist([...added, ...latest], error, templates)) return;
      } else {
        expenses = latest;
        storageReadable = true;
      }
      render();
    } catch {
      error.textContent = 'Не удалось добавить автосписания. Прежние данные сохранены. Проверьте хранилище и обновите страницу.';
    }
  }
  withStorageLock(addDueExpenses);

  // Перехватывает отправку формы траты и запрашивает блокировку хранилища.
  form.addEventListener('submit', event => {
    event.preventDefault();
    // Под блокировкой проверяет и сохраняет трату и её шаблон автосписания.
    withStorageLock(() => {
    clearExpenseError();
    clearAutopayErrors();
    if (!storageReadable) {
      error.textContent = 'Не удалось прочитать сохранённые траты. Проверьте хранилище и обновите страницу: прежние данные не перезаписаны.';
      return;
    }
    const raw = amountInput.value.trim().replace(/[ \u00a0\u202f]/g, '').replace(',', '.');
    const [whole, fraction = ''] = raw.split('.');
    const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    if (!/^\d+(\.\d{1,2})?$/.test(raw) || !Number.isSafeInteger(cents) || cents <= 0 || cents > 999999999999) {
      document.querySelector('#amount-feedback').append(error);
      error.textContent = 'Введите сумму от 0,01 до 9 999 999 999,99, не более двух знаков после запятой.';
      amountInput.setAttribute('aria-invalid', 'true');
      amountInput.focus();
      return;
    }
    if (autopayEnabled.checked && cents % 100 !== 0) {
      document.querySelector('#amount-feedback').append(error);
      error.textContent = 'Для автосписания введите сумму в целых тенге.';
      amountInput.setAttribute('aria-invalid', 'true');
      amountInput.focus();
      return;
    }
    if (!validDate(dateInput.value)) {
      error.textContent = 'Укажите корректную дату.';
      dateInput.setAttribute('aria-invalid', 'true');
      dateInput.focus();
      return;
    }
    const expense = { ...(editing || {}), cents, category: form.elements.category.value, date: dateInput.value, comment: form.elements.comment.value.trim(), createdAt: editing ? editing.createdAt : Date.now() };
    if (!validExpense(expense)) {
      error.textContent = 'Выберите категорию и укажите комментарий не длиннее 250 символов.';
      return;
    }
    const latest = latestRecords(editing, error);
    if (!latest) return;
    const wasEditing = Boolean(editing);
    if (!wasEditing) expense.id = globalThis.crypto?.randomUUID?.() || `new:${Date.now()}:${Math.random()}`;
    let templates = null;
    try {
      const savedTemplates = readAutopayState().templates;
      // Находит сохранённый шаблон, связанный с тратой.
      const template = savedTemplates.find(template => template.id === expense.templateId);
      if (wasEditing && (template ? JSON.stringify(template) : null) !== editingTemplate) {
        error.textContent = 'Шаблон изменён в другой вкладке. Нажмите «Отмена» и откройте трату заново.';
        return;
      }
      if (autopayEnabled.checked) {
        const day = Number(autopayDay.value);
        const dayValid = /^[0-9]{1,2}$/.test(autopayDay.value) && day >= 1 && day <= 31;
        let cards;
        try { cards = readCards(); } catch {
          error.textContent = 'Не удалось прочитать карты. Проверьте хранилище браузера.';
          return;
        }
        // Находит карту, выбранную в форме автосписания.
        const card = cards.find(card => card.id === autopayCard.value);
        document.querySelector('#autopay-day-error').textContent = dayValid ? '' : 'Введите целый день от 1 до 31.';
        document.querySelector('#autopay-card-error').textContent = card ? '' : 'Выберите сохранённую карту.';
        autopayDay.setAttribute('aria-invalid', String(!dayValid));
        autopayCard.setAttribute('aria-invalid', String(!card));
        if (!dayValid || !card) {
          (dayValid ? autopayCard : autopayDay).focus();
          return;
        }
        const month = expense.date.slice(0, 7);
        const currentMonth = localDate().slice(0, 7);
        const startMonth = template?.startMonth || (month > currentMonth ? month : currentMonth);
        const id = template?.id || globalThis.crypto?.randomUUID?.() || `template:${Date.now()}:${Math.random()}`;
        const next = { id, cents, category: expense.category, comment: expense.comment, day, cardId: card.id,
          cardLabel: `${card.name} •• ${card.lastFour}`, active: true, startMonth,
          accountedMonths: template ? [...template.accountedMonths] : (month === startMonth ? [month] : []) };
        expense.templateId = id;
        expense.cardId = card.id;
        expense.cardLabel = next.cardLabel;
        if (!template && month === startMonth) expense.autopayMonth = month;
        // Заменяет предыдущую версию редактируемого шаблона.
        templates = template ? savedTemplates.map(item => item.id === id ? next : item) : [...savedTemplates, next];
      } else if (template) {
        // Ставит связанный шаблон на паузу, когда автосписание выключено.
        templates = savedTemplates.map(item => item.id === template.id ? { ...item, active: false } : item);
      }
    } catch {
      error.textContent = 'Не удалось прочитать шаблоны. Прежние данные не перезаписаны.';
      return;
    }
    // Заменяет прежнюю версию траты при редактировании.
    const updated = wasEditing ? latest.map(item => item.id === editing.id ? expense : item) : [expense, ...latest];
    if (!persist(updated, error, templates)) return;
    resetEditor();
    render();
    document.querySelector('#status').textContent = wasEditing ? 'Трата изменена' : `Трата добавлена: ${money.format(cents / 100)} ₸, ${expense.category}.`;
    amountInput.focus();
    });
  });

  // Отменяет редактирование и возвращает фокус в поле суммы.
  document.querySelector('#cancel-edit').addEventListener('click', () => { resetEditor(); amountInput.focus(); });
  // Закрывает окно удаления траты по кнопке отмены.
  document.querySelector('#cancel-delete').addEventListener('click', () => deleteDialog.close());
  // Сбрасывает выбор траты и возвращает фокус после закрытия окна.
  deleteDialog.addEventListener('close', () => {
    deleting = null;
    if (deleteOpener?.isConnected) deleteOpener.focus();
    else document.querySelector('#expenses-heading').focus();
    deleteOpener = null;
  });
  // При подтверждении получает блокировку хранилища.
  // Под блокировкой удаляет выбранную трату, обновляет историю и закрывает окно.
  document.querySelector('#confirm-delete').addEventListener('click', () => withStorageLock(() => {
    if (!deleting) return;
    const messageNode = document.querySelector('#delete-error');
    messageNode.textContent = '';
    const latest = latestRecords(deleting, messageNode);
    // Оставляет в списке все траты, кроме выбранной для удаления.
    if (!latest || !persist(latest.filter(item => item.id !== deleting.id), messageNode)) return;
    if (editing?.id === deleting.id) resetEditor();
    render();
    document.querySelector('#status').textContent = 'Трата удалена';
    deleteDialog.close();
  }));

  // Меняет период истории трат по выбранной кнопке.
  document.querySelector('#period-buttons').addEventListener('click', event => {
    const button = event.target.closest('button[data-days]');
    if (!button || !event.currentTarget.contains(button)) return;
    const days = Number(button.dataset.days);
    if (![0, 1, 7, 14, 30].includes(days)) return;
    periodDays = days;
    for (const item of event.currentTarget.querySelectorAll('button')) {
      item.setAttribute('aria-pressed', String(item === button));
    }
    render();
  });

  // Обновляет лимиты и траты после изменений в хранилище другой вкладки.
  window.addEventListener('storage', event => {
    if (event.key === BUDGET_KEY || event.key === null) {
      refreshBudgetLimits();
      render();
    }
    if (event.key !== STORAGE_KEY && event.key !== AUTOPAY_KEY && event.key !== null) return;
    try {
      const updated = readExpenses();
      expenses = updated;
      storageReadable = true;
      render();
      // Находит актуальную версию редактируемой траты по идентификатору.
      if (editing && !sameRecord(editing, updated.find(item => item.id === editing.id))) {
        error.textContent = 'Трата изменена или удалена в другой вкладке. Нажмите «Отмена» и откройте актуальную запись заново.';
      }
    } catch { /* Keep the last valid state if another tab writes invalid data. */ }
  });
  // Обновляет лимиты и сводку при возвращении на вкладку.
  window.addEventListener('focus', () => {
    refreshBudgetLimits();
    render();
  });

  const widgets = document.getElementById('widgets');
  const widgetGrid = document.getElementById('widget-grid');

  // Показывает выбранный раздел и оставляет в панели кнопки остальных разделов.
  function showWidget(headingId) {
    const compact = headingId !== 'month-heading';
    widgets.toggleAttribute('data-compact', compact);
    widgetGrid.toggleAttribute('data-compact', compact);
    for (const section of widgets.querySelectorAll(':scope > section')) {
      section.hidden = section.getAttribute('aria-labelledby') !== headingId;
    }
    for (const button of widgetGrid.children) {
      button.hidden = button.getAttribute('aria-controls') === headingId;
    }
    const heading = document.getElementById(headingId);
    heading.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Обрабатывает нажатие в любой части плитки.
  widgetGrid.addEventListener('click', (event) => {
    const tile = event.target.closest('button');
    if (tile) showWidget(tile.getAttribute('aria-controls'));
  });
})();
