// validate / checks: validates template.tpl and metadata.yaml at the repo root (section format,
// JSON/YAML/JS validity, sandbox-subset lint, permission coverage) and runs every ___TESTS___
// scenario against the sandboxed code taken from template.tpl with a mocked GTM test runtime.
// Run from the repo root: npm install --no-save --prefix .github/scripts js-yaml@4.1.0 && node .github/scripts/validate.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import yaml from 'js-yaml';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
let failures = 0;
const ok = (cond, msg) => { if (cond) { console.log('  PASS ' + msg); } else { failures++; console.log('  FAIL ' + msg); } };

function sections(file) {
  const text = fs.readFileSync(file, 'utf8');
  const out = {}; const order = [];
  const re = /^___([A-Z_]+)___$/gm; let m; const marks = [];
  while ((m = re.exec(text))) marks.push({ name: m[1], start: m.index, end: re.lastIndex });
  marks.forEach((mk, i) => { out[mk.name] = text.slice(mk.end, i + 1 < marks.length ? marks[i + 1].start : text.length).trim(); order.push(mk.name); });
  return { out, order };
}

const WEB_APIS = { logToConsole: 'logging', setInWindow: 'access_globals', injectScript: 'inject_script', copyFromWindow: 'access_globals', callInWindow: 'access_globals', copyFromDataLayer: 'read_data_layer', isConsentGranted: 'access_consent', addConsentListener: 'access_consent', templateStorage: 'access_template_storage', makeNumber: null, makeInteger: null, makeString: null, getType: null, Object: null, JSON: null, Math: null };
const SERVER_APIS = { getAllEventData: 'read_event_data', getEventData: 'read_event_data', getRequestHeader: 'read_request', getRemoteAddress: 'read_request', getTimestampMillis: null, getContainerVersion: 'read_container_data', sendHttpRequest: 'send_http', logToConsole: 'logging', sha256Sync: null, parseUrl: null, JSON: null, Object: null, getType: null, makeNumber: null, makeInteger: null, makeString: null, Math: null };

