import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyTransaction,
  confirmDraft,
  createLedger,
  customerNameForLanguage,
  discardDraft,
  formatCustomerName,
  getCustomerBalance,
  parseCommand,
  parseCounterCommand,
  pendingForCustomer,
  reviseDraft,
  savedCustomerFor,
  stageDraft,
  undoTransaction,
} from '../ledger.mjs';

function record(ledger, text, options) {
  return applyTransaction(ledger, parseCommand(text, ledger), options);
}

function stage(ledger, transcript, language) {
  return stageDraft(ledger, parseCounterCommand(transcript, ledger, { language }), transcript);
}

test('credit, partial repayment, balance and correction use the same customer record', () => {
  const initial = createLedger();
  const first = record(initial, 'Raju ke 350 rupaye udhaar likho', {
    id: 'test-first',
    now: '2026-11-26T08:15:00+05:30',
  });
  const second = record(first.ledger, 'Raju ne 200 rupaye wapas diye', { id: 'test-second' });
  const balance = parseCommand('Raju ka kitna baaki hai?', second.ledger);

  assert.deepEqual(initial, createLedger());
  assert.equal(first.transaction.createdAt, '2026-11-26T02:45:00.000Z');
  assert.equal(balance.kind, 'balance');
  assert.equal(balance.customerId, first.transaction.customerId);
  assert.equal(getCustomerBalance(second.ledger, balance.customerId), 150);
  assert.equal(parseCommand('Raju ka kitna udhaar hai aur aakhri baar kab liya tha?', second.ledger).customerId, balance.customerId);

  const undone = undoTransaction(second.ledger, second.transaction.id);
  assert.equal(undone.transactions.at(-1).voided, true);
  assert.equal(getCustomerBalance(undone, balance.customerId), 350);
  assert.equal(getCustomerBalance(second.ledger, balance.customerId), 150);
  assert.equal(undoTransaction(undone, second.transaction.id), undone);
  assert.equal(getCustomerBalance(JSON.parse(JSON.stringify(undone)), balance.customerId), 350);
});

test('supports Devanagari digits, Hindi amount phrases and English dictation', () => {
  const digits = record(createLedger(), 'आज सीमा के ₹३५० उधार लिखो।');
  const words = record(digits.ledger, 'सीमा ने दो सौ रुपये वापस दिए।');
  assert.equal(parseCommand('सीमा का कितना उधार बाकी है?', words.ledger).customerId, digits.transaction.customerId);
  assert.equal(getCustomerBalance(words.ledger, digits.transaction.customerId), 150);

  assert.equal(parseCommand('Raju ke saadhe teen sau rupaye udhaar likho', createLedger()).amount, 350);
  assert.equal(parseCommand('Add rupees three hundred and fifty credit for Raju.', createLedger()).amount, 350);
  assert.equal(parseCommand('Record credit of INR 1,25,000 for Mira.', createLedger()).amount, 125000);
  const english = record(createLedger(), 'Record credit of Rs. 350 for Meera');
  assert.equal(parseCommand('Meera paid back ₹200.', english.ledger).amount, 200);
  assert.equal(parseCommand('Meera ne 200 waapas diye.', english.ledger).amount, 200);
  assert.equal(parseCommand("Show Meera’s balance!", english.ledger).kind, 'balance');
  assert.equal(parseCommand('How much does Meera owe?', english.ledger).kind, 'balance');
});

test('the examples for each language support credit, repayment and balance', () => {
  const options = { defaultKind: 'credit' };
  for (const [add, repay, check] of [
    ['Add ₹350 credit for Raju', 'Raju repaid ₹200', 'How much does Raju owe?'],
    ['राजू के ₹350 लिखो', 'राजू ने ₹200 वापस दिए', 'राजू का कितना बाकी है?'],
    ['Raju ke ₹350 likho', 'Raju ne ₹200 wapas diye', 'Raju ka kitna baaki hai?'],
  ]) {
    const initial = createLedger();
    const credit = applyTransaction(initial, parseCommand(add, initial, options));
    const repayment = applyTransaction(credit.ledger, parseCommand(repay, credit.ledger, options));
    const balance = parseCommand(check, repayment.ledger, options);
    assert.equal(balance.kind, 'balance', check);
    assert.equal(balance.customerId, credit.transaction.customerId);
    assert.equal(getCustomerBalance(repayment.ledger, balance.customerId), 150);
  }

  let ledger = createLedger();
  for (const command of ['Add ₹50 credit for Meera', 'Meera ke ₹100 likho', 'Meera ने ₹30 वापस दिए']) {
    ledger = applyTransaction(ledger, parseCommand(command, ledger, options)).ledger;
  }
  assert.equal(ledger.customers.length, 1);
  assert.equal(getCustomerBalance(ledger, ledger.customers[0].id), 120);
});

