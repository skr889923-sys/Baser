const { execFileSync } = require('node:child_process');
const { readFileSync, existsSync, writeFileSync } = require('node:fs');

function build(field) {
  const output = field ? 'dist/field' : 'dist';
  const prefix = field ? '/field' : '';
  // Metro can reuse modules with a previous export's inlined backend or trial flags.
  execFileSync(process.execPath, [require.resolve('expo/bin/cli'), 'export', '-p', 'web', '--clear', '--output-dir', output], {
    stdio: 'inherit',
    env: { ...process.env, EXPO_PUBLIC_CAMPUS_WEB: field ? '1' : '0' },
  });
  const html = readFileSync(output + '/index.html', 'utf8');
  const src = html.match(/src="([^"]*\/_expo\/static\/js\/web\/index-[^"]+\.js)"/)?.[1];
  if (!src?.startsWith(prefix + '/_expo/') || !existsSync('dist' + src)) throw Error('Unexpected web asset prefix ' + src);
  const bundle = readFileSync('dist' + src, 'utf8');
  for (const name of ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY']) {
    if (process.env[name] && !bundle.includes(process.env[name])) throw Error('Web bundle does not match ' + name);
  }
  if (field) {
    const manifest = JSON.parse(readFileSync('public/manifest.webmanifest','utf8'));
    writeFileSync(output + '/manifest.webmanifest', JSON.stringify({
      ...manifest, name: 'بصير | تجربة الجامعة', short_name: 'بصير تجريبي', id: '/field/',
      start_url:'/field/', scope:'/field/', shortcuts:[],
    }));
  }
  return src;
}
if (build(false).split('/').pop() === build(true).split('/').pop()) throw Error('The field bundle must be isolated');
