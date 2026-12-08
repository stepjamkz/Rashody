const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(`${__dirname}/app.js`, 'utf8');

function setup(saved = [], clock = Date, extraStorage = {}, options = {}) {
  class Element {
    constructor() { this.children = []; this.value = ''; this.textContent = ''; this.listeners = {}; this.style = {}; this.attributes = {}; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(key, value) { this.attributes[key] = value; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    focus() { this.focused = true; }
    showModal() { this.open = true; }
    close() { this.open = false; this.listeners.close?.(); }
  }
  const nodes = {};
  const get = id => nodes[id] ||= new Element();
  const form = get('#expense-form');
  form.elements = { category: { value: 'Еда' }, comment: { value: '' } };
  form.reset = () => { get('#amount').value = ''; form.elements.comment.value = ''; form.elements.category.value = 'Еда'; get('#autopay-enabled').checked = false; };
  get('#card-form').reset = () => { get('#card-name').value = ''; get('#card-last-four').value = ''; };
  let stored = JSON.stringify(saved);
  const storage = { ...extraStorage };
  let failSave = false;
  let failKey = options.failKey ?? null;
  const windowListeners = {};
  vm.runInNewContext(source, {
    document: { querySelector: get, createElement: () => new Element(), createElementNS: () => new Element(), createDocumentFragment: () => new Element() },
    localStorage: { getItem: key => key === 'rashody.expenses.v1' ? stored : storage[key] ?? null,
      setItem: (key, value) => { if (failSave || key === failKey) throw Error('Full'); if (key === 'rashody.expenses.v1') stored = value; else storage[key] = value; } },
    window: { addEventListener(name, callback) { windowListeners[name] = callback; } }, Intl, Date: clock,
  });
  return {
    get, read: () => JSON.parse(stored), failSave: () => { failSave = true; },
    state: () => JSON.parse(storage['rashody.autopay.v1'] || '{"templates":[]}'),
    storage: () => ({ ...storage }),
    failKey: key => { failKey = key; },
    autopay(day, card = 'card-1') { get('#autopay-enabled').checked = true; get('#autopay-enabled').listeners.change(); get('#autopay-day').value = String(day); get('#autopay-card').value = card; },
    storageEvent(saved, key = 'rashody.expenses.v1') { if (key === 'rashody.expenses.v1' || key === null) stored = JSON.stringify(saved); else storage[key] = JSON.stringify(saved); windowListeners.storage({ key }); },
    focus() { windowListeners.focus(); },
    rows() { return get('#expense-list').children[0].children; },
    edit(index = 0) { this.rows()[index].children[3].children[0].listeners.click(); },
    remove(index = 0) { this.rows()[index].children[3].children[1].listeners.click(); },
    click(id) { get(id).listeners.click(); },
    external(saved) { stored = JSON.stringify(saved); },
    period(days) {
      const buttons = [0, 1, 7, 14, 30].map(value => ({ dataset: { days: String(value) }, setAttribute() {} }));
      const selected = buttons.find(button => Number(button.dataset.days) === days);
      get('#period-buttons').listeners.click({ target: { closest: () => selected }, currentTarget: { contains: () => true, querySelectorAll: () => buttons } });
    },
    submit(amount, date = get('#date').value, category = 'Еда', comment = '') {
      get('#amount').value = amount;
      get('#date').value = date;
      form.elements.category.value = category;
      form.elements.comment.value = comment;
      form.listeners.submit({ preventDefault() {} });
    },
  };
}

function budgetRow(app, index) {
  const row = app.get('#budget-limits').children[index];
  return {
    input: row.children[1].children[1],
    error: row.children[1].children[2],
    status: row.children[3],
    spent: row.children[4].children[0].children[1],
    remaining: row.children[4].children[1].children[1],
    warning: row.children[5],
    save(value) { this.input.value = value; row.listeners.submit({ preventDefault() {} }); },
  };
}

test('monthly budget follows saved limits and all specification totals', () => {
  const app = setup();
  const total = () => app.get('#budget-total').textContent;
  const remaining = () => app.get('#budget-remaining').textContent;
  const warning = () => app.get('#budget-warning').textContent;
  assert.equal(total(), '190 000 ₸');
  assert.equal(remaining(), '190 000 ₸');
  assert.equal(app.get('#budget-spent').textContent, '0 ₸');
  budgetRow(app, 0).save('90000');
  assert.equal(total(), '200 000 ₸');
  budgetRow(app, 0).save('85000');
  assert.equal(total(), '195 000 ₸');
  assert.deepEqual([1, 2, 3].map(i => budgetRow(app, i).input.value), ['30 000', '60 000', '20 000']);
  [10000, 5000, 15000, 0].forEach((value, i) => budgetRow(app, i).save(String(value)));
  assert.equal(total(), '30 000 ₸');
  app.submit('5000');
  app.submit('2500', undefined, 'Транспорт');
  app.submit('12000', undefined, 'Дом');
  assert.equal(app.get('#month-total').textContent.replace(/\u00a0/g, ' '), '19 500 ₸');
  assert.equal(app.get('#budget-spent').textContent, '19 500 ₸');
  assert.equal(remaining(), '10 500 ₸');
  app.submit('6000');
  assert.equal(app.get('#budget-spent').textContent, '25 500 ₸');
  assert.equal(remaining(), '4 500 ₸');
  assert.equal(warning(), '');
  assert.equal(budgetRow(app, 0).warning.textContent, 'Перерасход: 1 000 ₸');
  app.submit('5000', undefined, 'Дом');
  assert.equal(app.get('#budget-spent').textContent, '30 500 ₸');
  assert.equal(remaining(), '−500 ₸');
  assert.equal(warning(), 'Перерасход: 500 ₸');
  for (const days of [0, 1, 7, 14, 30]) {
    app.period(days);
    assert.equal(remaining(), '−500 ₸');
  }
  const restored = setup(app.read(), Date, app.storage());
  assert.equal(restored.get('#budget-remaining').textContent, '−500 ₸');
  budgetRow(app, 0).save('10500');
  assert.equal(remaining(), '0 ₸');
  assert.equal(warning(), 'Лимит исчерпан');
  budgetRow(app, 0).input.value = '12000';
  app.period(0);
  assert.equal(total(), '30 500 ₸');
  budgetRow(app, 0).save('-1');
  assert.equal(total(), '30 500 ₸');
  app.failKey('rashody.budgets.v1');
  budgetRow(app, 0).save('12000');
  assert.equal(total(), '30 500 ₸');
});

test('monthly budget sums rounded category amounts, supports zero and large limits', () => {
  const app = setup();
  [0, 1, 2, 3].forEach(i => budgetRow(app, i).save('0'));
  assert.equal(app.get('#budget-total').textContent, '0 ₸');
  assert.equal(app.get('#budget-remaining').textContent, '0 ₸');
  assert.equal(app.get('#budget-warning').textContent, 'Лимит исчерпан');
  app.submit('0,25');
  app.submit('0,25');
  app.submit('0,49', undefined, 'Дом');
  app.submit('999', '2020-01-01');
  assert.equal(app.get('#budget-spent').textContent, '1 ₸');
  assert.equal(app.get('#budget-remaining').textContent, '−1 ₸');
  [0, 1, 2, 3].forEach(i => budgetRow(app, i).save('9 999 999 999'));
  assert.equal(app.get('#budget-total').textContent, '39 999 999 996 ₸');
  assert.equal(app.get('#budget-remaining').textContent, '39 999 999 995 ₸');
  assert.equal(app.get('#budget-warning').textContent, '');
  app.edit(1);
  app.submit('500', '2020-01-01');
  assert.equal(app.get('#budget-spent').textContent, '0 ₸');
});

test('category balances follow saved limits, overspending, zero and failed saves', () => {
  const app = setup();
  const food = budgetRow(app, 0);
  food.save('10 000');
  app.submit('5000');
  assert.equal(food.remaining.textContent, '5 000 ₸');
  app.submit('6000');
  assert.equal(food.spent.textContent, '11 000 ₸');
  assert.equal(food.remaining.textContent, '−1 000 ₸');
  assert.equal(food.warning.textContent, 'Перерасход: 1 000 ₸');
  food.input.value = '12000';
  app.period(1);
  assert.equal(food.remaining.textContent, '−1 000 ₸');
  food.save('11000');
  assert.equal(food.remaining.textContent, '0 ₸');
  assert.equal(food.warning.textContent, 'Лимит исчерпан');
  food.save('12000');
  assert.equal(food.remaining.textContent, '1 000 ₸');
  assert.equal(food.warning.textContent, '');
  food.save('-1');
  assert.equal(food.remaining.textContent, '1 000 ₸');
  app.failKey('rashody.budgets.v1');
  food.save('0');
  assert.equal(food.remaining.textContent, '1 000 ₸');
  app.failKey(null);
  const other = budgetRow(app, 3);
  other.save('0');
  assert.equal(other.warning.textContent, 'Лимит исчерпан');
  app.submit('500', undefined, 'Другое');
  assert.equal(other.remaining.textContent, '−500 ₸');
  assert.equal(other.warning.textContent, 'Перерасход: 500 ₸');
});

test('category budgets recalculate after editing category, month and amount or deleting', () => {
  const app = setup();
  const food = budgetRow(app, 0);
  const home = budgetRow(app, 2);
  app.submit('5000');
  app.submit('6000');
  app.edit();
  app.submit('6500', undefined, 'Дом');
  assert.equal(food.spent.textContent, '5 000 ₸');
  assert.equal(home.spent.textContent, '6 500 ₸');
  app.edit();
  app.submit('6500', '2020-01-01', 'Дом');
  assert.equal(home.spent.textContent, '0 ₸');
  app.remove(1);
  app.click('#confirm-delete');
  assert.equal(home.spent.textContent, '0 ₸');
  app.remove();
  app.click('#confirm-delete');
  assert.equal(food.spent.textContent, '0 ₸');
});

test('category budgets use calendar month, round summed cents and survive reload', () => {
  const clock = class extends Date { constructor(...args) { super(...(args.length ? args : ['2026-11-15T12:00:00'])); } };
  const app = setup([], clock);
  app.submit('5000', '2026-11-01');
  app.submit('2500', '2026-11-15', 'Транспорт');
  app.submit('12000', '2026-11-30', 'Дом');
  assert.equal(app.get('#month-total').textContent.replace(/\u00a0/g, ' '), '19 500 ₸');
  app.submit('0,25', '2026-11-30');
  app.submit('0,25', '2026-11-30');
  app.submit('900', '2025-11-15');
  app.submit('900', '2026-10-31');
  for (const view of [app, setup(app.read(), clock, app.storage())]) {
    for (const days of [0, 1, 7, 14, 30]) {
      view.period(days);
      assert.deepEqual([0, 1, 2, 3].map(i => budgetRow(view, i).spent.textContent), ['5 001 ₸', '2 500 ₸', '12 000 ₸', '0 ₸']);
    }
  }
});

test('budget defaults, individual changes and zero survive reload and a new month', () => {
  const app = setup();
  assert.deepEqual([0, 1, 2, 3].map(i => budgetRow(app, i).input.value), ['80 000', '30 000', '60 000', '20 000']);
  budgetRow(app, 0).save('90 000');
  budgetRow(app, 3).save('0');
  const settings = app.storage();
  const nextMonth = class extends Date { constructor(...args) { super(...(args.length ? args : ['2027-01-01T12:00:00'])); } };
  for (const restored of [setup([], Date, settings), setup([], nextMonth, settings)]) {
    assert.deepEqual([0, 1, 2, 3].map(i => budgetRow(restored, i).input.value), ['90 000', '30 000', '60 000', '0']);
  }
  assert.match(setup([], nextMonth, settings).get('#budget-month').textContent, /январь 2027/);
  assert.deepEqual(app.read(), []);
});

test('budget validation preserves saved limits and failed storage keeps input for retry', () => {
  const app = setup();
  const row = budgetRow(app, 0);
  row.save('85000');
  const before = app.storage();
  for (const value of ['', ' ', '-1', '12,5', '12.5', 'текст', '10000000000', 'NaN', 'Infinity', '1e3', '15 00']) {
    row.save(value);
    assert.ok(row.error.textContent);
    assert.deepEqual(app.storage(), before);
    assert.equal(row.input.attributes['aria-invalid'], 'true');
  }
  row.save('9 999 999 999');
  assert.equal(row.error.textContent, '');
  app.failKey('rashody.budgets.v1');
  row.save('15 000');
  assert.match(row.error.textContent, /Не удалось сохранить/);
  assert.equal(row.input.value, '15 000');
  assert.equal(budgetRow(setup([], Date, app.storage()), 0).input.value, '9 999 999 999');
  app.failKey(null);
  row.save('15 000');
  assert.equal(budgetRow(setup([], Date, app.storage()), 0).input.value, '15 000');
});

test('budget saves preserve newer limits in other categories and unreadable settings', () => {
  const app = setup();
  app.storageEvent({ 'Транспорт': 45000 }, 'rashody.budgets.v1');
  budgetRow(app, 0).save('90000');
  assert.equal(budgetRow(setup([], Date, app.storage()), 1).input.value, '45 000');
  const broken = setup([], Date, { 'rashody.budgets.v1': '{broken' });
  budgetRow(broken, 0).save('90000');
  assert.ok(broken.get('#budget-error').textContent);
  assert.match(budgetRow(broken, 0).error.textContent, /Не удалось сохранить/);
  assert.equal(broken.storage()['rashody.budgets.v1'], '{broken');
});

test('external budget changes refresh balances and clean fields while preserving unfinished and failed input', () => {
  const app = setup();
  app.submit('5000');
  const food = budgetRow(app, 0);
  const other = budgetRow(app, 3);
  other.input.value = '15000';
  app.storageEvent({ 'Еда': 4000, 'Другое': 0 }, 'rashody.budgets.v1');
  assert.equal(food.input.value, '4 000');
  assert.equal(food.remaining.textContent, '−1 000 ₸');
  assert.equal(food.warning.textContent, 'Перерасход: 1 000 ₸');
  assert.equal(other.input.value, '15000');
  assert.equal(other.warning.textContent, 'Лимит исчерпан');
  assert.equal(app.get('#budget-total').textContent, '94 000 ₸');
  app.storageEvent({ 'Еда': -1 }, 'rashody.budgets.v1');
  assert.ok(app.get('#budget-error').textContent);
  assert.equal(app.get('#budget-total').textContent, '94 000 ₸');
  app.storageEvent({}, 'rashody.budgets.v1');
  assert.equal(food.input.value, '80 000');
  assert.equal(app.get('#budget-error').textContent, '');
  app.failKey('rashody.budgets.v1');
  food.save('90000');
  app.storageEvent({ 'Еда': 70000 }, 'rashody.budgets.v1');
  app.focus();
  assert.equal(food.input.value, '90000');
  assert.match(food.error.textContent, /Не удалось сохранить/);
  assert.equal(food.remaining.textContent, '65 000 ₸');
  app.failKey(null);
  food.save(food.input.value);
  assert.equal(food.remaining.textContent, '85 000 ₸');
  assert.equal(budgetRow(setup(app.read(), Date, app.storage()), 0).input.value, '90 000');
});

test('budget focus rollover keeps custom limits and zero and counts only the new calendar month', () => {
  let today = '2026-12-31T12:00:00';
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [today])); }
  }
  const app = setup([], Clock);
  [10000, 5000, 15000, 0].forEach((value, i) => budgetRow(app, i).save(String(value)));
  app.submit('5000', '2026-12-31');
  app.submit('2000', '2027-01-31', 'Транспорт');
  app.submit('1000', '2026-01-01', 'Дом');
  const saved = app.read();
  assert.equal(app.get('#budget-spent').textContent, '5 000 ₸');
  today = '2027-01-01T12:00:00';
  app.focus();
  assert.match(app.get('#budget-month').textContent, /январь 2027/);
  assert.equal(app.get('#budget-total').textContent, '30 000 ₸');
  assert.equal(app.get('#budget-spent').textContent, '2 000 ₸');
  assert.equal(app.get('#budget-remaining').textContent, '28 000 ₸');
  assert.equal(budgetRow(app, 1).remaining.textContent, '3 000 ₸');
  assert.equal(budgetRow(app, 3).input.value, '0');
  app.period(1);
  assert.equal(app.get('#budget-spent').textContent, '2 000 ₸');
  assert.deepEqual(app.read(), saved);
  const restored = setup(saved, Clock, app.storage());
  assert.equal(restored.get('#budget-remaining').textContent, '28 000 ₸');
});

