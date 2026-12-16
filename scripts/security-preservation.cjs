'use strict';
// Read-only preservation evidence. Never prints rows, object names, or credentials.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const refs = Object.freeze({ staging: 'beoutmqttgfyyzndcdxu', production: 'iarfxjhahzbhncsaohbg' });
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const root = path.resolve(__dirname, '..');

function databaseTarget(value, environment) {
  let url;
  try { url = new URL(value); } catch { throw Error('A PostgreSQL evidence connection is required.'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.search || url.hash) throw Error('PostgreSQL URLs cannot contain connection overrides.');
  const database = decodeURIComponent(url.pathname.slice(1));
  if (environment === 'local') {
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !['auris360_migration_replay', 'auris360_security_recovery'].includes(database)) throw Error('Local evidence requires a named disposable localhost database.');
  } else {
    const ref = refs[environment];
    const direct = ref && url.hostname === 'db.' + ref + '.supabase.co';
    const pooler = ref && /^[a-z0-9.-]+\.pooler\.supabase\.com$/.test(url.hostname) && decodeURIComponent(url.username) === 'postgres.' + ref;
    if ((!direct && !pooler) || database !== 'postgres') throw Error('Evidence connection does not match the selected Supabase environment.');
  }
  return { url, database, environment };
}

function pgEnvironment(target, inherited = process.env) {
  const url = target.url;
  return { ...inherited, PGHOST: url.hostname.replace(/^\[|\]$/g, ''), PGHOSTADDR: '', PGPORT: url.port || '5432',
    PGDATABASE: target.database, PGUSER: decodeURIComponent(url.username || 'postgres'), PGPASSWORD: decodeURIComponent(url.password),
    PGSERVICE: '', PGSERVICEFILE: '', PGOPTIONS: '', PGSSLMODE: target.environment === 'local' ? 'disable' : 'verify-full',
    PGCONNECT_TIMEOUT: '15', PGAPPNAME: 'auris360-read-only-security-evidence' };
}

function snapshotSql(schemas = ['public', 'auth', 'storage']) {
  if (!Array.isArray(schemas) || !schemas.length || schemas.some(value => !['public', 'auth', 'storage'].includes(value)) || new Set(schemas).size !== schemas.length) throw Error('Only unique public, auth and storage schema names are supported.');
  const list = schemas.map(value => "'" + value + "'").join(',');
  // Each row is SHA256 hashed inside PostgreSQL; only an aggregate leaves the DB.
  // Sorted hashes preserve duplicates and ignore physical row order. One repeatable
  // read snapshot covers inventory, column definitions, and every selected row.
  return `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '10min';
SET LOCAL lock_timeout = '5s';
SET LOCAL row_security = off;
SET LOCAL search_path = pg_catalog;
SET LOCAL timezone = 'UTC';
SET LOCAL DateStyle = 'ISO, YMD';
SET LOCAL IntervalStyle = 'postgres';
SET LOCAL extra_float_digits = 3;
SELECT format($query$
SELECT jsonb_build_object('kind','table','schema',%L,'table',%L,
 'columns_sha256',%L,'rows',count(*)::text,
 'content_sha256',encode(sha256(convert_to(coalesce(string_agg(row_hash,'' ORDER BY row_hash COLLATE "C"),''),'UTF8')),'hex'))::text
FROM (SELECT encode(sha256(convert_to(to_jsonb(row_value)::text,'UTF8')),'hex') row_hash FROM %I.%I row_value) rows_to_hash;
$query$,n.nspname,c.relname,
 (SELECT encode(sha256(convert_to(string_agg(a.attname||':'||format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text,'|' ORDER BY a.attnum),'UTF8')),'hex') FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
 n.nspname,c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN (${list}) AND c.relkind IN ('r','p') AND NOT c.relispartition
ORDER BY n.nspname,c.relname
\\gexec
SELECT format('SELECT jsonb_build_object(''kind'',''sequence'',''schema'',%L,''sequence'',%L,''last_value'',last_value::text,''is_called'',is_called)::text FROM %I.%I;',n.nspname,c.relname,n.nspname,c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN (${list}) AND c.relkind='S' ORDER BY n.nspname,c.relname
\\gexec
SELECT jsonb_build_object('kind','snapshot','read_only',current_setting('transaction_read_only')='on','all_schemas_present',(SELECT count(*) FROM pg_namespace WHERE nspname IN (${list}))=${schemas.length},'captured_at',transaction_timestamp(),'schemas',jsonb_build_array(${list}))::text;
ROLLBACK;
`;
}

