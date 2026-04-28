/**
 * depmedic VS Code / Cursor extension - inline ci-doctor findings.
 *
 * - Activates on YAML files inside .github/workflows/.
 * - Runs the bundled ci-doctor engine, surfaces findings as Diagnostics.
 * - Code Actions: docs link per rule (free), autofix per rule (Pro only).
 * - "Pro" gating: a license key is validated against the depmedic license
 *   worker (https://depmedic-license.depmedicdev.workers.dev/validate);
 *   on success the answer is cached for 24h in globalState.
 * - No telemetry. No network calls except license validation (optional).
 */

const vscode = require('vscode');
const path = require('path');
const { auditWorkflow, rules } = require('./ci-doctor-bundled');

const COLLECTION_NAME = 'depmedic';
const LICENSE_VALIDATE_URL = 'https://depmedic-license.depmedicdev.workers.dev/validate';
const PRO_CACHE_KEY = 'depmedic.proCache.v1';
const PRO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const SAFE_AUTOFIXES = new Set([
  'missing-timeout',
  'missing-concurrency',
  'token-permissions',
  'artifact-no-expiration',
  'missing-fetch-depth',
]);

let diagCollection;
let runMode = 'onSave';
let disabledRules = [];
let proCache = { ok: false, exp: 0 };

function activate(context) {
  diagCollection = vscode.languages.createDiagnosticCollection(COLLECTION_NAME);
  context.subscriptions.push(diagCollection);

  loadConfig();
  vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration('depmedic')) loadConfig();
  });

  proCache = context.globalState.get(PRO_CACHE_KEY) || { ok: false, exp: 0 };

  context.subscriptions.push(
    vscode.commands.registerCommand('depmedic.scanFile', () => scanActive()),
    vscode.commands.registerCommand('depmedic.scanWorkspace', () => scanWorkspace()),
    vscode.commands.registerCommand('depmedic.fixAll', () => fixAll(context)),
    vscode.commands.registerCommand('depmedic.openCursorRules', () => openCursorRules(context)),
    vscode.commands.registerCommand('depmedic.openLicenseSettings', () =>
      vscode.commands.executeCommand('workbench.action.openSettings', 'depmedic.proLicenseKey')
    )
  );

  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (runMode === 'onSave') scanDoc(doc);
    }),
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (runMode === 'onChange') scanDoc(e.document);
    }),
    vscode.workspace.onDidOpenTextDocument((doc) => scanDoc(doc)),
    vscode.workspace.onDidCloseTextDocument((doc) => diagCollection.delete(doc.uri))
  );

  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider(
      [{ language: 'yaml' }, { language: 'github-actions-workflow' }],
      new DepmedicCodeActionProvider(context),
      { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix, vscode.CodeActionKind.Source] }
    )
  );

  for (const doc of vscode.workspace.textDocuments) scanDoc(doc);

  validateLicenseInBackground(context);
}

function loadConfig() {
  const cfg = vscode.workspace.getConfiguration('depmedic');
  runMode = cfg.get('run', 'onSave');
  disabledRules = cfg.get('disable', []);
}

function isWorkflowDoc(doc) {
  if (!doc) return false;
  if (doc.languageId !== 'yaml' && doc.languageId !== 'github-actions-workflow') return false;
  const fp = doc.uri.fsPath.replace(/\\/g, '/');
  return /\.github\/workflows\/[^/]+\.ya?ml$/i.test(fp);
}

function scanActive() {
  const doc = vscode.window.activeTextEditor && vscode.window.activeTextEditor.document;
  if (doc) scanDoc(doc, true);
}

async function scanWorkspace() {
  const folders = vscode.workspace.workspaceFolders || [];
  let count = 0;
  for (const folder of folders) {
    const found = await vscode.workspace.findFiles(
      new vscode.RelativePattern(folder, '**/.github/workflows/*.{yml,yaml}'),
      '**/node_modules/**',
      200
    );
    for (const uri of found) {
      try {
        const doc = await vscode.workspace.openTextDocument(uri);
        scanDoc(doc, true);
        count++;
      } catch {}
    }
  }
  vscode.window.showInformationMessage(`depmedic scanned ${count} workflow file${count === 1 ? '' : 's'}.`);
}

function scanDoc(doc, force = false) {
  if (!doc) return;
  if (!isWorkflowDoc(doc) && !force) return;
  if (!isWorkflowDoc(doc) && force) {
    vscode.window.showWarningMessage('depmedic only scans files under .github/workflows/.');
    return;
  }
  const filename = path.basename(doc.uri.fsPath);
  let findings = [];
  try {
    findings = auditWorkflow(doc.getText(), filename, { disable: disabledRules });
  } catch (e) {
    diagCollection.delete(doc.uri);
    return;
  }
  const diags = findings.map((f) => toDiagnostic(f, doc));
  diagCollection.set(doc.uri, diags);
}

function toDiagnostic(f, doc) {
  const line = Math.max(0, (f.line || 1) - 1);
  const col = Math.max(0, (f.column || 1) - 1);
  let range;
  try {
    const docLine = doc.lineAt(line);
    range = new vscode.Range(line, col, line, Math.max(col + 1, docLine.range.end.character));
  } catch {
    range = new vscode.Range(line, col, line, col + 1);
  }
  const sev = f.severity === 'error'
    ? vscode.DiagnosticSeverity.Error
    : f.severity === 'warn'
      ? vscode.DiagnosticSeverity.Warning
      : vscode.DiagnosticSeverity.Information;
  const d = new vscode.Diagnostic(range, f.message, sev);
  d.source = 'depmedic';
  d.code = { value: f.ruleId, target: vscode.Uri.parse(`https://depmedicdev-byte.github.io/rules.html#${f.ruleId}`) };
  return d;
}

