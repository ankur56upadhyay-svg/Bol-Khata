import { createLedger, parseCounterCommand, stageDraft, reviseDraft, discardDraft, confirmDraft, pendingForCustomer, savedCustomerFor, undoTransaction, getCustomerBalance, formatCustomerName, customerNameForLanguage } from './ledger.mjs';
import { getLanguage } from './languages.mjs';

const $ = selector => document.querySelector(selector);
const command = $('#command');
const feedback = $('#feedback');
const balanceResult = $('#balance-result');
const pendingList = $('#pending-list');
const readAloudButton = $('#voice-read-aloud');
const mic = $('#voice-button');
const micStatus = $('#mic-status');
const reviewButton = $('#review-button');
const languagePicker = $('#app-language');
const themeToggle = $('#theme-toggle');
const textEntry = $('#text-entry');
const mobileNumber = $('#mobile-number');
const phoneError = $('#phone-error');
const otpInput = $('#demo-otp');
const otpError = $('#demo-otp-error');
const savedDeviceButton = $('#open-saved-device-ledger');
const entryScreens = {
  'sign-in': $('#sign-in-view'),
  otp: $('#otp-view'),
  demo: $('#counter-view'),
};
const storeKey = 'bolkhata-ledger-v1';
const demoOtp = '123456';
const languageKey = 'bolkhata-language-v1';
const themeKey = 'bolkhata-theme-v1';
const systemTheme = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
const readAloudKey = 'bolkhata-read-aloud-v1';
const keyboardDictation = document.documentElement.dataset.dictation === 'keyboard';
const androidPrompt = document.documentElement.dataset.dictation === 'android-prompt';
const androidVoice = globalThis.Capacitor?.Plugins?.BolKhataVoice;
const micStartTimeoutMs = 15_000;
const counterSessionMs = 90_000;
const zone = { timeZone: 'Asia/Kolkata' };
const dateKey = new Intl.DateTimeFormat('en-CA', { ...zone, dateStyle: 'short' });
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const errorLabels = {
  empty: 'errEmpty', amount: 'errAmount', unknownCustomer: 'errUnknownCustomer', unclear: 'errUnclear',
  customerName: 'errCustomerName', customerMissing: 'errCustomerMissing', ambiguousCustomer: 'errAmbiguousCustomer',
  overpayment: 'errOverpayment', amountTooLarge: 'errAmountTooLarge', invalidDate: 'errInvalidDate',
  duplicateEntry: 'errDuplicateEntry', entryMissing: 'errEntryMissing', undoConflict: 'errUndoConflict', latestOnly: 'errLatestOnly',
  draftMissing: 'errDraftMissing', creditPending: 'errCreditPending', draftAction: 'errDraftAction',
};

let ledger = createLedger();
let storage;
let savedDeviceStorage;
let demoMode = false;
let actions = Promise.resolve();
let readAloud = true;
let balanceIntent;
const draftEditors = new Map();
const draftErrors = new Map();
const draftActions = new Set();
let currentView = 'counter';
let selectedCustomer;
let recognizer;
let phoneSession;
let phoneRequestId = 0;
let readback = Promise.resolve();
let finishReadback;
let micStartTimer;
let listening = false;
let spokenUtterance;
let micStatusKey = keyboardDictation ? 'micKeyboard' : 'micIdle';
let activeFeedback;
let language = getLanguage();
let dateLabel;
let entryDate;
let phoneLastDigits = '';
let preferredTheme;

function t(key, values = {}, dictionary = language) {
  return dictionary.text[key].replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
}

function nameForDisplay(name) {
  return formatCustomerName(name, languagePicker.value);
}

function accountNameForDisplay(customer, preferredName) {
  return customerNameForLanguage(customer, languagePicker.value, preferredName);
}

