/**
 * Controlador de UI do Raio-X do Retrabalho — TCAI Corp.
 * Totalmente client-side, acessível (WCAG 2.1 AA), seguro contra XSS (textContent).
 */
(function () {
  'use strict';

  const engine = window.RaioXEngine;
  const analyticsMod = window.RaioXAnalytics;
  const shareCardMod = window.RaioXShareCard;

  if (!engine || !analyticsMod || !shareCardMod) {
    return;
  }

  const tracker = analyticsMod.createTracker(window);

  const state = {
    frequencyMode: 'daily',
    reductionPct: engine.DEFAULT_REDUCTION_PCT,
    lastResult: null,
    showValuesInCard: false,
    renderVersion: 0
  };

  // Elementos do DOM
  const form = document.getElementById('rework-form');
  const processNameInput = document.getElementById('process-name');
  const categorySelect = document.getElementById('process-category');
  const peopleInput = document.getElementById('people-count');
  const minutesInput = document.getElementById('minutes-per-execution');
  const executionsInput = document.getElementById('executions-count');
  const executionsLabel = document.getElementById('executions-label');
  const executionsHelp = document.getElementById('executions-help');
  const businessDaysWrapper = document.getElementById('business-days-wrapper');
  const businessDaysInput = document.getElementById('business-days');
  const hourlyRateInput = document.getElementById('hourly-rate');
  const reductionRange = document.getElementById('reduction-range');
  const reductionInput = document.getElementById('reduction-pct');
  const scenarioButtons = document.querySelectorAll('[data-scenario-pct]');
  const freqButtons = document.querySelectorAll('[data-frequency-mode]');
  const fillExampleBtn = document.getElementById('fill-example-btn');
  const resetFormBtn = document.getElementById('reset-form-btn');
  const formErrorSummary = document.getElementById('form-error-summary');
  const liveAnnouncer = document.getElementById('live-announcer');

  // Painéis de resultado
  const resultEmpty = document.getElementById('result-empty');
  const resultPanel = document.getElementById('result-panel');
  const kpiCurrentHours = document.getElementById('kpi-current-hours');
  const kpiCurrentHoursMeta = document.getElementById('kpi-current-hours-meta');
  const kpiCurrentCost = document.getElementById('kpi-current-cost');
  const kpiRecoverableHours = document.getElementById('kpi-recoverable-hours');
  const kpiRecoverableMeta = document.getElementById('kpi-recoverable-meta');
  const kpiAnnualValue = document.getElementById('kpi-annual-value');
  const kpiMonthlyEquivNote = document.getElementById('kpi-monthly-equiv-note');
  const selectedFormulaSummary = document.getElementById('selected-formula-summary');
  const scenariosContainer = document.getElementById('scenarios-bars');
  const scenariosTableBody = document.getElementById('scenarios-table-body');
  const suggestionsTitle = document.getElementById('suggestions-title');
  const suggestionsNote = document.getElementById('suggestions-note');
  const suggestionsList = document.getElementById('suggestions-list');

  // Compartilhamento / Cartão PNG
  const shareSection = document.getElementById('compartilhar');
  const shareCanvas = document.getElementById('share-card-canvas');
  const toggleShowValues = document.getElementById('toggle-card-values');
  const shareCardHeadlinePreview = document.getElementById('share-card-headline-preview');
  const downloadCardBtn = document.getElementById('download-card-btn');
  const shareToolBtn = document.getElementById('share-tool-btn');
  const shareFeedback = document.getElementById('share-feedback');
  const shareCleanUrl = document.getElementById('share-clean-url');

  // CTAs comerciais
  const ctaPrimaryDiagnostic = document.getElementById('cta-primary-diagnostic');
  const ctaSecondaryUnderstand = document.getElementById('cta-secondary-understand');
  const ctaEmailAlternative = document.getElementById('cta-email-alternative');
  const ctaResultBridge = document.getElementById('cta-result-bridge');

  const FIELD_MAP = {
    people: peopleInput,
    minutesPerExecution: minutesInput,
    executions: executionsInput,
    businessDays: businessDaysInput,
    hourlyRate: hourlyRateInput,
    reductionPct: reductionInput
  };

  function announce(message) {
    if (!liveAnnouncer) return;
    liveAnnouncer.textContent = '';
    window.requestAnimationFrame(() => {
      liveAnnouncer.textContent = message;
    });
  }

  function showFeedback(message, isError) {
    if (!shareFeedback) return;
    shareFeedback.textContent = message;
    shareFeedback.classList.remove('hidden', 'text-emerald-700', 'bg-emerald-50', 'border-emerald-200', 'text-rose-700', 'bg-rose-50', 'border-rose-200');
    if (isError) {
      shareFeedback.classList.add('text-rose-700', 'bg-rose-50', 'border-rose-200');
    } else {
      shareFeedback.classList.add('text-emerald-700', 'bg-emerald-50', 'border-emerald-200');
    }
    announce(message);
  }

  function emitStarted() {
    tracker.track('calculator_started', {
      frequency_mode: state.frequencyMode,
      has_category: Boolean(categorySelect && categorySelect.value)
    }, { onceKey: 'calculator_started' });
  }

  function readRawInputs() {
    return {
      processName: processNameInput ? processNameInput.value : '',
      category: categorySelect ? categorySelect.value : '',
      people: peopleInput ? peopleInput.value : '',
      minutesPerExecution: minutesInput ? minutesInput.value : '',
      frequencyMode: state.frequencyMode,
      executions: executionsInput ? executionsInput.value : '',
      businessDays: businessDaysInput ? businessDaysInput.value : engine.DEFAULT_BUSINESS_DAYS,
      hourlyRate: hourlyRateInput ? hourlyRateInput.value : '',
      reductionPct: reductionInput ? reductionInput.value : state.reductionPct
    };
  }

  function clearFieldErrors() {
    Object.entries(FIELD_MAP).forEach(([key, el]) => {
      if (el) {
        el.removeAttribute('aria-invalid');
        el.classList.remove('border-rose-500', 'bg-rose-50/40');
      }
      const errEl = document.getElementById(`error-${key}`);
      if (errEl) {
        errEl.textContent = '';
        errEl.classList.add('hidden');
      }
    });
    if (formErrorSummary) {
      formErrorSummary.textContent = '';
      formErrorSummary.classList.add('hidden');
    }
  }

  function renderErrors(errors) {
    clearFieldErrors();
    const keys = Object.keys(errors);
    if (keys.length === 0) return;

    keys.forEach((key) => {
      const el = FIELD_MAP[key];
      const errEl = document.getElementById(`error-${key}`);
      if (el) {
        el.setAttribute('aria-invalid', 'true');
        el.classList.add('border-rose-500', 'bg-rose-50/40');
      }
      if (errEl) {
        errEl.textContent = errors[key];
        errEl.classList.remove('hidden');
      }
    });

    if (formErrorSummary) {
      formErrorSummary.textContent = `Revise ${keys.length} ${keys.length === 1 ? 'campo destacado' : 'campos destacados'} antes de calcular.`;
      formErrorSummary.classList.remove('hidden');
    }
    const firstEl = FIELD_MAP[keys[0]];
    if (firstEl && typeof firstEl.focus === 'function') {
      firstEl.focus();
    }
    announce('Existem campos inválidos na calculadora. Revise as mensagens indicadas.');
  }

  function setFrequencyMode(mode) {
    state.frequencyMode = mode === 'weekly' ? 'weekly' : 'daily';
    freqButtons.forEach((btn) => {
      const active = btn.getAttribute('data-frequency-mode') === state.frequencyMode;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (active) {
        btn.classList.add('bg-primary-600', 'text-white', 'border-primary-600', 'shadow-sm');
        btn.classList.remove('bg-white', 'text-slate-700', 'border-slate-200', 'hover:bg-slate-50');
      } else {
        btn.classList.remove('bg-primary-600', 'text-white', 'border-primary-600', 'shadow-sm');
        btn.classList.add('bg-white', 'text-slate-700', 'border-slate-200', 'hover:bg-slate-50');
      }
    });

    if (state.frequencyMode === 'weekly') {
      if (executionsLabel) executionsLabel.textContent = 'Execuções por semana (por pessoa)';
      if (executionsHelp) {
        executionsHelp.textContent = 'Quantas vezes uma única pessoa executa a tarefa por semana (conversão mensal: × 52/12).';
      }
      if (businessDaysWrapper) businessDaysWrapper.classList.add('hidden');
    } else {
      if (executionsLabel) executionsLabel.textContent = 'Execuções por dia (por pessoa)';
      if (executionsHelp) {
        executionsHelp.textContent = 'Quantas vezes uma única pessoa executa a tarefa em um dia útil. Não multiplique pelo total da equipe.';
      }
      if (businessDaysWrapper) businessDaysWrapper.classList.remove('hidden');
    }
  }

  function syncReductionControls(pctValue) {
    const num = engine.parseLocaleNumber(String(pctValue));
    const clamped = Number.isFinite(num) ? Math.max(0, Math.min(100, num)) : engine.DEFAULT_REDUCTION_PCT;
    state.reductionPct = clamped;

    if (reductionRange) {
      reductionRange.value = String(clamped);
    }
    scenarioButtons.forEach((btn) => {
      const target = Number(btn.getAttribute('data-scenario-pct'));
      const active = Math.abs(target - clamped) < 0.001;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (active) {
        btn.classList.add('bg-slate-900', 'text-white', 'border-slate-900', 'shadow-sm');
        btn.classList.remove('bg-white', 'text-slate-700', 'border-slate-200', 'hover:border-primary-400');
      } else {
        btn.classList.remove('bg-slate-900', 'text-white', 'border-slate-900', 'shadow-sm');
        btn.classList.add('bg-white', 'text-slate-700', 'border-slate-200', 'hover:border-primary-400');
      }
    });
  }

  function renderScenarioComparison(result) {
    if (scenariosContainer) {
      scenariosContainer.textContent = '';
      const maxAnnual = Math.max(1, ...result.scenarios.map((s) => s.potentialAnnualValue));

      result.scenarios.forEach((sc) => {
        const isSelected = Math.abs(sc.reductionPct - result.reductionPct) < 0.001;
        const pctWidth = Math.max(4, Math.round((sc.potentialAnnualValue / maxAnnual) * 100));

        const card = document.createElement('div');
        card.className = isSelected
          ? 'p-4 rounded-2xl border-2 border-primary-600 bg-primary-50/70 transition-all'
          : 'p-4 rounded-2xl border border-slate-200 bg-white transition-all';

        const topRow = document.createElement('div');
        topRow.className = 'flex items-center justify-between gap-2 mb-2';

        const labelWrap = document.createElement('div');
        labelWrap.className = 'flex items-center gap-2';

        const badge = document.createElement('span');
        badge.className = isSelected
          ? 'px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-primary-600 text-white'
          : 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700';
        badge.textContent = `Cenário ${engine.formatPercent(sc.reductionPct)}`;
        labelWrap.appendChild(badge);

        if (isSelected) {
          const activeTag = document.createElement('span');
          activeTag.className = 'text-xs font-bold text-primary-700';
          activeTag.textContent = 'Selecionado';
          labelWrap.appendChild(activeTag);
        }

        const valueEl = document.createElement('strong');
        valueEl.className = 'text-sm sm:text-base font-extrabold text-slate-900';
        valueEl.textContent = `${engine.formatCurrencyBRL(sc.potentialAnnualValue)}/ano`;

        topRow.appendChild(labelWrap);
        topRow.appendChild(valueEl);

        const track = document.createElement('div');
        track.className = 'w-full h-3 rounded-full bg-slate-200/80 overflow-hidden mb-2';
        track.setAttribute('aria-hidden', 'true');

        const fill = document.createElement('div');
        fill.className = isSelected
          ? 'h-full rounded-full bg-gradient-to-r from-primary-600 to-sky-500 transition-all duration-300'
          : 'h-full rounded-full bg-slate-400/80 transition-all duration-300';
        fill.style.width = `${pctWidth}%`;
        track.appendChild(fill);

        const meta = document.createElement('div');
        meta.className = 'flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600';

        const leftMeta = document.createElement('span');
        leftMeta.textContent = `${engine.formatHoursCompact(sc.recoverableHoursPerMonth)} liberadas/mês`;

        const rightMeta = document.createElement('span');
        rightMeta.textContent = `${engine.formatCurrencyBRL(sc.potentialMonthlyValue)}/mês equiv.`;

        meta.appendChild(leftMeta);
        meta.appendChild(rightMeta);

        card.appendChild(topRow);
        card.appendChild(track);
        card.appendChild(meta);
        scenariosContainer.appendChild(card);
      });
    }

    if (scenariosTableBody) {
      scenariosTableBody.textContent = '';
      result.scenarios.forEach((sc) => {
        const isSelected = Math.abs(sc.reductionPct - result.reductionPct) < 0.001;
        const tr = document.createElement('tr');
        tr.className = isSelected ? 'bg-primary-50/60 font-semibold text-slate-900' : 'text-slate-700';

        const cells = [
          engine.formatPercent(sc.reductionPct) + (isSelected ? ' (atual)' : ''),
          engine.formatHoursCompact(sc.recoverableHoursPerMonth),
          engine.formatCurrencyBRL(sc.potentialMonthlyValue),
          engine.formatCurrencyBRL(sc.potentialAnnualValue)
        ];

        cells.forEach((text, idx) => {
          const cell = idx === 0 ? document.createElement('th') : document.createElement('td');
          if (idx === 0) cell.setAttribute('scope', 'row');
          cell.className = idx === 0
            ? 'py-3 px-3 text-left text-xs sm:text-sm whitespace-nowrap'
            : 'py-3 px-3 text-right text-xs sm:text-sm whitespace-nowrap';
          cell.textContent = text;
          tr.appendChild(cell);
        });
        scenariosTableBody.appendChild(tr);
      });
    }
  }

  function renderSuggestions(suggestions) {
    if (suggestionsTitle) suggestionsTitle.textContent = suggestions.title;
    if (suggestionsNote) suggestionsNote.textContent = suggestions.note;
    if (!suggestionsList) return;
    suggestionsList.textContent = '';
    suggestions.items.forEach((itemText) => {
      const li = document.createElement('li');
      li.className = 'flex items-start gap-2.5 text-sm text-slate-700';

      const icon = document.createElement('i');
      icon.className = 'fa-solid fa-circle-check text-primary-600 mt-1 flex-shrink-0 text-xs';
      icon.setAttribute('aria-hidden', 'true');

      const span = document.createElement('span');
      span.textContent = itemText;

      li.appendChild(icon);
      li.appendChild(span);
      suggestionsList.appendChild(li);
    });
  }

  function updateCommercialLinks(result) {
    const utms = tracker.getUtms();
    const diagLinks = engine.buildDiagnosticLinks({ ctaType: 'diagnostic', result, utms });
    const understandLinks = engine.buildDiagnosticLinks({ ctaType: 'understand', result, utms });

    if (ctaPrimaryDiagnostic) ctaPrimaryDiagnostic.setAttribute('href', diagLinks.whatsappUrl);
    if (ctaResultBridge) ctaResultBridge.setAttribute('href', diagLinks.whatsappUrl);
    if (ctaSecondaryUnderstand) ctaSecondaryUnderstand.setAttribute('href', understandLinks.whatsappUrl);
    if (ctaEmailAlternative) ctaEmailAlternative.setAttribute('href', diagLinks.mailtoUrl);
  }

  async function refreshShareCard(result) {
    if (!shareCanvas || !result) return;
    const model = engine.buildShareCardModel(result, { showValues: state.showValuesInCard });
    if (shareCardHeadlinePreview) {
      shareCardHeadlinePreview.textContent = model.headline;
    }
    if (shareCleanUrl) {
      shareCleanUrl.textContent = engine.getShareUrl(window.location.href);
    }

    const version = state.renderVersion + 1;
    state.renderVersion = version;

    try {
      await shareCardMod.renderShareCard(shareCanvas, model, {
        logoSrc: '/logo-tcai-corp-dark.png'
      });
    } catch (err) {
      if (state.renderVersion === version) {
        showFeedback('Não foi possível atualizar a prévia visual do cartão neste navegador.', true);
      }
    }
  }

  function renderResult(payload, options) {
    const { inputs, result } = payload;
    state.lastResult = result;

    if (resultEmpty) resultEmpty.classList.add('hidden');
    if (resultPanel) resultPanel.classList.remove('hidden');
    if (shareSection) shareSection.classList.remove('hidden');

    if (kpiCurrentHours) kpiCurrentHours.textContent = engine.formatHoursCompact(result.currentHoursPerMonth);
    if (kpiCurrentHoursMeta) {
      const execUnit = inputs.executions === 1 ? 'execução' : 'execuções';
      const freqText = inputs.frequencyMode === 'weekly'
        ? `${inputs.executions.toLocaleString('pt-BR')} ${execUnit}/semana por pessoa (× 52/12)`
        : `${inputs.executions.toLocaleString('pt-BR')} ${execUnit}/dia por pessoa × ${inputs.businessDays} dias úteis`;
      kpiCurrentHoursMeta.textContent = `${inputs.people} ${inputs.people === 1 ? 'pessoa' : 'pessoas'} • ${inputs.minutesPerExecution.toLocaleString('pt-BR')} min • ${freqText}`;
    }

    if (kpiCurrentCost) kpiCurrentCost.textContent = engine.formatCurrencyBRL(result.currentMonthlyCost);
    if (kpiRecoverableHours) kpiRecoverableHours.textContent = engine.formatHoursCompact(result.recoverableHoursPerMonth);
    if (kpiRecoverableMeta) {
      kpiRecoverableMeta.textContent = `Cenário hipotético de ${engine.formatPercent(result.reductionPct)} • ${engine.formatCurrencyBRL(result.potentialMonthlyValue)}/mês equiv.`;
    }
    if (kpiAnnualValue) kpiAnnualValue.textContent = engine.formatCurrencyBRL(result.potentialAnnualValue);
    if (kpiMonthlyEquivNote) {
      kpiMonthlyEquivNote.textContent = `Equivalente a ${engine.formatCurrencyBRL(result.potentialMonthlyValue)}/mês × 12 meses (capacidade liberada, não economia garantida).`;
    }

    if (selectedFormulaSummary) {
      const monthlyExecLabel = new Intl.NumberFormat('pt-BR', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
      }).format(result.executionsPerMonthPerPerson);
      selectedFormulaSummary.textContent =
        `Resumo do cálculo: ${inputs.people} × (${inputs.minutesPerExecution.toLocaleString('pt-BR')} min ÷ 60) × ${monthlyExecLabel} exec./mês = ${engine.formatHours(result.currentHoursPerMonth)} atuais por mês. Aplicando ${engine.formatPercent(result.reductionPct)} de redução hipotética: ${engine.formatHours(result.recoverableHoursPerMonth)} potencialmente liberadas (${engine.formatCurrencyBRL(result.potentialMonthlyValue)}/mês ou ${engine.formatCurrencyBRL(result.potentialAnnualValue)}/ano).`;
    }

    renderScenarioComparison(result);
    renderSuggestions(result.suggestions);
    updateCommercialLinks(result);
    refreshShareCard(result);

    if (!options || options.emitEvent !== false) {
      tracker.track('calculator_completed', {
        frequency_mode: inputs.frequencyMode,
        category_bucket: inputs.category || 'nao_informado',
        reduction_bucket: tracker.toReductionBucket(result.reductionPct)
      }, { dedupeSameSignature: Boolean(options && options.dedupeSameSignature) });
    }

    if (options && options.scrollToResult && resultPanel) {
      resultPanel.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    }

    announce(
      `Estimativa calculada: ${engine.formatHours(result.currentHoursPerMonth)} atuais por mês, ` +
      `custo estimado de ${engine.formatCurrencyBRL(result.currentMonthlyCost)}, ` +
      `${engine.formatHours(result.recoverableHoursPerMonth)} potencialmente recuperáveis ` +
      `e ${engine.formatCurrencyBRL(result.potentialAnnualValue)} por ano equivalentes.`
    );
  }

  function runCalculation(options) {
    const raw = readRawInputs();
    const outcome = engine.calculateRework(raw);
    if (!outcome.valid) {
      renderErrors(outcome.errors);
      return false;
    }
    clearFieldErrors();
    syncReductionControls(outcome.inputs.reductionPct);
    renderResult(outcome, options);
    return true;
  }

  function fillReferenceExample() {
    emitStarted();
    setFrequencyMode('daily');
    if (categorySelect) categorySelect.value = 'financeiro';
    if (processNameInput) processNameInput.value = 'Conciliação e conferência operacional';
    if (peopleInput) peopleInput.value = '3';
    if (minutesInput) minutesInput.value = '120';
    if (executionsInput) executionsInput.value = '1';
    if (businessDaysInput) businessDaysInput.value = '22';
    if (hourlyRateInput) hourlyRateInput.value = '40';
    if (reductionInput) reductionInput.value = '50';
    syncReductionControls(50);
    runCalculation({ scrollToResult: true });
  }

  function resetCalculator() {
    if (form) form.reset();
    clearFieldErrors();
    setFrequencyMode('daily');
    if (businessDaysInput) businessDaysInput.value = String(engine.DEFAULT_BUSINESS_DAYS);
    if (reductionInput) reductionInput.value = String(engine.DEFAULT_REDUCTION_PCT);
    syncReductionControls(engine.DEFAULT_REDUCTION_PCT);
    state.lastResult = null;
    if (resultPanel) resultPanel.classList.add('hidden');
    if (shareSection) shareSection.classList.add('hidden');
    if (resultEmpty) resultEmpty.classList.remove('hidden');
    updateCommercialLinks(null);
    announce('Formulário limpo. Preencha os campos para nova simulação.');
  }

  async function downloadPngCard() {
    if (!state.lastResult || !shareCanvas) return;
    try {
      const model = engine.buildShareCardModel(state.lastResult, { showValues: state.showValuesInCard });
      await shareCardMod.renderShareCard(shareCanvas, model, { logoSrc: '/logo-tcai-corp-dark.png' });
      const blob = await shareCardMod.canvasToPngBlob(shareCanvas);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'raio-x-retrabalho-tcai-corp.png';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      tracker.track('result_shared', {
        method: 'download_png',
        show_values: state.showValuesInCard
      });
      showFeedback('Cartão PNG gerado e baixado localmente sem dados privados.', false);
    } catch (err) {
      showFeedback('Não foi possível baixar o cartão PNG neste navegador.', true);
    }
  }

  async function copyToolLink(cleanUrl) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(cleanUrl);
      return true;
    }
    const helper = document.createElement('textarea');
    helper.value = cleanUrl;
    helper.setAttribute('readonly', 'readonly');
    helper.style.position = 'fixed';
    helper.style.left = '-9999px';
    document.body.appendChild(helper);
    helper.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(helper);
    return ok;
  }

  async function shareTool() {
    const cleanUrl = engine.getShareUrl(window.location.href);
    const shareText = state.lastResult
      ? engine.buildShareCardModel(state.lastResult, { showValues: state.showValuesInCard }).headline
      : 'Descubra em minutos quanto tempo e dinheiro sua operação dedica a tarefas manuais.';

    const shareData = {
      title: 'Raio-X do Retrabalho | TCAI Corp',
      text: shareText,
      url: cleanUrl
    };

    const canUseNativeShare = typeof navigator.share === 'function'
      && (typeof navigator.canShare !== 'function' || navigator.canShare(shareData));

    if (canUseNativeShare) {
      try {
        await navigator.share(shareData);
        tracker.track('result_shared', {
          method: 'native_share',
          show_values: state.showValuesInCard
        });
        showFeedback('Ferramenta compartilhada com link limpo (sem os dados preenchidos).', false);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return;
        }
        // Fallback para copiar link limpo
      }
    }

    try {
      const copied = await copyToolLink(cleanUrl);
      if (copied) {
        tracker.track('result_shared', {
          method: 'copy_link',
          show_values: state.showValuesInCard
        });
        showFeedback(`Link copiado: ${cleanUrl} (sem dados preenchidos).`, false);
      } else {
        showFeedback(`Copie manualmente o link: ${cleanUrl}`, true);
      }
    } catch (err) {
      showFeedback(`Copie manualmente o link: ${cleanUrl}`, true);
    }
  }

  function setupListeners() {
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        emitStarted();
        runCalculation({ scrollToResult: true });
      });

      form.addEventListener('input', (e) => {
        emitStarted();
        if (e.target === reductionInput) {
          syncReductionControls(reductionInput.value);
        }
      });

      form.addEventListener('change', () => {
        emitStarted();
      });
    }

    freqButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        emitStarted();
        const mode = btn.getAttribute('data-frequency-mode');
        setFrequencyMode(mode);
        if (state.lastResult) {
          runCalculation({ scrollToResult: false, dedupeSameSignature: true });
        }
      });
    });

    scenarioButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        emitStarted();
        const pct = btn.getAttribute('data-scenario-pct');
        if (reductionInput) reductionInput.value = String(pct);
        syncReductionControls(pct);
        if (state.lastResult) {
          runCalculation({ scrollToResult: false });
        }
      });
    });

    if (reductionRange) {
      reductionRange.addEventListener('input', () => {
        emitStarted();
        if (reductionInput) reductionInput.value = reductionRange.value;
        syncReductionControls(reductionRange.value);
        if (state.lastResult) {
          runCalculation({ scrollToResult: false, emitEvent: false });
        }
      });
      reductionRange.addEventListener('change', () => {
        if (state.lastResult) {
          runCalculation({ scrollToResult: false, dedupeSameSignature: true });
        }
      });
    }

    if (categorySelect) {
      categorySelect.addEventListener('change', () => {
        if (state.lastResult) {
          runCalculation({ scrollToResult: false, dedupeSameSignature: true });
        }
      });
    }

    if (fillExampleBtn) {
      fillExampleBtn.addEventListener('click', fillReferenceExample);
    }

    if (resetFormBtn) {
      resetFormBtn.addEventListener('click', resetCalculator);
    }

    if (toggleShowValues) {
      toggleShowValues.addEventListener('change', () => {
        state.showValuesInCard = Boolean(toggleShowValues.checked);
        if (state.lastResult) {
          refreshShareCard(state.lastResult);
        }
      });
    }

    if (downloadCardBtn) {
      downloadCardBtn.addEventListener('click', downloadPngCard);
    }

    if (shareToolBtn) {
      shareToolBtn.addEventListener('click', shareTool);
    }

    const bindCta = (el, cta, channel) => {
      if (!el) return;
      el.addEventListener('click', () => {
        tracker.track('diagnostic_cta_clicked', { cta, channel });
      });
    };

    bindCta(ctaPrimaryDiagnostic, 'primary_diagnostic', 'whatsapp');
    bindCta(ctaResultBridge, 'primary_diagnostic', 'whatsapp');
    bindCta(ctaSecondaryUnderstand, 'secondary_understand', 'whatsapp');
    bindCta(ctaEmailAlternative, 'email_alternative', 'email');

    // Navegação mobile
    const menuBtn = document.getElementById('mobile-menu-btn');
    const mobileMenu = document.getElementById('mobile-menu');
    if (menuBtn && mobileMenu) {
      menuBtn.addEventListener('click', () => {
        const isHidden = mobileMenu.classList.toggle('hidden');
        menuBtn.setAttribute('aria-expanded', isHidden ? 'false' : 'true');
      });
      mobileMenu.querySelectorAll('a').forEach((link) => {
        link.addEventListener('click', () => {
          mobileMenu.classList.add('hidden');
          menuBtn.setAttribute('aria-expanded', 'false');
        });
      });
    }

    // Banner LGPD integrado à preferência existente no portal (tc_lgpd_accepted)
    const lgpdBanner = document.getElementById('lgpd-banner');
    const lgpdAcceptBtn = document.getElementById('lgpd-accept-btn');
    if (lgpdBanner && lgpdAcceptBtn) {
      try {
        if (!window.localStorage.getItem(analyticsMod.CONSENT_KEY)) {
          lgpdBanner.classList.remove('hidden');
        }
      } catch (e) {}

      lgpdAcceptBtn.addEventListener('click', () => {
        try {
          window.localStorage.setItem(analyticsMod.CONSENT_KEY, 'true');
        } catch (e) {}
        lgpdBanner.classList.add('hidden');
        tracker.onConsentGranted();
      });
    }

    // Botão voltar ao topo
    const backToTopBtn = document.getElementById('back-to-top');
    if (backToTopBtn) {
      window.addEventListener('scroll', () => {
        if (window.scrollY > 400) {
          backToTopBtn.classList.remove('opacity-0', 'pointer-events-none', 'translate-y-3');
          backToTopBtn.classList.add('opacity-100', 'pointer-events-auto', 'translate-y-0');
        } else {
          backToTopBtn.classList.remove('opacity-100', 'pointer-events-auto', 'translate-y-0');
          backToTopBtn.classList.add('opacity-0', 'pointer-events-none', 'translate-y-3');
        }
      }, { passive: true });
      backToTopBtn.addEventListener('click', () => {
        window.scrollTo({
          top: 0,
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
        });
      });
    }

    // Links do hero que focam o primeiro campo da calculadora
    document.querySelectorAll('[data-focus-calculator]').forEach((anchor) => {
      anchor.addEventListener('click', () => {
        window.setTimeout(() => {
          if (peopleInput && typeof peopleInput.focus === 'function') {
            peopleInput.focus({ preventScroll: true });
          }
        }, 350);
      });
    });
  }

  function init() {
    setFrequencyMode('daily');
    syncReductionControls(engine.DEFAULT_REDUCTION_PCT);
    if (shareCleanUrl) {
      shareCleanUrl.textContent = engine.getShareUrl(window.location.href);
    }
    updateCommercialLinks(null);
    setupListeners();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
