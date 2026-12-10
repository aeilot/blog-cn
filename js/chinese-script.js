(function () {
  'use strict';
  if (!window.OpenCC) return;

  var convert = window.OpenCC.Converter({from: 'tw', to: 'cn'});
  var preferenceKey = 'wenji.chinese-script';
  var ignored = 'script, style, template, pre, code, kbd, samp, textarea, svg, [translate="no"], [data-script-ignore], [lang="en"]';
  var textNodes = [];
  var attributes = [];
  var explicit = [];
  var bodies = [];
  var current = 'hant';
  var originalLang = document.documentElement.lang;
  var originalTitle = document.title;
  var articleTitle = document.querySelector('.post-page-title[data-hans-text], #installation-title[data-hans-text]');

  function rememberPreference(value) {
    try { window.localStorage.setItem(preferenceKey, value); } catch (_) { /* Reading still works without storage. */ }
  }

  function readPreference() {
    try { return window.localStorage.getItem(preferenceKey) === 'hans' ? 'hans' : 'hant'; }
    catch (_) { return 'hant'; }
  }

  function attributeValues(root, remember) {
    root.querySelectorAll('[alt], [title], [aria-label]').forEach(function (element) {
      if (element.closest(ignored)) return;
      if (remember && element.closest('[data-version-content]')) return;
      ['alt', 'title', 'aria-label'].forEach(function (name) {
        if (!element.hasAttribute(name)) return;
        var value = element.getAttribute(name);
        if (remember) attributes.push({element: element, name: name, original: value, simplified: convert(value)});
        else element.setAttribute(name, convert(value));
      });
    });
  }

  var walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    var node = walker.currentNode;
    if (!node.parentElement || node.parentElement.closest(ignored + ', [data-version-content], [data-hans-text]')) continue;
    if (!/[\u3400-\u9fff]/.test(node.nodeValue)) continue;
    textNodes.push({node: node, original: node.nodeValue, simplified: convert(node.nodeValue)});
  }
  attributeValues(document, true);
  document.querySelectorAll('[data-hans-text]').forEach(function (element) {
    explicit.push({element: element, original: element.textContent, simplified: element.getAttribute('data-hans-text')});
  });
  document.querySelectorAll('[data-version-content]').forEach(function (element) {
    var alternate = element.nextElementSibling;
    if (!alternate || !alternate.matches('template[data-simplified-content]')) return;
    bodies.push({element: element, original: element.innerHTML, simplified: alternate.innerHTML});
  });

  function apply(value, announce) {
    var simplified = value === 'hans';
    textNodes.forEach(function (entry) { entry.node.nodeValue = simplified ? entry.simplified : entry.original; });
    attributes.forEach(function (entry) { entry.element.setAttribute(entry.name, simplified ? entry.simplified : entry.original); });
    explicit.forEach(function (entry) { entry.element.textContent = simplified ? entry.simplified : entry.original; });
    if (value !== current) {
      bodies.forEach(function (entry) {
        entry.element.innerHTML = simplified ? entry.simplified : entry.original;
        if (simplified) attributeValues(entry.element, false);
      });
    }
    document.querySelectorAll('.script-version-note').forEach(function (note) { note.hidden = !simplified; });
    document.documentElement.lang = simplified && /^zh(?:-|$)/i.test(originalLang) ? 'zh-Hans' : originalLang;
    document.title = simplified ? convert(originalTitle) : originalTitle;
    if (simplified && articleTitle) {
      var original = explicit.find(function (entry) { return entry.element === articleTitle; });
      document.title = convert(originalTitle).replace(convert(original.original), original.simplified);
    }
    document.querySelectorAll('[data-script-toggle]').forEach(function (button) {
      button.textContent = simplified ? '简体' : '繁體';
      button.lang = simplified ? 'zh-Hans' : 'zh-Hant';
      button.setAttribute('aria-label', simplified ? '简体，点击切换为繁体' : '繁體，點擊切換為簡體');
    });
    if (announce) {
      document.querySelectorAll('.script-status').forEach(function (status) {
        status.textContent = simplified ? '已切换为简体阅读。' : '已切換為繁體閱讀。';
      });
    }
    current = value;
  }

  document.querySelectorAll('[data-script-toggle]').forEach(function (button) {
    button.hidden = false;
    button.addEventListener('click', function () {
      var value = current === 'hans' ? 'hant' : 'hans';
      apply(value, true);
      rememberPreference(value);
    });
  });
  apply(readPreference(), false);
  window.addEventListener('pageshow', function () { apply(readPreference(), false); });
  window.addEventListener('storage', function (event) {
    if (event.key === preferenceKey || event.key === null) apply(readPreference(), false);
  });
})();
