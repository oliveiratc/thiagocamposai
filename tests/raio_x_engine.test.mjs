import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const engine = require('../raio-x-retrabalho/engine.js');
const analytics = require('../raio-x-retrabalho/analytics.js');

test('caso de referência oficial (3 pessoas, 120 min, 1/dia, 22 dias, R$ 40/h, 50%)', () => {
  const outcome = engine.calculateRework({
    category: 'financeiro',
    people: '3',
    minutesPerExecution: '120',
    frequencyMode: 'daily',
    executions: '1',
    businessDays: '22',
    hourlyRate: '40',
    reductionPct: '50'
  });

  assert.equal(outcome.valid, true);
  assert.equal(outcome.result.executionsPerMonthPerPerson, 22);
  assert.equal(outcome.result.currentHoursPerMonth, 132);
  assert.equal(outcome.result.currentMonthlyCost, 5280);
  assert.equal(outcome.result.recoverableHoursPerMonth, 66);
  assert.equal(outcome.result.potentialMonthlyValue, 2640);
  assert.equal(outcome.result.potentialAnnualValue, 31680);

  // Comparação 25%, 50%, 75%
  const byPct = Object.fromEntries(outcome.result.scenarios.map((s) => [s.reductionPct, s]));
  assert.equal(byPct[25].recoverableHoursPerMonth, 33);
  assert.equal(byPct[25].potentialMonthlyValue, 1320);
  assert.equal(byPct[25].potentialAnnualValue, 15840);
  assert.equal(byPct[50].recoverableHoursPerMonth, 66);
  assert.equal(byPct[75].recoverableHoursPerMonth, 99);
  assert.equal(byPct[75].potentialMonthlyValue, 3960);
  assert.equal(byPct[75].potentialAnnualValue, 47520);

  // Formatação pt-BR
  assert.equal(engine.formatCurrencyBRL(5280), 'R$\u00a05.280');
  assert.equal(engine.formatCurrencyBRL(2640), 'R$\u00a02.640');
  assert.equal(engine.formatCurrencyBRL(31680), 'R$\u00a031.680');
  assert.equal(engine.formatHours(66), '66 horas');
  assert.equal(engine.formatHoursCompact(132), '132 h');
});

test('frequência semanal usa fator exato 52/12 sem arredondamento intermediário', () => {
  // 2 pessoas, 30 min, 3 execuções/semana, R$ 50/h, 50%
  // exec/mês = 3 * (52/12) = 13 exato!
  const outcome = engine.calculateRework({
    people: 2,
    minutesPerExecution: 30,
    frequencyMode: 'weekly',
    executions: 3,
    hourlyRate: 50,
    reductionPct: 50
  });
  assert.equal(outcome.valid, true);
  assert.equal(outcome.result.executionsPerMonthPerPerson, 13);
  assert.equal(outcome.result.currentHoursPerMonth, 13);
  assert.equal(outcome.result.currentMonthlyCost, 650);
  assert.equal(outcome.result.recoverableHoursPerMonth, 6.5);
  assert.equal(outcome.result.potentialMonthlyValue, 325);
  assert.equal(outcome.result.potentialAnnualValue, 3900);

  // Caso não inteiro: 1 pessoa, 60 min, 1 execução/semana, R$ 100/h, 50%
  const nonInt = engine.calculateRework({
    people: 1,
    minutesPerExecution: 60,
    frequencyMode: 'weekly',
    executions: 1,
    hourlyRate: 100,
    reductionPct: 50
  });
  assert.equal(nonInt.valid, true);
  assert.ok(Math.abs(nonInt.result.executionsPerMonthPerPerson - 52 / 12) < 1e-12);
  // Se houvesse arredondamento intermediário (4,33), daria 4,33 * 100 * 0,5 * 12 = 2598 em vez de 2600!
  assert.ok(Math.abs(nonInt.result.potentialAnnualValue - 2600) < 1e-9);
});

test('percentuais extremos 0% e 100% são aceitos e precisos', () => {
  const zero = engine.calculateRework({
    people: 3, minutesPerExecution: 120, frequencyMode: 'daily', executions: 1, businessDays: 22, hourlyRate: 40, reductionPct: 0
  });
  assert.equal(zero.valid, true);
  assert.equal(zero.result.recoverableHoursPerMonth, 0);
  assert.equal(zero.result.potentialMonthlyValue, 0);
  assert.equal(zero.result.potentialAnnualValue, 0);

  const full = engine.calculateRework({
    people: 3, minutesPerExecution: 120, frequencyMode: 'daily', executions: 1, businessDays: 22, hourlyRate: 40, reductionPct: 100
  });
  assert.equal(full.valid, true);
  assert.equal(full.result.recoverableHoursPerMonth, 132);
  assert.equal(full.result.potentialMonthlyValue, 5280);
  assert.equal(full.result.potentialAnnualValue, 63360);
});

