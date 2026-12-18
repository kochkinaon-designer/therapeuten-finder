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
const courses=n.array(p.ClaimedAcademyCourses),years=n.array(p.ClaimedAcademyCourseYears);let ac=1;for(let i=1;i<=3;i++){d['academy'+i+'_programm']=a===true?(courses[i-1]||''):'';d['academy'+i+'_jahr']=a===true?(years[i-1]||''):'';if(d['academy'+i+'_programm']||d['academy'+i+'_jahr'])ac=i;}d.photo=p.ProfileImageS3Url?{url:p.ProfileImageS3Url,name:'Profilfoto',uploaded:true}:null;let q=1;for(let i=1;i<=3;i++)if(d['quali'+i+'_name']||d['quali'+i+'_jahr']||d['quali'+i+'_info'])q=i;d.repeat={quali:q,academy:ac};loaded=true;return {version:2,data:d};}
function capture(data){initial=JSON.parse(JSON.stringify(data));}
async function save(payload){if(!loaded||!initial)throw Error('Profile not hydrated');const {m,s}=deps(),n=m.normalize,d=payload.data,p={};
for(const [map,normalize] of [[m.textFields,n.text],[m.numberFields,n.number],[m.arrayFields,n.array]])for(const [k,v] of Object.entries(map))if(has(d,k)&&!eq(d[k],initial[k]))p[v]=normalize(d[k]);
if(d.kontakt_konto_email===true&&(!eq(d.kontakt_konto_email,initial.kontakt_konto_email)||!eq(d.oeffentliche_email,initial.oeffentliche_email)))p.PublicEmail=email;
if(!eq(d.academy,initial.academy)){const a=n.boolean(d.academy);if(a!==null)p.AcademyTraining=a;}
const academyKeys=['academy',...Array.from({length:3},(_,i)=>i+1).flatMap(i=>['academy'+i+'_programm','academy'+i+'_jahr'])];if(academyKeys.some(k=>!eq(d[k],initial[k]))){const courses=[],years=[];if(d.academy==='ja')for(let i=1;i<=3;i++){const c=n.text(d['academy'+i+'_programm']),y=n.text(d['academy'+i+'_jahr']);if(c||y){courses.push(c);years.push(y);}}p.ClaimedAcademyCourses=courses;p.ClaimedAcademyCourseYears=years;}
for(const [k,v] of Object.entries(m.multiselectFields)){const x=d.multiselect?.[k];if(!x||eq(x,initial.multiselect?.[k]))continue;const ms=window.TFMultiselect.get(k);if(!ms)throw Error('Missing multiselect '+k);p[v.selected]=[...new Set([...n.array(x.names),...ms.getValue().unavailable])];p[v.suggested]=n.array(x.suggested);}
const result=await s.save(p);if(result.success!==true)throw Error('Save not confirmed');capture(d);return result;}
async function upload(file,photo){const user=await window.Outseta.getUser(),token=await window.Outseta.getAccessToken();if(!user?.Uid||user.Uid!==window.TFAuth.getUser()?.Uid||!token)throw Error('Session unavailable');const info=photo?{MakeFilenameUnique:true,PublicReadable:true}:{EntityType:'Person',EntityUid:user.Uid,DocumentType:'attachment',Name:file.name,PublicReadable:false,MakeFilenameUnique:true};const body=new FormData();body.append('documentInfo',JSON.stringify(info));body.append('file',file);const r=await fetch('https://bio-energetics-gmbh.outseta.com/api/v1/documents',{method:'POST',headers:{Authorization:'Bearer '+token},body});if(!r.ok)throw Error('Upload failed '+r.status);const d=await r.json();if(photo){if(!d.S3Url)throw Error('Missing photo URL');const saved=await deps().s.save({ProfileImageS3Url:d.S3Url});if(saved?.success!==true)throw Error('Photo save not confirmed');}else if(!d.Uid||d.PublicReadable!==false)throw Error('Attachment not confirmed');return d;}
// The webhook URL is public configuration, never an Outseta administrative key.
function submitUrl(){
  const raw=window.TFApplicationConfig?.submitUrl;
  if(typeof raw!=='string'||!raw.trim())return null;
  try{
    const url=new URL(raw.trim());
    if(url.protocol!=='https:'||url.hostname!=='hook.eu1.make.com'||url.port||url.username||url.password||url.search||url.hash||!/^\/[A-Za-z0-9_-]+$/.test(url.pathname))return null;
    return url.href;
  }catch(e){return null;}
}
function submissionError(code,status){
  const error=new Error(code);
  error.code=code;error.status=status||0;
  return error;
}
function deadline(promise,ms){
  let timer;
  return Promise.race([Promise.resolve(promise),new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(submissionError('unauthorized')),ms);})]).finally(()=>clearTimeout(timer));
}
async function submit(payload){
  const url=submitUrl();
  if(!url)throw submissionError('not_configured');
  if(payload?.legal?.agbAccepted!==true)throw submissionError('terms_required');
  if(navigator.onLine===false)throw submissionError('offline');
  const auth=window.TFAuth;
  const current=await deadline(auth.ready,10000);
  if(!current?.Uid||auth.getState()!=='ready')throw submissionError('unauthorized',401);
  const user=await deadline(window.Outseta.getUser(),10000);
  const token=await deadline(window.Outseta.getAccessToken(),10000);
  if(!user?.Uid||user.Uid!==current.Uid||!token)throw submissionError('unauthorized',401);
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),45000);
  try{
    const response=await fetch(url,{
      method:'POST',
      headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
      credentials:'omit',
      redirect:'error',
      signal:controller.signal,
      body:JSON.stringify({action:'submit_application',termsAccepted:true,requestId:crypto.randomUUID()})
    });
    let result=null;
    try{result=await response.json();}catch(e){}
    if(!response.ok)throw submissionError('http_error',response.status);
    if(result?.success!==true||result.authenticated!==true||result.submitted!==true||result.application_status!=='Submitted'||result.redirect!=='/dashboard'){
      throw submissionError('not_confirmed',response.status);
    }
    return result;
  }catch(error){
    if(error.code)throw error;
    throw submissionError(navigator.onLine===false?'offline':'not_confirmed');
  }finally{clearTimeout(timer);}
}
window.TFApplicationAdapter=Object.freeze({version:'1.4.0',local:false,load,capture,save,uploadPhoto:f=>upload(f,true),removePhoto:async()=>{const r=await deps().s.save({ProfileImageS3Url:''});if(r?.success!==true)throw Error('Photo removal not confirmed');return r;},uploadDocument:f=>upload(f,false),canSubmit:()=>!!submitUrl(),submit});
})();
/*
* TF Application v2.3.0 – multistep controller for /application.
* Markup contract: data-app-* attributes (see README in the Webflow component description).
* Storage goes through window.TFApplicationAdapter (load/save/submit[/uploadPhoto/uploadDocument]).
* Outseta adapter required; verified Make submission with a configured webhook.
*/
(function () {
'use strict';
if (window.TFApplication) return;
var STEPS = 6;
var AUTOSAVE_MS = 3000;
function $(r, s) { return r.querySelector(s); }
function $$(r, s) { return Array.prototype.slice.call(r.querySelectorAll(s)); }
function cls(el, c, on) { if (el) el.classList.toggle(c, !!on); }
function txt(el, v) { if (el) el.textContent = v; }
function trim(v) { return (v == null ? '' : String(v)).trim(); }
var VALIDATORS = {
email: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); },
url: function (v) { return /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(v); },
phone: function (v) { return /^[+()\d\s\/-]{6,}$/.test(v) && (v.match(/\d/g) || []).length >= 6; },
plz: function (v) { return /^[0-9A-Za-z -]{4,8}$/.test(v); },
year: function (v) { var y = parseInt(v, 10); return /^\d{4}$/.test(v) && y >= 1950 && y <= new Date().getFullYear(); }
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
saved: 'Entwurf gespeichert',            // only after a confirmed server save (adapter without .local)
savedLocal: 'Entwurf lokal gespeichert', // browser-only draft (local adapter)
saving: 'Entwurf wird gespeichert …',
dirty: 'Änderungen noch nicht gespeichert',
error: 'Speichern fehlgeschlagen. Bitte versuche es erneut.',
offline: 'Keine Internetverbindung. Änderungen noch nicht gespeichert.',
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
this.photo = null; this.photoBusy = false;
this.docs = [];
this.saveTimer = null;
this.dirty = false; this.loaded = false; this.revision = 0; this.savedRevision = 0; this.pending = null; this.navigating = false;
this.submitting = false; this.submitted = false; this.submissionUnconfirmed = false;
this.steps = {};
for (var i = 1; i <= STEPS; i++) this.steps[i] = $(form, '[data-app-step="' + i + '"]');
}
App.prototype.fields = function () { return $$(this.form, 'input[name],select[name],textarea[name]').filter(function (el) { return !el.closest('[data-ms-component]') && el.type !== 'file'; }); };
App.prototype.collect = function () {
var data = {};
this.fields().forEach(function (el) {
if (el.type === 'checkbox') {
if (el.hasAttribute('data-app-single')) { data[el.name] = el.checked; return; }
data[el.name] = data[el.name] || [];
if (el.checked) data[el.name].push(el.value);
} else if (el.type === 'radio') {
if (el.checked) data[el.name] = el.value; else if (!(el.name in data)) data[el.name] = '';
} else { data[el.name] = trim(el.value); }
});
data.multiselect = {};
if (window.TFMultiselect) window.TFMultiselect.all().forEach(function (ms) {
if (!this.form.contains(ms.root)) return;
data.multiselect[ms.name] = { names: ms.getNames(), slugs: ms.getValue().selected, suggested: ms.getValue().proposed, suggestedProperty: ms.suggestedProperty };
}, this);
data.repeat = { quali: this.repeatCount('quali'), academy: this.repeatCount('academy') };
data.photo = this.photo ? { name: this.photo.name, uploaded: !!this.photo.uploaded } : null;
data.documents = this.docs.map(function (d) { return { name: d.name, status: d.status }; });
return data;
};
App.prototype.apply = function (data) {
if (!data) return;
var self = this;
if (data.repeat) { this.setRepeat('quali', data.repeat.quali || 1); this.setRepeat('academy', data.repeat.academy || 1); }
this.fields().forEach(function (el) {
if (!(el.name in data)) return;
var v = data[el.name];
if (el.type === 'checkbox') el.checked = el.hasAttribute('data-app-single') ? !!v : (Array.isArray(v) && v.indexOf(el.value) !== -1);
else if (el.type === 'radio') el.checked = el.value === v;
else if (!el.readOnly || el.name === "email" || el.name === "oeffentliche_email") el.value = v == null ? '' : v;
});
if (data.multiselect && window.TFMultiselect) Object.keys(data.multiselect).forEach(function (n) {
var ms = window.TFMultiselect.get(n), v = data.multiselect[n];
if (ms && v) ms.setValue({ selected: v.names && v.names.length ? v.names : v.slugs, proposed: v.suggested }, true);
});
this.syncConditional();
this.syncAccountEmail();
$$(this.form, '[data-app-counter]').forEach(function (t) { self.updateCounter(t); });
};
App.prototype.syncAccountEmail = function () {
var cb = $(this.form, '[data-app-use-account-email]'), pub = $(this.form, '[name="oeffentliche_email"]'), acc = $(this.form, '[name="email"]');
if (!cb || !pub) return;
if (cb.checked) { if (acc && acc.value) pub.value = acc.value; pub.readOnly = true; }
else pub.readOnly = false;
cls(pub, 'is--readonly', cb.checked);
};
App.prototype.wrapOf = function (el) { return el.closest('[data-app-field-wrap]') || el.parentNode; };
App.prototype.errorFor = function (key) { return $(this.form, '[data-app-error="' + key + '"]'); };
App.prototype.setError = function (key, input, msg) {
var err = this.errorFor(key);
if (err) { txt(err, msg || ''); cls(err, 'is--visible', !!msg); if (!err.id) err.id = 'app-err-' + key; }
(Array.isArray(input) ? input : [input]).forEach(function (i) {
if (!i) return;
cls(i, 'is--error', !!msg && /INPUT|SELECT|TEXTAREA/.test(i.tagName) && i.type !== 'checkbox' && i.type !== 'radio');
if (msg) { i.setAttribute('aria-invalid', 'true'); if (err) i.setAttribute('aria-describedby', [i.getAttribute('data-app-hint-id'), err.id].filter(Boolean).join(' ')); }
else { i.removeAttribute('aria-invalid'); var h = i.getAttribute('data-app-hint-id'); if (h) i.setAttribute('aria-describedby', h); else i.removeAttribute('aria-describedby'); }
});
};
App.prototype.isActive = function (el) {
for (var node=el; node && node!==this.form; node=node.parentElement) { if (node.hasAttribute('data-app-inactive') || (node.hidden && !node.hasAttribute('data-app-step'))) return false; } return true;
};
App.prototype.validateStep = function (n, show) {
var self = this, step = this.steps[n], errors = [];
if (!step) return errors;
function report(key, el, msg) { errors.push({ key: key, el: el, msg: msg, step: n }); if (show) self.setError(key, el, msg); }
$$(step, 'input[name],select[name],textarea[name]').forEach(function (el) {
if (el.closest('[data-ms-component]') || el.type === 'checkbox' || el.type === 'radio' || el.type === 'file' || el.type === 'hidden') return;
if ((el.disabled && !/^academy[1-3]_(programm|jahr)$/.test(el.name)) || !self.isActive(el) || el.hasAttribute('data-app-any')) return;
var v = trim(el.value), key = el.name, rule = el.getAttribute('data-app-validate');
var req = (n===4 && (/^(taetig_seit|quali1_name|quali1_jahr)$/.test(key)||(/^quali[23]_(name|jahr)$/.test(key)&&self.cardStarted(el))||(/^academy[1-3]_(programm|jahr)$/.test(key)&&$(self.form,'[name=academy]:checked')?.value==='ja'))) || (n === 4 && /^academy1_(programm|jahr)$/.test(el.name) && $(self.form, '[name=academy]:checked')?.value === 'ja') || el.hasAttribute('data-app-required') || (el.hasAttribute('data-app-card-required') && self.cardStarted(el));
if (req && !v) return report(key, el, MESSAGES.required);
if(n===4 && /^(taetig_seit|quali[1-3]_jahr|academy[1-3]_jahr)$/.test(key))rule='year';
    if (v && rule && VALIDATORS[rule] && !VALIDATORS[rule](v)) return report(key, el, MESSAGES[rule]);
if (show) self.setError(key, el, '');
});
$$(step, '[data-app-group]').forEach(function (g) {
if (!self.isActive(g)) return;
var key = g.getAttribute('data-app-group'), boxes = $$(g, 'input');
if (g.hasAttribute('data-app-required') && !boxes.some(function (b) { return b.checked; })) report(key, boxes[0], MESSAGES.choice);
else if (show) self.setError(key, boxes[0], '');
});
if(n===4&&!$(step,'[name=academy]:checked'))report('academy',$(step,'[name=academy]'),MESSAGES.choice);
  var any = $$(step, '[data-app-any]');
if (any.length) {
var filled = any.filter(function (el) { return trim(el.value); }), bad = false;
filled.forEach(function (el) {
var rule = el.getAttribute('data-app-validate');
if (rule && VALIDATORS[rule] && !VALIDATORS[rule](trim(el.value))) { bad = true; report(el.name, el, MESSAGES[rule]); }
else if (show) self.setError(el.name, el, '');
});
any.filter(function (el) { return !trim(el.value); }).forEach(function (el) { if (show) self.setError(el.name, el, ''); });
if (!filled.length) report(any[0].getAttribute('data-app-any'), any, MESSAGES.contact);
else if (show && !bad) self.setError(any[0].getAttribute('data-app-any'), any, '');
}
$$(step, '[data-app-confirm]').forEach(function (c) {
if (!c.checked) report(c.name, c, MESSAGES.confirm); else if (show) self.setError(c.name, c, '');
});
if (window.TFMultiselect) window.TFMultiselect.all().forEach(function (ms) {
if (!step.contains(ms.root)) return;
var ok = show ? ms.validate() : (!ms.required || ms.selected.length + ms.proposed.length > 0);
if (!ok) errors.push({ key: ms.name, el: ms.el.input, msg: 'Pflichtfeld', step: n, ms: true });
});
return errors;
};
App.prototype.cardStarted = function (el) {
var card = el.closest('[data-app-repeat]');
if (!card) return true;
return $$(card, 'input,select,textarea').some(function (i) { return i.type !== 'radio' && trim(i.value); });
};
App.prototype.stepState = function (n) {
if (n === this.step) return 'current';
if (!this.visited[n]) return 'upcoming';
return this.validateStep(n, false).length ? 'attention' : 'done';
};
App.prototype.show = function (n, opts) {
opts = opts || {};
n = Math.max(1, Math.min(STEPS, n));
this.visited[this.step] = true;
this.step = n;
this.visited[n] = true;
this.furthest = Math.max(this.furthest, n);
for (var i = 1; i <= STEPS; i++) if (this.steps[i]) this.steps[i].hidden = i !== n;
$$(this.root, '[data-app-info]').forEach(function (b) { b.hidden = b.getAttribute('data-app-info') !== String(n); });
if (n === STEPS) { this.returnToReview = false; this.renderReview(); }
this.renderStepper();
this.renderActions();
this.storeNavigation();
if (!opts.silent) {
var h = $(this.steps[n], '[data-app-step-heading]');
var top = (this.root.querySelector('[data-app-top]') || this.form);
if (top.scrollIntoView) top.scrollIntoView({ behavior: 'smooth', block: 'start' });
if (h) { h.setAttribute('tabindex', '-1'); setTimeout(function () { h.focus({ preventScroll: true }); }, 50); }
}
};
App.prototype.navigate = async function (target, validate) {
if (!this.loaded || this.navigating || this.submitting || this.submitted || this.submissionUnconfirmed) return;
  if(this.photoBusy||this.docs.some(d=>d.status==='uploading')){this.banner('Bitte warte, bis der Upload abgeschlossen ist.');return;}
if (validate) { var errs=this.validateStep(this.step,true); if(errs.length){this.focusFirstError(errs);this.renderStepper();return;} }
this.navigating=true;
try { if(await this.save(true)) { if (!validate || !this.validateStep(this.step,true).length) this.show(target); } }
finally { this.navigating=false; this.updateSubmit(); }
};
App.prototype.next=function(){return this.navigate(this.returnToReview?STEPS:this.step+1,true);};
App.prototype.back=function(){return this.navigate(this.step-1,false);};
App.prototype.goto=function(n){if(n===this.step||n>this.furthest||n<1)return;return this.navigate(n,false);};
App.prototype.focusFirstError = function (errs) {
var first = errs[0];
if (!first || !first.el) return;
var el = Array.isArray(first.el) ? first.el[0] : first.el;
if (!el) return;
if (el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
setTimeout(function () { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }, 50);
};
App.prototype.renderStepper = function () {
var self = this;
for (var i = 1; i <= STEPS; i++) {
var state = this.stepState(i);
var item = $(this.root, '[data-app-stepper-item="' + i + '"]');
if (item) {
var dot = $(item, '[data-app-dot]'), label = $(item, '[data-app-step-label]'), btn = $(item, '[data-app-goto]'), line = $(item, '[data-app-line]');
['is--current', 'is--done', 'is--attention'].forEach(function (c) { cls(dot, c, c === 'is--' + state); });
cls(label, 'is--current', state === 'current');
if (state === 'done') { if (!dot.querySelector('svg')) dot.innerHTML = ICON_STEP_DONE; }
else txt(dot, state === 'attention' ? '!' : String(i));
var locked = i > this.furthest;
cls(btn, 'is--locked', locked);
if (btn) {
btn.disabled = locked;
if (state === 'current') btn.setAttribute('aria-current', 'step'); else btn.removeAttribute('aria-current');
var sr = { current: 'aktueller Schritt', done: 'abgeschlossen', attention: 'Angaben prüfen', upcoming: 'noch offen' }[state];
btn.setAttribute('aria-label', 'Schritt ' + i + ': ' + trim(label ? label.textContent : '') + ' – ' + sr);
}
cls(line, 'is--done', state === 'done');
}
var seg = $(this.root, '[data-app-seg="' + i + '"]');
if (seg) ['is--current', 'is--done', 'is--attention'].forEach(function (c) { cls(seg, c, c === 'is--' + state); });
}
txt($(this.root, '[data-app-step-count]'), 'Schritt ' + this.step + ' von ' + STEPS);
var cur = this.steps[this.step];
txt($(this.root, '[data-app-step-name]'), cur ? cur.getAttribute('data-app-title') || '' : '');
};
App.prototype.renderActions = function () {
var back = $(this.form, '[data-app-action="back"]'), next = $(this.form, '[data-app-action="next"]'), submit = $(this.form, '[data-app-action="submit"]');
if (back) back.hidden = this.step === 1;
if (next) {
next.hidden = this.step === STEPS;
var label = $(next, '[data-app-label]') || next;
txt(label, this.returnToReview ? 'Zur Überprüfung' : 'Weiter');
}
if (submit) { submit.hidden = this.step !== STEPS; this.updateSubmit(); }
};
App.prototype.allErrors = function () {
var all = [];
for (var i = 1; i < STEPS; i++) all = all.concat(this.validateStep(i, false));
return all;
};
App.prototype.updateSubmit = function () {
var submit = $(this.form, '[data-app-action="submit"]');
if (!submit) return;
var agb = $(this.form, '[name="bestaetigung_agb"]');
var ok = !!(agb && agb.checked) && !this.allErrors().length && !this.validateStep(STEPS, false).length;
submit.disabled = !this.loaded || !ok || !this.adapter.canSubmit?.() || this.submitting || this.submitted || this.submissionUnconfirmed || this.navigating || this.photoBusy || this.docs.some(d=>d.status==='uploading');
submit.setAttribute('aria-disabled', submit.disabled ? 'true' : 'false');
submit.style.opacity = submit.disabled ? '0.5' : '';
submit.style.cursor = submit.disabled ? 'not-allowed' : '';
submit.setAttribute('aria-busy', this.submitting ? 'true' : 'false');
var label = $(submit, '[data-app-label]') || submit;
txt(label, this.submitted ? 'Bewerbung eingereicht' : this.submissionUnconfirmed ? 'Bitte Seite neu laden' : this.submitting ? 'Bewerbung wird eingereicht …' : 'Bewerbung einreichen');
};
var SECTION_TITLES = { 1: 'Persönliche Angaben', 2: 'Praxis & Kontakt', 3: 'Fachrichtungen & Schwerpunkte', 4: 'Qualifikationen & Erfahrung', 5: 'Arbeitsweise & Patienten' };
App.prototype.labelFor = function (el) {
var wrap = el.closest('[data-app-field-wrap]'), l = wrap ? $(wrap, 'label,legend,.app_label') : null;
return l ? trim(l.textContent).replace(/\*|\(optional\)/g, '').trim() : el.name;
};
App.prototype.renderReview = function () {
var self = this, data = this.collect(), errs = this.allErrors();
var okBox = $(this.root, '[data-app-review-ok]'), warnBox = $(this.root, '[data-app-review-missing]'), list = $(this.root, '[data-app-missing-list]');
if (okBox) okBox.hidden = !!errs.length;
if (warnBox) warnBox.hidden = !errs.length;
if (list) {
list.innerHTML = '';
var seen = {};
errs.forEach(function (e) {
var k = e.step + ':' + e.key; if (seen[k]) return; seen[k] = true;
var li = document.createElement('li'); li.className = 'app_missing-item';
var span = document.createElement('span');
var name = e.ms ? (window.TFMultiselect.get(e.key).el.label || {}).textContent : (e.key === 'kontakt' ? 'Öffentlicher Kontaktweg' : self.labelFor(e.el));
span.textContent = SECTION_TITLES[e.step] + ': ' + trim(name || e.key).replace(/\*/g, '');
var b = document.createElement('button'); b.type = 'button'; b.className = 'app_add-btn'; b.textContent = 'Zum Schritt ' + e.step;
b.setAttribute('data-app-goto', String(e.step));
li.appendChild(span); li.appendChild(b); list.appendChild(li);
});
}
var total = 0, filled = 0;
this.fields().forEach(function (el) {
var st = el.closest('[data-app-step]'); if (!st || st.getAttribute('data-app-step') === String(STEPS)) return;
if (el.type === 'radio' || el.type === 'hidden' || !self.isActive(el) || el.hasAttribute('data-app-single')) return;
if (el.type === 'checkbox') return;
total++; if (trim(el.value)) filled++;
});
$$(this.form, '[data-app-group]').forEach(function (g) { if (!g.closest('[data-app-step="' + STEPS + '"]')) { total++; if ($$(g, 'input').some(function (i) { return i.checked; })) filled++; } });
if (window.TFMultiselect) window.TFMultiselect.all().forEach(function (ms) { total++; if (ms.selected.length + ms.proposed.length) filled++; });
total++; if (this.photo) filled++;
total++; if (this.docs.some(d=>d.status==='uploaded')) filled++;
var pct = total ? Math.round(filled / total * 100) : 0;
$$(this.root, '[data-app-meter-fill]').forEach(function (f) { f.style.width = pct + '%'; });
$$(this.root, '[data-app-meter-value]').forEach(function (v) { v.textContent = pct + ' %'; });
var meter = $(this.root, '[data-app-meter]'); if (meter) { meter.setAttribute('aria-valuenow', String(pct)); }
for (var s = 1; s < STEPS; s++) this.renderSummary(s, data, errs);
this.updateSubmit();
};
App.prototype.renderSummary = function (s, d, errs) {
var card = $(this.root, '[data-app-sum="' + s + '"]'); if (!card) return;
var dl = $(card, '[data-app-sum-list]'), badge = $(card, '[data-app-sum-badge]'), note = $(card, '[data-app-sum-note]');
var ms = d.multiselect || {}, rows = [], open = [];
function j(a) { return (a || []).filter(Boolean).join(', '); }
function msv(n) { var m = ms[n]; if (!m) return ''; var s = j(m.names); if (m.suggested && m.suggested.length) s += (s ? ' · ' : '') + 'Vorschläge: ' + j(m.suggested); return s; }
if (s === 1) {
rows = [['Name', j([d.akademischer_titel, d.vorname, d.nachname]).replace(/,/g, '')], ['Anrede', d.anrede], ['E-Mail-Adresse', d.email], ['Telefon', d.telefon], ['Profilfoto', this.photo ? 'Ausgewählt' : '']];
if (!d.telefon) open.push('Telefonnummer'); if (!this.photo) open.push('Profilfoto');
} else if (s === 2) {
rows = [['Praxis', d.praxisname], ['Adresse', [d.strasse, [d.plz, d.ort].filter(Boolean).join(' '), d.land].filter(Boolean).join(', ')], ['Öffentlicher Kontakt', [d.oeffentliche_telefonnummer, d.oeffentliche_email, d.website].filter(Boolean).join(' · ')], ['Über die Praxis', d.ueber_praxis]];
if (!d.praxisname) open.push('Praxisname'); if (!d.ueber_praxis) open.push('Über die Praxis');
} else if (s === 3) {
rows = [['Fachrichtungen', msv('fachrichtungen')], ['Spezialisierungen', msv('spezialisierungen')], ['Themen', msv('themen')]];
if (!msv('themen')) open.push('Themen');
} else if (s === 4) {
var q = []; for (var i = 1; i <= 3; i++) if (d['quali' + i + '_name']) q.push(d['quali' + i + '_name'] + (d['quali' + i + '_jahr'] ? ', ' + d['quali' + i + '_jahr'] : ''));
var a = []; if (d.academy === 'ja') for (var k = 1; k <= 3; k++) if (d['academy' + k + '_programm']) a.push(d['academy' + k + '_programm'] + (d['academy' + k + '_jahr'] ? ', ' + d['academy' + k + '_jahr'] : ''));
rows = [['Zulassung / Approbation', d.approbation], ['Tätig seit', d.taetig_seit], ['Qualifikationen', q.join(' · ')], ['Academy', d.academy === 'nein' ? 'Nein' : a.join(' · ')], ['Nachweise', this.docs.filter(d=>d.status==='uploaded').length ? this.docs.filter(d=>d.status==='uploaded').length + (this.docs.filter(d=>d.status==='uploaded').length === 1 ? ' Dokument' : ' Dokumente') : '']];
if (!d.taetig_seit) open.push('Beruflich tätig seit'); if (!this.docs.some(d=>d.status==='uploaded')) open.push('Qualifikationsnachweise');
} else if (s === 5) {
rows = [['Beratungsform', j(d.beratungsform)], ['Krankenversicherung', j(d.krankenversicherung)], ['Patientengruppen', j(d.patientengruppen)], ['Sprachen', msv('sprachen')], ['Kurzbeschreibung', d.kurzbeschreibung], ['Über mich', d.ueber_mich]];
if (!d.kurzbeschreibung) open.push('Kurzbeschreibung'); if (!d.ueber_mich) open.push('Über mich');
}
if (dl) {
dl.innerHTML = '';
rows.forEach(function (r) {
if (!r[1]) return;
var dt = document.createElement('dt'); dt.className = 'app_sum-dt'; dt.textContent = r[0];
var dd = document.createElement('dd'); dd.className = 'app_sum-dd'; dd.textContent = r[1];
dl.appendChild(dt); dl.appendChild(dd);
});
if (!dl.children.length) { var e = document.createElement('dd'); e.className = 'app_sum-dd'; e.textContent = 'Noch keine Angaben'; dl.appendChild(e); }
}
var missing = errs.some(function (e) { return e.step === s; });
if (badge) { txt(badge, missing ? 'Pflichtangaben fehlen' : open.length ? 'Pflichtangaben vollständig' : 'Vollständig'); cls(badge, 'is--warn', missing); }
if (note) { note.hidden = !open.length; txt(note, open.length ? 'Optional noch offen: ' + open.join(', ') : ''); }
};
App.prototype.setSave = function (state) {
var box = $(this.root, '[data-app-save-status]'); if (!box) return;
var icon = $(box, '[data-app-save-icon]'), text = $(box, '[data-app-save-text]');
['is--pending', 'is--error', 'is--saving'].forEach(function (c) { cls(icon, c, false); });
if (state === 'offline') cls(icon, 'is--error', true);
if (state === 'dirty') cls(icon, 'is--pending', true);
if (state === 'error') cls(icon, 'is--error', true);
if (state === 'saving' || state === 'restoring') cls(icon, 'is--saving', true);
if (icon) icon.innerHTML = state === 'saved' ? ICON_CHECK : state === 'error' ? ICON_ALERT : '';
var key = state === 'saved' && this.adapter && this.adapter.local ? 'savedLocal' : state;
txt(text, SAVE_TEXT[key] || '');
box.hidden = state === 'idle';
};
App.prototype.payload = function () {
var agb = $(this.form, '[name="bestaetigung_agb"]');
return {
version: 2, step: this.step, furthest: this.furthest, visited: Object.keys(this.visited).map(Number),
data: this.collect(),
legal: { agbAccepted: !!(agb && agb.checked) },
savedAt: new Date().toISOString()
};
};
App.prototype.save = async function(force) {
if(!this.loaded||this.submitted||this.submissionUnconfirmed)return false;
clearTimeout(this.saveTimer);
if(this.pending){var previous=await this.pending;if(!previous)return false;return this.save(force);}
if(!this.dirty)return true;
if(navigator.onLine===false){this.setSave('offline');return false;}
var self=this, rev=this.revision, payload=this.payload();
this.setSave('saving');
var task=Promise.resolve().then(function(){return self.adapter.save(payload);}).then(function(result){
if(!result || result.success!==true)throw new Error('Save not confirmed');
self.savedRevision=rev;self.dirty=self.revision!==rev;self.setSave(self.dirty?'dirty':'saved');return true;
}).catch(function(err){console.warn('[TFApplication] save failed',err);self.dirty=true;self.setSave(navigator.onLine===false?'offline':'error');return false;}).finally(function(){self.pending=null;});
this.pending=task;
var ok=await task;
if(ok&&this.dirty){if(force)return this.save(true);this.armSave();}
return ok;
};
App.prototype.armSave=function(){var self=this;clearTimeout(this.saveTimer);if(this.submitting||this.submitted||this.submissionUnconfirmed)return;if(navigator.onLine===false){this.setSave('offline');return;}this.saveTimer=setTimeout(function(){self.save(false);},AUTOSAVE_MS);};
App.prototype.scheduleSave=function(){if(!this.loaded||this.submitted||this.submissionUnconfirmed)return;this.revision++;this.dirty=true;this.setSave('dirty');this.renderStepper();this.armSave();};
App.prototype.storeNavigation=function(){if(!this.navKey)return;try{sessionStorage.setItem(this.navKey,JSON.stringify({step:this.step,furthest:this.furthest,visited:Object.keys(this.visited).map(Number)}));}catch(e){}};
App.prototype.restoreNavigation=function(){var user=window.TFAuth.getUser();this.navKey='tf:application:nav:v1:'+user.Uid;var saved=null;try{saved=JSON.parse(sessionStorage.getItem(this.navKey));}catch(e){};if(!saved)return 1;var valid=function(n){return Number.isInteger(n)&&n>=1&&n<=STEPS;};this.furthest=valid(saved.furthest)?saved.furthest:1;(Array.isArray(saved.visited)?saved.visited:[]).filter(valid).forEach(n=>{this.visited[n]=true;});return valid(saved.step)&&saved.step<=this.furthest?saved.step:1;};
App.prototype.reorderMultiselect=function(){var self=this;window.TFMultiselect.all().forEach(function(ms){if(!self.form.contains(ms.root))return;var e=ms.el,w=e.wrap;if(!w||!w.parentNode)return;[e.chips,e.count,e.proposals].forEach(function(node){if(node&&node.parentNode===w.parentNode)w.parentNode.insertBefore(node,w);});});};
App.prototype.banner = function (msg) {
var b = $(this.root, '[data-app-banner]'); if (!b) return;
txt($(b, '[data-app-banner-text]') || b, msg); cls(b, 'is--visible', !!msg);
};
App.prototype.submit = async function () {
  if (!this.loaded || this.submitting || this.submitted || this.submissionUnconfirmed || this.navigating || this.step !== STEPS) return;
  if (!this.adapter.canSubmit?.()) {
    this.banner('Das Einreichen der Bewerbung ist derzeit nicht verfügbar.');
    return;
  }
  var errors = this.allErrors().concat(this.validateStep(STEPS, false));
  if (errors.length) {
    this.show(errors[0].step);
    this.focusFirstError(this.validateStep(errors[0].step, true));
    return;
  }
  var agb = $(this.form, '[name="bestaetigung_agb"]');
  if (!agb || !agb.checked) {
    this.banner(MESSAGES.confirm);
    if (agb) agb.focus();
    return;
  }
  if (this.photoBusy || this.docs.some(d=>d.status==='uploading')) {
    this.banner('Bitte warte, bis der Upload abgeschlossen ist.');
    return;
  }
  if (navigator.onLine === false) {
    this.banner('Keine Internetverbindung. Bitte versuche es erneut, sobald du wieder online bist.');
    return;
  }

  // Keep the draft and all user controls stable until the server answers.
  this.submitting = true;
  clearTimeout(this.saveTimer);
  this.banner('');
  this.form.inert = true;
  this.updateSubmit();
  var message = '';
  try {
    if (!(await this.save(true))) {
      message = 'Deine Änderungen konnten nicht gespeichert werden. Bitte versuche es erneut.';
      return;
    }
    await window.TFOutsetaService.flush();
    // Verify the form again after the pending save completed.
    if (this.allErrors().length || this.validateStep(STEPS, false).length || !agb.checked) {
      message = 'Bitte überprüfe deine Angaben und bestätige die AGB.';
      return;
    }
    var result = await this.adapter.submit(this.payload());
    if (result?.success !== true || result.authenticated !== true || result.submitted !== true || result.application_status !== 'Submitted' || result.redirect !== '/dashboard') {
      this.submissionUnconfirmed = true;
      message = 'Das Einreichen konnte nicht bestätigt werden. Bitte lade die Seite neu, um den Status zu prüfen.';
      return;
    }
    this.submitted = true;
    clearTimeout(this.saveTimer);
    this.dirty = false;
    try { if (this.navKey) sessionStorage.removeItem(this.navKey); } catch (e) {}
    this.updateSubmit();
    // Fixed same-origin route; the existing Auth Guard checks the status on arrival.
    window.location.replace('/dashboard');
  } catch (e) {
    if (e.code === 'unauthorized' || e.status === 401 || e.status === 403) {
      message = 'Deine Sitzung konnte nicht bestätigt werden. Bitte melde dich erneut an.';
    } else if (e.status === 409) {
      this.submissionUnconfirmed = true;
      message = 'Dein Bewerbungsstatus hat sich möglicherweise geändert. Bitte lade die Seite neu, um ihn zu prüfen.';
    } else if (e.status === 400 || e.code === 'terms_required') {
      message = 'Bitte überprüfe deine Angaben und bestätige die AGB.';
    } else {
      this.submissionUnconfirmed = true;
      message = 'Das Einreichen konnte nicht bestätigt werden. Bitte lade die Seite neu, um den Status zu prüfen.';
    }
    console.warn('[TFApplication] submission not confirmed', e.code || 'unknown', e.status || 0);
  } finally {
    this.submitting = false;
    if (!this.submitted) {
      this.form.inert = this.submissionUnconfirmed;
      this.updateSubmit();
      if (message) {
        this.banner(message);
        var banner = $(this.root, '[data-app-banner]');
        if (banner) banner.scrollIntoView({ behavior:'smooth', block:'center' });
      }
      if (this.dirty && navigator.onLine !== false) this.armSave();
    }
  }
};
App.prototype.syncConditional = function () {
var self = this;
$$(this.form, '[data-app-show-when]').forEach(function (box) {
var p = box.getAttribute('data-app-show-when').split('='), sel = $(self.form, 'input[name="' + p[0] + '"]:checked');
var on = !!sel && sel.value === p[1];
box.hidden = !on;
if (on) box.removeAttribute('data-app-inactive'); else box.setAttribute('data-app-inactive', '');
});
  $$(this.form,'[name^=academy][name$=_jahr],[name^=academy][name$=_programm]').forEach(function(el){el.disabled=!self.isActive(el)||$(self.form,'[name=academy]:checked')?.value!=='ja';});
};
App.prototype.repeatCount = function (key) { return $$(this.form, '[data-app-repeat="' + key + '"]').filter(function (c) { return !c.hidden; }).length; };
App.prototype.setRepeat = function (key, n) {
var cards = $$(this.form, '[data-app-repeat="' + key + '"]');
cards.forEach(function (c, i) { c.hidden = i >= n; if (i >= n) c.setAttribute('data-app-inactive', ''); else c.removeAttribute('data-app-inactive'); });
var add = $(this.form, '[data-app-add="' + key + '"]'); if (add) add.hidden = n >= cards.length;
txt($(this.form, '[data-app-repeat-count="' + key + '"]'), n + ' von ' + cards.length);
cards.forEach(function (c, i) { var r = $(c, '[data-app-remove]'); if (r) r.hidden = n <= 1 && i === 0; });
};
App.prototype.addRepeat = function (key) {
var n = this.repeatCount(key) + 1; this.setRepeat(key, n); this.syncConditional();
var card = $$(this.form, '[data-app-repeat="' + key + '"]')[n - 1], f = card && $(card, 'input,select');
if (f) f.focus();
this.scheduleSave();
};
App.prototype.removeRepeat = function (card) {
var key = card.getAttribute('data-app-repeat'), cards = $$(this.form, '[data-app-repeat="' + key + '"]'), idx = cards.indexOf(card), n = this.repeatCount(key);
for (var i = idx; i < n - 1; i++) {
var from = $$(cards[i + 1], 'input,select,textarea'), to = $$(cards[i], 'input,select,textarea');
to.forEach(function (t, k) { if (from[k]) t.value = from[k].value; });
}
$$(cards[n - 1], 'input,select,textarea').forEach(function (t) { t.value = ''; });
this.setRepeat(key, Math.max(1, n - 1)); this.syncConditional();
this.scheduleSave();
};
App.prototype.updateCounter = function (t) { txt($(this.form, '[data-app-count-for="' + t.name + '"]'), t.value.length + ' Zeichen'); };
App.prototype.setPhotoState = function (state, msg) {
var box = $(this.form, '[data-app-photo]'); if (!box) return;
var prev = $(box, '[data-app-photo-preview]'), status = $(box, '[data-app-photo-status]'), rm = $(box, '[data-app-photo-remove]'), lbl = $(box, '[data-app-photo-label]');
cls(box, 'is--error', state === 'error');
if (prev) {
prev.style.backgroundImage = this.photo && this.photo.url ? 'url("' + this.photo.url + '")' : '';
var ph = $(prev, '[data-app-photo-placeholder]'); if (ph) ph.hidden = !!(this.photo && this.photo.url);
}
if (rm) rm.hidden = !this.photo;
txt(lbl, this.photo ? 'Foto austauschen' : 'Foto hochladen');
if (status) { status.hidden = !msg; txt(status, msg || ''); cls(status, 'app_error', state === 'error'); cls(status, 'is--visible', state === 'error'); }
};
App.prototype.handlePhoto = async function(file){
 if(!file||!this.loaded||this.photoBusy||this.submitting||this.submitted||this.submissionUnconfirmed)return; if(!['image/jpeg','image/png'].includes(file.type)||file.size>Math.min(Number(this.form.getAttribute('data-app-photo-max'))||2097152,2097152)){this.setPhotoState('error','Bitte wähle JPG oder PNG (max. 2 MB).');return;}
 this.photoBusy=true;this.setPhotoState('uploading','Foto wird hochgeladen …');try{const d=await this.adapter.uploadPhoto(file);this.photo={name:file.name,url:d.S3Url,uploaded:true};this.setPhotoState('ok','Foto gespeichert');}catch(e){this.setPhotoState('error','Das Foto konnte nicht gespeichert werden.');}finally{this.photoBusy=false;this.updateSubmit();}
};
App.prototype.removePhoto=async function(){if(!this.loaded||!this.photo||this.photoBusy||this.submitting||this.submitted||this.submissionUnconfirmed)return;this.photoBusy=true;try{await this.adapter.removePhoto();this.photo=null;this.setPhotoState('empty','');}catch(e){this.setPhotoState('error','Das Foto konnte nicht entfernt werden.');}finally{this.photoBusy=false;this.updateSubmit();}};
App.prototype.renderDocs = function () {
var list = $(this.form, '[data-app-docs-list]'), self = this; if (!list) return;
list.innerHTML = ''; list.hidden = !this.docs.length;
this.docs.forEach(function (d, i) {
var li = document.createElement('li'); li.className = 'app_doc';
li.innerHTML = '<span class="app_doc-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg></span><span class="app_doc-body"><span class="app_doc-name"></span><span class="app_doc-status"></span></span><button type="button" class="ms_icon-button" data-app-doc-remove="' + i + '"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>';
li.querySelector('.app_doc-name').textContent = d.name;
var st = li.querySelector('.app_doc-status');
st.textContent = { ready: 'Bereit zum Hochladen', uploading: 'Wird hochgeladen …', uploaded: 'Hochgeladen', error: 'Hochladen fehlgeschlagen' }[d.status];
cls(st, 'is--error', d.status === 'error');
li.querySelector('[data-app-doc-remove]').hidden = d.status !== 'error';
    li.querySelector('[data-app-doc-remove]').setAttribute('aria-label', '„' + d.name + '“ entfernen');
list.appendChild(li);
});
void self;
};
App.prototype.addDocs = function (files) {
var self = this;
if(!this.loaded||this.submitting||this.submitted||this.submissionUnconfirmed)return;
Array.prototype.forEach.call(files || [], function (f) {
if(!['application/pdf','image/jpeg','image/png'].includes(f.type)||!f.size||f.size>10485760){self.banner('Bitte PDF, JPG oder PNG bis 10 MB auswählen.');return;}
    var d = { name: f.name, file: f, status: self.adapter.uploadDocument ? 'uploading' : 'ready' };
self.docs.push(d);
if (self.adapter.uploadDocument) self.adapter.uploadDocument(f).then(function (result) { d.uid=result.Uid; d.status = 'uploaded'; delete d.file; self.renderDocs(); self.updateSubmit(); }, function () { d.status = 'error'; self.renderDocs(); self.updateSubmit(); });
});
this.renderDocs(); this.scheduleSave();
};
App.prototype.bind = function () {
var self = this, f = this.form;
f.addEventListener('submit', function (e) { e.preventDefault(); e.stopPropagation(); if (self.step === STEPS) self.submit(); else self.next(); }, true);
f.addEventListener('keydown', function (e) {
if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.target.closest('[data-ms-component]') && e.target.type !== 'checkbox' && e.target.type !== 'radio') { e.preventDefault(); }
});
this.root.addEventListener('click', function (e) {
var t = e.target.closest('[data-app-action],[data-app-goto],[data-app-add],[data-app-remove],[data-app-photo-remove],[data-app-doc-remove]');
if (!t || !self.root.contains(t)) return;
if (self.submitting || self.submitted || self.submissionUnconfirmed) { e.preventDefault(); return; }
if (t.hasAttribute('data-app-action')) {
e.preventDefault();
var a = t.getAttribute('data-app-action');
if (a === 'next') self.next(); else if (a === 'back') self.back(); else if (a === 'submit') self.submit();
else if (a === 'save') self.save(true).then(function (ok) { if (ok) self.banner(''); });
} else if (t.hasAttribute('data-app-goto')) { e.preventDefault(); self.goto(parseInt(t.getAttribute('data-app-goto'), 10)); }
else if (t.hasAttribute('data-app-add')) { e.preventDefault(); self.addRepeat(t.getAttribute('data-app-add')); }
else if (t.hasAttribute('data-app-remove')) { e.preventDefault(); self.removeRepeat(t.closest('[data-app-repeat]')); }
else if (t.hasAttribute('data-app-photo-remove')) { e.preventDefault(); self.removePhoto(); }
else if (t.hasAttribute('data-app-doc-remove')) { e.preventDefault(); var idx=parseInt(t.getAttribute('data-app-doc-remove'),10);if(self.docs[idx]?.status!=='error')return;self.docs.splice(idx,1); self.renderDocs(); self.scheduleSave(); }
});
f.addEventListener('input', function (e) {
var t = e.target;
if (t.type === 'file' || t.closest('[data-ms-component]')) return;
if (t.hasAttribute('data-app-counter')) self.updateCounter(t);
if (t.classList.contains('is--error')) self.setError(t.name, t, '');
self.scheduleSave();
});
f.addEventListener('change', function (e) {
var t = e.target;
if (t.hasAttribute('data-app-photo-input')) { self.handlePhoto(t.files[0]); t.value = ''; return; }
if (t.hasAttribute('data-app-docs-input')) { self.addDocs(t.files); t.value = ''; return; }
if (t.type === 'radio') { if(t.name==='academy'&&t.checked&&t.value==='nein'){$$(f,'[name^=academy][name$=_jahr],[name^=academy][name$=_programm]').forEach(el=>{el.value='';});self.setRepeat('academy',1);} self.syncConditional(); }
if (t.hasAttribute('data-app-use-account-email')) self.syncAccountEmail();
if (self.step === STEPS) self.updateSubmit();
self.scheduleSave();
});
f.addEventListener('focusout', function (e) {
var t = e.target;
if (!/INPUT|SELECT|TEXTAREA/.test(t.tagName) || t.closest('[data-ms-component]')) return;
var rule = t.getAttribute('data-app-validate'), v = trim(t.value);
if (v && rule && VALIDATORS[rule] && !VALIDATORS[rule](v)) self.setError(t.name, t, MESSAGES[rule]);
});
document.addEventListener('ms:change', function (e) { if (f.contains(e.target)) { self.scheduleSave(); if (self.step === STEPS) self.updateSubmit(); } });
window.addEventListener('offline',function(){clearTimeout(self.saveTimer);if(self.dirty)self.setSave('offline');});
window.addEventListener('online',function(){if(self.loaded&&self.dirty&&!self.submitting&&!self.submitted&&!self.submissionUnconfirmed){if(self.pending)self.pending.then(function(){if(self.dirty)self.save(false);});else self.save(false);}});
window.addEventListener('beforeunload', function (e) { if (!self.submitted && (self.submitting || self.dirty || self.pending || self.photoBusy || self.docs.some(d=>d.status==='uploading'))) { e.preventDefault(); e.returnValue = ''; } });
};
App.prototype.init=async function(){
this.form.hidden=true;this.form.inert=true;
this.bind();this.setRepeat('quali',1);this.setRepeat('academy',1);this.syncConditional();this.setPhotoState('empty','');this.renderDocs();this.setSave('restoring');
try{
if(!this.adapter||!window.TFMultiselect)throw new Error('Shared modules missing');
window.TFMultiselect.init(this.form);
// Application-specific requirements; the shared component remains unchanged.
window.TFMultiselect.all().forEach(ms=>{
  if(!this.form.contains(ms.root))return;
  ms.required=ms.name==='fachrichtungen';
  $$(ms.root,'[data-ms-required-mark]').forEach(mark=>{mark.hidden=!ms.required;});
  if(ms.required)ms.el.input.setAttribute('aria-required','true');
  else ms.el.input.removeAttribute('aria-required');
});
var saved=await this.adapter.load();if(!saved||!saved.data)throw new Error('Profile unavailable');
this.apply(saved.data);this.photo=saved.data.photo||null;this.setPhotoState(this.photo?'ok':'empty','');this.adapter.capture(this.collect());
this.form.hidden=false;
this.syncConditional();
this.step=1;this.furthest=1;
this.step=this.restoreNavigation();
this.show(this.step,{silent:true});this.loaded=true;console.info('[TFApplication] v2.3.0 initialized');this.form.inert=false;this.setSave('saved');this.banner('');
this.updateSubmit();
}catch(err){console.error('[TFApplication] load failed',err);this.form.hidden=true;this.form.inert=true;this.setSave('error');var message=document.createElement('p');message.setAttribute('role','alert');message.textContent='Deine Daten konnten nicht geladen werden. Bitte lade die Seite erneut.';this.form.parentNode.insertBefore(message,this.form);}
$$(this.root,'[data-app-loading]').forEach(function(el){el.hidden=true;});
};
function upgradeButtons(scope) {
$$(scope, 'a[type="button"]').forEach(function (a) {
var b = document.createElement('button');
Array.prototype.forEach.call(a.attributes, function (at) { if (at.name !== 'href') b.setAttribute(at.name, at.value); });
b.type = 'button';
while (a.firstChild) b.appendChild(a.firstChild);
a.parentNode.replaceChild(b, a);
});
}
function normalize(root) {
upgradeButtons(root);
if (root.hasAttribute('data-app-normalized')) return;
root.setAttribute('data-app-normalized', '');
$$(root, 'input[id^="f-"],select[id^="f-"],textarea[id^="f-"]').forEach(function (el) {
if (el.type !== 'file') el.name = el.id.slice(2);
});
$$(root, '[data-app-field-wrap]').forEach(function (wrap) {
var label = wrap.querySelector(':scope > label:not(.app_choice)'), ctrl = wrap.querySelector('input[id],select[id],textarea[id]');
if (!label || label.querySelector('input')) return;
if (ctrl && !label.htmlFor) label.htmlFor = ctrl.id;
if (!label.querySelector('.app_req,.app_opt')) {
var t = label.textContent, m = t.match(/^(.*?)\s*(\*|\((?:optional|mind\. ein Kontaktweg)\))\s*$/);
if (m) {
label.textContent = m[1] + ' ';
var sp = document.createElement('span');
if (m[2] === '*') { sp.className = 'app_req'; sp.setAttribute('aria-hidden', 'true'); } else sp.className = 'app_opt';
sp.textContent = m[2]; label.appendChild(sp);
}
}
});
$$(root, '.app_upload-actions').forEach(function (box) {
var label = box.querySelector('label'), file = box.querySelector('input[type="file"]');
if (label && file && file.id) label.htmlFor = file.id;
if (label && !label.hasAttribute('data-app-photo-label') && box.closest('[data-app-photo]')) label.setAttribute('data-app-photo-label', '');
if (label) { label.setAttribute('role', 'button'); label.tabIndex = 0; label.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); label.click(); } }); }
});
var courses = $$(document, '[data-app-courses] [data-app-course]').map(function (n) { return trim(n.textContent); }).filter(Boolean);
$$(root, '[data-app-course-select], select[name^=academy][name$=_programm]').forEach(function (sel) {
courses.forEach(function (c) { if (!$$(sel, 'option').some(function (o) { return o.value === c; })) { var o = document.createElement('option'); o.value = c; o.textContent = c; sel.appendChild(o); } });
});
$$ (root, '[name=taetig_seit],[name^=quali][name$=_jahr],[name^=academy][name$=_jahr]').forEach(function(el){el.setAttribute('inputmode','numeric');el.setAttribute('maxlength','4');el.setAttribute('data-app-validate','year');});
['f-foto','f-docs'].forEach(function(id){var el=root.querySelector('#'+id);if(!el)return;el.disabled=false;el.setAttribute(id==='f-foto'?'data-app-photo-input':'data-app-docs-input','');el.accept=id==='f-foto'?'image/jpeg,image/png,.jpg,.jpeg,.png':'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png';if(id==='f-docs')el.multiple=true;var box=el.closest('.app_upload-actions');var label=box&&box.querySelector('label');if(label)label.htmlFor=id;});
$$(root, '[placeholder="Example text"]').forEach(function (el) { el.removeAttribute('placeholder'); });
$$(root, 'form').forEach(function (f) { f.setAttribute('novalidate', ''); f.removeAttribute('action'); f.setAttribute('data-app-native-form', ''); });
}
function initHeader() {
var hdr = document.querySelector('[data-app-header]'); if (!hdr || hdr.__tfInit) return;
hdr.__tfInit = true;
upgradeButtons(hdr);
var toggle = $(hdr, '[data-hdr-toggle]'), menu = $(hdr, '[data-hdr-menu]'), chev = $(hdr, '[data-hdr-chevron]');
function setOpen(on) {
if (!menu || !toggle) return;
menu.hidden = !on; cls(menu, 'is--open', on); cls(chev, 'is--open', on);
toggle.setAttribute('aria-expanded', on ? 'true' : 'false');
}
if (toggle) toggle.addEventListener('click', function (e) { e.preventDefault(); setOpen(menu.hidden); if (!menu.hidden) { var f = $(menu, 'a:not([hidden])'); if (f) f.focus(); } });
document.addEventListener('click', function (e) { if (menu && !menu.hidden && !hdr.querySelector('.hdr_account').contains(e.target)) setOpen(false); });
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu && !menu.hidden) { setOpen(false); toggle.focus(); } });
function fill(user) {
if (!user) return;
var first = user.FirstName || '', last = user.LastName || '', full = trim(first + ' ' + last);
if (full) { txt($(hdr, '[data-hdr-name]'), first || full); txt($(hdr, '[data-hdr-fullname]'), full); }
var ini = ((first[0] || '') + (last[0] || '')).toUpperCase() || (user.Email ? user.Email[0].toUpperCase() : '');
if (ini) txt($(hdr, '[data-hdr-initials]'), ini);
if (user.Email) txt($(hdr, '.hdr_menu-email'), user.Email);
}
if(window.TFAuth)window.TFAuth.ready.then(fill,function(){});
}
function revealInitialState() {
$$(document, '.app_hidden').forEach(function (el) { el.hidden = true; el.classList.remove('app_hidden'); });
}
function boot() {
var form = document.querySelector('[data-app-form]');
revealInitialState();
initHeader();
if (!form || form.__tfApp) return;
upgradeButtons(form.closest('[data-app-root]') || document);
normalize(form);
var app = new App(form);
form.__tfApp = app;
window.TFApplication = app;
app.version='2.3.0';app.instance=app;app.getState=function(){return {loaded:app.loaded,step:app.step,furthest:app.furthest,dirty:app.dirty,saving:!!app.pending,photoBusy:app.photoBusy,submissionConfigured:app.adapter.canSubmit(),submitting:app.submitting,submitted:app.submitted,submissionUnconfirmed:app.submissionUnconfirmed};};
app.ready = app.init();
}
document.addEventListener('submit',function(e){if(e.target.closest('[data-app-root]')){e.preventDefault();e.stopPropagation();var a=window.TFApplication;if(a&&a.loaded){if(a.step===STEPS)a.submit();else a.next();}}},true);
window.TFApplication = null;
if (document.readyState === 'complete') boot(); else window.addEventListener('load',boot,{once:true});
})();
