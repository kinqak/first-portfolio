/* ==========================================================================
   Pierwszy portfel – logika strony
   - animacje pojawiania
   - zdarzenia dataLayer (kontrakt z planu pomiaru)
   - formularz demonstracyjny: walidacja, błędy, sukces

   KONTRAKT dataLayer (nazwy jak w GA4):
     cta_click      { cta_location, cta_text }
     section_view   { section_id }                 – raz na odsłonę
     form_start     { form_id }                    – raz na odsłonę
     generate_lead  { form_id }                    – tylko po poprawnej walidacji
     faq_open       { faq_id }                     – rozszerzenie
     curriculum_tab { week }                       – rozszerzenie (klik w zakładkę)
     planner_use    {}                             – rozszerzenie (raz, bez kwot)
     quiz_complete  { quiz_result }                – rozszerzenie (strong_fit/good_fit/not_fit)
   Do dataLayer NIE trafiają żadne wartości wpisane w formularz.
   ========================================================================== */

(function () {
  'use strict';

  window.dataLayer = window.dataLayer || [];
  var FORM_ID = 'zapis_kurs';
  var SECTION_VIEW_RATIO = 0.5;   // min. 50% sekcji w widoku…
  var SECTION_VIEW_MS = 1000;     // …przez min. 1 sekundę
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function track(eventName, params) {
    var payload = { event: eventName };
    for (var k in params) if (Object.prototype.hasOwnProperty.call(params, k)) payload[k] = params[k];
    window.dataLayer.push(payload);
  }

  /* ---------- Animacje pojawiania ---------- */
  var reveals = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window) || reduceMotion) {
    reveals.forEach(function (el) { el.classList.add('is-visible'); });
  } else {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    reveals.forEach(function (el) { revealObserver.observe(el); });
  }

  /* ---------- cta_click ---------- */
  document.addEventListener('click', function (e) {
    var cta = e.target.closest('[data-cta-location]');
    if (!cta) return;
    track('cta_click', {
      cta_location: cta.getAttribute('data-cta-location'),
      cta_text: cta.textContent.replace(/\s+/g, ' ').trim()
    });
  });

  /* ---------- section_view (sekcja oferty) ----------
     Uwaga: liczymy fakt, że sekcja była w widoku, a NIE to, że ktoś ją przeczytał. */
  var measured = document.querySelectorAll('[data-section-id]');
  if ('IntersectionObserver' in window && measured.length) {
    var timers = new Map();
    var sent = new Set();

    // Wysokie sekcje na telefonie mogą nigdy nie być widoczne w 50% –
    // wtedy próg liczymy względem wysokości ekranu (50% ekranu zajęte przez sekcję).
    var sectionObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var el = entry.target;
        var id = el.getAttribute('data-section-id');
        if (sent.has(id)) return;
        var vh = window.innerHeight || document.documentElement.clientHeight;
        var visibleEnough = entry.isIntersecting && (
          entry.intersectionRatio >= SECTION_VIEW_RATIO ||
          entry.intersectionRect.height >= vh * SECTION_VIEW_RATIO
        );
        if (visibleEnough && !timers.has(id)) {
          timers.set(id, setTimeout(function () {
            sent.add(id);
            track('section_view', { section_id: id });
            sectionObserver.unobserve(el);
          }, SECTION_VIEW_MS));
        } else if (!visibleEnough && timers.has(id)) {
          clearTimeout(timers.get(id));
          timers.delete(id);
        }
      });
    }, { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.75, 1] });
    measured.forEach(function (el) { sectionObserver.observe(el); });
  }

  /* ---------- faq_open (rozszerzenie) ---------- */
  document.querySelectorAll('details[data-faq-id]').forEach(function (d) {
    d.addEventListener('toggle', function () {
      if (d.open) track('faq_open', { faq_id: d.getAttribute('data-faq-id') });
    });
  });

  /* ---------- Zakładki programu (curriculum_tab: { week }) ----------
     Wzorzec ARIA Tabs: strzałki / Home / End, automatyczna aktywacja.
     Bez JS wszystkie panele są widoczne jeden pod drugim. */
  document.querySelectorAll('[data-tabs]').forEach(function (root) {
    var tabs = Array.prototype.slice.call(root.querySelectorAll('[role="tab"]'));
    var panels = tabs.map(function (t) { return document.getElementById(t.getAttribute('aria-controls')); });

    function select(i, fromUser) {
      tabs.forEach(function (t, j) {
        var on = i === j;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        panels[j].hidden = !on;
        panels[j].classList.toggle('is-active', on);
      });
      if (fromUser) track('curriculum_tab', { week: tabs[i].getAttribute('data-week') });
    }

    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () {
        if (tab.getAttribute('aria-selected') !== 'true') select(i, true);
      });
      tab.addEventListener('keydown', function (e) {
        var next = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % tabs.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabs.length - 1;
        if (next === null) return;
        e.preventDefault();
        tabs[next].focus();
        select(next, true);
      });
    });

    select(0, false);
    root.classList.add('is-ready');
  });

  /* ---------- Kalkulator wpłat (planner_use: raz na odsłonę, BEZ kwot) ----------
     Pokazuje wyłącznie sumę wpłat – celowo bez prognozy zysków. */
  var planner = document.querySelector('[data-planner]');
  if (planner) {
    var amount = planner.querySelector('#p-amount');
    var years = planner.querySelector('#p-years');
    var amountOut = planner.querySelector('#p-amount-out');
    var yearsOut = planner.querySelector('#p-years-out');
    var totalEl = planner.querySelector('#p-total');
    var countEl = planner.querySelector('#p-count');
    var yearlyEl = planner.querySelector('#p-yearly');
    var barsEl = planner.querySelector('#p-bars');
    var plannerUsed = false;

    function currency() {
      var c = planner.querySelector('input[name="p-cur"]:checked');
      return c ? c.value : 'EUR';
    }
    function fmt(v) {
      try {
        return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency(), maximumFractionDigits: 0 }).format(v);
      } catch (e) { return currency() + ' ' + Math.round(v).toLocaleString('en-US'); }
    }
    function setFill(input) {
      var pct = (input.value - input.min) / (input.max - input.min) * 100;
      input.style.setProperty('--fill', pct + '%');
    }

    function render() {
      var a = Number(amount.value), y = Number(years.value);
      amountOut.textContent = fmt(a);
      yearsOut.textContent = y + (y === 1 ? ' year' : ' years');
      amount.setAttribute('aria-valuetext', fmt(a) + ' per month');
      years.setAttribute('aria-valuetext', yearsOut.textContent);
      totalEl.textContent = fmt(a * 12 * y);
      countEl.textContent = String(12 * y);
      yearlyEl.textContent = fmt(a * 12);
      setFill(amount); setFill(years);

      // Słupki: skumulowana suma wpłat po każdym roku (liniowo – bez zysków).
      // Najwyższy słupek = suma po ostatnim roku (100% wysokości wykresu).
      var html = '';
      for (var i = 1; i <= y; i++) {
        var h = Math.max(4, i / y * 100);
        html += '<span style="height:' + h.toFixed(2) + '%" title="Year ' + i + ': ' + fmt(a * 12 * i) + '"></span>';
      }
      barsEl.innerHTML = html;
      var axis = planner.querySelector('#p-axis-end');
      if (axis) axis.textContent = 'Year ' + y;
    }

    function onUse() {
      render();
      if (!plannerUsed) { plannerUsed = true; track('planner_use', {}); }
    }

    amount.addEventListener('input', onUse);
    years.addEventListener('input', onUse);
    planner.querySelectorAll('input[name="p-cur"]').forEach(function (r) { r.addEventListener('change', onUse); });
    render();
  }

  /* ---------- Test dopasowania (quiz_complete: { quiz_result }) ---------- */
  var quiz = document.querySelector('[data-quiz]');
  if (quiz) {
    var qForm = quiz.querySelector('.quiz__form');
    var answeredEl = quiz.querySelector('#quiz-answered');
    var outcome = quiz.querySelector('#quiz-outcome');
    var qTitle = quiz.querySelector('#quiz-title');
    var qText = quiz.querySelector('#quiz-text');
    var qCta = quiz.querySelector('#quiz-cta');
    var resultBox = quiz.querySelector('.quiz__result');
    var lastResult = null;

    var RESULTS = {
      strong_fit: {
        title: 'The course is a strong fit for you',
        text: 'You are exactly the kind of beginner the course was designed for: ready to build a long-term plan and to understand every decision along the way.',
        cta: 'Enroll now'
      },
      good_fit: {
        title: 'The course is likely a good fit',
        text: 'Most of the course will be relevant to you. Have a look at the curriculum to check that the remaining topics match your needs.',
        cta: 'Enroll now'
      },
      not_fit: {
        title: 'The course may not be the right fit at the moment',
        text: 'The course focuses on calm, long-term investing for beginners. If you are looking for quick returns or specific product tips, it is unlikely to meet your expectations.',
        cta: 'Review the curriculum'
      }
    };

    qForm.addEventListener('change', function () {
      var names = ['q1', 'q2', 'q3', 'q4'];
      var answered = 0, yes = 0;
      names.forEach(function (n) {
        var c = qForm.querySelector('input[name="' + n + '"]:checked');
        if (c) { answered++; yes += Number(c.value); }
      });
      answeredEl.textContent = String(answered);
      if (answered < names.length) return;

      var key = yes === 4 ? 'strong_fit' : (yes === 3 ? 'good_fit' : 'not_fit');
      var r = RESULTS[key];
      qTitle.textContent = r.title;
      qText.textContent = r.text;
      qCta.textContent = r.cta;
      if (key === 'not_fit') {
        qCta.setAttribute('href', '#oferta');
        qCta.removeAttribute('data-cta-location'); // to nie jest CTA zapisu
        qCta.classList.add('btn--secondary');
      } else {
        qCta.setAttribute('href', '#zapis');
        qCta.setAttribute('data-cta-location', 'quiz');
        qCta.classList.remove('btn--secondary');
      }
      resultBox.classList.toggle('is-fit', key !== 'not_fit');
      outcome.hidden = false;

      if (key !== lastResult) {
        lastResult = key;
        track('quiz_complete', { quiz_result: key });
      }
    });
  }

  /* ---------- Formularz ---------- */
  var form = document.getElementById(FORM_ID);
  var success = document.getElementById('form-success');
  var resetBtn = document.getElementById('form-reset');
  if (!form) return;

  var started = false;
  function onFirstChange() {
    if (started) return;
    started = true;
    track('form_start', { form_id: FORM_ID });
  }
  form.addEventListener('input', onFirstChange);
  form.addEventListener('change', onFirstChange);

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  var rules = {
    first_name: function (el) {
      var v = el.value.trim();
      if (!v) return 'Please enter your first name.';
      if (v.length < 2) return 'First name must contain at least 2 characters.';
      return '';
    },
    email: function (el) {
      var v = el.value.trim();
      if (!v) return 'Please enter your email address.';
      if (!EMAIL_RE.test(v)) return 'Please enter a valid email address, e.g. name@example.com.';
      return '';
    },
    experience: function (el) {
      return el.value ? '' : 'Please select an option.';
    },
    contact_consent: function (el) {
      return el.checked ? '' : 'Please confirm that you agree to be contacted.';
    }
  };

  function errorEl(field) {
    return document.getElementById(field.id + '-err');
  }

  function validateField(field) {
    var rule = rules[field.name];
    if (!rule) return true;
    var msg = rule(field);
    var err = errorEl(field);
    if (err) err.textContent = msg;
    if (msg) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
    return !msg;
  }

  // Walidacja przy opuszczeniu pola i poprawianiu już oznaczonego błędu.
  Object.keys(rules).forEach(function (name) {
    var field = form.elements[name];
    if (!field) return;
    field.addEventListener('blur', function () {
      if (field.value || field.getAttribute('aria-invalid')) validateField(field);
    });
    field.addEventListener(field.type === 'checkbox' || field.tagName === 'SELECT' ? 'change' : 'input', function () {
      if (field.getAttribute('aria-invalid')) validateField(field);
    });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault(); // demonstracja: brak wysyłki na serwer, brak danych w URL

    var firstInvalid = null;
    Object.keys(rules).forEach(function (name) {
      var field = form.elements[name];
      if (field && !validateField(field) && !firstInvalid) firstInvalid = field;
    });

    if (firstInvalid) {
      firstInvalid.focus();
      return; // negatywny test: generate_lead NIE jest wysyłane
    }

    // Sukces = poprawne zakończenie demonstracji (nie pozyskanie klienta).
    track('generate_lead', { form_id: FORM_ID });

    form.reset();
    form.hidden = true;
    success.hidden = false;
    success.focus();
  });

  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      success.hidden = true;
      form.hidden = false;
      form.querySelectorAll('[aria-invalid]').forEach(function (f) { f.removeAttribute('aria-invalid'); });
      form.querySelectorAll('.field__error').forEach(function (p) { p.textContent = ''; });
      form.elements.first_name.focus();
    });
  }

  /* ---------- Rok w stopce ---------- */
  var year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());
})();