function lintSandbox(code, apis, perms, label) {
  const stripped = code.replace(/'(?:[^'\\]|\\.)*'/g, "''").replace(/\/\/.*$/gm, '');
  ok(!/=>/.test(stripped), label + ': no arrow functions');
  ok(!/\x60/.test(stripped), label + ': no template literals');
  ok(!/\bnew\s/.test(stripped), label + ': no "new"');
  ok(!/\btry\s*\{/.test(stripped), label + ': no try/catch');
  ok(!/for\s*\([^)]*\sin\s/.test(stripped), label + ': no for...in');
  ok(!/\bclass\s/.test(stripped) && !/\bthis\b/.test(stripped), label + ': no class/this');
  ok(!/[=(,:]\s*\/[^/*\s][^/\n]*\/[gimsuy]*/.test(stripped), label + ': no regex literals');
  const req = [...code.matchAll(/require\('([^']+)'\)/g)].map((m) => m[1]);
  const unknown = req.filter((r) => !(r in apis));
  ok(unknown.length === 0, label + ': only known sandbox APIs required (' + req.length + ')' + (unknown.length ? ' unknown: ' + unknown : ''));
  const needed = [...new Set(req.map((r) => apis[r]).filter(Boolean))];
  const missing = needed.filter((p) => !perms.includes(p));
  ok(missing.length === 0, label + ': every used API has its permission (' + needed.join(', ') + ')' + (missing.length ? ' missing: ' + missing : ''));
  const unused = perms.filter((p) => !needed.includes(p));
  ok(unused.length === 0, label + ': no unused permissions' + (unused.length ? ' unused: ' + unused : ''));
  try { new Function('data', 'require', code); ok(true, label + ': JavaScript parses'); } catch (e) { ok(false, label + ': JavaScript parses: ' + e.message); }
}

function walkParams(params, names = []) {
  for (const p of params) {
    if (p.name) names.push(p);
    if (p.subParams) walkParams(p.subParams, names);
    if (p.radioItems) for (const r of p.radioItems) if (r.subParams) walkParams(r.subParams, names);
  }
  return names;
}

// ---------- mocked GTM test runtime ----------
const getType = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Number.isNaN(a) && Number.isNaN(b);
  if (getType(a) !== getType(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (a && typeof a === 'object') {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined).sort();
    const kb = Object.keys(b).filter((k) => b[k] !== undefined).sort();
    return deepEqual(ka, kb) && ka.every((k) => deepEqual(a[k], b[k]));
  }
  return false;
}
function defaults(store) {
  return {
    makeNumber: (v) => Number(v),
    makeInteger: (v) => { const n = Number(v); return Number.isNaN(n) ? NaN : Math.trunc(n); },
    makeString: (v) => String(v),
    getType,
    Object: { keys: Object.keys, values: Object.values, entries: Object.entries, freeze: Object.freeze, delete: (o, k) => { delete o[k]; return true; } },
    JSON: { parse: (s) => { try { return JSON.parse(s); } catch { return undefined; } }, stringify: (v) => JSON.stringify(v) },
    Math,
    sha256Sync: (input, opts) => crypto.createHash('sha256').update(String(input), 'utf8').digest(opts && opts.outputEncoding === 'hex' ? 'hex' : 'base64'),
    parseUrl: (u) => { try { const x = new URL(u); return { href: x.href, origin: x.origin, protocol: x.protocol, host: x.host, hostname: x.hostname, port: x.port, pathname: x.pathname, search: x.search, hash: x.hash }; } catch { return undefined; } },
    templateStorage: { getItem: (k) => store[k], setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; }, clear: () => { for (const k of Object.keys(store)) delete store[k]; } },
    getTimestampMillis: () => Date.now(),
  };
}
const OBJECT_APIS = ['Object', 'JSON', 'Math', 'templateStorage'];

function runScenario(code, setup, scenarioCode) {
  const mocks = {}; const objMocks = {}; const calls = [];
  const base = defaults({});
  const api = (name) => {
    if (OBJECT_APIS.includes(name)) return objMocks[name] || base[name];
    return (...args) => { calls.push({ name, args }); const impl = mocks[name] || base[name]; return impl ? impl(...args) : undefined; };
  };
  const template = new Function('data', 'require', code);
  const runCode = (data) => {
    const d = Object.assign({}, data);
    d.gtmOnSuccess = () => calls.push({ name: 'gtmOnSuccess', args: [] });
    d.gtmOnFailure = () => calls.push({ name: 'gtmOnFailure', args: [] });
    template(d, api);
  };
  const assertApi = (name) => ({
    wasCalled: () => { if (!calls.some((c) => c.name === name)) throw new Error(name + ' was not called'); },
    wasNotCalled: () => { if (calls.some((c) => c.name === name)) throw new Error(name + ' was called'); },
    wasCalledWith: (...args) => { if (!calls.some((c) => c.name === name && deepEqual(c.args, args))) throw new Error(name + ' was not called with ' + JSON.stringify(args)); },
    wasNotCalledWith: (...args) => { if (calls.some((c) => c.name === name && deepEqual(c.args, args))) throw new Error(name + ' was called with ' + JSON.stringify(args)); },
  });
  const show = (v) => JSON.stringify(v);
  const assertThat = (actual) => ({
    isEqualTo: (exp) => { if (!deepEqual(actual, exp)) throw new Error('expected ' + show(exp) + ' got ' + show(actual)); },
    isNotEqualTo: (exp) => { if (deepEqual(actual, exp)) throw new Error('expected not ' + show(exp)); },
    isTrue: () => { if (actual !== true) throw new Error('expected true got ' + show(actual)); },
    isFalse: () => { if (actual !== false) throw new Error('expected false got ' + show(actual)); },
    isUndefined: () => { if (actual !== undefined) throw new Error('expected undefined got ' + show(actual)); },
    isDefined: () => { if (actual === undefined) throw new Error('expected defined'); },
    isNull: () => { if (actual !== null) throw new Error('expected null'); },
  });
  const testRequire = (name) => (OBJECT_APIS.includes(name) ? base[name] : base[name]);
  const fn = new Function('mock', 'mockObject', 'runCode', 'assertApi', 'assertThat', 'fail', 'require', setup + '\n' + scenarioCode);
  fn((n, impl) => { mocks[n] = impl; }, (n, obj) => { objMocks[n] = obj; }, runCode, assertApi, assertThat, (m) => { throw new Error(m || 'fail()'); }, testRequire);
}

function verify(dir, kind) {
  console.log('\n== ' + dir + ' (' + kind + ')');
  const file = path.join(root, dir, 'template.tpl');
  const { out, order } = sections(file);
  const jsKey = kind === 'web' ? 'SANDBOXED_JS_FOR_WEB_TEMPLATE' : 'SANDBOXED_JS_FOR_SERVER';
  const permKey = kind === 'web' ? 'WEB_PERMISSIONS' : 'SERVER_PERMISSIONS';
  const expected = ['TERMS_OF_SERVICE', 'INFO', 'TEMPLATE_PARAMETERS', jsKey, permKey, 'TESTS', 'NOTES'];
  ok(deepEqual(order, expected), 'sections in Gallery order: ' + order.join(', '));
  ok(/gallery-tos/.test(out.TERMS_OF_SERVICE), 'terms of service text');
  let info, params, perms, tests;
  try { info = JSON.parse(out.INFO); ok(true, 'INFO is valid JSON'); } catch (e) { ok(false, 'INFO JSON: ' + e.message); }
  ok(info && info.type === 'TAG' && deepEqual(info.containerContexts, [kind === 'web' ? 'WEB' : 'SERVER']), 'INFO type TAG, context ' + (info && info.containerContexts));
  ok(info && info.brand && /^data:image\/png;base64,/.test(info.brand.thumbnail), 'INFO brand thumbnail is an inline PNG');
  try { params = JSON.parse(out.TEMPLATE_PARAMETERS); ok(true, 'TEMPLATE_PARAMETERS is valid JSON'); } catch (e) { ok(false, 'TEMPLATE_PARAMETERS JSON: ' + e.message); }
  const all = walkParams(params || []);
  const names = all.map((p) => p.name);
  ok(names.length === new Set(names).size, 'parameter names unique (' + names.length + ')');
  const badCond = all.flatMap((p) => (p.enablingConditions || []).filter((c) => !names.includes(c.paramName)).map((c) => p.name + '->' + c.paramName));
  ok(badCond.length === 0, 'enablingConditions reference existing parameters' + (badCond.length ? ' ' + badCond : ''));
  const badRx = all.flatMap((p) => (p.valueValidators || []).filter((v) => v.type === 'REGEX').filter((v) => { try { new RegExp(v.args[0]); return false; } catch { return true; } }).map(() => p.name));
  ok(badRx.length === 0, 'REGEX validators compile');
  const code = out[jsKey];
  const usedData = [...new Set([...code.matchAll(/(?<![.\w])data\.([A-Za-z0-9_]+)/g)].map((m) => m[1]))].filter((n) => !['gtmOnSuccess', 'gtmOnFailure'].includes(n));
  const dynamic = kind === 'web' ? [...code.matchAll(/\['(form[A-Za-z]+)'/g)].map((m) => m[1]) : [];
  const notDeclared = [...usedData, ...dynamic].filter((n) => !names.includes(n));
  ok(notDeclared.length === 0, 'every data.* field used by the code is a declared parameter (' + (usedData.length + dynamic.length) + ')' + (notDeclared.length ? ' missing: ' + notDeclared : ''));
  try { perms = JSON.parse(out[permKey]); ok(true, permKey + ' is valid JSON'); } catch (e) { ok(false, permKey + ' JSON: ' + e.message); }
  const permIds = (perms || []).map((p) => p.instance.key.publicId);
  lintSandbox(code, kind === 'web' ? WEB_APIS : SERVER_APIS, permIds, 'sandboxed JS');
  if (kind === 'web') {
    for (const name of ['tenantId', 'sourceId']) {
      const rule = all.find(p => p.name === name).valueValidators.find(v => v.type === 'REGEX');
      const rx = rule && new RegExp(rule.args[0]);
      const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
      ok(rx && rx.test(id) && rx.test(id.toUpperCase()) && rx.test('{{Hardal ID}}') &&
        !rx.test('z' + id.slice(1)) && !rx.test(id.replace('-', '')) && !rx.test(id + '0'),
        name + ' accepts UUIDs and GTM variables only');
    }
    const readme = fs.readFileSync(path.join(root, dir, 'README.md'), 'utf8');
    ok(/remove any existing Hardal snippet/i.test(readme), 'README warns against duplicate trackers');
    ok(!/DEV-\d+|virgo-api|src\/modules\/tracker|Emir|virgo-tracker-bridge/i.test(code + out.NOTES + readme),
      'no internal references in code, notes or README');
    const globals = perms.find(p => p.instance.key.publicId === 'access_globals').instance.param[0].value.listItem;
    ok(globals.some(g => g.mapValue[0].string === 'dataLayer' && g.mapValue[1].boolean), 'can read window.dataLayer');
    ok(globals.some(g => g.mapValue[0].string === '__hardalConfig' && g.mapValue[1].boolean && g.mapValue[2].boolean && !g.mapValue[3].boolean),
      'window.__hardalConfig allows read and write only');
    ok(readme.includes('tracker.js') && readme.includes('not live yet') && readme.includes('__hardalConfig'),
      'README explains the pending tracker update');
    const inj = perms.find((p) => p.instance.key.publicId === 'inject_script');
    const urls = inj.instance.param[0].value.listItem.map((x) => x.string);
    ok(deepEqual(urls, ['https://analytics.usehardal.com/tracker.js']), 'inject_script allows only https://analytics.usehardal.com/tracker.js');
    ok(code.includes("const TRACKER_URL = 'https://analytics.usehardal.com/tracker.js';"), 'single TRACKER_URL constant');
  } else {
    const rr = perms.find((p) => p.instance.key.publicId === 'read_request');
    const hdrs = rr.instance.param.find((x) => x.key === 'headerWhitelist').value.listItem.map((m) => m.mapValue[0].string);
    ok(deepEqual(hdrs, ['user-agent']), 'read_request header whitelist = user-agent only');
    const ch = all.find((p) => p.name === 'consentHandling');
    ok(ch.defaultValue === 'always', 'consentHandling default = always (anonymous when denied)');
  }
  try { tests = yaml.load(out.TESTS); ok(true, 'TESTS is valid YAML'); } catch (e) { ok(false, 'TESTS YAML: ' + e.message); }
  ok(tests.scenarios.every(sc => !/[.;]/.test(sc.name)), 'scenario names contain no periods or semicolons');
  // GTM's Run Tests builds one preview script that copies setup into every scenario and rejects it
  // with "Invalid input" above 640 KiB (655,360 bytes). Estimate its size from a fit to sizes measured
  // in GTM (within 400 bytes) and keep 5 KB of margin. Setup costs about 1.35 bytes per scenario per character.
  // The constant holds the template code as measured (about 16 KB); measure again after a large code change.
  const setupLen = (tests.setup || '').length;
  const codeLen = tests.scenarios.reduce((sum, sc) => sum + sc.code.length, 0);
  const previewBytes = Math.round(375639 + tests.scenarios.length * (1757 + 1.351 * setupLen) + 3.828 * codeLen);
  ok(previewBytes <= 650000, 'GTM can run all tests together (estimated preview script ' + previewBytes + ' of 650000 bytes)');
  const meta = yaml.load(fs.readFileSync(path.join(root, dir, 'metadata.yaml'), 'utf8'));
  ok(meta && meta.homepage && meta.documentation && Array.isArray(meta.versions) && meta.versions[0].sha && meta.versions[0].changeNotes, 'metadata.yaml valid (homepage, documentation, versions[].sha/changeNotes)');
  ok(/Apache License\s+Version 2\.0/.test(fs.readFileSync(path.join(root, dir, 'LICENSE'), 'utf8')), 'LICENSE is Apache 2.0');
  ok(fs.statSync(path.join(root, dir, 'README.md')).size > 500, 'README.md present');

  console.log('  -- test scenarios');
  const results = {};
  for (const sc of tests.scenarios) {
    const id = sc.name.split(' ')[0].replace(/[a-z]$/, '');
    try { runScenario(code, tests.setup || '', sc.code); console.log('  PASS ' + sc.name); results[id] = results[id] !== false; } catch (e) { failures++; console.log('  FAIL ' + sc.name + ': ' + e.message); results[id] = false; }
  }
  return { results, scenarios: tests.scenarios.length };
}

const isWeb = fs.readFileSync(path.join(root, 'template.tpl'), 'utf8').includes('___SANDBOXED_JS_FOR_WEB_TEMPLATE___');
const head = process.env.GITHUB_HEAD_REF;
if (head) {
  console.log('\n== branch');
  ok(/^(feature|bug)\/dev-\d+$/.test(head), 'branch is named after its Linear issue: ' + head);
}
const res = verify('.', isWeb ? 'web' : 'server');
const want = (p, n) => Array.from({ length: n }, (_, i) => p + '-' + (i + 1));
const ids = isWeb ? want('W', 19) : want('S', 10);
const passed = ids.filter((i) => res.results[i] === true);
console.log('\n' + (isWeb ? 'Web  W-1..W-19 : ' : 'sGTM S-1..S-10: ') + passed.length + '/' + ids.length + ' cases, ' + res.scenarios + ' scenarios' + (passed.length < ids.length ? ' missing/failed: ' + ids.filter((i) => res.results[i] !== true) : ''));
if (passed.length < ids.length) failures++;
console.log(failures === 0 ? '\nALL CHECKS PASSED (0 failures)' : '\n' + failures + ' FAILURE(S)');
process.exit(failures === 0 ? 0 : 1);
