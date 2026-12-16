/* Conversion layer events. GA4 only, and only after consent: window.gtag exists only once the visitor has
 * accepted analytics (see /consent.js, which also keeps the entry page and tracks links to /licensing/). */
(function () {
  var K = 'qes_entry';   // written by /consent.js, only after consent
  function entry() {
    try { var v = sessionStorage.getItem(K); if (v) return v; } catch (e) {}
    var r = document.referrer;
    return (!r || r.indexOf(location.origin) !== 0) ? location.pathname : '(not set)';
  }
  function send(name, el) {
    if (typeof window.gtag !== 'function') return;
    var box = el.closest('[data-page-type]');
    window.gtag('event', name, { page_type: box ? box.getAttribute('data-page-type') : 'other',
      entry_page: entry(), source_page: location.pathname, transport_type: 'beacon' });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-ev]');
    if (a) send(a.getAttribute('data-ev'), a);
  });
  document.querySelectorAll('form[data-ev-form]').forEach(function (f) {
    var s = f.querySelector('input[name=source_page]');
    if (s) s.value = location.pathname;
    f.addEventListener('submit', function () { send(f.getAttribute('data-ev-form'), f); });
  });
})();
