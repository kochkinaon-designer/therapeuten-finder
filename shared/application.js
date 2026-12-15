
(function () {
  'use strict';

  let loaded = false;
  let email = '';
  let initial = null;

  const deps = () => {
    const m = window.TFProfileMapping;
    const s = window.TFOutsetaService;

    if (!m || !s) {
      throw Error('Shared modules missing');
    }

    return { m, s };
  };

  const has = (o, k) =>
    Object.prototype.hasOwnProperty.call(o, k);

  const eq = (a, b) =>
    JSON.stringify(a) === JSON.stringify(b);

  async function load() {

    loaded = false;
    initial = null;

    const { m, s } = deps();
    const p = await s.load();
    const n = m.normalize;
    const d = {};

    if (
      p.ApplicationStatus &&
      p.ApplicationStatus !== 'Draft'
    ) {
      throw Error('Invalid status');
    }

    for (
      const [k, v] of Object.entries(m.textFields)
    ) {
      d[k] = n.text(p[v]);
    }

    for (
      const [k, v] of Object.entries(m.numberFields)
    ) {
      d[k] = n.number(p[v]) ?? '';
    }

    for (
      const [k, v] of Object.entries(m.arrayFields)
    ) {
      d[k] = n.array(p[v]);
    }

    email = n.text(p.Email);

    d.email = email;

    d.kontakt_konto_email =
      !!email &&
      email.toLowerCase() ===
      d.oeffentliche_email.toLowerCase();

    const a = n.boolean(p.AcademyTraining);

    d.academy =
      a === null ? '' : a ? 'ja' : 'nein';

    d.bestaetigung_agb = false;

    d.multiselect = {};

    for (
      const [k, v] of
      Object.entries(m.multiselectFields)
    ) {

      d.multiselect[k] = {
        names: n.array(p[v.selected]),
        slugs: [],
        suggested: n.array(p[v.suggested]),
        suggestedProperty: v.suggested
      };

    }

    const courses =
      n.array(p.ClaimedAcademyCourses);

    const years =
      n.array(p.ClaimedAcademyCourseYears);

    let ac = 1;

    for (let i = 1; i <= 3; i++) {

      d['academy' + i + '_programm'] =
        a === true
          ? courses[i - 1] || ''
          : '';

      d['academy' + i + '_jahr'] =
        a === true
          ? years[i - 1] || ''
          : '';

      if (
        d['academy' + i + '_programm'] ||
        d['academy' + i + '_jahr']
      ) {
        ac = i;
      }

    }

    d.photo = p.ProfileImageS3Url
      ? {
          url: p.ProfileImageS3Url,
          name: 'Profilfoto',
          uploaded: true
        }
      : null;

    let q = 1;

    for (let i = 1; i <= 3; i++) {

      if (
        d['quali' + i + '_name'] ||
        d['quali' + i + '_jahr'] ||
        d['quali' + i + '_info']
      ) {
        q = i;
      }

    }

    d.repeat = {
      quali: q,
      academy: ac
    };

    loaded = true;

    return {
      version: 2,
      data: d
    };

  }

  function capture(data) {

    initial = JSON.parse(
      JSON.stringify(data)
    );

  }

  async function save(payload) {

    if (!loaded || !initial) {
      throw Error('Profile not hydrated');
    }

    const { m, s } = deps();
    const n = m.normalize;
    const d = payload.data;
    const p = {};

    for (
      const [map, normalize] of [
        [m.textFields, n.text],
        [m.numberFields, n.number],
        [m.arrayFields, n.array]
      ]
    ) {

      for (
        const [k, v] of Object.entries(map)
      ) {

        if (
          has(d, k) &&
          !eq(d[k], initial[k])
        ) {
          p[v] = normalize(d[k]);
        }

      }

    }

    if (
      d.kontakt_konto_email === true &&
      (
        !eq(
          d.kontakt_konto_email,
          initial.kontakt_konto_email
        ) ||
        !eq(
          d.oeffentliche_email,
          initial.oeffentliche_email
        )
      )
    ) {
      p.PublicEmail = email;
    }

    if (!eq(d.academy, initial.academy)) {

      const a = n.boolean(d.academy);

      if (a !== null) {
        p.AcademyTraining = a;
      }

    }

    const academyKeys = [

      'academy',

      ...Array.from(
        { length: 3 },
        (_, i) => i + 1
      ).flatMap(i => [
        'academy' + i + '_programm',
        'academy' + i + '_jahr'
      ])

    ];

    if (
      academyKeys.some(
        k => !eq(d[k], initial[k])
      )
    ) {

      const courses = [];
      const years = [];

      if (d.academy === 'ja') {

        for (let i = 1; i <= 3; i++) {

          const c = n.text(
            d['academy' + i + '_programm']
          );

          const y = n.text(
            d['academy' + i + '_jahr']
          );

          if (c || y) {
            courses.push(c);
            years.push(y);
          }

        }

      }

      p.ClaimedAcademyCourses = courses;
      p.ClaimedAcademyCourseYears = years;

    }

    for (
      const [k, v] of
      Object.entries(m.multiselectFields)
    ) {

      const x = d.multiselect?.[k];

      if (
        !x ||
        eq(x, initial.multiselect?.[k])
      ) {
        continue;
      }

      const ms =
        window.TFMultiselect.get(k);

      if (!ms) {
        throw Error(
          'Missing multiselect ' + k
        );
      }

      p[v.selected] = [

        ...new Set([
          ...n.array(x.names),
          ...ms.getValue().unavailable
        ])

      ];

      p[v.suggested] =
        n.array(x.suggested);

    }

    const result = await s.save(p);

    if (result.success !== true) {
      throw Error('Save not confirmed');
    }

    capture(d);

    return result;

  }

  async function getSession() {

    const user =
      await window.Outseta.getUser();

    const token =
      await window.Outseta.getAccessToken();

    if (
      !user?.Uid ||
      user.Uid !== window.TFAuth.getUser()?.Uid ||
      !token
    ) {
      throw Error('Session unavailable');
    }

    return {
      user,
      token
    };

  }

  async function uploadPhoto(file) {

    const { token } = await getSession();

    const body = new FormData();

    body.append(
      'documentInfo',
      JSON.stringify({
        MakeFilenameUnique: true,
        PublicReadable: true
      })
    );

    body.append('file', file);

    const response = await fetch(

      'https://bio-energetics-gmbh.outseta.com/api/v1/documents',

      {
        method: 'POST',

        headers: {
          Authorization: 'Bearer ' + token
        },

        body
      }

    );

    if (!response.ok) {
      throw Error(
        'Upload failed ' + response.status
      );
    }

    const result = await response.json();

    if (!result.S3Url) {
      throw Error('Missing photo URL');
    }

    await deps().s.save({
      ProfileImageS3Url: result.S3Url
    });

    return result;

  }

  async function removePhoto() {

    await getSession();

    return deps().s.save({
      ProfileImageS3Url: ''
    });

  }

  async function uploadDocument(file) {

    const { user, token } = await getSession();

    const body = new FormData();

    body.append(
      'documentInfo',
      JSON.stringify({
        EntityType: 'Person',
        EntityUid: user.Uid,
        DocumentType: 'attachment',
        Name: file.name,
        PublicReadable: false,
        MakeFilenameUnique: true
      })
    );

    body.append('file', file);

    const response = await fetch(

      'https://bio-energetics-gmbh.outseta.com/api/v1/documents',

      {
        method: 'POST',

        headers: {
          Authorization: 'Bearer ' + token
        },

        body
      }

    );

    if (!response.ok) {
      throw Error(
        'Document upload failed ' +
        response.status
      );
    }

    const result = await response.json();

    if (
      !result.Uid ||
      result.PublicReadable !== false
    ) {
      throw Error(
        'Private attachment not confirmed'
      );
    }

    return result;

  }

  async function submit() {

    throw Error(
      'Submission backend not connected'
    );

  }

  window.TFApplicationAdapter = Object.freeze({

    version: '1.3.0',

    local: false,

    load,

    capture,

    save,

    uploadPhoto,

    removePhoto,

    uploadDocument,

    submit

  });

})();


