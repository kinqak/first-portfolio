/* ==========================================================================
   Pierwszy Portfel – zachowanie strony (instrukcje 02–04)

   Sygnały w lokalnej warstwie danych dataLayer (wejście dla GTM):
     cta_click      { cta_location, cta_text }  – każde rzeczywiste kliknięcie CTA
     form_start     { form_id }                 – pierwsza zmiana pola w danym wyświetleniu strony
     lead_success   { form_id }                 – poprawny demonstracyjny sukces, najwyżej raz na wyświetlenie strony
     faq_open       { faq_id }                  – rozszerzenie: rozwinięcie pytania FAQ
     curriculum_tab { week }                    – rozszerzenie: wybór tygodnia programu przez użytkownika
     planner_use    {}                          – rozszerzenie: pierwsze użycie kalkulatora (bez kwot)
     quiz_complete  { quiz_result }             – rozszerzenie: wynik testu dopasowania
   Widoczność oferty (section_view) mierzy GTM regułą „Widoczność elementu”
   (element #oferta-podsumowanie, 50%, 2000 ms, raz na stronę) – strona nie wysyła tego sygnału.
   Do dataLayer NIE trafiają wartości pól formularza.

   Zgody: baner Cookiebot i domyślne stany Google Consent Mode ładuje GTM (szablon Cookiebot CMP).
   Ten plik obsługuje przycisk „Ustawienia prywatności” (Cookiebot.renew()) oraz przeładowanie
   strony po cofnięciu wcześniej udzielonej kategorii zgody.
   ========================================================================== */

