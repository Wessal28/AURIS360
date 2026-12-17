const assert = require('assert');
const childProcess = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');
const node = process.execPath;
const verifier = path.join(root, 'scripts', 'verify-deployment-environment.cjs');
const productionUrl = 'https://iarfxjhahzbhncsaohbg.supabase.co';
const stagingUrl = 'https://stagingprojectref123.supabase.co';

function verify(environment, url, anonKey) {
  return childProcess.spawnSync(node, [verifier], {
    cwd: root,
    encoding: 'utf8',
    env: Object.assign({}, process.env, {
      VERCEL_ENV: environment,
      SUPABASE_URL: url || '',
      SUPABASE_ANON_KEY: anonKey || ''
    })
  });
}

assert.notStrictEqual(verify('preview', productionUrl, 'sb_publishable_preview').status, 0, 'Preview must reject the production project');
assert.notStrictEqual(verify('preview', stagingUrl, '').status, 0, 'Preview must require its staging public key');
assert.strictEqual(verify('preview', stagingUrl, 'sb_publishable_preview').status, 0, 'Preview should accept an isolated staging project');
assert.notStrictEqual(verify('production', stagingUrl, 'sb_publishable_preview').status, 0, 'Production must reject the staging project');
assert.notStrictEqual(verify('production', productionUrl, '').status, 0, 'Production must have its server-side public key for secure session restoration');
assert.notStrictEqual(verify('production', productionUrl, 'sb_secret_do_not_publish').status, 0, 'Production must reject a secret key in the public-key field');
assert.strictEqual(verify('production', productionUrl, 'sb_publishable_production').status, 0, 'Production accepts its approved project and a public key');

const runtimeHandler = require('../api/runtime-config.js');

function invokeRuntimeConfig(environment, url, anonKey, serviceKey) {
  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_KEY: process.env.SUPABASE_SERVICE_KEY
  };
  Object.assign(process.env, {
    VERCEL_ENV: environment,
    SUPABASE_URL: url,
    SUPABASE_ANON_KEY: anonKey || '',
    SUPABASE_SERVICE_KEY: serviceKey || ''
  });
  const result = { headers: {}, statusCode: 0, body: '' };
  const res = {
    setHeader(name, value) { result.headers[name] = value; },
    status(code) { result.statusCode = code; return this; },
    end(body) { result.body = String(body || ''); return result; }
  };
  runtimeHandler({ method: 'GET' }, res);
  for (const [name, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
  return result;
}

const blocked = invokeRuntimeConfig('preview', productionUrl, 'sb_publishable_preview', 'DO_NOT_EXPOSE_SERVICE');
assert.match(blocked.body, /production data project is blocked/i);
assert.doesNotMatch(blocked.body, /DO_NOT_EXPOSE_SERVICE/, 'runtime configuration must never expose the service key');

const allowed = invokeRuntimeConfig('preview', stagingUrl, 'sb_publishable_preview', 'DO_NOT_EXPOSE_SERVICE');
assert.match(allowed.body, /stagingprojectref123/);
assert.match(allowed.body, /sb_publishable_preview/);
assert.doesNotMatch(allowed.body, /DO_NOT_EXPOSE_SERVICE/, 'runtime configuration must expose only the public key');

const index = require('fs').readFileSync(path.join(root, 'index.html'), 'utf8');
const core = require('fs').readFileSync(path.join(root, 'auris-core.js'), 'utf8');
const vercel = JSON.parse(require('fs').readFileSync(path.join(root, 'vercel.json'), 'utf8'));
assert(index.indexOf('/api/runtime-config') < index.indexOf('auris-core.js'), 'runtime configuration must load before the application core');
assert.match(core, /window\.__AURIS_RUNTIME_CONFIG__/);
assert.match(core, /AURIS_RUNTIME_CONFIG_READY/);
assert.match(core, /AURIS_IS_APPROVED_PRODUCTION_RUNTIME/);
assert.match(core, /aurisRequireRuntimeConfiguration\(\)/);
assert.match(core, /environment:function\(\)\{return String\(AURIS_RUNTIME_CONFIG\.environment\|\|'unconfigured'\);\}/, 'the governed Integrations display must reflect the active environment without exposing an API key');
assert.strictEqual(vercel.buildCommand, 'pnpm run vercel-build', 'Vercel must use its detected pnpm package manager and enforce the deployment boundary before publishing a build');
assert.strictEqual(vercel.outputDirectory, 'public', 'Vercel must publish only the generated allowlisted static bundle');
const packageJson = JSON.parse(require('fs').readFileSync(path.join(root, 'package.json'), 'utf8'));
assert.match(packageJson.scripts['vercel-build'], /prepare-vercel-output\.cjs/, 'Vercel build must prepare the allowlisted public bundle');
const outputBuilder = require('fs').readFileSync(path.join(root, 'scripts', 'prepare-vercel-output.cjs'), 'utf8');
assert.match(outputBuilder, /AURIS_SW_ASSET_MANIFEST/, 'Deployment bundle must derive from the verified offline asset manifest');
assert.match(outputBuilder, /forbiddenExtensions/, 'Deployment bundle must reject repository-only file types');

console.log('Deployment environment isolation contract passed.');