test('short credit commands require an explicit credit context and a complete command', () => {
  const ledger = createLedger();
  const options = { defaultKind: 'credit' };
  for (const command of ['Raju ke 350 likho', 'राजू के ₹350 लिखो', 'Add ₹350 for Raju']) {
    assert.equal(parseCommand(command, ledger).code, 'unclear');
    assert.equal(parseCommand(command, ledger, options).amount, 350);
  }
  for (const command of [
    'Raju 350', 'Raju ke 350', 'राजू के 350', 'Raju ke 350 diya', 'Raju ke 350 mat likho',
    'मत राजू के 350 लिखो', 'Raju ke 350 aur 400 likho', 'Raju aur Meera ke 350 likho',
  ]) {
    assert.equal(parseCommand(command, ledger, options).kind, 'invalid', command);
  }
});

test('validation returns structured details for localized action and error labels', () => {
  const initial = createLedger();
  const malformed = parseCommand('Raju ne 1.50 wapas diye', initial);
  assert.equal(malformed.code, 'amount');
  assert.equal(malformed.action, 'repayment');
  assert.equal(malformed.customerName, 'Raju');
  const unknown = parseCommand('How much does Raju owe?', initial);
  assert.equal(unknown.code, 'unknownCustomer');
  assert.equal(unknown.action, 'balance');
  assert.equal(unknown.customerName, 'Raju');
  assert.equal(parseCommand('', initial).code, 'empty');
  assert.equal(parseCommand('random command', initial).code, 'unclear');

  const { ledger } = record(initial, 'Raju ke 350 udhaar likho');
  assert.throws(() => record(ledger, 'Raju ne 400 wapas diye'), { code: 'overpayment', balance: 350 });
  assert.throws(() => undoTransaction(ledger, 'missing'), { code: 'entryMissing' });
});

test('borrowers with the same nickname stay distinct until the merchant chooses', () => {
  const school = record(createLedger(), 'School wale Raju ke 350 udhaar likho');
  const shop = record(school.ledger, 'Bijli wale Raju ke 120 udhaar likho');
  const choice = parseCommand('Raju ne 100 rupaye wapas diye', shop.ledger);
  assert.equal(choice.kind, 'ambiguous');
  assert.deepEqual(choice.candidates.map(customer => customer.id), [school.transaction.customerId, shop.transaction.customerId]);
  assert.throws(() => applyTransaction(shop.ledger, choice.intent), /ek se zyada/);
  const confirmed = applyTransaction(shop.ledger, choice.intent, { customerId: shop.transaction.customerId });
  assert.equal(getCustomerBalance(confirmed.ledger, school.transaction.customerId), 350);
  assert.equal(getCustomerBalance(confirmed.ledger, shop.transaction.customerId), 20);
  assert.equal(parseCommand('School wala Raju ka kitna baaki hai?', confirmed.ledger).customerId, school.transaction.customerId);
});

test('customer aliases can connect spelling, script and honorific variants', () => {
  const ledger = {
    customers: [{ id: 'seed', name: 'Mohan Sharma', aliases: ['मोहन शर्मा', 'Sharma ji'] }],
    transactions: [],
  };
  const entry = record(ledger, 'शर्मा के 350 उधार लिखो।');
  assert.equal(entry.transaction.customerId, 'seed');
  assert.equal(entry.ledger.customers.length, 1);
  assert.equal(parseCommand('Sharma ji ka kitna udhaar hai?', entry.ledger).customerId, 'seed');
});

test('rejects guesses, malformed or compound amounts, unknown repayments and unknown balances', () => {
  const ledger = createLedger();
  const unsafe = [
    'Raju ka kitna hai?',
    'Raju ke 350',
    'Raju ke -350 udhaar likho',
    'Raju ke 20.50 udhaar likho',
    'Raju ke 0 udhaar likho',
    'Raju ke 35,00 udhaar likho',
    'Raju ke 200 aur 300 udhaar likho',
    'Raju aur Meera ke 350 udhaar likho',
    'Raju ke 200 udhaar likho aur Meera ke 100 udhaar likho',
    'Raju ne 200 wapas diye',
    'Raju ka balance',
  ];
  for (const text of unsafe) assert.equal(parseCommand(text, ledger).kind, 'invalid', text);
});

