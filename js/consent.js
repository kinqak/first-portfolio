/* ==========================================================================
   Zgody – Cookiebot (CMP) + most do dataLayer.
   Ładowany SYNCHRONICZNIE w <head>, PRZED skryptem Cookiebot i przed GTM.

   1. Ustawia domyślny stan Google Consent Mode: wszystko "denied"
      (Cookiebot ma wyłączone własne wartości domyślne:
       data-consentmode-defaults="disabled", więc nie ma dwóch komend default).
   2. Cookiebot wyświetla baner i sam aktualizuje Consent Mode
      (statistics → analytics_storage, marketing → ad_storage/ad_user_data/ad_personalization).
   3. Most: gdy Cookiebot zgłosi gotową zgodę (zdarzenie okna CookiebotOnConsentReady
      – przy wczytaniu, jeśli zgoda była zapisana, oraz po każdej decyzji),
      wysyłamy do dataLayer to samo zdarzenie co wcześniej:
        { event: 'consent_update', analytics_consent: 'granted'|'denied',
          marketing_consent: 'granted'|'denied', consent_source: 'cookiebot' }
      Dzięki temu reguły w GTM (warunek analytics_consent = granted) się nie zmieniają.
      Cookiebot dodatkowo sam wysyła do dataLayer swoje zdarzenia:
      cookie_consent_update, cookie_consent_statistics, cookie_consent_marketing.
   4. Przy wycofaniu zgody usuwamy ciasteczka narzędzi zapisane w domenie strony.

   Cookiebot: data-blockingmode="manual" – Cookiebot NIE blokuje skryptów sam;
   o uruchamianiu tagów decyduje GTM (wariant podstawowy z instrukcji projektu).
   ========================================================================== */

(function () {
  'use strict';

  document.documentElement.classList.add('js');

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };

  // 1. Domyślnie brak zgody (czekamy max 500 ms na Cookiebot przy kolejnych wizytach).
  window.gtag('consent', 'default', {
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    functionality_storage: 'granted',
    security_storage: 'granted',
    wait_for_update: 500
  });

  function state() {
    var c = window.Cookiebot && window.Cookiebot.consent;
    return {
      analytics: !!(c && c.statistics),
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

  var lastKey = null;

  function pushConsent() {
    var s = state();
    var key = s.analytics + '|' + s.marketing;
    if (key === lastKey) return; // ta sama decyzja – bez duplikatu
    lastKey = key;

    var a = s.analytics ? 'granted' : 'denied';
    var m = s.marketing ? 'granted' : 'denied';

    // Cookiebot aktualizuje Consent Mode sam; powtarzamy dla pewności (bez skutków ubocznych).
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
      consent_source: 'cookiebot'
    });

    if (a === 'denied') clearCookies(['_ga', '_gid', '_gat', '_clck', '_clsk']);
    if (m === 'denied') clearCookies(['_fbp', '_fbc']);
  }

  window.addEventListener('CookiebotOnConsentReady', pushConsent);

  // „Cookie settings” w stopce i na stronie prywatności → ponowne otwarcie banera Cookiebot.
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-open-consent]')) return;
    e.preventDefault();
    if (window.Cookiebot && typeof window.Cookiebot.renew === 'function') {
      window.Cookiebot.renew();
    } else {
      alert('The cookie consent tool could not be loaded. Please disable any content blockers and reload the page.');
    }
  });

  // Do testów w konsoli: ppConsent.get() – aktualny stan, ppConsent.reset() – ponowny wybór.
  window.ppConsent = {
    get: state,
    reset: function () { if (window.Cookiebot) window.Cookiebot.renew(); },
    clearCookies: clearCookies
  };
})();
