
/* ==========================================
   TF — Shared Outseta Service v1.0.0
=========================================== */

(function () {
  'use strict';

  if (window.TFOutsetaService) return;

  const mapping = window.TFProfileMapping;

  if (!mapping) {
    throw new Error('[TF Service] Profile mapping missing');
  }

  // 01. Editable properties

  const types = Object.create(null);

  for (const property of Object.values(mapping.textFields)) {
    types[property] = mapping.normalize.text;
  }

  for (const property of Object.values(mapping.numberFields)) {
    types[property] = mapping.normalize.number;
  }

  for (const property of Object.values(mapping.arrayFields)) {
    types[property] = mapping.normalize.array;
  }

  for (const field of Object.values(mapping.multiselectFields)) {
    types[field.selected] = mapping.normalize.array;
    types[field.suggested] = mapping.normalize.array;
  }

  types[mapping.academyFields.training] =
    mapping.normalize.boolean;

  Object.freeze(types);

  // 02. Internal state

  let user = null;
  let baseline = null;
  let queue = Promise.resolve();

  // 03. Authenticated session

  async function session() {
    const auth = window.TFAuth;

    if (!auth) {
      throw new Error('[TF Service] Auth service missing');
    }

    const currentUser = await auth.ready;

    if (
      !currentUser?.Uid ||
      auth.getState() !== 'ready'
    ) {
      throw new Error('[TF Service] Session unavailable');
    }

    if (user && user.Uid !== currentUser.Uid) {
      throw new Error('[TF Service] Session changed');
    }

    if (!user) {
      user = currentUser;
      baseline = Object.create(null);

      for (const property of Object.keys(types)) {
        baseline[property] = types[property](user[property]);
      }
    }

    return user;
  }

  // 04. Clone data

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  // 05. Load profile

  async function load() {
    await session();

    return {
      ...clone(baseline),

      Uid: user.Uid,
      Email: user.Email,
      ApplicationStatus: user.ApplicationStatus,

      ProfileImageS3Url: user.ProfileImageS3Url,

      AcademyVerified: user.AcademyVerified,
      AcademyCourses: user.AcademyCourses,
      ClaimedAcademyCourses: user.ClaimedAcademyCourses,
      ClaimedAcademyCourseYears: user.ClaimedAcademyCourseYears,

      ModerationFeedback: user.ModerationFeedback,
      ApplicationSubmittedAt: user.ApplicationSubmittedAt,
      ProfileReviewedAt: user.ProfileReviewedAt,
      ChangesSubmittedAt: user.ChangesSubmittedAt,
      TermsAccepted: user.TermsAccepted
    };
  }

  // 06. Compare values

  function isEqual(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  // 07. Build partial update

  function buildPatch(values) {
    const patch = {};

    for (const [property, value] of Object.entries(values)) {

      if (!Object.hasOwn(types, property)) {
        throw new Error(
          '[TF Service] Unsupported property: ' + property
        );
      }

      if (value === undefined) continue;

      const next = types[property](value);
      const previous = baseline[property];

      if (!isEqual(next, previous)) {
        patch[property] = next;
      }
    }

    return patch;
  }

  // 08. Save profile changes

  function save(values) {
    if (
      !values ||
      typeof values !== 'object' ||
      Array.isArray(values)
    ) {
      return Promise.reject(
        new Error('[TF Service] Invalid profile data')
      );
    }

    const input = clone(values);

    const task = queue.then(async function () {
      await session();

      const patch = buildPatch(input);
      const changed = Object.keys(patch);

      // Skip unnecessary requests

      if (!changed.length) {
        return {
          success: true,
          changed: [],
          skipped: true
        };
      }

      if (typeof user.update !== 'function') {
        throw new Error('[TF Service] Update unavailable');
      }

      // Update only changed properties

      await user.update(patch);

      // Update baseline only after successful save

      for (const property of changed) {
        baseline[property] = clone(patch[property]);
      }

      return {
        success: true,
        changed,
        skipped: false
      };
    });

    // Keep queue available after failed requests

    queue = task.catch(function () {});

    return task;
  }

  // 09. Wait for pending saves

  function flush() {
    return queue;
  }

  // 10. Shared API

  window.TFOutsetaService = Object.freeze({
    version: '1.0.0',
    load,
    save,
    flush
  });

})();