test('adds decimal amounts, persists comments as text, and totals the current month', () => {
  const app = setup();
  app.submit('10,25', undefined, 'Еда', '<img src=x onerror=alert(1)>');
  app.submit('0.10');
  assert.equal(app.read().length, 2);
  assert.equal(app.read()[1].cents, 1025);
  assert.equal(app.read()[1].comment, '<img src=x onerror=alert(1)>');
  assert.equal(app.get('#month-total').textContent, '10,35 ₸');
  assert.equal(setup(app.read()).get('#month-total').textContent, '10,35 ₸');
});

test('excludes other months and sorts expenses by date with newest first', () => {
  const app = setup();
  app.submit('100', '2020-01-01');
  app.submit('200', '2021-01-01');
  assert.equal(app.get('#month-total').textContent, '0 ₸');
  const rows = app.get('#expense-list').children[0].children;
  assert.equal(rows[0].children[2].children[1].dateTime, '2021-01-01');
  assert.equal(rows[1].children[2].children[1].dateTime, '2020-01-01');
});

test('rejects invalid amounts and dates without saving', () => {
  const app = setup();
  for (const amount of ['0', '-1', '1.234', 'NaN', '1e3', '10000000000']) app.submit(amount);
  app.submit('10', '2026-02-30');
  assert.equal(app.read().length, 0);
  assert.ok(app.get('#form-error').textContent);
});