test('prevents an overpayment, invalid historical undo, and duplicate transaction ID', () => {
  const credit = record(createLedger(), 'Raju ke 350 udhaar likho', { id: 'original' });
  const ledger = credit.ledger;
  const intent = parseCommand('Raju ne 400 wapas diye', ledger);
  assert.throws(() => applyTransaction(ledger, intent), /se zyada/);
  assert.throws(() => applyTransaction(ledger, parseCommand('Raju ke 100 udhaar likho', ledger), { id: 'original' }), /pehle se save/);
  const payment = record(ledger, 'Raju ne 200 wapas diye');
  assert.throws(() => undoTransaction(payment.ledger, 'original'), /hisaab galat/);
  assert.equal(getCustomerBalance(payment.ledger, credit.transaction.customerId), 150);
});

test('mixed pending entries persist without changing the saved balance before confirmation', () => {
  const legacy = record(createLedger(), 'Mira ke 30 udhaar likho').ledger;
  assert.equal(legacy.drafts, undefined);
  const credit = stage(legacy, 'Ankur ke 1000 likho');
  const repayment = stage(credit.ledger, 'Ankur ne 200 wapas diye');
  const restored = JSON.parse(JSON.stringify(repayment.ledger));
  const lookup = parseCounterCommand('Ankur ke kitne baaki?', restored);

  assert.equal(lookup.kind, 'balance');
  assert.equal(savedCustomerFor(restored, lookup), undefined);
  assert.equal(getCustomerBalance(restored, lookup.customerId), 0);
  assert.equal(pendingForCustomer(restored, lookup), 2);
  assert.equal(restored.transactions.length, 1);
  assert.deepEqual(restored.drafts.map(entry => entry.intent.kind), ['credit', 'repayment']);
  assert.throws(() => confirmDraft(restored, repayment.draft.id), { code: 'creditPending', balance: 0 });

  const first = confirmDraft(restored, credit.draft.id);
  assert.equal(first.ledger.drafts[0].id, repayment.draft.id);
  assert.equal(first.transaction.createdAt, credit.draft.createdAt);
  assert.equal(savedCustomerFor(first.ledger, lookup).id, first.transaction.customerId);
  assert.equal(pendingForCustomer(first.ledger, lookup), 1);
  assert.equal(getCustomerBalance(first.ledger, first.transaction.customerId), 1000);

  const second = confirmDraft(first.ledger, repayment.draft.id);
  assert.equal(second.transaction.customerId, first.transaction.customerId);
  assert.equal(getCustomerBalance(second.ledger, second.transaction.customerId), 800);
  assert.equal(parseCounterCommand('Ankur ka kitna baaki', second.ledger).customerId, second.transaction.customerId);
  assert.equal(pendingForCustomer(second.ledger, lookup), 0);
  assert.throws(() => confirmDraft(second.ledger, repayment.draft.id), { code: 'draftMissing' });
});

test('editing and discarding a draft leaves other cards and saved transactions alone', () => {
  const first = stage(createLedger(), 'Ankur ke 1000 likho');
  const second = stage(first.ledger, 'Mira ke 300 likho');
  const corrected = 'Ankur ke 800 likho';
  const revised = reviseDraft(second.ledger, first.draft.id, parseCounterCommand(corrected, second.ledger), corrected);
  assert.equal(revised.drafts[0].id, first.draft.id);
  assert.equal(revised.drafts[0].createdAt, first.draft.createdAt);
  assert.equal(revised.drafts[0].intent.amount, 800);
  assert.equal(revised.drafts[0].transcript, corrected);
  assert.equal(revised.drafts[1], second.draft);
  assert.equal(second.ledger.drafts[0].intent.amount, 1000);

  const saved = confirmDraft(revised, second.draft.id);
  const undone = undoTransaction(saved.ledger, saved.transaction.id);
  assert.equal(undone.drafts[0].intent.amount, 800);
  const discarded = discardDraft(saved.ledger, first.draft.id);
  assert.equal(discarded.drafts.length, 0);
  assert.deepEqual(discarded.transactions, [saved.transaction]);
  assert.equal(parseCounterCommand('Ankur ka kitna baaki', discarded).code, 'unknownCustomer');
  assert.throws(() => discardDraft(discarded, first.draft.id), { code: 'draftMissing' });
});