function captureDatabase(value, environment, options = {}) {
  const target = databaseTarget(value, environment);
  const result = (options.spawnSync || spawnSync)(options.psql || process.env.PSQL_COMMAND || 'psql',
    ['--no-psqlrc', '--no-password', '--set', 'ON_ERROR_STOP=1', '--quiet', '--tuples-only', '--no-align', '--file', '-'],
    { cwd: root, input: snapshotSql(options.schemas), encoding: 'utf8', env: pgEnvironment(target), windowsHide: true, timeout: 30 * 60 * 1000, maxBuffer: 32 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw Error('Read-only database capture failed; no row or connection diagnostics were retained. Check PostgreSQL tooling, TLS and access.');
  let rows;
  try { rows = result.stdout.trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)); } catch { throw Error('Database evidence returned an invalid response.'); }
  const metadata = rows.filter(row => row.kind === 'snapshot');
  const tables = rows.filter(row => row.kind === 'table');
  const sequences = rows.filter(row => row.kind === 'sequence');
  if (metadata.length !== 1 || !metadata[0].read_only || !metadata[0].all_schemas_present || !tables.length || rows.length !== tables.length + sequences.length + 1) throw Error('Database evidence is incomplete or was not read-only.');
  const keys = new Set();
  for (const row of tables) {
    const key = row.schema + '.' + row.table;
    if (keys.has(key) || !metadata[0].schemas.includes(row.schema) || !/^\d+$/.test(row.rows) || !/^[a-f0-9]{64}$/.test(row.content_sha256) || !/^[a-f0-9]{64}$/.test(row.columns_sha256)) throw Error('Database evidence contains an invalid or duplicate table.');
    keys.add(key); delete row.kind;
  }
  for (const row of sequences) {
    const key = row.schema + '.' + row.sequence;
    if (keys.has(key) || !metadata[0].schemas.includes(row.schema) || !/^-?\d+$/.test(row.last_value) || typeof row.is_called !== 'boolean') throw Error('Invalid sequence evidence.');
    keys.add(key); delete row.kind;
  }
  return { captured_at: metadata[0].captured_at, read_only: true, schemas: metadata[0].schemas, tables: tables.sort((a,b) => (a.schema+'.'+a.table).localeCompare(b.schema+'.'+b.table,'en')), sequences };
}