test('keeps the form and list intact when saving fails', () => {
  const app = setup();
  app.failSave();
  app.submit('25');
  assert.equal(app.read().length, 0);
  assert.equal(app.get('#amount').value, '25');
  assert.match(app.get('#form-error').textContent, /Не удалось сохранить/);
});

test('matches specification examples and excludes the same month of a different year', () => {
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : ['2026-11-24T12:00:00'])); }
    static now() { return new Clock().getTime(); }
  }
  const app = setup([], Clock);
  app.submit('1250,50', '2026-11-24', 'Еда', 'Продукты');
  app.submit('300', '2026-11-23', 'Транспорт');
  app.submit('500', '2026-10-31', 'Дом');
  app.submit('900', '2025-11-24');
  assert.equal(app.get('#month-total').textContent.replace(/\s/g, ' '), '1 550,50 ₸');
  assert.equal(app.get('#month-count').textContent, 'Записей за месяц: 2');
  assert.equal(app.get('#expense-count').textContent, 4);
  app.submit('12.30'); app.submit('12,30');
  assert.equal(app.get('#month-total').textContent.replace(/\s/g, ' '), '1 575,10 ₸');
  assert.equal(app.get('#date').value, '2026-11-24');
});

test('matches AGENTS whole-tenge example and restores records', () => {
  const app = setup();
  for (const sum of ['5000', '2500', '12000']) app.submit(sum);
  assert.equal(app.get('#month-total').textContent.replace(/\s/g, ' '), '19 500 ₸');
  const restored = setup(app.read());
  assert.equal(restored.get('#month-total').textContent, app.get('#month-total').textContent);
  assert.equal(restored.get('#expense-count').textContent, 3);
});

test('sorts identical dates by creation time and renders comments literally', () => {
  const saved = [
    { cents: 100, category: 'Еда', date: '2026-11-24', comment: 'Раньше', createdAt: 1 },
    { cents: 200, category: 'Дом', date: '2026-11-24', comment: '<b>кофе</b>', createdAt: 2 },
  ];
  const app = setup(saved);
  const rows = app.get('#expense-list').children[0].children;
  assert.equal(rows[0].children[1].children[1].textContent, '<b>кофе</b>');
  assert.equal(rows[1].children[1].children[1].textContent, 'Раньше');
});

test('updates records from another tab and ignores invalid external data', () => {
  const app = setup();
  app.submit('10');
  const saved = app.read();
  app.storageEvent([...saved, { ...saved[0], id: 'other-tab-record', cents: 2000 }]);
  assert.equal(app.get('#month-total').textContent, '30 ₸');
  app.storageEvent([{ cents: -1 }]);
  assert.equal(app.get('#month-total').textContent, '30 ₸');
  app.storageEvent([], null);
  assert.equal(app.get('#month-total').textContent, '0 ₸');
});