class DepmedicCodeActionProvider {
  constructor(context) { this.context = context; }
  provideCodeActions(doc, range, context) {
    const acts = [];
    for (const d of context.diagnostics) {
      if (d.source !== 'depmedic') continue;
      const ruleId = (d.code && d.code.value) || '';
      const docs = new vscode.CodeAction(`depmedic: open docs for ${ruleId}`, vscode.CodeActionKind.QuickFix);
      docs.command = { command: 'vscode.open', title: 'Open docs', arguments: [vscode.Uri.parse(`https://depmedicdev-byte.github.io/rules.html#${ruleId}`)] };
      docs.diagnostics = [d];
      acts.push(docs);

      if (SAFE_AUTOFIXES.has(ruleId)) {
        if (proCache.ok && proCache.exp > Date.now()) {
          const fix = new vscode.CodeAction(`depmedic Pro: autofix ${ruleId}`, vscode.CodeActionKind.QuickFix);
          fix.diagnostics = [d];
          fix.edit = autofixEdit(doc, d.range, ruleId);
          if (fix.edit) {
            fix.isPreferred = true;
            acts.push(fix);
          }
        } else {
          const lock = new vscode.CodeAction(`depmedic Pro: unlock autofix ($5/mo)`, vscode.CodeActionKind.QuickFix);
          lock.command = { command: 'vscode.open', title: 'Unlock', arguments: [vscode.Uri.parse('https://buy.polar.sh/polar_cl_SUzmX5RCQCV8MJV3dDEBFMu3MGWu2WQhzZ1s02ZhK09')] };
          lock.diagnostics = [d];
          acts.push(lock);
        }
      }
    }
    return acts;
  }
}

function autofixEdit(doc, range, ruleId) {
  const edit = new vscode.WorkspaceEdit();
  const line = doc.lineAt(range.start.line);
  const indent = (line.text.match(/^\s*/) || [''])[0];
  const after = new vscode.Position(line.range.end.line + 1, 0);
  switch (ruleId) {
    case 'missing-timeout':
      edit.insert(doc.uri, after, `${indent}  timeout-minutes: 30\n`);
      return edit;
    case 'missing-concurrency':
      edit.insert(doc.uri, after, `${indent}concurrency:\n${indent}  group: \${{ github.workflow }}-\${{ github.ref }}\n${indent}  cancel-in-progress: true\n`);
      return edit;
    case 'token-permissions':
      edit.insert(doc.uri, after, `${indent}permissions:\n${indent}  contents: read\n`);
      return edit;
    case 'artifact-no-expiration':
      edit.insert(doc.uri, after, `${indent}    retention-days: 7\n`);
      return edit;
    case 'missing-fetch-depth':
      edit.insert(doc.uri, after, `${indent}  with:\n${indent}    fetch-depth: 0\n`);
      return edit;
    default:
      return null;
  }
}

async function fixAll(context) {
  if (!(proCache.ok && proCache.exp > Date.now())) {
    const action = await vscode.window.showInformationMessage(
      'depmedic Pro is required for autofix ($5/mo). Continue?',
      'Get Pro', 'Cancel'
    );
    if (action === 'Get Pro') {
      vscode.env.openExternal(vscode.Uri.parse('https://buy.polar.sh/polar_cl_SUzmX5RCQCV8MJV3dDEBFMu3MGWu2WQhzZ1s02ZhK09'));
    }
    return;
  }
  vscode.window.showInformationMessage('depmedic Pro: place cursor on a finding and use the lightbulb to apply per-rule fixes. Bulk fix coming.');
}

async function openCursorRules(context) {
  if (!(proCache.ok && proCache.exp > Date.now())) {
    vscode.window.showInformationMessage('depmedic Pro unlocks the bundled Cursor Rules Pack. Get Pro at https://buy.polar.sh/polar_cl_SUzmX5RCQCV8MJV3dDEBFMu3MGWu2WQhzZ1s02ZhK09');
    return;
  }
  vscode.env.openExternal(vscode.Uri.parse('https://depmedicdev-byte.github.io/cursor-rules-pack.html'));
}

async function validateLicenseInBackground(context) {
  const cfg = vscode.workspace.getConfiguration('depmedic');
  const key = (cfg.get('proLicenseKey', '') || '').trim();
  if (!key) {
    proCache = { ok: false, exp: 0 };
    await context.globalState.update(PRO_CACHE_KEY, proCache);
    return;
  }
  if (proCache.exp > Date.now() && proCache.key === key) return;
  try {
    const r = await fetch(LICENSE_VALIDATE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    if (r.ok) {
      const j = await r.json();
      proCache = { ok: !!j.valid, exp: Date.now() + PRO_CACHE_TTL_MS, key };
    } else {
      proCache = { ok: false, exp: Date.now() + 60 * 60 * 1000, key };
    }
  } catch {
    proCache = { ok: false, exp: Date.now() + 60 * 60 * 1000, key };
  }
  await context.globalState.update(PRO_CACHE_KEY, proCache);
}

function deactivate() {
  if (diagCollection) diagCollection.dispose();
}

module.exports = { activate, deactivate };