async function captureStorage(environment, key, evidenceKey, options = {}) {
  if (!refs[environment] || !key || typeof evidenceKey !== 'string' || Buffer.byteLength(evidenceKey) < 32) throw Error('Storage capture needs the selected environment, a service key and an evidence key of at least 32 bytes.');
  const request = options.fetch || fetch;
  const base = 'https://' + refs[environment] + '.supabase.co/storage/v1/';
  const token = value => crypto.createHmac('sha256', evidenceKey).update(value).digest('hex');
  const headers = { apikey: key, Authorization: 'Bearer ' + key };
  const pageSize=options.pageSize||1000;
  if(!Number.isInteger(pageSize)||pageSize<1||pageSize>1000)throw Error('Storage evidence page size must be between 1 and 1000.');
  async function read(endpoint, init = {}, consume = response => response.json()) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs || 60000);
    try {
      const response = await request(base + endpoint, { ...init, headers: { ...headers, ...init.headers }, redirect: 'error', signal: controller.signal });
      if (!response.ok) throw Error('Storage evidence request failed (HTTP ' + response.status + ').');
      return await consume(response);
    } catch (error) {
      if (/^Storage evidence/.test(error.message)) throw error;
      throw Error('Storage evidence could not be read; no endpoint, credentials or response body was retained.');
    } finally { clearTimeout(timer); }
  }
  const bucketRows = await read('bucket');
  if (!Array.isArray(bucketRows)) throw Error('Storage evidence returned invalid buckets.');
  const buckets = [], objects = [], seenBuckets = new Set(), seenObjects = new Set();
  for (const bucket of bucketRows) {
    if (typeof bucket.id !== 'string' || !bucket.id || typeof bucket.public !== 'boolean' || seenBuckets.has(bucket.id)) throw Error('Storage evidence returned an invalid or duplicate bucket.');
    seenBuckets.add(bucket.id);
    buckets.push({ bucket_token: token('bucket\0' + bucket.id), public: bucket.public === true });
    const queue = [''], seenFolders = new Set();
    while (queue.length) {
      const prefix = queue.shift();
      if (seenFolders.has(prefix)) throw Error('Storage listing repeated a folder.');
      seenFolders.add(prefix);
      for (let offset = 0;; offset += pageSize) {
        const page = await read('object/list/' + encodeURIComponent(bucket.id), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix, offset, limit: pageSize, sortBy: { column: 'name', order: 'asc' } }) });
        if (!Array.isArray(page) || page.length > pageSize) throw Error('Storage evidence returned an invalid object page.');
        for (const entry of page) {
          if (typeof entry.name !== 'string' || !entry.name || ['.','..'].includes(entry.name) || entry.name.includes('/')) throw Error('Storage evidence returned an invalid object name.');
          const name = prefix ? prefix + '/' + entry.name : entry.name;
          if (entry.id == null) { queue.push(name); continue; }
          const objectToken = token('object\0' + bucket.id + '\0' + name);
          if (seenObjects.has(objectToken)) throw Error('Storage evidence repeated an object; retry in a quiet capture window.');
          seenObjects.add(objectToken);
          const content = await read('object/authenticated/' + encodeURIComponent(bucket.id) + '/' + name.split('/').map(encodeURIComponent).join('/'), {}, async response => {
            const hash = crypto.createHash('sha256'); let bytes = 0;
            if (!response.body) throw Error('Storage evidence did not include object bytes.');
            for await (const chunk of response.body) { hash.update(chunk); bytes += chunk.byteLength; }
            return { bytes, sha256: hash.digest('hex') };
          });
          const declaredSize = entry.metadata && entry.metadata.size;
          if (declaredSize != null && (!Number.isSafeInteger(Number(declaredSize)) || Number(declaredSize) !== content.bytes)) throw Error('Storage object changed during capture or its size could not be verified.');
          objects.push({ bucket_token: token('bucket\0' + bucket.id), path_token: objectToken, bytes: content.bytes, content_sha256: content.sha256 });
        }
        if (page.length < pageSize) break;
      }
    }
  }
  return { captured_at: new Date().toISOString(), read_only: true, path_protection: 'HMAC-SHA256', evidence_key_id: sha(evidenceKey).slice(0,16),
    buckets: buckets.sort((a,b) => a.bucket_token.localeCompare(b.bucket_token)), objects: objects.sort((a,b) => a.path_token.localeCompare(b.path_token)),
    consistency: 'API listing and bytes are not one atomic snapshot; pair with storage metadata and use a quiet capture window.' };
}

