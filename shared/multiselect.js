
/*
 * TF Multiselect – shared module for all
 * "Multiselect – *" Webflow components.
 *
 * One script per page.
 * Works for any number of instances.
 *
 * Public API:
 * TFMultiselect.get(nameOrElement)
 * TFMultiselect.all()
 * TFMultiselect.validateAll(scope)
 *
 * Instance API:
 * getValue(), getNames(), setValue(),
 * clear(), validate(), open(), close(),
 * toOutseta()
 *
 * Event: ms:change (bubbles)
 */

(function () {
  'use strict';

  if (window.TFMultiselect) return;

  var instances = [];
  var uidCounter = 0;

  function $(root, sel) {
    return root.querySelector(sel);
  }

  function $$(root, sel) {
    return Array.prototype.slice.call(
      root.querySelectorAll(sel)
    );
  }

  function text(el) {
    return el ? (el.textContent || '').trim() : '';
  }

  function norm(s) {
    return (s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ß/g, 'ss')
      .trim();
  }

  function toggleClass(el, cls, on) {
    if (el) el.classList.toggle(cls, !!on);
  }

  function setText(nodes, value) {
    nodes.forEach(function (n) {
      n.textContent = value;
    });
  }

  function Multiselect(root) {
    this.root = root;
    this.uid = 'ms' + (++uidCounter);

    this.name =
      root.getAttribute('data-ms-name') ||
      root.getAttribute('data-ms-component') ||
      this.uid;

    this.grouped =
      root.getAttribute('data-ms-grouped') === 'true';

    this.required =
      !!$(root, '[data-ms-required-mark]');

    this.suggestedProperty =
      root.getAttribute('data-ms-suggested-property') || '';

    this.selected = [];
    this.proposed = [];
    this.unavailable = [];
    this.query = '';
    this.activeIndex = -1;
    this.isOpen = false;
    this.validated = false;

    this.el = {
      label: $(root, '[data-ms-label]'),
      wrap: $(root, '[data-ms-input-wrap]'),
      input: $(root, '[data-ms-input]'),
      toggle: $(root, '[data-ms-toggle]'),
      chevron: $(root, '[data-ms-chevron]'),
      dropdown: $(root, '[data-ms-dropdown]'),
      list: $(root, '[data-ms-list]'),
      empty: $(root, '[data-ms-empty]'),
      propose: $(root, '[data-ms-propose]'),
      queries: $$(root, '[data-ms-query]'),
      chips: $(root, '[data-ms-chips]'),
      count: $(root, '[data-ms-count]'),
      proposals: $(root, '[data-ms-proposals]'),
      proposalList: $(root, '[data-ms-proposal-list]'),
      error: $(root, '[data-ms-error]'),
      valueField: $(root, '[data-ms-value-field]'),
      proposedField: $(root, '[data-ms-proposed-field]'),
      tplChip: $(root, '[data-ms-template="chip"]'),
      tplProposal: $(root, '[data-ms-template="proposal"]'),
      tplGroup: $(root, '[data-ms-template="group"]')
    };

    this.collectOptions();

    if (this.grouped) {
      this.buildGroups();
    }

    this.wireA11y();
    this.bind();

    var initial = root.getAttribute('data-ms-initial');

    if (initial) {
      try {
        this.setValue(JSON.parse(initial), true);
      } catch (e) {
        /* Ignore invalid JSON */
      }
    }

    this.render(true);
    root.__ms = this;
  }

  /* ========================================
     OPTIONS
  ======================================== */

  Multiselect.prototype.collectOptions = function () {
    var self = this;
    var seen = {};

    this.options = [];
    this.byValue = {};

    $$(this.el.list, '[data-ms-option]').forEach(function (node) {
      var label = text($(node, '[data-ms-option-label]'));

      var value =
        text($(node, '[data-ms-option-value]')) ||
        norm(label).replace(/\s+/g, '-');

      if (!label || seen[value]) {
        node.hidden = true;
        return;
      }

      seen[value] = true;

      var opt = {
        node: node,
        label: label,
        value: value,
        key: norm(label),
        group: text($(node, '[data-ms-option-group]')),
        groupOrder: parseFloat(
          text($(node, '[data-ms-option-group-order]'))
        ),
        box: node.querySelector('.ms_checkbox')
      };

      node.id =
        self.uid + '-opt-' + self.options.length;

      node.setAttribute('role', 'option');
      node.setAttribute('aria-selected', 'false');

      self.options.push(opt);
      self.byValue[value] = opt;
    });

    $$(this.el.list, '[role="list"],[role="listitem"]')
      .forEach(function (n) {
        n.removeAttribute('role');
      });
  };

  /* ========================================
     GROUPS
  ======================================== */

  Multiselect.prototype.buildGroups = function () {
    var self = this;
    var tpl = this.el.tplGroup;

    if (!tpl) {
      this.grouped = false;
      return;
    }

    var map = {};
    var groups = [];

    this.options.forEach(function (opt) {
      var name = opt.group || 'Weitere';

      if (!map[name]) {
        map[name] = {
          name: name,
          order: isNaN(opt.groupOrder)
            ? 9999
            : opt.groupOrder,
          options: [],
          userOpen: false
        };

        groups.push(map[name]);
      }

      map[name].options.push(opt);
      opt.groupRef = map[name];
    });

    groups.sort(function (a, b) {
      return a.order - b.order ||
        a.name.localeCompare(b.name, 'de');
    });

    var originals = Array.prototype.slice.call(
      this.el.list.children
    );

    groups.forEach(function (g, i) {
      var node = tpl.cloneNode(true);

      node.removeAttribute('data-ms-template');
      node.setAttribute('data-ms-group', '');

      var bodyId = self.uid + '-grp-' + i;

      g.node = node;
      g.toggle = $(node, '[data-ms-group-toggle]');
      g.icon = $(node, '[data-ms-group-icon]');
      g.count = $(node, '[data-ms-group-count]');
      g.body = $(node, '[data-ms-group-body]');

      setText(
        [$(node, '[data-ms-group-name]')],
        g.name
      );

      g.body.id = bodyId;
      g.body.setAttribute('aria-label', g.name);
      g.toggle.setAttribute('aria-controls', bodyId);

      g.options.forEach(function (opt) {
        g.body.appendChild(opt.node);
      });

      g.toggle.addEventListener(
        'mousedown',
        function (e) {
          e.preventDefault();
        }
      );

      g.toggle.addEventListener('click', function () {
        g.userOpen = !self.isGroupOpen(g);

        self.setGroupOpen(g, g.userOpen);
        self.el.input.focus();
      });

      self.el.list.appendChild(node);
    });

    originals.forEach(function (n) {
      n.hidden = true;
    });

    toggleClass(this.el.list, 'is--grouped', true);

    this.groups = groups;
  };

  Multiselect.prototype.isGroupOpen = function (g) {
    return g.body.classList.contains('is--open');
  };

  Multiselect.prototype.setGroupOpen = function (g, on) {
    toggleClass(g.body, 'is--open', on);
    toggleClass(g.icon, 'is--open', on);

    g.toggle.setAttribute(
      'aria-expanded',
      on ? 'true' : 'false'
    );
  };

  /* ========================================
     ACCESSIBILITY
  ======================================== */

  Multiselect.prototype.wireA11y = function () {
    var e = this.el;

    var labelId = this.uid + '-label';
    var listId = this.uid + '-list';
    var errId = this.uid + '-err';

    if (e.label) {
      e.label.id = labelId;

      e.label.setAttribute(
        'for',
        this.uid + '-input'
      );
    }

    e.input.id = this.uid + '-input';
    e.list.id = listId;

    e.list.setAttribute(
      'aria-labelledby',
      labelId
    );

    e.input.setAttribute('aria-controls', listId);
    e.input.setAttribute('aria-expanded', 'false');

    if (this.required) {
      e.input.setAttribute('aria-required', 'true');
    }

    if (e.error) {
      e.error.id = errId;
    }

    if (e.toggle) {
      e.toggle.setAttribute('aria-controls', listId);
      e.toggle.setAttribute('aria-expanded', 'false');
      e.toggle.tabIndex = -1;
    }
  };

  /* ========================================
     EVENTS
  ======================================== */

  Multiselect.prototype.bind = function () {
    var self = this;
    var e = this.el;

    e.input.addEventListener('focus', function () {
      self.open();
    });

    e.input.addEventListener('click', function () {
      self.open();
    });

    e.input.addEventListener('input', function () {
      self.query = e.input.value;
      self.activeIndex = -1;

      self.open();
      self.render();
    });

    e.input.addEventListener('keydown', function (ev) {
      self.onKey(ev);
    });

    if (e.toggle) {
      e.toggle.addEventListener(
        'mousedown',
        function (ev) {
          ev.preventDefault();
        }
      );

      e.toggle.addEventListener('click', function () {
        self.isOpen
          ? self.close()
          : self.open();

        e.input.focus();
      });
    }

    this.options.forEach(function (opt) {
      opt.node.addEventListener(
        'mousedown',
        function (ev) {
          ev.preventDefault();
        }
      );

      opt.node.addEventListener('click', function () {
        self.toggleValue(opt.value);
      });
    });

    if (e.propose) {
      e.propose.addEventListener(
        'mousedown',
        function (ev) {
          ev.preventDefault();
        }
      );

      e.propose.addEventListener('click', function () {
        self.propose(self.query);
      });
    }

    if (e.chips) {
      e.chips.addEventListener('click', function (ev) {
        var btn = ev.target.closest(
          '[data-ms-chip-remove]'
        );

        if (btn) {
          self.toggleValue(
            btn.getAttribute('data-ms-value'),
            false
          );

          e.input.focus();
        }
      });
    }

    if (e.proposalList) {
      e.proposalList.addEventListener(
        'click',
        function (ev) {
          var btn = ev.target.closest(
            '[data-ms-proposal-remove]'
          );

          if (btn) {
            self.removeProposal(
              btn.getAttribute('data-ms-value')
            );

            e.input.focus();
          }
        }
      );
    }
  };

  /* ========================================
     KEYBOARD NAVIGATION
  ======================================== */

  Multiselect.prototype.visibleOptions = function () {
    return this.options.filter(function (o) {
      return !o.node.classList.contains('is--hidden') &&
        (
          !o.groupRef ||
          o.groupRef.body.classList.contains('is--open')
        );
    });
  };

  Multiselect.prototype.onKey = function (ev) {
    var vis;
    var opt;

    switch (ev.key) {
      case 'ArrowDown':
      case 'ArrowUp':

        ev.preventDefault();

        if (!this.isOpen) {
          this.open();
        }

        vis = this.visibleOptions();

        if (!vis.length && this.grouped) {
          var first = this.groups.filter(function (g) {
            return !g.node.classList.contains('is--hidden');
          })[0];

          if (first) {
            first.userOpen = true;

            this.setGroupOpen(first, true);

            vis = this.visibleOptions();
          }
        }

        if (!vis.length) return;

        var cur = vis.indexOf(
          this.options[this.activeIndex]
        );

        cur = ev.key === 'ArrowDown'
          ? (cur + 1) % vis.length
          : (
              cur <= 0
                ? vis.length - 1
                : cur - 1
            );

        this.setActive(
          this.options.indexOf(vis[cur])
        );

        break;

      case 'Enter':

        ev.preventDefault();

        if (!this.isOpen) {
          this.open();
          return;
        }

        opt = this.options[this.activeIndex];

        if (
          opt &&
          !opt.node.classList.contains('is--hidden')
        ) {
          this.toggleValue(opt.value);
        } else {
          this.propose(this.query);
        }

        break;

      case 'Escape':

        if (this.isOpen) {
          ev.preventDefault();
          this.close();
        } else if (this.query) {
          this.el.input.value = '';
          this.query = '';

          this.render();
        }

        break;

      case 'Backspace':

        if (
          !this.el.input.value &&
          this.selected.length
        ) {
          this.toggleValue(
            this.selected[this.selected.length - 1],
            false
          );
        }

        break;

      case 'Tab':

        this.close();

        break;
    }
  };

  Multiselect.prototype.setActive = function (index) {
    var prev = this.options[this.activeIndex];

    if (prev) {
      prev.node.classList.remove('is--active');
    }

    this.activeIndex = index;

    var opt = this.options[index];

    if (opt) {
      opt.node.classList.add('is--active');

      this.el.input.setAttribute(
        'aria-activedescendant',
        opt.node.id
      );

      if (opt.node.scrollIntoView) {
        opt.node.scrollIntoView({
          block: 'nearest'
        });
      }
    } else {
      this.el.input.removeAttribute(
        'aria-activedescendant'
      );
    }
  };

  /* ========================================
     OPEN / CLOSE
  ======================================== */

  Multiselect.prototype.open = function () {
    if (this.isOpen) return;

    instances.forEach(function (i) {
      if (i !== this && i.isOpen) {
        i.close();
      }
    }, this);

    this.isOpen = true;

    this.syncOpen();
  };

  Multiselect.prototype.close = function () {
    if (!this.isOpen) return;

    this.isOpen = false;

    this.setActive(-1);
    this.syncOpen();
  };

  Multiselect.prototype.syncOpen = function () {
    var on = this.isOpen;
    var e = this.el;

    toggleClass(e.dropdown, 'is--open', on);
    toggleClass(e.wrap, 'is--open', on);
    toggleClass(e.chevron, 'is--open', on);

    e.input.setAttribute(
      'aria-expanded',
      on ? 'true' : 'false'
    );

    if (e.toggle) {
      e.toggle.setAttribute(
        'aria-expanded',
        on ? 'true' : 'false'
      );

      e.toggle.setAttribute(
        'aria-label',
        on ? 'Liste schließen' : 'Liste öffnen'
      );
    }
  };

  /* ========================================
     SELECTION AND PROPOSALS
  ======================================== */

  Multiselect.prototype.canPropose = function () {
    var q = norm(this.query);

    if (!q || !this.el.propose) return false;

    var exists = this.options.some(function (o) {
      return o.key === q;
    });

    var already = this.proposed.some(function (p) {
      return norm(p) === q;
    });

    return !exists && !already;
  };

  Multiselect.prototype.toggleValue = function (
    value,
    force
  ) {
    var idx = this.selected.indexOf(value);

    var on = typeof force === 'boolean'
      ? force
      : idx === -1;

    if (
      on &&
      idx === -1 &&
      this.byValue[value]
    ) {
      this.selected.push(value);
    }

    if (!on && idx !== -1) {
      this.selected.splice(idx, 1);
    }

    this.render();
    this.emit();
  };

  Multiselect.prototype.findOption = function (v) {
    if (typeof v !== 'string' || !v.trim()) {
      return null;
    }

    if (this.byValue[v]) {
      return this.byValue[v];
    }

    var k = norm(v);

    return this.options.filter(function (o) {
      return o.key === k || o.value === k;
    })[0] || null;
  };

  Multiselect.prototype.propose = function (raw) {
    var name = (raw || '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!name) return;

    var existing = this.findOption(name);

    if (existing) {
      if (
        this.selected.indexOf(existing.value) === -1
      ) {
        this.selected.push(existing.value);
      }
    } else if (this.canPropose()) {
      this.proposed.push(name);
    } else {
      return;
    }

    this.el.input.value = '';
    this.query = '';

    this.render();
    this.emit();
  };

  Multiselect.prototype.removeProposal = function (name) {
    this.proposed = this.proposed.filter(function (p) {
      return p !== name;
    });

    this.render();
    this.emit();
  };

  /* ========================================
     RENDER
  ======================================== */

  Multiselect.prototype.render = function (silent) {
    var self = this;
    var e = this.el;
    var q = norm(this.query);
    var visibleCount = 0;

    // Options

    this.options.forEach(function (o) {
      var match = !q || o.key.indexOf(q) !== -1;

      var sel =
        self.selected.indexOf(o.value) !== -1;

      toggleClass(o.node, 'is--hidden', !match);
      toggleClass(o.node, 'is--selected', sel);
      toggleClass(o.box, 'is--checked', sel);

      o.node.setAttribute(
        'aria-selected',
        sel ? 'true' : 'false'
      );

      if (match) visibleCount++;
    });

    // Groups

    if (this.grouped) {
      this.groups.forEach(function (g) {
        var vis = 0;
        var sel = 0;

        g.options.forEach(function (o) {
          if (!o.node.classList.contains('is--hidden')) {
            vis++;
          }

          if (self.selected.indexOf(o.value) !== -1) {
            sel++;
          }
        });

        toggleClass(g.node, 'is--hidden', vis === 0);

        self.setGroupOpen(
          g,
          q ? vis > 0 : g.userOpen
        );

        if (g.count) {
          g.count.textContent = sel;

          toggleClass(
            g.count,
            'is--hidden',
            sel === 0
          );
        }
      });
    }

    // Search empty state and propose row

    setText(e.queries, this.query.trim());

    toggleClass(
      e.empty,
      'is--visible',
      !!q && visibleCount === 0
    );

    toggleClass(
      e.propose,
      'is--visible',
      this.canPropose()
    );

    // Selected chips

    if (e.chips && e.tplChip) {
      e.chips.innerHTML = '';

      this.selected.forEach(function (v) {
        var opt = self.byValue[v];

        if (!opt) return;

        var chip = e.tplChip.cloneNode(true);

        chip.removeAttribute('data-ms-template');

        setText(
          [$(chip, '[data-ms-chip-label]')],
          opt.label
        );

        var btn = $(chip, '[data-ms-chip-remove]');

        btn.setAttribute('data-ms-value', v);

        btn.setAttribute(
          'aria-label',
          '„' + opt.label + '“ entfernen'
        );

        e.chips.appendChild(chip);
      });

      toggleClass(
        e.chips,
        'is--empty',
        this.selected.length === 0
      );
    }

    // Proposals

    if (e.proposalList && e.tplProposal) {
      e.proposalList.innerHTML = '';

      this.proposed.forEach(function (p) {
        var item = e.tplProposal.cloneNode(true);

        item.removeAttribute('data-ms-template');

        setText(
          [$(item, '[data-ms-proposal-label]')],
          p
        );

        var btn = $(item, '[data-ms-proposal-remove]');

        btn.setAttribute('data-ms-value', p);

        btn.setAttribute(
          'aria-label',
          'Vorschlag „' + p + '“ entfernen'
        );

        e.proposalList.appendChild(item);
      });
    }

    toggleClass(
      e.proposals,
      'is--visible',
      this.proposed.length > 0
    );

    /* ======================================
       UPDATED: COUNT LINE
       Hide empty counter for:
       - Fachrichtungen
       - Spezialisierungen
       - Themen

       Sprachen remains unchanged.
    ====================================== */

    if (e.count) {
      var n = this.selected.length;
      var m = this.proposed.length;
      var parts = [];

      if (n) {
        parts.push(n + ' ausgewählt');
      }

      if (m) {
        parts.push(
          m + (
            m === 1
              ? ' Vorschlag'
              : ' Vorschläge'
          )
        );
      }

      e.count.textContent = parts.length
        ? parts.join(' · ')
        : 'Noch keine Auswahl';

      if ([
        'fachrichtungen',
        'spezialisierungen',
        'themen'
      ].includes(this.name)) {
        e.count.style.display = parts.length
          ? ''
          : 'none';
      }
    }

    // Hidden fields for Outseta / Make

    if (e.valueField) {
      e.valueField.value = JSON.stringify(
        this.getNames()
      );
    }

    if (e.proposedField) {
      e.proposedField.value = JSON.stringify(
        this.proposed
      );
    }

    if (this.validated) {
      this.validate();
    }

    if (
      !silent &&
      this.activeIndex !== -1 &&
      this.options[this.activeIndex].node
        .classList.contains('is--hidden')
    ) {
      this.setActive(-1);
    }
  };

  /* ========================================
     VALIDATION
  ======================================== */

  Multiselect.prototype.validate = function () {
    this.validated = true;

    var ok =
      !this.required ||
      (
        this.selected.length +
        this.proposed.length
      ) > 0;

    toggleClass(
      this.el.error,
      'is--visible',
      !ok
    );

    toggleClass(
      this.el.wrap,
      'is--error',
      !ok
    );

    if (ok) {
      this.el.input.removeAttribute('aria-invalid');
      this.el.input.removeAttribute('aria-describedby');
    } else {
      this.el.input.setAttribute(
        'aria-invalid',
        'true'
      );

      if (this.el.error) {
        this.el.input.setAttribute(
          'aria-describedby',
          this.el.error.id
        );
      }
    }

    return ok;
  };

  /* ========================================
     GET VALUES
  ======================================== */

  Multiselect.prototype.getNames = function () {
    var self = this;

    return this.selected.map(function (v) {
      return self.byValue[v].label;
    });
  };

  Multiselect.prototype.getValue = function () {
    return {
      name: this.name,
      selected: this.selected.slice(),
      selectedNames: this.getNames(),
      proposed: this.proposed.slice(),
      unavailable: this.unavailable.slice(),
      suggestedProperty: this.suggestedProperty
    };
  };

  Multiselect.prototype.toOutseta = function () {
    return {
      names: this.getNames(),
      suggestedProperty: this.suggestedProperty,
      suggested: this.proposed.slice()
    };
  };

  /* ========================================
     RESTORE VALUES
  ======================================== */

  function toList(v) {
    if (Array.isArray(v)) {
      return v;
    }

    if (typeof v === 'string' && v.trim()) {
      try {
        var parsed = JSON.parse(v);

        if (Array.isArray(parsed)) {
          return parsed;
        }
      } catch (e) {
        /* Plain string */
      }

      return [v];
    }

    return [];
  }

  Multiselect.prototype.setValue = function (
    value,
    silent
  ) {
    var self = this;
    var seen = {};

    value = value || {};

    this.selected = [];
    this.unavailable = [];
    this.proposed = [];

    toList(value.selected).forEach(function (v) {
      var opt = self.findOption(v);

      if (opt) {
        if (self.selected.indexOf(opt.value) === -1) {
          self.selected.push(opt.value);
        }
      } else if (
        typeof v === 'string' &&
        v.trim() &&
        self.unavailable.indexOf(v) === -1
      ) {
        self.unavailable.push(v);
      }
    });

    toList(value.proposed).forEach(function (p) {
      if (typeof p !== 'string') return;

      var name = p.replace(/\s+/g, ' ').trim();
      var k = norm(name);

      if (!name || seen[k]) return;

      seen[k] = true;

      var opt = self.findOption(name);

      if (opt) {
        if (self.selected.indexOf(opt.value) === -1) {
          self.selected.push(opt.value);
        }
      } else {
        self.proposed.push(name);
      }
    });

    if (this.unavailable.length && window.console) {
      console.info(
        '[TFMultiselect] ' +
        this.name +
        ': not available anymore:',
        this.unavailable
      );
    }

    this.render(silent);

    if (!silent) {
      this.emit();
    }
  };

  /* ========================================
     CLEAR
  ======================================== */

  Multiselect.prototype.clear = function () {
    this.el.input.value = '';
    this.query = '';
    this.validated = false;

    this.setValue({
      selected: [],
      proposed: []
    });

    toggleClass(
      this.el.error,
      'is--visible',
      false
    );

    toggleClass(
      this.el.wrap,
      'is--error',
      false
    );
  };

  /* ========================================
     CUSTOM EVENT
  ======================================== */

  Multiselect.prototype.emit = function () {
    var detail = this.getValue();

    this.root.dispatchEvent(
      new CustomEvent('ms:change', {
        bubbles: true,
        detail: detail
      })
    );
  };

  /* ========================================
     GLOBAL LISTENERS
  ======================================== */

  document.addEventListener(
    'pointerdown',
    function (ev) {
      instances.forEach(function (i) {
        if (
          i.isOpen &&
          !i.root.contains(ev.target)
        ) {
          i.close();
        }
      });
    }
  );

  document.addEventListener(
    'focusin',
    function (ev) {
      instances.forEach(function (i) {
        if (
          i.isOpen &&
          !i.root.contains(ev.target)
        ) {
          i.close();
        }
      });
    }
  );

  /* ========================================
     INITIALIZATION
  ======================================== */

  function init(scope) {
    $$(scope || document, '[data-ms-component]')
      .forEach(function (root) {
        if (
          root.__ms ||
          root.closest('[data-ms-templates]')
        ) {
          return;
        }

        if (
          !$(root, '[data-ms-input]') ||
          !$(root, '[data-ms-list]')
        ) {
          return;
        }

        instances.push(new Multiselect(root));
      });

    return instances;
  }

  function get(key) {
    if (!key) return null;

    if (key.nodeType) {
      var r = key.closest('[data-ms-component]');

      return r
        ? r.__ms || null
        : null;
    }

    for (var i = 0; i < instances.length; i++) {
      if (instances[i].name === key) {
        return instances[i];
      }
    }

    return null;
  }

  /* ========================================
     PUBLIC API
  ======================================== */

  window.TFMultiselect = {
    init: init,

    get: get,

    all: function () {
      return instances.slice();
    },

    validateAll: function (scope) {
      return instances
        .filter(function (i) {
          return !scope || scope.contains(i.root);
        })
        .map(function (i) {
          return i.validate();
        })
        .every(Boolean);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      function () {
        init();
      }
    );
  } else {
    init();
  }

})();