test('dias úteis editáveis impactam apenas frequência diária', () => {
  const d20 = engine.calculateRework({
    people: 1, minutesPerExecution: 60, frequencyMode: 'daily', executions: 1, businessDays: 20, hourlyRate: 100, reductionPct: 50
  });
  assert.equal(d20.valid, true);
  assert.equal(d20.result.currentHoursPerMonth, 20);
  assert.equal(d20.result.potentialMonthlyValue, 1000);
});

test('parsing monetário e numérico pt-BR aceita vírgula decimal e separador de milhar', () => {
  assert.equal(engine.parseLocaleNumber('40,50'), 40.5);
  assert.equal(engine.parseLocaleNumber('R$ 1.250,75'), 1250.75);
  assert.equal(engine.parseLocaleNumber('1,250.75'), 1250.75);
  assert.equal(engine.parseLocaleNumber('40.5'), 40.5);
  assert.equal(Number.isNaN(engine.parseLocaleNumber('abc')), true);
  assert.equal(Number.isNaN(engine.parseLocaleNumber('')), true);
  assert.equal(Number.isNaN(engine.parseLocaleNumber('1,2,3')), true);
});

test('entradas inválidas (negativos, zeros, decimais em pessoas, limites e texto) retornam erros claros', () => {
  const invalidCases = [
    { field: 'people', input: { people: 0, minutesPerExecution: 60, executions: 1, hourlyRate: 40 } },
    { field: 'people', input: { people: -2, minutesPerExecution: 60, executions: 1, hourlyRate: 40 } },
    { field: 'people', input: { people: 2.5, minutesPerExecution: 60, executions: 1, hourlyRate: 40 } },
    { field: 'minutesPerExecution', input: { people: 1, minutesPerExecution: 0, executions: 1, hourlyRate: 40 } },
    { field: 'minutesPerExecution', input: { people: 1, minutesPerExecution: 1500, executions: 1, hourlyRate: 40 } },
    { field: 'executions', input: { people: 1, minutesPerExecution: 30, executions: -1, hourlyRate: 40 } },
    { field: 'businessDays', input: { people: 1, minutesPerExecution: 30, executions: 1, businessDays: 32, hourlyRate: 40, frequencyMode: 'daily' } },
    { field: 'hourlyRate', input: { people: 1, minutesPerExecution: 30, executions: 1, hourlyRate: 0 } },
    { field: 'hourlyRate', input: { people: 1, minutesPerExecution: 30, executions: 1, hourlyRate: 'não-numérico' } },
    { field: 'reductionPct', input: { people: 1, minutesPerExecution: 30, executions: 1, hourlyRate: 40, reductionPct: 101 } },
    { field: 'reductionPct', input: { people: 1, minutesPerExecution: 30, executions: 1, hourlyRate: 40, reductionPct: -5 } }
  ];

  for (const tc of invalidCases) {
    const out = engine.calculateRework(tc.input);
    assert.equal(out.valid, false, `Esperava erro em ${tc.field}`);
    assert.ok(out.errors[tc.field], `Mensagem de erro ausente para ${tc.field}`);
  }
});

test('sugestões determinísticas existem para todas as categorias', () => {
  for (const cat of engine.VALID_CATEGORIES) {
    const sug = engine.getSuggestionsForCategory(cat);
    assert.equal(sug.key, cat);
    assert.ok(sug.items.length >= 3);
    assert.ok(sug.note.toLowerCase().includes('viabilidade'));
  }
});

