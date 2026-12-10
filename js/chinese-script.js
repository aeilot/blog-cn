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
  var requested = current;
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var swapTimer;
  var swapTargets = [];
  var swapping = false;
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

  function changesFor(value) {
    var simplified = value === 'hans';
    var changes = [];
    function text(node, next) {
      if (node.nodeValue !== next) changes.push({
        element: /\S/.test(node.nodeValue + next) ? node.parentElement : null,
        update: function () { node.nodeValue = next; }
      });
    }
    function attribute(element, name, next) {
      if (element.getAttribute(name) !== next) changes.push({update: function () {
        if (next === null) element.removeAttribute(name);
        else element.setAttribute(name, next);
      }});
    }
    function hasVisibleText(node) {
      return node && node.nodeType !== Node.COMMENT_NODE && /\S/.test(node.textContent);
    }
    // Patch matching nodes in place so images, links, media and unchanged paragraphs survive.
    function patchChildren(element, next) {
      var oldNodes = Array.from(element.childNodes);
      var newNodes = Array.from(next.childNodes);
      newNodes.forEach(function (newNode, index) {
        var oldNode = oldNodes[index];
        if (!oldNode) {
          changes.push({element: hasVisibleText(newNode) ? element : null, update: function () { element.appendChild(newNode.cloneNode(true)); }});
        } else if (oldNode.nodeType !== newNode.nodeType || oldNode.nodeName !== newNode.nodeName) {
          changes.push({element: hasVisibleText(oldNode) || hasVisibleText(newNode) ? element : null, update: function () { oldNode.replaceWith(newNode.cloneNode(true)); }});
        } else if (oldNode.nodeType === Node.TEXT_NODE) {
          text(oldNode, newNode.nodeValue);
        } else if (oldNode.nodeType === Node.ELEMENT_NODE) {
          Array.from(oldNode.attributes).forEach(function (attr) {
            if (!newNode.hasAttribute(attr.name)) attribute(oldNode, attr.name, null);
          });
          Array.from(newNode.attributes).forEach(function (attr) { attribute(oldNode, attr.name, attr.value); });
          patchChildren(oldNode, newNode);
        }
      });
      oldNodes.slice(newNodes.length).forEach(function (node) {
        changes.push({element: hasVisibleText(node) ? element : null, update: function () { node.remove(); }});
      });
    }
    textNodes.forEach(function (entry) { text(entry.node, simplified ? entry.simplified : entry.original); });
    attributes.forEach(function (entry) { attribute(entry.element, entry.name, simplified ? entry.simplified : entry.original); });
    explicit.forEach(function (entry) {
      var next = simplified ? entry.simplified : entry.original;
      if (entry.element.textContent !== next) changes.push({element: entry.element, update: function () { entry.element.textContent = next; }});
    });
    if (value !== current) bodies.forEach(function (entry) {
      var next = document.createElement('template');
      next.innerHTML = simplified ? entry.simplified : entry.original;
      if (simplified) attributeValues(next.content, false);
      patchChildren(entry.element, next.content);
    });
    document.querySelectorAll('.script-version-note').forEach(function (note) {
      if (note.hidden === simplified) changes.push({element: note, update: function () { note.hidden = !simplified; }});
    });
    document.querySelectorAll('[data-script-toggle]').forEach(function (button) {
      var next = simplified ? '简体' : '繁體';
      if (button.textContent !== next) changes.push({element: button, update: function () { button.textContent = next; }});
      attribute(button, 'lang', simplified ? 'zh-Hans' : 'zh-Hant');
      attribute(button, 'aria-label', simplified ? '简体，点击切换为繁体' : '繁體，點擊切換為簡體');
    });
    return changes;
  }

  function apply(value, announce) {
    var simplified = value === 'hans';
    changesFor(value).forEach(function (change) { change.update(); });
    document.documentElement.lang = simplified && /^zh(?:-|$)/i.test(originalLang) ? 'zh-Hans' : originalLang;
    document.title = simplified ? convert(originalTitle) : originalTitle;
    if (simplified && articleTitle) {
      var original = explicit.find(function (entry) { return entry.element === articleTitle; });
      document.title = convert(originalTitle).replace(convert(original.original), original.simplified);
    }
    if (announce) {
      document.querySelectorAll('.script-status').forEach(function (status) {
        status.textContent = simplified ? '已切换为简体阅读。' : '已切換為繁體閱讀。';
      });
    }
    current = value;
  }

  function clearSwap() {
    window.clearTimeout(swapTimer);
    swapTargets.forEach(function (element) {
      element.classList.remove('t-text-swap', 'is-exit', 'is-enter-start');
      element.style.removeProperty('--script-swap-display');
      if (element.getAttribute('class') === '') element.removeAttribute('class');
      if (element.getAttribute('style') === '') element.removeAttribute('style');
    });
    document.querySelectorAll('[data-script-toggle]').forEach(function (button) { button.removeAttribute('aria-busy'); });
    swapTargets = [];
    swapping = false;
  }

  function switchScript(value, animate) {
    requested = value;
    if (!animate || reducedMotion.matches) {
      clearSwap();
      apply(value, animate);
      return;
    }
    if (swapping || value === current) return;
    swapping = true;
    var duration = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--text-swap-dur')) || 150;
    swapTargets = Array.from(new Set(changesFor(value).map(function (change) { return change.element; }).filter(function (element) {
      if (!element || element.closest('[data-script-instant]')) return false;
      if (!element.matches('.script-version-note') && element.closest(ignored)) return false;
      var bounds = element.getBoundingClientRect();
      return bounds.height > 0 && bounds.bottom > 0 && bounds.top < window.innerHeight;
    })));
    // A child that changes along with its parent only needs one transition.
    swapTargets = swapTargets.filter(function (element) {
      return !swapTargets.some(function (other) { return other !== element && other.contains(element); });
    });
    swapTargets.forEach(function (element) {
      element.style.setProperty('--script-swap-display', getComputedStyle(element).display);
    });
    swapTargets.forEach(function (element) { element.classList.add('t-text-swap'); });
    void document.body.offsetHeight;
    swapTargets.forEach(function (element) { element.classList.add('is-exit'); });
    document.querySelectorAll('[data-script-toggle]').forEach(function (button) { button.setAttribute('aria-busy', 'true'); });
    swapTimer = window.setTimeout(function () {
      // Keep the footer control in place when font metrics or the version note change height.
      var anchor = document.querySelector('[data-script-toggle]');
      if (anchor) anchor.classList.remove('t-text-swap', 'is-exit', 'is-enter-start');
      var anchorTop = anchor ? anchor.getBoundingClientRect().top : null;
      var anchorVisible = anchorTop !== null && anchorTop >= 0 && anchorTop < window.innerHeight;
      apply(requested, true);
      if (anchorVisible) window.scrollBy({top: anchor.getBoundingClientRect().top - anchorTop, behavior: 'instant'});
      swapTargets = swapTargets.filter(function (element) { return element.isConnected; });
      swapTargets.forEach(function (element) {
        element.classList.remove('t-text-swap', 'is-exit', 'is-enter-start');
        element.style.removeProperty('--script-swap-display');
        element.style.setProperty('--script-swap-display', getComputedStyle(element).display);
        element.classList.add('t-text-swap', 'is-enter-start');
      });
      void document.body.offsetHeight;
      swapTargets.forEach(function (element) { element.classList.remove('is-enter-start'); });
      swapTimer = window.setTimeout(function () {
        clearSwap();
        if (requested !== current) switchScript(requested, true);
      }, duration);
    }, duration);
  }

  document.querySelectorAll('[data-script-toggle]').forEach(function (button) {
    button.hidden = false;
    button.addEventListener('click', function () {
      var value = requested === 'hans' ? 'hant' : 'hans';
      switchScript(value, true);
      rememberPreference(value);
    });
  });
  switchScript(readPreference(), false);
  window.addEventListener('pageshow', function () { switchScript(readPreference(), false); });
  window.addEventListener('storage', function (event) {
    if (event.key === preferenceKey || event.key === null) switchScript(readPreference(), false);
  });
  reducedMotion.addEventListener('change', function () {
    if (reducedMotion.matches && swapping) switchScript(requested, false);
  });
})();