test('rejects invalid category, oversized comment and blank amount with feedback', () => {
  const app = setup();
  app.submit('10', undefined, 'Нет');
  assert.ok(app.get('#form-error').textContent);
  app.submit('10', undefined, 'Еда', 'x'.repeat(251));
  assert.ok(app.get('#form-error').textContent);
  app.submit('');
  assert.ok(app.get('#form-error').textContent);
  assert.equal(app.read().length, 0);
});

test('preserves unreadable saved records instead of overwriting them', () => {
  const app = setup([{ legacy: true }]);
  app.submit('10');
  assert.deepEqual(app.read(), [{ legacy: true }]);
  assert.match(app.get('#form-error').textContent, /не перезаписаны/);
});

test('filters inclusive calendar periods and excludes future dates without changing monthly totals', () => {
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : ['2026-11-24T12:00:00'])); }
  }
  const dates = ['2026-11-25', '2026-11-24', '2026-11-23', '2026-11-18', '2026-11-17', '2026-11-11', '2026-11-10', '2026-10-26', '2026-10-25'];
  const saved = dates.map((date, index) => ({ cents: 100, category: 'Еда', date, comment: '', createdAt: index }));
  const app = setup(saved, Clock);
  const total = app.get('#month-total').textContent;
  const date = app.get('#date').value;
  for (const [days, count] of [[1, 1], [7, 3], [14, 5], [30, 7]]) {
    app.period(days);
    assert.equal(app.get('#expense-count').textContent, `${count} из 9`);
    assert.equal(app.get('#expense-list').children[0].children.length, count);
    assert.equal(app.get('#month-total').textContent, total);
    assert.equal(app.get('#date').value, date);
  }
  app.period(0);
  assert.equal(app.get('#expense-count').textContent, 9);
  assert.equal(app.get('#expense-list').children[0].children.length, 9);
});

test('recalculates the current month when the page regains focus', () => {
  let today = '2026-11-30T12:00:00';
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [today])); }
  }
  const app = setup([{ cents: 1000, category: 'Еда', date: '2026-11-30', comment: '', createdAt: 1 }], Clock);
  assert.equal(app.get('#month-total').textContent, '10 ₸');
  today = '2026-12-01T12:00:00';
  app.focus();
  assert.equal(app.get('#month-total').textContent, '0 ₸');
});

test('edits and deletes with totals 19500, 20000, 15000 and restores the result', () => {
  const app = setup();
  for (const amount of ['5000', '2500', '12000']) app.submit(amount);
  const target = app.read().find(item => item.cents === 250000);
  const index = app.rows().findIndex(row => row.children[2].children[0].textContent.replace(/\s/g, '') === '2500₸');
  app.edit(index);
  assert.equal(app.get('#form-heading').textContent, 'Изменить трату');
  assert.equal(app.get('#cancel-edit').hidden, false);
  app.submit('3000', target.date, 'Дом', 'Исправлено');
  assert.equal(app.read().length, 3);
  assert.equal(app.read().find(item => item.id === target.id).createdAt, target.createdAt);
  assert.equal(app.get('#month-total').textContent.replace(/\s/g, ' '), '20 000 ₸');
  assert.equal(app.get('#status').textContent, 'Трата изменена');
  const removeIndex = app.rows().findIndex(row => row.children[2].children[0].textContent.replace(/\s/g, '') === '5000₸');
  app.remove(removeIndex);
  assert.equal(app.get('#delete-dialog').open, true);
  assert.equal(app.read().length, 3);
  assert.match(app.get('#delete-details').textContent.replace(/\s/g, ''), /5000₸/);
  app.click('#confirm-delete');
  assert.equal(app.get('#delete-dialog').open, false);
  assert.equal(app.get('#status').textContent, 'Трата удалена');
  const restored = setup(app.read());
  assert.equal(restored.read().length, 2);
  assert.equal(restored.get('#month-total').textContent.replace(/\s/g, ' '), '15 000 ₸');
});

test('cancel editing, cancel deletion and closing the dialog preserve saved data', () => {
  const app = setup(); app.submit('10'); app.submit('20');
  const saved = app.read();
  app.edit(); app.get('#amount').value = '999';
  app.edit(1);
  assert.equal(app.get('#amount').value, '999');
  assert.match(app.get('#form-error').textContent, /Сначала сохраните/);
  app.click('#cancel-edit');
  assert.deepEqual(app.read(), saved);
  assert.equal(app.get('#cancel-edit').hidden, true);
  app.remove(); app.click('#cancel-delete');
  assert.deepEqual(app.read(), saved);
  app.remove(); app.get('#delete-dialog').close();
  assert.deepEqual(app.read(), saved);
});

test('identical legacy records remain independently editable and deletable', () => {
  const item = { cents: 1230, category: 'Еда', date: '2026-11-25', comment: '', createdAt: 1 };
  const app = setup([item, { ...item }]);
  app.edit(0); app.submit('15', item.date);
  assert.equal(app.read().length, 2);
  assert.equal(app.read()[0].cents, 1500);
  assert.equal(app.read()[1].cents, 1230);
  assert.notEqual(app.read()[0].id, app.read()[1].id);
  app.remove(1); app.click('#confirm-delete');
  assert.equal(app.read().length, 1);
  assert.equal(app.read()[0].cents, 1500);
});

test('invalid edit and storage failures preserve original records and entered values', () => {
  const app = setup(); app.submit('100');
  const saved = app.read(); app.edit();
  for (const amount of ['', '0', '-10', 'text']) app.submit(amount);
  app.submit('10', '');
  assert.deepEqual(app.read(), saved);
  app.failSave(); app.submit('200', saved[0].date, 'Дом', 'Правки');
  assert.deepEqual(app.read(), saved);
  assert.equal(app.get('#amount').value, '200');
  assert.equal(app.get('#expense-form').elements.comment.value, 'Правки');
  assert.equal(app.get('#month-total').textContent, '100 ₸');
  app.remove(); app.click('#confirm-delete');
  assert.deepEqual(app.read(), saved);
  assert.equal(app.get('#delete-dialog').open, true);
  assert.match(app.get('#delete-error').textContent, /Не удалось сохранить/);
});

test('date edits reapply filters and deletion shows empty states', () => {
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : ['2026-11-25T12:00:00'])); } }
  const app = setup([], Clock); app.submit('5000'); app.period(7);
  app.edit(); app.submit('5000', '2026-10-31');
  assert.equal(app.get('#expense-count').textContent, '0 из 1');
  assert.equal(app.get('#month-total').textContent, '0 ₸');
  assert.equal(app.get('#expense-list').children[0].children[1].textContent, 'За этот период трат нет');
  app.period(0); app.edit(); app.remove(); app.click('#confirm-delete');
  assert.equal(app.read().length, 0);
  assert.equal(app.get('#form-heading').textContent, 'Добавить трату');
  assert.equal(app.get('#expense-list').children[0].children[1].textContent, 'Здесь начнётся ваша история');
});