function compareSnapshots(before, after, options = {}) {
  if (before?.format_version !== 1 || after?.format_version !== 1) throw Error('Unsupported preservation evidence format.');
  for(const evidence of [before,after]){
    const database=evidence.database;
    if(!database?.read_only||!Array.isArray(database.schemas)||!database.schemas.length||!Array.isArray(database.tables)||!database.tables.length||!Array.isArray(database.sequences))throw Error('Complete read-only database evidence is required.');
    snapshotSql(database.schemas);
    for(const table of database.tables)if(!database.schemas.includes(table.schema)||typeof table.table!=='string'||!table.table||!/^\d+$/.test(table.rows)||!/^[a-f0-9]{64}$/.test(table.content_sha256)||!/^[a-f0-9]{64}$/.test(table.columns_sha256))throw Error('Invalid table preservation evidence.');
    for(const sequence of database.sequences)if(!database.schemas.includes(sequence.schema)||typeof sequence.sequence!=='string'||!/^-?\d+$/.test(sequence.last_value)||typeof sequence.is_called!=='boolean')throw Error('Invalid sequence preservation evidence.');
  }
  if(JSON.stringify([...before.database.schemas].sort())!==JSON.stringify([...after.database.schemas].sort()))throw Error('Before and after evidence must cover the same schemas.');
  if (!options.restore && before.environment !== after.environment) throw Error('Before and after evidence must describe the same environment.');
  const issues = [];
  function compareCollection(left, right, key, label, fields) {
    if (!Array.isArray(left) || !Array.isArray(right)) { issues.push({ kind: label, result: 'not_captured' }); return; }
    const map = values => { const result = new Map(); for (const item of values) { const id = key(item); if (result.has(id)) throw Error('Duplicate identity in preservation evidence.'); result.set(id,item); } return result; };
    const a = map(left), b = map(right);
    for (const id of new Set([...a.keys(),...b.keys()])) {
      if (!a.has(id) || !b.has(id)) issues.push({ kind: label, identity: id, result: a.has(id) ? 'missing' : 'added' });
      else { const changed = fields.filter(field => a.get(id)[field] !== b.get(id)[field]); if (changed.length) issues.push({ kind: label, identity: id, result: 'changed', fields: changed }); }
    }
  }
  compareCollection(before.database?.tables,after.database?.tables,item => item.schema+'.'+item.table,'table',['rows','content_sha256','columns_sha256']);
  compareCollection(before.database?.sequences,after.database?.sequences,item => item.schema+'.'+item.sequence,'sequence',['last_value','is_called']);
  if (!options.databaseOnly) {
    if (!before.storage || !after.storage || before.storage.evidence_key_id !== after.storage.evidence_key_id) issues.push({ kind: 'storage', result: 'missing_or_different_evidence_key' });
    else {
      compareCollection(before.storage.buckets,after.storage.buckets,item=>item.bucket_token,'bucket',options.allowBucketVisibilityChange ? [] : ['public']);
      compareCollection(before.storage.objects,after.storage.objects,item=>item.path_token,'object',['bucket_token','bytes','content_sha256']);
    }
  }
  return { format_version: 1, verified_at: new Date().toISOString(), result: issues.length ? 'failed' : 'passed',
    database_only: options.databaseOnly === true, bucket_visibility_compared: options.allowBucketVisibilityChange !== true,
    issues, limits: 'Content preservation evidence does not prove RLS, permissions, application behavior, a platform backup or a complete disaster recovery.' };
}

function privateWrite(file, value) {
  const target = path.resolve(file);
  // Exclusive creation prevents accidentally destroying the only baseline.
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(value,null,2)+'\n', { flag: 'wx', mode: 0o600 });
}

async function main(args = process.argv.slice(2)) {
  const option = name => { const index = args.indexOf(name); return index < 0 ? undefined : args[index+1]; };
  if (args[0] === 'sql') { process.stdout.write(snapshotSql()); return; }
  const output = option('--out'); if (!output) throw Error('--out must identify a new private evidence file.');
  if (args[0] === 'capture') {
    const environment = option('--environment');
    const database = captureDatabase(process.env.SECURITY_SNAPSHOT_DATABASE_URL, environment);
    const storage = args.includes('--database-only') ? null : await captureStorage(environment,process.env.SECURITY_SNAPSHOT_SERVICE_KEY,process.env.SECURITY_EVIDENCE_KEY);
    if (storage) {
      const afterStorage=captureDatabase(process.env.SECURITY_SNAPSHOT_DATABASE_URL,environment,{schemas:['storage']});
      const priorStorage={...database,tables:database.tables.filter(row=>row.schema==='storage'),sequences:database.sequences.filter(row=>row.schema==='storage')};
      const check=compareSnapshots({format_version:1,environment,database:priorStorage},{format_version:1,environment,database:afterStorage},{databaseOnly:true});
      if(check.result!=='passed')throw Error('Storage metadata changed during capture. Retry in a quiet window.');
      storage.metadata_stable_during_capture=true;
    }
    privateWrite(output,{ format_version:1, environment, database, storage, limitations: storage ? [] : ['Storage bytes were not captured.'] });
    console.log('Read-only preservation evidence saved; no record data or credentials were printed.');
  } else if (args[0] === 'compare') {
    const load = name => JSON.parse(fs.readFileSync(option(name),'utf8'));
    const result = compareSnapshots(load('--before'),load('--after'),{ databaseOnly:args.includes('--database-only'),allowBucketVisibilityChange:args.includes('--allow-bucket-visibility-change') });
    privateWrite(output,result); console.log('Preservation comparison: '+result.result+'.'); if (result.result !== 'passed') process.exitCode=1;
  } else throw Error('Use capture, compare or sql.');
}

module.exports = { refs, sha, databaseTarget, pgEnvironment, snapshotSql, captureDatabase, captureStorage, compareSnapshots, privateWrite };
if (require.main===module) main().catch(()=>{ console.error('Security preservation could not complete. Check private configuration, read access and evidence paths; no remote diagnostics were printed.'); process.exitCode=1; });
