/**
 * Motor determinístico do Raio-X do Retrabalho — TCAI Corp.
 * Executa 100% no navegador (zero backend, zero IA paga, zero armazenamento remoto).
 * Compatível com browser (window.RaioXEngine) e Node.js (import/require para testes).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RaioXEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_BUSINESS_DAYS = 22;
  const WEEKS_PER_MONTH = 52 / 12;
  const STANDARD_SCENARIOS = [25, 50, 75];
  const DEFAULT_REDUCTION_PCT = 50;
  const CANONICAL_TOOL_URL = 'https://www.tcaicorp.online/raio-x-retrabalho';

  /**
   * Canais comerciais oficiais documentados no repositório da TCAI Corp
   * (contact.html, index.html, llms.txt e openspec/specs/institucional/spec.md).
   */
  const OFFICIAL_COMMERCIAL_CHANNELS = Object.freeze({
    whatsappNumber: '5511958325848',
    whatsappDisplay: '+55 (11) 95832-5848',
    email: 'contato@tcaicorp.online',
    linkedin: 'https://www.linkedin.com/in/thiagocampossp/'
  });

  const LIMITS = Object.freeze({
    people: { min: 1, max: 10000 },
    minutesPerExecution: { min: 0.5, max: 1440 },
    executions: { min: 0.1, max: 10000 },
    businessDays: { min: 1, max: 31 },
    hourlyRate: { min: 0.01, max: 100000 },
    reductionPct: { min: 0, max: 100 }
  });

  const VALID_CATEGORIES = Object.freeze([
    'financeiro',
    'compras',
    'rh',
    'atendimento',
    'ti',
    'outros'
  ]);

  const CATEGORY_LABELS = Object.freeze({
    financeiro: 'Financeiro',
    compras: 'Compras e Suprimentos',
    rh: 'Recursos Humanos',
    atendimento: 'Atendimento e Suporte',
    ti: 'TI e Operações',
    outros: 'Outros processos'
  });

  const CATEGORY_SUGGESTIONS = Object.freeze({
    financeiro: Object.freeze({
      title: 'Frentes comuns para avaliar no Financeiro',
      note: 'Sugestões educativas baseadas em rotinas frequentes. A viabilidade técnica depende dos sistemas e regras do seu processo.',
      items: Object.freeze([
        'Conciliação bancária e conferência entre extratos, ERP e planilhas de controle.',
        'Consolidação recorrente de relatórios de fluxo de caixa, contas a pagar e receber.',
        'Validação de lançamentos, notas fiscais e comprovantes antes da aprovação.'
      ])
    }),
    compras: Object.freeze({
      title: 'Frentes comuns para avaliar em Compras e Suprimentos',
      note: 'Sugestões educativas baseadas em rotinas frequentes. A viabilidade técnica depende dos sistemas e regras do seu processo.',
      items: Object.freeze([
        'Conferência cadastral de fornecedores, certidões e itens antes de homologar pedidos.',
        'Organização e comparação de cotações recebidas em formatos diferentes.',
        'Acompanhamento de aprovações, emissão de pedidos e checagem de divergências na entrega.'
      ])
    }),
    rh: Object.freeze({
      title: 'Frentes comuns para avaliar em Recursos Humanos',
      note: 'Sugestões educativas baseadas em rotinas frequentes. A viabilidade técnica depende dos sistemas e regras do seu processo.',
      items: Object.freeze([
        'Conferência de checklists documentais em processos de admissão e desligamento.',
        'Validação de apontamentos de ponto, férias e planilhas de benefícios.',
        'Triagem inicial e roteamento de solicitações internas recorrentes de colaboradores.'
      ])
    }),
    atendimento: Object.freeze({
      title: 'Frentes comuns para avaliar em Atendimento e Suporte',
      note: 'Sugestões educativas baseadas em rotinas frequentes. A viabilidade técnica depende dos sistemas e regras do seu processo.',
      items: Object.freeze([
        'Triagem, classificação e roteamento inicial de chamados por assunto ou prioridade.',
        'Atualizações padronizadas de status e coleta de informações básicas antes do atendimento humano.',
        'Consolidação de solicitações oriundas de múltiplos canais em uma fila única.'
      ])
    }),
    ti: Object.freeze({
      title: 'Frentes comuns para avaliar em TI e Operações',
      note: 'Sugestões educativas baseadas em rotinas frequentes. A viabilidade técnica depende dos sistemas e regras do seu processo.',
      items: Object.freeze([
        'Padronização de requisições de acesso, provisionamento e desligamento de usuários.',
        'Consolidação de alertas, logs e indicadores operacionais em rotinas programadas.',
        'Categorização de incidentes recorrentes e execução assistida de checklists técnicos.'
      ])
    }),
    outros: Object.freeze({
      title: 'Frentes comuns para avaliar em processos operacionais',
      note: 'Sugestões educativas baseadas em rotinas frequentes. A viabilidade técnica depende dos sistemas e regras do seu processo.',
      items: Object.freeze([
        'Transferência manual de dados entre planilhas, formulários e sistemas corporativos.',
        'Validação repetitiva de regras de preenchimento, prazos e aprovações internas.',
        'Notificações periódicas, geração de resumos operacionais e controle de pendências.'
      ])
    })
  });

  /**
   * Converte string numérica em formato pt-BR ou en-US para número finito.
   * Exemplos aceitos: "40", "40,5", "40.5", "1.250,75", "1,250.75", "R$ 40,00".
   */
  function parseLocaleNumber(raw) {
    if (typeof raw === 'number') {
      return Number.isFinite(raw) ? raw : NaN;
    }
    if (typeof raw !== 'string') {
      return NaN;
    }
    const cleaned = raw.replace(/R\$/gi, '').replace(/%/g, '').replace(/\s+/g, '').trim();
    if (!cleaned) {
      return NaN;
    }
    if (!/^[+-]?[\d.,]+$/.test(cleaned)) {
      return NaN;
    }

    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    let normalized = cleaned;

    if (lastComma !== -1 && lastDot !== -1) {
      if (lastComma > lastDot) {
        // Padrão pt-BR: 1.250,75
        normalized = cleaned.replace(/\./g, '').replace(',', '.');
      } else {
        // Padrão en-US: 1,250.75
        normalized = cleaned.replace(/,/g, '');
      }
    } else if (lastComma !== -1) {
      // Apenas vírgula: se houver 1 vírgula, trata como decimal; caso contrário, rejeita formato ambíguo
      const commas = cleaned.split(',').length - 1;
      if (commas > 1) return NaN;
      normalized = cleaned.replace(',', '.');
    } else if (lastDot !== -1) {
      // Apenas ponto: se houver múltiplos pontos, assume separador de milhar (ex.: 1.000.000)
      const dots = cleaned.split('.').length - 1;
      if (dots > 1) {
        if (!/^[+-]?\d{1,3}(\.\d{3})+$/.test(cleaned)) return NaN;
        normalized = cleaned.replace(/\./g, '');
      }
    }

    const value = Number(normalized);
    return Number.isFinite(value) ? value : NaN;
  }

  /**
   * Normaliza a categoria informada pelo usuário para um enum seguro.
   */
  function resolveCategory(rawCategory) {
    if (typeof rawCategory !== 'string') {
      return '';
    }
    const key = rawCategory.trim().toLowerCase();
    return VALID_CATEGORIES.includes(key) ? key : '';
  }

  /**
   * Valida todas as entradas da calculadora e retorna valores normalizados ou erros por campo.
   */
  function validateInputs(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const errors = {};

    const frequencyMode = input.frequencyMode === 'weekly' ? 'weekly' : 'daily';
    if (input.frequencyMode !== undefined && input.frequencyMode !== 'daily' && input.frequencyMode !== 'weekly') {
      errors.frequencyMode = 'Escolha uma frequência válida: por dia ou por semana.';
    }

    const people = parseLocaleNumber(input.people);
    if (!Number.isFinite(people)) {
      errors.people = 'Informe o número de pessoas que realizam a tarefa.';
    } else if (people <= 0) {
      errors.people = 'O número de pessoas deve ser maior que zero.';
    } else if (!Number.isInteger(people)) {
      errors.people = 'Informe um número inteiro de pessoas.';
    } else if (people < LIMITS.people.min || people > LIMITS.people.max) {
      errors.people = `Informe um número entre ${LIMITS.people.min} e ${LIMITS.people.max.toLocaleString('pt-BR')}.`;
    }

    const minutesPerExecution = parseLocaleNumber(input.minutesPerExecution);
    if (!Number.isFinite(minutesPerExecution)) {
      errors.minutesPerExecution = 'Informe o tempo médio de cada execução em minutos.';
    } else if (minutesPerExecution <= 0) {
      errors.minutesPerExecution = 'O tempo por execução deve ser maior que zero.';
    } else if (minutesPerExecution < LIMITS.minutesPerExecution.min || minutesPerExecution > LIMITS.minutesPerExecution.max) {
      errors.minutesPerExecution = `Informe um tempo entre ${formatDecimalPlain(LIMITS.minutesPerExecution.min)} e ${LIMITS.minutesPerExecution.max.toLocaleString('pt-BR')} minutos.`;
    }

    const executions = parseLocaleNumber(input.executions);
    if (!Number.isFinite(executions)) {
      errors.executions = frequencyMode === 'weekly'
        ? 'Informe quantas execuções cada pessoa realiza por semana.'
        : 'Informe quantas execuções cada pessoa realiza por dia.';
    } else if (executions <= 0) {
      errors.executions = 'A frequência de execuções deve ser maior que zero.';
    } else if (executions < LIMITS.executions.min || executions > LIMITS.executions.max) {
      errors.executions = `Informe um valor entre ${formatDecimalPlain(LIMITS.executions.min)} e ${LIMITS.executions.max.toLocaleString('pt-BR')}.`;
    }

    const businessDaysRaw = input.businessDays === '' || input.businessDays === undefined || input.businessDays === null
      ? DEFAULT_BUSINESS_DAYS
      : parseLocaleNumber(input.businessDays);

    if (frequencyMode === 'daily') {
      if (!Number.isFinite(businessDaysRaw)) {
        errors.businessDays = 'Informe um número válido de dias úteis por mês.';
      } else if (businessDaysRaw <= 0) {
        errors.businessDays = 'Os dias úteis por mês devem ser maiores que zero.';
      } else if (!Number.isInteger(businessDaysRaw) || businessDaysRaw < LIMITS.businessDays.min || businessDaysRaw > LIMITS.businessDays.max) {
        errors.businessDays = `Informe um número inteiro entre ${LIMITS.businessDays.min} e ${LIMITS.businessDays.max} dias úteis.`;
      }
    }

    const hourlyRate = parseLocaleNumber(input.hourlyRate);
    if (!Number.isFinite(hourlyRate)) {
      errors.hourlyRate = 'Informe o custo médio da hora de trabalho em reais.';
    } else if (hourlyRate <= 0) {
      errors.hourlyRate = 'O custo médio da hora deve ser maior que zero.';
    } else if (hourlyRate < LIMITS.hourlyRate.min || hourlyRate > LIMITS.hourlyRate.max) {
      errors.hourlyRate = `Informe um custo/hora entre R$ 0,01 e R$ ${LIMITS.hourlyRate.max.toLocaleString('pt-BR')}.`;
    }

    const reductionRaw = input.reductionPct === '' || input.reductionPct === undefined || input.reductionPct === null
      ? DEFAULT_REDUCTION_PCT
      : parseLocaleNumber(input.reductionPct);

    if (!Number.isFinite(reductionRaw)) {
      errors.reductionPct = 'Informe um percentual de redução entre 0% e 100%.';
    } else if (reductionRaw < LIMITS.reductionPct.min || reductionRaw > LIMITS.reductionPct.max) {
      errors.reductionPct = 'O percentual hipotético deve estar entre 0% e 100%.';
    }

    const category = resolveCategory(input.category);
    const processName = typeof input.processName === 'string'
      ? input.processName.trim().slice(0, 80)
      : '';

    const valid = Object.keys(errors).length === 0;
    return {
      valid,
      errors,
      normalized: valid ? {
        processName,
        category,
        people,
        minutesPerExecution,
        frequencyMode,
        executions,
        businessDays: frequencyMode === 'daily' ? businessDaysRaw : DEFAULT_BUSINESS_DAYS,
        hourlyRate,
        reductionPct: reductionRaw
      } : null
    };
  }

  /**
   * Calcula um único cenário mantendo precisão total em ponto flutuante.
   * Nenhum arredondamento intermediário é aplicado.
   */
  function computeMetrics(normalized, reductionPct) {
    const executionsPerMonthPerPerson = normalized.frequencyMode === 'weekly'
      ? normalized.executions * WEEKS_PER_MONTH
      : normalized.executions * normalized.businessDays;

    const currentHoursPerMonth =
      normalized.people * (normalized.minutesPerExecution / 60) * executionsPerMonthPerPerson;

    const currentMonthlyCost = currentHoursPerMonth * normalized.hourlyRate;
    const recoverableHoursPerMonth = currentHoursPerMonth * (reductionPct / 100);
    const potentialMonthlyValue = recoverableHoursPerMonth * normalized.hourlyRate;
    const potentialAnnualValue = potentialMonthlyValue * 12;

    return {
      reductionPct,
      executionsPerMonthPerPerson,
      currentHoursPerMonth,
      currentMonthlyCost,
      recoverableHoursPerMonth,
      potentialMonthlyValue,
      potentialAnnualValue
    };
  }

  /**
   * Executa o cálculo completo (resultado selecionado + comparação 25%, 50% e 75% + sugestões).
   */
  function calculateRework(rawInputs) {
    const validation = validateInputs(rawInputs);
    if (!validation.valid) {
      return {
        valid: false,
        errors: validation.errors,
        result: null
      };
    }

    const normalized = validation.normalized;
    const selected = computeMetrics(normalized, normalized.reductionPct);
    const scenarios = STANDARD_SCENARIOS.map((pct) => computeMetrics(normalized, pct));
    const suggestions = getSuggestionsForCategory(normalized.category);

    return {
      valid: true,
      errors: {},
      inputs: normalized,
      result: {
        ...selected,
        scenarios,
        suggestions,
        categoryKey: normalized.category || 'outros',
        categoryLabel: normalized.category ? CATEGORY_LABELS[normalized.category] : 'Processo geral'
      }
    };
  }

  function getSuggestionsForCategory(categoryKey) {
    const safeKey = resolveCategory(categoryKey) || 'outros';
    return {
      key: safeKey,
      label: CATEGORY_LABELS[safeKey],
      ...CATEGORY_SUGGESTIONS[safeKey]
    };
  }

  function formatDecimalPlain(value, maxDecimals = 2) {
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: maxDecimals
    }).format(value);
  }

  function hasSignificantCents(value) {
    const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
    return Math.abs(rounded - Math.round(rounded)) > 0.001;
  }

  function formatCurrencyBRL(value, options) {
    const safe = Number.isFinite(value) ? value : 0;
    const forceDecimals = options && options.forceDecimals === true;
    const showDecimals = forceDecimals || hasSignificantCents(safe);
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0
    }).format(safe);
  }

  function formatHours(value, options) {
    const safe = Number.isFinite(value) ? value : 0;
    const maxDecimals = options && Number.isInteger(options.maxDecimals) ? options.maxDecimals : 1;
    const rounded = Math.round((safe + Number.EPSILON) * Math.pow(10, maxDecimals)) / Math.pow(10, maxDecimals);
    const text = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: maxDecimals
    }).format(rounded);
    return `${text} ${Math.abs(rounded) === 1 ? 'hora' : 'horas'}`;
  }

  function formatHoursCompact(value) {
    const safe = Number.isFinite(value) ? value : 0;
    const rounded = Math.round((safe + Number.EPSILON) * 10) / 10;
    return `${new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1
    }).format(rounded)} h`;
  }

  function formatPercent(value) {
    const safe = Number.isFinite(value) ? value : 0;
    return `${new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1
    }).format(safe)}%`;
  }

  /**
   * Garante que a URL compartilhada aponte apenas para a calculadora,
   * sem query strings, hash ou dados preenchidos pelo usuário.
   */
  function getShareUrl(currentHref) {
    if (typeof currentHref === 'string' && currentHref.trim()) {
      try {
        const parsed = new URL(currentHref);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          const isProduction = parsed.hostname === 'www.tcaicorp.online' || parsed.hostname === 'tcaicorp.online';
          if (isProduction) {
            return CANONICAL_TOOL_URL;
          }
          const cleanPath = parsed.pathname.replace(/index\.html$/i, '').replace(/\/+$/, '') || '/raio-x-retrabalho';
          return `${parsed.origin}${cleanPath}`;
        }
      } catch (e) {
        // fallback para URL canônica oficial
      }
    }
    return CANONICAL_TOOL_URL;
  }

  /**
   * Monta um modelo estritamente higienizado para o cartão PNG compartilhável.
   * Allowlist rígida: nunca inclui nome da empresa, processo, categoria, custo/hora,
   * salários, quantidade de pessoas, e-mail ou qualquer dado pessoal.
   */
  function buildShareCardModel(result, options) {
    const showValues = Boolean(options && options.showValues === true);
    const hours = result && Number.isFinite(result.recoverableHoursPerMonth) ? result.recoverableHoursPerMonth : 0;
    const pct = result && Number.isFinite(result.reductionPct) ? result.reductionPct : DEFAULT_REDUCTION_PCT;
    const monthlyValue = result && Number.isFinite(result.potentialMonthlyValue) ? result.potentialMonthlyValue : 0;
    const annualValue = result && Number.isFinite(result.potentialAnnualValue) ? result.potentialAnnualValue : 0;

    const hoursLabel = formatHours(hours);
    const pctLabel = formatPercent(pct);

    return Object.freeze({
      brand: 'TCAI Corp',
      toolName: 'Raio-X do Retrabalho',
      headline: `Minha operação pode liberar ${hoursLabel} por mês — simulação de automação de ${pctLabel}`,
      hoursText: formatHoursCompact(hours),
      reductionText: pctLabel,
      showValues,
      monthlyValueText: showValues ? formatCurrencyBRL(monthlyValue) : null,
      annualValueText: showValues ? formatCurrencyBRL(annualValue) : null,
      disclaimer: 'Estimativa hipotética com base nos parâmetros simulados. Não representa economia garantida.',
      urlDisplay: 'www.tcaicorp.online/raio-x-retrabalho',
      shareUrl: CANONICAL_TOOL_URL
    });
  }

  /**
   * Constrói os links voluntários de contato comercial (WhatsApp oficial e e-mail alternativo).
   * Não dispara nenhum envio automático; apenas prepara a mensagem para revisão do usuário.
   * Por privacidade, não inclui custo/hora, salários, nome da empresa ou texto livre sensível.
   */
  function buildDiagnosticLinks(options) {
    const ctaType = options && options.ctaType === 'understand' ? 'understand' : 'diagnostic';
    const result = options && options.result ? options.result : null;
    const categoryKey = result && result.categoryKey ? resolveCategory(result.categoryKey) : '';
    const categoryText = categoryKey ? CATEGORY_LABELS[categoryKey] : '';
    const utmSource = options && options.utms && typeof options.utms.utm_source === 'string'
      ? options.utms.utm_source.replace(/[^a-z0-9_-]/gi, '').slice(0, 40)
      : '';

    const intro = ctaType === 'understand'
      ? 'Olá, TCAI Corp! Fiz uma simulação no Raio-X do Retrabalho e gostaria de entender melhor o meu resultado.'
      : 'Olá, TCAI Corp! Fiz uma simulação no Raio-X do Retrabalho e gostaria de solicitar o diagnóstico de um processo (R$ 497).';

    const summaryLines = [intro];
    if (result && Number.isFinite(result.currentHoursPerMonth)) {
      const parts = [
        `Cenário simulado: ${formatPercent(result.reductionPct)} de redução hipotética`,
        `Esforço mensal estimado: ${formatHoursCompact(result.currentHoursPerMonth)}`,
        `Capacidade potencialmente liberada: ${formatHoursCompact(result.recoverableHoursPerMonth)}/mês`
      ];
      if (categoryText) {
        parts.unshift(`Área: ${categoryText}`);
      }
      summaryLines.push('');
      summaryLines.push(parts.join(' | '));
    }
    if (utmSource) {
      summaryLines.push(`Origem: ${utmSource}`);
    }
    summaryLines.push('');
    summaryLines.push('Podemos agendar uma conversa inicial?');

    const message = summaryLines.join('\n');
    const subject = ctaType === 'understand'
      ? 'Dúvida sobre resultado — Raio-X do Retrabalho'
      : 'Solicitação de Diagnóstico (R$ 497) — Raio-X do Retrabalho';

    return {
      whatsappUrl: `https://wa.me/${OFFICIAL_COMMERCIAL_CHANNELS.whatsappNumber}?text=${encodeURIComponent(message)}`,
      mailtoUrl: `mailto:${OFFICIAL_COMMERCIAL_CHANNELS.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`,
      whatsappDisplay: OFFICIAL_COMMERCIAL_CHANNELS.whatsappDisplay,
      email: OFFICIAL_COMMERCIAL_CHANNELS.email,
      messagePreview: message
    };
  }

  return {
    DEFAULT_BUSINESS_DAYS,
    WEEKS_PER_MONTH,
    STANDARD_SCENARIOS,
    DEFAULT_REDUCTION_PCT,
    CANONICAL_TOOL_URL,
    OFFICIAL_COMMERCIAL_CHANNELS,
    LIMITS,
    VALID_CATEGORIES,
    CATEGORY_LABELS,
    CATEGORY_SUGGESTIONS,
    parseLocaleNumber,
    resolveCategory,
    validateInputs,
    calculateRework,
    getSuggestionsForCategory,
    formatCurrencyBRL,
    formatHours,
    formatHoursCompact,
    formatPercent,
    getShareUrl,
    buildShareCardModel,
    buildDiagnosticLinks
  };
});