test('external changes and removals cannot be overwritten by stale edits or deletion', () => {
  for (const remove of [false, true]) {
    const app = setup(); app.submit('10'); app.edit();
    const latest = remove ? [] : [{ ...app.read()[0], cents: 2000 }];
    app.storageEvent(latest);
    assert.match(app.get('#form-error').textContent, /другой вкладке/);
    app.submit('99');
    assert.deepEqual(app.read(), latest);
  }
  const app = setup(); app.submit('10'); app.remove();
  const latest = [{ ...app.read()[0], comment: 'Из другой вкладки' }];
  app.external(latest); app.click('#confirm-delete');
  assert.deepEqual(app.read(), latest);
  assert.match(app.get('#delete-error').textContent, /другой вкладке/);
});

test('saving an edit preserves unrelated records added by another tab', () => {
  const app = setup(); app.submit('10'); app.edit();
  const saved = app.read();
  app.external([...saved, { ...saved[0], id: 'external', cents: 3000 }]);
  app.submit('20');
  assert.equal(app.read().length, 2);
  assert.equal(app.get('#month-total').textContent, '50 ₸');
});

function categoryRows(app) {
  return app.get('#category-totals').children.map(row => ({
    name: row.children[0].children[1].textContent,
    color: row.children[0].children[0].style.backgroundColor,
    amount: row.children[1].children[0].textContent.replace(/\s/g, ' '),
    percent: row.children[1].children[1].textContent,
  }));
}

test('category totals match 19500 example, fixed palette, and exact segment proportions', () => {
  const app = setup();
  app.submit('5000', undefined, 'Еда');
  app.submit('2500', undefined, 'Транспорт');
  app.submit('12000', undefined, 'Дом');
  assert.equal(app.get('#category-total').textContent.replace(/\s/g, ' '), '19 500 ₸');
  assert.deepEqual(categoryRows(app), [
    { name: 'Еда', color: 'var(--color-category-food)', amount: '5 000 ₸', percent: '25,6%' },
    { name: 'Транспорт', color: 'var(--color-category-transport)', amount: '2 500 ₸', percent: '12,8%' },
    { name: 'Дом', color: 'var(--color-category-home)', amount: '12 000 ₸', percent: '61,5%' },
    { name: 'Другое', color: 'var(--color-category-other)', amount: '0 ₸', percent: '0,0%' },
  ]);
  const segments = app.get('#category-segments').children;
  assert.equal(segments.length, 3);
  const shares = segments.map(segment => Number(segment.attributes['stroke-dasharray'].split(' ')[0]));
  assert.ok(Math.abs(shares.reduce((a, b) => a + b, 0) - 100) < 1e-10);
  assert.ok(Math.abs(shares[0] - 5000 / 19500 * 100) < 1e-10);
  assert.notEqual(shares[0], 25.6);
  assert.deepEqual(segments.map(segment => segment.attributes.stroke), categoryRows(app).slice(0, 3).map(row => row.color));
  assert.equal(app.get('#category-empty').hidden, true);
  assert.equal(setup(app.read()).get('#category-total').textContent, app.get('#category-total').textContent);
});

test('category totals use inclusive period boundaries, excluding future dates', () => {
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : ['2026-11-25T12:00:00'])); } }
  const app = setup([], Clock);
  app.submit('3000', '2026-11-25', 'Еда');
  app.submit('1000', '2026-11-19', 'Транспорт');
  app.submit('6000', '2026-11-18', 'Дом');
  const monthly = app.get('#month-total').textContent;
  app.period(7);
  assert.equal(app.get('#category-period').textContent, 'С 19.11.2026 по 25.11.2026');
  assert.equal(app.get('#category-total').textContent.replace(/\s/g, ' '), '4 000 ₸');
  assert.deepEqual(categoryRows(app).map(row => row.percent), ['75,0%', '25,0%', '0,0%', '0,0%']);
  app.period(14);
  assert.deepEqual(categoryRows(app).map(row => row.percent), ['30,0%', '10,0%', '60,0%', '0,0%']);
  assert.equal(app.get('#month-total').textContent, monthly);
  app.submit('500', '2026-11-26', 'Другое');
  assert.equal(categoryRows(app)[3].amount, '0 ₸');
  app.period(0);
  assert.equal(categoryRows(app)[3].amount, '500 ₸');
  for (const [days, expected] of [[1, 3000], [7, 4000], [14, 10000], [30, 10000]]) {
    app.period(days);
    assert.equal(app.get('#category-total').textContent.replace(/\s/g, ''), `${expected}₸`);
  }
});

test('empty categories, a full circle and rounding thirds are safe', () => {
  const app = setup();
  assert.equal(app.get('#category-empty').hidden, false);
  assert.equal(app.get('#category-total').textContent, '0 ₸');
  assert.equal(app.get('#category-segments').children.length, 0);
  assert.ok(categoryRows(app).every(row => row.amount === '0 ₸' && row.percent === '0,0%'));
  app.submit('2000', undefined, 'Другое');
  const circle = app.get('#category-segments').children[0];
  assert.equal(circle.attributes.stroke, 'var(--color-category-other)');
  assert.equal(circle.attributes['stroke-dasharray'], '100 0');
  assert.equal(categoryRows(app)[3].percent, '100,0%');
  const thirds = setup();
  for (const category of ['Еда', 'Транспорт', 'Дом']) thirds.submit('1000', undefined, category);
  assert.deepEqual(categoryRows(thirds).map(row => row.percent), ['33,3%', '33,3%', '33,3%', '0,0%']);
});

test('category totals update after edit, date change, deletion and external writes', () => {
  const app = setup(); app.submit('100', undefined, 'Транспорт');
  app.edit(); app.submit('150', undefined, 'Еда');
  assert.equal(categoryRows(app)[0].amount, '150 ₸');
  assert.equal(categoryRows(app)[1].amount, '0 ₸');
  app.period(7); app.edit(); app.submit('150', '2020-01-01', 'Еда');
  assert.equal(app.get('#category-total').textContent, '0 ₸');
  assert.equal(app.get('#category-empty').hidden, false);
  app.period(0); app.remove(); app.click('#confirm-delete');
  assert.equal(app.get('#category-total').textContent, '0 ₸');
  assert.equal(app.get('#category-segments').children.length, 0);
  app.storageEvent([{ cents: 125050, category: 'Дом', date: '2026-11-25', comment: '', createdAt: 1 }]);
  assert.equal(categoryRows(app)[2].amount, '1 250,50 ₸');
});