function renderLanguage() {
  language = getLanguage(languagePicker.value);
  document.documentElement.lang = language.tag;
  document.title = `BolKhata · ${t('title')}`;
  dateLabel = new Intl.DateTimeFormat(language.dateLocale, { ...zone, weekday: 'short', day: 'numeric', month: 'short' });
  entryDate = new Intl.DateTimeFormat(language.dateLocale, { ...zone, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  for (const item of document.querySelectorAll('[data-text]')) {
    const key = item.dataset.text;
    item.textContent = t(key === 'device' && demoMode ? 'demoSessionNote' : key);
  }
  for (const item of document.querySelectorAll('[data-label]')) item.setAttribute('aria-label', t(item.dataset.label));
  for (const item of document.querySelectorAll('[data-example]')) item.querySelector('span').textContent = language.examples[item.dataset.example];
  if (keyboardDictation) $('#flow-hint').textContent = t('keyboardHint');
  command.placeholder = language.examples.credit;
  $('#customer-search').placeholder = t('searchPlaceholder');
  $('#demo-otp-hint').textContent = t('demoOtpHint', { code: demoOtp });
  if (phoneLastDigits) renderOtpNumber();
  setListening(listening);
  setMicStatus(micStatusKey);
  readAloudButton.setAttribute('aria-pressed', String(readAloud));
  renderLedger();
  updateCommandAction();
  if (activeFeedback && !feedback.hidden) paintFeedback(false);
}

function showEntryScreen(screen) {
  const demo = screen === 'demo';
  document.body.dataset.entryScreen = screen;
  $('#splash-screen').hidden = true;
  $('#app-header').hidden = false;
  $('#app-tabs').hidden = !demo;
  $('#app-brand').disabled = !demo;
  updateThemeChrome();
  for (const [name, view] of Object.entries(entryScreens)) view.hidden = name !== screen;
  const title = entryScreens[screen].querySelector('h1');
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function updateThemeChrome() {
  const theme = document.documentElement.dataset.theme;
  const splash = document.body.dataset.entryScreen === 'splash';
  const color = theme === 'dark' ? '#0f1319' : splash ? '#0e382b' : '#f3fcf5';
  $('meta[name="theme-color"]').content = color;
  globalThis.ReactNativeWebView?.postMessage?.(JSON.stringify({ type: 'theme', theme, splash }));
}

function applyTheme() {
  const theme = preferredTheme ?? (systemTheme?.matches ? 'dark' : 'light');
  const dark = theme === 'dark';
  document.documentElement.dataset.theme = theme;
  themeToggle.setAttribute('aria-pressed', String(dark));
  themeToggle.querySelector('.theme-icon').textContent = dark ? '☀' : '☾';
  updateThemeChrome();
}

function renderOtpNumber() {
  $('#otp-number').textContent = t('otpNumber', { number: `+91 •••••• ${phoneLastDigits}` });
}

function clearFieldError(field, message) {
  message.hidden = true;
  field.removeAttribute('aria-invalid');
}

function normalizeDigits(value) {
  return value.replace(/[०-९]/gu, digit => String(digit.codePointAt(0) - '०'.codePointAt(0)));
}

function enterLedger(nextStorage, current, isDemo) {
  if (document.body.dataset.entryScreen === 'demo') return;
  storage = nextStorage;
  ledger = current;
  demoMode = isDemo;
  mobileNumber.value = '';
  otpInput.value = '';
  phoneLastDigits = '';
  $('#otp-number').textContent = '';
  clearFieldError(mobileNumber, phoneError);
  clearFieldError(otpInput, otpError);
  renderLanguage();
  mic.disabled = false;
  reviewButton.disabled = false;
  showEntryScreen('demo');
}

function openDemo() {
  let sessionLedger = createLedger();
  enterLedger({
    update(reduce) {
      sessionLedger = reduce(sessionLedger);
      return sessionLedger;
    },
  }, sessionLedger, true);
}

function node(tag, className, text) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
}

function button(text, className, action) {
  const item = node('button', className, text);
  item.type = 'button';
  item.addEventListener('click', action);
  return item;
}

function formatMoney(amount) {
  return currency.format(amount);
}

function openStorage() {
  if (location.protocol === 'file:') {
    function load() {
      const saved = localStorage.getItem(storeKey);
      return saved ? JSON.parse(saved) : createLedger();
    }
    return Promise.resolve({
      load,
      update(reduce) {
        const current = load();
        const next = reduce(current);
        if (next !== current) localStorage.setItem(storeKey, JSON.stringify(next));
        return next;
      },
    });
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open('bolkhata', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('ledger');
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Khata doosri window mein khula hai.'));
    request.onsuccess = () => {
      const database = request.result;
      function access(reduce) {
        return new Promise((complete, fail) => {
          const transaction = database.transaction('ledger', reduce ? 'readwrite' : 'readonly');
          const rows = transaction.objectStore('ledger');
          const saved = rows.get(storeKey);
          let next;
          let error;
          saved.onsuccess = () => {
            try {
              const current = saved.result ?? createLedger();
              next = reduce ? reduce(current) : current;
              if (reduce && next !== current) rows.put(next, storeKey);
            } catch (problem) {
              error = problem;
              transaction.abort();
            }
          };
          transaction.oncomplete = () => complete(next);
          transaction.onabort = () => fail(error ?? transaction.error ?? new Error('Khata save nahi hua.'));
        });
      }
      resolve({ load: () => access(), update: access });
    };
  });
}

function showFeedback(state, render, moveFocus = true) {
  activeFeedback = { state, render };
  paintFeedback(moveFocus);
}

function paintFeedback(moveFocus) {
  const { state, render } = activeFeedback;
  const { children, announcement } = render();
  feedback.className = `feedback is-${state}`;
  feedback.dataset.state = state;
  feedback.replaceChildren(...children);
  feedback.hidden = false;
  announce(announcement);
  if (moveFocus) {
    const target = feedback.querySelector('h2');
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    feedback.scrollIntoView({ block: 'nearest' });
  }
}

function announce(message) {
  $('#announcement').textContent = message;
}

function hideFeedback() {
  activeFeedback = undefined;
  delete feedback.dataset.state;
  feedback.hidden = true;
}

function showError(key, values, moveFocus = true, transcript) {
  showFeedback('error', () => {
    const message = t(key, values);
    const details = [node('h2', '', t('errHeading')), node('p', '', message)];
    if (transcript) details.push(node('p', 'heard-transcript', t('heardTranscript', { transcript })));
    const actions = node('div', 'feedback-actions');
    actions.append(button(t('edit'), 'outline-button', () => {
      cancelVoice();
      textEntry.open = true;
      if (transcript) command.value = transcript;
      updateCommandAction();
      command.focus();
    }));
    return { children: [...details, actions], announcement: message };
  }, moveFocus);
}

function errorText(error, fallback) {
  const key = Object.hasOwn(errorLabels, error?.code) ? errorLabels[error.code] : fallback;
  return [key, { name: error?.customerName ? nameForDisplay(error.customerName) : '', balance: Number.isFinite(error?.balance) ? formatMoney(error.balance) : '' }];
}

function showLedgerError(error, fallback, moveFocus = true) {
  showError(...errorText(error, fallback), moveFocus);
}

function actionLabel(kind) {
  return t(kind === 'credit' ? 'creditAdded' : 'repaymentAdded');
}

function transactionRow(transaction, customer) {
  const item = node('article', `transaction ${transaction.kind}${transaction.voided ? ' voided' : ''}`);
  const icon = node('span', 'transaction-icon', transaction.kind === 'credit' ? '↗' : '↙');
  icon.setAttribute('aria-hidden', 'true');
  const words = node('div');
  words.append(
    node('p', 'transaction-title', customer ? accountNameForDisplay(customer, transaction.customerName) : actionLabel(transaction.kind)),
    node('p', 'transaction-description', `${customer ? `${actionLabel(transaction.kind)} · ` : ''}${entryDate.format(new Date(transaction.createdAt))}${transaction.voided ? ` · ${t('undone')}` : ''}`),
  );
  item.append(icon, words, node('strong', 'transaction-value', `${transaction.kind === 'credit' ? '+' : '−'}${formatMoney(transaction.amount)}`));
  return item;
}

function emptyState(title, detail, symbol) {
  const box = node('div', 'empty');
  if (symbol) {
    const badge = node('span', 'empty-icon', symbol);
    badge.setAttribute('aria-hidden', 'true');
    box.append(badge);
  }
  box.append(node('strong', '', title), node('p', '', detail));
  return box;
}

function latestActive(data) {
  return data.transactions.findLast(transaction => !transaction.voided);
}

function renderCounter() {
  const today = new Date();
  const todayKey = dateKey.format(today);
  const transactions = ledger.transactions.filter(transaction => !transaction.voided);
  let due = 0n;
  let paid = 0n;
  for (const transaction of transactions) {
    const amount = BigInt(transaction.amount);
    due += transaction.kind === 'credit' ? amount : -amount;
    if (transaction.kind === 'repayment' && dateKey.format(new Date(transaction.createdAt)) === todayKey) paid += amount;
  }
  $('#today-date').textContent = `${t('today')} · ${dateLabel.format(today)}`;
  $('#total-due').textContent = formatMoney(due);
  $('#today-paid').textContent = formatMoney(paid);
  const recent = transactions.slice(-4).reverse().map(transaction =>
    transactionRow(transaction, ledger.customers.find(customer => customer.id === transaction.customerId)));
  $('#recent-entries').replaceChildren(...(recent.length ? recent : [emptyState(t('recentEmpty'), t('recentEmptyDetail'), '▤')]));

  const latest = latestActive(ledger);
  $('#last-actions').hidden = !latest;
  if (latest) {
    const customer = ledger.customers.find(row => row.id === latest.customerId);
    const transaction = { name: accountNameForDisplay(customer, latest.customerName), amount: formatMoney(latest.amount) };
    $('#last-action-label').textContent = t('latestEntry', transaction);
    $('#undo-button').setAttribute('aria-label', t('undoLatest', transaction));
  }
}

function renderHistory() {
  const query = $('#customer-search').value.trim().toLocaleLowerCase();
  const customers = ledger.customers.filter(customer => {
    const names = [customer.name, ...(customer.aliases ?? [])];
    return names.some(name => name.toLocaleLowerCase().includes(query) ||
      nameForDisplay(name).toLocaleLowerCase().includes(query) ||
      formatCustomerName(name, 'hi').toLocaleLowerCase().includes(query) ||
      formatCustomerName(name, 'en').toLocaleLowerCase().includes(query));
  });
  const list = $('#customer-list');
  const details = $('#customer-details');
  if (!customers.some(row => row.id === selectedCustomer)) selectedCustomer = customers[0]?.id;
  list.replaceChildren();
  if (!customers.length) {
    list.append(emptyState(t('noCustomers'), t('noCustomersDetail')));
    details.replaceChildren(node('p', '', t('selectCustomer')));
    return;
  }

  for (const customer of customers) {
    const item = button('', 'customer-option', () => {
      selectedCustomer = customer.id;
      renderHistory();
      details.querySelector('h2')?.focus();
    });
    item.setAttribute('aria-pressed', String(customer.id === selectedCustomer));
    const name = accountNameForDisplay(customer);
    item.append(customerInitial(name), node('span', '', name), node('strong', '', formatMoney(getCustomerBalance(ledger, customer.id))));
    list.append(item);
  }

  const customer = customers.find(row => row.id === selectedCustomer);
  const name = accountNameForDisplay(customer);
  const title = node('h2', '', name);
  title.tabIndex = -1;
  const header = node('div', 'ledger-customer');
  const titleBlock = node('div');
  titleBlock.append(title, node('p', '', t('customerDetails')));
  header.append(customerInitial(name), titleBlock);
  const transactions = ledger.transactions.filter(entry => entry.customerId === customer.id).reverse();
  const balance = node('div', 'ledger-balance');
  balance.append(node('p', '', t('due')), node('strong', 'balance-main', formatMoney(getCustomerBalance(ledger, customer.id))));
  details.replaceChildren(header, balance, node('h3', 'activity-title', t('pastActivity')),
    ...transactions.map(transaction => transactionRow(transaction)));
}

function customerInitial(name) {
  const initial = node('span', 'customer-initial', Array.from(name)[0]?.toLocaleUpperCase() ?? '');
  initial.setAttribute('aria-hidden', 'true');
  return initial;
}

function renderLedger(newDraftId) {
  renderCounter();
  renderPending(newDraftId);
  renderBalance();
  if (currentView === 'khata') renderHistory();
}

function setView(view) {
  if (document.body.dataset.entryScreen !== 'demo' || view === currentView) return;
  currentView = view;
  cancelVoice();
  stopReadback();
  for (const item of document.querySelectorAll('.tabs [data-view]')) {
    if (item.dataset.view === view) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  $('#counter-view').hidden = view !== 'counter';
  $('#khata-view').hidden = view !== 'khata';
  if (view === 'khata') renderHistory();
  const title = $(`#${view}-title`);
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function renderBalance() {
  balanceResult.hidden = !balanceIntent;
  if (!balanceIntent) return;
  const savedCustomer = savedCustomerFor(ledger, balanceIntent);
  const customer = savedCustomer ?? { name: balanceIntent.customerName, aliases: [balanceIntent.nameAlias].filter(Boolean) };
  const name = accountNameForDisplay(customer, balanceIntent.customerName);
  const balance = savedCustomer ? getCustomerBalance(ledger, savedCustomer.id) : 0;
  const pending = pendingForCustomer(ledger, balanceIntent);
  const transactions = savedCustomer ? ledger.transactions.filter(entry => entry.customerId === savedCustomer.id && !entry.voided) : [];
  const entries = transactions.slice(-2).reverse();
  const lastCredit = transactions.findLast(entry => entry.kind === 'credit');
  const heading = node('h2', '', name);
  heading.tabIndex = -1;
  balanceResult.replaceChildren(node('p', 'result-state', t('savedBalance')), heading, node('strong', 'amount', formatMoney(balance)));
  if (pending) balanceResult.append(node('p', '', t('pendingExcluded', { count: pending })));
  if (lastCredit) balanceResult.append(node('p', '', t('latestCredit', {
      amount: formatMoney(lastCredit.amount), date: entryDate.format(new Date(lastCredit.createdAt)),
  })));
  balanceResult.append(...entries.map(transaction => transactionRow(transaction)));
  const controls = node('div', 'feedback-actions');
  if (hasReadback()) controls.append(button(t('readAgain'), 'outline-button', () => readBalance(customer, balance, pending)));
  if (savedCustomer) {
    controls.append(button(t('fullHistory'), 'text-button', () => {
      selectedCustomer = savedCustomer.id;
      $('#customer-search').value = '';
      setView('khata');
    }));
  }
  if (controls.childElementCount) balanceResult.append(controls);
  const readbackNotice = node('p', 'readback-notice');
  readbackNotice.hidden = true;
  readbackNotice.setAttribute('role', 'status');
  balanceResult.append(readbackNotice);
  return { name, customer, balance, pending, heading };
}

function showBalance(intent, byVoice) {
  balanceIntent = intent;
  const { name, customer, balance, pending, heading } = renderBalance();
  announce(t('dueAnnouncement', { name, balance: formatMoney(balance) }));
  if (!byVoice && currentView === 'counter') {
    heading.focus({ preventScroll: true });
    balanceResult.scrollIntoView({ block: 'nearest' });
  }
  if (readAloud) readBalance(customer, balance, pending, byVoice);
}

function renderPending(newDraftId) {
  const drafts = ledger.drafts ?? [];
  const focusedId = document.activeElement?.dataset.draftInput;
  const selectionStart = focusedId ? document.activeElement.selectionStart : null;
  const selectionEnd = focusedId ? document.activeElement.selectionEnd : null;
  $('#pending-count').textContent = t('pendingCount', { count: drafts.length });
  $('#pending-section').hidden = drafts.length === 0;
  pendingList.replaceChildren(...[...drafts].reverse().map(draft => {
    const card = draftCard(draft);
    if (draft.id === newDraftId) card.classList.add('pending-arrival');
    return card;
  }));
  if (focusedId) {
    const field = document.getElementById(`edit-${focusedId}`);
    if (field) {
      field.focus({ preventScroll: true });
      field.setSelectionRange(selectionStart, selectionEnd);
    }
  }
}

function draftCard(draft) {
  const { id, intent } = draft;
  const item = node('article', `feedback pending-card ${intent.kind}`);
  item.dataset.draftId = id;
  item.dataset.kind = intent.kind;
  const top = node('div', 'pending-card-top');
  top.append(node('p', 'pending-kind', t(intent.kind === 'credit' ? 'draftCredit' : 'draftRepayment')), node('span', 'pending-badge', t('pendingBadge')));
  item.append(top, node('h2', '', nameForDisplay(intent.customerName)), node('strong', 'amount', formatMoney(intent.amount)));
  const editor = draftEditors.get(id);
  if (editor) {
    item.append(draftEditor(draft, editor));
  } else {
    const controls = node('div', 'feedback-actions');
    const confirm = button(t(`${intent.kind}Action`), 'solid-button pending-confirm', () => saveDraft(id));
    const edit = button(t('edit'), 'outline-button pending-edit', () => {
      draftErrors.delete(id);
      draftEditors.set(id, { transcript: draft.transcript });
      renderPending();
      document.getElementById(`edit-${id}`)?.focus();
    });
    confirm.disabled = draftActions.has(id);
    edit.disabled = draftActions.has(id);
    controls.append(confirm, edit);
    item.append(controls);
    const problem = draftErrors.get(id);
    if (problem) item.append(node('p', 'pending-editor-error', t(...problem)));
  }
  return item;
}

function draftEditor(draft, editor) {
  const { id } = draft;
  const form = node('form', 'pending-editor');
  const field = node('input');
  field.type = 'text';
  field.maxLength = 180;
  field.autocomplete = 'off';
  field.id = `edit-${id}`;
  field.dataset.draftInput = id;
  field.value = editor.transcript;
  const label = node('label', '', t('pendingEdit'));
  label.htmlFor = field.id;
  const controls = node('div', 'feedback-actions');
  const update = node('button', 'solid-button', t('changeDraft'));
  update.type = 'submit';
  const cancel = button(t('cancelEdit'), 'outline-button', () => {
    draftEditors.delete(id);
    draftErrors.delete(id);
    renderPending();
    pendingList.querySelector(`[data-draft-id="${CSS.escape(id)}"] .pending-edit`)?.focus();
  });
  const discard = button(t('discardDraft'), 'text-button pending-discard', () => removeDraft(id));
  controls.append(update, cancel, discard);
  const resolution = node('div');
  const problem = draftErrors.get(id);
  if (problem) resolution.append(node('p', 'pending-editor-error', t(...problem)));
  if (editor.choice) {
    const choices = node('div', 'feedback-actions');
    for (const customer of editor.choice.candidates) {
      choices.append(button(nameForDisplay(customer.name), 'outline-button', () => {
        editDraft(id, editor, { ...editor.choice.intent, customerName: customer.name, customerId: customer.id });
      }));
    }
    resolution.append(node('p', 'pending-editor-error', t('choiceTitle')), choices);
  }
  field.addEventListener('focus', stopReadback);
  field.addEventListener('input', () => {
    editor.transcript = field.value;
    editor.choice = undefined;
    draftErrors.delete(id);
    resolution.replaceChildren();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    editDraft(id, editor);
  });
  if (draftActions.has(id)) {
    for (const control of [field, update, cancel, discard, ...resolution.querySelectorAll('button')]) control.disabled = true;
  }
  form.append(label, field, resolution, controls);
  return form;
}

function enqueue(action) {
  if (!storage) return Promise.resolve();
  actions = actions.then(action).catch(error => showLedgerError(error, 'errStorage', false));
  return actions;
}

function draftOperation(id, fallback, action) {
  if (!storage || draftActions.has(id)) return;
  stopReadback();
  draftActions.add(id);
  pendingList.querySelector(`[data-draft-id="${CSS.escape(id)}"]`)?.querySelectorAll('input, button')
    .forEach(control => { control.disabled = true; });
  void enqueue(async () => {
    try {
      draftErrors.delete(id);
      await action();
    } catch (error) {
      const problem = errorText(error, fallback);
      draftErrors.set(id, problem);
      announce(t(...problem));
    } finally {
      draftActions.delete(id);
      renderLedger();
      updateCommandAction();
    }
  });
}

function saveDraft(id) {
  draftOperation(id, 'errSave', async () => {
    let saved;
    ledger = await storage.update(current => {
      const result = confirmDraft(current, id);
      saved = result.transaction;
      return result.ledger;
    });
    if (saved.kind === 'credit') {
      for (const [draftId, [key]] of draftErrors) {
        if (key === 'errCreditPending') draftErrors.delete(draftId);
      }
    }
    const customer = ledger.customers.find(row => row.id === saved.customerId);
    announce(t('savedAnnouncement', { name: accountNameForDisplay(customer, saved.customerName) }));
  });
}

function editDraft(id, editor, chosen) {
  const transcript = editor.transcript;
  const language = languagePicker.value;
  draftOperation(id, 'errDraftEdit', async () => {
    let intent;
    ledger = await storage.update(current => {
      intent = chosen ?? parseCounterCommand(transcript, { ...current, drafts: (current.drafts ?? []).filter(draft => draft.id !== id) }, { language });
      if (['invalid', 'ambiguous', 'balance'].includes(intent.kind)) return current;
      return reviseDraft(current, id, intent, transcript);
    });
    editor.choice = undefined;
    if (intent.kind === 'ambiguous') {
      editor.choice = intent;
      announce(t('choiceAnnouncement'));
    } else if (intent.kind === 'invalid' || intent.kind === 'balance') {
      const problem = intent.kind === 'invalid' ? errorText(intent, 'errUnclear') : ['errDraftAction'];
      draftErrors.set(id, problem);
      announce(t(...problem));
    } else {
      draftEditors.delete(id);
      announce(t('pendingUpdated'));
    }
  });
}

function removeDraft(id) {
  draftOperation(id, 'errDraftEdit', async () => {
    ledger = await storage.update(current => discardDraft(current, id));
    draftEditors.delete(id);
    announce(t('pendingDiscarded'));
  });
}

function capture(text, { byVoice = false, chosen } = {}) {
  const language = languagePicker.value;
  return enqueue(async () => {
    let intent;
    let newDraftId;
    ledger = await storage.update(current => {
      intent = chosen ?? parseCounterCommand(text, current, { language });
      if (intent.kind !== 'credit' && intent.kind !== 'repayment') return current;
      const { ledger: staged, draft } = stageDraft(current, intent, text);
      newDraftId = draft.id;
      return staged;
    });
    renderLedger(newDraftId);
    if (intent.kind === 'invalid') {
      showError(...errorText(intent, 'errUnclear'), !byVoice, byVoice ? text : undefined);
      return;
    }
    if (intent.kind === 'ambiguous') {
      showFeedback('choice', () => {
        const choices = node('div', 'feedback-actions');
        for (const candidate of intent.candidates) {
          choices.append(button(nameForDisplay(candidate.name), 'outline-button', () => {
            for (const choice of choices.querySelectorAll('button')) choice.disabled = true;
            void capture(text, { chosen: { ...intent.intent, customerName: candidate.name, customerId: candidate.id } });
          }));
        }
        return { children: [node('h2', '', t('choiceTitle')), node('p', '', t('choiceDetail')), choices], announcement: t('choiceAnnouncement') };
      }, !byVoice);
      return;
    }
    if (!byVoice && command.value === text) command.value = '';
    updateCommandAction();
    if (chosen || feedback.dataset.state !== 'choice') hideFeedback();
    if (intent.kind === 'balance') {
      showBalance(intent, byVoice);
    } else {
      announce(t('pendingAdded', { name: nameForDisplay(intent.customerName) }));
      if (byVoice && listening) setMicStatus('micQueued');
    }
  });
}

function undo(id) {
  if (!id || $('#undo-button').disabled || !storage) return;
  stopReadback();
  $('#undo-button').disabled = true;
  void enqueue(async () => {
    try {
      ledger = await storage.update(current => {
        if (latestActive(current)?.id !== id) throw Object.assign(new Error('Only the latest entry can be undone.'), { code: 'latestOnly' });
        return undoTransaction(current, id);
      });
      renderLedger();
      showFeedback('saved', () => ({
        children: [node('h2', '', t('undoSuccess')), node('p', '', t('undoDetail'))], announcement: t('undoSuccess'),
      }));
    } catch (error) {
      showLedgerError(error, 'errUndo');
    } finally {
      $('#undo-button').disabled = false;
    }
  });
}

function updateCommandAction() {
  const intent = parseCounterCommand(command.value, ledger, { language: languagePicker.value });
  const action = intent.kind === 'invalid' ? intent.action : intent.kind === 'ambiguous' ? intent.intent.kind : intent.kind;
  reviewButton.textContent = t(action === 'balance' ? 'balanceAction' : 'creditCapture');
}

function commandChanged() {
  if (feedback.dataset.state === 'error') hideFeedback();
  updateCommandAction();
}

function setListening(active) {
  listening = active;
  renderMicState();
}

function renderMicState() {
  const starting = micStatusKey === 'micOpening' || micStatusKey === 'phonePrompt';
  const processing = micStatusKey === 'micProcessing';
  const canStop = Boolean(recognizer || (androidVoice && phoneSession));
  $('#voice-live').hidden = !listening;
  mic.setAttribute('aria-pressed', String(listening));
  mic.setAttribute('aria-busy', String(starting || processing));
  mic.setAttribute('aria-label', t(keyboardDictation ? 'micKeyboardLabel' : canStop ? 'micStopLabel' : starting ? 'micStartingTitle' : 'micStartLabel'));
  $('#voice-heading').textContent = t(listening ? 'micListening' : starting ? 'micStartingTitle' : processing ? 'micProcessing' : 'micSpeak');
}

function setMicStatus(key) {
  micStatusKey = key;
  micStatus.textContent = t(key);
  renderMicState();
}

function clearMicStartTimer() {
  clearTimeout(micStartTimer);
  micStartTimer = undefined;
}

function cancelVoice() {
  clearMicStartTimer();
  if (phoneSession) {
    phoneSession = undefined;
    if (androidVoice) void androidVoice.stop().catch(() => {});
    setListening(false);
    setMicStatus('micIdle');
  }
  if (!recognizer) return;
  const session = recognizer;
  recognizer = undefined;
  try {
    session.abort();
  } catch {
    // The recognizer may have already stopped.
  }
  setListening(false);
  setMicStatus('micIdle');
}

function useText(key) {
  setMicStatus(key);
  textEntry.open = true;
  command.focus();
}

function hasReadback() {
  return Boolean(globalThis.speechSynthesis?.speak && globalThis.SpeechSynthesisUtterance);
}

function stopReadback() {
  if (spokenUtterance) {
    spokenUtterance = undefined;
    globalThis.speechSynthesis.cancel();
  }
  finishReadback?.();
}

function voiceForLocale(voices, locale) {
  const tag = voice => voice.lang.toLowerCase().replaceAll('_', '-');
  const requested = locale.toLowerCase();
  const primary = requested.split('-')[0];
  const matching = voices.filter(voice => tag(voice).split('-')[0] === primary);
  return matching.find(voice => tag(voice) === requested && voice.localService)
    ?? matching.find(voice => tag(voice) === requested)
    ?? matching.find(voice => voice.localService)
    ?? matching[0];
}

function readBalance(customer, amount, pending, byVoice = false) {
  if (!hasReadback() || currentView !== 'counter') return;
  const notice = balanceResult.querySelector('.readback-notice');
  const showUnavailable = () => {
    if (!notice?.isConnected) return;
    notice.textContent = t('readbackUnavailable');
    notice.hidden = false;
  };
  if (notice) notice.hidden = true;
  try {
    const speechMode = language.readback;
    const speechLanguage = getLanguage(speechMode);
    const locale = speechLanguage.recognition;
    const voices = globalThis.speechSynthesis.getVoices?.() ?? [];
    const voice = voiceForLocale(voices, locale);
    if (!voice) {
      showUnavailable();
      return;
    }
    if (recognizer || !byVoice) cancelVoice();
    stopReadback();
    const spokenName = customerNameForLanguage(customer, speechMode);
    const numberLocale = speechMode === 'hi' ? 'hi-IN-u-nu-deva' : 'en-IN';
    const spokenAmount = new Intl.NumberFormat(numberLocale, { useGrouping: false }).format(amount);
    const statement = t(pending ? 'spokenPendingBalance' : 'spokenBalance', { name: spokenName, amount: spokenAmount }, speechLanguage);
    const utterance = new SpeechSynthesisUtterance(statement);
    utterance.lang = locale;
    utterance.voice = voice;
    utterance.rate = 0.92;
    spokenUtterance = utterance;
    readback = new Promise(resolve => {
      const timeout = setTimeout(() => {
        if (spokenUtterance === utterance) stopReadback();
      }, 12_000);
      finishReadback = () => {
        clearTimeout(timeout);
        finishReadback = undefined;
        resolve();
      };
      const finish = () => {
        if (spokenUtterance !== utterance) return;
        spokenUtterance = undefined;
        finishReadback?.();
      };
      utterance.onend = finish;
      utterance.onerror = event => {
        if (spokenUtterance === utterance && !['canceled', 'interrupted'].includes(event.error)) showUnavailable();
        finish();
      };
    });
    globalThis.speechSynthesis.speak(utterance);
  } catch {
    spokenUtterance = undefined;
    finishReadback?.();
    showUnavailable();
  }
}

const phoneStatus = {
  quiet: 'phoneQuiet',
  unavailable: 'phoneUnavailable',
  permission: 'phonePermission',
  cancelled: 'micIdle',
};

function finishPhoneSession(session, status = 'micIdle') {
  if (phoneSession !== session) return;
  clearMicStartTimer();
  phoneSession = undefined;
  setListening(false);
  setMicStatus(status);
}

async function listenAtCounter(session) {
  try {
    do {
      session.turn = ++phoneRequestId;
      setListening(false);
      setMicStatus('micOpening');
      const { text } = await androidVoice.listen({ locale: session.locale, turn: session.turn });
      if (phoneSession !== session) return;
      setListening(false);
      setMicStatus('micProcessing');
      await capture(text, { byVoice: true });
      await readback;
    } while (phoneSession === session && performance.now() < session.deadline);
    finishPhoneSession(session);
  } catch (error) {
    finishPhoneSession(session, phoneStatus[error?.code] ?? 'phoneFailed');
  }
}

async function receiveAndroidSpeech({ id, text, error }) {
  const session = phoneSession;
  if (session?.id !== id) return;
  finishPhoneSession(session, error ? (phoneStatus[error] ?? 'phoneFailed') : 'micIdle');
  if (text) await capture(text, { byVoice: true });
}

if (androidPrompt) globalThis.bolKhataSpeechResult = response => { void receiveAndroidSpeech(response); };
if (androidVoice) {
  void androidVoice.addListener('voiceReady', ({ turn }) => {
    if (!phoneSession || phoneSession.turn !== turn) return;
    setListening(true);
    setMicStatus('phoneActive');
  }).catch(() => {});
}

function startPhoneVoice() {
  if (phoneSession) {
    if (androidVoice) cancelVoice();
    return;
  }
  const session = {
    id: ++phoneRequestId,
    locale: language.recognition,
    deadline: performance.now() + counterSessionMs,
  };
  phoneSession = session;
  if (androidVoice) {
    void listenAtCounter(session);
  } else if (globalThis.ReactNativeWebView?.postMessage) {
    setMicStatus('phonePrompt');
    micStartTimer = setTimeout(() => finishPhoneSession(session, 'phoneFailed'), 45_000);
    globalThis.ReactNativeWebView.postMessage(JSON.stringify({ type: 'listen', id: session.id, locale: session.locale }));
  } else {
    finishPhoneSession(session, 'phoneUnavailable');
  }
}

function startVoice() {
  if (!storage) return;
  stopReadback();
  if (androidVoice || androidPrompt) {
    startPhoneVoice();
    return;
  }
  if (keyboardDictation) {
    useText('micKeyboard');
    return;
  }
  if (recognizer) {
    if (micStatusKey === 'micOpening') {
      cancelVoice();
    } else {
      try {
        recognizer.stop();
      } catch {
        cancelVoice();
        useText('micFailed');
      }
    }
    return;
  }
  const SpeechRecognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    useText('micUnavailable');
    return;
  }
  let session;
  try {
    session = new SpeechRecognition();
  } catch {
    useText('micUnavailable');
    return;
  }
  recognizer = session;
  session.lang = language.recognition;
  session.continuous = true;
  session.interimResults = false;
  let audioEnded = false;
  const markReady = () => {
    if (recognizer !== session || listening || audioEnded) return;
    clearMicStartTimer();
    setListening(true);
    setMicStatus('micActive');
  };
  session.onaudiostart = session.onspeechstart = markReady;
  session.onaudioend = () => {
    if (recognizer !== session) return;
    audioEnded = true;
    if (!listening) return;
    setListening(false);
    setMicStatus('micProcessing');
  };
  session.onresult = event => {
    if (recognizer !== session) return;
    clearMicStartTimer();
    markReady();
    for (let index = event.resultIndex; index < event.results.length; index++) {
      const result = event.results[index];
      const words = result[0]?.transcript?.trim();
      if (result.isFinal && words) void capture(words, { byVoice: true });
    }
  };
  session.onerror = event => {
    if (recognizer !== session) return;
    cancelVoice();
    if (event.error === 'no-speech') setMicStatus('phoneQuiet');
    else if (['not-allowed', 'service-not-allowed'].includes(event.error)) setMicStatus('phonePermission');
    else if (event.error !== 'aborted') setMicStatus('micFailed');
  };
  session.onend = () => {
    if (recognizer !== session) return;
    clearMicStartTimer();
    recognizer = undefined;
    setListening(false);
    if (micStatusKey === 'micOpening') setMicStatus('micStartupFailed');
    else if (['micActive', 'micQueued', 'micProcessing'].includes(micStatusKey)) setMicStatus('micIdle');
  };
  try {
    setMicStatus('micOpening');
    micStartTimer = setTimeout(() => {
      if (recognizer !== session) return;
      cancelVoice();
      setMicStatus('micStartupFailed');
    }, micStartTimeoutMs);
    session.start();
  } catch {
    cancelVoice();
    useText('micFailed');
  }
}

$('#phone-form').addEventListener('submit', event => {
  event.preventDefault();
  const entered = normalizeDigits(mobileNumber.value).replace(/[\s()-]+/g, '');
  const number = entered.replace(/^(?:\+91|91(?=[0-9]{10}$))/, '');
  if (!/^[0-9]{10}$/.test(number)) {
    phoneError.hidden = false;
    mobileNumber.setAttribute('aria-invalid', 'true');
    mobileNumber.focus();
    return;
  }
  clearFieldError(mobileNumber, phoneError);
  otpInput.value = '';
  clearFieldError(otpInput, otpError);
  phoneLastDigits = number.slice(-4);
  renderOtpNumber();
  showEntryScreen('otp');
});

mobileNumber.addEventListener('input', () => clearFieldError(mobileNumber, phoneError));
otpInput.addEventListener('input', () => clearFieldError(otpInput, otpError));
$('#demo-otp-form').addEventListener('submit', event => {
  event.preventDefault();
  if (document.body.dataset.entryScreen !== 'otp') return;
  if (normalizeDigits(otpInput.value.trim()) !== demoOtp) {
    otpError.hidden = false;
    otpInput.setAttribute('aria-invalid', 'true');
    otpInput.focus();
    return;
  }
  openDemo();
});

$('#edit-mobile-number').addEventListener('click', () => {
  showEntryScreen('sign-in');
  mobileNumber.focus();
});
for (const control of document.querySelectorAll('[data-open-demo]')) {
  control.addEventListener('click', openDemo);
}

savedDeviceButton.addEventListener('click', async () => {
  if (!savedDeviceStorage || savedDeviceButton.disabled) return;
  savedDeviceButton.disabled = true;
  $('#saved-device-error').hidden = true;
  try {
    const current = await savedDeviceStorage.load();
    if (document.body.dataset.entryScreen === 'sign-in') enterLedger(savedDeviceStorage, current, false);
  } catch {
    $('#saved-device-error').hidden = false;
  } finally {
    savedDeviceButton.disabled = false;
  }
});

$('#command-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!storage || reviewButton.disabled) return;
  stopReadback();
  reviewButton.disabled = true;
  void capture(command.value).finally(() => { reviewButton.disabled = false; });
});
command.addEventListener('input', commandChanged);
command.addEventListener('focus', stopReadback);
mic.addEventListener('click', startVoice);
readAloudButton.hidden = !hasReadback();
if (hasReadback()) globalThis.speechSynthesis.getVoices?.();
readAloudButton.addEventListener('click', () => {
  readAloud = !readAloud;
  if (!readAloud) stopReadback();
  readAloudButton.setAttribute('aria-pressed', String(readAloud));
  try {
    localStorage.setItem(readAloudKey, String(readAloud));
  } catch {
    // Remember the setting for this session even if storage is unavailable.
  }
});
$('#undo-button').addEventListener('click', () => undo(latestActive(ledger)?.id));
$('#customer-search').addEventListener('input', renderHistory);
for (const item of document.querySelectorAll('[data-view]')) item.addEventListener('click', () => setView(item.dataset.view));
for (const item of document.querySelectorAll('[data-example]')) {
  item.addEventListener('click', () => {
    cancelVoice();
    command.value = language.examples[item.dataset.example];
    commandChanged();
    textEntry.open = true;
    command.focus();
  });
}

languagePicker.addEventListener('change', () => {
  cancelVoice();
  stopReadback();
  try {
    localStorage.setItem(languageKey, languagePicker.value);
  } catch {
    // The language still changes in this session if preferences cannot be saved.
  }
  renderLanguage();
});

themeToggle.addEventListener('click', () => {
  preferredTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem(themeKey, preferredTheme);
  } catch {
    // Keep the chosen theme for this session if storage is unavailable.
  }
  applyTheme();
});
systemTheme?.addEventListener?.('change', () => {
  if (!preferredTheme) applyTheme();
});

try {
  const savedLanguage = localStorage.getItem(languageKey);
  if (['hi', 'en', 'hinglish'].includes(savedLanguage)) languagePicker.value = savedLanguage;
  const savedTheme = localStorage.getItem(themeKey);
  if (['light', 'dark'].includes(savedTheme)) preferredTheme = savedTheme;
  readAloud = localStorage.getItem(readAloudKey) !== 'false';
} catch {
  // Use the default language if preferences cannot be read.
}
applyTheme();
renderLanguage();
const introDuration = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 800;
setTimeout(() => showEntryScreen('sign-in'), introDuration);

mic.disabled = true;
reviewButton.disabled = true;
try {
  const deviceStorage = await openStorage();
  const saved = await deviceStorage.load();
  if (saved.customers.length || saved.transactions.length || saved.drafts?.length) {
    savedDeviceStorage = deviceStorage;
    savedDeviceButton.hidden = false;
  }
} catch {
  // The demo can run even when device storage is unavailable.
}