/*
 * TF Application v2.2.0
 * Multistep controller for /application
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
  return Array.prototype.slice.call(
    r.querySelectorAll(s)
  );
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

  confirm: 'Bitte bestätige diesen Punkt.',

  academy: 'Bitte wähle eine Antwort aus.',

  program: 'Bitte wähle ein Ausbildungsprogramm aus.'

};

var SAVE_TEXT = {

  saved: 'Entwurf gespeichert',

  savedLocal: 'Entwurf lokal gespeichert',

  saving: 'Entwurf wird gespeichert …',

  dirty: 'Änderungen noch nicht gespeichert',

  error: 'Speichern fehlgeschlagen. Bitte versuche es erneut.',

  offline: 'Keine Internetverbindung. Änderungen noch nicht gespeichert.',

  restoring: 'Gespeicherter Fortschritt wird geladen …'

};

var ICON_CHECK = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

var ICON_STEP_DONE = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

var ICON_ALERT = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><path d="M12 7.5v5.5M12 16.5h.01"/></svg>';


/* ========================================
   APPLICATION CONSTRUCTOR
======================================== */

function App(form) {

  this.form = form;

  this.root =
    form.closest('[data-app-root]') ||
    document;

  this.adapter =
    window.TFApplicationAdapter;

  this.step = 1;

  this.furthest = 1;

  this.visited = {};

  this.returnToReview = false;

  this.photo = null;

  this.photoBusy = false;

  this.docs = [];

  this.saveTimer = null;

  this.dirty = false;

  this.loaded = false;

  this.revision = 0;

  this.savedRevision = 0;

  this.pending = null;

  this.navigating = false;

  this.submitting = false;

  this.steps = {};

  for (var i = 1; i <= STEPS; i++) {

    this.steps[i] = $(
      form,
      '[data-app-step="' + i + '"]'
    );

  }

}


/* ========================================
   FORM FIELDS
======================================== */

App.prototype.fields = function () {

  return $$(
    this.form,
    'input[name],select[name],textarea[name]'
  ).filter(function (el) {

    return !el.closest('[data-ms-component]') &&
      el.type !== 'file';

  });

};


/* ========================================
   COLLECT FORM DATA
======================================== */

