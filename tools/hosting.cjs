'use strict';
// Root index.html is historical. It is never a build input.
// Offline: pipe the approved private FB_CONFIG declaration (including LF) to
// node tools/hosting.cjs build. No deployment or network calls are made.
// Never paste the declaration into a command or put it in this repository.
// For a new release, independently review and update all affected digests.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const output = path.join(root, '.hosting-build');
const marker = Buffer.from("const FB_CONFIG = (() => { throw new Error('Local Firebase configuration required'); })(); /* PRIVATE_CONFIG */\n");
const approved = {
  'apple-touch-icon.png': '7bbade6ac0b9cfeafa2b72edf486112dcce8e905d3bdb7522ddb94c2ed6498a9',
  'index.html': 'e4fe0e0ccb3016c4b64c172efde180489a118700a319641037575ec8bc749c27',
  'logo.png': 'fea90a539fd37f5e6a16773031fc935258a91e2d0fccfbab30ed2d45ebaf32d5',
  'manifest.json': '4b7c4c3e9b170d85c1b3a19b5e7d14715f14b85a556aa1762568bf3176731043',
  'og-use.png': 'ef1193b2426da8692c9074e202fb389f3d49b4461d190b967bc1efa9c447e24f'
};
function requireValid(ok) {
  if (!ok) throw new Error();
}
function checked(data, digest) {
  requireValid(crypto.createHash('sha256').update(data).digest('hex') === digest);
  return data;
}
function read(file, digest) {
  const stat = fs.lstatSync(file);
  requireValid(stat.isFile() && stat.nlink === 1 && fs.realpathSync(file) === file);
  return checked(fs.readFileSync(file), digest);
}
function verify(dir) {
  const stat = fs.lstatSync(dir);
  requireValid(stat.isDirectory() && fs.realpathSync(dir) === dir);
  const names = Object.keys(approved);
  requireValid(fs.readdirSync(dir).length === names.length);
  for (const f of names) read(path.join(dir, f), approved[f]);
}
function build(template) {
  requireValid(!process.stdin.isTTY && !fs.existsSync(output));
  const pos = template.indexOf(marker);
  requireValid(pos >= 0 && pos === template.lastIndexOf(marker));
  const config = fs.readFileSync(0);
  requireValid(config.length > 0 && config.length < 8192);
  const html = checked(Buffer.concat([
    template.subarray(0, pos), config, template.subarray(pos + marker.length)
  ]), approved['index.html']);
  const tmp = fs.mkdtempSync(output + '.tmp-');
  try {
    for (const name of Object.keys(approved)) {
      const data = name === 'index.html' ? html : read(path.join(root, name), approved[name]);
      fs.writeFileSync(path.join(tmp, name), data, {flag: 'wx', mode: 0o600});
    }
    verify(tmp);
    fs.renameSync(tmp, output);
  } finally {
    if (fs.existsSync(tmp)) fs.rmSync(tmp, {recursive: true, force: true});
  }
}
try {
  process.umask(0o077);
  requireValid(process.argv.length === 3 && ['build','verify'].includes(process.argv[2]));
  if (process.env.GCLOUD_PROJECT) requireValid(process.env.GCLOUD_PROJECT === 'chingxin-tennis');
  read(path.join(root, 'firebase.json'), '7dd766b08f91aef5635ba635a42ff60cba76dcbe4027a058cbb0fbfabdeb6293');
  const template = read(path.join(root, 'web/index.template.html'), '8918cf511429d373187c13ec2bd68420605e99c9058155411fec2f8b4396708a');
  if (process.argv[2] === 'build') build(template);
  verify(output);
  console.log('Verified five Hosting files.');
} catch {
  console.error('Hosting blocked. Check the approved inputs and isolated output.');
  process.exitCode = 1;
}
