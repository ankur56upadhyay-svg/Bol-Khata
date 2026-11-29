const credit = String.raw`(?:udha{1,2}r(?:i)?|उधार(?:ी)?|credit)`;
const toCustomer = String.raw`(?:k[aeo](?: naam)?|के(?: नाम)?|को|का)`;
const creditAction = String.raw`(?:likho|likh do|likh de|add karo|jodo|jod do|diya|de diya|लिखो|लिख दो|जोड़ो|जोड़ दो|जोड़ो|जोड़ दो|दिया|दे दिया)`;
const writeAction = String.raw`(?:likho|likh do|likh de|add karo|jodo|jod do|लिखो|लिख दो|जोड़ो|जोड़ दो|जोड़ो|जोड़ दो)`;
const repaymentAction = String.raw`(?:[wv]a{1,2}p[aei]s(?: (?:diye?|de diye|kiye?))?|diye|de diye|de gaya|chuka(?:ye|ya| diye)|jama ki(?:ya|ye)|mil[ae]|वापस(?: (?:दिए|दिये|दिया|कर दिए|कर दिये))?|दिए|दिये|दे दिए|दे दिये|चुकाए|चुकाया|जमा किए|जमा किया|मिले|मिला)`;
const balance = String.raw`(?:udhaar baaki|udhar baaki|उधार बाकी|baaki|baki|बाकी|बाक़ी|balance|hisaab|hisab|हिसाब|due|${credit})`;
const howMuch = String.raw`(?:kitn[aei]|कितन[ाेी])`;
const tell = String.raw`(?:hai|hain|है|हैं|batao|bata do|बताओ|बता दो|dikhao|दिखाओ|dikha do|दिखा दो)`;
const recent = String.raw`(?:aur (?:aakh?iri|aakhri|last) baar kab liya tha|और (?:आखिरी|आख़िरी|आखरी) बार कब लिया था)`;

// Match the whole sentence so a stray amount in a longer utterance cannot be saved.
const commands = [
  ['credit', `(?<name>.+?) ${toCustomer} (?<amount>.+?) ${credit}(?: ${creditAction})?`],
  ['credit', `(?<name>.+?) ${toCustomer} ${credit}(?: mein| में)? (?<amount>.+?)(?: ${creditAction})?`],
  ['credit', `(?:add|record|log) (?<amount>.+?) (?:of )?${credit} (?:for|to) (?<name>.+)`],
  ['credit', `(?:add|record|log) ${credit}(?: of)? (?<amount>.+?) (?:for|to) (?<name>.+)`],
  ['repayment', `(?<name>.+?) (?:ne|se|ने|से) (?<amount>.+?) ${repaymentAction}(?: hain| hai| हैं| है)?`],
  ['repayment', `(?<name>.+?) (?:paid(?: back)?|repaid) (?<amount>.+)`],
  ['repayment', `(?:add|record|log) (?:a )?repayment(?: of)? (?<amount>.+?) (?:from|for) (?<name>.+)`],
  ['balance', `(?<name>.+?) (?:ka|ke|ki|का|के|की) (?:${howMuch} ${balance}|${balance}(?: ${howMuch})?)(?: ${tell})*(?:[,]? ${recent})?`],
  ['balance', `(?<name>.+?) (?:ka|ke|ki|का|के|की) ${howMuch} (?:rupaye|rupees|रुपये|रुपए|paise|पैसे) ${balance}(?: ${tell})*`],
  ['balance', `(?<name>.+?) (?:kitna|kitne|कितना|कितने) (?:dega|dega abhi|देगा|dene hain|देने हैं)(?: abhi| अभी)?`],
  ['balance', `(?:show|check)(?: me)? (?:(?:the )?balance (?:for|of) (?<name>.+)|(?<possessive>.+?)[’']s balance)`],
  ['balance', `how much does (?<name>.+?) owe`],
  ['credit', `(?<name>.+?) ${toCustomer} (?<amount>.+?) ${writeAction}`, true],
  ['credit', `(?:add|record|log) (?<amount>.+?) (?:for|to) (?<name>.+)`, true],
].map(([kind, pattern, requiresDefault]) => ({ kind, regex: new RegExp(`^${pattern}$`, 'iu'), requiresDefault }));