App.prototype.collect = function () {

  var data = {};

  this.fields().forEach(function (el) {

    if (el.type === 'checkbox') {

      if (el.hasAttribute('data-app-single')) {

        data[el.name] = el.checked;

        return;

      }

      data[el.name] =
        data[el.name] || [];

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

    window.TFMultiselect.all()
      .forEach(function (ms) {

        if (!this.form.contains(ms.root)) {
          return;
        }

        var value = ms.getValue();

        data.multiselect[ms.name] = {

          names: ms.getNames(),

          slugs: value.selected,

          suggested: value.proposed,

          suggestedProperty:
            ms.suggestedProperty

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

  data.documents = this.docs.map(
    function (d) {

      return {

        name: d.name,

        status: d.status

      };

    }
  );

  return data;

};


/* ========================================
   RESTORE FORM DATA
======================================== */

App.prototype.apply = function (data) {

  if (!data) return;

  var self = this;

  if (data.repeat) {

    this.setRepeat(
      'quali',
      data.repeat.quali || 1
    );

    this.setRepeat(
      'academy',
      data.repeat.academy || 1
    );

  }

  this.fields().forEach(function (el) {

    if (!(el.name in data)) return;

    var v = data[el.name];

    if (el.type === 'checkbox') {

      el.checked =
        el.hasAttribute('data-app-single')
          ? !!v
          : (
              Array.isArray(v) &&
              v.indexOf(el.value) !== -1
            );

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

  if (
    data.multiselect &&
    window.TFMultiselect
  ) {

    Object.keys(data.multiselect)
      .forEach(function (n) {

        var ms =
          window.TFMultiselect.get(n);

        var v = data.multiselect[n];

        if (ms && v) {

          ms.setValue({

            selected:
              v.names && v.names.length
                ? v.names
                : v.slugs,

            proposed: v.suggested

          }, true);

        }

      });

  }

  this.photo =
    data.photo && data.photo.url
      ? {

          name:
            data.photo.name || 'Profilfoto',

          url: data.photo.url,

          uploaded: true,

          local: false

        }
      : null;

  this.setPhotoState(
    this.photo ? 'ok' : 'empty',
    ''
  );

  this.syncConditional();

  this.syncAccountEmail();

  $$(this.form, '[data-app-counter]')
    .forEach(function (t) {

      self.updateCounter(t);

    });

};


/* ========================================
   ACCOUNT EMAIL SYNCHRONIZATION
======================================== */

App.prototype.syncAccountEmail = function () {

  var cb = $(
    this.form,
    '[data-app-use-account-email]'
  );

  var pub = $(
    this.form,
    '[name="oeffentliche_email"]'
  );

  var acc = $(
    this.form,
    '[name="email"]'
  );

  if (!cb || !pub) return;

  if (cb.checked) {

    if (acc && acc.value) {

      pub.value = acc.value;

    }

    pub.readOnly = true;

  } else {

    pub.readOnly = false;

  }

  cls(
    pub,
    'is--readonly',
    cb.checked
  );

};


/* ========================================
   FIELD WRAPPER
======================================== */

App.prototype.wrapOf = function (el) {

  return el.closest('[data-app-field-wrap]') ||
    el.parentNode;

};


/* ========================================
   FIELD ERRORS
======================================== */

App.prototype.errorFor = function (key) {

  return $(
    this.form,
    '[data-app-error="' + key + '"]'
  );

};

App.prototype.setError = function (
  key,
  input,
  msg
) {

  var err = this.errorFor(key);

  if (err) {

    txt(err, msg || '');

    cls(
      err,
      'is--visible',
      !!msg
    );

    if (!err.id) {

      err.id = 'app-err-' + key;

    }

  }

  (
    Array.isArray(input)
      ? input
      : [input]
  ).forEach(function (i) {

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

      i.setAttribute(
        'aria-invalid',
        'true'
      );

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

      var h =
        i.getAttribute('data-app-hint-id');

      if (h) {

        i.setAttribute(
          'aria-describedby',
          h
        );

      } else {

        i.removeAttribute(
          'aria-describedby'
        );

      }

    }

  });

};


/* ========================================
   ACTIVE FIELD CHECK
======================================== */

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


/* ========================================
   VALIDATE STEP
======================================== */

App.prototype.validateStep = function (
  n,
  show
) {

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

    if (show) {

      self.setError(
        key,
        el,
        msg
      );

    }

  }

  var academy = $(
    this.form,
    '[name="academy"]:checked'
  );

  var academyYes =
    !!academy &&
    academy.value === 'ja';

  $$(
    step,
    'input[name],select[name],textarea[name]'
  ).forEach(function (el) {

    if (

      el.closest('[data-ms-component]') ||

      el.type === 'checkbox' ||

      el.type === 'radio' ||

      el.type === 'file' ||

      el.type === 'hidden'

    ) {

      return;

    }

    var isAcademyField =
      /^academy[1-3]_(programm|jahr)$/
        .test(el.name);

    if (

      (
        el.disabled &&
        !isAcademyField
      ) ||

      !self.isActive(el) ||

      el.hasAttribute('data-app-any')

    ) {

      return;

    }

    var v = trim(el.value);

    var key = el.name;

    var rule =
      el.getAttribute('data-app-validate');

    var req =

      el.hasAttribute('data-app-required') ||

      (
        el.hasAttribute('data-app-card-required') &&
        self.cardStarted(el)
      );

    /* Step 4: qualifications */

    if (n === 4) {

      if (

        /^(taetig_seit|quali1_name|quali1_jahr)$/
          .test(key)

      ) {

        req = true;

      }

      if (

        /^quali[23]_(name|jahr)$/
          .test(key)

      ) {

        req = self.cardStarted(el);

      }

      if (isAcademyField) {

        req = academyYes;

      }

      if (

        /^(taetig_seit|quali[1-3]_jahr|academy[1-3]_jahr)$/
          .test(key)

      ) {

        rule = 'year';

      }

    }

    if (req && !v) {

      return report(

        key,

        el,

        /^academy[1-3]_programm$/.test(key)
          ? MESSAGES.program
          : MESSAGES.required

      );

    }

    if (

      v &&

      rule &&

      VALIDATORS[rule] &&

      !VALIDATORS[rule](v)

    ) {

      return report(

        key,

        el,

        MESSAGES[rule]

      );

    }

    if (show) {

      self.setError(key, el, '');

    }

  });

  /* Checkbox and radio groups */

  $$(step, '[data-app-group]')
    .forEach(function (g) {

      if (!self.isActive(g)) return;

      var key =
        g.getAttribute('data-app-group');

      var boxes = $$(g, 'input');

      if (key === 'academy') return;

      if (

        g.hasAttribute('data-app-required') &&

        !boxes.some(function (b) {

          return b.checked;

        })

      ) {

        report(

          key,

          boxes[0],

          MESSAGES.choice

        );

      } else if (show) {

        self.setError(

          key,

          boxes[0],

          ''

        );

      }

    });

  /* Academy answer */

  if (n === 4) {

    var radios = $$(
      step,
      '[name="academy"]'
    );

    if (!academy) {

      report(

        'academy',

        radios,

        MESSAGES.academy

      );

    } else if (show) {

      self.setError(

        'academy',

        radios,

        ''

      );

    }

  }

  /* At least one public contact */

  var any = $$(
    step,
    '[data-app-any]'
  );

  if (any.length) {

    var filled = any.filter(
      function (el) {

        return trim(el.value);

      }
    );

    var bad = false;

    filled.forEach(function (el) {

      var rule =
        el.getAttribute('data-app-validate');

      if (

        rule &&

        VALIDATORS[rule] &&

        !VALIDATORS[rule](trim(el.value))

      ) {

        bad = true;

        report(

          el.name,

          el,

          MESSAGES[rule]

        );

      } else if (show) {

        self.setError(

          el.name,

          el,

          ''

        );

      }

    });

    any.filter(function (el) {

      return !trim(el.value);

    }).forEach(function (el) {

      if (show) {

        self.setError(

          el.name,

          el,

          ''

        );

      }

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

  /* Confirmations */

  $$(step, '[data-app-confirm]')
    .forEach(function (c) {

      if (!c.checked) {

        report(

          c.name,

          c,

          MESSAGES.confirm

        );

      } else if (show) {

        self.setError(

          c.name,

          c,

          ''

        );

      }

    });

  /* Multiselect validation */

  if (window.TFMultiselect) {

    window.TFMultiselect.all()
      .forEach(function (ms) {

        if (!step.contains(ms.root)) {

          return;

        }

        var ok = show
          ? ms.validate()
          : (

              !ms.required ||

              ms.selected.length +
              ms.proposed.length > 0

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


/* ========================================
   OPTIONAL QUALIFICATION CARD
======================================== */

App.prototype.cardStarted = function (el) {

  var card =
    el.closest('[data-app-repeat]');

  if (!card) return true;

  return $$(
    card,
    'input,select,textarea'
  ).some(function (i) {

    return i.type !== 'radio' &&
      trim(i.value);

  });

};


/* ========================================
   STEP STATE
======================================== */

App.prototype.stepState = function (n) {

  if (n === this.step) {

    return 'current';

  }

  if (!this.visited[n]) {

    return 'upcoming';

  }

  return this.validateStep(n, false).length
    ? 'attention'
    : 'done';

};


/* ========================================
   DISPLAY STEP
======================================== */

App.prototype.show = function (
  n,
  opts
) {

  opts = opts || {};

  n = Math.max(
    1,
    Math.min(STEPS, n)
  );

  this.visited[this.step] = true;

  this.step = n;

  this.visited[n] = true;

  this.furthest = Math.max(
    this.furthest,
    n
  );

  for (var i = 1; i <= STEPS; i++) {

    if (this.steps[i]) {

      this.steps[i].hidden =
        i !== n;

    }

  }

  $$(this.root, '[data-app-info]')
    .forEach(function (b) {

      b.hidden =
        b.getAttribute('data-app-info') !==
        String(n);

    });

  if (n === STEPS) {

    this.returnToReview = false;

    this.renderReview();

  }

  this.renderStepper();

  this.renderActions();

  this.storeNavigation();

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

      h.setAttribute(
        'tabindex',
        '-1'
      );

      setTimeout(function () {

        h.focus({

          preventScroll: true

        });

      }, 50);

    }

  }

};


/* ========================================
   STEP NAVIGATION
======================================== */

App.prototype.navigate = async function (
  target,
  validate
) {

  if (

    !this.loaded ||

    this.navigating ||

    this.submitting

  ) {

    return;

  }

  if (

    this.photoBusy ||

    this.docs.some(function (d) {

      return d.status === 'uploading';

    })

  ) {

    this.banner(

      'Bitte warte, bis der Upload abgeschlossen ist.'

    );

    return;

  }

  if (validate) {

    var errs =
      this.validateStep(this.step, true);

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


/* ========================================
   NEXT / BACK / GOTO
======================================== */

App.prototype.next = function () {

  return this.navigate(

    this.returnToReview
      ? STEPS
      : this.step + 1,

    true

  );

};

App.prototype.back = function () {

  return this.navigate(

    this.step - 1,

    false

  );

};

App.prototype.goto = function (n) {

  if (

    n === this.step ||

    n > this.furthest ||

    n < 1

  ) {

    return;

  }

  return this.navigate(n, false);

};


/* ========================================
   FOCUS FIRST INVALID FIELD
======================================== */

App.prototype.focusFirstError = function (
  errs
) {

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

      el.focus({

        preventScroll: true

      });

    } catch (e) {

      el.focus();

    }

  }, 50);

};


 
/* ========================================
   STEPPER
======================================== */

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

      cls(
        label,
        'is--current',
        state === 'current'
      );

      if (dot) {

        if (state === 'done') {

          if (!dot.querySelector('svg')) {

            dot.innerHTML = ICON_STEP_DONE;

          }

        } else {

          txt(
            dot,
            state === 'attention'
              ? '!'
              : String(i)
          );

        }

      }

      var locked = i > this.furthest;

      cls(btn, 'is--locked', locked);

      if (btn) {

        btn.disabled = locked;

        if (state === 'current') {

          btn.setAttribute(
            'aria-current',
            'step'
          );

        } else {

          btn.removeAttribute(
            'aria-current'
          );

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

      cls(
        line,
        'is--done',
        state === 'done'
      );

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

        cls(
          seg,
          c,
          c === 'is--' + state
        );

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

    cur
      ? cur.getAttribute('data-app-title') || ''
      : ''

  );

};


/* ========================================
   NAVIGATION ACTIONS
======================================== */

App.prototype.renderActions = function () {

  var back = $(
    this.form,
    '[data-app-action="back"]'
  );

  var next = $(
    this.form,
    '[data-app-action="next"]'
  );

  var submit = $(
    this.form,
    '[data-app-action="submit"]'
  );

  if (back) {

    back.hidden = this.step === 1;

  }

  if (next) {

    next.hidden = this.step === STEPS;

    var label =
      $(next, '[data-app-label]') || next;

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


/* ========================================
   VALIDATE ALL STEPS
======================================== */

App.prototype.allErrors = function () {

  var all = [];

  for (var i = 1; i < STEPS; i++) {

    all = all.concat(
      this.validateStep(i, false)
    );

  }

  return all;

};


/* ========================================
   SUBMIT BUTTON STATE
======================================== */

App.prototype.updateSubmit = function () {

  var submit = $(
    this.form,
    '[data-app-action="submit"]'
  );

  if (!submit) return;

  // Submission remains disabled until
  // the backend workflow is connected.

  submit.disabled = true;

  submit.setAttribute(
    'aria-disabled',
    'true'
  );

  submit.style.opacity = '0.5';

  submit.style.cursor = 'not-allowed';

};


/* ========================================
   REVIEW SECTION TITLES
======================================== */

var SECTION_TITLES = {

  1: 'Persönliche Angaben',

  2: 'Praxis & Kontakt',

  3: 'Fachrichtungen & Schwerpunkte',

  4: 'Qualifikationen & Erfahrung',

  5: 'Arbeitsweise & Patienten'

};


App.prototype.labelFor = function (el) {

  if (Array.isArray(el)) {

    el = el[0];

  }

  if (!el) return '';

  var wrap =
    el.closest('[data-app-field-wrap]');

  var l = wrap
    ? $(wrap, 'label,legend,.app_label')
    : null;

  return l

    ? trim(l.textContent)
        .replace(/\*|\(optional\)/g, '')
        .trim()

    : el.name || '';

};


/* ========================================
   REVIEW PAGE
======================================== */

App.prototype.renderReview = function () {

  var self = this;

  var data = this.collect();

  var errs = this.allErrors();

  var okBox = $(
    this.root,
    '[data-app-review-ok]'
  );

  var warnBox = $(
    this.root,
    '[data-app-review-missing]'
  );

  var list = $(
    this.root,
    '[data-app-missing-list]'
  );

  if (okBox) {

    okBox.hidden = !!errs.length;

  }

  if (warnBox) {

    warnBox.hidden = !errs.length;

  }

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

      var name;

      if (e.ms) {

        var ms = window.TFMultiselect.get(e.key);

        name =
          ms && ms.el.label
            ? ms.el.label.textContent
            : e.key;

      } else if (e.key === 'kontakt') {

        name = 'Öffentlicher Kontaktweg';

      } else if (e.key === 'academy') {

        name = 'Academy-Ausbildung';

      } else {

        name = self.labelFor(e.el);

      }

      span.textContent =

        SECTION_TITLES[e.step] +

        ': ' +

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

  /* Profile completion meter */

  var total = 0;

  var filled = 0;

  this.fields().forEach(function (el) {

    var st = el.closest('[data-app-step]');

    if (

      !st ||

      st.getAttribute('data-app-step') === String(STEPS)

    ) {

      return;

    }

    if (

      el.type === 'radio' ||

      el.type === 'hidden' ||

      !self.isActive(el) ||

      el.hasAttribute('data-app-single') ||

      el.type === 'checkbox'

    ) {

      return;

    }

    total++;

    if (trim(el.value)) {

      filled++;

    }

  });

  $$(this.form, '[data-app-group]')
    .forEach(function (g) {

      if (

        !g.closest(
          '[data-app-step="' + STEPS + '"]'
        ) &&

        self.isActive(g)

      ) {

        total++;

        if (

          $$(g, 'input').some(function (i) {

            return i.checked;

          })

        ) {

          filled++;

        }

      }

    });

  if (window.TFMultiselect) {

    window.TFMultiselect.all()
      .forEach(function (ms) {

        if (!self.form.contains(ms.root)) {

          return;

        }

        total++;

        if (

          ms.selected.length +

          ms.proposed.length

        ) {

          filled++;

        }

      });

  }

  total++;

  if (this.photo && this.photo.uploaded) {

    filled++;

  }

  total++;

  if (

    this.docs.some(function (d) {

      return d.status === 'uploaded';

    })

  ) {

    filled++;

  }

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

  var meter = $(
    this.root,
    '[data-app-meter]'
  );

  if (meter) {

    meter.setAttribute(

      'aria-valuenow',

      String(pct)

    );

  }

  for (var s = 1; s < STEPS; s++) {

    this.renderSummary(
      s,
      data,
      errs
    );

  }

  this.updateSubmit();

};


/* ========================================
   REVIEW SUMMARY CARDS
======================================== */

App.prototype.renderSummary = function (
  s,
  d,
  errs
) {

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

    return (a || [])
      .filter(Boolean)
      .join(', ');

  }

  function msv(n) {

    var m = ms[n];

    if (!m) return '';

    var value = j(m.names);

    if (m.suggested && m.suggested.length) {

      value +=

        (value ? ' · ' : '') +

        'Vorschläge: ' +

        j(m.suggested);

    }

    return value;

  }

  /* Step 1 */

  if (s === 1) {

    rows = [

      [

        'Name',

        [
          d.akademischer_titel,
          d.vorname,
          d.nachname
        ].filter(Boolean).join(' ')

      ],

      ['Anrede', d.anrede],

      ['E-Mail-Adresse', d.email],

      ['Telefon', d.telefon],

      [

        'Profilfoto',

        this.photo && this.photo.uploaded
          ? 'Hochgeladen'
          : ''

      ]

    ];

    if (!d.telefon) {

      open.push('Telefonnummer');

    }

    if (!this.photo || !this.photo.uploaded) {

      open.push('Profilfoto');

    }

  /* Step 2 */

  } else if (s === 2) {

    rows = [

      ['Praxis', d.praxisname],

      [

        'Adresse',

        [

          d.strasse,

          [
            d.plz,
            d.ort
          ].filter(Boolean).join(' '),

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

  /* Step 3 */

  } else if (s === 3) {

    rows = [

      [

        'Fachrichtungen',

        msv('fachrichtungen')

      ],

      [

        'Spezialisierungen',

        msv('spezialisierungen')

      ],

      [

        'Themen',

        msv('themen')

      ]

    ];

    if (!msv('themen')) {

      open.push('Themen');

    }

  /* Step 4 */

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

    var uploadedDocs = this.docs.filter(
      function (doc) {

        return doc.status === 'uploaded';

      }
    ).length;

    rows = [

      [

        'Zulassung / Approbation',

        d.approbation

      ],

      [

        'Tätig seit',

        d.taetig_seit

      ],

      [

        'Qualifikationen',

        q.join(' · ')

      ],

      [

        'Academy',

        d.academy === 'nein'

          ? 'Nein'

          : a.join(' · ')

      ],

      [

        'Nachweise',

        uploadedDocs

          ? uploadedDocs +

            (

              uploadedDocs === 1

                ? ' Dokument'

                : ' Dokumente'

            )

          : ''

      ]

    ];

    if (!d.approbation) {

      open.push('Zulassung / Approbation');

    }

    if (!uploadedDocs) {

      open.push('Qualifikationsnachweise');

    }

  /* Step 5 */

  } else if (s === 5) {

    rows = [

      [

        'Beratungsform',

        j(d.beratungsform)

      ],

      [

        'Krankenversicherung',

        j(d.krankenversicherung)

      ],

      [

        'Patientengruppen',

        j(d.patientengruppen)

      ],

      [

        'Sprachen',

        msv('sprachen')

      ],

      [

        'Kurzbeschreibung',

        d.kurzbeschreibung

      ],

      [

        'Über mich',

        d.ueber_mich

      ]

    ];

    if (!d.kurzbeschreibung) {

      open.push('Kurzbeschreibung');

    }

    if (!d.ueber_mich) {

      open.push('Über mich');

    }

  }

  /* Render summary rows */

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

    cls(

      badge,

      'is--warn',

      missing

    );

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


/* ========================================
   AUTOSAVE STATUS
======================================== */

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

  if (state === 'offline') {

    cls(icon, 'is--error', true);

  }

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

        : state === 'error' || state === 'offline'

          ? ICON_ALERT

          : '';

  }

  var key =

    state === 'saved' &&

    this.adapter &&

    this.adapter.local

      ? 'savedLocal'

      : state;

  txt(text, SAVE_TEXT[key] || '');

  box.hidden = state === 'idle';

};


/* ========================================
   SAVE PAYLOAD
======================================== */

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


/* ========================================
   SAVE TO OUTSETA
======================================== */

App.prototype.save = async function (force) {

  if (!this.loaded) return false;

  clearTimeout(this.saveTimer);

  if (this.pending) {

    var previous = await this.pending;

    if (!previous) return false;

    return this.save(force);

  }

  if (!this.dirty) return true;

  if (navigator.onLine === false) {

    this.setSave('offline');

    return false;

  }

  var self = this;

  var rev = this.revision;

  var payload = this.payload();

  this.setSave('saving');

  var task = Promise.resolve()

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

        self.dirty

          ? 'dirty'

          : 'saved'

      );

      return true;

    })

    .catch(function (err) {

      console.warn(

        '[TFApplication] save failed',

        err

      );

      self.dirty = true;

      self.setSave(

        navigator.onLine === false

          ? 'offline'

          : 'error'

      );

      return false;

    })

    .finally(function () {

      self.pending = null;

    });

  this.pending = task;

  var ok = await task;

  if (ok && this.dirty) {

    if (force) {

      return this.save(true);

    }

    this.armSave();

  }

  return ok;

};


/* ========================================
   AUTOSAVE TIMER
======================================== */

App.prototype.armSave = function () {

  var self = this;

  clearTimeout(this.saveTimer);

  if (navigator.onLine === false) {

    this.setSave('offline');

    return;

  }

  this.saveTimer = setTimeout(

    function () {

      self.save(false);

    },

    AUTOSAVE_MS

  );

};


App.prototype.scheduleSave = function () {

  if (!this.loaded) return;

  this.revision++;

  this.dirty = true;

  this.setSave('dirty');

  this.renderStepper();

  this.armSave();

};


/* ========================================
   SAVE NAVIGATION STATE
======================================== */

App.prototype.storeNavigation = function () {

  if (!this.navKey) return;

  try {

    sessionStorage.setItem(

      this.navKey,

      JSON.stringify({

        step: this.step,

        furthest: this.furthest,

        visited: Object.keys(this.visited)
          .map(Number)

      })

    );

  } catch (e) {

    // Storage may be unavailable.

  }

};


/* ========================================
   RESTORE NAVIGATION STATE
======================================== */

App.prototype.restoreNavigation = function () {

  var user = window.TFAuth.getUser();

  if (!user || !user.Uid) {

    return 1;

  }

  this.navKey =

    'tf:application:nav:v1:' + user.Uid;

  var saved = null;

  try {

    saved = JSON.parse(

      sessionStorage.getItem(this.navKey)

    );

  } catch (e) {

    // Ignore invalid storage data.

  }

  if (!saved) return 1;

  var valid = function (n) {

    return Number.isInteger(n) &&

      n >= 1 &&

      n <= STEPS;

  };

  this.furthest =

    valid(saved.furthest)

      ? saved.furthest

      : 1;

  var self = this;

  (

    Array.isArray(saved.visited)

      ? saved.visited

      : []

  ).filter(valid)

    .forEach(function (n) {

      self.visited[n] = true;

    });

  return

    /* Keep return expression on the same line. */

    1;

};


/* Correct navigation restoration */

App.prototype.restoreNavigation = function () {

  var user = window.TFAuth.getUser();

  if (!user || !user.Uid) return 1;

  this.navKey =
    'tf:application:nav:v1:' + user.Uid;

  var saved = null;

  try {

    saved = JSON.parse(
      sessionStorage.getItem(this.navKey)
    );

  } catch (e) {}

  if (!saved) return 1;

  var valid = function (n) {

    return Number.isInteger(n) &&
      n >= 1 &&
      n <= STEPS;

  };

  this.furthest =
    valid(saved.furthest)
      ? saved.furthest
      : 1;

  var self = this;

  (
    Array.isArray(saved.visited)
      ? saved.visited
      : []
  ).filter(valid).forEach(function (n) {

    self.visited[n] = true;

  });

  return valid(saved.step) &&
    saved.step <= this.furthest
      ? saved.step
      : 1;

};


/* ========================================
   MULTISELECT POSITION
======================================== */

App.prototype.reorderMultiselect = function () {

  // Intentionally disabled.
  // Chip and counter positions are controlled
  // directly in Webflow Designer.

};


/* ========================================
   APPLICATION BANNER
======================================== */

App.prototype.banner = function (msg) {

  var b = $(
    this.root,
    '[data-app-banner]'
  );

  if (!b) return;

  txt(

    $(b, '[data-app-banner-text]') || b,

    msg || ''

  );

  cls(

    b,

    'is--visible',

    !!msg

  );

};


/* ========================================
   APPLICATION SUBMISSION
======================================== */

App.prototype.submit = function () {

  this.banner(

    'Das Einreichen der Bewerbung ist derzeit noch nicht verfügbar.'

  );

};


/* ========================================
   CONDITIONAL FIELDS
======================================== */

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

        box.removeAttribute(
          'data-app-inactive'
        );

      } else {

        box.setAttribute(
          'data-app-inactive',
          ''
        );

      }

    });

  var academy = $(
    this.form,
    '[name="academy"]:checked'
  );

  var academyYes =

    !!academy && academy.value === 'ja';

  var academyFields = $$(

    this.form,

    '[name^="academy"][name$="_programm"],' +

    '[name^="academy"][name$="_jahr"]'

  );

  if (academy && academy.value === 'nein') {

    this.setRepeat('academy', 1);

    academyFields.forEach(function (el) {

      el.value = '';

      self.setError(el.name, el, '');

    });

  }

  academyFields.forEach(function (el) {

    el.disabled =

      !academyYes ||

      !self.isActive(el);

    if (el.disabled) {

      self.setError(el.name, el, '');

    }

  });

};


/* ========================================
   REPEAT BLOCK COUNT
======================================== */

App.prototype.repeatCount = function (key) {

  return $$(

    this.form,

    '[data-app-repeat="' + key + '"]'

  ).filter(function (c) {

    return !c.hidden;

  }).length;

};


/* ========================================
   SET REPEAT BLOCK COUNT
======================================== */

App.prototype.setRepeat = function (key, n) {

  var cards = $$(

    this.form,

    '[data-app-repeat="' + key + '"]'

  );

  if (!cards.length) return;

  n = Math.max(

    1,

    Math.min(cards.length, Number(n) || 1)

  );

  cards.forEach(function (c, i) {

    c.hidden = i >= n;

    if (i >= n) {

      c.setAttribute(

        'data-app-inactive',

        ''

      );

    } else {

      c.removeAttribute(

        'data-app-inactive'

      );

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


/* ========================================
   ADD REPEAT BLOCK
======================================== */

App.prototype.addRepeat = function (key) {

  var cards = $$(

    this.form,

    '[data-app-repeat="' + key + '"]'

  );

  var n = this.repeatCount(key) + 1;

  if (n > cards.length) return;

  this.setRepeat(key, n);

  this.syncConditional();

  var card = cards[n - 1];

  var f = card && $(card, 'input,select');

  if (f && !f.disabled) {

    f.focus();

  }

  this.scheduleSave();

};


/* ========================================
   REMOVE REPEAT BLOCK
======================================== */

App.prototype.removeRepeat = function (card) {

  if (!card) return;

  var self = this;

  var key =

    card.getAttribute('data-app-repeat');

  var cards = $$(

    this.form,

    '[data-app-repeat="' + key + '"]'

  );

  var idx = cards.indexOf(card);

  var n = this.repeatCount(key);

  if (idx < 0 || idx >= n || n <= 1) {

    return;

  }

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

  cards.forEach(function (c) {

    $$(c, 'input,select,textarea')
      .forEach(function (el) {

        self.setError(

          el.name,

          el,

          ''

        );

      });

  });

  this.setRepeat(

    key,

    Math.max(1, n - 1)

  );

  this.syncConditional();

  this.scheduleSave();

};


/* ========================================
   CHARACTER COUNTER
======================================== */

App.prototype.updateCounter = function (t) {

  txt(

    $(

      this.form,

      '[data-app-count-for="' + t.name + '"]'

    ),

    t.value.length + ' Zeichen'

  );

};


/* ========================================
   PROFILE PHOTO STATE
======================================== */

App.prototype.setPhotoState = function (
  state,
  message
) {

  var root = $(

    this.form,

    '[data-app-photo]'

  ) || this.form;

  var preview = $(

    root,

    '[data-app-photo-preview]'

  );

  var image = $(

    root,

    '[data-app-photo-image], [data-app-photo-img]'

  );

  var empty = $(

    root,

    '[data-app-photo-empty]'

  );

  var name = $(

    root,

    '[data-app-photo-name]'

  );

  var error = $(

    root,

    '[data-app-photo-error]'

  );

  var status = $(

    root,

    '[data-app-photo-status]'

  );

  var remove = $(

    root,

    '[data-app-photo-remove]'

  );

  var input = $(

    this.form,

    '#f-foto'

  );

  var hasPhoto =

    !!this.photo &&

    !!this.photo.url;

  if (preview) {

    preview.hidden = !hasPhoto;

  }

  if (empty) {

    empty.hidden = hasPhoto;

  }

  if (image) {

    if (hasPhoto) {

      image.setAttribute(

        'src',

        this.photo.url

      );

    } else {

      image.removeAttribute('src');

    }

  }

  txt(

    name,

    hasPhoto

      ? this.photo.name || 'Profilfoto'

      : ''

  );

  if (remove) {

    remove.hidden = !hasPhoto;

    remove.disabled = this.photoBusy;

  }

  if (input) {

    input.disabled = this.photoBusy;

  }

  if (error) {

    txt(

      error,

      state === 'error'

        ? message || ''

        : ''

    );

    error.hidden = state !== 'error';

    cls(

      error,

      'is--visible',

      state === 'error'

    );

  }

  if (status) {

    txt(

      status,

      state === 'uploading'

        ? message || 'Wird hochgeladen …'

        : state === 'ok'

          ? 'Foto gespeichert'

          : ''

    );

    status.hidden =

      state !== 'uploading' &&

      state !== 'ok';

  }

  cls(

    root,

    'is--uploading',

    state === 'uploading'

  );

  cls(

    root,

    'is--error',

    state === 'error'

  );

  cls(

    root,

    'is--uploaded',

    hasPhoto &&

    !!this.photo.uploaded

  );

};


/* ========================================
   UPLOAD PROFILE PHOTO
======================================== */

App.prototype.handlePhoto = async function (
  file
) {

  if (

    !file ||

    !this.loaded ||

    this.photoBusy

  ) {

    return;

  }

  var allowed = [

    'image/jpeg',

    'image/png'

  ];

  if (!allowed.includes(file.type)) {

    this.setPhotoState(

      'error',

      'Bitte wähle eine JPG- oder PNG-Datei aus.'

    );

    return;

  }

  var max = 2 * 1024 * 1024;

  if (file.size > max) {

    this.setPhotoState(

      'error',

      'Das Foto ist zu groß. Maximal 2 MB.'

    );

    return;

  }

  if (navigator.onLine === false) {

    this.setPhotoState(

      'error',

      'Keine Internetverbindung. Bitte versuche es erneut.'

    );

    return;

  }

  this.photoBusy = true;

  var previous = this.photo;

  var previewUrl = URL.createObjectURL(file);

  this.photo = {

    name: file.name,

    url: previewUrl,

    local: true,

    uploaded: false

  };

  this.setPhotoState(

    'uploading',

    'Foto wird hochgeladen …'

  );

  var errorMessage = '';

  try {

    var result =

      await this.adapter.uploadPhoto(file);

    if (!result || !result.S3Url) {

      throw new Error('Photo URL missing');

    }

    this.photo = {

      name: file.name,

      url: result.S3Url,

      local: false,

      uploaded: true

    };

    this.scheduleSave();

  } catch (error) {

    console.warn(

      '[TFApplication] Photo upload failed',

      error

    );

    this.photo = previous;

    errorMessage =

      'Das Foto konnte nicht hochgeladen werden. ' +

      'Bitte versuche es erneut.';

  } finally {

    this.photoBusy = false;

    URL.revokeObjectURL(previewUrl);

    this.setPhotoState(

      errorMessage

        ? 'error'

        : this.photo

          ? 'ok'

          : 'empty',

      errorMessage

    );

    var input = $(this.form, '#f-foto');

    if (input) {

      input.value = '';

    }

  }

};


/* ========================================
   REMOVE PROFILE PHOTO
======================================== */

App.prototype.removePhoto = async function () {

  if (

    !this.photo ||

    !this.loaded ||

    this.photoBusy

  ) {

    return;

  }

  this.photoBusy = true;

  this.setPhotoState(

    'uploading',

    'Foto wird entfernt …'

  );

  var errorMessage = '';

  try {

    await this.adapter.removePhoto();

    if (

      this.photo.local &&

      this.photo.url

    ) {

      URL.revokeObjectURL(

        this.photo.url

      );

    }

    this.photo = null;

    this.scheduleSave();

  } catch (error) {

    console.warn(

      '[TFApplication] Photo removal failed',

      error

    );

    errorMessage =

      'Das Foto konnte nicht entfernt werden. ' +

      'Bitte versuche es erneut.';

  } finally {

    this.photoBusy = false;

    this.setPhotoState(

      errorMessage

        ? 'error'

        : this.photo

          ? 'ok'

          : 'empty',

      errorMessage

    );

    var input = $(this.form, '#f-foto');

    if (input) {

      input.value = '';

    }

  }

};


/* ========================================
   QUALIFICATION DOCUMENTS
======================================== */

var DOCUMENT_MAX_SIZE =

  10 * 1024 * 1024;

var DOCUMENT_TYPES = [

  'application/pdf',

  'image/jpeg',

  'image/png'

];

var documentCounter = 0;


/* ========================================
   DOCUMENT FILE SIZE
======================================== */

function formatFileSize(bytes) {

  if (bytes < 1024) {

    return bytes + ' B';

  }

  if (bytes < 1024 * 1024) {

    return Math.round(

      bytes / 1024

    ) + ' KB';

  }

  return (

    bytes / (1024 * 1024)

  ).toFixed(1).replace('.', ',') + ' MB';

}


/* ========================================
   DOCUMENT VALIDATION
======================================== */

App.prototype.validateDocument = function (
  file
) {

  if (!file) {

    return 'Keine Datei ausgewählt.';

  }

  if (

    !DOCUMENT_TYPES.includes(file.type)

  ) {

    return 'Erlaubte Dateiformate: PDF, JPG und PNG.';

  }

  if (file.size === 0) {

    return 'Die Datei ist leer.';

  }

  if (file.size > DOCUMENT_MAX_SIZE) {

    return 'Die Datei ist zu groß. Maximal 10 MB.';

  }

  return '';

};


/* ========================================
   DOCUMENT ERROR MESSAGE
======================================== */

App.prototype.setDocsError = function (
  message
) {

  var error = $(

    this.form,

    '[data-app-docs-error]'

  );

  if (!error) return;

  txt(error, message || '');

  error.hidden = !message;

  cls(

    error,

    'is--visible',

    !!message

  );

};


/* ========================================
   RENDER DOCUMENTS
======================================== */

App.prototype.renderDocs = function () {

  var list = $(

    this.form,

    '[data-app-docs-list]'

  );

  var template = $(

    this.form,

    '[data-app-doc-template], ' +

    '[data-app-docs-template]'

  );

  var empty = $(

    this.form,

    '[data-app-docs-empty]'

  );

  var count = $(

    this.form,

    '[data-app-docs-count]'

  );

  var input = $(

    this.form,

    '#f-docs'

  );

  var uploaded = this.docs.filter(

    function (d) {

      return d.status === 'uploaded';

    }

  ).length;

  var uploading = this.docs.some(

    function (d) {

      return d.status === 'uploading';

    }

  );

  if (empty) {

    empty.hidden = this.docs.length > 0;

  }

  if (count) {

    txt(

      count,

      uploaded

        ? uploaded +

          (

            uploaded === 1

              ? ' Dokument hochgeladen'

              : ' Dokumente hochgeladen'

          )

        : ''

    );

    count.hidden = uploaded === 0;

  }

  if (input) {

    input.disabled = uploading;

  }

  if (!list) return;

  var oldRows = $$(

    list,

    '[data-app-doc-rendered]'

  );

  oldRows.forEach(function (row) {

    row.remove();

  });

  this.docs.forEach(function (doc) {

    var row;

    if (template) {

      if (template.tagName === 'TEMPLATE') {

        row = template.content

          .firstElementChild

          .cloneNode(true);

      } else {

        row = template.cloneNode(true);

      }

      row.removeAttribute(

        'data-app-doc-template'

      );

      row.removeAttribute(

        'data-app-docs-template'

      );

      row.removeAttribute('id');

      row.hidden = false;

      row.style.removeProperty('display');

    } else {

      row = document.createElement('div');

      row.className = 'app_doc-item';

      var title = document.createElement('span');

      title.setAttribute(

        'data-app-doc-name',

        ''

      );

      var size = document.createElement('span');

      size.setAttribute(

        'data-app-doc-size',

        ''

      );

      var status = document.createElement('span');

      status.setAttribute(

        'data-app-doc-status',

        ''

      );

      var remove = document.createElement('button');

      remove.type = 'button';

      remove.textContent = 'Entfernen';

      remove.setAttribute(

        'data-app-doc-remove',

        ''

      );

      row.appendChild(title);

      row.appendChild(size);

      row.appendChild(status);

      row.appendChild(remove);

    }

    row.setAttribute(

      'data-app-doc-rendered',

      ''

    );

    row.setAttribute(

      'data-app-doc-id',

      doc.id

    );

    txt(

      $(row, '[data-app-doc-name]'),

      doc.name

    );

    txt(

      $(row, '[data-app-doc-size]'),

      formatFileSize(doc.size)

    );

    var statusText = {

      uploading: 'Wird hochgeladen …',

      uploaded: 'Hochgeladen',

      error: doc.error || 'Upload fehlgeschlagen'

    }[doc.status] || '';

    txt(

      $(row, '[data-app-doc-status]'),

      statusText

    );

    cls(

      row,

      'is--uploading',

      doc.status === 'uploading'

    );

    cls(

      row,

      'is--uploaded',

      doc.status === 'uploaded'

    );

    cls(

      row,

      'is--error',

      doc.status === 'error'

    );

    var removeButton = $(

      row,

      '[data-app-doc-remove]'

    );

    if (removeButton) {

      removeButton.setAttribute(

        'data-app-doc-remove',

        doc.id

      );

      /*
       * Only failed uploads may be removed.
       * Do not simulate deletion of files
       * already stored in Outseta.
       */

      removeButton.hidden =

        doc.status !== 'error';

      removeButton.disabled =

        doc.status !== 'error';

      removeButton.setAttribute(

        'aria-label',

        doc.name + ' entfernen'

      );

    }

    list.appendChild(row);

  });

};


/* ========================================
   ADD AND UPLOAD DOCUMENTS
======================================== */

App.prototype.addDocs = async function (
  files
) {

  if (!this.loaded) return;

  if (

    this.docs.some(function (d) {

      return d.status === 'uploading';

    })

  ) {

    return;

  }

  var self = this;

  var items = Array.from(files || []);

  if (!items.length) return;

  this.setDocsError('');

  var jobs = [];

  items.forEach(function (file) {

    var duplicate = self.docs.some(

      function (d) {

        return (

          d.name === file.name &&

          d.size === file.size &&

          d.lastModified === file.lastModified &&

          d.status !== 'error'

        );

      }

    );

    if (duplicate) {

      return;

    }

    var validationError =

      self.validateDocument(file);

    var doc = {

      id: 'doc-' + (++documentCounter),

      name: file.name,

      size: file.size,

      type: file.type,

      lastModified: file.lastModified,

      uid: null,

      status: validationError

        ? 'error'

        : 'uploading',

      error: validationError

    };

    self.docs.push(doc);

    if (!validationError) {

      jobs.push({

        doc: doc,

        file: file

      });

    }

  });

  this.renderDocs();

  for (var i = 0; i < jobs.length; i++) {

    var job = jobs[i];

    try {

      if (navigator.onLine === false) {

        throw new Error('Offline');

      }

      var result =

        await this.adapter.uploadDocument(

          job.file

        );

      if (

        !result ||

        !result.Uid ||

        result.PublicReadable !== false

      ) {

        throw new Error(

          'Private attachment not confirmed'

        );

      }

      job.doc.uid = result.Uid;

      job.doc.status = 'uploaded';

      job.doc.error = '';

    } catch (error) {

      console.warn(

        '[TFApplication] Document upload failed',

        error

      );

      job.doc.status = 'error';

      job.doc.error =

        navigator.onLine === false

          ? 'Keine Internetverbindung.'

          : 'Upload fehlgeschlagen. Bitte erneut auswählen.';

    }

    this.renderDocs();

  }

  if (

    this.docs.some(function (d) {

      return d.status === 'error';

    })

  ) {

    this.setDocsError(

      'Einige Dateien konnten nicht hochgeladen werden. ' +

      'Bitte überprüfe die Dateiangaben.'

    );

  }

  this.renderDocs();

  this.renderStepper();

  if (this.step === STEPS) {

    this.renderReview();

  }

  var input = $(this.form, '#f-docs');

  if (input) {

    input.value = '';

  }

};


/* ========================================
   REMOVE FAILED DOCUMENT
======================================== */

App.prototype.removeDoc = function (
  id
) {

  var doc = this.docs.find(

    function (d) {

      return d.id === id;

    }

  );

  if (!doc) return;

  /*
   * Uploaded attachments cannot be removed
   * using the unverified therapist API.
   */

  if (doc.status !== 'error') {

    return;

  }

  this.docs = this.docs.filter(

    function (d) {

      return d.id !== id;

    }

  );

  if (

    !this.docs.some(function (d) {

      return d.status === 'error';

    })

  ) {

    this.setDocsError('');

  }

  this.renderDocs();

};


/* ========================================
   NORMALIZE FORM
======================================== */

App.prototype.normalize = function () {

  var self = this;

  this.form.setAttribute(

    'novalidate',

    ''

  );

  this.fields().forEach(function (el) {

    if (

      /^(taetig_seit|quali[1-3]_jahr|academy[1-3]_jahr)$/

        .test(el.name)

    ) {

      el.setAttribute(

        'inputmode',

        'numeric'

      );

      el.setAttribute(

        'maxlength',

        '4'

      );

      el.setAttribute(

        'data-app-validate',

        'year'

      );

    }

    if (

      /^(taetig_seit|quali1_name|quali1_jahr)$/

        .test(el.name)

    ) {

      el.setAttribute(

        'data-app-required',

        ''

      );

      el.setAttribute(

        'aria-required',

        'true'

      );

    }

    if (

      /^quali[23]_(name|jahr)$/

        .test(el.name)

    ) {

      el.setAttribute(

        'data-app-card-required',

        ''

      );

    }

    if (el.name === 'email') {

      el.readOnly = true;

      el.setAttribute(

        'aria-readonly',

        'true'

      );

    }

    var describedBy =

      el.getAttribute('aria-describedby');

    if (

      describedBy &&

      !el.hasAttribute('data-app-hint-id')

    ) {

      el.setAttribute(

        'data-app-hint-id',

        describedBy

      );

    }

  });

  var photoInput = $(

    this.form,

    '#f-foto'

  );

  if (photoInput) {

    photoInput.disabled = false;

    photoInput.accept =

      'image/jpeg,image/png,.jpg,.jpeg,.png';

  }

  var docsInput = $(

    this.form,

    '#f-docs'

  );

  if (docsInput) {

    docsInput.disabled = false;

    docsInput.multiple = true;

    docsInput.accept =

      'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png';

  }

  $$(

    this.form,

    '[name="academy"]'

  ).forEach(function (el) {

    el.disabled = false;

    el.setAttribute(

      'aria-required',

      'true'

    );

  });

  $$(

    this.form,

    '[data-app-action], ' +

    '[data-app-add], ' +

    '[data-app-remove], ' +

    '[data-app-goto], ' +

    '[data-app-photo-remove], ' +

    '[data-app-doc-remove]'

  ).forEach(function (el) {

    if (el.tagName === 'BUTTON') {

      el.type = 'button';

    }

  });

  this.syncConditional();

  $$(

    this.form,

    '[data-app-counter]'

  ).forEach(function (el) {

    self.updateCounter(el);

  });

};


/* ========================================
   FIELD CHANGE HANDLER
======================================== */

App.prototype.onFieldChange = function (
  el
) {

  if (

    !this.loaded ||

    !el ||

    !el.name ||

    el.type === 'file' ||

    el.closest('[data-ms-component]')

  ) {

    return;

  }

  if (el.name === 'academy') {

    this.syncConditional();

  }

  if (

    el.name === 'kontakt_konto_email' ||

    el.hasAttribute('data-app-use-account-email')

  ) {

    this.syncAccountEmail();

  }

  if (

    el.hasAttribute('data-app-counter')

  ) {

    this.updateCounter(el);

  }

  if (

    el.getAttribute('aria-invalid') === 'true'

  ) {

    this.validateStep(

      this.step,

      true

    );

  }

  this.scheduleSave();

  if (this.step === STEPS) {

    this.renderReview();

  }

};


/* ========================================
   BIND EVENTS
======================================== */

App.prototype.bind = function () {

  var self = this;

  /* Prevent native Webflow form submission */

  this.form.addEventListener(

    'submit',

    function (event) {

      event.preventDefault();

      event.stopPropagation();

      if (self.step === STEPS) {

        self.submit();

      } else {

        self.next();

      }

    }

  );

  /* Text fields */

  this.form.addEventListener(

    'input',

    function (event) {

      var el = event.target;

      if (

        el.type === 'checkbox' ||

        el.type === 'radio' ||

        el.type === 'file' ||

        el.tagName === 'SELECT'

      ) {

        return;

      }

      self.onFieldChange(el);

    }

  );

  /* Checkbox, radio, select and file inputs */

  this.form.addEventListener(

    'change',

    function (event) {

      var el = event.target;

      if (el.id === 'f-foto') {

        self.handlePhoto(

          el.files && el.files[0]

        );

        return;

      }

      if (el.id === 'f-docs') {

        self.addDocs(el.files);

        return;

      }

      if (

        el.type === 'checkbox' ||

        el.type === 'radio' ||

        el.tagName === 'SELECT'

      ) {

        self.onFieldChange(el);

      }

    }

  );

  /* Validate individual fields on blur */

  this.form.addEventListener(

    'focusout',

    function (event) {

      if (!self.loaded) return;

      var el = event.target;

      if (

        !el.name ||

        el.disabled ||

        el.closest('[data-ms-component]') ||

        el.type === 'checkbox' ||

        el.type === 'radio' ||

        el.type === 'file' ||

        !self.isActive(el)

      ) {

        return;

      }

      var rule =

        el.getAttribute('data-app-validate');

      var value = trim(el.value);

      if (

        value &&

        rule &&

        VALIDATORS[rule]

      ) {

        self.setError(

          el.name,

          el,

          VALIDATORS[rule](value)

            ? ''

            : MESSAGES[rule]

        );

      }

    }

  );

  /* Multiselect changes */

  this.form.addEventListener(

    'ms:change',

    function () {

      if (!self.loaded) return;

      self.scheduleSave();

      if (self.step === STEPS) {

        self.renderReview();

      }

    }

  );

  /* Delegated click actions */

  this.root.addEventListener(

    'click',

    function (event) {

      var target = event.target;

      if (!target.closest) return;

      var action = target.closest(

        '[data-app-action]'

      );

      if (action) {

        event.preventDefault();

        if (!self.loaded) return;

        var type =

          action.getAttribute('data-app-action');

        if (type === 'next') {

          self.next();

        } else if (type === 'back') {

          self.back();

        } else if (type === 'submit') {

          self.submit();

        } else if (

          type === 'save' ||

          type === 'retry'

        ) {

          self.save(true);

        }

        return;

      }

      var go = target.closest(

        '[data-app-goto]'

      );

      if (go) {

        event.preventDefault();

        if (!self.loaded) return;

        var n = Number(

          go.getAttribute('data-app-goto')

        );

        if (

          self.step === STEPS &&

          n < STEPS

        ) {

          self.returnToReview = true;

        }

        self.goto(n);

        return;

      }

      var edit = target.closest(

        '[data-app-edit]'

      );

      if (edit) {

        event.preventDefault();

        if (!self.loaded) return;

        self.returnToReview = true;

        self.goto(

          Number(

            edit.getAttribute('data-app-edit')

          )

        );

        return;

      }

      var add = target.closest(

        '[data-app-add]'

      );

      if (add) {

        event.preventDefault();

        if (!self.loaded) return;

        self.addRepeat(

          add.getAttribute('data-app-add')

        );

        return;

      }

      var remove = target.closest(

        '[data-app-remove]'

      );

      if (remove) {

        event.preventDefault();

        if (!self.loaded) return;

        self.removeRepeat(

          remove.closest('[data-app-repeat]')

        );

        return;

      }

      var photoRemove = target.closest(

        '[data-app-photo-remove]'

      );

      if (photoRemove) {

        event.preventDefault();

        self.removePhoto();

        return;

      }

      var photoTrigger = target.closest(

        '[data-app-photo-trigger], ' +

        '[data-app-photo-upload]'

      );

      if (

        photoTrigger &&

        target.tagName !== 'INPUT' &&

        photoTrigger.tagName !== 'LABEL'

      ) {

        event.preventDefault();

        var photoInput = $(

          self.form,

          '#f-foto'

        );

        if (

          photoInput &&

          !self.photoBusy &&

          self.loaded

        ) {

          photoInput.click();

        }

        return;

      }

      var docRemove = target.closest(

        '[data-app-doc-remove]'

      );

      if (docRemove) {

        event.preventDefault();

        self.removeDoc(

          docRemove.getAttribute(

            'data-app-doc-remove'

          )

        );

        return;

      }

      var docsTrigger = target.closest(

        '[data-app-docs-trigger], ' +

        '[data-app-docs-upload]'

      );

      if (

        docsTrigger &&

        target.tagName !== 'INPUT' &&

        docsTrigger.tagName !== 'LABEL'

      ) {

        event.preventDefault();

        var docsInput = $(

          self.form,

          '#f-docs'

        );

        if (

          docsInput &&

          !docsInput.disabled &&

          self.loaded

        ) {

          docsInput.click();

        }

      }

    }

  );

  /* Restore autosave after reconnecting */

  window.addEventListener(

    'online',

    function () {

      if (

        self.loaded &&

        self.dirty

      ) {

        self.save(false);

      }

    }

  );

  /* Offline state */

  window.addEventListener(

    'offline',

    function () {

      clearTimeout(self.saveTimer);

      if (self.dirty) {

        self.setSave('offline');

      }

    }

  );

  /* Protect unsaved changes and uploads */

  window.addEventListener(

    'beforeunload',

    function (event) {

      var uploadingDocs = self.docs.some(

        function (d) {

          return d.status === 'uploading';

        }

      );

      if (

        self.dirty ||

        self.pending ||

        self.photoBusy ||

        uploadingDocs

      ) {

        event.preventDefault();

        event.returnValue = '';

      }

    }

  );

};


/* ========================================
   APPLICATION INITIALIZATION
======================================== */

App.prototype.init = async function () {

  this.loaded = false;

  this.setSave('restoring');

  this.banner('');

  try {

    if (!window.TFAuth) {

      throw new Error(

        'Auth module unavailable'

      );

    }

    if (!this.adapter) {

      throw new Error(

        'Application adapter unavailable'

      );

    }

    await window.TFAuth.ready;

    var user = window.TFAuth.getUser();

    if (!user || !user.Uid) {

      throw new Error(

        'Authenticated user unavailable'

      );

    }

    if (

      user.ApplicationStatus &&

      user.ApplicationStatus !== 'Draft'

    ) {

      throw new Error(

        'Application is not editable'

      );

    }

    this.normalize();

    this.reorderMultiselect();

    this.bind();

    this.setRepeat('quali', 1);

    this.setRepeat('academy', 1);

    var restored =

      await this.adapter.load();

    if (

      !restored ||

      !restored.data

    ) {

      throw new Error(

        'Profile data unavailable'

      );

    }

    this.apply(restored.data);

    this.renderDocs();

    /*
     * Capture actual hydrated UI state.
     * Avoid unnecessary writes on initial load.
     */

    this.adapter.capture(

      this.collect()

    );

    this.revision = 0;

    this.savedRevision = 0;

    this.dirty = false;

    this.loaded = true;

    var initialStep =

      this.restoreNavigation();

    this.show(

      initialStep,

      {

        silent: true

      }

    );

    this.setSave('saved');

    this.updateSubmit();

    if (

      this.root &&

      this.root.setAttribute

    ) {

      this.root.setAttribute(

        'data-app-ready',

        'true'

      );

    }
    
/* Restore application visibility after hydration */

$$(this.root, '[data-app-loading]')
  .forEach(function (el) {
    el.hidden = true;
    el.classList.add('app_hidden');
  });

this.form.classList.remove('app_hidden');
this.form.hidden = false;
  
    console.info(

      '[TFApplication] v2.2.0 initialized'

    );

  } catch (error) {

    this.loaded = false;

    this.setSave('error');

    this.banner(

      'Deine Angaben konnten nicht geladen werden. ' +

      'Bitte lade die Seite erneut.'

    );

    console.error(

      '[TFApplication] Initialization failed',

      error

    );

  }

};


/* ========================================
   BOOTSTRAP
======================================== */

function boot() {

  var form = document.querySelector(

    '[data-app-form]'

  );

  if (

    !form ||

    form.__tfApplication

  ) {

    return;

  }

  var app = new App(form);

  form.__tfApplication = app;

  window.TFApplication = {

    version: '2.2.0',

    instance: app,

    save: function () {

      return app.save(true);

    },

    getStep: function () {

      return app.step;

    },

    getState: function () {

      return {

        loaded: app.loaded,

        step: app.step,

        furthest: app.furthest,

        dirty: app.dirty,

        saving: !!app.pending,

        photoBusy: app.photoBusy,

        uploadedDocuments:

          app.docs.filter(function (d) {

            return d.status === 'uploaded';

          }).length

      };

    }

  };

  app.init();

}


if (document.readyState === 'loading') {

  document.addEventListener(

    'DOMContentLoaded',

    boot,

    {

      once: true

    }

  );

} else {

  boot();

}

})();
 