test('category calculations preserve cents and large totals beyond safe Number sums', () => {
  const saved = [1, 2].map(id => ({ id: String(id), cents: Number.MAX_SAFE_INTEGER, category: 'Дом', date: '2026-11-25', comment: '', createdAt: id }));
  const app = setup(saved);
  assert.equal(app.get('#category-total').textContent.replace(/\s/g, ' '), '180 143 985 094 819,82 ₸');
  assert.equal(app.get('#category-total').attributes['data-long'], 'true');
  assert.equal(categoryRows(app)[2].percent, '100,0%');
  assert.equal(app.get('#category-segments').children[0].attributes['stroke-dasharray'], '100 0');
  const decimals = setup(); decimals.submit('0,10'); decimals.submit('0,20');
  assert.equal(decimals.get('#category-total').textContent, '0,30 ₸');
});

test('failed writes do not change category totals', () => {
  const app = setup(); app.submit('100', undefined, 'Еда');
  const before = categoryRows(app);
  app.failSave(); app.edit(); app.submit('200', undefined, 'Дом');
  assert.deepEqual(categoryRows(app), before);
  app.remove(); app.click('#confirm-delete');
  assert.deepEqual(categoryRows(app), before);
  app.click('#cancel-delete'); app.click('#cancel-edit'); app.submit('300');
  assert.deepEqual(categoryRows(app), before);
});

const cardStorage = {
  'rashody.cards.v1': JSON.stringify([{ id: 'card-1', name: 'Kaspi Gold', lastFour: '0021' }]),
};

function fixedClock(date) {
  return class extends Date {
    constructor(...args) { super(...(args.length ? args : [`${date}T12:00:00`])); }
    static now() { return new this().getTime(); }
  };
}

function dueStorage(overrides = {}) {
  return { ...cardStorage, 'rashody.autopay.v1': JSON.stringify({ templates: [{
    id: 'due-1', cents: 1200000, category: 'Дом', comment: 'Аренда', day: 15,
    cardId: 'card-1', cardLabel: 'Kaspi Gold •• 0021', active: true,
    startMonth: '2026-01', accountedMonths: [], ...overrides,
  }] }) };
}

test('automatic entries respect due dates, month ends, leap years, year changes and skipped months', () => {
  for (const [today, day, expected] of [
    ['2026-06-14', 15, null], ['2026-06-15', 15, '2026-06-15'], ['2026-06-20', 15, '2026-06-15'],
    ['2026-04-30', 31, '2026-04-30'], ['2026-05-30', 31, null], ['2026-05-31', 31, '2026-05-31'],
    ['2027-02-28', 31, '2027-02-28'], ['2028-02-29', 31, '2028-02-29'],
    ['2027-01-20', 15, '2027-01-15'], ['2026-09-20', 15, '2026-09-15'],
  ]) {
    const app = setup([], fixedClock(today), dueStorage({ day }));
    assert.equal(app.read().length, expected ? 1 : 0, today);
    if (!expected) continue;
    const record = app.read()[0];
    assert.equal(record.date, expected);
    assert.equal(record.automatic, true);
    assert.equal(record.cardLabel, 'Kaspi Gold •• 0021');
    assert.equal(record.autopayMonth, today.slice(0, 7));
    assert.deepEqual(app.state().templates[0].accountedMonths, [today.slice(0, 7)]);
    assert.equal(app.state().templates[0].day, day);
    assert.equal(setup(app.read(), fixedClock(today), app.storage()).read().length, 1);
    assert.ok(app.rows()[0].children[1].children.some(node => node.textContent === 'Автосписание'));
  }
  assert.equal(setup([], fixedClock('2026-06-20'), dueStorage({ startMonth: '2026-07' })).read().length, 0);
});

test('pause defers automatic entry until reopening after resume; independent templates both run', () => {
  const app = setup([], fixedClock('2026-06-20'), dueStorage({ active: false }));
  assert.equal(app.read().length, 0);
  app.get('#autopay-list').children[0].children[2].children[0].listeners.click();
  assert.equal(app.read().length, 0);
  const resumed = setup(app.read(), fixedClock('2026-06-20'), app.storage());
  assert.equal(resumed.read().length, 1);
  const state = JSON.parse(dueStorage()['rashody.autopay.v1']);
  state.templates.push({ ...state.templates[0], id: 'due-2' });
  assert.equal(setup([], fixedClock('2026-06-20'), { 'rashody.autopay.v1': JSON.stringify(state) }).read().length, 2);
});

test('automatic entries total 19500 and filters only change visible category totals', () => {
  const records = [500000, 250000].map((cents, i) => ({ id: `old-${i}`, cents,
    category: i ? 'Транспорт' : 'Еда', date: '2026-06-20', comment: '', createdAt: i }));
  const app = setup(records, fixedClock('2026-06-20'), dueStorage());
  assert.equal(app.get('#month-total').textContent.replace(/\s/g, ' '), '19 500 ₸');
  assert.equal(app.get('#category-total').textContent.replace(/\s/g, ' '), '19 500 ₸');
  app.period(1);
  assert.equal(app.get('#category-total').textContent.replace(/\s/g, ' '), '7 500 ₸');
  assert.equal(app.get('#month-total').textContent.replace(/\s/g, ' '), '19 500 ₸');
  assert.equal(setup(app.read(), fixedClock('2026-06-20'), app.storage()).read().length, 3);
});

test('editing date or amount and deleting an automatic entry never recreates the accounted month', () => {
  let app = setup([], fixedClock('2026-06-20'), dueStorage());
  app.edit(); app.autopay(1); app.submit('13000', '2026-05-01', 'Дом');
  app = setup(app.read(), fixedClock('2026-06-20'), app.storage());
  assert.equal(app.read().length, 1);
  assert.equal(app.read()[0].date, '2026-05-01');
  app.remove(); app.click('#confirm-delete');
  app = setup(app.read(), fixedClock('2026-06-20'), app.storage());
  assert.equal(app.read().length, 0);
  const next = setup(app.read(), fixedClock('2026-07-20'), app.storage());
  assert.equal(next.read().length, 1);
  assert.equal(next.read()[0].date, '2026-07-01');
});

test('failed automatic commit and interrupted mirrors recover without lost records or duplicates', () => {
  const old = [{ id: 'old', cents: 100, category: 'Еда', date: '2026-06-01', comment: '', createdAt: 1 }];
  const clock = fixedClock('2026-06-20');
  const failed = setup(old, clock, dueStorage(), { failKey: 'rashody.autopay.v1' });
  assert.deepEqual(failed.read(), old);
  assert.deepEqual(failed.state().templates[0].accountedMonths, []);
  assert.match(failed.get('#form-error').textContent, /Не удалось сохранить/);
  const recovered = setup(failed.read(), clock, failed.storage());
  assert.equal(recovered.read().length, 2);
  const interrupted = setup(old, clock, dueStorage(), { failKey: 'rashody.expenses.v1' });
  assert.deepEqual(interrupted.read(), old);
  assert.equal(interrupted.state().pendingExpenses.length, 2);
  assert.equal(interrupted.get('#month-total').textContent.replace(/\s/g, ' '), '12 001 ₸');
  const reopened = setup(interrupted.read(), clock, interrupted.storage());
  assert.equal(reopened.get('#expense-count').textContent, 2);
  reopened.submit('10');
  assert.equal(reopened.read().length, 3);
  assert.equal(reopened.state().pendingExpenses, undefined);
});