test('guardrail de privacidade: URL compartilhada e cartão PNG nunca incluem dados privados', () => {
  const dirtyUrl = 'https://www.tcaicorp.online/raio-x-retrabalho?people=3&rate=40&company=ACME&email=a@b.com#secret';
  assert.equal(engine.getShareUrl(dirtyUrl), 'https://www.tcaicorp.online/raio-x-retrabalho');

  const localDirty = 'http://127.0.0.1:8080/raio-x-retrabalho/?hourlyRate=99&process=folha#abc';
  assert.equal(engine.getShareUrl(localDirty), 'http://127.0.0.1:8080/raio-x-retrabalho');

  const outcome = engine.calculateRework({
    processName: 'Folha Secreta da Empresa X',
    category: 'rh',
    people: 3,
    minutesPerExecution: 120,
    frequencyMode: 'daily',
    executions: 1,
    businessDays: 22,
    hourlyRate: 40,
    reductionPct: 50
  });

  // Padrão: valores em R$ ocultos
  const cardHidden = engine.buildShareCardModel(outcome.result, { showValues: false });
  const serializedHidden = JSON.stringify(cardHidden);
  assert.equal(cardHidden.headline, 'Minha operação pode liberar 66 horas por mês — simulação de automação de 50%');
  assert.equal(cardHidden.monthlyValueText, null);
  assert.equal(cardHidden.annualValueText, null);
  assert.ok(!serializedHidden.includes('Folha Secreta'));
  assert.ok(!serializedHidden.includes('Empresa X'));
  assert.ok(!serializedHidden.includes('40'));
  assert.ok(!serializedHidden.includes('2.640'));
  assert.ok(!serializedHidden.includes('31.680'));
  assert.ok(!serializedHidden.toLowerCase().includes('rh'));

  // Opcional: exibir valores equivalentes em R$ — ainda sem custo/hora, empresa, processo ou categoria
  const cardShown = engine.buildShareCardModel(outcome.result, { showValues: true });
  const serializedShown = JSON.stringify(cardShown);
  assert.ok(cardShown.monthlyValueText.includes('2.640'));
  assert.ok(cardShown.annualValueText.includes('31.680'));
  assert.ok(!serializedShown.includes('Folha Secreta'));
  assert.ok(!serializedShown.includes('Empresa X'));
  assert.ok(!serializedShown.includes('R$ 40'));
});

test('canais comerciais usam contato oficial e não vazam custo/hora nem nome do processo', () => {
  const outcome = engine.calculateRework({
    processName: 'Auditoria Confidencial',
    category: 'compras',
    people: 3,
    minutesPerExecution: 120,
    frequencyMode: 'daily',
    executions: 1,
    businessDays: 22,
    hourlyRate: 137.5,
    reductionPct: 50
  });
  const links = engine.buildDiagnosticLinks({
    ctaType: 'diagnostic',
    result: outcome.result,
    utms: { utm_source: 'linkedin' }
  });
  assert.ok(links.whatsappUrl.startsWith('https://wa.me/5511958325848?text='));
  assert.ok(links.mailtoUrl.startsWith('mailto:contato@tcaicorp.online?'));
  assert.ok(!links.messagePreview.includes('Auditoria Confidencial'));
  assert.ok(!links.messagePreview.includes('137'));
  assert.ok(links.messagePreview.includes('R$ 497'));
  assert.ok(links.messagePreview.includes('Origem: linkedin'));
});

test('analytics respeita consentimento, bloqueia PII e nunca emite lead_confirmed sem backend', () => {
  const store = {};
  const pushed = [];
  const fakeEnv = {
    location: { search: '?utm_source=LinkedIn&utm_campaign=RaioX_Org!&email=leak@test.com' },
    localStorage: {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { store[k] = v; }
    },
    sessionStorage: {
      getItem: (k) => store[`s_${k}`] ?? null,
      setItem: (k, v) => { store[`s_${k}`] = v; }
    },
    dataLayer: pushed
  };

  const tracker = analytics.createTracker(fakeEnv);

  // Sem consentimento -> não envia
  const blocked = tracker.track('calculator_started', { frequency_mode: 'daily', has_category: true });
  assert.equal(blocked.sent, false);
  assert.equal(blocked.reason, 'no_consent');
  assert.equal(pushed.length, 0);

  // Concede consentimento
  store.tc_lgpd_accepted = 'true';
  tracker.onConsentGranted();

  // Tentativa de enviar PII/valores numéricos deve ser descartada pela allowlist
  const sent = tracker.track('calculator_completed', {
    frequency_mode: 'daily',
    category_bucket: 'financeiro',
    reduction_bucket: '50',
    hourly_rate: 40,
    process_name: 'Folha Secreta',
    email: 'leak@test.com',
    ip: '1.2.3.4'
  });
  assert.equal(sent.sent, true);
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].utm_source, 'linkedin');
  assert.equal(pushed[0].utm_campaign, 'raiox_org');
  assert.equal('hourly_rate' in pushed[0], false);
  assert.equal('process_name' in pushed[0], false);
  assert.equal('email' in pushed[0], false);
  assert.equal('ip' in pushed[0], false);

  // lead_confirmed sem confirmação real de backend -> bloqueado
  const fakeLead = tracker.track('lead_confirmed', { channel: 'whatsapp' });
  assert.equal(fakeLead.sent, false);
  assert.equal(fakeLead.reason, 'requires_real_confirmation');
  assert.equal(pushed.length, 1);

  // onceKey deduplica calculator_started
  const s1 = tracker.track('calculator_started', { frequency_mode: 'daily', has_category: false }, { onceKey: 'start' });
  const s2 = tracker.track('calculator_started', { frequency_mode: 'daily', has_category: false }, { onceKey: 'start' });
  assert.equal(s1.sent, true);
  assert.equal(s2.sent, false);
  assert.equal(s2.reason, 'deduplicated');
});
