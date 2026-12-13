(function(){'use strict';
let loaded=false,email='',initial=null;
const deps=()=>{const m=window.TFProfileMapping,s=window.TFOutsetaService;if(!m||!s)throw Error('Shared modules missing');return {m,s};};
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
async function load(){loaded=false;initial=null;const {m,s}=deps(),p=await s.load(),n=m.normalize,d={};if(p.ApplicationStatus&&p.ApplicationStatus!=='Draft')throw Error('Invalid status');
for(const [k,v] of Object.entries(m.textFields))d[k]=n.text(p[v]);
for(const [k,v] of Object.entries(m.numberFields))d[k]=n.number(p[v])??'';
for(const [k,v] of Object.entries(m.arrayFields))d[k]=n.array(p[v]);
email=n.text(p.Email);d.email=email;d.kontakt_konto_email=!!email&&email.toLowerCase()===d.oeffentliche_email.toLowerCase();
const a=n.boolean(p.AcademyTraining);d.academy=a===null?'':a?'ja':'nein';d.bestaetigung_agb=false;d.multiselect={};
for(const [k,v] of Object.entries(m.multiselectFields))d.multiselect[k]={names:n.array(p[v.selected]),slugs:[],suggested:n.array(p[v.suggested]),suggestedProperty:v.suggested};
let q=1;for(let i=1;i<=3;i++)if(d['quali'+i+'_name']||d['quali'+i+'_jahr']||d['quali'+i+'_info'])q=i;d.repeat={quali:q,academy:1};loaded=true;return {version:2,data:d};}
function capture(data){initial=JSON.parse(JSON.stringify(data));}
async function save(payload){if(!loaded||!initial)throw Error('Profile not hydrated');const {m,s}=deps(),n=m.normalize,d=payload.data,p={};
for(const [map,normalize] of [[m.textFields,n.text],[m.numberFields,n.number],[m.arrayFields,n.array]])for(const [k,v] of Object.entries(map))if(has(d,k)&&!eq(d[k],initial[k]))p[v]=normalize(d[k]);
if(d.kontakt_konto_email===true&&(!eq(d.kontakt_konto_email,initial.kontakt_konto_email)||!eq(d.oeffentliche_email,initial.oeffentliche_email)))p.PublicEmail=email;
if(!eq(d.academy,initial.academy)){const a=n.boolean(d.academy);if(a!==null)p.AcademyTraining=a;}
for(const [k,v] of Object.entries(m.multiselectFields)){const x=d.multiselect?.[k];if(!x||eq(x,initial.multiselect?.[k]))continue;const ms=window.TFMultiselect.get(k);if(!ms)throw Error('Missing multiselect '+k);p[v.selected]=[...new Set([...n.array(x.names),...ms.getValue().unavailable])];p[v.suggested]=n.array(x.suggested);}
const result=await s.save(p);if(result.success!==true)throw Error('Save not confirmed');capture(d);return result;}
window.TFApplicationAdapter=Object.freeze({version:'1.1.0',local:false,load,capture,save,submit:async()=>{throw Error('Submission backend not connected');}});
})();