test('recurring expense creates one linked template, restores settings and accounts for the source month', () => {
  const app = setup([], Date, cardStorage);
  assert.equal(app.get('#autopay-fields').hidden, true);
  assert.equal(app.get('#autopay-card').disabled, true);
  app.autopay(15);
  assert.equal(app.get('#autopay-fields').hidden, false);
  app.submit('5 000', undefined, 'Дом', 'Интернет');
  assert.equal(app.read().length, 1);
  const [template] = app.state().templates;
  assert.equal(app.state().templates.length, 1);
  assert.equal(template.cents, 500000);
  assert.equal(template.category, 'Дом');
  assert.equal(template.day, 15);
  assert.equal(template.cardLabel, 'Kaspi Gold •• 0021');
  assert.equal(template.active, true);
  assert.equal(template.startMonth, app.read()[0].date.slice(0, 7));
  assert.deepEqual(template.accountedMonths, [template.startMonth]);
  assert.equal(app.read()[0].templateId, template.id);
  assert.equal(app.read()[0].autopayMonth, template.startMonth);
  assert.equal(app.get('#autopay-list').children[0].children[0].textContent, 'Интернет');
  assert.equal(app.get('#autopay-empty').hidden, true);
  assert.equal(app.get('#autopay-enabled').checked, false);
  const restored = setup(app.read(), Date, app.storage());
  assert.equal(restored.read().length, 1);
  restored.edit();
  assert.equal(restored.get('#autopay-enabled').checked, true);
  assert.equal(restored.get('#autopay-day').value, '15');
  assert.equal(restored.get('#autopay-card').value, 'card-1');
});

test('enabling on an ordinary expense and editing keeps identities and respects cancellation', () => {
  const app = setup([], Date, cardStorage);
  app.submit('2500');
  const original = app.read()[0];
  app.edit(); app.autopay(31); app.submit('2500');
  assert.equal(app.read().length, 1);
  assert.equal(app.read()[0].id, original.id);
  const templateId = app.state().templates[0].id;
  app.edit(); app.autopay(5); app.submit('3000', original.date, 'Дом');
  assert.equal(app.read().length, 1);
  assert.equal(app.state().templates.length, 1);
  assert.equal(app.state().templates[0].id, templateId);
  assert.equal(app.state().templates[0].day, 5);
  assert.equal(app.state().templates[0].cents, 300000);
  assert.equal(app.get('#autopay-list').children[0].children[0].textContent, 'Дом');
  const saved = app.read(); const state = app.state();
  app.edit(); app.autopay(20); app.get('#amount').value = '999';
  app.click('#cancel-edit');
  assert.deepEqual(app.read(), saved);
  assert.deepEqual(app.state(), state);
  assert.equal(app.get('#autopay-fields').hidden, true);
});

test('invalid days, missing cards and fractional recurring amounts never save either part', () => {
  const app = setup([], Date, cardStorage);
  for (const day of ['', 0, 32, '1,5', '1.5', 'abc']) {
    app.autopay(day); app.submit('100');
    assert.match(app.get('#autopay-day-error').textContent, /от 1 до 31/);
    assert.equal(app.get('#autopay-day').attributes['aria-invalid'], 'true');
  }
  app.autopay(1, ''); app.submit('100');
  assert.match(app.get('#autopay-card-error').textContent, /Выберите/);
  app.autopay(31); app.submit('10,50');
  assert.match(app.get('#form-error').textContent, /целых тенге/);
  assert.equal(app.read().length, 0);
  assert.equal(app.state().templates.length, 0);
  const empty = setup();
  assert.match(empty.get('#autopay-card-hint').textContent, /Сначала сохраните карту/);
  empty.autopay(15); empty.submit('100');
  assert.equal(empty.read().length, 0);
  // A selected card disappearing in another tab is checked again at save time.
  app.autopay(15); app.storageEvent([], 'rashody.cards.v1'); app.submit('100');
  assert.equal(app.read().length, 0);
});

test('template start and accounted month follow past and future source dates', () => {
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : ['2026-11-29T12:00:00'])); } }
  const app = setup([], Clock, cardStorage);
  app.autopay(1); app.submit('100', '2026-10-01');
  app.autopay(31); app.submit('200', '2027-01-01');
  const [past, future] = app.state().templates;
  assert.equal(past.startMonth, '2026-11');
  assert.deepEqual(past.accountedMonths, []);
  assert.equal(future.startMonth, '2027-01');
  assert.deepEqual(future.accountedMonths, ['2027-01']);
  const source = app.read().find(item => item.date === '2027-01-01');
  app.edit(0); app.submit('200', '2027-02-01');
  assert.equal(app.read().find(item => item.id === source.id).autopayMonth, '2027-01');
  assert.deepEqual(app.state().templates[1].accountedMonths, ['2027-01']);
});

test('failed template commit preserves both records and form, and interrupted mirror restores both parts', () => {
  const app = setup([], Date, cardStorage);
  app.autopay(15); app.failSave(); app.submit('5000');
  assert.equal(app.read().length, 0);
  assert.equal(app.state().templates.length, 0);
  assert.equal(app.get('#autopay-enabled').checked, true);
  assert.equal(app.get('#autopay-day').value, '15');
  assert.equal(app.get('#amount').value, '5000');
  assert.match(app.get('#form-error').textContent, /Не удалось сохранить/);
  const interrupted = setup([], Date, cardStorage);
  interrupted.failKey('rashody.expenses.v1');
  interrupted.autopay(15); interrupted.submit('5000');
  assert.equal(interrupted.read().length, 0); // Mirror is blocked, durable snapshot is complete.
  assert.equal(interrupted.state().templates.length, 1);
  assert.equal(interrupted.state().pendingExpenses.length, 1);
  const restored = setup(interrupted.read(), Date, interrupted.storage());
  assert.equal(restored.get('#month-total').textContent.replace(/\s/g, ' '), '5 000 ₸');
  restored.submit('2500');
  assert.equal(restored.read().length, 2);
  assert.equal(restored.state().pendingExpenses, undefined);
  assert.equal(restored.state().templates.length, 1);
});

test('template edits reject stale settings from another tab and preserve unrelated templates', () => {
  const app = setup([], Date, cardStorage);
  app.autopay(15); app.submit('100'); app.edit();
  const state = app.state(); state.templates[0].day = 20;
  app.storageEvent(state, 'rashody.autopay.v1');
  app.submit('200');
  assert.match(app.get('#form-error').textContent, /Шаблон изменён/);
  assert.equal(app.read()[0].cents, 10000);
  assert.equal(app.state().templates[0].day, 20);
  app.click('#cancel-edit'); app.edit();
  const newer = app.state(); newer.templates.push({ ...newer.templates[0], id: 'other-template' });
  app.storageEvent(newer, 'rashody.autopay.v1'); app.submit('300');
  assert.equal(app.state().templates.length, 2);
  assert.equal(app.state().templates[0].cents, 30000);
  assert.equal(app.state().templates[1].cents, 10000);
});