test('provisional customers stay distinct if a similarly named account is saved first', () => {
  const first = stage(createLedger(), 'Raju ke 500 likho');
  const second = stage(first.ledger, 'School wale Raju ke 600 likho');
  const choices = parseCounterCommand('Raju ne 100 wapas diye', second.ledger);
  assert.equal(choices.kind, 'ambiguous');
  assert.throws(() => stageDraft(second.ledger, choices.intent), { code: 'ambiguousCustomer' });
  const chosen = stageDraft(second.ledger, {
    ...choices.intent,
    customerId: choices.candidates[0].id,
    customerName: choices.candidates[0].name,
  }, 'Raju ne 100 wapas diye');

  const schoolSaved = confirmDraft(chosen.ledger, second.draft.id);
  assert.throws(() => confirmDraft(schoolSaved.ledger, chosen.draft.id), { code: 'creditPending' });
  const rajuSaved = confirmDraft(schoolSaved.ledger, first.draft.id);
  const paid = confirmDraft(rajuSaved.ledger, chosen.draft.id);
  assert.equal(paid.ledger.customers.length, 2);
  assert.equal(paid.transaction.customerId, rajuSaved.transaction.customerId);
  assert.notEqual(paid.transaction.customerId, schoolSaved.transaction.customerId);
  assert.equal(getCustomerBalance(paid.ledger, paid.transaction.customerId), 400);
  assert.equal(getCustomerBalance(paid.ledger, schoolSaved.transaction.customerId), 600);
});

test('a later or insufficient credit draft does not cover an earlier overpayment', () => {
  const { ledger } = record(createLedger(), 'Ankur ke 50 udhaar likho');
  const insufficient = stage(ledger, 'Ankur ke 20 likho');
  const repayment = stage(insufficient.ledger, 'Ankur ne 200 wapas diye');
  const unrelated = stage(repayment.ledger, 'Mira ke 500 likho');
  const later = stage(unrelated.ledger, 'Ankur ke 300 likho');
  assert.throws(() => confirmDraft(later.ledger, repayment.draft.id), { code: 'overpayment', balance: 50 });
  assert.equal(later.ledger.transactions.length, 1);
  const saved = confirmDraft(later.ledger, later.draft.id);
  assert.equal(confirmDraft(saved.ledger, repayment.draft.id).ledger.drafts.length, 2);
});

test('Hindi, Hinglish, and English use the selected script for new customer names', () => {
  for (const [language, transcript, name] of [
    ['hi', 'Ankur ke 500 likho', 'अंकुर'],
    ['hinglish', 'अंकुर के 500 लिखो', 'Ankur'],
    ['en', 'Add ₹500 credit for अंकुर', 'Ankur'],
  ]) {
    const credit = stage(createLedger(), transcript, language);
    const confirmed = confirmDraft(credit.ledger, credit.draft.id);
    assert.equal(credit.draft.intent.customerName, name);
    assert.equal(confirmed.ledger.customers[0].name, name);
    assert.equal(confirmed.transaction.customerName, name);
    assert.equal(confirmed.ledger.customers[0].aliases.length, 1);
  }
  assert.equal(formatCustomerName('Ankur शर्मा', 'en'), 'Ankur Sharma');
  assert.equal(formatCustomerName('Ankur शर्मा', 'hi'), 'अंकुर शर्मा');
  assert.equal(formatCustomerName('कंचन', 'hinglish'), 'Kanchan');
});

test('script and language changes keep pending and saved entries on the same account', () => {
  const credit = stage(createLedger(), 'Ankur ke 500 likho', 'hi');
  const payment = stage(credit.ledger, 'अंकुर ने 200 वापस दिए', 'hinglish');
  const lookup = parseCounterCommand('How much does Ankur owe?', payment.ledger, { language: 'en' });
  assert.equal(pendingForCustomer(payment.ledger, lookup), 2);
  assert.equal(lookup.customerName, 'Ankur');
  assert.equal(payment.draft.intent.customerId, credit.draft.intent.customerId);

  const first = confirmDraft(payment.ledger, credit.draft.id);
  const second = confirmDraft(first.ledger, payment.draft.id);
  assert.equal(second.transaction.customerId, first.transaction.customerId);
  assert.equal(first.transaction.customerName, 'अंकुर');
  assert.equal(second.transaction.customerName, 'Ankur');
  assert.equal(second.ledger.customers.length, 1);
  assert.equal(second.ledger.customers[0].name, 'अंकुर');
  assert.equal(getCustomerBalance(second.ledger, lookup.customerId), 0);
  assert.equal(getCustomerBalance(second.ledger, savedCustomerFor(second.ledger, lookup).id), 300);
});

