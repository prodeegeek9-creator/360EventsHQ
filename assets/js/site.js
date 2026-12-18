/*!
 * 360EventsHQ — site behaviour. No dependencies; loaded with `defer`.
 * Everything is attached with event listeners (no inline handlers), so the
 * pages work under a strict Content-Security-Policy (script-src 'self').
 */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var mqNav = window.matchMedia('(max-width: 1024px)');
  var mqFooter = window.matchMedia('(max-width: 768px)');
  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var CONTACT_EMAIL = 'hello@360eventshq.com';

  function onMq(mq, fn) {
    if (mq.addEventListener) mq.addEventListener('change', fn); else mq.addListener(fn);
  }
  // Scrolling done by script ignores the CSS reduced-motion rules, so ask here.
  function scrollBehavior() { return mqReduce.matches ? 'auto' : 'smooth'; }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function svg(paths, size, extra) {
    return '<svg class="icon" width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"' +
      (extra || '') + '>' + paths + '</svg>';
  }
  var ICONS = {
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>'
  };

  /* ------------------------------------------------------------ year */
  $$('[data-year]').forEach(function (el) { el.textContent = String(new Date().getFullYear()); });

  /* ------------------------------------------------------------ focus trap */
  function focusables(root) {
    return $$('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', root)
      .filter(function (el) { return el.offsetWidth || el.offsetHeight || el.getClientRects().length; });
  }
  function trapTab(e, root) {
    if (e.key !== 'Tab') return;
    var f = focusables(root);
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ------------------------------------------------------------ nav dropdowns */
  var dropdowns = $$('[data-dropdown]');
  function setDropdown(dd, open) {
    dd.classList.toggle('open', open);
    $('.nav-dd-btn', dd).setAttribute('aria-expanded', String(open));
  }
  function closeDropdowns(except) {
    dropdowns.forEach(function (dd) { if (dd !== except) setDropdown(dd, false); });
  }
  dropdowns.forEach(function (dd) {
    var btn = $('.nav-dd-btn', dd);
    btn.addEventListener('click', function (e) {
      var open = !dd.classList.contains('open');
      closeDropdowns(dd);
      setDropdown(dd, open);
      if (open && e.detail === 0) { var first = $('a', dd); if (first) first.focus(); }
    });
    dd.addEventListener('keydown', function (e) {
      var links = $$('.nav-dd-menu a', dd);
      var i = links.indexOf(document.activeElement);
      if (e.key === 'Escape' && dd.classList.contains('open')) { setDropdown(dd, false); btn.focus(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); if (!dd.classList.contains('open')) setDropdown(dd, true); (links[i + 1] || links[0]).focus(); }
      else if (e.key === 'ArrowUp' && i > -1) { e.preventDefault(); (links[i - 1] || links[links.length - 1]).focus(); }
    });
    dd.addEventListener('focusout', function (e) {
      if (!dd.contains(e.relatedTarget)) setDropdown(dd, false);
    });
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-dropdown]')) closeDropdowns();
  });

  /* ------------------------------------------------------------ mobile menu */
  var menu = $('#mobile-menu');
  var menuBtn = $('[data-menu-open]');
  if (menu && menuBtn) {
    var panel = $('.mobile-menu-panel', menu);
    var lastFocus = null;
    var openMenu = function () {
      lastFocus = document.activeElement;
      menu.hidden = false;
      document.body.classList.add('menu-open');
      menuBtn.setAttribute('aria-expanded', 'true');
      $('.mobile-menu-close', menu).focus();
    };
    var closeMenu = function (restore) {
      if (menu.hidden) return;
      menu.hidden = true;
      document.body.classList.remove('menu-open');
      menuBtn.setAttribute('aria-expanded', 'false');
      if (restore !== false) (lastFocus || menuBtn).focus();
    };
    menuBtn.addEventListener('click', openMenu);
    $$('[data-menu-close]', menu).forEach(function (b) { b.addEventListener('click', function () { closeMenu(); }); });
    menu.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeMenu();
      trapTab(e, panel);
    });
    menu.addEventListener('click', function (e) { if (e.target.closest('a[href]')) closeMenu(false); });
    onMq(mqNav, function (e) { if (!e.matches) closeMenu(false); });
    $$('.mob-acc', menu).forEach(function (btn) {
      var sub = document.getElementById(btn.getAttribute('aria-controls'));
      var setOpen = function (open) { btn.setAttribute('aria-expanded', String(open)); sub.hidden = !open; };
      if ($('[aria-current="page"]', sub)) setOpen(true);
      btn.addEventListener('click', function () { setOpen(btn.getAttribute('aria-expanded') !== 'true'); });
    });
  }

  /* ------------------------------------------------------------ footer accordion */
  var footerCols = $$('[data-footer-acc]');
  function syncFooter() {
    footerCols.forEach(function (d) {
      d.open = !mqFooter.matches;
      $('summary', d).tabIndex = mqFooter.matches ? 0 : -1;
    });
  }
  if (footerCols.length) {
    syncFooter();
    onMq(mqFooter, syncFooter);
    footerCols.forEach(function (d) {
      $('summary', d).addEventListener('click', function (e) { if (!mqFooter.matches) e.preventDefault(); });
    });
  }

  /* ------------------------------------------------------------ toast */
  var toastEl = document.createElement('div');
  toastEl.className = 'toast';
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');
  document.body.appendChild(toastEl);
  var toastTimer;
  function toast(message) {
    toastEl.innerHTML = svg(ICONS.check, 18) + '<span>' + esc(message) + '</span>';
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2800);
  }

  /* ------------------------------------------------------------ modal dialog */
  var modal, modalReturn;
  function getModal() {
    if (modal) return modal;
    modal = document.createElement('dialog');
    modal.className = 'modal';
    modal.setAttribute('aria-labelledby', 'modal-title');
    modal.setAttribute('aria-describedby', 'modal-text');
    document.body.appendChild(modal);
    modal.addEventListener('click', function (e) {
      if (e.target.closest('[data-modal-close]')) { modal.close(); return; }
      if (e.target !== modal) return;
      var r = modal.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
    });
    modal.addEventListener('close', function () { if (modalReturn && modalReturn.focus) modalReturn.focus(); });
    return modal;
  }
  function openModal(opts) {
    var m = getModal();
    var actions = (opts.actions || []).map(function (a) {
      return a.href
        ? '<a class="btn ' + (a.primary ? 'btn-primary' : 'btn-outline') + '" href="' + esc(a.href) + '">' + esc(a.label) + '</a>'
        : '<button type="button" class="btn ' + (a.primary ? 'btn-primary' : 'btn-outline') + '" data-modal-close>' + esc(a.label) + '</button>';
    }).join('');
    m.innerHTML =
      '<button type="button" class="modal-close" aria-label="Close dialog" data-modal-close>' + svg(ICONS.x, 20) + '</button>' +
      '<div class="modal-icon">' + svg(ICONS.sparkles, 22) + '</div>' +
      '<h2 id="modal-title">' + esc(opts.title) + '</h2>' +
      '<p id="modal-text">' + esc(opts.text) + '</p>' +
      (actions ? '<div class="modal-actions">' + actions + '</div>' : '');
    modalReturn = document.activeElement;
    if (typeof m.showModal === 'function') m.showModal(); else m.setAttribute('open', '');
    var primary = $('.modal-actions .btn', m);
    (primary || $('.modal-close', m)).focus();
  }
  // Account-only actions in the demos: <button data-demo="Sending invitations">
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-demo]');
    if (!el) return;
    e.preventDefault();
    var feature = el.getAttribute('data-demo') || 'This feature';
    openModal({
      title: el.getAttribute('data-demo-title') || 'Available in your account',
      text: el.getAttribute('data-demo-text') ||
        feature + ' works in a real 360EventsHQ account. This page is a demo with sample data, so nothing is saved or sent. ' +
        'Create an account to try it with your own events — 14-day free trial, no credit card required.',
      actions: [{ label: 'Create free account', href: 'get-started.html', primary: true }, { label: 'Keep exploring' }]
    });
  });

  /* ------------------------------------------------------------ tabs (WAI-ARIA) */
  $$('[role="tablist"]').forEach(function (list) {
    var tabs = $$('[role="tab"]', list);
    function select(tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        var p = document.getElementById(t.getAttribute('aria-controls'));
        if (p) p.hidden = !on;
      });
      if (focus) tab.focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(t); });
      t.addEventListener('keydown', function (e) {
        var n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (n === undefined) return;
        e.preventDefault();
        select(tabs[(n + tabs.length) % tabs.length], true);
      });
    });
  });

  /* ------------------------------------------------------------ hero headline animation (pause/play)
     It starts paused for visitors who prefer reduced motion (the CSS keeps it
     still for them until .is-playing is set); the button switches it either way. */
  $$('[data-hero-pause]').forEach(function (btn) {
    var hero = btn.closest('.hero');
    var label = $('span', btn);
    if (!hero) return;
    function setPaused(paused) {
      hero.classList.toggle('is-paused', paused);
      hero.classList.toggle('is-playing', !paused);
      label.textContent = paused ? 'Play animation' : 'Pause animation';
      var old = $('svg', btn);
      if (old) old.outerHTML = svg(paused ? '<polygon points="6 3 20 12 6 21 6 3"/>' :
        '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>', 14);
    }
    if (mqReduce.matches) setPaused(true);
    btn.addEventListener('click', function () { setPaused(!hero.classList.contains('is-paused')); });
  });

  /* ------------------------------------------------------------ billing toggle */
  $$('[data-billing]').forEach(function (group) {
    var scope = group.closest('[data-pricing]') || document;
    var buttons = $$('button[data-period]', group);
    function apply(period) {
      buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-period') === period)); });
      $$('[data-monthly][data-annual]', scope).forEach(function (el) {
        el.textContent = el.getAttribute('data-' + period);
      });
      $$('a[data-plan]', scope).forEach(function (a) {
        a.href = 'get-started.html?plan=' + encodeURIComponent(a.getAttribute('data-plan')) + '&billing=' + period;
      });
    }
    buttons.forEach(function (b) { b.addEventListener('click', function () { apply(b.getAttribute('data-period')); }); });
  });

  /* ------------------------------------------------------------ countdowns */
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  var countdowns = $$('[data-countdown]');
  function tick() {
    var now = Date.now();
    countdowns.forEach(function (el) {
      var diff = Math.max(0, new Date(el.getAttribute('data-countdown')).getTime() - now);
      var s = Math.floor(diff / 1000);
      var parts = { days: Math.floor(s / 86400), hours: Math.floor(s % 86400 / 3600), minutes: Math.floor(s % 3600 / 60), seconds: s % 60 };
      $$('[data-unit]', el).forEach(function (u) {
        var k = u.getAttribute('data-unit');
        u.textContent = k === 'days' ? String(parts.days) : pad(parts[k]);
      });
    });
  }
  if (countdowns.length) { tick(); setInterval(tick, 1000); }
  $$('[data-days-until]').forEach(function (el) {
    var target = new Date(el.getAttribute('data-days-until')).getTime();
    el.textContent = String(Math.max(0, Math.floor((target - Date.now()) / 86400000)));
  });

  /* ------------------------------------------------------------ favourites */
  var FAV_KEY = '360ehq:favourites';
  function getFavs() {
    try { return JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch (err) { return []; }
  }
  function setFavs(list) {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(list)); } catch (err) { /* storage disabled */ }
  }
  function syncFavs() {
    var favs = getFavs();
    $$('[data-fav]').forEach(function (b) {
      var on = favs.indexOf(b.getAttribute('data-fav')) > -1;
      b.setAttribute('aria-pressed', String(on));
      var label = b.getAttribute('data-fav-label');
      if (label) b.setAttribute('aria-label', 'Save ' + label);
      var text = $('[data-fav-text]', b);
      if (text) text.textContent = on ? 'Saved' : 'Save';
    });
    document.dispatchEvent(new CustomEvent('favs:change'));
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-fav]');
    if (!b) return;
    e.preventDefault();
    var id = b.getAttribute('data-fav');
    var favs = getFavs();
    var i = favs.indexOf(id);
    if (i > -1) favs.splice(i, 1); else favs.push(id);
    setFavs(favs);
    syncFavs();
    toast(i > -1 ? 'Removed from saved vendors' : 'Saved — find it with “Saved only” in the marketplace');
  });

  /* ------------------------------------------------------------ share / copy */
  function copyText(text, message) {
    var done = function () { toast(message || 'Copied to clipboard'); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text, done); });
    } else legacyCopy(text, done);
  }
  function legacyCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (err) { toast('Couldn’t copy — please copy the link from the address bar'); }
    ta.remove();
  }
  document.addEventListener('click', function (e) {
    var share = e.target.closest('[data-share]');
    var copy = e.target.closest('[data-copy]');
    if (share) {
      e.preventDefault();
      var url = share.getAttribute('data-share-url') || location.href;
      var title = share.getAttribute('data-share-title') || document.title;
      if (navigator.share) navigator.share({ title: title, url: url }).catch(function () {});
      else copyText(url, 'Link copied to clipboard');
    } else if (copy) {
      e.preventDefault();
      copyText(copy.getAttribute('data-copy'), copy.getAttribute('data-copy-message'));
    }
  });

  /* ------------------------------------------------------------ forms */
  function fieldError(field, message) {
    var id = field.id + '-error';
    var box = document.getElementById(id);
    if (!box) {
      box = document.createElement('p');
      box.className = 'field-error';
      box.id = id;
      (field.closest('.field') || field.parentNode).appendChild(box);
    }
    box.textContent = message || '';
    box.hidden = !message;
    var describedBy = (field.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
    if (message && describedBy.indexOf(id) < 0) describedBy.push(id);
    if (describedBy.length) field.setAttribute('aria-describedby', describedBy.join(' '));
    if (message) field.setAttribute('aria-invalid', 'true'); else field.removeAttribute('aria-invalid');
  }
  function messageFor(field) {
    var v = field.validity;
    var label = field.getAttribute('data-label') || 'This field';
    if (v.valueMissing) return field.type === 'radio' ? 'Please choose an option.' : label + ' is required.';
    if (v.typeMismatch && field.type === 'email') return 'Please enter a valid email address, like name@example.com.';
    if (v.patternMismatch) return field.getAttribute('data-pattern-message') || 'Please check the format.';
    if (v.rangeUnderflow || v.rangeOverflow) return 'Please enter a number between ' + field.min + ' and ' + field.max + '.';
    return field.validationMessage;
  }
  function validate(form) {
    var firstBad = null;
    var radiosSeen = {};
    $$('input, select, textarea', form).forEach(function (f) {
      if (f.type === 'hidden' || f.disabled || f.closest('.hp')) return;
      // Only spaces counts as empty
      if (f.required && (f.tagName === 'TEXTAREA' || /^(text|email|tel)$/.test(f.type)) && !f.value.trim()) f.value = '';
      if (f.type === 'radio') {
        if (radiosSeen[f.name]) return;
        radiosSeen[f.name] = true;
        var group = f.closest('fieldset');
        var ok = f.validity.valid;
        if (group) {
          var err = $('.field-error', group) ||
            group.appendChild(Object.assign(document.createElement('p'), { className: 'field-error', id: 'err-' + f.name }));
          err.textContent = ok ? '' : 'Please choose an option.';
          err.hidden = ok;
          $$('input[type="radio"]', group).forEach(function (r) {
            if (ok) r.removeAttribute('aria-describedby'); else r.setAttribute('aria-describedby', err.id);
          });
          if (!ok && !firstBad) firstBad = f;
        }
        return;
      }
      var good = f.checkValidity();
      fieldError(f, good ? '' : messageFor(f));
      if (!good && !firstBad) firstBad = f;
    });
    if (firstBad) firstBad.focus();
    return !firstBad;
  }
  function showStatus(form, kind, html) {
    var box = $('[data-form-status]', form.parentNode) || $('[data-form-status]', form);
    if (!box) return;
    box.className = 'form-status is-' + kind;
    box.innerHTML = html;
    box.hidden = false;
    box.setAttribute('tabindex', '-1');
    box.focus();
  }
  function formSummary(form) {
    var lines = [];
    $$('input, select, textarea', form).forEach(function (f) {
      if (!f.name || f.closest('.hp') || f.type === 'submit') return;
      if ((f.type === 'radio' || f.type === 'checkbox') && !f.checked) return;
      if (!f.value) return;
      var label = f.getAttribute('data-label') || f.name;
      var value = f.tagName === 'SELECT' ? f.options[f.selectedIndex].text : f.value;
      lines.push(label + ': ' + value);
    });
    return lines.join('\n');
  }
  // Free-trial requests go to the "signups" table of the Supabase project set in
  // scripts/build.py. The database rules (supabase/migrations) let visitors add a
  // row and nothing else, and check every value again.
  var SIGNUP_CHOICES = {
    role: ['planner', 'vendor', 'host', 'venue', 'other'],
    plan: ['starter', 'professional', 'enterprise'],
    billing: ['monthly', 'annual'],
    interest: ['mobile']
  };
  function sendSignup(form, url, key) {
    var el = form.elements;
    function text(name) { var v = el[name] ? el[name].value.trim() : ''; return v || null; }
    function choice(name) { var v = text(name); return SIGNUP_CHOICES[name].indexOf(v) >= 0 ? v : null; }
    var row = {
      full_name: text('full_name'), email: text('email'), phone: text('phone'), role: choice('role'),
      business: text('business'), city: text('city'), message: text('message'),
      plan: choice('plan'), billing: choice('billing'), interest: choice('interest'),
      wants_updates: Boolean(el.updates && el.updates.checked)
    };
    var headers = { apikey: key, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
    if (/^eyJ/.test(key)) headers.Authorization = 'Bearer ' + key; // a legacy anon key (a JWT)
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 20000);
    return fetch(url.replace(/\/+$/, '') + '/rest/v1/signups', {
      method: 'POST', headers: headers, body: JSON.stringify(row), signal: controller.signal
    }).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) throw new Error('HTTP ' + res.status);
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }
  $$('form[data-form]').forEach(function (form) {
    form.setAttribute('novalidate', '');
    // Prefill selects / hidden fields from the query string (?role=vendor&plan=professional)
    if (form.hasAttribute('data-prefill')) {
      new URLSearchParams(location.search).forEach(function (value, key) {
        var f = form.elements[key];
        if (!f || f.type === 'radio' || f.length > 1 && !f.options) return;
        if (f.tagName === 'SELECT') {
          if ($$('option', f).some(function (o) { return o.value === value; })) f.value = value;
        } else if (f.type === 'hidden') f.value = value.slice(0, 60);
      });
      // Echo the plan / interest that brought the visitor here (?plan=professional&billing=annual)
      var note = $('[data-plan-summary]');
      var params = new URLSearchParams(location.search);
      var plans = { starter: 'Starter', professional: 'Professional', enterprise: 'Enterprise' };
      var plan = plans[params.get('plan')];
      var parts = [];
      if (plan) parts.push('You picked the <strong>' + plan + '</strong> plan' + (params.get('billing') === 'annual' ? ', billed yearly.' : params.get('billing') === 'monthly' ? ', billed monthly.' : '.'));
      if (params.get('interest') === 'mobile') parts.push('We’ll also let you know when the mobile app launches.');
      if (note && parts.length) { note.innerHTML = parts.join(' '); note.hidden = false; }
    }
    // Once a field has been flagged, re-check it as the visitor types (not on blur: clearing a
    // message on blur shifts the layout mid-click, so the click on the next control can miss).
    $$('input, select, textarea', form).forEach(function (f) {
      if (f.type === 'radio') {
        f.addEventListener('change', function () {
          var group = f.closest('fieldset');
          var err = group && $('.field-error', group);
          if (err && !err.hidden) {
            err.textContent = '';
            err.hidden = true;
            $$('input[type="radio"]', group).forEach(function (r) { r.removeAttribute('aria-describedby'); });
          }
        });
        return;
      }
      f.addEventListener(f.tagName === 'SELECT' || f.type === 'checkbox' ? 'change' : 'input', function () {
        if (f.getAttribute('aria-invalid') === 'true') fieldError(f, f.checkValidity() ? '' : messageFor(f));
      });
    });
    var sending = false;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validate(form)) return;
      var hp = $('.hp input', form);
      var kind = form.getAttribute('data-form');
      var nameField = form.elements.name || form.elements.full_name;
      var first = nameField && nameField.value ? nameField.value.trim().split(/\s+/)[0] : '';
      if (hp && hp.value) { form.reset(); showStatus(form, 'success', 'Thank you — we’ll be in touch.'); return; }

      if (kind === 'demo') {
        showStatus(form, 'success', esc(form.getAttribute('data-success') || 'Thanks!').replace('{name}', esc(first || 'there')));
        form.reset();
        return;
      }
      var subject = form.getAttribute('data-subject') || 'New enquiry from 360eventshq.com';
      var mailto = 'mailto:' + CONTACT_EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(formSummary(form));
      var supabaseUrl = (form.getAttribute('data-supabase-url') || '').trim();
      if (supabaseUrl) {
        if (sending) return;
        sending = true;
        var submit = $('[type="submit"]', form);
        var label = submit.innerHTML;
        var email = form.elements.email.value.trim();
        submit.disabled = true;
        submit.textContent = 'Sending…';
        sendSignup(form, supabaseUrl, (form.getAttribute('data-supabase-key') || '').trim())
          .then(function () {
            form.hidden = true;
            form.reset();
            showStatus(form, 'success', '<strong>Thanks' + (first ? ', ' + esc(first) : '') + '!</strong> We’ve got your request. ' +
              'We’ll email you at <strong>' + esc(email) + '</strong> within one business day to set up your account.');
          }, function () {
            showStatus(form, 'error', '<strong>Sorry — we couldn’t send your request just now.</strong> Please try again in a minute, ' +
              'or <a href="' + esc(mailto) + '">send it to us by email</a> instead (your details are filled in).');
          })
          .then(function () {
            sending = false;
            submit.disabled = false;
            submit.innerHTML = label;
          });
        return;
      }
      // Sign-ups are not connected to a database yet: hand the details to the visitor's email app.
      showStatus(form, 'success', '<strong>Almost done' + (first ? ', ' + esc(first) : '') + '!</strong> Your email app should open with your details filled in — just press send. ' +
        'If nothing opens, <a href="' + esc(mailto) + '">open the email</a> or write to <a href="mailto:' + CONTACT_EMAIL + '">' + CONTACT_EMAIL + '</a>.');
      window.location.href = mailto;
    });
  });

  /* ------------------------------------------------------------ lightbox */
  var lightbox, lbItems = [], lbIndex = 0, lbReturn;
  function renderLightbox() {
    var item = lbItems[lbIndex];
    var img = $('img', lightbox);
    img.src = item.getAttribute('href');
    img.alt = item.getAttribute('data-caption') || ($('img', item) && $('img', item).alt) || '';
    $('.lightbox-caption', lightbox).textContent = (lbIndex + 1) + ' / ' + lbItems.length + (img.alt ? ' · ' + img.alt : '');
  }
  function openLightbox(item) {
    if (!lightbox) {
      lightbox = document.createElement('dialog');
      lightbox.className = 'modal lightbox';
      lightbox.setAttribute('aria-label', 'Photo viewer');
      lightbox.innerHTML =
        '<button type="button" class="modal-close" aria-label="Close photo viewer" data-lb="close">' + svg(ICONS.x, 20) + '</button>' +
        '<img alt="">' +
        '<div class="lightbox-bar"><button type="button" aria-label="Previous photo" data-lb="prev">' + svg(ICONS.left, 22) + '</button>' +
        '<span class="lightbox-caption"></span>' +
        '<button type="button" aria-label="Next photo" data-lb="next">' + svg(ICONS.right, 22) + '</button></div>';
      document.body.appendChild(lightbox);
      lightbox.addEventListener('click', function (e) {
        var act = e.target.closest('[data-lb]');
        if (act) {
          var a = act.getAttribute('data-lb');
          if (a === 'close') lightbox.close();
          else { lbIndex = (lbIndex + (a === 'next' ? 1 : -1) + lbItems.length) % lbItems.length; renderLightbox(); }
        } else if (e.target === lightbox) lightbox.close();
      });
      lightbox.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          lbIndex = (lbIndex + (e.key === 'ArrowRight' ? 1 : -1) + lbItems.length) % lbItems.length;
          renderLightbox();
        }
      });
      lightbox.addEventListener('close', function () { if (lbReturn) lbReturn.focus(); });
    }
    lbItems = $$('[data-lightbox="' + item.getAttribute('data-lightbox') + '"]');
    lbIndex = Math.max(0, lbItems.indexOf(item));
    lbReturn = item;
    renderLightbox();
    if (typeof lightbox.showModal === 'function') lightbox.showModal(); else lightbox.setAttribute('open', '');
    $('[data-lb="next"]', lightbox).focus();
  }
  document.addEventListener('click', function (e) {
    var item = e.target.closest('a[data-lightbox]');
    if (!item || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    openLightbox(item);
  });

  /* ------------------------------------------------------------ scrollspy (in-page section nav) */
  $$('[data-scrollspy]').forEach(function (nav) {
    var links = $$('a[href^="#"]', nav);
    var map = {};
    links.forEach(function (a) { var s = document.getElementById(a.getAttribute('href').slice(1)); if (s) map[s.id] = a; });
    if (!('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        links.forEach(function (a) { a.removeAttribute('aria-current'); });
        map[en.target.id].setAttribute('aria-current', 'true');
      });
    }, { rootMargin: '-35% 0px -60% 0px' });
    Object.keys(map).forEach(function (id) { io.observe(document.getElementById(id)); });
  });

  /* ------------------------------------------------------------ marketplace filters */
  var grid = $('[data-vendor-grid]');
  var filters = $('form[data-filters]');
  if (grid && filters) {
    var cards = $$('[data-vendor]', grid);
    var countEl = $('[data-result-count]');
    var emptyEl = $('[data-empty]');
    var catButtons = $$('[data-cat]');
    var params = new URLSearchParams(location.search);
    ['q', 'category', 'city', 'price', 'rating', 'sort'].forEach(function (k) {
      var f = filters.elements[k];
      var v = params.get(k);
      if (!f || !v) return;
      if (f.tagName === 'SELECT') { if ($$('option', f).some(function (o) { return o.value === v; })) f.value = v; }
      else f.value = v.slice(0, 80);
    });
    if (params.get('saved') === '1' && filters.elements.saved) filters.elements.saved.checked = true;

    var applyFilters = function (updateUrl) {
      var q = filters.elements.q.value.trim().toLowerCase();
      var cat = filters.elements.category.value;
      var city = filters.elements.city.value;
      var price = filters.elements.price.value;
      var minRating = parseFloat(filters.elements.rating.value) || 0;
      var savedOnly = filters.elements.saved && filters.elements.saved.checked;
      var favs = getFavs();
      var shown = 0;
      cards.forEach(function (c) {
        var d = c.dataset;
        var p = parseFloat(d.price);
        var hay = (d.name + ' ' + d.categoryLabel + ' ' + d.cityLabel + ' ' + d.tags).toLowerCase();
        var ok = (!q || q.split(/\s+/).every(function (w) { return hay.indexOf(w) > -1; })) &&
          (!cat || d.category === cat) &&
          (!city || d.city === city) &&
          (!price || (price === 'low' ? p < 100000 : price === 'mid' ? p >= 100000 && p <= 300000 : p > 300000)) &&
          parseFloat(d.rating) >= minRating &&
          (!savedOnly || favs.indexOf(d.vendor) > -1);
        c.hidden = !ok;
        if (ok) shown++;
      });
      var sort = filters.elements.sort.value;
      cards.slice().sort(function (a, b) {
        var A = a.dataset, B = b.dataset;
        if (sort === 'price-asc') return A.price - B.price;
        if (sort === 'price-desc') return B.price - A.price;
        if (sort === 'reviews') return B.reviews - A.reviews;
        return B.rating - A.rating || B.reviews - A.reviews;
      }).forEach(function (c) { grid.appendChild(c); });
      catButtons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-cat') === cat && !!cat)); });
      if (countEl) countEl.textContent = shown === 1 ? '1 vendor' : shown + ' vendors';
      if (emptyEl) emptyEl.hidden = shown > 0;
      if (updateUrl && history.replaceState) {
        var next = new URLSearchParams();
        ['q', 'category', 'city', 'price', 'rating'].forEach(function (k) { var v = filters.elements[k].value.trim(); if (v) next.set(k, v); });
        if (sort && sort !== 'rating') next.set('sort', sort);
        if (savedOnly) next.set('saved', '1');
        var qs = next.toString();
        history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
      }
    };
    filters.addEventListener('submit', function (e) {
      e.preventDefault();
      applyFilters(true);
      var heading = document.getElementById('results-title');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.scrollIntoView({ block: 'start' });
        heading.focus({ preventScroll: true });
      }
    });
    filters.addEventListener('input', function () { applyFilters(true); });
    filters.addEventListener('change', function () { applyFilters(true); });
    catButtons.forEach(function (b) {
      b.addEventListener('click', function () {
        var sel = filters.elements.category;
        sel.value = sel.value === b.getAttribute('data-cat') ? '' : b.getAttribute('data-cat');
        applyFilters(true);
        if (sel.value) grid.scrollIntoView({ block: 'start' });
      });
    });
    $$('[data-filter-reset]').forEach(function (b) {
      b.addEventListener('click', function () { filters.reset(); applyFilters(true); filters.elements.q.focus(); });
    });
    document.addEventListener('favs:change', function () { if (filters.elements.saved && filters.elements.saved.checked) applyFilters(false); });
    applyFilters(false);
  }

  /* ------------------------------------------------------------ vendor profile */
  var profile = $('[data-vendor-profile]');
  if (profile && window.VENDORS) {
    var vid = new URLSearchParams(location.search).get('id');
    var v = vid && window.VENDORS[vid];
    if (v && vid !== profile.getAttribute('data-vendor-profile')) renderVendor(vid, v);
  }
  function naira(n) { return '₦' + Number(n).toLocaleString('en-NG'); }
  function renderVendor(id, v) {
    var set = function (key, val) { $$('[data-v="' + key + '"]', profile).forEach(function (el) { el.textContent = val; }); };
    profile.setAttribute('data-vendor-profile', id);
    document.title = v.name + ' — Sample vendor profile | 360EventsHQ';
    var cover = $('[data-v="cover"]', profile);
    if (cover) cover.src = v.cover;
    set('name', v.name);
    set('initials', v.initials);
    set('category', v.category);
    set('rating', v.rating.toFixed(1));
    set('reviews', v.reviews + ' reviews');
    set('location', v.location);
    set('response-time', v.responseTime);
    set('response-rate', v.responseRate);
    set('member-since', v.memberSince);
    set('from', naira(v.packages[0].price) + (v.unit || ''));
    set('about', v.about);
    var hl = $('[data-v="highlights"]', profile);
    if (hl) hl.innerHTML = v.highlights.map(function (h) { return '<li>' + svg(ICONS.check, 18) + esc(h) + '</li>'; }).join('');
    var pf = $('[data-v="portfolio"]', profile);
    var pfSection = $('#portfolio');
    if (pf) {
      var photos = v.portfolio || [];
      // Same markup as the portfolio scripts/build.py writes into vendor.html
      pf.innerHTML = photos.map(function (p) {
        return '<a class="vp-photo" href="' + esc(p.full) + '" data-lightbox="portfolio" data-caption="' + esc(p.alt) + '">' +
          '<img src="' + esc(p.src) + '" width="' + p.w + '" height="' + p.h + '" alt="' + esc(p.alt) + '" loading="lazy" decoding="async"></a>';
      }).join('');
      if (pfSection) pfSection.hidden = !photos.length;
      var pfLink = $('a[href="#portfolio"]', profile);
      if (pfLink) pfLink.hidden = !photos.length;
    }
    var pk = $('[data-v="packages"]', profile);
    var pkSelect = $('#msg-package');
    if (pk) {
      pk.innerHTML = v.packages.map(function (p) {
        return '<article class="vp-package' + (p.popular ? ' is-popular' : '') + '">' +
          (p.popular ? '<span class="price-badge">MOST POPULAR</span>' : '') +
          '<h3>' + esc(p.name) + '</h3><p class="vp-package-price">' + naira(p.price) + (v.unit ? '<span>' + esc(v.unit) + '</span>' : '') + '</p>' +
          '<ul class="vp-package-list">' + p.features.map(function (f) { return '<li>' + svg(ICONS.check, 16) + esc(f) + '</li>'; }).join('') + '</ul>' +
          '<a class="btn ' + (p.popular ? 'btn-primary' : 'btn-outline') + ' btn-block" href="#contact" data-package="' + esc(p.name) + '">Select package</a></article>';
      }).join('');
      if (pkSelect) {
        pkSelect.innerHTML = '<option value="">Not sure yet</option>' + v.packages.map(function (p) {
          return '<option>' + esc(p.name) + ' — ' + naira(p.price) + esc(v.unit || '') + '</option>';
        }).join('');
      }
    }
    var rv = $('[data-v="review-list"]', profile);
    if (rv) {
      rv.innerHTML = v.reviewList.map(function (r) {
        return '<article class="vp-review"><div class="vp-review-head"><span class="avatar is-navy" aria-hidden="true">' + esc(r.name.charAt(0)) + '</span><div><h3>' + esc(r.name) +
          '</h3><p class="muted">' + esc(r.event) + '</p></div><span class="rating" role="img" aria-label="' + r.stars + ' out of 5 stars">' +
          svg(ICONS.star, 14, ' fill="currentColor"') + r.stars + '.0</span></div><p>' + esc(r.text) + '</p></article>';
      }).join('');
    }
    $$('[data-fav]', profile).forEach(function (b) { b.setAttribute('data-fav', id); b.setAttribute('data-fav-label', v.name); });
    syncFavs();
  }
  // "Select package" buttons preselect the package in the enquiry form.
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-package]');
    var sel = $('#msg-package');
    if (!b || !sel) return;
    var name = b.getAttribute('data-package');
    $$('option', sel).forEach(function (o) { if (o.text.indexOf(name) === 0) sel.value = o.value || o.text; });
  });

  /* ------------------------------------------------------------ website builder demo */
  var builder = $('[data-builder]');
  if (builder) {
    var page = $('[data-canvas]', builder);
    var propTitle = $('[data-prop-title]', builder);
    var sectionBtns = $$('[data-section]', builder);
    var selectSection = function (key, scroll) {
      sectionBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-section') === key)); });
      $$('[data-canvas-section]', page).forEach(function (s) { s.classList.toggle('is-selected', s.getAttribute('data-canvas-section') === key); });
      var btn = sectionBtns.filter(function (b) { return b.getAttribute('data-section') === key; })[0];
      if (propTitle && btn) propTitle.textContent = btn.textContent.trim() + ' section';
      var target = $('[data-canvas-section="' + key + '"]', page);
      if (scroll && target) target.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
    };
    sectionBtns.forEach(function (b) { b.addEventListener('click', function () { selectSection(b.getAttribute('data-section'), true); }); });
    page.addEventListener('click', function (e) {
      var s = e.target.closest('[data-canvas-section]');
      if (s && !e.target.closest('button, a')) selectSection(s.getAttribute('data-canvas-section'), false);
    });
    $$('[data-device]', builder).forEach(function (b) {
      b.addEventListener('click', function () {
        $$('[data-device]', builder).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        page.classList.toggle('is-mobile', b.getAttribute('data-device') === 'mobile');
      });
    });
    $$('[data-accent]', builder).forEach(function (b) {
      b.addEventListener('click', function () {
        $$('[data-accent]', builder).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        page.style.setProperty('--accent', b.getAttribute('data-accent'));
      });
    });
    $$('[data-font-target]', builder).forEach(function (sel) {
      sel.addEventListener('change', function () {
        page.style.setProperty(sel.getAttribute('data-font-target') === 'heading' ? '--h-font' : '--b-font', sel.value);
      });
    });
    $$('[role="switch"]', builder).forEach(function (sw) {
      sw.addEventListener('click', function () {
        var on = sw.getAttribute('aria-checked') !== 'true';
        sw.setAttribute('aria-checked', String(on));
        toast((sw.getAttribute('data-label') || 'Setting') + (on ? ' on' : ' off'));
      });
    });
    var drop = $('[data-dropzone]', builder);
    var added = 0;
    $$('[data-widget]', builder).forEach(function (w) {
      w.addEventListener('click', function () {
        var name = w.getAttribute('data-widget');
        var key = 'widget-' + (++added);
        var block = document.createElement('div');
        block.className = 'bd-added';
        block.setAttribute('data-canvas-section', key);
        block.setAttribute('data-label', name + ' widget');
        block.innerHTML = $('.icon', w).outerHTML + '<span>' + esc(name) + ' widget</span>' +
          '<button type="button" class="bd-remove" aria-label="Remove ' + esc(name) + ' widget">' + svg(ICONS.x, 16) + '</button>';
        drop.parentNode.insertBefore(block, drop);
        $('.bd-remove', block).addEventListener('click', function () { block.remove(); toast(name + ' widget removed'); });
        block.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
        toast(name + ' widget added to the page');
      });
    });
    selectSection('hero', false);
  }

  syncFavs();
})();
