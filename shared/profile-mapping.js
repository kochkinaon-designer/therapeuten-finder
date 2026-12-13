/* ==========================================
   TF — Shared Profile Mapping v1.0.0
=========================================== */

(function () {
  'use strict';

  if (window.TFProfileMapping) return;

  // 01. Text fields

  const textFields = Object.freeze({
    akademischer_titel: 'Title',
    vorname: 'FirstName',
    nachname: 'LastName',
    telefon: 'PhoneMobile',

    praxisname: 'Praxisname',
    strasse: 'PracticeStreet',
    plz: 'PracticePostalCode',
    ort: 'PracticeCity',
    land: 'PracticeCountry',
    oeffentliche_telefonnummer: 'PublicPhone',
    oeffentliche_email: 'PublicEmail',
    website: 'Website',
    ueber_praxis: 'AboutPractice',

    approbation: 'ZulassungApprobation',

    quali1_name: 'Education1Title',
    quali1_jahr: 'Education1Year',
    quali1_info: 'Education1Description',

    quali2_name: 'Education2Title',
    quali2_jahr: 'Education2Year',
    quali2_info: 'Education2Description',

    quali3_name: 'Education3Title',
    quali3_jahr: 'Education3Year',
    quali3_info: 'Education3Description',

    kurzbeschreibung: 'BioShort',
    ueber_mich: 'BioFull',

    quelle: 'ReferralSource'
  });

  // 02. Number fields

  const numberFields = Object.freeze({
    taetig_seit: 'SeitWannTatig'
  });

  // 03. Checkbox groups

  const arrayFields = Object.freeze({
    beratungsform: 'ConsultationType',
    krankenversicherung: 'InsuranceType',
    patientengruppen: 'AgeGroups'
  });

  // 04. Multiselect fields

  const multiselectFields = Object.freeze({
    fachrichtungen: Object.freeze({
      selected: 'Fachrichtungen',
      suggested: 'SuggestedFachrichtungen'
    }),

    spezialisierungen: Object.freeze({
      selected: 'Spezialisierungen',
      suggested: 'SuggestedSpezialisierungen'
    }),

    themen: Object.freeze({
      selected: 'Themen',
      suggested: 'SuggestedThemen'
    }),

    sprachen: Object.freeze({
      selected: 'Sprachen',
      suggested: 'SuggestedSprachen'
    })
  });

  // 05. Academy fields

  const academyFields = Object.freeze({
    training: 'AcademyTraining',
    courses: 'ClaimedAcademyCourses',
    years: 'ClaimedAcademyCourseYears'
  });

  // 06. Normalization

  function text(value) {
    return value == null ? '' : String(value).trim();
  }

  function number(value) {
    if (text(value) === '') return null;

    const result = Number(value);

    if (!Number.isFinite(result)) {
      throw new Error('Invalid numeric value');
    }

    return result;
  }

  function array(value) {
    if (value == null || value === '') return [];

    let result = value;

    if (typeof value === 'string') {
      result = JSON.parse(value);
    }

    if (!Array.isArray(result)) {
      throw new Error('Invalid array value');
    }

    return result.map(text);
  }

  function boolean(value) {
    if (value == null || value === '') return null;

    const normalized = text(value).toLowerCase();

    if (['true', 'ja', '1'].includes(normalized)) {
      return true;
    }

    if (['false', 'nein', '0'].includes(normalized)) {
      return false;
    }

    throw new Error('Invalid boolean value');
  }

  // 07. Shared API

  window.TFProfileMapping = Object.freeze({
    version: '1.0.0',

    textFields,
    numberFields,
    arrayFields,
    multiselectFields,
    academyFields,

    normalize: Object.freeze({
      text,
      number,
      array,
      boolean
    })
  });

})();
