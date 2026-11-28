/* ==========================================================================
   Zgody (wariant podstawowy) – ładowany SYNCHRONICZNIE w <head>, przed GTM.

   1. Ustawia domyślny stan Consent Mode: wszystko "denied".
   2. Jeśli użytkownik wybrał wcześniej, odtwarza wybór (localStorage).
   3. Wyświetla baner z odrębnym wyborem: analityka / marketing.
   4. Każda decyzja → gtag('consent','update',…) + zdarzenie dataLayer:
        { event: 'consent_update', analytics_consent: 'granted'|'denied',
          marketing_consent: 'granted'|'denied' }
      W GTM tagi GA4 i Clarity uruchamiamy TYLKO przy analytics_consent = granted,
      a Meta Pixel TYLKO przy marketing_consent = granted (zmienne warstwy danych
      + reguły z warunkiem). Sam stan "denied" nie wystarcza – blokadę
      sprawdzamy w GTM Preview i w zakładce Sieć.

   Jeśli w etapie 3 użyjecie Cookiebot lub innego CMP, ten plik można
   zastąpić skryptem CMP – trzeba wtedy zapisać w raporcie nazwę CMP
   i jego zdarzenie aktualizacji zgody (np. cookie_consent_update).
   ========================================================================== */

(function () {
  'use strict';

  var STORAGE_KEY = 'pp_consent_v1';

  document.documentElement.classList.add('js');

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };

  // 1. Domyślnie brak zgody.
  window.gtag('consent', 'default', {
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    functionality_storage: 'granted',
    security_storage: 'granted'
  });

  function readSaved() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var v = JSON.parse(raw);
      if (typeof v.analytics !== 'boolean' || typeof v.marketing !== 'boolean') return null;
      return v;
    } catch (e) { return null; }
  }

  function apply(choice, source) {
    var a = choice.analytics ? 'granted' : 'denied';
    var m = choice.marketing ? 'granted' : 'denied';
    window.gtag('consent', 'update', {
      analytics_storage: a,
      ad_storage: m,
      ad_user_data: m,
      ad_personalization: m
    });
    window.dataLayer.push({
      event: 'consent_update',
      analytics_consent: a,
      marketing_consent: m,
      consent_source: source // 'saved' (odtworzona) lub 'banner' (nowa decyzja)
    });
  }

  function save(choice) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        analytics: choice.analytics,
        marketing: choice.marketing,
        ts: new Date().toISOString()
      }));
    } catch (e) { /* tryb prywatny – wybór działa do końca wizyty */ }
  }

  // 2. Odtworzenie wcześniejszego wyboru (przed załadowaniem GTM).
  var saved = readSaved();
  if (saved) apply(saved, 'saved');

  // 3. Baner.
  var BANNER_HTML =
    '<section class="consent" id="consent" role="dialog" aria-modal="false" aria-labelledby="consent-title" hidden>' +
      '<h2 id="consent-title">Your privacy</h2>' +
      '<p>This website is an educational project. With your consent, we use analytics tools (Google Analytics 4, Microsoft Clarity) ' +
      'to understand how the site is used, and marketing tools (Meta Pixel) to measure advertising performance. ' +
      'These tools remain inactive unless you consent. <a href="privacy.html">Learn more</a></p>' +
      '<fieldset class="consent__options" id="consent-options" hidden>' +
        '<legend class="sr-only">Choose categories</legend>' +
        '<div class="consent__opt">' +
          '<input type="checkbox" id="c-analytics">' +
          '<label for="c-analytics">Analytics</label>' +
          '<small>Google Analytics 4 and Microsoft Clarity: visit statistics, scroll depth and click behavior.</small>' +
        '</div>' +
        '<div class="consent__opt">' +
          '<input type="checkbox" id="c-marketing">' +
          '<label for="c-marketing">Marketing</label>' +
          '<small>Meta Pixel: advertising measurement and remarketing.</small>' +
        '</div>' +
      '</fieldset>' +
      '<div class="consent__actions">' +
        '<button type="button" class="btn btn--secondary" data-consent="reject">Reject all</button>' +
        '<button type="button" class="btn btn--secondary" data-consent="settings" aria-expanded="false" aria-controls="consent-options">Customize</button>' +
        '<button type="button" class="btn btn--secondary" data-consent="save" hidden>Save preferences</button>' +
        '<button type="button" class="btn" data-consent="accept">Accept all</button>' +
      '</div>' +
    '</section>';

  function init() {
    var wrap = document.createElement('div');
    wrap.innerHTML = BANNER_HTML;
    var banner = wrap.firstChild;
    document.body.appendChild(banner);

    var options = banner.querySelector('#consent-options');
    var cbA = banner.querySelector('#c-analytics');
    var cbM = banner.querySelector('#c-marketing');
    var btnSettings = banner.querySelector('[data-consent="settings"]');
    var btnSave = banner.querySelector('[data-consent="save"]');
    var lastFocus = null;

    function showSettings(show) {
      options.hidden = !show;
      btnSave.hidden = !show;
      btnSettings.hidden = show;
      btnSettings.setAttribute('aria-expanded', String(show));
    }

    function open(withSettings) {
      var current = readSaved() || { analytics: false, marketing: false };
      cbA.checked = current.analytics;
      cbM.checked = current.marketing;
      showSettings(!!withSettings);
      lastFocus = document.activeElement;
      banner.hidden = false;
      banner.querySelector('h2').setAttribute('tabindex', '-1');
      banner.querySelector('h2').focus();
    }

    function close() {
      banner.hidden = true;
      if (lastFocus && lastFocus.focus && lastFocus !== document.body) lastFocus.focus();
    }

    function decide(choice) {
      save(choice);
      apply(choice, 'banner');
      close();
    }

    banner.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-consent]');
      if (!btn) return;
      switch (btn.getAttribute('data-consent')) {
        case 'accept': decide({ analytics: true, marketing: true }); break;
        case 'reject': decide({ analytics: false, marketing: false }); break;
        case 'settings': showSettings(true); cbA.focus(); break;
        case 'save': decide({ analytics: cbA.checked, marketing: cbM.checked }); break;
      }
    });

    banner.addEventListener('keydown', function (e) {
      // Escape zamyka baner tylko gdy decyzja już istnieje (zmiana ustawień).
      if (e.key === 'Escape' && readSaved()) close();
    });

    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-open-consent]')) { e.preventDefault(); open(true); }
    });

    if (!saved) open(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Do testów w konsoli: ppConsent.reset() czyści zapisany wybór.
  window.ppConsent = {
    get: readSaved,
    reset: function () { try { localStorage.removeItem(STORAGE_KEY); } catch (e) {} location.reload(); }
  };
})();