function templateAction(app, action, index = 0) {
  app.get('#autopay-list').children[index].children[2].children[action].listeners.click();
}

test('template pause and resume persist without changing expenses, totals or accounted months', () => {
  const app = setup([], Date, cardStorage);
  app.autopay(15); app.submit('5000');
  const records = app.read();
  const months = app.state().templates[0].accountedMonths;
  templateAction(app, 0);
  assert.equal(app.state().templates[0].active, false);
  assert.match(app.get('#autopay-list').children[0].children[1].textContent, /На паузе/);
  assert.equal(app.get('#autopay-list').children[0].children[2].children[0].textContent, 'Возобновить');
  assert.equal(app.get('#autopay-list').children[0].children[2].children[0].focused, true);
  assert.deepEqual(app.read(), records);
  assert.deepEqual(app.state().templates[0].accountedMonths, months);
  const restored = setup(app.read(), Date, app.storage());
  assert.equal(restored.state().templates[0].active, false);
  templateAction(restored, 0);
  assert.equal(restored.state().templates[0].active, true);
  assert.equal(restored.get('#autopay-list').children[0].children[2].children[0].textContent, 'На паузу');
  assert.deepEqual(restored.read(), records);
  assert.equal(restored.get('#month-total').textContent.replace(/\s/g, ' '), '5 000 ₸');
  assert.equal(setup(restored.read(), Date, restored.storage()).state().templates[0].active, true);
});

test('editor switch pauses and resumes the same template and cancellation preserves its state', () => {
  const app = setup([], Date, cardStorage);
  app.autopay(15); app.submit('5000');
  const id = app.state().templates[0].id;
  app.edit(); app.get('#autopay-enabled').checked = false;
  app.get('#autopay-enabled').listeners.change();
  app.click('#cancel-edit');
  assert.equal(app.state().templates[0].active, true);
  app.edit(); app.get('#autopay-enabled').checked = false; app.submit('5000');
  const restored = setup(app.read(), Date, app.storage());
  assert.equal(restored.state().templates[0].active, false);
  restored.edit();
  assert.equal(restored.get('#autopay-enabled').checked, false);
  restored.get('#autopay-enabled').checked = true;
  restored.get('#autopay-enabled').listeners.change();
  assert.equal(restored.get('#autopay-day').value, '15');
  assert.equal(restored.get('#autopay-card').value, 'card-1');
  restored.submit('5000');
  assert.equal(restored.state().templates.length, 1);
  assert.equal(restored.state().templates[0].id, id);
  assert.equal(restored.state().templates[0].active, true);
  assert.equal(restored.read().length, 1);
});

test('template deletion requires confirmation, cancellation keeps data, confirmation preserves history', () => {
  const app = setup([], Date, cardStorage);
  app.autopay(15); app.submit('5000', undefined, 'Дом', '<b>Интернет</b>');
  const records = app.read(); const state = app.state();
  templateAction(app, 1);
  assert.equal(app.get('#delete-template-dialog').open, true);
  assert.match(app.get('#delete-template-details').textContent, /<b>Интернет<\/b>/);
  assert.deepEqual(app.state(), state);
  app.click('#cancel-delete-template');
  assert.equal(app.get('#delete-template-dialog').open, false);
  assert.deepEqual(app.state(), state);
  assert.equal(app.get('#autopay-list').children[0].children[2].children[1].focused, true);
  templateAction(app, 1); app.get('#delete-template-dialog').close();
  assert.deepEqual(app.state(), state);
  templateAction(app, 0); // A paused template can also be deleted.
  templateAction(app, 1); app.click('#confirm-delete-template');
  assert.equal(app.get('#delete-template-dialog').open, false);
  assert.equal(app.get('#autopay-heading').focused, true);
  assert.equal(app.state().templates.length, 0);
  assert.deepEqual(app.read(), records);
  assert.equal(app.get('#autopay-empty').hidden, false);
  const restored = setup(app.read(), Date, app.storage());
  assert.equal(restored.state().templates.length, 0);
  assert.deepEqual(restored.read(), records);
  assert.equal(restored.get('#month-total').textContent.replace(/\s/g, ' '), '5 000 ₸');
  restored.edit();
  assert.equal(restored.get('#autopay-enabled').checked, false);
});

test('template actions fail safely when storage is unavailable and stale confirmations cannot delete changes', () => {
  const app = setup([], Date, cardStorage);
  app.autopay(15); app.submit('5000');
  const records = app.read(); const state = app.state();
  app.failKey('rashody.autopay.v1');
  templateAction(app, 0);
  assert.deepEqual(app.state(), state);
  assert.match(app.get('#autopay-error').textContent, /Не удалось сохранить шаблон/);
  templateAction(app, 1); app.click('#confirm-delete-template');
  assert.equal(app.get('#delete-template-dialog').open, true);
  assert.match(app.get('#delete-template-error').textContent, /Не удалось сохранить шаблон/);
  assert.deepEqual(app.state(), state);
  assert.deepEqual(app.read(), records);
  app.failKey(null); app.click('#confirm-delete-template');
  assert.equal(app.state().templates.length, 0);
  const other = setup([], Date, cardStorage);
  other.autopay(15); other.submit('100'); templateAction(other, 1);
  const changed = other.state(); changed.templates[0].day = 20;
  other.storageEvent(changed, 'rashody.autopay.v1');
  other.click('#confirm-delete-template');
  assert.equal(other.state().templates[0].day, 20);
  assert.equal(other.get('#delete-template-dialog').open, true);
  assert.match(other.get('#delete-template-error').textContent, /другой вкладке/);
});

test('template actions preserve newer expenses and unrelated templates and block stale editor saves', () => {
  const app = setup([], Date, cardStorage);
  app.autopay(15); app.submit('100'); app.edit();
  const newer = app.state(); newer.templates.push({ ...newer.templates[0], id: 'unrelated' });
  app.storageEvent(newer, 'rashody.autopay.v1');
  const external = { ...app.read()[0], id: 'external-expense', cents: 20000 };
  app.external([...app.read(), external]);
  templateAction(app, 0);
  assert.equal(app.state().templates[0].active, false);
  assert.equal(app.state().templates[1].active, true);
  assert.equal(app.read().length, 2);
  app.submit('999');
  assert.match(app.get('#form-error').textContent, /Шаблон изменён/);
  assert.equal(app.read()[0].cents, 10000);
  app.click('#cancel-edit');
  templateAction(app, 1); app.click('#confirm-delete-template');
  assert.equal(app.state().templates.length, 1);
  assert.equal(app.state().templates[0].id, 'unrelated');
  assert.equal(app.read().length, 2);
});