const numberNames = [
  [0, 'zero shunya शून्य'], [1, 'one ek एक'], [2, 'two do दो'], [3, 'three teen tin तीन'],
  [4, 'four char chaar चार'], [5, 'five paanch panch पांच पाँच'], [6, 'six chhe che chhah छह छः'],
  [7, 'seven saat sat सात'], [8, 'eight aath आठ'], [9, 'nine nau नौ'], [10, 'ten das दस'],
  [11, 'eleven gyarah ग्यारह'], [12, 'twelve barah बारह'], [13, 'thirteen terah तेरह'],
  [14, 'fourteen chaudah चौदह'], [15, 'fifteen pandrah पंद्रह पन्द्रह'], [16, 'sixteen solah सोलह'],
  [17, 'seventeen satrah सत्रह'], [18, 'eighteen atharah अठारह'], [19, 'nineteen unnees उन्नीस'],
  [20, 'twenty bees bis बीस'], [25, 'pachees pachis pacchis पच्चीस'], [30, 'thirty tees tis तीस'],
  [35, 'paintis पैंतीस'], [40, 'forty chalis chaalis चालीस'], [45, 'paintalis पैंतालीस'],
  [50, 'fifty pachaas pachas pacchas पचास'], [55, 'pachpan पचपन'], [60, 'sixty saath sath साठ'],
  [65, 'painsath पैंसठ'], [70, 'seventy sattar सत्तर'], [75, 'pachhattar पचहत्तर पचहतर'],
  [80, 'eighty assi अस्सी'], [85, 'pachasi पचासी'], [90, 'ninety nabbe navve नब्बे'],
  [95, 'pachanve पचानवे पचानबे'],
];
const numberWords = new Map(numberNames.flatMap(([number, words]) => words.split(' ').map(word => [word, number])));
const englishTens = new Set(['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']);
const englishUnits = new Set(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']);
const specialHundreds = new Map([
  ['sava sau', 125], ['sawa sau', 125], ['सवा सौ', 125], ['dedh sau', 150], ['डेढ़ सौ', 150],
  ['dhai sau', 250], ['dhaai sau', 250], ['ढाई सौ', 250],
]);
const currency = String.raw`(?:₹|inr|rs\.?|rupees?|rupaye|rupay|rupe|rupaiye|रुपये|रुपए|रुपया|रूपये|bucks)`;
const validName = /^[\p{L}\p{M}]+(?:[ .'’\-][\p{L}\p{M}]+)*\.?$/u;
const instructionLikeNames = /(?:^|\s)(?:aur|and|ya|ne|se|ke|hai|is|are|udhaar|udhar|credit|repayment|paise|rupaye|not|don[’']?t|mat|nahin?|और|या|ने|से|के|है|उधार|पैसे|रुपये|मत|नहीं)(?=\s|$)/iu;

const hindiNameSpellings = new Map([
  ['अंकुर', 'Ankur'], ['अङ्कुर', 'Ankur'], ['शर्मा', 'Sharma'], ['कुमार', 'Kumar'],
  ['राजू', 'Raju'], ['राम', 'Ram'], ['राहुल', 'Rahul'], ['सिंह', 'Singh'],
  ['अजय', 'Ajay'], ['अमित', 'Amit'], ['कमलेश', 'Kamlesh'], ['किरण', 'Kiran'],
  ['गोपाल', 'Gopal'], ['दीपक', 'Deepak'], ['पायल', 'Payal'], ['पूजा', 'Pooja'],
  ['गीता', 'Geeta'], ['प्रीति', 'Preeti'], ['प्रिया', 'Priya'], ['सुमन', 'Suman'],
  ['रोहित', 'Rohit'], ['मोहित', 'Mohit'], ['रवि', 'Ravi'], ['संजय', 'Sanjay'],
  ['राजेश', 'Rajesh'], ['राकेश', 'Rakesh'], ['सुरेश', 'Suresh'], ['सोनू', 'Sonu'],
  ['नेहा', 'Neha'], ['मोहन', 'Mohan'], ['सोहन', 'Sohan'], ['गुप्ता', 'Gupta'],
  ['मीरा', 'Meera'], ['सीमा', 'Seema'], ['शिवांग', 'Shivang'], ['उपाध्याय', 'Upadhyay'],
  ['जी', 'Ji'], ['वाले', 'Wale'], ['वाली', 'Wali'], ['वाला', 'Wala'],
]);
const latinNameSpellings = new Map(Array.from(hindiNameSpellings, ([hindi, latin]) => [latin.toLowerCase(), hindi]).reverse());
for (const [latin, hindi] of [['puja', 'पूजा'], ['gita', 'गीता'], ['dipak', 'दीपक'], ['priti', 'प्रीति'], ['mira', 'मीरा'], ['sima', 'सीमा']]) {
  latinNameSpellings.set(latin, hindi);
}
const hindiVowels = {
  a: ['अ', ''], aa: ['आ', 'ा'], i: ['इ', 'ि'], ee: ['ई', 'ी'], u: ['उ', 'ु'], oo: ['ऊ', 'ू'],
  ri: ['ऋ', 'ृ'], e: ['ए', 'े'], ai: ['ऐ', 'ै'], o: ['ओ', 'ो'], au: ['औ', 'ौ'],
};
const hindiConsonants = {
  k: 'क', kh: 'ख', g: 'ग', gh: 'घ', ch: 'च', chh: 'छ', j: 'ज', jh: 'झ',
  t: 'त', th: 'थ', d: 'द', dh: 'ध', n: 'न', p: 'प', ph: 'फ', b: 'ब', bh: 'भ',
  m: 'म', y: 'य', r: 'र', l: 'ल', v: 'व', sh: 'श', s: 'स', h: 'ह', f: 'फ़',
  z: 'ज़', q: 'क़', x: 'क्स', w: 'व', c: 'क',
};
const romanConsonants = new Map(Object.entries(hindiConsonants).map(([latin, hindi]) => [hindi, latin]).reverse());
for (const [hindi, latin] of Object.entries({ ङ: 'n', ञ: 'n', ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n', ष: 'sh', ळ: 'l', ड़: 'r', ढ़: 'rh', ग़: 'gh', ख़: 'kh' })) {
  romanConsonants.set(hindi, latin);
}
const romanVowels = new Map(Object.entries(hindiVowels).flatMap(([latin, letters]) =>
  letters.filter(Boolean).map(letter => [letter, { aa: 'a', ee: 'i', oo: 'u' }[latin] ?? latin])));

function romanizeWord(word) {
  if (hindiNameSpellings.has(word)) return hindiNameSpellings.get(word);
  const letters = word.replace(/ज्ञ/gu, 'ग्य').match(/\p{L}़?|\p{M}/gu) ?? [];
  return letters.map((letter, index) => {
    if (romanVowels.has(letter)) return romanVowels.get(letter);
    if (letter === 'ं' || letter === 'ँ') return /^[पफबभम]/u.test(letters[index + 1] ?? '') ? 'm' : 'n';
    if (letter === 'ः') return 'h';
    const consonant = romanConsonants.get(letter);
    if (!consonant) return '';
    const next = letters[index + 1];
    // Hindi commonly drops the unwritten final vowel.
    return consonant + (romanConsonants.has(next) || /[ंँः]/u.test(next ?? '') ? 'a' : '');
  }).join('');
}

function hindiWord(word) {
  const latin = word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (latinNameSpellings.has(latin)) return latinNameSpellings.get(latin);
  const sounds = latin.match(/chh|ch|kh|gh|jh|th|dh|ph|bh|sh|aa|ee|ii|oo|uu|ai|au|[a-z]/gu) ?? [];
  let result = '';
  let afterConsonant = false;
  for (const [index, sound] of sounds.entries()) {
    const vowel = hindiVowels[{ ii: 'ee', uu: 'oo' }[sound] ?? sound];
    if (vowel) {
      result += afterConsonant ? (sound === 'a' && index === sounds.length - 1 ? 'ा' : vowel[1]) : vowel[0];
      afterConsonant = false;
      continue;
    }
    if (sound === 'n' && /^[kgjc]/u.test(sounds[index + 1] ?? '')) {
      result += 'ं';
      afterConsonant = false;
      continue;
    }
    result += (afterConsonant ? '्' : '') + hindiConsonants[sound];
    afterConsonant = true;
  }
  return result || word;
}

export function formatCustomerName(name, language) {
  if (language === 'hi' || language === 'hi-IN') {
    return name.normalize('NFC').replace(/\p{Script=Latin}[\p{Script=Latin}\p{M}]*/gu, hindiWord);
  }
  if (language === 'en' || language === 'hinglish' || language === 'en-IN') {
    return labelName(name.normalize('NFC').replace(/\p{Script=Devanagari}+/gu, word => romanizeWord(word) || word));
  }
  return labelName(name);
}

export function createLedger() {
  return { customers: [], transactions: [] };
}

function normalizeName(name) {
  return name.normalize('NFKC').toLowerCase()
    .replace(/[.]/gu, '')
    .replace(/\b(?:waal[aei]|wal[aei])\b/gu, 'wale')
    .replace(/(^|\s)(?:वाल[ाेी])(?=\s|$)/gu, '$1वाले')
    .replace(/(?:\s+)(?:ji|जी)$/u, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

function romanIdentity(name) {
  return normalizeName(formatCustomerName(name, 'en').replace(/\p{Script=Latin}+/gu,
    word => hindiNameSpellings.get(latinNameSpellings.get(word.toLowerCase())) ?? word))
    .replace(/([aeiou])\1+/gu, '$1')
    .replace(/w/gu, 'v');
}

function nameMatches(known, incoming) {
  if (known === incoming) return true;
  const scripts = name => (name.match(/[\p{Script=Devanagari}]+|[\p{Script=Latin}]+/gu) ?? [])
    .map(word => /\p{Script=Devanagari}/u.test(word) ? 'hi' : 'en').join(' ');
  return scripts(known) !== scripts(incoming) && romanIdentity(known) === romanIdentity(incoming);
}

export function customerNameForLanguage(customer, language, preferredName) {
  if (!language) return customer.name;
  const hindi = language === 'hi' || language === 'hi-IN';
  const targetScript = hindi ? /\p{Script=Devanagari}/u : /\p{Script=Latin}/u;
  const otherScript = hindi ? /\p{Script=Latin}/u : /\p{Script=Devanagari}/u;
  const original = normalizeName(customer.name);
  const nameParts = original.split(' ').length;
  const fullNames = [customer.name, ...(customer.aliases ?? []).filter(alias => normalizeName(alias).split(' ').length === nameParts)];
  if (preferredName && nameMatches(original, normalizeName(preferredName))) fullNames.push(preferredName);
  const localized = fullNames.find(name => targetScript.test(name) && !otherScript.test(name));
  return localized ?? formatCustomerName(customer.name, language);
}

function customerMatches(ledger, name) {
  const normalizedName = normalizeName(name);
  const length = normalizedName.split(' ').length;
  return ledger.customers.filter(customer => {
    const names = [customer.name, ...(customer.aliases ?? [])].map(normalizeName);
    return names.some(known => nameMatches(known.split(' ').slice(-length).join(' '), normalizedName));
  });
}

function exactNameMatches(ledger, name, alias) {
  const normalized = [name, alias].filter(Boolean).map(normalizeName);
  return ledger.customers.filter(customer =>
    normalized.some(query => nameMatches(normalizeName(customer.name), query)));
}

function simpleNumber(text) {
  if (/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})$/u.test(text)) {
    return Number(text.replace(/,/gu, ''));
  }

  if (numberWords.has(text)) return numberWords.get(text);

  const english = text.replace(/-/gu, ' ').split(' ');
  if (english.length === 2 && englishTens.has(english[0]) && englishUnits.has(english[1])) {
    return numberWords.get(english[0]) + numberWords.get(english[1]);
  }

  return null;
}

function hundreds(text) {
  const exact = simpleNumber(text);
  if (exact !== null) return exact;
  if (specialHundreds.has(text)) return specialHundreds.get(text);

  const fractional = text.match(/^(?:saadhe|sadhe|साढ़े|sava|sawa|सवा|paune|pauna|पौने) (.+?) (?:sau|sou|सौ)$/u);
  if (fractional) {
    const count = simpleNumber(fractional[1]);
    if (count === null || count < 1 || count > 99) return null;
    if (/^(?:paune|pauna|पौने)/u.test(text)) return count * 100 - 25;
    if (/^(?:sava|sawa|सवा)/u.test(text)) return count * 100 + 25;
    return count * 100 + 50;
  }

  const match = text.match(/^(?:(.+?) )?(?:hundred|sau|sou|सौ)(?: (?:and |aur |और )?(.+))?$/u);
  if (!match) return null;

  const leading = match[1] ? simpleNumber(match[1]) : 1;
  const trailing = match[2] ? simpleNumber(match[2]) : 0;
  if (leading === null || trailing === null || leading < 1 || leading > 99 || trailing > 99) return null;
  return leading * 100 + trailing;
}

function parseAmount(value) {
  const text = value.toLowerCase()
    .replace(/[०-९]/gu, digit => String(digit.codePointAt(0) - '०'.codePointAt(0)))
    .replace(new RegExp(`^${currency}\\s*`, 'u'), '')
    .replace(new RegExp(`\\s*${currency}$`, 'u'), '')
    .trim();

  const thousands = text.match(/^(?:(.+?) )?(?:thousand|hazaar|hazar|हज़ार|हजार)(?: (?:and |aur |और )?(.+))?$/u);
  let amount = null;
  if (thousands) {
    const leading = thousands[1] ? hundreds(thousands[1]) : 1;
    const trailing = thousands[2] ? hundreds(thousands[2]) : 0;
    if (leading !== null && leading > 0 && trailing !== null && trailing < 1000) {
      amount = leading * 1000 + trailing;
    }
  } else {
    amount = hundreds(text);
  }

  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

function invalid(code, message, details) {
  return { kind: 'invalid', code, message, ...details };
}

function ledgerError(code, message, details) {
  return Object.assign(new Error(message), { code, ...details });
}

function labelName(name) {
  return name.replace(/(^|\s)(\p{Ll})/gu, (_, prefix, letter) => prefix + letter.toUpperCase());
}

export function parseCommand(text, ledger, { defaultKind, language } = {}) {
  const clean = String(text ?? '').normalize('NFKC')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[.!?।॥]+$/u, '')
    .replace(/^(?:aaj|आज|today)[,:]?\s+/iu, '')
    .trim();

  if (!clean) return invalid('empty', 'Boliye ya likhiye, jaise “Raju ke 350 udhaar likho.”');

  for (const { kind, regex, requiresDefault } of commands) {
    if (requiresDefault && defaultKind !== kind) continue;
    const groups = clean.match(regex)?.groups;
    if (!groups) continue;

    const name = (groups.name ?? groups.possessive).trim();
    if (name.length > 64 || !validName.test(name) || instructionLikeNames.test(name)) continue;

    const amount = kind === 'balance' ? undefined : parseAmount(groups.amount);
    const customerName = formatCustomerName(name, language);
    if (amount === null) {
      return invalid('amount', 'Rakam samajh nahi aayi. Ek poori rupaye ki rakam boliye, jaise 350.', { action: kind, customerName });
    }

    const matches = customerMatches(ledger, name);
    const intent = { kind, customerName };
    if (language) intent.language = language;
    if (!matches.length && customerName !== labelName(name)) intent.nameAlias = labelName(name);
    if (amount !== undefined) intent.amount = amount;

    if (matches.length > 1) {
      return {
        kind: 'ambiguous',
        customerName: intent.customerName,
        candidates: matches.map(({ id, name: customerName }) => ({ id, name: customerName })),
        intent,
      };
    }

    if (matches.length === 1) {
      intent.customerId = matches[0].id;
      intent.customerName = customerNameForLanguage(matches[0], language, labelName(name));
      if (intent.customerName !== matches[0].name) intent.nameAlias = matches[0].name;
    } else if (kind !== 'credit') {
      return invalid('unknownCustomer', `${customerName} ka koi hisaab nahi mila. Naam dobara boliye.`, { action: kind, customerName });
    }

    return intent;
  }

  return invalid('unclear', 'Naam aur kaam saaf boliye. Jaise “Raju ne 200 wapas diye” ya “Raju ka kitna baaki hai?”');
}

function uniqueId(prefix, rows) {
  let id;
  do {
    const suffix = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    id = `${prefix}-${suffix}`;
  } while (rows.some(row => row.id === id));
  return id;
}

export function getCustomerBalance(ledger, customerId) {
  return ledger.transactions.reduce((total, transaction) => {
    if (transaction.voided || transaction.customerId !== customerId) return total;
    return total + (transaction.kind === 'credit' ? transaction.amount : -transaction.amount);
  }, 0);
}

function validateTransaction(intent) {
  if (!intent || (intent.kind !== 'credit' && intent.kind !== 'repayment')) {
    throw ledgerError('unclear', 'Pehle udhaar ya payment ki entry dijiye.');
  }
  if (!Number.isSafeInteger(intent.amount) || intent.amount <= 0) {
    throw ledgerError('amount', 'Ek poori rupaye ki rakam dijiye.');
  }

  const name = String(intent.customerName ?? '').trim();
  if (!name || name.length > 64 || !validName.test(name) || instructionLikeNames.test(name)) {
    throw ledgerError('customerName', 'Customer ka naam dijiye.');
  }
  return name;
}

export function applyTransaction(ledger, intent, { now = new Date(), id, customerId = intent?.customerId, exactName = false } = {}) {
  const name = validateTransaction(intent);
  const matches = exactName ? exactNameMatches(ledger, name, intent.nameAlias)
    : customerMatches(ledger, intent.nameAlias ?? name);
  let customer = customerId ? ledger.customers.find(row => row.id === customerId) : matches[0];
  let customers = ledger.customers;

  if (customerId && (!customer || !matches.some(match => match.id === customerId))) {
    throw ledgerError('customerMissing', 'Chuna hua customer nahi mila. Dobara naam boliye.');
  }
  if (!customerId && matches.length > 1) {
    throw ledgerError('ambiguousCustomer', 'Is naam ke ek se zyada customer mile. Pehle sahi customer chuniye.');
  }
  if (!customer && intent.kind === 'repayment') {
    throw ledgerError('unknownCustomer', 'Is customer ka udhaar nahi mila.', { customerName: name });
  }
  if (!customer) {
    customer = { id: uniqueId('customer', customers), name: labelName(name) };
    if (intent.nameAlias && validName.test(intent.nameAlias) && intent.nameAlias !== customer.name) {
      customer.aliases = [intent.nameAlias];
    }
    customers = [...customers, customer];
  }

  const currentBalance = getCustomerBalance(ledger, customer.id);
  if (intent.kind === 'repayment' && intent.amount > currentBalance) {
    throw ledgerError('overpayment', `Payment baaki ₹${currentBalance.toLocaleString('en-IN')} se zyada hai. Rakam check kijiye.`, { balance: currentBalance });
  }
  if (intent.kind === 'credit' && !Number.isSafeInteger(currentBalance + intent.amount)) {
    throw ledgerError('amountTooLarge', 'Yeh rakam bahut badi hai. Rakam check kijiye.');
  }

  const timestamp = new Date(typeof now === 'function' ? now() : now);
  if (Number.isNaN(timestamp.getTime())) throw ledgerError('invalidDate', 'Entry ki tareekh galat hai.');
  if (id !== undefined && (typeof id !== 'string' || !id || ledger.transactions.some(row => row.id === id))) {
    throw ledgerError('duplicateEntry', 'Yeh entry pehle se save hai.');
  }

  const transaction = {
    id: id ?? uniqueId('entry', ledger.transactions),
    customerId: customer.id,
    kind: intent.kind,
    amount: intent.amount,
    createdAt: timestamp.toISOString(),
  };
  if (intent.language) transaction.customerName = customerNameForLanguage(customer, intent.language, name);
  return { ledger: { ...ledger, customers, transactions: [...ledger.transactions, transaction] }, transaction };
}

export function undoTransaction(ledger, transactionId) {
  const target = ledger.transactions.find(row => row.id === transactionId);
  if (!target) throw ledgerError('entryMissing', 'Undo karne ke liye entry nahi mili.');
  if (target.voided) return ledger;

  const transactions = ledger.transactions.map(row => row.id === transactionId ? { ...row, voided: true } : row);
  let total = 0;
  for (const transaction of transactions) {
    if (transaction.customerId !== target.customerId || transaction.voided) continue;
    total += transaction.kind === 'credit' ? transaction.amount : -transaction.amount;
    if (!Number.isSafeInteger(total) || total < 0) {
      throw ledgerError('undoConflict', 'Is entry ko undo karne se baad ka hisaab galat hoga.');
    }
  }

  return { ...ledger, transactions };
}

const draftsOf = ledger => ledger.drafts ?? [];
const pendingId = name => `pending:${normalizeName(name)}`;
const isProvisional = intent => intent.customerId?.startsWith('pending:');

export function savedCustomerFor(ledger, intent) {
  if (intent.customerId && !isProvisional(intent)) {
    return ledger.customers.find(customer => customer.id === intent.customerId);
  }
  const matches = exactNameMatches(ledger, intent.customerName, intent.nameAlias);
  return matches.length === 1 ? matches[0] : undefined;
}

function customerKey(ledger, intent) {
  return savedCustomerFor(ledger, intent)?.id ?? intent.customerId ?? pendingId(intent.customerName);
}

function counterCustomers(ledger) {
  const provisional = new Map();
  for (const { intent } of draftsOf(ledger)) {
    if (intent.kind !== 'credit' || !isProvisional(intent) || exactNameMatches(ledger, intent.customerName, intent.nameAlias).length) continue;
    if (!provisional.has(intent.customerId)) {
      provisional.set(intent.customerId, { id: intent.customerId, name: intent.customerName, aliases: [] });
    }
    const customer = provisional.get(intent.customerId);
    for (const alias of [intent.customerName, intent.nameAlias]) {
      if (alias && alias !== customer.name && !customer.aliases.includes(alias)) customer.aliases.push(alias);
    }
  }
  return [...ledger.customers, ...provisional.values()];
}

export function parseCounterCommand(text, ledger, { language } = {}) {
  return parseCommand(text, { ...ledger, customers: counterCustomers(ledger) }, { defaultKind: 'credit', language });
}

function draftIntent(ledger, intent) {
  const name = validateTransaction(intent);
  if (intent.customerId && !isProvisional(intent)) {
    const customer = customerMatches(ledger, intent.nameAlias ?? name).find(candidate => candidate.id === intent.customerId);
    if (!customer) throw ledgerError('customerMissing', 'Chuna hua customer nahi mila. Dobara naam boliye.');
    const customerName = customerNameForLanguage(customer, intent.language, name);
    const stored = { kind: intent.kind, customerName, customerId: customer.id, amount: intent.amount };
    if (intent.language) stored.language = intent.language;
    if (customerName !== customer.name) stored.nameAlias = customer.name;
    return stored;
  }

  if (!intent.customerId && customerMatches({ customers: counterCustomers(ledger) }, name).length > 1) {
    throw ledgerError('ambiguousCustomer', 'Is naam ke ek se zyada customer mile. Pehle sahi customer chuniye.');
  }
  const customerId = intent.customerId ?? pendingId(name);
  const stored = { kind: intent.kind, customerName: formatCustomerName(name, intent.language), customerId, amount: intent.amount };
  if (intent.language) stored.language = intent.language;
  if (intent.nameAlias && validName.test(intent.nameAlias)) stored.nameAlias = intent.nameAlias;
  const hasPendingCredit = draftsOf(ledger).some(draft => draft.intent.kind === 'credit'
    && customerKey(ledger, draft.intent) === customerKey(ledger, stored));
  if (intent.kind === 'repayment' && !savedCustomerFor(ledger, stored) && !hasPendingCredit) {
    throw ledgerError('unknownCustomer', 'Is customer ka udhaar nahi mila.', { customerName: name });
  }
  return stored;
}

function draftIndex(ledger, id) {
  const index = draftsOf(ledger).findIndex(draft => draft.id === id);
  if (index === -1) throw ledgerError('draftMissing', 'Yeh pending entry nahi mili.');
  return index;
}

export function stageDraft(ledger, intent, transcript) {
  const drafts = draftsOf(ledger);
  const draft = {
    id: uniqueId('draft', drafts),
    intent: draftIntent(ledger, intent),
    transcript: String(transcript ?? '').trim(),
    createdAt: new Date().toISOString(),
  };
  return { ledger: { ...ledger, drafts: [...drafts, draft] }, draft };
}

export function reviseDraft(ledger, id, intent, transcript) {
  const drafts = draftsOf(ledger);
  const index = draftIndex(ledger, id);
  const remaining = drafts.filter(draft => draft.id !== id);
  const amended = {
    ...drafts[index],
    intent: draftIntent({ ...ledger, drafts: remaining }, intent),
    transcript: String(transcript ?? drafts[index].transcript).trim(),
  };
  return { ...ledger, drafts: drafts.map((draft, position) => position === index ? amended : draft) };
}

export function discardDraft(ledger, id) {
  draftIndex(ledger, id);
  return { ...ledger, drafts: draftsOf(ledger).filter(draft => draft.id !== id) };
}

export function pendingForCustomer(ledger, intent) {
  const identity = customerKey(ledger, intent);
  return draftsOf(ledger).filter(draft => customerKey(ledger, draft.intent) === identity).length;
}

export function confirmDraft(ledger, id) {
  const drafts = draftsOf(ledger);
  const index = draftIndex(ledger, id);
  const draft = drafts[index];
  const intent = draft.intent;
  const customer = savedCustomerFor(ledger, intent);
  const exactName = isProvisional(intent);
  if (intent.kind === 'repayment') {
    const saved = customer ? getCustomerBalance(ledger, customer.id) : 0;
    const identity = customerKey(ledger, intent);
    const earlierCredits = drafts.slice(0, index).filter(entry => entry.intent.kind === 'credit'
      && customerKey(ledger, entry.intent) === identity);
    const possible = earlierCredits.reduce((total, entry) => total + BigInt(entry.intent.amount), BigInt(saved));
    if (intent.amount > saved && possible >= BigInt(intent.amount)) {
      throw ledgerError('creditPending', 'Pehle is customer ka pending udhaar jodein.', { customerName: intent.customerName, balance: saved });
    }
  }
  const customerId = exactName ? customer?.id : intent.customerId;
  const { ledger: saved, transaction } = applyTransaction(ledger, { ...intent, customerId }, {
    id: `entry-${draft.id}`, now: draft.createdAt, exactName,
  });
  return { ledger: discardDraft(saved, id), transaction };
}