/*
* TF Application v2.0.0
* Multistep controller for /application.
* Storage: TFApplicationAdapter.
* Outseta adapter required.
*/
(function () {
'use strict';
if (window.TFApplication) return;
var STEPS = 6;
var AUTOSAVE_MS = 3000;

function $(r, s) {
  return r.querySelector(s);
}

function $$(r, s) {
  return Array.prototype.slice.call(r.querySelectorAll(s));
}

function cls(el, c, on) {
  if (el) el.classList.toggle(c, !!on);
}

function txt(el, v) {
  if (el) el.textContent = v;
}

function trim(v) {
  return (v == null ? '' : String(v)).trim();
}

var VALIDATORS = {
  email: function (v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  },
  url: function (v) {
    return /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(v);
  },
  phone: function (v) {
    return /^[+()\d\s\/-]{6,}$/.test(v) &&
      (v.match(/\d/g) || []).length >= 6;
  },
  plz: function (v) {
    return /^[0-9A-Za-z -]{4,8}$/.test(v);
  },
  year: function (v) {
    var y = parseInt(v, 10);
    return /^\d{4}$/.test(v) &&
      y >= 1950 &&
      y <= new Date().getFullYear();
  }
};

var MESSAGES = {
  required: 'Bitte fülle dieses Feld aus.',
  choice: 'Bitte wähle mindestens eine Option aus.',
  email: 'Bitte gib eine gültige E-Mail-Adresse ein.',
  url: 'Bitte gib eine gültige Website-Adresse ein.',
  phone: 'Bitte gib eine gültige Telefonnummer ein.',
  plz: 'Bitte gib eine gültige Postleitzahl ein.',
  year: 'Bitte gib eine gültige Jahreszahl ein (z. B. 2015).',
  contact: 'Bitte gib mindestens einen öffentlichen Kontaktweg an.',
  confirm: 'Bitte bestätige diesen Punkt.'
};

var SAVE_TEXT = {
  saved: 'Entwurf gespeichert',
  savedLocal: 'Entwurf lokal gespeichert',
  saving: 'Entwurf wird gespeichert …',
  dirty: 'Änderungen noch nicht gespeichert',
  error: 'Speichern fehlgeschlagen. Bitte versuche es erneut.',
  restoring: 'Gespeicherter Fortschritt wird geladen …'
};

var ICON_CHECK = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

var ICON_STEP_DONE = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

var ICON_ALERT = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><path d="M12 7.5v5.5M12 16.5h.01"/></svg>';

function App(form) {
  this.form = form;
  this.root = form.closest('[data-app-root]') || document;
  this.adapter = window.TFApplicationAdapter;

  this.step = 1;
  this.furthest = 1;
  this.visited = {};
  this.returnToReview = false;

  this.photo = null;
  this.docs = [];

  this.saveTimer = null;
  this.dirty = false;
  this.loaded = false;
  this.revision = 0;
  this.savedRevision = 0;
  this.pending = null;
  this.navigating = false;

  this.steps = {};

  for (var i = 1; i <= STEPS; i++) {
    this.steps[i] = $(
      form,
      '[data-app-step="' + i + '"]'
    );
  }
}

// Fields and data collection

App.prototype.fields = function () {
  return $$(
    this.form,
    'input[name],select[name],textarea[name]'
  ).filter(function (el) {
    return !el.closest('[data-ms-component]') &&
      el.type !== 'file';
  });
};

App.prototype.collect = function () {
  var data = {};

  this.fields().forEach(function (el) {
    if (el.type === 'checkbox') {

      if (el.hasAttribute('data-app-single')) {
        data[el.name] = el.checked;
        return;
      }

      data[el.name] = data[el.name] || [];

      if (el.checked) {
        data[el.name].push(el.value);
      }

    } else if (el.type === 'radio') {

      if (el.checked) {
        data[el.name] = el.value;
      } else if (!(el.name in data)) {
        data[el.name] = '';
      }

    } else {
      data[el.name] = trim(el.value);
    }
  });

  data.multiselect = {};

  if (window.TFMultiselect) {
    window.TFMultiselect.all().forEach(function (ms) {
      if (!this.form.contains(ms.root)) return;

      data.multiselect[ms.name] = {
        names: ms.getNames(),
        slugs: ms.getValue().selected,
        suggested: ms.getValue().proposed,
        suggestedProperty: ms.suggestedProperty
      };
    }, this);
  }

  data.repeat = {
    quali: this.repeatCount('quali'),
    academy: this.repeatCount('academy')
  };

  data.photo = this.photo
    ? {
        name: this.photo.name,
        uploaded: !!this.photo.uploaded
      }
    : null;

  data.documents = this.docs.map(function (d) {
    return {
      name: d.name,
      status: d.status
    };
  });

  return data;
};

// Restore saved profile

App.prototype.apply = function (data) {
  if (!data) return;

  var self = this;

  if (data.repeat) {
    this.setRepeat('quali', data.repeat.quali || 1);
    this.setRepeat('academy', data.repeat.academy || 1);
  }

  this.fields().forEach(function (el) {
    if (!(el.name in data)) return;

    var v = data[el.name];

    if (el.type === 'checkbox') {

      el.checked = el.hasAttribute('data-app-single')
        ? !!v
        : (Array.isArray(v) && v.indexOf(el.value) !== -1);

    } else if (el.type === 'radio') {

      el.checked = el.value === v;

    } else if (
      !el.readOnly ||
      el.name === 'email' ||
      el.name === 'oeffentliche_email'
    ) {

      el.value = v == null ? '' : v;

    }
  });

  if (data.multiselect && window.TFMultiselect) {
    Object.keys(data.multiselect).forEach(function (n) {
      var ms = window.TFMultiselect.get(n);
      var v = data.multiselect[n];

      if (ms && v) {
        ms.setValue({
          selected: v.names && v.names.length
            ? v.names
            : v.slugs,
          proposed: v.suggested
        }, true);
      }
    });
  }

  this.syncConditional();
  this.syncAccountEmail();

  $$(this.form, '[data-app-counter]').forEach(function (t) {
    self.updateCounter(t);
  });
};

// Account email

App.prototype.syncAccountEmail = function () {
  var cb = $(this.form, '[data-app-use-account-email]');
  var pub = $(this.form, '[name="oeffentliche_email"]');
  var acc = $(this.form, '[name="email"]');

  if (!cb || !pub) return;

  if (cb.checked) {
    if (acc && acc.value) pub.value = acc.value;
    pub.readOnly = true;
  } else {
    pub.readOnly = false;
  }

  cls(pub, 'is--readonly', cb.checked);
};

// Validation helpers

App.prototype.wrapOf = function (el) {
  return el.closest('[data-app-field-wrap]') ||
    el.parentNode;
};

App.prototype.errorFor = function (key) {
  return $(
    this.form,
    '[data-app-error="' + key + '"]'
  );
};

App.prototype.setError = function (key, input, msg) {
  var err = this.errorFor(key);

  if (err) {
    txt(err, msg || '');
    cls(err, 'is--visible', !!msg);

    if (!err.id) {
      err.id = 'app-err-' + key;
    }
  }

  (Array.isArray(input) ? input : [input]).forEach(
    function (i) {
      if (!i) return;

      cls(
        i,
        'is--error',
        !!msg &&
        /INPUT|SELECT|TEXTAREA/.test(i.tagName) &&
        i.type !== 'checkbox' &&
        i.type !== 'radio'
      );

      if (msg) {
        i.setAttribute('aria-invalid', 'true');

        if (err) {
          i.setAttribute(
            'aria-describedby',
            [
              i.getAttribute('data-app-hint-id'),
              err.id
            ].filter(Boolean).join(' ')
          );
        }
      } else {
        i.removeAttribute('aria-invalid');

        var h = i.getAttribute('data-app-hint-id');

        if (h) {
          i.setAttribute('aria-describedby', h);
        } else {
          i.removeAttribute('aria-describedby');
        }
      }
    }
  );
};

App.prototype.isActive = function (el) {
  for (
    var node = el;
    node && node !== this.form;
    node = node.parentElement
  ) {
    if (
      node.hasAttribute('data-app-inactive') ||
      (
        node.hidden &&
        !node.hasAttribute('data-app-step')
      )
    ) {
      return false;
    }
  }

  return true;
};

// Step validation

App.prototype.validateStep = function (n, show) {
  var self = this;
  var step = this.steps[n];
  var errors = [];

  if (!step) return errors;

  function report(key, el, msg) {
    errors.push({
      key: key,
      el: el,
      msg: msg,
      step: n
    });

    if (show) self.setError(key, el, msg);
  }

  $$(step, 'input[name],select[name],textarea[name]')
    .forEach(function (el) {

      if (
        el.closest('[data-ms-component]') ||
        el.type === 'checkbox' ||
        el.type === 'radio' ||
        el.type === 'file' ||
        el.type === 'hidden'
      ) return;

      if (
        el.disabled ||
        !self.isActive(el) ||
        el.hasAttribute('data-app-any')
      ) return;

      var v = trim(el.value);
      var key = el.name;
      var rule = el.getAttribute('data-app-validate');

      var req =
        el.hasAttribute('data-app-required') ||
        (
          el.hasAttribute('data-app-card-required') &&
          self.cardStarted(el)
        );

      if (req && !v) {
        return report(key, el, MESSAGES.required);
      }

      if (
        v &&
        rule &&
        VALIDATORS[rule] &&
        !VALIDATORS[rule](v)
      ) {
        return report(key, el, MESSAGES[rule]);
      }

      if (show) self.setError(key, el, '');
    });

  $$(step, '[data-app-group]').forEach(function (g) {
    if (!self.isActive(g)) return;

    var key = g.getAttribute('data-app-group');
    var boxes = $$(g, 'input');

    if (
      g.hasAttribute('data-app-required') &&
      !boxes.some(function (b) {
        return b.checked;
      })
    ) {
      report(key, boxes[0], MESSAGES.choice);
    } else if (show) {
      self.setError(key, boxes[0], '');
    }
  });

  var any = $$(step, '[data-app-any]');

  if (any.length) {
    var filled = any.filter(function (el) {
      return trim(el.value);
    });

    var bad = false;

    filled.forEach(function (el) {
      var rule = el.getAttribute('data-app-validate');

      if (
        rule &&
        VALIDATORS[rule] &&
        !VALIDATORS[rule](trim(el.value))
      ) {
        bad = true;
        report(el.name, el, MESSAGES[rule]);
      } else if (show) {
        self.setError(el.name, el, '');
      }
    });

    any.filter(function (el) {
      return !trim(el.value);
    }).forEach(function (el) {
      if (show) self.setError(el.name, el, '');
    });

    if (!filled.length) {
      report(
        any[0].getAttribute('data-app-any'),
        any,
        MESSAGES.contact
      );
    } else if (show && !bad) {
      self.setError(
        any[0].getAttribute('data-app-any'),
        any,
        ''
      );
    }
  }

  $$(step, '[data-app-confirm]').forEach(function (c) {
    if (!c.checked) {
      report(c.name, c, MESSAGES.confirm);
    } else if (show) {
      self.setError(c.name, c, '');
    }
  });

  if (window.TFMultiselect) {
    window.TFMultiselect.all().forEach(function (ms) {
      if (!step.contains(ms.root)) return;

      var ok = show
        ? ms.validate()
        : (
          !ms.required ||
          ms.selected.length + ms.proposed.length > 0
        );

      if (!ok) {
        errors.push({
          key: ms.name,
          el: ms.el.input,
          msg: 'Pflichtfeld',
          step: n,
          ms: true
        });
      }
    });
  }

  return errors;
};

App.prototype.cardStarted = function (el) {
  var card = el.closest('[data-app-repeat]');

  if (!card) return true;

  return $$(card, 'input,select,textarea')
    .some(function (i) {
      return i.type !== 'radio' && trim(i.value);
    });
};

// Step state and rendering

App.prototype.stepState = function (n) {
  if (n === this.step) return 'current';
  if (!this.visited[n]) return 'upcoming';

  return this.validateStep(n, false).length
    ? 'attention'
    : 'done';
};

App.prototype.show = function (n, opts) {
  opts = opts || {};

  n = Math.max(1, Math.min(STEPS, n));

  this.visited[this.step] = true;
  this.step = n;
  this.visited[n] = true;
  this.furthest = Math.max(this.furthest, n);

  for (var i = 1; i <= STEPS; i++) {
    if (this.steps[i]) {
      this.steps[i].hidden = i !== n;
    }
  }

  $$(this.root, '[data-app-info]').forEach(function (b) {
    b.hidden =
      b.getAttribute('data-app-info') !== String(n);
  });

  if (n === STEPS) {
    this.returnToReview = false;
    this.renderReview();
  }

  this.renderStepper();
  this.renderActions();

  if (!opts.silent) {
    var h = $(
      this.steps[n],
      '[data-app-step-heading]'
    );

    var top =
      this.root.querySelector('[data-app-top]') ||
      this.form;

    if (top.scrollIntoView) {
      top.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    }

    if (h) {
      h.setAttribute('tabindex', '-1');

      setTimeout(function () {
        h.focus({ preventScroll: true });
      }, 50);
    }
  }
};

// Navigation

App.prototype.navigate = async function (target, validate) {
  if (!this.loaded || this.navigating || this.submitting) return;

  if (validate) {
    var errs = this.validateStep(this.step, true);

    if (errs.length) {
      this.focusFirstError(errs);
      this.renderStepper();
      return;
    }
  }

  this.navigating = true;

  try {
    if (await this.save(true)) {
      if (
        !validate ||
        !this.validateStep(this.step, true).length
      ) {
        this.show(target);
      }
    }
  } finally {
    this.navigating = false;
  }
};

App.prototype.next = function () {
  return this.navigate(
    this.returnToReview ? STEPS : this.step + 1,
    true
  );
};

App.prototype.back = function () {
  return this.navigate(this.step - 1, false);
};

App.prototype.goto = function (n) {
  if (
    n === this.step ||
    n > this.furthest ||
    n < 1
  ) return;

  return this.navigate(n, false);
};

App.prototype.focusFirstError = function (errs) {
  var first = errs[0];

  if (!first || !first.el) return;

  var el = Array.isArray(first.el)
    ? first.el[0]
    : first.el;

  if (!el) return;

  if (el.scrollIntoView) {
    el.scrollIntoView({
      behavior: 'smooth',
      block: 'center'
    });
  }

  setTimeout(function () {
    try {
      el.focus({ preventScroll: true });
    } catch (e) {
      el.focus();
    }
  }, 50);
};

// Stepper

App.prototype.renderStepper = function () {
  for (var i = 1; i <= STEPS; i++) {
    var state = this.stepState(i);

    var item = $(
      this.root,
      '[data-app-stepper-item="' + i + '"]'
    );

    if (item) {
      var dot = $(item, '[data-app-dot]');
      var label = $(item, '[data-app-step-label]');
      var btn = $(item, '[data-app-goto]');
      var line = $(item, '[data-app-line]');

      [
        'is--current',
        'is--done',
        'is--attention'
      ].forEach(function (c) {
        cls(dot, c, c === 'is--' + state);
      });

      cls(label, 'is--current', state === 'current');

      if (state === 'done') {
        if (dot && !dot.querySelector('svg')) {
          dot.innerHTML = ICON_STEP_DONE;
        }
      } else {
        txt(
          dot,
          state === 'attention' ? '!' : String(i)
        );
      }

      var locked = i > this.furthest;

      cls(btn, 'is--locked', locked);

      if (btn) {
        btn.disabled = locked;

        if (state === 'current') {
          btn.setAttribute('aria-current', 'step');
        } else {
          btn.removeAttribute('aria-current');
        }

        var sr = {
          current: 'aktueller Schritt',
          done: 'abgeschlossen',
          attention: 'Angaben prüfen',
          upcoming: 'noch offen'
        }[state];

        btn.setAttribute(
          'aria-label',
          'Schritt ' + i + ': ' +
          trim(label ? label.textContent : '') +
          ' – ' + sr
        );
      }

      cls(line, 'is--done', state === 'done');
    }

    var seg = $(
      this.root,
      '[data-app-seg="' + i + '"]'
    );

    if (seg) {
      [
        'is--current',
        'is--done',
        'is--attention'
      ].forEach(function (c) {
        cls(seg, c, c === 'is--' + state);
      });
    }
  }

  txt(
    $(this.root, '[data-app-step-count]'),
    'Schritt ' + this.step + ' von ' + STEPS
  );

  var cur = this.steps[this.step];

  txt(
    $(this.root, '[data-app-step-name]'),
    cur ? cur.getAttribute('data-app-title') || '' : ''
  );
};

// Navigation buttons

App.prototype.renderActions = function () {
  var back = $(this.form, '[data-app-action="back"]');
  var next = $(this.form, '[data-app-action="next"]');
  var submit = $(this.form, '[data-app-action="submit"]');

  if (back) {
    back.hidden = this.step === 1;
  }

  if (next) {
    next.hidden = this.step === STEPS;

    var label = $(next, '[data-app-label]') || next;

    txt(
      label,
      this.returnToReview
        ? 'Zur Überprüfung'
        : 'Weiter'
    );
  }

  if (submit) {
    submit.hidden = this.step !== STEPS;
    this.updateSubmit();
  }
};

App.prototype.allErrors = function () {
  var all = [];

  for (var i = 1; i < STEPS; i++) {
    all = all.concat(this.validateStep(i, false));
  }

  return all;
};

// Submission disabled until backend integration

App.prototype.updateSubmit = function () {
  var submit = $(
    this.form,
    '[data-app-action="submit"]'
  );

  if (!submit) return;

  submit.disabled = true;
  submit.setAttribute('aria-disabled', 'true');
  submit.style.opacity = '0.5';
  submit.style.cursor = 'not-allowed';
};

// Review screen

var SECTION_TITLES = {
  1: 'Persönliche Angaben',
  2: 'Praxis & Kontakt',
  3: 'Fachrichtungen & Schwerpunkte',
  4: 'Qualifikationen & Erfahrung',
  5: 'Arbeitsweise & Patienten'
};

App.prototype.labelFor = function (el) {
  if (Array.isArray(el)) el = el[0];
  if (!el) return '';

  var wrap = el.closest('[data-app-field-wrap]');

  var l = wrap
    ? $(wrap, 'label,legend,.app_label')
    : null;

  return l
    ? trim(l.textContent)
        .replace(/\*|\(optional\)/g, '')
        .trim()
    : el.name;
};

App.prototype.renderReview = function () {
  var self = this;
  var data = this.collect();
  var errs = this.allErrors();

  var okBox = $(this.root, '[data-app-review-ok]');
  var warnBox = $(this.root, '[data-app-review-missing]');
  var list = $(this.root, '[data-app-missing-list]');

  if (okBox) okBox.hidden = !!errs.length;
  if (warnBox) warnBox.hidden = !errs.length;

  if (list) {
    list.innerHTML = '';

    var seen = {};

    errs.forEach(function (e) {
      var k = e.step + ':' + e.key;

      if (seen[k]) return;
      seen[k] = true;

      var li = document.createElement('li');
      li.className = 'app_missing-item';

      var span = document.createElement('span');

      var name = e.ms
        ? (
            window.TFMultiselect.get(e.key).el.label || {}
          ).textContent
        : (
            e.key === 'kontakt'
              ? 'Öffentlicher Kontaktweg'
              : self.labelFor(e.el)
          );

      span.textContent =
        SECTION_TITLES[e.step] + ': ' +
        trim(name || e.key).replace(/\*/g, '');

      var b = document.createElement('button');

      b.type = 'button';
      b.className = 'app_add-btn';
      b.textContent = 'Zum Schritt ' + e.step;

      b.setAttribute(
        'data-app-goto',
        String(e.step)
      );

      li.appendChild(span);
      li.appendChild(b);
      list.appendChild(li);
    });
  }

  var total = 0;
  var filled = 0;

  this.fields().forEach(function (el) {
    var st = el.closest('[data-app-step]');

    if (
      !st ||
      st.getAttribute('data-app-step') === String(STEPS)
    ) return;

    if (
      el.type === 'radio' ||
      el.type === 'hidden' ||
      el.disabled ||
      !self.isActive(el) ||
      el.hasAttribute('data-app-single')
    ) return;

    if (el.type === 'checkbox') return;

    total++;

    if (trim(el.value)) filled++;
  });

  $$(this.form, '[data-app-group]').forEach(function (g) {
    if (
      !g.closest('[data-app-step="' + STEPS + '"]')
    ) {
      total++;

      if (
        $$(g, 'input').some(function (i) {
          return i.checked;
        })
      ) filled++;
    }
  });

  if (window.TFMultiselect) {
    window.TFMultiselect.all().forEach(function (ms) {
      if (!self.form.contains(ms.root)) return;

      total++;

      if (
        ms.selected.length +
        ms.proposed.length
      ) filled++;
    });
  }

  total++;
  if (this.photo) filled++;

  total++;
  if (this.docs.length) filled++;

  var pct = total
    ? Math.round(filled / total * 100)
    : 0;

  $$(this.root, '[data-app-meter-fill]')
    .forEach(function (f) {
      f.style.width = pct + '%';
    });

  $$(this.root, '[data-app-meter-value]')
    .forEach(function (v) {
      v.textContent = pct + ' %';
    });

  var meter = $(this.root, '[data-app-meter]');

  if (meter) {
    meter.setAttribute(
      'aria-valuenow',
      String(pct)
    );
  }

  for (var s = 1; s < STEPS; s++) {
    this.renderSummary(s, data, errs);
  }

  this.updateSubmit();
};

// Review summary cards

App.prototype.renderSummary = function (s, d, errs) {
  var card = $(
    this.root,
    '[data-app-sum="' + s + '"]'
  );

  if (!card) return;

  var dl = $(card, '[data-app-sum-list]');
  var badge = $(card, '[data-app-sum-badge]');
  var note = $(card, '[data-app-sum-note]');

  var ms = d.multiselect || {};
  var rows = [];
  var open = [];

  function j(a) {
    return (a || []).filter(Boolean).join(', ');
  }

  function msv(n) {
    var m = ms[n];

    if (!m) return '';

    var s = j(m.names);

    if (m.suggested && m.suggested.length) {
      s +=
        (s ? ' · ' : '') +
        'Vorschläge: ' +
        j(m.suggested);
    }

    return s;
  }

  if (s === 1) {

    rows = [
      [
        'Name',
        j([
          d.akademischer_titel,
          d.vorname,
          d.nachname
        ]).replace(/,/g, '')
      ],
      ['Anrede', d.anrede],
      ['E-Mail-Adresse', d.email],
      ['Telefon', d.telefon],
      [
        'Profilfoto',
        this.photo ? 'Ausgewählt' : ''
      ]
    ];

    if (!d.telefon) {
      open.push('Telefonnummer');
    }

    if (!this.photo) {
      open.push('Profilfoto');
    }

  } else if (s === 2) {

    rows = [
      ['Praxis', d.praxisname],
      [
        'Adresse',
        [
          d.strasse,
          [d.plz, d.ort].filter(Boolean).join(' '),
          d.land
        ].filter(Boolean).join(', ')
      ],
      [
        'Öffentlicher Kontakt',
        [
          d.oeffentliche_telefonnummer,
          d.oeffentliche_email,
          d.website
        ].filter(Boolean).join(' · ')
      ],
      ['Über die Praxis', d.ueber_praxis]
    ];

    if (!d.praxisname) {
      open.push('Praxisname');
    }

    if (!d.ueber_praxis) {
      open.push('Über die Praxis');
    }

  } else if (s === 3) {

    rows = [
      ['Fachrichtungen', msv('fachrichtungen')],
      ['Spezialisierungen', msv('spezialisierungen')],
      ['Themen', msv('themen')]
    ];

    if (!msv('themen')) {
      open.push('Themen');
    }

  } else if (s === 4) {

    var q = [];

    for (var i = 1; i <= 3; i++) {
      if (d['quali' + i + '_name']) {
        q.push(
          d['quali' + i + '_name'] +
          (
            d['quali' + i + '_jahr']
              ? ', ' + d['quali' + i + '_jahr']
              : ''
          )
        );
      }
    }

    var a = [];

    if (d.academy === 'ja') {
      for (var k = 1; k <= 3; k++) {
        if (d['academy' + k + '_programm']) {
          a.push(
            d['academy' + k + '_programm'] +
            (
              d['academy' + k + '_jahr']
                ? ', ' + d['academy' + k + '_jahr']
                : ''
            )
          );
        }
      }
    }

    rows = [
      ['Zulassung / Approbation', d.approbation],
      ['Tätig seit', d.taetig_seit],
      ['Qualifikationen', q.join(' · ')],
      [
        'Academy',
        d.academy === 'nein'
          ? 'Nein'
          : a.join(' · ')
      ],
      [
        'Nachweise',
        this.docs.length
          ? this.docs.length +
            (
              this.docs.length === 1
                ? ' Dokument'
                : ' Dokumente'
            )
          : ''
      ]
    ];

    if (!d.taetig_seit) {
      open.push('Beruflich tätig seit');
    }

    if (!this.docs.length) {
      open.push('Qualifikationsnachweise');
    }

  } else if (s === 5) {

    rows = [
      ['Beratungsform', j(d.beratungsform)],
      ['Krankenversicherung', j(d.krankenversicherung)],
      ['Patientengruppen', j(d.patientengruppen)],
      ['Sprachen', msv('sprachen')],
      ['Kurzbeschreibung', d.kurzbeschreibung],
      ['Über mich', d.ueber_mich]
    ];

    if (!d.kurzbeschreibung) {
      open.push('Kurzbeschreibung');
    }

    if (!d.ueber_mich) {
      open.push('Über mich');
    }
  }

  if (dl) {
    dl.innerHTML = '';

    rows.forEach(function (r) {
      if (!r[1]) return;

      var dt = document.createElement('dt');
      dt.className = 'app_sum-dt';
      dt.textContent = r[0];

      var dd = document.createElement('dd');
      dd.className = 'app_sum-dd';
      dd.textContent = r[1];

      dl.appendChild(dt);
      dl.appendChild(dd);
    });

    if (!dl.children.length) {
      var e = document.createElement('dd');

      e.className = 'app_sum-dd';
      e.textContent = 'Noch keine Angaben';

      dl.appendChild(e);
    }
  }

  var missing = errs.some(function (e) {
    return e.step === s;
  });

  if (badge) {
    txt(
      badge,
      missing
        ? 'Pflichtangaben fehlen'
        : open.length
          ? 'Pflichtangaben vollständig'
          : 'Vollständig'
    );

    cls(badge, 'is--warn', missing);
  }

  if (note) {
    note.hidden = !open.length;

    txt(
      note,
      open.length
        ? 'Optional noch offen: ' + open.join(', ')
        : ''
    );
  }
};

// Save status

App.prototype.setSave = function (state) {
  var box = $(
    this.root,
    '[data-app-save-status]'
  );

  if (!box) return;

  var icon = $(box, '[data-app-save-icon]');
  var text = $(box, '[data-app-save-text]');

  [
    'is--pending',
    'is--error',
    'is--saving'
  ].forEach(function (c) {
    cls(icon, c, false);
  });

  if (state === 'dirty') {
    cls(icon, 'is--pending', true);
  }

  if (state === 'error') {
    cls(icon, 'is--error', true);
  }

  if (
    state === 'saving' ||
    state === 'restoring'
  ) {
    cls(icon, 'is--saving', true);
  }

  if (icon) {
    icon.innerHTML =
      state === 'saved'
        ? ICON_CHECK
        : state === 'error'
          ? ICON_ALERT
          : '';
  }

  txt(text, SAVE_TEXT[state] || '');

  box.hidden = state === 'idle';
};

// Build adapter payload

App.prototype.payload = function () {
  var agb = $(
    this.form,
    '[name="bestaetigung_agb"]'
  );

  return {
    version: 2,
    step: this.step,
    furthest: this.furthest,
    visited: Object.keys(this.visited).map(Number),

    data: this.collect(),

    legal: {
      agbAccepted: !!(agb && agb.checked)
    },

    savedAt: new Date().toISOString()
  };
};

// Sequential saving with revision tracking

App.prototype.save = async function (force) {
  if (!this.loaded) return false;

  clearTimeout(this.saveTimer);

  if (this.pending) {
    var previous = await this.pending;

    if (!previous) return false;

    return this.save(force);
  }

  if (!this.dirty) return true;

  var self = this;
  var rev = this.revision;
  var payload = this.payload();

  this.setSave('saving');

  this.pending = Promise.resolve()
    .then(function () {
      return self.adapter.save(payload);
    })
    .then(function (result) {
      if (!result || result.success !== true) {
        throw new Error('Save not confirmed');
      }

      self.savedRevision = rev;

      self.dirty = self.revision !== rev;

      self.setSave(
        self.dirty ? 'dirty' : 'saved'
      );

      return true;
    })
    .catch(function (err) {
      console.warn(
        '[TFApplication] save failed',
        err
      );

      self.dirty = true;
      self.setSave('error');

      return false;
    });

  var ok = await this.pending;

  this.pending = null;

  if (ok && this.dirty) {
    if (force) {
      return this.save(true);
    }

    clearTimeout(this.saveTimer);

    this.saveTimer = setTimeout(function () {
      self.save(false);
    }, AUTOSAVE_MS);
  }

  return ok;
};

// Debounced autosave

App.prototype.scheduleSave = function () {
  if (!this.loaded) return;

  var self = this;

  this.revision++;
  this.dirty = true;

  this.setSave('dirty');

  clearTimeout(this.saveTimer);

  this.saveTimer = setTimeout(function () {
    self.save(false);
  }, AUTOSAVE_MS);
};

// Application messages

App.prototype.banner = function (msg) {
  var b = $(this.root, '[data-app-banner]');

  if (!b) return;

  txt(
    $(b, '[data-app-banner-text]') || b,
    msg
  );

  cls(b, 'is--visible', !!msg);
};

// Protected submission not connected yet

App.prototype.submit = function () {
  this.banner(
    'Das Einreichen der Bewerbung ist derzeit noch nicht verfügbar.'
  );
};


// Conditional fields

App.prototype.syncConditional = function () {
  var self = this;

  $$(this.form, '[data-app-show-when]')
    .forEach(function (box) {
      var p = box
        .getAttribute('data-app-show-when')
        .split('=');

      var sel = $(
        self.form,
        'input[name="' + p[0] + '"]:checked'
      );

      var on = !!sel && sel.value === p[1];

      box.hidden = !on;

      if (on) {
        box.removeAttribute('data-app-inactive');
      } else {
        box.setAttribute('data-app-inactive', '');
      }
    });
};

// Repeatable qualification cards

App.prototype.repeatCount = function (key) {
  return $$(
    this.form,
    '[data-app-repeat="' + key + '"]'
  ).filter(function (c) {
    return !c.hidden;
  }).length;
};

App.prototype.setRepeat = function (key, n) {
  var cards = $$(
    this.form,
    '[data-app-repeat="' + key + '"]'
  );

  n = Math.max(1, Math.min(n, cards.length));

  cards.forEach(function (c, i) {
    c.hidden = i >= n;

    if (i >= n) {
      c.setAttribute('data-app-inactive', '');
    } else {
      c.removeAttribute('data-app-inactive');
    }
  });

  var add = $(
    this.form,
    '[data-app-add="' + key + '"]'
  );

  if (add) {
    add.hidden = n >= cards.length;
  }

  txt(
    $(
      this.form,
      '[data-app-repeat-count="' + key + '"]'
    ),
    n + ' von ' + cards.length
  );

  cards.forEach(function (c, i) {
    var r = $(c, '[data-app-remove]');

    if (r) {
      r.hidden = n <= 1 && i === 0;
    }
  });
};

App.prototype.addRepeat = function (key) {
  if (!this.loaded || key === 'academy') return;

  var cards = $$(
    this.form,
    '[data-app-repeat="' + key + '"]'
  );

  var n = this.repeatCount(key) + 1;

  if (n > cards.length) return;

  this.setRepeat(key, n);

  var card = cards[n - 1];
  var f = card && $(card, 'input,select');

  if (f) f.focus();

  this.scheduleSave();
};

App.prototype.removeRepeat = function (card) {
  if (!this.loaded || !card) return;

  var key = card.getAttribute('data-app-repeat');

  if (key === 'academy') return;

  var cards = $$(
    this.form,
    '[data-app-repeat="' + key + '"]'
  );

  var idx = cards.indexOf(card);
  var n = this.repeatCount(key);

  if (idx < 0 || idx >= n || n < 1) return;

  for (var i = idx; i < n - 1; i++) {
    var from = $$(
      cards[i + 1],
      'input,select,textarea'
    );

    var to = $$(
      cards[i],
      'input,select,textarea'
    );

    to.forEach(function (t, k) {
      if (from[k]) {
        t.value = from[k].value;
      }
    });
  }

  $$(
    cards[n - 1],
    'input,select,textarea'
  ).forEach(function (t) {
    t.value = '';
  });

  this.setRepeat(
    key,
    Math.max(1, n - 1)
  );

  this.scheduleSave();
};

// Character counters

App.prototype.updateCounter = function (t) {
  txt(
    $(
      this.form,
      '[data-app-count-for="' + t.name + '"]'
    ),
    t.value.length + ' Zeichen'
  );
};

// Profile photo UI

App.prototype.setPhotoState = function (state, msg) {
  var box = $(this.form, '[data-app-photo]');

  if (!box) return;

  var prev = $(box, '[data-app-photo-preview]');
  var status = $(box, '[data-app-photo-status]');
  var rm = $(box, '[data-app-photo-remove]');
  var lbl = $(box, '[data-app-photo-label]');

  cls(box, 'is--error', state === 'error');

  if (prev) {
    prev.style.backgroundImage =
      this.photo && this.photo.url
        ? 'url("' + this.photo.url + '")'
        : '';

    var ph = $(
      prev,
      '[data-app-photo-placeholder]'
    );

    if (ph) {
      ph.hidden = !!(
        this.photo && this.photo.url
      );
    }
  }

  if (rm) rm.hidden = !this.photo;

  txt(
    lbl,
    this.photo
      ? 'Foto austauschen'
      : 'Foto hochladen'
  );

  if (status) {
    status.hidden = !msg;

    txt(status, msg || '');

    cls(
      status,
      'app_error',
      state === 'error'
    );

    cls(
      status,
      'is--visible',
      state === 'error'
    );
  }
};

// Uploads disabled until backend integration

App.prototype.handlePhoto = function () {
  this.banner(
    'Der Foto-Upload ist derzeit noch nicht verfügbar.'
  );
};

App.prototype.removePhoto = function () {
  this.banner(
    'Die Fotobearbeitung ist derzeit noch nicht verfügbar.'
  );
};

App.prototype.renderDocs = function () {
  var list = $(
    this.form,
    '[data-app-docs-list]'
  );

  if (!list) return;

  list.innerHTML = '';
  list.hidden = true;
};

App.prototype.addDocs = function () {
  this.banner(
    'Der Dokumenten-Upload ist derzeit noch nicht verfügbar.'
  );
};

// Temporary restrictions for integration testing

App.prototype.disableUnsupported = function () {
  var selector = [
    'input[type="file"]',
    '[name="anrede"]',
    '[data-app-course-select]',
    '[name^="academy"][name$="_programm"]',
    '[name^="academy"][name$="_jahr"]'
  ].join(',');

  $$(this.form, selector)
    .forEach(function (el) {
      el.disabled = true;

      el.setAttribute(
        'aria-disabled',
        'true'
      );
    });

  var actions = [
    '[data-app-add="academy"]',
    '[data-app-repeat="academy"] [data-app-remove]',
    '[data-app-photo-remove]',
    '[data-app-doc-remove]'
  ].join(',');

  $$(this.form, actions)
    .forEach(function (el) {
      el.disabled = true;

      el.setAttribute(
        'aria-disabled',
        'true'
      );

      el.hidden = true;
    });

  $$(
    this.form,
    '.app_upload-actions label'
  ).forEach(function (el) {
    el.setAttribute('aria-disabled', 'true');
    el.tabIndex = -1;
    el.style.pointerEvents = 'none';
    el.style.opacity = '0.5';
  });
};

// Event handlers

App.prototype.bind = function () {
  var self = this;
  var f = this.form;

  f.addEventListener(
    'submit',
    function (e) {
      e.preventDefault();
      e.stopPropagation();

      if (!self.loaded) return;

      if (self.step === STEPS) {
        self.submit();
      } else {
        self.next();
      }
    },
    true
  );

  f.addEventListener('keydown', function (e) {
    if (
      e.key === 'Enter' &&
      e.target.tagName === 'INPUT' &&
      !e.target.closest('[data-ms-component]') &&
      e.target.type !== 'checkbox' &&
      e.target.type !== 'radio'
    ) {
      e.preventDefault();
    }
  });

  this.root.addEventListener('click', function (e) {
    var t = e.target.closest(
      '[data-app-action],' +
      '[data-app-goto],' +
      '[data-app-add],' +
      '[data-app-remove],' +
      '[data-app-photo-remove],' +
      '[data-app-doc-remove]'
    );

    if (!t || !self.root.contains(t)) return;

    e.preventDefault();

    if (
      !self.loaded ||
      t.disabled ||
      t.getAttribute('aria-disabled') === 'true'
    ) return;

    if (t.hasAttribute('data-app-action')) {

      var a = t.getAttribute('data-app-action');

      if (a === 'next') {
        self.next();

      } else if (a === 'back') {
        self.back();

      } else if (a === 'submit') {
        self.submit();

      } else if (a === 'save') {
        self.save(true);
      }

    } else if (t.hasAttribute('data-app-goto')) {

      self.goto(
        parseInt(
          t.getAttribute('data-app-goto'),
          10
        )
      );

    } else if (t.hasAttribute('data-app-add')) {

      self.addRepeat(
        t.getAttribute('data-app-add')
      );

    } else if (t.hasAttribute('data-app-remove')) {

      self.removeRepeat(
        t.closest('[data-app-repeat]')
      );

    } else if (
      t.hasAttribute('data-app-photo-remove')
    ) {

      self.removePhoto();
    }
  });

  f.addEventListener('input', function (e) {
    var t = e.target;

    if (
      !self.loaded ||
      t.disabled ||
      t.type === 'file' ||
      t.type === 'checkbox' ||
      t.type === 'radio' ||
      t.tagName === 'SELECT' ||
      t.closest('[data-ms-component]')
    ) return;

    if (t.hasAttribute('data-app-counter')) {
      self.updateCounter(t);
    }

    if (t.classList.contains('is--error')) {
      self.setError(t.name, t, '');
    }

    self.scheduleSave();
  });

  f.addEventListener('change', function (e) {
    var t = e.target;

    if (
      !self.loaded ||
      t.disabled ||
      t.closest('[data-ms-component]')
    ) return;

    if (t.hasAttribute('data-app-photo-input')) {
      self.handlePhoto(t.files[0]);
      t.value = '';
      return;
    }

    if (t.hasAttribute('data-app-docs-input')) {
      self.addDocs(t.files);
      t.value = '';
      return;
    }

    if (t.type === 'radio') {
      self.syncConditional();
    }

    if (
      t.hasAttribute('data-app-use-account-email')
    ) {
      self.syncAccountEmail();
    }

    if (self.step === STEPS) {
      self.updateSubmit();
    }

    self.scheduleSave();
  });

  f.addEventListener('focusout', function (e) {
    var t = e.target;

    if (
      !self.loaded ||
      t.disabled ||
      !/INPUT|SELECT|TEXTAREA/.test(t.tagName) ||
      t.closest('[data-ms-component]')
    ) return;

    var rule = t.getAttribute('data-app-validate');
    var v = trim(t.value);

    if (
      v &&
      rule &&
      VALIDATORS[rule] &&
      !VALIDATORS[rule](v)
    ) {
      self.setError(
        t.name,
        t,
        MESSAGES[rule]
      );
    }
  });

  document.addEventListener(
    'ms:change',
    function (e) {
      if (
        self.loaded &&
        f.contains(e.target)
      ) {
        self.scheduleSave();

        if (self.step === STEPS) {
          self.updateSubmit();
        }
      }
    }
  );

  window.addEventListener(
    'beforeunload',
    function (e) {
      if (self.dirty || self.pending) {
        e.preventDefault();
        e.returnValue = '';
      }
    }
  );
};

// Application initialization

App.prototype.init = async function () {
  this.form.hidden = true;
  this.form.inert = true;
  this.loaded = false;

  try {

    this.bind();

    this.setRepeat('quali', 1);
    this.setRepeat('academy', 1);

    this.syncConditional();

    this.setPhotoState('empty', '');
    this.renderDocs();
    this.setSave('restoring');

    if (
      !this.adapter ||
      !window.TFMultiselect ||
      !window.TFAuth
    ) {
      throw new Error(
        'Required application modules missing'
      );
    }

    var user = await window.TFAuth.ready;

    if (
      !user ||
      !user.Uid ||
      window.TFAuth.getState() !== 'ready'
    ) {
      throw new Error(
        'Authenticated session unavailable'
      );
    }

    window.TFMultiselect.init(this.form);

    var requiredMS = [
      'fachrichtungen',
      'spezialisierungen',
      'themen',
      'sprachen'
    ];

    for (var m = 0; m < requiredMS.length; m++) {
      if (
        !window.TFMultiselect.get(requiredMS[m])
      ) {
        throw new Error(
          'Missing Multiselect: ' + requiredMS[m]
        );
      }
    }

    var saved = await this.adapter.load();

    if (!saved || !saved.data) {
      throw new Error(
        'Profile data unavailable'
      );
    }

    // Hydrate form before enabling autosave

    this.apply(saved.data);

    var accountEmail = $(
      this.form,
      '[name="email"]'
    );

    if (accountEmail) {
      accountEmail.readOnly = true;
    }

    this.disableUnsupported();

    this.adapter.capture(
      this.collect()
    );

    this.form.hidden = false;

    // Restore first incomplete step

    this.step = 1;
    this.furthest = 1;
    this.visited = {};

    for (var i = 1; i < STEPS; i++) {
      if (this.validateStep(i, false).length) {
        break;
      }

      this.visited[i] = true;
      this.step = i + 1;
      this.furthest = i + 1;
    }

    this.show(
      this.step,
      { silent: true }
    );

    this.loaded = true;
    this.dirty = false;
    this.form.inert = false;

    this.setSave('saved');

    this.banner(
      'Testversion: Foto, Nachweise, Anrede und ' +
      'Academy-Kursdetails sind noch nicht verfügbar.'
    );

    this.updateSubmit();

  } catch (err) {

    console.error(
      '[TFApplication] load failed',
      err
    );

    this.loaded = false;
    this.form.hidden = true;
    this.form.inert = true;

    this.setSave('error');

    var message = document.createElement('p');

    message.setAttribute('role', 'alert');

    message.textContent =
      'Deine Daten konnten nicht geladen werden. ' +
      'Bitte lade die Seite erneut.';

    this.form.parentNode.insertBefore(
      message,
      this.form
    );
  }

  $$(this.root, '[data-app-loading]')
    .forEach(function (el) {
      el.hidden = true;
    });
};

// Convert Webflow link buttons

function upgradeButtons(scope) {
  $$(scope, 'a[type="button"]')
    .forEach(function (a) {
      var b = document.createElement('button');

      Array.prototype.forEach.call(
        a.attributes,
        function (at) {
          if (at.name !== 'href') {
            b.setAttribute(
              at.name,
              at.value
            );
          }
        }
      );

      b.type = 'button';

      while (a.firstChild) {
        b.appendChild(a.firstChild);
      }

      a.parentNode.replaceChild(b, a);
    });
}

// Normalize existing Webflow markup

function normalize(root) {
  upgradeButtons(root);

  if (
    root.hasAttribute('data-app-normalized')
  ) return;

  root.setAttribute(
    'data-app-normalized',
    ''
  );

  $$(
    root,
    'input[id^="f-"],' +
    'select[id^="f-"],' +
    'textarea[id^="f-"]'
  ).forEach(function (el) {
    if (el.type !== 'file') {
      el.name = el.id.slice(2);
    }
  });

  $$(root, '[data-app-field-wrap]')
    .forEach(function (wrap) {
      var label = wrap.querySelector(
        ':scope > label:not(.app_choice)'
      );

      var ctrl = wrap.querySelector(
        'input[id],select[id],textarea[id]'
      );

      if (
        !label ||
        label.querySelector('input')
      ) return;

      if (ctrl && !label.htmlFor) {
        label.htmlFor = ctrl.id;
      }

      if (
        !label.querySelector('.app_req,.app_opt')
      ) {
        var t = label.textContent;

        var m = t.match(
          /^(.*?)\s*(\*|\((?:optional|mind\. ein Kontaktweg)\))\s*$/
        );

        if (m) {
          label.textContent = m[1] + ' ';

          var sp = document.createElement('span');

          if (m[2] === '*') {
            sp.className = 'app_req';

            sp.setAttribute(
              'aria-hidden',
              'true'
            );

          } else {
            sp.className = 'app_opt';
          }

          sp.textContent = m[2];

          label.appendChild(sp);
        }
      }
    });

  $$(root, '.app_upload-actions')
    .forEach(function (box) {
      var label = box.querySelector('label');

      var file = box.querySelector(
        'input[type="file"]'
      );

      if (label && file && file.id) {
        label.htmlFor = file.id;
      }

      if (
        label &&
        !label.hasAttribute('data-app-photo-label') &&
        box.closest('[data-app-photo]')
      ) {
        label.setAttribute(
          'data-app-photo-label',
          ''
        );
      }

      if (label) {
        label.setAttribute('role', 'button');

        label.tabIndex = 0;

        label.addEventListener(
          'keydown',
          function (e) {
            if (
              e.key === 'Enter' ||
              e.key === ' '
            ) {
              e.preventDefault();

              if (
                label.getAttribute('aria-disabled') !==
                'true'
              ) {
                label.click();
              }
            }
          }
        );
      }
    });

  // Academy courses from Webflow CMS

  var courses = $$(
    document,
    '[data-app-courses] [data-app-course]'
  ).map(function (n) {
    return trim(n.textContent);
  }).filter(Boolean);

  $$(root, '[data-app-course-select]')
    .forEach(function (sel) {
      courses.forEach(function (c) {
        var exists = $$(sel, 'option')
          .some(function (o) {
            return o.value === c;
          });

        if (!exists) {
          var o = document.createElement('option');

          o.value = c;
          o.textContent = c;

          sel.appendChild(o);
        }
      });
    });

  $$(
    root,
    '[placeholder="Example text"]'
  ).forEach(function (el) {
    el.removeAttribute('placeholder');
  });

  var nativeForms = $$(root, 'form');

  if (root.matches('form')) {
    nativeForms.unshift(root);
  }

  nativeForms.forEach(function (f) {
    f.setAttribute('novalidate', '');
    f.removeAttribute('action');

    f.setAttribute(
      'data-app-native-form',
      ''
    );
  });
}

// Authenticated header

function initHeader() {
  var hdr = document.querySelector(
    '[data-app-header]'
  );

  if (!hdr || hdr.__tfInit) return;

  hdr.__tfInit = true;

  upgradeButtons(hdr);

  var toggle = $(hdr, '[data-hdr-toggle]');
  var menu = $(hdr, '[data-hdr-menu]');
  var chev = $(hdr, '[data-hdr-chevron]');

  function setOpen(on) {
    if (!menu || !toggle) return;

    menu.hidden = !on;

    cls(menu, 'is--open', on);
    cls(chev, 'is--open', on);

    toggle.setAttribute(
      'aria-expanded',
      on ? 'true' : 'false'
    );
  }

  if (toggle && menu) {
    toggle.addEventListener(
      'click',
      function (e) {
        e.preventDefault();

        setOpen(menu.hidden);

        if (!menu.hidden) {
          var f = $(menu, 'a:not([hidden])');

          if (f) f.focus();
        }
      }
    );
  }

  document.addEventListener(
    'click',
    function (e) {
      var account = hdr.querySelector(
        '.hdr_account'
      );

      if (
        menu &&
        !menu.hidden &&
        account &&
        !account.contains(e.target)
      ) {
        setOpen(false);
      }
    }
  );

  document.addEventListener(
    'keydown',
    function (e) {
      if (
        e.key === 'Escape' &&
        menu &&
        !menu.hidden
      ) {
        setOpen(false);

        if (toggle) toggle.focus();
      }
    }
  );

  function fill(user) {
    if (!user) return;

    var first = user.FirstName || '';
    var last = user.LastName || '';
    var full = trim(first + ' ' + last);

    if (full) {
      txt(
        $(hdr, '[data-hdr-name]'),
        first || full
      );

      txt(
        $(hdr, '[data-hdr-fullname]'),
        full
      );
    }

    var ini = (
      (first[0] || '') +
      (last[0] || '')
    ).toUpperCase();

    if (!ini && user.Email) {
      ini = user.Email[0].toUpperCase();
    }

    if (ini) {
      txt(
        $(hdr, '[data-hdr-initials]'),
        ini
      );
    }

    if (user.Email) {
      txt(
        $(hdr, '.hdr_menu-email'),
        user.Email
      );
    }
  }

  if (window.TFAuth) {
    window.TFAuth.ready.then(
      fill,
      function () {}
    );
  }
}

// Initial hidden elements

function revealInitialState() {
  $$(document, '.app_hidden')
    .forEach(function (el) {
      el.hidden = true;
      el.classList.remove('app_hidden');
    });
}

// Prevent native Webflow form submission

document.addEventListener(
  'submit',
  function (e) {
    if (
      !e.target.closest('[data-app-root]')
    ) return;

    e.preventDefault();
    e.stopImmediatePropagation();

    var a = window.TFApplication;

    if (!a || !a.loaded) return;

    if (a.step === STEPS) {
      a.submit();
    } else {
      a.next();
    }
  },
  true
);

// Application boot

function boot() {
  var form = document.querySelector(
    '[data-app-form]'
  );

  revealInitialState();
  initHeader();

  if (!form || form.__tfApp) return;

  form.inert = true;

  upgradeButtons(
    form.closest('[data-app-root]') ||
    document
  );

  normalize(form);

  var app = new App(form);

  form.__tfApp = app;

  window.TFApplication = app;

  app.ready = app.init();
}

window.TFApplication = null;

if (document.readyState === 'complete') {
  boot();
} else {
  window.addEventListener(
    'load',
    boot,
    { once: true }
  );
}

})();