(function () {
  'use strict';

  window.dataLayer = window.dataLayer || [];
  var FORM_ID = 'lead-form';
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function track(eventName, params) {
    var payload = { event: eventName };
    for (var k in params) if (Object.prototype.hasOwnProperty.call(params, k)) payload[k] = params[k];
    window.dataLayer.push(payload);
  }

  /* ---------- Zgody: zmiana decyzji i przeładowanie po cofnięciu ---------- */
  function consentState() {
    var c = window.Cookiebot && window.Cookiebot.consent;
    return {
      statistics: !!(c && c.statistics),
      marketing: !!(c && c.marketing)
    };
  }

  function clearCookies(prefixes) {
    var host = location.hostname;
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (!name) return;
      var match = prefixes.some(function (p) { return name.indexOf(p) === 0; });
      if (!match) return;
      var past = '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      document.cookie = name + past;
      document.cookie = name + past + '; domain=' + host;
      document.cookie = name + past + '; domain=.' + host;
    });
  }

  // Stan zgód znany w TYM wyświetleniu strony. Jeśli Cookiebot zdążył już odczytać zapisaną decyzję,
  // przyjmujemy ją jako punkt odniesienia; w przeciwnym razie ustali go pierwsze zdarzenie
  // CookiebotOnConsentReady. Dzięki temu odczyt zapisanej zgody po przeładowaniu nie powoduje pętli.
  var lastConsent = (window.Cookiebot && window.Cookiebot.hasResponse) ? consentState() : null;

  window.addEventListener('CookiebotOnConsentReady', function () {
    var now = consentState();
    var revoked = !!lastConsent && (
      (lastConsent.statistics && !now.statistics) ||
      (lastConsent.marketing && !now.marketing)
    );
    lastConsent = now;
    if (!revoked) return;

    // Cofnięcie wcześniej udzielonej kategorii: usuwamy pliki cookie narzędzi w domenie strony
    // i przeładowujemy stronę, aby załadowane wcześniej biblioteki (GA4, Clarity, Meta) przestały działać.
    if (!now.statistics) clearCookies(['_ga', '_gid', '_gat', '_clck', '_clsk']);
    if (!now.marketing) clearCookies(['_fbp', '_fbc']);
    window.location.reload();
  });

  // „Ustawienia prywatności” – ponowne otwarcie banera Cookiebot (także po jego zamknięciu).
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-open-consent]')) return;
    e.preventDefault();
    if (window.Cookiebot && typeof window.Cookiebot.renew === 'function') {
      window.Cookiebot.renew();
    } else {
      alert('Nie udało się wczytać narzędzia do zarządzania zgodami. Wyłącz blokowanie treści i odśwież stronę.');
    }
  });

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
  function yearsLabel(n) {
    var mod10 = n % 10, mod100 = n % 100;
    if (n === 1) return '1 rok';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return n + ' lata';
    return n + ' lat';
  }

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
      return c ? c.value : 'PLN';
    }
    function fmt(v) {
      try {
        return new Intl.NumberFormat('pl-PL', { style: 'currency', currency: currency(), maximumFractionDigits: 0 }).format(v);
      } catch (e) { return Math.round(v).toLocaleString('pl-PL') + ' ' + currency(); }
    }
    function setFill(input) {
      var pct = (input.value - input.min) / (input.max - input.min) * 100;
      input.style.setProperty('--fill', pct + '%');
    }

    function render() {
      var a = Number(amount.value), y = Number(years.value);
      amountOut.textContent = fmt(a);
      yearsOut.textContent = yearsLabel(y);
      amount.setAttribute('aria-valuetext', fmt(a) + ' miesięcznie');
      years.setAttribute('aria-valuetext', yearsOut.textContent);
      totalEl.textContent = fmt(a * 12 * y);
      countEl.textContent = String(12 * y);
      yearlyEl.textContent = fmt(a * 12);
      setFill(amount); setFill(years);

      // Słupki: skumulowana suma wpłat po każdym roku (liniowo – bez zysków).
      var html = '';
      for (var i = 1; i <= y; i++) {
        var h = Math.max(4, i / y * 100);
        html += '<span style="height:' + h.toFixed(2) + '%" title="Rok ' + i + ': ' + fmt(a * 12 * i) + '"></span>';
      }
      barsEl.innerHTML = html;
      var axis = planner.querySelector('#p-axis-end');
      if (axis) axis.textContent = 'Rok ' + y;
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
    var qCta = quiz.querySelector('#cta-quiz');
    var resultBox = quiz.querySelector('.quiz__result');
    var lastResult = null;

    var RESULTS = {
      strong_fit: {
        title: 'Kurs bardzo dobrze odpowiada Twojej sytuacji',
        text: 'Należysz do grupy początkujących, z myślą o których powstał kurs: chcesz zbudować długoterminowy plan i rozumieć każdą podejmowaną decyzję.',
        cta: 'Zapisz się na kurs'
      },
      good_fit: {
        title: 'Kurs prawdopodobnie jest dla Ciebie',
        text: 'Większość materiału będzie dla Ciebie przydatna. Zapoznaj się z programem, aby sprawdzić, czy pozostałe tematy odpowiadają Twoim potrzebom.',
        cta: 'Zapisz się na kurs'
      },
      not_fit: {
        title: 'Kurs może obecnie nie odpowiadać Twoim oczekiwaniom',
        text: 'Kurs koncentruje się na spokojnym, długoterminowym inwestowaniu dla początkujących. Jeżeli szukasz szybkich zysków lub konkretnych rekomendacji produktów, prawdopodobnie nie spełni Twoich oczekiwań.',
        cta: 'Zobacz program'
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

  /* ---------- Formularz demonstracyjny ---------- */
  var form = document.getElementById(FORM_ID);
  var success = document.getElementById('form-success');
  if (form) {
    var submitBtn = form.querySelector('[type="submit"]');
    var started = false;
    var leadSent = false; // sukces najwyżej raz na wyświetlenie strony

    function onFirstChange() {
      if (started || leadSent) return;
      started = true;
      track('form_start', { form_id: FORM_ID });
    }
    form.addEventListener('input', onFirstChange);
    form.addEventListener('change', onFirstChange);

    var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    var rules = {
      email: function (el) {
        var v = el.value.trim();
        if (!v) return 'Podaj adres e-mail.';
        if (!EMAIL_RE.test(v)) return 'Podaj poprawny adres e-mail, np. test@example.com.';
        return '';
      },
      term: function (el) {
        return el.value ? '' : 'Wybierz termin rozpoczęcia.';
      },
      experience: function (el) {
        return el.value ? '' : 'Wybierz poziom doświadczenia.';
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

    // Walidacja przy opuszczeniu pola i przy poprawianiu już oznaczonego błędu.
    Object.keys(rules).forEach(function (name) {
      var field = form.elements[name];
      if (!field) return;
      field.addEventListener('blur', function () {
        if (field.value || field.getAttribute('aria-invalid')) validateField(field);
      });
      field.addEventListener(field.tagName === 'SELECT' ? 'change' : 'input', function () {
        if (field.getAttribute('aria-invalid')) validateField(field);
      });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault(); // demonstracja: brak żądania do serwera i brak danych w adresie URL
      if (leadSent) return; // ponowne kliknięcie po sukcesie nie tworzy drugiego sukcesu

      // 1. Walidacja
      var firstInvalid = null;
      Object.keys(rules).forEach(function (name) {
        var field = form.elements[name];
        if (field && !validateField(field) && !firstInvalid) firstInvalid = field;
      });
      if (firstInvalid) {
        firstInvalid.focus();
        return; // błędne dane: brak sygnału lead_success
      }

      // 2. Sukces demonstracji (symulacja potwierdzenia – opisana jawnie w raporcie).
      leadSent = true;
      if (submitBtn) submitBtn.disabled = true; // przycisk zostaje zablokowany
      track('lead_success', { form_id: FORM_ID }); // bez wartości pól

      form.reset();
      form.hidden = true;
      success.hidden = false;
      success.focus();
    });
  }

  /* ---------- Rok w stopce ---------- */
  var year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());
})();