test('lookup connects a legacy account across scripts without merging existing accounts', () => {
  const legacy = record(createLedger(), 'Ankur ke 500 udhaar likho');
  const lookup = parseCounterCommand('अंकुर का कितना बाकी है', legacy.ledger, { language: 'hi' });
  assert.equal(lookup.customerName, 'अंकुर');
  assert.equal(lookup.customerId, legacy.transaction.customerId);
  assert.equal(savedCustomerFor(legacy.ledger, lookup).name, 'Ankur');

  const other = record(createLedger(), 'Carlos ke 500 udhaar likho');
  const adjustment = stage(other.ledger, 'Carlos ne 100 wapas diye', 'hi');
  assert.equal(confirmDraft(adjustment.ledger, adjustment.draft.id).transaction.customerId, other.transaction.customerId);

  const duplicate = { id: 'legacy-hindi', name: 'अंकुर' };
  const ledger = { ...legacy.ledger, customers: [...legacy.ledger.customers, duplicate] };
  const choice = parseCounterCommand('Ankur ke 100 likho', ledger, { language: 'hinglish' });
  assert.equal(choice.kind, 'ambiguous');
  assert.deepEqual(choice.candidates.map(candidate => candidate.id), [legacy.transaction.customerId, duplicate.id]);
});

test('existing accounts store each new entry in the capture language without changing identity', () => {
  const legacy = record(createLedger(), 'Shivang Sharma ke 500 udhaar likho');
  const hindi = stage(legacy.ledger, 'शिवांग शर्मा ने 200 वापस दिए', 'hi');
  const hindiSaved = confirmDraft(hindi.ledger, hindi.draft.id);
  const english = stage(hindiSaved.ledger, 'Add 100 credit for शिवांग शर्मा', 'en');
  const englishSaved = confirmDraft(english.ledger, english.draft.id);

  assert.equal(legacy.transaction.customerName, undefined);
  assert.equal(hindi.draft.intent.customerName, 'शिवांग शर्मा');
  assert.equal(hindiSaved.transaction.customerName, 'शिवांग शर्मा');
  assert.equal(englishSaved.transaction.customerName, 'Shivang Sharma');
  assert.equal(hindiSaved.transaction.customerId, legacy.transaction.customerId);
  assert.equal(englishSaved.transaction.customerId, legacy.transaction.customerId);
  assert.deepEqual(englishSaved.ledger.customers, legacy.ledger.customers);
  assert.equal(getCustomerBalance(englishSaved.ledger, legacy.transaction.customerId), 400);
});

test('language-specific customer labels preserve known full spellings', () => {
  const customer = { name: 'जॉन सिंह', aliases: ['Singh ji', 'John Singh'] };
  assert.equal(customerNameForLanguage(customer, 'hi'), 'जॉन सिंह');
  assert.equal(customerNameForLanguage(customer, 'en'), 'John Singh');
  assert.equal(customerNameForLanguage(customer, 'hinglish'), 'John Singh');
  assert.equal(customerNameForLanguage({ name: 'Ankur Upadhyay' }, 'hi'), 'अंकुर उपाध्याय');
});

test('choosing a known account from a matching family name saves its localized full name', () => {
  const first = record(createLedger(), 'Mohan Sharma ke 500 udhaar likho');
  const second = record(first.ledger, 'Amit Sharma ke 700 udhaar likho');
  const transcript = 'शर्मा ने 100 वापस दिए';
  const choice = parseCounterCommand(transcript, second.ledger, { language: 'hi' });
  assert.equal(choice.kind, 'ambiguous');
  const { id, name } = choice.candidates[1];
  const selected = stageDraft(second.ledger, { ...choice.intent, customerId: id, customerName: name }, transcript);
  const confirmed = confirmDraft(selected.ledger, selected.draft.id);
  assert.equal(selected.draft.intent.customerName, 'अमित शर्मा');
  assert.equal(confirmed.transaction.customerName, 'अमित शर्मा');
  assert.equal(confirmed.transaction.customerId, second.transaction.customerId);
  assert.equal(getCustomerBalance(confirmed.ledger, first.transaction.customerId), 500);
  assert.equal(getCustomerBalance(confirmed.ledger, second.transaction.customerId), 600);
});

