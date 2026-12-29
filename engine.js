/* Virtual file system: a tree of {t:'d',c:{}} and {t:'f',d:'text'} nodes. */
(function(){
'use strict';
class FSError extends Error { constructor(code, path){ super(code + ': ' + path); this.code = code; this.path = path; } }
class FS {
  constructor(kind, root){ this.kind = kind; this.win = kind === 'win'; this.root = root || FS.seed(kind); }
  static dir(c){ return {t: 'd', c: c || {}, m: Date.now()}; }
  static file(d, x){ const f = {t: 'f', d: d || '', m: Date.now()}; if(x) f.x = true; return f; }
  static seed(kind){
    const D = FS.dir, F = FS.file;
    const home = () => D({Documents: D({'notes.txt': F('Shopping list:\napples\nbread\nmilk\ncoffee\n')}), Downloads: D(), Desktop: D(), projects: D(), 'welcome.txt': F('Welcome to the Shell Playground!\nTry: ls, cat welcome.txt, mkdir demo\n'), '.gitconfig': F('[user]\n\tname = Playground User\n\temail = user@example.com\n')});
    if(kind === 'linux'){
      const h = home(); h.c.projects.c['readme.md'] = F('# My project\n'); h.c['hello.sh'] = F('#!/bin/bash\nname=${1:-World}\necho "Hello, $name!"\n', true);
      return D({home: D({user: h}), tmp: D(), etc: D({hostname: F('linux\n'), 'os-release': F('NAME="Ubuntu"\nVERSION="24.04 LTS (Noble Numbat)"\nID=ubuntu\n'), passwd: F('root:x:0:0:root:/root:/bin/bash\nuser:x:1000:1000:user:/home/user:/bin/bash\n')}), var: D({log: D({'syslog': F('Dec 26 06:00:01 linux systemd[1]: Started playground.\n')})}), usr: D({bin: D(), local: D()}), bin: D(), root: D()});
    }
    if(kind === 'mac'){
      const h = home(); h.c.Documents.c['notes.txt'].d = 'Mac notes\nCmd+Space opens Spotlight\n'; h.c['hello.sh'] = F('#!/bin/zsh\nname=${1:-World}\necho "Hello, $name!"\n', true);
      return D({Users: D({user: h, Shared: D()}), Applications: D({'Safari.app': D(), 'Terminal.app': D()}), tmp: D(), etc: D({hosts: F('127.0.0.1\tlocalhost\n')}), usr: D({bin: D(), local: D()}), bin: D(), Library: D(), System: D(), private: D(), var: D()});
    }
    const h = home(); delete h.c['hello.sh']; h.c['hello.bat'] = F('@echo off\r\nset NAME=%1\r\nif "%NAME%"=="" set NAME=World\r\necho Hello, %NAME%!\r\n'); h.c['hello.ps1'] = F('param([string]$Name = "World")\nWrite-Host "Hello, $Name!"\n');
    h.c.Documents.c['notes.txt'].d = 'Windows notes\r\nWin+R opens Run\r\n';
    return D({'C:': D({Users: D({user: h, Public: D()}), Windows: D({System32: D(), Temp: D()}), 'Program Files': D(), 'Program Files (x86)': D(), Temp: D()})});
  }
  split(p){ return p.split('/').filter(Boolean); }
  key(d, name){ if(!this.win) return name in d.c ? name : null; const l = name.toLowerCase(); for(const k in d.c) if(k.toLowerCase() === l) return k; return null; }
  get(p){ let n = this.root; for(const s of this.split(p)){ if(n.t !== 'd') return null; const k = this.key(n, s); if(k === null) return null; n = n.c[k]; } return n; }
  canon(p){ const out = []; let n = this.root; for(const s of this.split(p)){ const k = n && n.t === 'd' ? this.key(n, s) : null; if(k === null){ out.push(s); n = null; } else { out.push(k); n = n.c[k]; } } return '/' + out.join('/'); }
  resolve(cwd, p){ const base = p.startsWith('/') ? [] : this.split(cwd); for(const s of p.split('/')){ if(!s || s === '.') continue; if(s === '..'){ if(base.length > (this.win ? 1 : 0)) base.pop(); } else base.push(s); } return '/' + base.join('/'); }
  parent(p){ const a = this.split(p); const name = a.pop(); return {dir: '/' + a.join('/'), name}; }
  exists(p){ return !!this.get(p); }
  isDir(p){ const n = this.get(p); return !!n && n.t === 'd'; }
  isFile(p){ const n = this.get(p); return !!n && n.t === 'f'; }
  read(p){ const n = this.get(p); if(!n) throw new FSError('ENOENT', p); if(n.t === 'd') throw new FSError('EISDIR', p); return n.d; }
  write(p, data, append){
    const {dir, name} = this.parent(p); const d = this.get(dir);
    if(!name) throw new FSError('EISDIR', p);
    if(!d) throw new FSError('ENOENT', p); if(d.t !== 'd') throw new FSError('ENOTDIR', p);
    const k = this.key(d, name);
    if(k !== null){ const n = d.c[k]; if(n.t === 'd') throw new FSError('EISDIR', p); n.d = append ? n.d + data : data; n.m = Date.now(); }
    else d.c[name] = FS.file(data); d.m = Date.now();
  }
  mkdir(p, parents){
    const parts = this.split(p); let n = this.root, cur = '';
    for(let i = 0; i < parts.length; i++){
      const k = this.key(n, parts[i]); cur += '/' + parts[i];
      if(k === null){ if(i < parts.length - 1 && !parents) throw new FSError('ENOENT', p); n.c[parts[i]] = FS.dir(); n.m = Date.now(); n = n.c[parts[i]]; }
      else { n = n.c[k]; if(n.t !== 'd') throw new FSError(i === parts.length - 1 ? 'EEXIST' : 'ENOTDIR', p); if(i === parts.length - 1 && !parents) throw new FSError('EEXIST', p); }
    }
  }
  touch(p){ const n = this.get(p); if(n) n.m = Date.now(); else this.write(p, ''); }
  rm(p, recursive){
    const {dir, name} = this.parent(p), d = this.get(dir), k = d && this.key(d, name);
    if(!d || k === null) throw new FSError('ENOENT', p);
    const n = d.c[k]; if(n.t === 'd' && !recursive && Object.keys(n.c).length) throw new FSError('ENOTEMPTY', p);
    delete d.c[k]; d.m = Date.now();
  }
  list(p){ const n = this.get(p); if(!n) throw new FSError('ENOENT', p); if(n.t !== 'd') throw new FSError('ENOTDIR', p); return Object.keys(n.c).sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0); }
  clone(n){ return JSON.parse(JSON.stringify(n)); }
  copy(src, dst){
    const n = this.get(src); if(!n) throw new FSError('ENOENT', src);
    const {dir, name} = this.parent(dst), d = this.get(dir); if(!d) throw new FSError('ENOENT', dst); if(d.t !== 'd') throw new FSError('ENOTDIR', dst);
    const c = this.clone(n); c.m = Date.now(); const k = this.key(d, name); if(k !== null) delete d.c[k]; d.c[name] = c; d.m = Date.now();
  }
  move(src, dst){ this.copy(src, dst); this.rm(src, true); }
  size(n){ return n.t === 'f' ? new Blob([n.d]).size : Object.values(n.c).reduce((a, c) => a + this.size(c), 0); }
  walk(p, fn, depth){ const n = this.get(p); if(!n) return; fn(p, n); if(n.t === 'd' && (depth === undefined || depth > 0)) for(const k of this.list(p)) this.walk((p === '/' ? '' : p) + '/' + k, fn, depth === undefined ? undefined : depth - 1); }
  toJSON(){ return JSON.stringify(this.root); }
}
window.FS = FS; window.FSError = FSError;
})();
/* A small git: init, add, commit, status, log, diff, branch, checkout/switch, merge, reset, restore, rm, mv, tag, show, stash, revert, config, remote, clone */
(function(){
'use strict';
const C = {r: '\x1b[31m', g: '\x1b[32m', y: '\x1b[33m', c: '\x1b[36m', b: '\x1b[1m', x: '\x1b[0m'};
function sha1(str){
  const bytes = Array.from(new TextEncoder().encode(str)), l = bytes.length * 8;
  bytes.push(0x80); while(bytes.length % 64 !== 56) bytes.push(0);
  for(let i = 7; i >= 0; i--) bytes.push(i > 3 ? 0 : (l >>> (i * 8)) & 255);
  let h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
  const rol = (n, s) => (n << s) | (n >>> (32 - s));
  for(let o = 0; o < bytes.length; o += 64){
    const w = []; for(let i = 0; i < 16; i++) w[i] = (bytes[o + i * 4] << 24) | (bytes[o + i * 4 + 1] << 16) | (bytes[o + i * 4 + 2] << 8) | bytes[o + i * 4 + 3];
    for(let i = 16; i < 80; i++) w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for(let i = 0; i < 80; i++){
      let f, k; if(i < 20){ f = (b & c) | (~b & d); k = 0x5A827999; } else if(i < 40){ f = b ^ c ^ d; k = 0x6ED9EBA1; } else if(i < 60){ f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; } else { f = b ^ c ^ d; k = 0xCA62C1D6; }
      const t = (rol(a, 5) + f + e + k + w[i]) | 0; e = d; d = c; c = rol(b, 30); b = a; a = t;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  return [h0, h1, h2, h3, h4].map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
// ---- line diff (LCS) ----
function diffOps(a, b){
  const n = a.length, m = b.length, t = Array.from({length: n + 1}, () => new Int32Array(m + 1));
  for(let i = n - 1; i >= 0; i--) for(let j = m - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const ops = []; let i = 0, j = 0;
  while(i < n && j < m){ if(a[i] === b[j]){ ops.push([' ', a[i], i, j]); i++; j++; } else if(t[i + 1][j] >= t[i][j + 1]){ ops.push(['-', a[i], i, j]); i++; } else { ops.push(['+', b[j], i, j]); j++; } }
  while(i < n){ ops.push(['-', a[i], i, j]); i++; } while(j < m){ ops.push(['+', b[j], i, j]); j++; }
  return ops;
}
const lines = s => s === '' ? [] : s.replace(/\n$/, '').split('\n');
function unified(a, b, ctx){
  ctx = ctx === undefined ? 3 : ctx;
  const ops = diffOps(lines(a), lines(b)), out = []; const ch = ops.map((o, i) => o[0] !== ' ' ? i : -1).filter(i => i >= 0);
  if(!ch.length) return out;
  const groups = []; let g = [ch[0], ch[0]];
  for(const i of ch.slice(1)){ if(i - g[1] <= ctx * 2 + 1) g[1] = i; else { groups.push(g); g = [i, i]; } } groups.push(g);
  for(const [s, e] of groups){
    const from = Math.max(0, s - ctx), to = Math.min(ops.length - 1, e + ctx), seg = ops.slice(from, to + 1);
    const as = seg.find(o => o[0] !== '+') , bs = seg.find(o => o[0] !== '-');
    const ac = seg.filter(o => o[0] !== '+').length, bc = seg.filter(o => o[0] !== '-').length;
    const a0 = ac ? as[2] + 1 : (seg[0][2]), b0 = bc ? bs[3] + 1 : (seg[0][3]);
    out.push(C.c + '@@ -' + a0 + (ac === 1 ? '' : ',' + ac) + ' +' + b0 + (bc === 1 ? '' : ',' + bc) + ' @@' + C.x);
    for(const o of seg) out.push(o[0] === '+' ? C.g + '+' + o[1] + C.x : o[0] === '-' ? C.r + '-' + o[1] + C.x : ' ' + o[1]);
  }
  return out;
}
function merge3(base, ours, theirs, label){
  const B = lines(base), O = lines(ours), T = lines(theirs);
  const regions = (X) => { const ops = diffOps(B, X), rs = []; let cur = null; let bi = 0;
    for(const o of ops){ if(o[0] === ' '){ if(cur){ rs.push(cur); cur = null; } bi = o[2] + 1; } else { if(!cur) cur = {s: o[2], e: o[2], t: []}; if(o[0] === '-') cur.e = o[2] + 1; else cur.t.push(o[1]); if(o[0] === '+' && cur.e < cur.s) cur.e = cur.s; } }
    if(cur) rs.push(cur); return rs; };
  const ro = regions(O), rt = regions(T), out = []; let conflict = false, bi = 0, i = 0, j = 0;
  const take = (to) => { while(bi < to) out.push(B[bi++]); };
  while(i < ro.length || j < rt.length){
    const a = ro[i], b = rt[j];
    if(a && (!b || a.e < b.s || (a.e === b.s && a.s < a.e && b.s < b.e && false))){ take(a.s); out.push(...a.t); bi = a.e; i++; continue; }
    if(b && (!a || b.e < a.s)){ take(b.s); out.push(...b.t); bi = b.e; j++; continue; }
    const s = Math.min(a.s, b.s), e = Math.max(a.e, b.e); take(s);
    if(a.s === b.s && a.e === b.e && a.t.join('\n') === b.t.join('\n')) out.push(...a.t);
    else { conflict = true; out.push('<<<<<<< HEAD', ...O.slice(Math.max(0, a.s - (s - a.s) * 0), 0)); const oSeg = [...B.slice(s, a.s), ...a.t, ...B.slice(a.e, e)], tSeg = [...B.slice(s, b.s), ...b.t, ...B.slice(b.e, e)]; out.push(...oSeg, '=======', ...tSeg, '>>>>>>> ' + label); }
    bi = e; i++; j++;
  }
  take(B.length);
  return {text: out.length ? out.join('\n') + '\n' : '', conflict};
}
const dstr = ts => { const d = new Date(ts), p = n => String(Math.abs(n)).padStart(2, '0'), o = -d.getTimezoneOffset(), q = d.toString().split(' '); return q[0] + ' ' + q[1] + ' ' + (+q[2]) + ' ' + q[4] + ' ' + q[3] + ' ' + (o < 0 ? '-' : '+') + p(Math.floor(Math.abs(o) / 60)) + p(Math.abs(o) % 60); };

function run(args, c){
  const fs = c.fs, out = c.out, err = c.err;
  const fatal = m => { err('fatal: ' + m + '\n'); return 128; };
  const sub = args[0], rest = args.slice(1);
  if(!sub || sub === 'help' || sub === '--help' || sub === '-h') { out(`usage: git [--version] [--help] <command> [<args>]\n\nstart a working area\n   init       Create an empty Git repository\n   clone      Clone a (local) repository into a new directory\n\nwork on the current change\n   add        Add file contents to the index\n   mv         Move or rename a file\n   restore    Restore working tree files\n   rm         Remove files from the working tree and the index\n\nexamine the history and state\n   diff       Show changes between commits and the working tree\n   log        Show commit logs\n   show       Show various types of objects\n   status     Show the working tree status\n\ngrow, mark and tweak your history\n   branch     List, create, or delete branches\n   commit     Record changes to the repository\n   merge      Join two or more development histories together\n   reset      Reset current HEAD to the specified state\n   switch     Switch branches\n   checkout   Switch branches or restore working tree files\n   tag        Create, list or delete tags\n   stash      Stash the changes in a dirty working directory\n   revert     Revert some existing commits\n\nconfig and remotes\n   config     Get and set repository or global options\n   remote     Manage set of tracked repositories\n`); return 0; }
  if(sub === '--version' || sub === 'version'){ out('git version 2.43.0\n'); return 0; }
  const home = c.home, gpath = home + '/.gitconfig';
  const parseIni = t => { const o = {}; let sec = ''; for(const l of t.split(/\r?\n/)){ const m = /^\[(.+)\]$/.exec(l.trim()); if(m) sec = m[1].toLowerCase(); else if(/=/.test(l)) { const [k, ...v] = l.split('='); o[sec + '.' + k.trim().toLowerCase()] = v.join('=').trim(); } } return o; };
  const writeIni = o => { const secs = {}; for(const k in o){ const i = k.indexOf('.'); (secs[k.slice(0, i)] = secs[k.slice(0, i)] || []).push('\t' + k.slice(i + 1) + ' = ' + o[k]); } return Object.keys(secs).map(s => '[' + s + ']\n' + secs[s].join('\n')).join('\n') + '\n'; };
  const gconf = () => fs.isFile(gpath) ? parseIni(fs.read(gpath)) : {};
  // repo discovery
  let root = null; { let p = c.cwd; for(;;){ if(fs.isDir(p + '/.git')){ root = p; break; } const a = fs.split(p); if(a.length <= (fs.win ? 1 : 0)) break; a.pop(); p = '/' + a.join('/'); } }
  if(sub === 'config'){
    const glob = rest.includes('--global'); const a = rest.filter(x => !x.startsWith('--'));
    if(!glob && !root && !rest.includes('--list') && !rest.includes('-l') && a.length > 1) return fatal('not in a git directory');
    const rp0 = root + '/.git/state.json', st = glob || !root ? null : JSON.parse(fs.read(rp0)); const save = s => fs.write(rp0, JSON.stringify(s)); let o = glob || !root ? gconf() : st.config;
    if(rest.includes('--list') || rest.includes('-l')){ const all = Object.assign({}, gconf(), root ? JSON.parse(fs.read(root + '/.git/state.json')).config : {}); Object.keys(all).forEach(k => out(k + '=' + all[k] + '\n')); return 0; }
    if(a.length === 1){ const v = o[a[0].toLowerCase()] !== undefined ? o[a[0].toLowerCase()] : (!glob && gconf()[a[0].toLowerCase()]); if(v === undefined || v === false) return 1; out(v + '\n'); return 0; }
    if(a.length >= 2){ o[a[0].toLowerCase()] = a.slice(1).join(' '); if(glob || !root) fs.write(gpath, writeIni(o)); else save(st); return 0; }
    err('usage: git config [--global] <name> [<value>]\n'); return 129;
  }
  if(sub === 'init'){
    const bi = rest.indexOf('-b'), br = bi >= 0 ? rest[bi + 1] : (rest.find(x => x.startsWith('--initial-branch=')) || '=main').split('=')[1];
    const dir = rest.filter((x, i) => !x.startsWith('-') && rest[i - 1] !== '-b')[0]; const target = dir ? c.res(dir) : c.cwd;
    try { if(dir) fs.mkdir(target, true); } catch(e){}
    const again = fs.isDir(target + '/.git');
    fs.mkdir(target + '/.git', true); const st = {head: 'refs/heads/' + br, branches: {}, commits: {}, blobs: {}, index: {}, tags: {}, stash: [], config: {}, remotes: {}, merge: null, conflicts: []};
    if(!again){ fs.write(target + '/.git/state.json', JSON.stringify(st)); fs.write(target + '/.git/HEAD', 'ref: refs/heads/' + br + '\n'); fs.write(target + '/.git/config', '[core]\n\trepositoryformatversion = 0\n'); }
    if(!rest.includes('-q') && !rest.includes('--quiet')) out((again ? 'Reinitialized existing' : 'Initialized empty') + ' Git repository in ' + c.show(target + '/.git/') + '\n'); return 0;
  }
  if(sub === 'clone'){
    const a = rest.filter(x => !x.startsWith('-')); if(!a[0]) return fatal('You must specify a repository to clone.');
    const src = c.res(a[0]); if(!fs.isDir(src + '/.git')) return fatal("repository '" + a[0] + "' does not exist (only local folders can be cloned in the playground)");
    const name = a[1] || fs.split(src).pop(); const dst = c.res(name); if(fs.exists(dst)) return fatal("destination path '" + name + "' already exists and is not an empty directory.");
    fs.copy(src, dst); const st = JSON.parse(fs.read(dst + '/.git/state.json')); st.remotes.origin = a[0]; fs.write(dst + '/.git/state.json', JSON.stringify(st)); out("Cloning into '" + name + "'...\ndone.\n"); return 0;
  }
  if(!root) return fatal('not a git repository (or any of the parent directories): .git');
  const rp = root + '/.git/state.json'; const load = () => JSON.parse(fs.read(rp)); const S = load();
  function save(s){ fs.write(rp, JSON.stringify(s || S)); }
  const conf = k => (S.config[k] !== undefined ? S.config[k] : gconf()[k]);
  const branchName = () => S.head.startsWith('refs/heads/') ? S.head.slice(11) : null;
  const headHash = () => branchName() ? S.branches[branchName()] || null : S.head;
  const treeOf = h => h ? S.commits[h].tree : {};
  const rel = p => fs.split(p).slice(fs.split(root).length).join('/');
  const abs = r => root + (r ? '/' + r : '');
  // gitignore
  const ignores = fs.isFile(root + '/.gitignore') ? fs.read(root + '/.gitignore').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#')) : [];
  const isIgn = (r, isDir) => ignores.some(pat => { let neg = false; if(pat.endsWith('/')){ pat = pat.slice(0, -1); if(!isDir && !r.split('/').slice(0, -1).includes(pat)) return false; } const anch = pat.startsWith('/'); if(anch) pat = pat.slice(1); const re = new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]') + '$'); const segs = r.split('/'); return anch ? re.test(r) || segs.slice(0, -1).some((s, i) => re.test(segs.slice(0, i + 1).join('/'))) : segs.some(s => re.test(s)); });
  function working(){ const w = {}; (function walk(p){ for(const k of fs.list(p)){ if(k === '.git' && p === root) continue; const fp = p + '/' + k, n = fs.get(fp), r = rel(fp); if(n.t === 'd'){ if(!isIgn(r, true)) walk(fp); } else if(!isIgn(r, false) || r in S.index) w[r] = n.d; } })(root); return w; }
  const blob = t => { const id = sha1('blob ' + t.length + '\0' + t); S.blobs[id] = t; return id; };
  const content = id => S.blobs[id];
  const short = h => h.slice(0, 7);
  function rev(s){
    if(s === undefined) return null; let m = /^(.*?)((?:[~^]\d*)*)$/.exec(s), base = m[1], suf = m[2];
    let h; if(base === 'HEAD' || base === '@') h = headHash(); else if(S.branches[base]) h = S.branches[base]; else if(S.tags[base]) h = S.tags[base]; else { const ms = Object.keys(S.commits).filter(x => x.startsWith(base)); if(base.length >= 4 && ms.length === 1) h = ms[0]; }
    if(!h) return null;
    for(const t of suf.match(/[~^]\d*/g) || []){ const n = t.length > 1 ? +t.slice(1) : 1; for(let i = 0; i < n; i++){ h = S.commits[h].parents[0]; if(!h) return null; } }
    return h;
  }
  const ancestors = h => { const seen = new Set(), st = [h]; while(st.length){ const x = st.pop(); if(!x || seen.has(x)) continue; seen.add(x); S.commits[x].parents.forEach(p => st.push(p)); } return seen; };
  const author = () => { const n = conf('user.name'), e = conf('user.email'); return n && e ? n + ' <' + e + '>' : null; };
  function applyTree(tree, keepUntracked){
    const cur = Object.assign({}, treeOf(headHash()), S.index);
    for(const r in cur) if(!(r in tree)){ try { fs.rm(abs(r)); } catch(e){} }
    for(const r in tree){ const p = abs(r), d = fs.parent(p).dir; fs.mkdir(d, true); fs.write(p, content(tree[r])); }
    S.index = Object.assign({}, tree);
    // remove empty directories left behind
    (function prune(p){ for(const k of fs.list(p)){ if(k === '.git' && p === root) continue; const fp = p + '/' + k; if(fs.isDir(fp)){ prune(fp); if(!fs.list(fp).length) fs.rm(fp); } } })(root);
  }
  function statusData(){
    const T = treeOf(headHash()), I = S.index, W = working(); const wid = {}; for(const r in W) wid[r] = sha1('blob ' + W[r].length + '\0' + W[r]);
    const staged = [], unstaged = [], untracked = [];
    for(const r in I){ if(!(r in T)) staged.push(['new file', r]); else if(T[r] !== I[r]) staged.push(['modified', r]); }
    for(const r in T) if(!(r in I)) staged.push(['deleted', r]);
    for(const r in I){ if(S.conflicts.includes(r)) continue; if(!(r in W)) unstaged.push(['deleted', r]); else if(wid[r] !== sha1('blob ' + content(I[r]).length + '\0' + content(I[r]))) unstaged.push(['modified', r]); }
    for(const r in W) if(!(r in I)) untracked.push(r);
    return {T, I, W, wid, staged: staged.sort((a, b) => a[1] < b[1] ? -1 : 1), unstaged: unstaged.sort((a, b) => a[1] < b[1] ? -1 : 1), untracked: untracked.sort()};
  }
  const stat = (a, b) => { let ins = 0, del = 0; diffOps(lines(a), lines(b)).forEach(o => { if(o[0] === '+') ins++; else if(o[0] === '-') del++; }); return [ins, del]; };
  const statLine = (files, ins, del) => ' ' + files + ' file' + (files === 1 ? '' : 's') + ' changed' + (ins ? ', ' + ins + ' insertion' + (ins === 1 ? '' : 's') + '(+)' : '') + (del ? ', ' + del + ' deletion' + (del === 1 ? '' : 's') + '(-)' : '') + '\n';
  function commit(msg, parents, tree){
    const ts = Date.now(), who = author(); const body = JSON.stringify({tree, parents, msg, who, ts, n: Object.keys(S.commits).length});
    const h = sha1('commit ' + body.length + '\0' + body); S.commits[h] = {tree, parents, msg, author: who, ts}; return h;
  }
  function moveHead(h){ if(branchName()) S.branches[branchName()] = h; else S.head = h; }
  const tooMany = () => err('error: pathspec did not match any file(s) known to git\n');

  switch(sub){
  case 'status': {
    const d = statusData(), short = rest.includes('-s') || rest.includes('--short');
    if(short){ const m = {}; d.staged.forEach(([k, r]) => (m[r] = m[r] || ['', ' '])[0] = k === 'new file' ? 'A' : k === 'deleted' ? 'D' : 'M'); d.unstaged.forEach(([k, r]) => (m[r] = m[r] || [' ', ''])[1] = k === 'deleted' ? 'D' : 'M'); Object.keys(m).sort().forEach(r => out((m[r][0] || ' ') + (m[r][1] || ' ') + ' ' + r + '\n')); d.untracked.forEach(r => out(C.r + '??' + C.x + ' ' + r + '\n')); return 0; }
    out(branchName() ? 'On branch ' + branchName() + '\n' : 'HEAD detached at ' + short(S.head) + '\n');
    if(!headHash()) out('\nNo commits yet\n');
    if(S.conflicts.length){ out('\nYou have unmerged paths.\n  (fix conflicts and run "git commit")\n  (use "git merge --abort" to abort the merge)\n\nUnmerged paths:\n  (use "git add <file>..." to mark resolution)\n'); S.conflicts.forEach(r => out('\t' + C.r + 'both modified:   ' + r + C.x + '\n')); }
    if(d.staged.length){ out('\nChanges to be committed:\n  (use "git restore --staged <file>..." to unstage)\n'); d.staged.forEach(([k, r]) => out('\t' + C.g + (k + ':').padEnd(12) + ' ' + r + C.x + '\n')); }
    if(d.unstaged.length){ out('\nChanges not staged for commit:\n  (use "git add <file>..." to update what will be committed)\n  (use "git restore <file>..." to discard changes in working directory)\n'); d.unstaged.forEach(([k, r]) => out('\t' + C.r + (k + ':').padEnd(12) + ' ' + r + C.x + '\n')); }
    if(d.untracked.length){ out('\nUntracked files:\n  (use "git add <file>..." to include in what will be committed)\n'); d.untracked.forEach(r => out('\t' + C.r + r + C.x + '\n')); }
    if(!d.staged.length && !d.unstaged.length && !d.untracked.length && !S.conflicts.length) out(headHash() ? '\nnothing to commit, working tree clean\n' : '\nnothing to commit (create/copy files and use "git add" to track)\n');
    else if(!d.staged.length && !S.conflicts.length) out(d.unstaged.length ? '\nno changes added to commit (use "git add" and/or "git commit -a")\n' : '\nnothing added to commit but untracked files present (use "git add" to track)\n');
    return 0;
  }
  case 'add': {
    const all = rest.includes('-A') || rest.includes('--all') || rest.includes('.') && false; const paths = rest.filter(x => !x.startsWith('-'));
    if(!paths.length && !all){ out('Nothing specified, nothing added.\nhint: Maybe you wanted to say \'git add .\'?\n'); return 0; }
    const W = working(); const targets = all ? [root] : paths.map(p => c.res(p));
    for(const t of targets){
      const r = rel(t); const pre = r ? r + '/' : '';
      const match = k => !r || k === r || k.startsWith(pre);
      const hits = Object.keys(W).filter(match), gone = Object.keys(S.index).filter(k => match(k) && !(k in W));
      if(!hits.length && !gone.length && !fs.exists(t)){ err("fatal: pathspec '" + c.show(t) + "' did not match any files\n"); return 128; }
      hits.forEach(k => { S.index[k] = blob(W[k]); S.conflicts = S.conflicts.filter(x => x !== k); }); gone.forEach(k => delete S.index[k]);
    }
    save(); return 0;
  }
  case 'commit': {
    const mi = rest.findIndex(x => x === '-m' || x === '-am' || x === '-a' && false); let msg = null;
    const mArgs = []; rest.forEach((x, i) => { if(x === '-m') mArgs.push(rest[i + 1]); else if(/^-[a-z]*m$/.test(x) && x !== '-m'){ mArgs.push(rest[i + 1]); } else if(x.startsWith('--message=')) mArgs.push(x.slice(10)); });
    if(mArgs.length) msg = mArgs.join('\n\n');
    const flagA = rest.some(x => /^-[a-z]*a[a-z]*$/.test(x) && x !== '--amend') || rest.includes('--all'); const amend = rest.includes('--amend');
    if(!author()){ err('Author identity unknown\n\n*** Please tell me who you are.\n\nRun\n\n  git config --global user.email "you@example.com"\n  git config --global user.name "Your Name"\n\nto set your account\'s default identity.\n'); return 128; }
    if(flagA){ const W = working(); for(const r in S.index){ if(r in W) S.index[r] = blob(W[r]); else delete S.index[r]; } }
    const d = statusData();
    if(S.merge){ if(S.conflicts.length){ err('error: Committing is not possible because you have unmerged files.\n'); return 128; } const m = msg || ("Merge branch '" + S.merge.branch + "'"); const h = commit(m, [headHash(), S.merge.hash], Object.assign({}, S.index)); moveHead(h); S.merge = null; save(); out('[' + (branchName() || 'detached HEAD') + ' ' + short(h) + '] ' + m + '\n'); return 0; }
    if(amend){ const old = S.commits[headHash()]; const m = msg || old.msg; const h = commit(m, old.parents, Object.assign({}, S.index)); moveHead(h); save(); out('[' + (branchName() || 'detached HEAD') + ' ' + short(h) + '] ' + m + '\n'); return 0; }
    if(!d.staged.length){ out(statusText()); return 1; }
    if(msg === null){ err('Aborting commit due to empty commit message. (use: git commit -m "message")\n'); return 1; }
    const first = !headHash(); const h = commit(msg, first ? [] : [headHash()], Object.assign({}, S.index));
    let ins = 0, del = 0; d.staged.forEach(([k, r]) => { const [i2, d2] = stat(k === 'new file' ? '' : content(d.T[r]), k === 'deleted' ? '' : content(d.I[r])); ins += i2; del += d2; });
    moveHead(h); save();
    out('[' + (branchName() || 'detached HEAD') + ' ' + (first ? '(root-commit) ' : '') + short(h) + '] ' + msg.split('\n')[0] + '\n' + statLine(d.staged.length, ins, del));
    d.staged.filter(s => s[0] !== 'modified').forEach(([k, r]) => out(' ' + (k === 'new file' ? 'create' : 'delete') + ' mode 100644 ' + r + '\n')); return 0;
  }
  case 'log': {
    const one = rest.includes('--oneline'), graph = rest.includes('--graph'); const ni = rest.findIndex(x => /^-n\d*$/.test(x) || /^-\d+$/.test(x));
    let limit = Infinity; rest.forEach((x, i) => { if(x === '-n') limit = +rest[i + 1]; else if(/^-n?\d+$/.test(x)) limit = +x.replace('-n', '').replace('-', ''); else if(x.startsWith('--max-count=')) limit = +x.slice(12); });
    const target = rest.find(x => !x.startsWith('-') && rev(x) && !/^\d+$/.test(x)); const start = target ? rev(target) : headHash();
    if(!start){ err("fatal: your current branch '" + branchName() + "' does not have any commits yet\n"); return 128; }
    const seen = new Set(), q = [start], order = [];
    while(q.length){ q.sort((a, b) => S.commits[b].ts - S.commits[a].ts); const h = q.shift(); if(seen.has(h)) continue; seen.add(h); order.push(h); S.commits[h].parents.forEach(p => q.push(p)); }
    const refs = h => { const r = []; if(headHash() === h) r.push(branchName() ? C.c + 'HEAD -> ' + C.g + branchName() + C.x : C.c + 'HEAD' + C.x); Object.keys(S.branches).forEach(b => { if(S.branches[b] === h && b !== branchName()) r.push(C.g + b + C.x); }); Object.keys(S.tags).forEach(t => { if(S.tags[t] === h) r.push(C.y + 'tag: ' + t + C.x); }); return r.length ? ' ' + C.y + '(' + C.x + r.join(C.y + ', ' + C.x) + C.y + ')' + C.x : ''; };
    const graphize = list => { const cols = [], res = {}; const mk = (n, f) => { const ch = Array(Math.max(1, 2 * n - 1)).fill(' '); f(ch); return ch.join('').replace(/\s+$/, ''); };
      for(const h of list){ const cm = S.commits[h]; let idxs = []; cols.forEach((c, i) => { if(c === h) idxs.push(i); }); if(!idxs.length){ cols.push(h); idxs = [cols.length - 1]; } const idx = idxs[0]; for(let k = idxs.length - 1; k >= 1; k--) cols.splice(idxs[k], 1);
        const n = cols.length; const lines = [mk(n, ch => { for(let i = 0; i < n; i++) ch[2 * i] = i === idx ? '*' : '|'; }) + (cm.parents.length > 1 ? '   ' : ' ')]; const ps = cm.parents;
        if(!ps.length) cols.splice(idx, 1); else { cols[idx] = ps[0]; for(let k = 1; k < ps.length; k++){ if(!cols.includes(ps[k])){ cols.splice(idx + k, 0, ps[k]); const nn = cols.length, ni = idx + k; lines.push(mk(nn, ch => { for(let i = 0; i < nn; i++){ if(i === ni) ch[2 * i - 1] = '\\'; else ch[2 * i] = '|'; } })); } } }
        for(let again = true; again;){ again = false; for(let i = 0; i < cols.length && !again; i++) for(let j = i + 1; j < cols.length; j++) if(cols[i] === cols[j]){ const nn = cols.length; lines.push(mk(nn, ch => { for(let t = 0; t < nn; t++){ if(t === j) ch[2 * t - 1] = '/'; else ch[2 * t] = '|'; } })); cols.splice(j, 1); again = true; break; } }
        res[h] = lines; } return res; };
    const gl = graph && one ? graphize(order.slice(0, limit)) : null;
    if(gl){ order.slice(0, limit).forEach(h => { const cm = S.commits[h]; const ls = gl[h]; out(ls[0] + C.y + short(h) + C.x + refs(h) + ' ' + cm.msg.split('\n')[0] + '\n'); for(let k = 1; k < ls.length; k++) out(ls[k] + '\n'); }); return 0; }
    order.slice(0, limit).forEach((h, i) => { const cm = S.commits[h], pre = graph ? '* ' : '';
      if(one) out(pre + C.y + short(h) + C.x + refs(h) + ' ' + cm.msg.split('\n')[0] + '\n');
      else { if(i) out(graph ? '|\n' : '\n'); out(pre + C.y + 'commit ' + h + C.x + refs(h) + '\n'); if(cm.parents.length > 1) out((graph ? '| ' : '') + 'Merge: ' + cm.parents.map(short).join(' ') + '\n'); out((graph ? '| ' : '') + 'Author: ' + cm.author + '\n' + (graph ? '| ' : '') + 'Date:   ' + dstr(cm.ts) + '\n' + (graph ? '|\n' : '\n') + cm.msg.split('\n').map(l => (graph ? '|     ' : '    ') + l).join('\n') + '\n'); } });
    return 0;
  }
  case 'diff': case 'show': {
    const staged = rest.includes('--staged') || rest.includes('--cached'); const args = rest.filter(x => !x.startsWith('-')); const sepi = rest.indexOf('--'); const revs = args.filter(x => rev(x)), paths = args.filter(x => !rev(x));
    let A, B, head = '';
    if(sub === 'show'){ const h = rev(revs[0] || 'HEAD'); if(!h){ return fatal("ambiguous argument '" + (rest[0]) + "': unknown revision or path not in the working tree."); } const cm = S.commits[h]; out(C.y + 'commit ' + h + C.x + '\nAuthor: ' + cm.author + '\nDate:   ' + dstr(cm.ts) + '\n\n' + cm.msg.split('\n').map(l => '    ' + l).join('\n') + '\n\n'); A = treeOf(cm.parents[0]); B = cm.tree; }
    else if(revs.length >= 2){ A = treeOf(rev(revs[0])); B = treeOf(rev(revs[1])); }
    else if(revs.length === 1 && !staged){ A = treeOf(rev(revs[0])); const W = working(); B = {}; for(const r in W) B[r] = blob(W[r]); }
    else if(staged){ A = treeOf(rev(revs[0] || 'HEAD')); B = S.index; }
    else { A = S.index; const W = working(); B = {}; for(const r in A) if(r in W) B[r] = blob(W[r]); else B[r] = null; }
    const filt = paths.map(p => rel(c.res(p)));
    Object.keys(Object.assign({}, A, B)).sort().forEach(r => {
      if(filt.length && !filt.some(f => r === f || r.startsWith(f + '/'))) return;
      const a = A[r], b = B[r]; if(a === b) return; if(b === null && !(r in A)) return;
      const at = a ? content(a) : '', bt = b ? content(b) : ''; if(at === bt) return;
      out(C.b + 'diff --git a/' + r + ' b/' + r + C.x + '\n');
      if(!a) out(C.b + 'new file mode 100644\n'); if(!b) out(C.b + 'deleted file mode 100644\n');
      out(C.b + 'index ' + (a ? short(a) : '0000000') + '..' + (b ? short(b) : '0000000') + ' 100644\n--- ' + (a ? 'a/' + r : '/dev/null') + '\n+++ ' + (b ? 'b/' + r : '/dev/null') + C.x + '\n');
      unified(at, bt).forEach(l => out(l + '\n'));
    });
    save(); return 0;
  }
  case 'branch': { if(rest.includes('--show-current')){ out((branchName() || '') + '\n'); return 0; }
    const a = rest.filter(x => !x.startsWith('-')); const del = rest.includes('-d') || rest.includes('-D'), mv = rest.includes('-m') || rest.includes('-M');
    if(del){ for(const b of a){ if(!S.branches[b]){ err("error: branch '" + b + "' not found.\n"); return 1; } if(b === branchName()){ err("error: Cannot delete branch '" + b + "' checked out\n"); return 1; } if(!rest.includes('-D') && !ancestors(headHash()).has(S.branches[b])){ err("error: the branch '" + b + "' is not fully merged.\nIf you are sure you want to delete it, run 'git branch -D " + b + "'.\n"); return 1; } out('Deleted branch ' + b + ' (was ' + short(S.branches[b]) + ').\n'); delete S.branches[b]; } save(); return 0; }
    if(mv){ const [o, n] = a.length > 1 ? a : [branchName(), a[0]]; if(!S.branches[o] && o !== branchName()){ err("error: refname refs/heads/" + o + " not found\n"); return 1; } S.branches[n] = S.branches[o]; delete S.branches[o]; if(S.head === 'refs/heads/' + o) S.head = 'refs/heads/' + n; save(); return 0; }
    if(a.length){ if(!headHash()){ return fatal('not a valid object name: \'' + branchName() + '\''); } if(S.branches[a[0]]) return fatal("a branch named '" + a[0] + "' already exists"); const h = a[1] ? rev(a[1]) : headHash(); if(!h) return fatal('not a valid object name: \'' + a[1] + '\''); S.branches[a[0]] = h; save(); return 0; }
    const names = Object.keys(S.branches).sort(); if(!names.length && branchName()) names.push(branchName());
    const v = rest.includes('-v') || rest.includes('-vv');
    names.forEach(b => out((b === branchName() ? '* ' + C.g + b + C.x : '  ' + b) + (v && S.branches[b] ? ' ' + short(S.branches[b]) + ' ' + S.commits[S.branches[b]].msg.split('\n')[0] : '') + '\n')); return 0;
  }
  case 'checkout': case 'switch': {
    let create = rest.includes('-b') || rest.includes('-c') || rest.includes('-B') || rest.includes('--create'); const a = rest.filter(x => !x.startsWith('-') );
    if(rest.includes('--') || (sub === 'checkout' && a.length && !S.branches[a[0]] && !rev(a[0]) && !create)){ // restore files
      const paths = a.filter(x => x !== '--'); const files = rest.includes('--') ? rest.slice(rest.indexOf('--') + 1) : paths;
      for(const f of files){ const r = rel(c.res(f)); if(!(r in S.index)){ err("error: pathspec '" + f + "' did not match any file(s) known to git\n"); return 1; } fs.write(abs(r), content(S.index[r])); } return 0; }
    const name = a[0]; if(!name){ err('error: missing branch or commit argument\n'); return 129; }
    let target;
    if(create){ if(S.branches[name]) return fatal("a branch named '" + name + "' already exists"); target = a[1] ? rev(a[1]) : headHash(); if(!target && headHash()) return fatal('invalid reference: ' + a[1]);
      if(!target){ S.head = 'refs/heads/' + name; save(); out("Switched to a new branch '" + name + "'\n"); return 0; } }
    else { target = S.branches[name] || (sub === 'checkout' ? rev(name) : null); if(!target){ err(sub === 'switch' ? "fatal: invalid reference: " + name + "\n" : "error: pathspec '" + name + "' did not match any file(s) known to git\n"); return sub === 'switch' ? 128 : 1; } }
    const d = statusData(), T2 = treeOf(target), T1 = d.T;
    const blockers = d.unstaged.map(x => x[1]).concat(d.staged.map(x => x[1])).filter(r => (T1[r] || null) !== (T2[r] || null));
    const untrackedClash = d.untracked.filter(r => r in T2);
    if(blockers.length || untrackedClash.length){ err('error: Your local changes to the following files would be overwritten by ' + sub + ':\n' + blockers.concat(untrackedClash).map(r => '\t' + r + '\n').join('') + 'Please commit your changes or stash them before you switch branches.\nAborting\n'); return 1; }
    const keepW = {}; d.unstaged.forEach(([k, r]) => { if(k === 'modified') keepW[r] = d.W[r]; }); d.staged.forEach(([k, r]) => { if(k !== 'deleted' && T1[r] === T2[r]) keepW[r] = d.W[r]; });
    if(create) S.branches[name] = target;
    applyTree(T2); for(const r in keepW){ if(r in T2 || r in S.index) fs.write(abs(r), keepW[r]); }
    if(create || S.branches[name]){ S.head = 'refs/heads/' + name; out((create ? "Switched to a new branch '" : "Switched to branch '") + name + "'\n"); }
    else { S.head = target; out("Note: switching to '" + name + "'.\n\nYou are in 'detached HEAD' state. You can look around, make experimental\nchanges and commit them, and you can discard any commits you make in this\nstate without impacting any branches by switching back to a branch.\n\nHEAD is now at " + short(target) + ' ' + S.commits[target].msg.split('\n')[0] + '\n'); }
    save(); return 0;
  }
  case 'merge': {
    if(rest.includes('--abort')){ if(!S.merge){ err('fatal: There is no merge to abort (MERGE_HEAD missing).\n'); return 128; } applyTree(treeOf(headHash())); S.merge = null; S.conflicts = []; save(); return 0; }
    const name = rest.find(x => !x.startsWith('-') && rest[rest.indexOf(x) - 1] !== '-m'); const mi = rest.indexOf('-m'); const target = S.branches[name] || rev(name);
    if(!name) { err('fatal: No remote for the current branch.\n'); return 128; }
    if(!target) { err('merge: ' + name + ' - not something we can merge\n'); return 1; }
    const ours = headHash(); if(!ours) return fatal('no commits yet');
    if(ancestors(ours).has(target)){ out('Already up to date.\n'); return 0; }
    const d = statusData(); if(d.staged.length || d.unstaged.length){ err('error: Your local changes to the following files would be overwritten by merge:\n' + d.staged.concat(d.unstaged).map(x => '\t' + x[1] + '\n').join('') + 'Please commit your changes or stash them before you merge.\nAborting\n'); return 1; }
    if(ancestors(target).has(ours) && !rest.includes('--no-ff')){ const T = treeOf(ours), T2 = treeOf(target); out('Updating ' + short(ours) + '..' + short(target) + '\nFast-forward\n'); let ins = 0, del = 0, n = 0; Object.keys(Object.assign({}, T, T2)).sort().forEach(r => { if(T[r] === T2[r]) return; const [i2, d2] = stat(T[r] ? content(T[r]) : '', T2[r] ? content(T2[r]) : ''); ins += i2; del += d2; n++; out(' ' + r + ' | ' + (i2 + d2) + ' ' + '+'.repeat(i2) + '-'.repeat(d2) + '\n'); }); out(statLine(n, ins, del)); applyTree(T2); moveHead(target); save(); return 0; }
    const A = ancestors(ours); let base = null; { const seen = new Set(), q = [target]; while(q.length){ const h = q.shift(); if(seen.has(h)) continue; seen.add(h); if(A.has(h)){ base = h; break; } S.commits[h].parents.forEach(p => q.push(p)); } }
    const Tb = treeOf(base), To = treeOf(ours), Tt = treeOf(target), res = {}, conflicts = []; const wr = {};
    for(const r of Object.keys(Object.assign({}, Tb, To, Tt))){
      const b = Tb[r], o = To[r], t = Tt[r];
      if(o === t) { if(o) res[r] = o; } else if(b === o) { if(t) res[r] = t; } else if(b === t) { if(o) res[r] = o; }
      else { out('Auto-merging ' + r + '\n'); const m = merge3(b ? content(b) : '', o ? content(o) : '', t ? content(t) : '', name); if(m.conflict){ conflicts.push(r); wr[r] = m.text; res[r] = blob(m.text); out('CONFLICT (content): Merge conflict in ' + r + '\n'); } else res[r] = blob(m.text); }
    }
    applyTree(res); for(const r in wr) fs.write(abs(r), wr[r]);
    if(conflicts.length){ S.merge = {hash: target, branch: name}; S.conflicts = conflicts; for(const r of conflicts) S.index[r] = blob(wr[r]); save(); out('Automatic merge failed; fix conflicts and then commit the result.\n'); return 1; }
    const m = mi >= 0 ? rest[mi + 1] : "Merge branch '" + name + "'"; const h = commit(m, [ours, target], res); moveHead(h); save(); out("Merge made by the 'ort' strategy.\n"); return 0;
  }
  case 'reset': {
    const mode = rest.includes('--hard') ? 'hard' : rest.includes('--soft') ? 'soft' : 'mixed'; const a = rest.filter(x => !x.startsWith('-'));
    const rv = a.length && rev(a[0]); if(a.length && !rv){ const T = treeOf(headHash()); for(const f of a){ const r = rel(c.res(f)); if(r in T) S.index[r] = T[r]; else delete S.index[r]; } save(); return 0; }
    const h = rv || headHash(); if(!h) return fatal('Failed to resolve \'HEAD\' as a valid ref.');
    if(mode === 'hard'){ applyTree(treeOf(h)); S.merge = null; S.conflicts = []; } else if(mode === 'mixed') S.index = Object.assign({}, treeOf(h));
    moveHead(h); save(); if(mode === 'hard') out('HEAD is now at ' + short(h) + ' ' + S.commits[h].msg.split('\n')[0] + '\n'); return 0;
  }
  case 'restore': {
    const staged = rest.includes('--staged'), wt = rest.includes('--worktree') || !staged; const a = rest.filter(x => !x.startsWith('-'));
    if(!a.length){ err('fatal: you must specify path(s) to restore\n'); return 128; }
    const T = treeOf(headHash());
    for(const f of a){ const r = rel(c.res(f)); const keys = Object.keys(Object.assign({}, S.index, T)).filter(k => k === r || k.startsWith(r + '/') || f === '.'); if(!keys.length){ err("error: pathspec '" + f + "' did not match any file(s) known to git\n"); return 1; }
      keys.forEach(k => { if(staged){ if(k in T) S.index[k] = T[k]; else delete S.index[k]; } if(wt && !staged){ if(k in S.index){ fs.mkdir(fs.parent(abs(k)).dir, true); fs.write(abs(k), content(S.index[k])); } } }); }
    save(); return 0;
  }
  case 'rm': {
    const cached = rest.includes('--cached'); const a = rest.filter(x => !x.startsWith('-'));
    for(const f of a){ const r = rel(c.res(f)); if(!(r in S.index)){ err("fatal: pathspec '" + f + "' did not match any files\n"); return 128; } delete S.index[r]; if(!cached){ try { fs.rm(abs(r)); } catch(e){} } out("rm '" + r + "'\n"); }
    save(); return 0;
  }
  case 'mv': {
    const a = rest.filter(x => !x.startsWith('-')); if(a.length < 2){ err('usage: git mv <source> <destination>\n'); return 129; }
    const s = rel(c.res(a[0])); let d = c.res(a[1]); if(fs.isDir(d)) d += '/' + fs.split(s).pop(); if(!(s in S.index)){ err("fatal: not under version control, source=" + a[0] + ", destination=" + a[1] + '\n'); return 128; }
    fs.move(abs(s), d); S.index[rel(d)] = S.index[s]; delete S.index[s]; save(); return 0;
  }
  case 'tag': {
    const del = rest.includes('-d'); const a = rest.filter((x, i) => !x.startsWith('-') && rest[i - 1] !== '-m');
    if(del){ a.forEach(t => { if(S.tags[t]){ out("Deleted tag '" + t + "' (was " + short(S.tags[t]) + ")\n"); delete S.tags[t]; } else err("error: tag '" + t + "' not found.\n"); }); save(); return 0; }
    if(!a.length){ Object.keys(S.tags).sort().forEach(t => out(t + '\n')); return 0; }
    if(S.tags[a[0]]) return fatal("tag '" + a[0] + "' already exists"); const h = a[1] ? rev(a[1]) : headHash(); if(!h) return fatal('Failed to resolve \'HEAD\' as a valid ref.'); S.tags[a[0]] = h; save(); return 0;
  }
  case 'stash': {
    const act = rest[0] && !rest[0].startsWith('-') ? rest[0] : 'push';
    if(act === 'list'){ S.stash.forEach((s, i) => out('stash@{' + i + '}: WIP on ' + s.branch + ': ' + s.msg + '\n')); return 0; }
    if(act === 'push'){ const d = statusData(); if(!d.staged.length && !d.unstaged.length){ out('No local changes to save\n'); return 0; } const snap = {}; for(const r in d.I) if(r in d.W) snap[r] = blob(d.W[r]); S.stash.unshift({tree: snap, branch: branchName() || '(no branch)', msg: short(headHash()) + ' ' + S.commits[headHash()].msg.split('\n')[0]}); applyTree(treeOf(headHash())); save(); out('Saved working directory and index state WIP on ' + S.stash[0].branch + ': ' + S.stash[0].msg + '\n'); return 0; }
    if(act === 'pop' || act === 'apply'){ if(!S.stash.length){ err('No stash entries found.\n'); return 1; } const s = S.stash[0]; for(const r in s.tree){ fs.mkdir(fs.parent(abs(r)).dir, true); fs.write(abs(r), content(s.tree[r])); } if(act === 'pop') S.stash.shift(); save(); out('Applied stash. Use "git status" to see the changes.\n'); return 0; }
    if(act === 'drop'){ S.stash.shift(); save(); return 0; }
    err('usage: git stash [push | list | pop | apply | drop]\n'); return 129;
  }
  case 'revert': {
    const h = rev(rest.find(x => !x.startsWith('-')) || 'HEAD'); if(!h) return fatal('bad revision'); const cm = S.commits[h], P = treeOf(cm.parents[0]), T = treeOf(headHash()), N = Object.assign({}, T);
    for(const r of Object.keys(Object.assign({}, P, cm.tree))){ if(P[r] === cm.tree[r]) continue; if(P[r]) N[r] = P[r]; else delete N[r]; }
    const m = 'Revert "' + cm.msg.split('\n')[0] + '"\n\nThis reverts commit ' + h + '.'; if(!author()){ err('Author identity unknown\n'); return 128; } applyTree(N); const nh = commit(m, [headHash()], N); moveHead(nh); save(); out('[' + (branchName() || 'detached HEAD') + ' ' + short(nh) + '] ' + m.split('\n')[0] + '\n'); return 0;
  }
  case 'remote': {
    const a = rest.filter(x => !x.startsWith('-')); if(a[0] === 'add'){ if(S.remotes[a[1]]){ err('error: remote ' + a[1] + ' already exists.\n'); return 3; } S.remotes[a[1]] = a[2]; save(); return 0; }
    if(a[0] === 'remove' || a[0] === 'rm'){ delete S.remotes[a[1]]; save(); return 0; }
    Object.keys(S.remotes).forEach(n => out(rest.includes('-v') ? n + '\t' + S.remotes[n] + ' (fetch)\n' + n + '\t' + S.remotes[n] + ' (push)\n' : n + '\n')); return 0;
  }
  case 'push': case 'pull': case 'fetch': err('fatal: unable to access remote repository: the playground has no network. Use git clone <local folder> to practise with two local copies.\n'); return 128;
  case 'ls-files': Object.keys(S.index).sort().forEach(r => out(r + '\n')); return 0;
  case 'rev-parse': { if(rest.includes('--abbrev-ref')){ out((branchName() || 'HEAD') + '\n'); return 0; } if(rest.includes('--show-toplevel')){ out(c.show(root) + '\n'); return 0; } const h = rev(rest[0]); if(!h){ err('fatal: ambiguous argument\n'); return 128; } out(h + '\n'); return 0; }
  default: err("git: '" + sub + "' is not a git command. See 'git --help'.\n"); return 1;
  }
  function statusText(){ const d = statusData(); let t = (branchName() ? 'On branch ' + branchName() : 'HEAD detached') + '\n'; if(d.unstaged.length) t += 'Changes not staged for commit:\n' + d.unstaged.map(x => '\t' + C.r + (x[0] + ':').padEnd(12) + ' ' + x[1] + C.x).join('\n') + '\n\nno changes added to commit (use "git add" and/or "git commit -a")\n'; else if(d.untracked.length) t += 'Untracked files:\n' + d.untracked.map(r => '\t' + C.r + r + C.x).join('\n') + '\n\nnothing added to commit but untracked files present (use "git add" to track)\n'; else t += 'nothing to commit, working tree clean\n'; return t; }
}
window.Git = {run, diffOps, unified, lines, sha1};
})();
/* Bash / Zsh simulator: parser, expansion and execution. Commands are in posix2.js */
(function(){
'use strict';
const RESERVED = new Set(['if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'in', '{', '}', '!', 'function', 'select']);
class Incomplete extends Error {}
class SyntaxErr extends Error {}
const sig = (k, n) => ({sig: k, n: n || 1});

// ---------- lexer ----------
function skipQuoted(s, i){ // s[i] is ' or "; returns index after closing quote
  const q = s[i++]; while(i < s.length && s[i] !== q){ if(q === '"'){ if(s[i] === '\\') i++; else if(s[i] === '$' && s[i + 1] === '(') { i = skipParen(s, i + 1) - 1; } else if(s[i] === '`') i = s.indexOf('`', i + 1); if(i < 0) throw new Incomplete(); } i++; }
  if(i >= s.length) throw new Incomplete(); return i + 1;
}
function skipParen(s, i){ // s[i] === '(' ; returns index after matching ')'
  let d = 0; for(; i < s.length; i++){ const c = s[i]; if(c === '\\') i++; else if(c === "'" || c === '"') i = skipQuoted(s, i) - 1; else if(c === '(') d++; else if(c === ')'){ d--; if(!d) return i + 1; } }
  throw new Incomplete();
}
function skipBrace(s, i){ let d = 0; for(; i < s.length; i++){ const c = s[i]; if(c === '\\') i++; else if(c === "'" || c === '"') i = skipQuoted(s, i) - 1; else if(c === '{') d++; else if(c === '}'){ d--; if(!d) return i + 1; } } throw new Incomplete(); }
function scanWord(s, i){
  const st = i;
  for(; i < s.length;){
    const c = s[i];
    if(c === '\\'){ if(s[i + 1] === '\n'){ i += 2; continue; } i += 2; continue; }
    if(c === "'" || c === '"'){ i = skipQuoted(s, i); continue; }
    if(c === '$' && s[i + 1] === '('){ i = skipParen(s, i + 1); continue; }
    if(c === '$' && s[i + 1] === '{'){ i = skipBrace(s, i + 1); continue; }
    if(c === '$' && s[i + 1] === "'"){ i += 2; while(i < s.length && s[i] !== "'"){ if(s[i] === '\\') i++; i++; } i++; continue; }
    if(c === '`'){ const j = s.indexOf('`', i + 1); if(j < 0) throw new Incomplete(); i = j + 1; continue; }
    if(c === '(' && /^[\w]+\+?=$/.test(s.slice(st, i))){ i = skipParen(s, i); continue; }
    if(' \t\n|&;<>()'.includes(c)) break;
    i++;
  }
  return i;
}
function lex(src){
  const toks = []; let i = 0; const n = src.length, pending = [];
  while(i < n){
    const c = src[i];
    if(c === ' ' || c === '\t'){ i++; continue; }
    if(c === '\\' && src[i + 1] === '\n'){ i += 2; continue; }
    if(c === '#'){ while(i < n && src[i] !== '\n') i++; continue; }
    if(c === '\n'){
      toks.push({op: '\n'}); i++;
      for(const h of pending){ const lines = []; let found = false;
        while(i <= n){ let j = src.indexOf('\n', i); if(j < 0) j = n; const line = src.slice(i, j); i = j + 1; const cmp = h.strip ? line.replace(/^\t+/, '') : line; if(cmp === h.delim){ found = true; break; } lines.push(h.strip ? line.replace(/^\t+/, '') : line); if(j >= n) break; }
        if(!found) throw new Incomplete(); h.tok.body = lines.length ? lines.join('\n') + '\n' : ''; }
      pending.length = 0; continue;
    }
    if(c === '&' && src[i + 1] === '&'){ toks.push({op: '&&'}); i += 2; continue; }
    if(c === '|' && src[i + 1] === '|'){ toks.push({op: '||'}); i += 2; continue; }
    if(c === ';' && src[i + 1] === ';'){ toks.push({op: ';;'}); i += 2; continue; }
    if(c === '|' || c === ';' || c === '('|| c === ')'){ if(c === '(' && src[i + 1] === '(' && (!toks.length || ['\n', ';', '&&', '||', '|', '(', '&'].includes(toks[toks.length - 1].op) || ['for', 'while', 'until', 'if', 'elif', 'then', 'do', 'else', '!'].includes(toks[toks.length - 1].w))){ const e = src.indexOf('))', i + 2); if(e < 0) throw new Incomplete(); toks.push({arith: src.slice(i + 2, e)}); i = e + 2; continue; } toks.push({op: c}); i++; continue; }
    if(c === '&'){ if(src[i + 1] === '>'){ const m = /^&>>?/.exec(src.slice(i)); toks.push({redir: m[0] === '&>>' ? '&>>' : '&>', fd: 1}); i += m[0].length; continue; } toks.push({op: '&'}); i++; continue; }
    const m = /^(\d*)(<<<|<<-|<<|>>|>&|<&|>|<)/.exec(src.slice(i));
    if(m && (c === '<' || c === '>' || (m[1] && /\d/.test(c)))){
      const tok = {redir: m[2], fd: m[1] === '' ? (m[2][0] === '<' ? 0 : 1) : +m[1]}; i += m[0].length; toks.push(tok);
      if(m[2] === '<<' || m[2] === '<<-'){ while(src[i] === ' ' || src[i] === '\t') i++; const e = scanWord(src, i); const raw = src.slice(i, e); tok.target = raw; i = e; pending.push({tok, delim: raw.replace(/['"\\]/g, ''), strip: m[2] === '<<-'}); tok.quoted = /['"\\]/.test(raw); toks.pop(); toks.push(tok); tok.heredoc = true; }
      continue;
    }
    const e = scanWord(src, i); if(e === i) throw new SyntaxErr("syntax error near unexpected token `" + c + "'");
    toks.push({w: src.slice(i, e)}); i = e;
  }
  if(pending.length) throw new Incomplete();
  return toks;
}
// ---------- parser ----------
function parse(src){
  const toks = lex(src); let p = 0;
  const peek = () => toks[p], isOp = (t, o) => t && t.op === o;
  const isW = (t, w) => t && t.w === w;
  const skipNl = () => { while(peek() && (peek().op === '\n')) p++; };
  const skipSep = () => { while(peek() && (peek().op === '\n' || peek().op === ';')) p++; };
  function parseList(stops){
    const items = []; skipSep();
    while(peek()){
      const t = peek(); if(t.w !== undefined && stops.has(t.w) && !t.q) break; if(t.op === ')' && stops.has(')')) break; if(t.op === ';;' && stops.has(';;')) break;
      const node = parseAndOr(); let bg = false;
      if(isOp(peek(), '&')){ bg = true; p++; } else if(isOp(peek(), ';') || isOp(peek(), '\n')) p++;
      items.push({node, bg}); skipSep();
    }
    return {t: 'list', items};
  }
  function parseAndOr(){
    const first = parsePipe(), rest = [];
    while(peek() && (peek().op === '&&' || peek().op === '||')){ const op = toks[p++].op; skipNl(); rest.push([op, parsePipe()]); }
    return rest.length ? {t: 'andor', first, rest} : first;
  }
  function parsePipe(){
    let neg = false; if(isW(peek(), '!')){ neg = true; p++; }
    const cmds = [parseCommand()];
    while(isOp(peek(), '|')){ p++; skipNl(); cmds.push(parseCommand()); }
    return cmds.length > 1 || neg ? {t: 'pipe', cmds, neg} : cmds[0];
  }
  function parseRedirs(into){
    while(peek() && peek().redir){ const r = toks[p++]; if(!r.heredoc){ const w = toks[p++]; if(!w || w.w === undefined) throw new SyntaxErr("syntax error near unexpected token `newline'"); r.target = w.w; } into.push(r); }
  }
  function expectW(w){ skipSep(); if(!isW(peek(), w)){ if(!peek()) throw new Incomplete(); throw new SyntaxErr("syntax error near unexpected token `" + (peek().w || peek().op) + "'"); } p++; }
  function parseCommand(){
    const t = peek(); if(!t) throw new Incomplete();
    if(t.arith !== undefined){ p++; const node = {t: 'arith', expr: t.arith, redirs: []}; parseRedirs(node.redirs); return node; }
    if(t.op === '('){ p++; const body = parseList(new Set([')'])); if(!isOp(peek(), ')')){ if(!peek()) throw new Incomplete(); throw new SyntaxErr('syntax error: missing )'); } p++; const node = {t: 'sub', body, redirs: []}; parseRedirs(node.redirs); return node; }
    if(t.op !== undefined) throw new SyntaxErr("syntax error near unexpected token `" + t.op + "'");
    if(t.redir !== undefined) return parseSimple();
    switch(t.w){
      case 'if': { p++; const conds = []; let els = null;
        for(;;){ const c = parseList(new Set(['then'])); expectW('then'); const b = parseList(new Set(['elif', 'else', 'fi'])); conds.push([c, b]); skipSep(); if(isW(peek(), 'elif')){ p++; continue; } if(isW(peek(), 'else')){ p++; els = parseList(new Set(['fi'])); } expectW('fi'); break; }
        const node = {t: 'if', conds, els, redirs: []}; parseRedirs(node.redirs); return node; }
      case 'while': case 'until': { p++; const c = parseList(new Set(['do'])); expectW('do'); const b = parseList(new Set(['done'])); expectW('done'); const node = {t: 'while', cond: c, body: b, until: t.w === 'until', redirs: []}; parseRedirs(node.redirs); return node; }
      case 'for': { p++; if(peek() && peek().arith !== undefined){ const a = toks[p++].arith.split(';'); skipSep(); expectW('do'); const b = parseList(new Set(['done'])); expectW('done'); return {t: 'cfor', init: a[0], cond: a[1], step: a[2], body: b, redirs: []}; }
        if(isOp(peek(), '(') && isOp(toks[p + 1], '(')){ throw new SyntaxErr('unsupported for (( syntax'); }
        const name = toks[p++]; if(!name || name.w === undefined) throw new SyntaxErr("syntax error near unexpected token in 'for'"); let words = null; skipNl();
        if(isW(peek(), 'in')){ p++; words = []; while(peek() && peek().w !== undefined && !(peek().w === 'do' && false)){ words.push(toks[p++].w); } }
        skipSep(); expectW('do'); const b = parseList(new Set(['done'])); expectW('done'); const node = {t: 'for', name: name.w, words, body: b, redirs: []}; parseRedirs(node.redirs); return node; }
      case 'case': { p++; const w = toks[p++]; skipNl(); expectW('in'); skipSep(); const items = [];
        while(!isW(peek(), 'esac')){ if(!peek()) throw new Incomplete(); if(isOp(peek(), '(')) p++; const pats = []; for(;;){ const x = toks[p++]; if(!x || x.w === undefined) throw new SyntaxErr('syntax error in case'); pats.push(x.w); if(isOp(peek(), '|')){ p++; continue; } break; } if(!isOp(peek(), ')')) throw new SyntaxErr('syntax error in case pattern'); p++; const body = parseList(new Set([';;', 'esac'])); if(isOp(peek(), ';;')) p++; items.push({pats, body}); skipSep(); }
        p++; const node = {t: 'case', word: w.w, items, redirs: []}; parseRedirs(node.redirs); return node; }
      case '{': { p++; const body = parseList(new Set(['}'])); expectW('}'); const node = {t: 'group', body, redirs: []}; parseRedirs(node.redirs); return node; }
      case 'function': { p++; const name = toks[p++].w; if(isOp(peek(), '(') && isOp(toks[p + 1], ')')) p += 2; skipNl(); return {t: 'func', name, body: parseCommand()}; }
      case '[[': { p++; const words = []; while(peek() && !isW(peek(), ']]')){ const x = toks[p++]; words.push(x.w !== undefined ? x.w : x.op !== undefined ? x.op : x.redir); } if(!peek()) throw new Incomplete(); p++; return {t: 'dbracket', words, redirs: []}; }
    }
    if(t.w !== undefined && /^[A-Za-z_][\w]*$/.test(t.w) && isOp(toks[p + 1], '(') && isOp(toks[p + 2], ')')){ p += 3; skipNl(); return {t: 'func', name: t.w, body: parseCommand()}; }
    return parseSimple();
  }
  function parseSimple(){
    const node = {t: 'simple', assigns: [], words: [], redirs: []};
    while(peek()){
      const t = peek();
      if(t.redir !== undefined){ parseRedirs(node.redirs); continue; }
      if(t.w === undefined) break;
      if(!node.words.length && /^[A-Za-z_]\w*(\[[^\]]*\])?\+?=/.test(t.w)){ node.assigns.push(t.w); p++; continue; }
      node.words.push(t.w); p++;
    }
    if(!node.words.length && !node.assigns.length && !node.redirs.length) throw new SyntaxErr("syntax error near unexpected token `" + (peek() ? (peek().op || peek().w) : 'newline') + "'");
    return node;
  }
  const ast = parseList(new Set());
  if(p < toks.length) throw new SyntaxErr("syntax error near unexpected token `" + (peek().w || peek().op || 'newline') + "'");
  return ast;
}
// ---------- glob / pattern helpers ----------
function globToRe(pat, anchored){
  let re = ''; for(let i = 0; i < pat.length; i++){ const c = pat[i];
    if(c === '\\'){ re += '\\' + (pat[++i] || '\\'); }
    else if(c === '*') re += '[\\s\\S]*'; else if(c === '?') re += '[\\s\\S]';
    else if(c === '['){ const j = pat.indexOf(']', i + 2); if(j < 0){ re += '\\['; continue; } let body = pat.slice(i + 1, j); if(body[0] === '!') body = '^' + body.slice(1); body = body.replace(/\[:alpha:\]/g, 'A-Za-z').replace(/\[:digit:\]/g, '0-9').replace(/\[:alnum:\]/g, 'A-Za-z0-9').replace(/\[:upper:\]/g, 'A-Z').replace(/\[:lower:\]/g, 'a-z').replace(/\[:space:\]/g, '\\s'); re += '[' + body.replace(/\\/g, '\\\\') + ']'; i = j; }
    else re += c.replace(/[.+^${}()|\\]/g, '\\$&'); }
  return anchored === false ? re : '^' + re + '$';
}
function braceExpand(w){
  // expand the first unquoted {a,b} or {1..3} group
  let i = 0; while(i < w.length){ const c = w[i];
    if(c === '\\'){ i += 2; continue; } if(c === "'" || c === '"'){ try { i = skipQuoted(w, i); } catch(e){ return [w]; } continue; }
    if(c === '$' && w[i + 1] === '{'){ try { i = skipBrace(w, i + 1); } catch(e){ return [w]; } continue; }
    if(c === '{'){ let d = 0, j = i, commas = [], end = -1; for(; j < w.length; j++){ const x = w[j]; if(x === '\\'){ j++; continue; } if(x === '"' || x === "'"){ try { j = skipQuoted(w, j) - 1; } catch(e){ break; } continue; } if(x === '{') d++; else if(x === '}'){ d--; if(!d){ end = j; break; } } else if(x === ',' && d === 1) commas.push(j); }
      if(end < 0){ i++; continue; }
      const inner = w.slice(i + 1, end), pre = w.slice(0, i), post = w.slice(end + 1);
      let parts = null;
      if(commas.length){ parts = []; let last = i + 1; for(const k of commas.concat([end])){ parts.push(w.slice(last, k)); last = k + 1; } }
      else { const m = /^(-?\d+)\.\.(-?\d+)(?:\.\.(-?\d+))?$/.exec(inner) || /^([a-zA-Z])\.\.([a-zA-Z])(?:\.\.(-?\d+))?$/.exec(inner);
        if(m){ parts = []; const num = /\d/.test(m[1]); let a = num ? +m[1] : m[1].charCodeAt(0), b = num ? +m[2] : m[2].charCodeAt(0), st = Math.abs(+m[3] || 1); const width = num && (/^-?0\d/.test(m[1]) || /^-?0\d/.test(m[2])) ? Math.max(m[1].length, m[2].length) : 0; const dir = a <= b ? 1 : -1; for(let x = a; dir > 0 ? x <= b : x >= b; x += dir * st) parts.push(num ? String(x).padStart(width, '0') : String.fromCharCode(x)); } }
      if(!parts){ i = end + 1; continue; }
      const out = []; for(const part of parts) for(const e of braceExpand(pre + part + post)) out.push(e); return out; }
    i++; }
  return [w];
}
// ---------- arithmetic ----------
function arith(expr, getv, setv){
  const src = expr; let i = 0;
  const ws = () => { while(src[i] === ' ' || src[i] === '\t' || src[i] === '\n') i++; };
  const num = x => { const n = Number(x); return isNaN(n) ? 0 : Math.trunc(n); };
  function primary(){ ws(); const c = src[i];
    if(c === '('){ i++; const v = comma(); ws(); i++; return v; }
    if(c === '-' ){ i++; return -unary(); } if(c === '+'){ i++; return unary(); } if(c === '!'){ i++; return unary() ? 0 : 1; } if(c === '~'){ i++; return ~unary(); }
    let m = /^0[xX][0-9a-fA-F]+|^\d+/.exec(src.slice(i)); if(m){ i += m[0].length; return /^0[0-7]+$/.test(m[0]) ? parseInt(m[0], 8) : Number(m[0]); }
    m = /^\$?\{?([A-Za-z_]\w*)\}?/.exec(src.slice(i)); if(m){ i += m[0].length; const name = m[1]; ws();
      const mm = /^(\+\+|--)/.exec(src.slice(i)); if(mm && src[i + 2] !== '=') { i += 2; const v = num(getv(name)); setv(name, v + (mm[1] === '++' ? 1 : -1)); return v; }
      const am = /^(\*\*=|<<=|>>=|[+\-*\/%&|^]?=)(?!=)/.exec(src.slice(i)); if(am){ i += am[0].length; const r = assign(); const op = am[1].slice(0, -1); let cur = num(getv(name)); let v = op === '' ? r : bin(op, cur, r); setv(name, v); return v; }
      return num(getv(name)); }
    throw new Error('syntax error in expression (error token is "' + src.slice(i) + '")'); }
  const bin = (op, a, b) => { switch(op){ case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': if(b === 0) throw new Error('division by 0'); return Math.trunc(a / b); case '%': if(b === 0) throw new Error('division by 0'); return a % b; case '**': return Math.pow(a, b); case '<<': return a << b; case '>>': return a >> b; case '&': return a & b; case '|': return a | b; case '^': return a ^ b; } };
  function pre(){ ws(); const mm = /^(\+\+|--)\s*([A-Za-z_]\w*)/.exec(src.slice(i)); if(mm){ i += mm[0].length; const v = num(getv(mm[2])) + (mm[1] === '++' ? 1 : -1); setv(mm[2], v); return v; } return primary(); }
  function unary(){ return pre(); }
  const levels = [['**'], ['*', '/', '%'], ['+', '-'], ['<<', '>>'], ['<=', '>=', '<', '>'], ['==', '!='], ['&'], ['^'], ['|'], ['&&'], ['||']];
  function level(k){ if(k < 0) return unary();
    if(k === 0){ const a = unary(); ws(); if(src.startsWith('**', i)){ i += 2; return Math.pow(a, level(0)); } return a; }
    let a = level(k - 1);
    for(;;){ ws(); let hit = null; for(const op of levels[k]) if(src.startsWith(op, i) && !(op === '&' && src[i + 1] === '&') && !(op === '|' && src[i + 1] === '|') && !(['<', '>'].includes(op) && (src[i + 1] === '=' || src[i + 1] === op)) && !(['*', '+', '-', '/', '%', '^', '&', '|'].includes(op) && src[i + op.length] === '=' && src[i + 1] !== '=') && !(op === '*' && src[i + 1] === '*')){ hit = op; break; }
      if(!hit) return a; i += hit.length;
      if(hit === '&&'){ const b = level(k - 1); a = a && b ? 1 : 0; } else if(hit === '||'){ const b = level(k - 1); a = a || b ? 1 : 0; }
      else { const b = level(k - 1); const cmp = {'<=': () => +(a <= b), '>=': () => +(a >= b), '<': () => +(a < b), '>': () => +(a > b), '==': () => +(a === b), '!=': () => +(a !== b)}; a = cmp[hit] ? cmp[hit]() : bin(hit, a, b); } } }
  function ternary(){ const c = level(levels.length - 1); ws(); if(src[i] === '?'){ i++; const a = ternary(); ws(); i++; const b = ternary(); return c ? a : b; } return c; }
  function assign(){ return ternary(); }
  function comma(){ let v = assign(); ws(); while(src[i] === ','){ i++; v = assign(); ws(); } return v; }
  if(!src.trim()) return 0;
  const v = comma(); ws(); if(i < src.length) throw new Error('syntax error in expression (error token is "' + src.slice(i) + '")'); return v;
}
window.PX = {lex, parse, Incomplete, SyntaxErr, globToRe, braceExpand, arith, skipQuoted, skipParen, skipBrace, sig, RESERVED};
})();
/* Bash / Zsh shell: state, expansion, execution */
(function(){
'use strict';
const {parse, Incomplete, SyntaxErr, globToRe, braceExpand, arith, sig, lex, skipQuoted, skipParen, skipBrace} = PX;
const yieldNow = () => new Promise(r => setTimeout(r, 0));
const MSG = {ENOENT: 'No such file or directory', EISDIR: 'Is a directory', ENOTDIR: 'Not a directory', EEXIST: 'File exists', ENOTEMPTY: 'Directory not empty'};
class PosixShell {
  constructor(kind, fs, ui){
    this.kind = kind; this.zsh = kind === 'zsh'; this.strict = kind === 'sh'; this.ksh = kind === 'ksh'; this.fs = fs; this.ui = ui || {};
    this.user = 'user'; this.host = this.zsh ? 'mac' : 'linux'; this.home = this.zsh ? '/Users/user' : '/home/user'; this.cwd = this.home; this.oldpwd = this.home;
    this.vars = {}; this.exp = new Set(); this.aliases = {}; this.funcs = {}; this.pos = []; this.last = 0; this.hist = []; this.script = null; this.frames = []; this.opts = {}; this.ctl = {abort: false, steps: 0}; this.lineno = 0;
    const env = {HOME: this.home, USER: 'user', LOGNAME: 'user', SHELL: this.zsh ? '/bin/zsh' : this.strict ? '/bin/sh' : this.ksh ? '/bin/ksh' : '/bin/bash', PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'en_US.UTF-8', TERM: 'xterm-256color', HOSTNAME: this.host, PWD: this.cwd, OLDPWD: this.oldpwd, EDITOR: 'nano'};
    if(this.zsh){ env.SHELL = '/bin/zsh'; env.PATH = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'; env.TMPDIR = '/tmp/'; env.ZSH_VERSION = '5.9'; delete env.HOSTNAME; }
    else if(this.ksh) env.KSH_VERSION = 'Version AJM 93u+m/1.0.8 2024-01-01'; else if(!this.strict) env.BASH_VERSION = '5.2.21(1)-release';
    Object.keys(env).forEach(k => { this.vars[k] = env[k]; if(k.indexOf('VERSION') < 0) this.exp.add(k); });
    this.vars.IFS = ' \t\n'; this.vars.PS1 = ''; this.vars.RANDOM_ = 0; this.t0 = Date.now();
  }
  clone(){ const c = Object.assign(Object.create(PosixShell.prototype), this); c.vars = JSON.parse(JSON.stringify(this.vars)); c.exp = new Set(this.exp); c.funcs = Object.assign({}, this.funcs); c.aliases = Object.assign({}, this.aliases); c.pos = this.pos.slice(); c.frames = []; c.opts = Object.assign({}, this.opts); return c; }
  spawn(script, args, kind){ const c = new PosixShell(kind || this.kind, this.fs, this.ui); c.home = this.home; c.host = this.host; c.cwd = this.cwd; c.ctl = this.ctl; c.script = script; c.pos = args || []; c.vars = {}; c.exp = new Set(); for(const k of this.exp){ c.vars[k] = this.vars[k]; c.exp.add(k); } c.vars.PWD = this.cwd; c.vars.IFS = ' \t\n'; return c; }
  P(p){ return this.fs.resolve(this.cwd, p); }
  show(p){ return p; }
  fsErr(cmd, arg, e){ if(e && e.code) return cmd + ': ' + arg + ': ' + (MSG[e.code] || e.code) + '\n'; throw e; }
  pname(){ return this.script || this.kind; }
  // ----- variables -----
  getRaw(name){
    switch(name){
      case '?': return String(this.last); case '#': return String(this.pos.length); case '$': return '4242'; case '!': return '4243'; case '-': return 'hB';
      case '0': return this.script || this.kind; case 'PWD': return this.cwd; case 'RANDOM': return String(Math.floor(Math.random() * 32768)); case 'SECONDS': return String(Math.floor((Date.now() - this.t0) / 1000)); case 'LINENO': return String(this.lineno);
      case 'EPOCHSECONDS': return String(Math.floor(Date.now() / 1000)); case 'UID': return '1000'; case 'PPID': return '1'; case 'HOSTNAME': if(this.vars.HOSTNAME === undefined) return this.host; break;
      case '@': case '*': return this.pos.slice();
    }
    if(/^\d+$/.test(name)) return this.pos[+name - 1];
    return this.vars[name];
  }
  get(name){ const v = this.getRaw(name); if(Array.isArray(v)) return this.zsh && name !== '@' && name !== '*' ? v.join(' ') : (name === '@' || name === '*' ? v.join(' ') : (v[0] === undefined ? '' : v[0])); return v === undefined ? '' : String(v); }
  set(name, val){ if(this.frames.length && this.frames[this.frames.length - 1].locals && !(name in this.frames[this.frames.length - 1].saved) && false) return; this.vars[name] = val; if(name === 'PATH' || this.exp.has(name)) this.exp.add(name); if(name === 'PWD') this.cwd = val; }
  // ----- running -----
  async runString(src, io){
    let ast; try { ast = parse(src); } catch(e){ if(e instanceof Incomplete){ io.err(this.pname() + ': syntax error: unexpected end of file\n'); return 2; } if(e instanceof SyntaxErr){ io.err(this.pname() + ': ' + e.message + '\n'); return 2; } throw e; }
    if(this.strict){ const bad = n => { if(!n || typeof n !== 'object') return null; if(n.t === 'cfor') return 'Bad for loop variable'; if(n.t === 'arith') return '"(" unexpected'; for(const k in n){ const r = Array.isArray(n[k]) ? n[k].map(bad).find(Boolean) : (typeof n[k] === 'object' ? bad(n[k]) : null); if(r) return r; } return null; }; const b = bad(ast); if(b){ io.err(this.pname() + ': 1: Syntax error: ' + b + '\n'); return 2; } }
    try { return await this.execList(ast, io); }
    catch(e){ if(e && e.sig === 'exit'){ throw e; } if(e && e.sig === 'abort') throw e; if(e && e.sig){ return this.last; } if(e instanceof SyntaxErr || (e && e.shellMsg)){ io.err(this.pname() + ': ' + e.message + '\n'); this.last = 1; return 1; } throw e; }
  }
  async tick(){ if(this.ctl.abort){ this.ctl.abort = false; throw {sig: 'abort'}; } if(++this.ctl.steps % 1500 === 0) await yieldNow(); }
  async execList(list, io){ let st = this.last; for(const it of list.items){ if(it.bg && io.tty && this.interactive) io.out('[1] 4242\n'); st = await this.exec(it.node, io); this.last = st; } return st; }
  async exec(node, io){
    await this.tick();
    switch(node.t){
      case 'list': return this.execList(node, io);
      case 'andor': { const R = node.rest; this.cond = (this.cond || 0) + 1; let st; try { st = await this.exec(node.first, io); } finally { this.cond--; } this.last = st;
        for(let i = 0; i < R.length; i++){ const [op, n] = R[i]; if((op === '&&') === (st === 0)){ const lastOne = i === R.length - 1; if(!lastOne) this.cond = (this.cond || 0) + 1; try { st = await this.exec(n, io); } finally { if(!lastOne) this.cond--; } this.last = st; } }
        return st; }
      case 'pipe': return this.execPipe(node, io);
      case 'simple': return this.execSimple(node, io);
      case 'func': this.funcs[node.name] = node.body; return 0;
      case 'sub': { const sh = this.clone(); sh.ctl = this.ctl; const io2 = await this.redirect(node.redirs, io); try { return await sh.execList(node.body, io2); } catch(e){ if(e && e.sig === 'exit') return e.n; throw e; } }
      case 'group': { const io2 = await this.redirect(node.redirs, io); return this.execList(node.body, io2); }
      case 'arith': { try { const io2 = await this.redirect(node.redirs, io); return arith(await this.expandStr(node.expr, io2), n => this.get(n), (n, v) => this.set(n, String(v))) ? 0 : 1; } catch(e){ if(e && e.sig) throw e; io.err(this.pname() + ': ((: ' + e.message + '\n'); return 1; } }
      case 'dbracket': { if(this.strict){ io.err(this.pname() + ': 1: [[: not found\n'); return 127; } const io2 = await this.redirect(node.redirs, io); try { return (await this.evalDB(node.words, io2)) ? 0 : 1; } catch(e){ if(e.shellMsg) { io.err(this.pname() + ': ' + e.message + '\n'); return 2; } throw e; } }
      case 'if': { const io2 = await this.redirect(node.redirs, io);
        for(const [c, b] of node.conds){ this.cond = (this.cond || 0) + 1; let st; try { st = await this.execList(c, io2); } finally { this.cond--; } if(st === 0) return this.execList(b, io2); }
        if(node.els) return this.execList(node.els, io2); return 0; }
      case 'while': { const io2 = await this.redirect(node.redirs, io); let st = 0;
        for(;;){ this.cond = (this.cond || 0) + 1; let c; try { c = await this.execList(node.cond, io2); } finally { this.cond--; } if((c === 0) === node.until) break;
          try { st = await this.execList(node.body, io2); } catch(e){ if(e && e.sig === 'break'){ if(e.n > 1) throw sig('break', e.n - 1); break; } if(e && e.sig === 'continue'){ if(e.n > 1) throw sig('continue', e.n - 1); continue; } throw e; } }
        return st; }
      case 'for': { const io2 = await this.redirect(node.redirs, io); let vals = []; if(node.words === null) vals = this.pos.slice(); else for(const w of node.words) vals.push(...await this.expandWord(w, io)); let st = 0;
        for(const v of vals){ this.set(node.name, v); try { st = await this.execList(node.body, io2); } catch(e){ if(e && e.sig === 'break'){ if(e.n > 1) throw sig('break', e.n - 1); break; } if(e && e.sig === 'continue'){ if(e.n > 1) throw sig('continue', e.n - 1); continue; } throw e; } }
        return st; }
      case 'cfor': { const A = s => arith(s, n => this.get(n), (n, v) => this.set(n, String(v))); const ev = async s => A(await this.expandStr(s || '0', io)); let st = 0; await ev(node.init);
        while((node.cond || '').trim() === '' || await ev(node.cond)){ try { st = await this.execList(node.body, io); } catch(e){ if(e && e.sig === 'break'){ if(e.n > 1) throw sig('break', e.n - 1); break; } if(e && e.sig === 'continue'){ if(e.n > 1) throw sig('continue', e.n - 1); } else throw e; } await ev(node.step); }
        return st; }
      case 'case': { const io2 = await this.redirect(node.redirs, io); const w = await this.expandStr(node.word, io);
        for(const it of node.items){ for(const p of it.pats){ const pat = (await this.expandPattern(p, io)); if(new RegExp(globToRe(pat)).test(w)) return this.execList(it.body, io2); } } return 0; }
    }
    throw new Error('unknown node ' + node.t);
  }
  async execPipe(node, io){
    let input = null, st = 0;
    for(let i = 0; i < node.cmds.length; i++){
      const last = i === node.cmds.length - 1; let buf = '';
      const io2 = Object.assign({}, io, last ? {} : {out: s => { buf += s; }, tty: false}); if(input !== null) io2.stdin = {buf: input, pos: 0};
      st = await this.exec(node.cmds[i], io2); input = buf;
    }
    return node.neg ? (st === 0 ? 1 : 0) : st;
  }
  async redirect(redirs, io){
    if(!redirs || !redirs.length) return io;
    const io2 = Object.assign({}, io);
    for(const r of redirs){
      const op = r.redir; let target = r.heredoc ? '' : await this.expandStr(r.target, io);
      if(op === '<<' || op === '<<-'){ const body = r.quoted ? r.body : await this.expandHere(r.body, io); io2.stdin = {buf: body, pos: 0}; continue; }
      if(op === '<<<'){ io2.stdin = {buf: target + '\n', pos: 0}; continue; }
      if(op === '<'){ try { io2.stdin = {buf: this.fs.read(this.P(target)), pos: 0}; } catch(e){ io.err(this.pname() + ': ' + target + ': ' + (MSG[e.code] || e.code) + '\n'); throw {sig: 'redirfail'}; } continue; }
      if(op === '>&' || op === '<&'){ if(target === '1' || target === '2'){ const dst = target === '1' ? io2.out : io2.err; if(r.fd === 2) io2.err = dst; else io2.out = dst; } else if(target === '-'){ } continue; }
      const sink = target === '/dev/null' ? (() => {}) : (() => { const p = this.P(target); try { this.fs.write(p, '', op.endsWith('>>')); } catch(e){ io.err(this.pname() + ': ' + target + ': ' + (MSG[e.code] || e.code) + '\n'); throw {sig: 'redirfail'}; } return s => { this.fs.write(p, s, true); }; })();
      if(op === '&>' || op === '&>>'){ io2.out = sink; io2.err = sink; } else if(r.fd === 2) io2.err = sink; else { io2.out = sink; io2.tty = false; }
    }
    return io2;
  }
  async expandHere(body, io){ // $var and $(cmd) in here-documents
    let out = '', i = 0; while(i < body.length){ const c = body[i];
      if(c === '\\' && '$`\\'.includes(body[i + 1])){ out += body[i + 1]; i += 2; continue; }
      if(c === '$' || c === '`'){ const r = await this.dollar(body, i, io, true); if(r){ out += r.value; i = r.end; continue; } }
      out += c; i++; }
    return out;
  }
  async execSimple(node, io){
    this.lineno++;
    let words = []; try { for(const w of node.words) words.push(...await this.expandWord(w, io)); } catch(e){ if(e && e.shellMsg){ io.err(this.pname() + ': ' + e.message + '\n'); return 1; } throw e; }
    const saved = [];
    for(const a of node.assigns){
      const m = /^([A-Za-z_]\w*)(?:\[([^\]]*)\])?(\+?)=([\s\S]*)$/.exec(a); const name = m[1]; let val = m[4]; if(this.strict && val[0] === '('){ io.err(this.pname() + ': 1: Syntax error: "(" unexpected\n'); return 2; }
      if(!words.length){} else saved.push([name, this.vars[name], this.exp.has(name)]);
      if(/^\(([\s\S]*)\)$/.test(val) && !m[2]){ const inner = val.slice(1, -1); const arr = []; for(const t of lex(inner)){ if(t.w !== undefined){ if(/^\[\d+\]=/.test(t.w)) arr[+/^\[(\d+)\]/.exec(t.w)[1]] = await this.expandStr(t.w.replace(/^\[\d+\]=/, ''), io); else arr.push(...await this.expandWord(t.w, io)); } } this.vars[name] = m[3] ? (Array.isArray(this.vars[name]) ? this.vars[name] : this.vars[name] ? [this.vars[name]] : []).concat(arr) : arr; }
      else { val = await this.expandStr(val.replace(/^~(?=\/|$)/, this.home), io, true);
        if(m[2] !== undefined){ let idx = m[2]; if(idx !== '@' && idx !== '*'){ const arr = Array.isArray(this.vars[name]) ? this.vars[name] : (this.vars[name] !== undefined ? [this.vars[name]] : []); let k = arith(idx, n => this.get(n), () => {}); if(this.zsh) k--; arr[k] = val; this.vars[name] = arr; } }
        else { if(m[3]) val = (Array.isArray(this.vars[name]) ? this.vars[name][0] : this.get(name)) + val; this.set(name, val); } }
      if(words.length) this.exp.add(name);
    }
    let io2; try { io2 = await this.redirect(node.redirs, io); } catch(e){ if(e && e.sig === 'redirfail') return 1; throw e; }
    if(!words.length) return 0;
    if(this.opts.x) io.err('+ ' + words.join(' ') + '\n');
    let st;
    try { st = await this.runCommand(words, io2, 0); }
    finally { for(const [n, v, e] of saved.reverse()){ if(v === undefined) delete this.vars[n]; else this.vars[n] = v; if(!e) this.exp.delete(n); } }
    if(this.opts.e && st !== 0 && !this.cond) throw {sig: 'exit', n: st};
    return st;
  }
  async runCommand(words, io, depth){
    let name = words[0], args = words.slice(1);
    if(this.aliases[name] !== undefined && depth < 5){ const t = lex(this.aliases[name]).filter(x => x.w !== undefined); const nw = []; for(const x of t) nw.push(...await this.expandWord(x.w, io)); return this.runCommand(nw.concat(args), io, depth + 1); }
    if(this.funcs[name]){ return this.callFunc(name, args, io); }
    if(this.strict && PosixShell.STRICT_MISSING.has(name)){ io.err(this.pname() + ': 1: ' + name + ': not found\n'); return 127; }
    if(!this.zsh && !this.ksh && name === 'print'){ /* bash has no print */ }
    const b = PosixShell.cmds[name];
    if(b){ try { const st = await b.call(this, args, io, name); return typeof st === 'number' ? st : 0; } catch(e){ if(e && e.sig) throw e; if(e && e.code && MSG[e.code]){ io.err(name + ': ' + (e.path || '') + ': ' + MSG[e.code] + '\n'); return 1; } throw e; } }
    if(name.includes('/')) return this.runFile(name, args, io);
    io.err(this.zsh ? 'zsh: command not found: ' + name + '\n' : this.strict ? this.pname() + ': 1: ' + name + ': not found\n' : this.ksh ? this.pname() + ': ' + name + ': not found\n' : this.pname() + ': ' + name + ': command not found\n'); return 127;
  }
  async callFunc(name, args, io){
    const saved = this.pos; this.pos = args; const frame = {saved: {}}; this.frames.push(frame); if(this.frames.length > 200){ this.frames.pop(); this.pos = saved; io.err(this.pname() + ': ' + name + ': maximum function nesting level exceeded\n'); return 1; }
    try { return await this.exec(this.funcs[name], io); }
    catch(e){ if(e && e.sig === 'return') return e.n; throw e; }
    finally { this.pos = saved; this.frames.pop(); for(const k in frame.saved){ if(frame.saved[k] === undefined) delete this.vars[k]; else this.vars[k] = frame.saved[k]; } }
  }
  async runFile(path, args, io){
    const p = this.P(path), n = this.fs.get(p);
    if(!n){ io.err(this.pname() + ': ' + path + ': No such file or directory\n'); return 127; }
    if(n.t === 'd'){ io.err(this.pname() + ': ' + path + ': Is a directory\n'); return 126; }
    if(!n.x){ io.err(this.zsh ? 'zsh: permission denied: ' + path + '\n' : this.pname() + ': ' + path + ': Permission denied\n'); return 126; }
    return this.runScript(path, n.d, args, io);
  }
  async runScript(path, text, args, io, kind){
    const m = /^#!\s*\/(?:usr\/)?(?:bin\/)?(?:env\s+)?(sh|bash|ksh|zsh|csh|tcsh)\b/.exec(text); if(!kind && m && m[1] !== this.kind){ if(m[1] === 'csh' || m[1] === 'tcsh'){ return PosixShell.cmds.csh.call(this, [path].concat(args), io, 'csh'); } kind = m[1]; }
    const child = this.spawn(path, args, kind); child.interactive = false;
    if(this.ui.cols) child.ui = this.ui;
    try { const st = await child.runString(text.replace(/\r\n/g, '\n'), io); return st; } catch(e){ if(e && e.sig === 'exit') return e.n; throw e; }
  }
  // ----- expansion -----
  async expandStr(raw, io, noTilde){ const f = await this.expandFields(raw, io, {split: false, glob: false}); return f.join(' '); }
  async expandPattern(raw, io){ const f = await this.expandFields(raw, io, {split: false, glob: false, pattern: true}); return f.join(' '); }
  async expandWord(raw, io){ const out = []; for(const w of (this.strict ? [raw] : braceExpand(raw))) out.push(...await this.expandFields(w, io, {split: true, glob: true})); return out; }
  async expandFields(raw, io, o){
    const fields = [{segs: [], force: false}]; const cur = () => fields[fields.length - 1]; const add = (s, q) => { if(s !== '') cur().segs.push({s, q}); else if(q) cur().force = true; }; const nf = () => fields.push({segs: [], force: false});
    const n = raw.length; let i = 0;
    if(raw[0] === '~' && (n === 1 || raw[1] === '/')){ add(this.home, true); i = 1; }
    const addSplit = s => { const parts = s.split(/[ \t\n]+/); parts.forEach((p, k) => { if(k > 0) nf(); if(p) add(p, false); }); };
    while(i < n){
      const c = raw[i];
      if(c === '\\'){ if(raw[i + 1] === '\n'){ i += 2; continue; } add(raw[i + 1] === undefined ? '\\' : raw[i + 1], true); i += 2; continue; }
      if(c === "'"){ const e = raw.indexOf("'", i + 1); add(raw.slice(i + 1, e), true); i = e + 1; continue; }
      if(c === '"'){ i++; cur().force = true;
        while(raw[i] !== '"' && i < n){ const d = raw[i];
          if(d === '\\' && '$`"\\\n'.includes(raw[i + 1])){ if(raw[i + 1] !== '\n') add(raw[i + 1], true); i += 2; continue; }
          if(d === '$' || d === '`'){ const r = await this.dollar(raw, i, io, true); if(r){ if(r.multi){ r.multi.forEach((m, k) => { if(k > 0) nf(); add(m, true); }); if(!r.multi.length) { } } else add(r.value, true); i = r.end; continue; } }
          add(d, true); i++; }
        i++; continue; }
      if(c === '$' && raw[i + 1] === "'"){ let j = i + 2, s = ''; while(j < n && raw[j] !== "'"){ if(raw[j] === '\\'){ const x = raw[j + 1]; s += ({n: '\n', t: '\t', r: '\r', e: '\x1b', a: '\x07', '\\': '\\', "'": "'", '"': '"'})[x] !== undefined ? ({n: '\n', t: '\t', r: '\r', e: '\x1b', a: '\x07', '\\': '\\', "'": "'", '"': '"'})[x] : '\\' + x; j += 2; } else s += raw[j++]; } add(s, true); i = j + 1; continue; }
      if(c === '$' || c === '`'){ const r = await this.dollar(raw, i, io, false); if(r){ if(r.multi){ r.multi.forEach((m, k) => { if(k > 0) nf(); add(m, true); }); } else if(o.split) addSplit(r.value); else add(r.value, true); i = r.end; continue; } }
      add(c, false); i++;
    }
    const outs = [];
    for(const f of fields){
      if(!f.segs.length && !f.force) continue;
      const hasGlob = o.glob && f.segs.some(s => !s.q && /[*?\[]/.test(s.s));
      if(o.pattern){ outs.push(f.segs.map(s => s.q ? s.s.replace(/[*?\[\]\\]/g, '\\$&') : s.s).join('')); continue; }
      if(hasGlob){ const pat = f.segs.map(s => s.q ? s.s.replace(/[*?\[\]\\]/g, '\\$&') : s.s).join(''); const m = this.glob(pat); if(m.length){ outs.push(...m); continue; } if(this.zsh){ const e = new Error('no matches found: ' + f.segs.map(s => s.s).join('')); e.shellMsg = true; throw e; } }
      outs.push(f.segs.map(s => s.s).join(''));
    }
    if(!o.split && !outs.length) return [''];
    return outs;
  }
  glob(pat){
    const abs = pat.startsWith('/'); const comps = pat.split('/').filter((x, i) => x !== '' || false); let bases = [abs ? '/' : this.cwd], shown = [abs ? '/' : ''];
    for(let ci = 0; ci < comps.length; ci++){ const comp = comps[ci], last = ci === comps.length - 1; const nb = [], ns = [];
      const isPat = /(^|[^\\])[*?\[]/.test(comp);
      for(let k = 0; k < bases.length; k++){
        if(!isPat){ const lit = comp.replace(/\\(.)/g, '$1'); const p = (bases[k] === '/' ? '' : bases[k]) + '/' + lit; if(this.fs.exists(p) && (last || this.fs.isDir(p))){ nb.push(p); ns.push(shown[k] + (shown[k] && !shown[k].endsWith('/') ? '/' : '') + lit); } continue; }
        let names; try { names = this.fs.list(bases[k]); } catch(e){ continue; }
        const re = new RegExp(globToRe(comp));
        for(const nm of names){ if(nm[0] === '.' && comp[0] !== '.') continue; if(!re.test(nm)) continue; const p = (bases[k] === '/' ? '' : bases[k]) + '/' + nm; if(!last && !this.fs.isDir(p)) continue; nb.push(p); ns.push(shown[k] + (shown[k] && !shown[k].endsWith('/') ? '/' : '') + nm); }
      }
      bases = nb; shown = ns; }
    return shown.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  }
  async dollar(raw, i, io, dq){
    const n = raw.length, c = raw[i];
    if(c === '`'){ const e = raw.indexOf('`', i + 1); if(e < 0) return null; return {value: await this.cmdsub(raw.slice(i + 1, e).replace(/\\`/g, '`'), io), end: e + 1}; }
    const d = raw[i + 1];
    if(d === '(' && raw[i + 2] === '('){ const e = skipParen(raw, i + 1); const inner = raw.slice(i + 3, e - 2); const ex = await this.expandStr(inner, io); try { return {value: String(arith(ex, x => this.get(x), (x, v) => this.set(x, String(v)))), end: e}; } catch(err){ const er = new Error(err.message); er.shellMsg = true; throw er; } }
    if(d === '('){ const e = skipParen(raw, i + 1); return {value: await this.cmdsub(raw.slice(i + 2, e - 1), io), end: e}; }
    if(d === '{'){ const e = skipBrace(raw, i + 1); return this.braceParam(raw.slice(i + 2, e - 1), io, dq, e); }
    if(d === undefined) return null;
    if(/[A-Za-z_]/.test(d)){ let j = i + 1; while(j < n && /\w/.test(raw[j])) j++; const name = raw.slice(i + 1, j); const v = this.getRaw(name);
      if(Array.isArray(v) && this.zsh) return {multi: v.map(String), end: j, value: v.join(' ')};
      return {value: this.get(name), end: j}; }
    if(/\d/.test(d)) return {value: this.get(d), end: i + 2};
    if('@*'.includes(d)){ const v = this.pos; if(d === '@' && dq) return {multi: v.slice(), end: i + 2, value: v.join(' ')}; if(d === '@') return {multi: v.slice(), end: i + 2, value: v.join(' ')}; return {value: v.join(' '), end: i + 2}; }
    if('?#$!-'.includes(d)) return {value: this.get(d), end: i + 2};
    return null;
  }
  async cmdsub(code, io){ let buf = ''; const io2 = {out: s => { buf += s; }, err: io.err, stdin: io.stdin, tty: false, ask: io.ask, cols: io.cols}; const sh = this; try { await sh.runString(code, io2); } catch(e){ if(!(e && e.sig === 'exit')) throw e; } return buf.replace(/\n+$/, ''); }
  async braceParam(body, io, dq, end){
    let m = /^([#!]?)([A-Za-z_]\w*|\d+|[@*#?$!-])(?:\[([^\]]*)\])?([\s\S]*)$/.exec(body);
    if(!m){ const e = new Error('bad substitution'); e.shellMsg = true; throw e; }
    const [, pre, name, sub0, rest] = m; let sub = sub0;
    if(sub !== undefined) sub = await this.expandStr(sub, io);
    let raw = this.getRaw(name), arr = Array.isArray(raw) ? raw : null;
    const isAll = sub === '@' || sub === '*';
    const elem = () => { if(sub === undefined) return arr ? (this.zsh ? arr.join(' ') : arr[0]) : raw; if(isAll) return arr ? arr.join(' ') : raw; let k = arith(sub, x => this.get(x), () => {}); if(!arr) arr = raw === undefined ? [] : [raw]; if(this.zsh && k > 0) k--; if(k < 0) k += arr.length; return arr[k]; };
    if(pre === '#'){ if(isAll) return {value: String((arr || (raw === undefined ? [] : [raw])).length), end}; const v = elem(); return {value: String((v === undefined ? '' : String(v)).length), end}; }
    if(pre === '!'){ if(isAll && arr) return {multi: arr.map((_, k) => String(this.zsh ? k + 1 : k)), value: '', end}; return {value: this.get(String(this.get(name))), end}; }
    if(isAll && arr && !rest) return dq ? {multi: arr.map(String), value: arr.join(' '), end} : {multi: arr.map(String), value: arr.join(' '), end};
    let v = elem(); const unset = v === undefined || v === ''; const isUnset = v === undefined; v = v === undefined ? '' : String(v);
    if(!rest) return {value: v, end};
    const op = /^(:-|:=|:\+|:\?|-|=|\+|\?|##|#|%%|%|\/\/|\/#|\/%|\/|:|\^\^|\^|,,|,)/.exec(rest); if(!op) { const e = new Error('bad substitution'); e.shellMsg = true; throw e; }
    const o = op[1], arg = rest.slice(o.length); const A = async () => this.expandStr(arg, io);
    const globs = async s => new RegExp(globToRe(await this.expandPattern(s, io), false));
    switch(o){
      case ':-': return {value: unset ? await A() : v, end}; case '-': return {value: isUnset ? await A() : v, end};
      case ':=': if(unset){ const a = await A(); this.set(name, a); return {value: a, end}; } return {value: v, end};
      case '=': if(isUnset){ const a = await A(); this.set(name, a); return {value: a, end}; } return {value: v, end};
      case ':+': return {value: unset ? '' : await A(), end}; case '+': return {value: isUnset ? '' : await A(), end};
      case ':?': case '?': if(o === ':?' ? unset : isUnset){ const e = new Error(name + ': ' + (arg ? await A() : 'parameter null or not set')); e.shellMsg = true; throw e; } return {value: v, end};
      case '#': case '##': { const re = await globs(arg); for(let k = o === '#' ? 0 : v.length; o === '#' ? k <= v.length : k >= 0; o === '#' ? k++ : k--){ if(new RegExp('^' + re.source + '$').test(v.slice(0, k))) return {value: v.slice(k), end}; } return {value: v, end}; }
      case '%': case '%%': { const re = await globs(arg); for(let k = o === '%' ? v.length : 0; o === '%' ? k >= 0 : k <= v.length; o === '%' ? k-- : k++){ if(new RegExp('^' + re.source + '$').test(v.slice(k))) return {value: v.slice(0, k), end}; } return {value: v, end}; }
      case '/': case '//': case '/#': case '/%': { const si = arg.search(/(?<!\\)\//); const pat = si < 0 ? arg : arg.slice(0, si), rep = si < 0 ? '' : await this.expandStr(arg.slice(si + 1), io); let re = (await globs(pat)).source; if(o === '/#') re = '^' + re; if(o === '/%') re = re + '$'; return {value: v.replace(new RegExp(re, o === '//' ? 'g' : ''), () => rep), end}; }
      case ':': { const mm = /^\s*(-?\d+)?(?::(-?\d+))?\s*$/.exec(await A()); if(!mm){ return {value: v, end}; } let off = +mm[1] || 0; if(off < 0) off += v.length; return {value: mm[2] !== undefined ? v.substr(off, +mm[2] < 0 ? v.length - off + +mm[2] : +mm[2]) : v.slice(off), end}; }
      case '^^': return {value: v.toUpperCase(), end}; case '^': return {value: v.charAt(0).toUpperCase() + v.slice(1), end}; case ',,': return {value: v.toLowerCase(), end}; case ',': return {value: v.charAt(0).toLowerCase() + v.slice(1), end};
    }
  }
  // ----- tests -----
  async evalDB(words, io){
    const toks = []; for(let i = 0; i < words.length; i++){ const w = words[i]; if(['&&', '||', '(', ')', '!'].includes(w)) toks.push({op: w}); else toks.push({raw: w}); }
    let p = 0; const self = this;
    const val = async t => (await self.expandStr(t.raw, io));
    async function orE(){ let a = await andE(); while(toks[p] && toks[p].op === '||'){ p++; const b = await andE(); a = a || b; } return a; }
    async function andE(){ let a = await notE(); while(toks[p] && toks[p].op === '&&'){ p++; const b = await notE(); a = a && b; } return a; }
    async function notE(){ if(toks[p] && toks[p].op === '!'){ p++; return !(await notE()); } return prim(); }
    async function prim(){
      const t = toks[p]; if(!t) throw Object.assign(new Error('syntax error in conditional expression'), {shellMsg: true});
      if(t.op === '('){ p++; const v = await orE(); p++; return v; }
      const nx = toks[p + 1];
      if(/^-[a-zA-Z]$/.test(t.raw) && nx && nx.raw !== undefined && !(toks[p + 2] && toks[p + 2].raw !== undefined && /^(==|!=|=|=~|-eq|-ne|-lt|-le|-gt|-ge|<|>)$/.test(nx.raw) && false)){ if(!(nx.raw && /^(==|!=|=~|=|<|>|-eq|-ne|-lt|-gt|-le|-ge)$/.test(nx.raw) && toks[p + 2])){ p += 2; return self.unaryTest(t.raw, await val(nx)); } }
      if(nx && nx.raw !== undefined && /^(==|!=|=|=~|-eq|-ne|-lt|-le|-gt|-ge|<|>|-nt|-ot|-ef)$/.test(nx.raw)){
        const op = nx.raw, r = toks[p + 2]; p += 3; const a = await val(t);
        if(op === '==' || op === '=' || op === '!='){ const pat = await self.expandPattern(r.raw, io); const m = new RegExp(globToRe(pat)).test(a); return op === '!=' ? !m : m; }
        if(op === '=~'){ let rx = await self.expandStr(r.raw, io); try { const m = new RegExp(rx).exec(a); if(m){ self.vars.BASH_REMATCH = Array.from(m, x => x === undefined ? '' : x); self.vars.match = self.vars.BASH_REMATCH; } return !!m; } catch(e){ return false; } }
        return self.binaryTest(op, a, await val(r));
      }
      p++; return (await val(t)) !== '';
    }
    const r = await orE(); return r;
  }
  unaryTest(op, v){
    const fs = this.fs, path = this.P(v);
    switch(op){ case '-e': return fs.exists(path); case '-f': return fs.isFile(path); case '-d': return fs.isDir(path); case '-z': return v === ''; case '-n': return v !== ''; case '-r': case '-w': return fs.exists(path); case '-x': { const n = fs.get(path); return !!n && (n.t === 'd' || !!n.x); } case '-s': { const n = fs.get(path); return !!n && (n.t === 'f' ? n.d.length > 0 : true); } case '-L': case '-h': return false; case '-v': return this.vars[v] !== undefined; }
    throw Object.assign(new Error('unary operator expected'), {shellMsg: true});
  }
  binaryTest(op, a, b){
    const num = x => { if(!/^-?\d+$/.test(String(x).trim())) throw Object.assign(new Error('[: ' + x + ': integer expression expected'), {shellMsg: true}); return +x; };
    if(op === '==' && this.strict){ const e = new Error('1: [: ==: unexpected operator'); e.shellMsg = true; throw e; } switch(op){ case '=': case '==': return a === b; case '!=': return a !== b; case '<': return a < b; case '>': return a > b; case '-eq': return num(a) === num(b); case '-ne': return num(a) !== num(b); case '-lt': return num(a) < num(b); case '-le': return num(a) <= num(b); case '-gt': return num(a) > num(b); case '-ge': return num(a) >= num(b); case '-nt': return (this.fs.get(this.P(a)) || {m: 0}).m > (this.fs.get(this.P(b)) || {m: 0}).m; case '-ot': return (this.fs.get(this.P(a)) || {m: 0}).m < (this.fs.get(this.P(b)) || {m: 0}).m; case '-ef': return this.P(a) === this.P(b); }
    return false;
  }
  testArgs(args){ // [ ... ] and test
    const a = args.slice(); let p = 0; const self = this;
    function orE(){ let r = andE(); while(a[p] === '-o'){ p++; const b = andE(); r = r || b; } return r; }
    function andE(){ let r = notE(); while(a[p] === '-a'){ p++; const b = notE(); r = r && b; } return r; }
    function notE(){ if(a[p] === '!'){ p++; return !notE(); } return prim(); }
    function prim(){
      if(a[p] === '('){ p++; const v = orE(); p++; return v; }
      if(p >= a.length) return false;
      if(a[p + 1] !== undefined && /^(=|==|!=|-eq|-ne|-lt|-le|-gt|-ge|<|>|-nt|-ot|-ef)$/.test(a[p + 1]) && a[p + 2] !== undefined){ const r = self.binaryTest(a[p + 1], a[p], a[p + 2]); p += 3; return r; }
      if(/^-[a-zA-Z]$/.test(a[p]) && a[p + 1] !== undefined){ const r = self.unaryTest(a[p], a[p + 1]); p += 2; return r; }
      return a[p++] !== '';
    }
    return orE();
  }
}
PosixShell.cmds = {};
PosixShell.STRICT_MISSING = new Set(['source', 'let', 'declare', 'typeset', 'shopt', 'pushd', 'popd', 'history', 'print', 'select', 'compgen', 'complete', 'mapfile', 'readarray', 'disown', 'bind', 'whence', 'dirs', 'pbcopy']);
window.PosixShell = PosixShell;
})();
/* Bash / Zsh commands */
(function(){
'use strict';
const S = PosixShell, C = S.cmds, {globToRe, arith} = PX;
const MSG = {ENOENT: 'No such file or directory', EISDIR: 'Is a directory', ENOTDIR: 'Not a directory', EEXIST: 'File exists', ENOTEMPTY: 'Directory not empty'};
const em = e => MSG[e.code] || e.code || e.message;
const BLUE = '\x1b[1;34m', GREEN = '\x1b[1;32m', CYAN = '\x1b[1;36m', RESET = '\x1b[0m';
function opts(args, spec){ // spec: string of flag letters that take no value; returns {f:Set, v:{}, rest:[]}
  const f = new Set(), v = {}, rest = []; let done = false;
  for(let i = 0; i < args.length; i++){ const a = args[i];
    if(done || a === '-' || a[0] !== '-' || a.length === 1){ rest.push(a); continue; }
    if(a === '--'){ done = true; continue; }
    if(a.startsWith('--')){ const k = a.slice(2).split('=')[0]; if(a.includes('=')) v[k] = a.split('=').slice(1).join('='); else f.add(k); continue; }
    if(/^-\d+$/.test(a)){ v.n = a.slice(1); continue; }
    for(let j = 1; j < a.length; j++){ const ch = a[j]; if(spec.val && spec.val.includes(ch)){ v[ch] = a.slice(j + 1) || args[++i]; break; } f.add(ch); } }
  return {f, v, rest};
}
async function readIn(io){ if(io.stdin){ const t = io.stdin.buf.slice(io.stdin.pos); io.stdin.pos = io.stdin.buf.length; return t; } let t = ''; for(;;){ const l = await io.ask(''); if(l === null) break; t += l + '\n'; } return t; }
async function inputs(sh, args, io, cmd){ // [{name,text}] for files or stdin
  if(!args.length) return [{name: '-', text: await readIn(io)}];
  const out = []; for(const a of args){ if(a === '-'){ out.push({name: '-', text: await readIn(io)}); continue; } try { out.push({name: a, text: sh.fs.read(sh.P(a))}); } catch(e){ io.err(cmd + ': ' + a + ': ' + em(e) + '\n'); out.err = true; } } return out;
}
const lns = t => { if(t === '') return []; const a = t.split('\n'); if(a[a.length - 1] === '') a.pop(); return a; };
const pad2 = n => String(n).padStart(2, '0');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FMON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], FDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function strftime(f, d){ return f.replace(/%([a-zA-Z%])/g, (m, c) => { switch(c){ case 'Y': return d.getFullYear(); case 'y': return pad2(d.getFullYear() % 100); case 'm': return pad2(d.getMonth() + 1); case 'd': return pad2(d.getDate()); case 'e': return String(d.getDate()).padStart(2, ' '); case 'H': return pad2(d.getHours()); case 'I': return pad2(d.getHours() % 12 || 12); case 'M': return pad2(d.getMinutes()); case 'S': return pad2(d.getSeconds()); case 'p': return d.getHours() < 12 ? 'AM' : 'PM'; case 'A': return FDAY[d.getDay()]; case 'a': return DAY[d.getDay()]; case 'B': return FMON[d.getMonth()]; case 'b': case 'h': return MON[d.getMonth()]; case 'j': return String(Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5)).padStart(3, '0'); case 's': return Math.floor(d / 1000); case 'Z': return 'IST'; case 'z': return '+0530'; case 'F': return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); case 'T': return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); case 'D': return pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()) + '/' + pad2(d.getFullYear() % 100); case 'n': return '\n'; case 't': return '\t'; case '%': return '%'; case 'u': return d.getDay() || 7; case 'w': return d.getDay(); } return m; }); }
function printfFmt(fmt, args){
  const esc = s => s.replace(/\\(n|t|r|e|a|\\|"|'|0\d{0,2}|x[0-9a-fA-F]{1,2})/g, (m, c) => ({n: '\n', t: '\t', r: '\r', e: '\x1b', a: '\x07', '\\': '\\', '"': '"', "'": "'"})[c] !== undefined ? ({n: '\n', t: '\t', r: '\r', e: '\x1b', a: '\x07', '\\': '\\', '"': '"', "'": "'"})[c] : c[0] === 'x' ? String.fromCharCode(parseInt(c.slice(1), 16)) : String.fromCharCode(parseInt(c.slice(1) || '0', 8)));
  let out = '', ai = 0; const re = /%([-+ 0#]*)(\d+|\*)?(?:\.(\d+))?([sdifxXoceEgGb%])/g;
  const once = () => { let last = 0, used = false; fmt.replace(re, (m, fl, w, pr, c, off) => { out += esc(fmt.slice(last, off)); last = off + m.length; if(c === '%'){ out += '%'; return m; } used = true; let a = args[ai++]; let s; if(a === undefined) a = (c === 's' || c === 'b' || c === 'c') ? '' : '0';
      if(c === 's' || c === 'b'){ s = c === 'b' ? esc(String(a)) : String(a); if(pr !== undefined) s = s.slice(0, +pr); } else if(c === 'c') s = String(a)[0] || '';
      else if(c === 'd' || c === 'i'){ s = String(parseInt(a, /^0x/i.test(a) ? 16 : 10) || 0); if(fl.includes('+') && +s >= 0) s = '+' + s; } else if(c === 'f' || c === 'e' || c === 'g' || c === 'E' || c === 'G'){ const v = parseFloat(a) || 0; s = c === 'f' ? v.toFixed(pr === undefined ? 6 : +pr) : v.toExponential(pr === undefined ? 6 : +pr); } else if(c === 'x') s = (parseInt(a, 10) || 0).toString(16); else if(c === 'X') s = (parseInt(a, 10) || 0).toString(16).toUpperCase(); else if(c === 'o') s = (parseInt(a, 10) || 0).toString(8);
      if(w){ const wd = w === '*' ? +(args[ai - 2] || 0) : +w; if(fl.includes('-')) s = s.padEnd(wd); else if(fl.includes('0') && /[dfixXo]/.test(c)){ const neg = s[0] === '-' || s[0] === '+'; s = (neg ? s[0] : '') + s.slice(neg ? 1 : 0).padStart(wd - (neg ? 1 : 0), '0'); } else s = s.padStart(wd); }
      out += s; return m; }); out += esc(fmt.slice(last)); return used; };
  if(!once()) return out; while(ai < args.length){ if(!once()) break; } return out;
}
// ---------- builtins ----------
C.echo = async function(args, io){ let nl = true, e = false; while(args[0] && /^-[neE]+$/.test(args[0])){ if(args[0].includes('n')) nl = false; if(args[0].includes('e')) e = true; if(args[0].includes('E')) e = false; args = args.slice(1); } let s = args.join(' '); if(this.strict) e = true; if(e || (this.zsh)) s = s.replace(/\\(n|t|r|e|a|\\|c)/g, (m, c) => c === 'c' ? '' : ({n: '\n', t: '\t', r: '\r', e: '\x1b', a: '\x07', '\\': '\\'})[c]); io.out(s + (nl ? '\n' : '')); };
C.printf = async function(args, io){ if(!args.length){ io.err('printf: usage: printf format [arguments]\n'); return 2; } io.out(printfFmt(args[0], args.slice(1))); };
C.print = async function(args, io){ if(!this.zsh && !this.ksh){ io.err('bash: print: command not found\n'); return 127; } const o = opts(args, {}); let s = o.f.has('l') ? o.rest.join('\n') : o.rest.join(' '); io.out(s + (o.f.has('n') ? '' : '\n')); };
C.pwd = async function(args, io){ io.out(this.cwd + '\n'); };
C.cd = async function(args, io){ let t = args[0]; if(t === undefined || t === '~') t = this.home; else if(t === '-'){ t = this.oldpwd; io.out(t + '\n'); } else if(t.startsWith('~/')) t = this.home + t.slice(1);
  const p = this.P(t); if(!this.fs.exists(p)){ io.err((this.zsh ? 'cd: no such file or directory: ' + args[0] : 'bash: cd: ' + args[0] + ': No such file or directory') + '\n'); return 1; } if(!this.fs.isDir(p)){ io.err((this.zsh ? 'cd: not a directory: ' + args[0] : 'bash: cd: ' + args[0] + ': Not a directory') + '\n'); return 1; }
  this.oldpwd = this.cwd; this.cwd = p; this.vars.OLDPWD = this.oldpwd; this.vars.PWD = p; };
C.exit = async function(args){ throw {sig: 'exit', n: args[0] !== undefined ? (+args[0] & 255) : this.last}; };
C.logout = C.exit;
C.return = async function(args){ throw {sig: 'return', n: args[0] !== undefined ? +args[0] : this.last}; };
C.break = async function(args){ throw {sig: 'break', n: +args[0] || 1}; };
C.continue = async function(args){ throw {sig: 'continue', n: +args[0] || 1}; };
C.true = async function(){ return 0; }; C.false = async function(){ return 1; }; C[':'] = C.true;
C.export = async function(args, io){ if(!args.length){ Object.keys(this.vars).filter(k => this.exp.has(k)).sort().forEach(k => io.out('declare -x ' + k + '="' + this.vars[k] + '"\n')); return 0; } for(const a of args){ if(a === '-p') continue; const m = /^([A-Za-z_]\w*)(?:=([\s\S]*))?$/.exec(a); if(!m){ io.err(this.pname() + ': export: `' + a + "': not a valid identifier\n"); return 1; } if(m[2] !== undefined) this.vars[m[1]] = m[2]; this.exp.add(m[1]); if(this.vars[m[1]] === undefined) this.vars[m[1]] = ''; } };
C.unset = async function(args){ for(const a of args.filter(x => !x.startsWith('-'))){ delete this.vars[a]; this.exp.delete(a); delete this.funcs[a]; } };
C.local = async function(args, io){ const fr = this.frames[this.frames.length - 1]; if(!fr){ io.err(this.pname() + ': local: can only be used in a function\n'); return 1; } for(const a of args){ const m = /^([A-Za-z_]\w*)(?:=([\s\S]*))?$/.exec(a); if(!m) continue; if(!(m[1] in fr.saved)) fr.saved[m[1]] = this.vars[m[1]]; if(m[2] !== undefined) this.vars[m[1]] = m[2]; else delete this.vars[m[1]]; } };
C.declare = async function(args, io){ const o = opts(args, {}); for(const a of o.rest){ const m = /^([A-Za-z_]\w*)(?:=([\s\S]*))?$/.exec(a); if(!m) continue; if(this.frames.length){ const fr = this.frames[this.frames.length - 1]; if(!(m[1] in fr.saved)) fr.saved[m[1]] = this.vars[m[1]]; } if(m[2] !== undefined) this.vars[m[1]] = m[2]; else if(o.f.has('a')) this.vars[m[1]] = []; if(o.f.has('x')) this.exp.add(m[1]); } if(!o.rest.length) Object.keys(this.vars).sort().forEach(k => io.out(k + '=' + this.vars[k] + '\n')); };
C.typeset = C.declare; C.readonly = async function(args){ for(const a of args){ const m = /^(\w+)=(.*)$/.exec(a); if(m) this.vars[m[1]] = m[2]; } };
C.let = async function(args, io){ let v = 0; for(const a of args){ v = arith(a, n => this.get(n), (n, x) => this.set(n, String(x))); } return v ? 0 : 1; };
C.shift = async function(args){ const n = +args[0] || 1; if(n > this.pos.length) return 1; this.pos = this.pos.slice(n); };
C.set = async function(args, io){ if(!args.length){ Object.keys(this.vars).sort().forEach(k => io.out(k + '=' + (Array.isArray(this.vars[k]) ? '(' + this.vars[k].join(' ') + ')' : this.vars[k]) + '\n')); return 0; }
  let i = 0; for(; i < args.length; i++){ const a = args[i]; if(a === '--'){ this.pos = args.slice(i + 1); return 0; } if(/^[-+][a-zA-Z]+$/.test(a)){ const on = a[0] === '-'; for(const ch of a.slice(1)){ if(ch === 'e' || ch === 'x' || ch === 'u') this.opts[ch] = on; } } else if(a === '-o' || a === '+o'){ i++; } else { this.pos = args.slice(i); return 0; } } return 0; };
C.setopt = C.unsetopt = C.autoload = C.zmodload = C.shopt = C.bindkey = C.compinit = async function(){ return 0; };
C.alias = async function(args, io){ if(!args.length){ Object.keys(this.aliases).sort().forEach(k => io.out('alias ' + k + "='" + this.aliases[k] + "'\n")); return 0; } for(const a of args){ const i = a.indexOf('='); if(i < 0){ if(this.aliases[a] !== undefined) io.out('alias ' + a + "='" + this.aliases[a] + "'\n"); else { io.err(this.pname() + ': alias: ' + a + ': not found\n'); return 1; } } else this.aliases[a.slice(0, i)] = a.slice(i + 1); } };
C.unalias = async function(args){ for(const a of args){ if(a === '-a') this.aliases = {}; else delete this.aliases[a]; } };
C.source = async function(args, io){ if(!args[0]){ io.err(this.pname() + ': source: filename argument required\n'); return 2; } const p = this.P(args[0]); if(!this.fs.isFile(p)){ io.err(this.pname() + ': ' + args[0] + ': No such file or directory\n'); return 1; } const saved = this.pos; if(args.length > 1) this.pos = args.slice(1); try { return await this.runString(this.fs.read(p).replace(/\r\n/g, '\n'), io); } finally { this.pos = saved; } };
C['.'] = C.source;
C.eval = async function(args, io){ return this.runString(args.join(' '), io); };
C.exec = async function(args, io){ if(!args.length) return 0; const st = await this.runCommand(args, io, 0); throw {sig: 'exit', n: st}; };
C.command = async function(args, io){ if(args[0] === '-v'){ const n = args[1]; if(this.funcs[n] || C[n] || this.aliases[n]){ io.out((C[n] && !EXT.has(n) ? n : '/usr/bin/' + n) + '\n'); return 0; } return 1; } const w = args.filter(x => x !== '--'); const f = this.funcs[w[0]]; if(f){ const b = C[w[0]]; if(b) return b.call(this, w.slice(1), io); } return this.runCommand(w, io, 5); };
C.builtin = async function(args, io){ const b = C[args[0]]; if(!b){ io.err(this.pname() + ': builtin: ' + args[0] + ': not a shell builtin\n'); return 1; } return b.call(this, args.slice(1), io); };
C.read = async function(args, io){
  const o = opts(args, {val: 'pnNdtu'}); const names = o.rest.length ? o.rest : ['REPLY']; let line;
  if(io.stdin){ const b = io.stdin; if(b.pos >= b.buf.length) return 1; let j = b.buf.indexOf('\n', b.pos); if(j < 0) j = b.buf.length; line = b.buf.slice(b.pos, j); b.pos = j + 1; }
  else { if(o.v.p && !this.zsh) io.out(o.v.p); line = await io.ask(o.v.p && this.zsh ? '' : (o.v.p || ''), {secret: o.f.has('s')}); if(line === null) return 1; }
  if(!o.f.has('r')) line = line.replace(/\\(.)/g, '$1');
  if(o.v.n) line = line.slice(0, +o.v.n);
  if(names.length === 1 && names[0] !== 'REPLY'){ this.set(names[0], line.replace(/^[ \t]+|[ \t]+$/g, '')); return 0; }
  if(names[0] === 'REPLY'){ this.set('REPLY', line); return 0; }
  const parts = line.trim().split(/[ \t]+/); names.forEach((nm, i) => this.set(nm, i === names.length - 1 ? parts.slice(i).join(' ') : (parts[i] || '')));
  return 0; };
C.test = async function(args, io){ try { return this.testArgs(args) ? 0 : 1; } catch(e){ if(e.shellMsg){ io.err(this.pname() + ': ' + e.message + '\n'); return 2; } throw e; } };
C['['] = async function(args, io){ if(args[args.length - 1] !== ']'){ io.err(this.pname() + ': [: missing `]\'\n'); return 2; } return C.test.call(this, args.slice(0, -1), io); };
C.history = async function(args, io){ if(args[0] === '-c'){ this.hist.length = 0; return 0; } const n = +args[0] || this.hist.length; this.hist.slice(-n).forEach((h, i, a) => io.out(String(this.hist.length - a.length + i + 1).padStart(5) + '  ' + h + '\n')); };
C.clear = async function(args, io){ if(this.ui.clear) this.ui.clear(); }; C.reset = C.clear;
C.wait = C.disown = C.jobs = C.bg = C.fg = async function(){ return 0; };
C.trap = async function(){ return 0; };
C.type = async function(args, io){ let st = 0; for(const a of args){ if(this.aliases[a] !== undefined) io.out(a + ' is aliased to `' + this.aliases[a] + "'\n"); else if(this.funcs[a]) io.out(a + ' is a function\n'); else if(C[a] && !EXT.has(a)) io.out(a + (this.zsh ? ' is a shell builtin\n' : ' is a shell builtin\n')); else if(C[a]) io.out(a + ' is ' + (this.zsh && !['open', 'pbcopy', 'pbpaste', 'sw_vers'].includes(a) ? '/bin/' : '/usr/bin/') + a + '\n'); else { io.err(this.pname() + ': type: ' + a + ': not found\n'); st = 1; } } return st; };
C.which = async function(args, io){ let st = 0; for(const a of args){ if(this.aliases[a] !== undefined) io.out(a + ': aliased to ' + this.aliases[a] + '\n'); else if(C[a] && !EXT.has(a) && this.zsh) io.out(a + ': shell built-in command\n'); else if(C[a]) io.out((this.zsh ? '/bin/' : '/usr/bin/') + a + '\n'); else { io.err(this.zsh ? a + ' not found\n' : ''); st = 1; } } return st; };
C.whence = C.which; C.hash = async function(){ return 0; };
const BUILTIN = new Set(['echo', 'printf', 'pwd', 'cd', 'exit', 'return', 'break', 'continue', 'true', 'false', ':', 'export', 'unset', 'local', 'declare', 'typeset', 'readonly', 'let', 'shift', 'set', 'setopt', 'unsetopt', 'alias', 'unalias', 'source', '.', 'eval', 'exec', 'command', 'builtin', 'read', 'test', '[', 'history', 'type', 'wait', 'jobs', 'trap', 'print', 'which', 'whence', 'hash', 'autoload', 'shopt', 'logout', 'bg', 'fg', 'disown', 'bindkey', 'compinit', 'zmodload', 'clear_', 'help']);
const EXT = new Set(); // filled below: everything that is not BUILTIN is "external"
// ---------- file commands ----------
C.ls = async function(args, io){
  const o = opts(args, {}); const long = o.f.has('l'), all = o.f.has('a'), almost = o.f.has('A'), rec = o.f.has('R'), human = o.f.has('h'), dirOnly = o.f.has('d'), cls = o.f.has('F'), one = o.f.has('1'), byTime = o.f.has('t'), rev = o.f.has('r'), bySize = o.f.has('S');
  const sh = this, fs = this.fs, color = io.tty && !this.zsh ? true : io.tty; let st = 0;
  const grp = this.zsh ? 'staff' : 'user';
  const fmtTime = ms => { const d = new Date(ms), old = Date.now() - ms > 15552000000; return MON[d.getMonth()] + ' ' + String(d.getDate()).padStart(2, ' ') + ' ' + (old ? ' ' + d.getFullYear() : pad2(d.getHours()) + ':' + pad2(d.getMinutes())); };
  const hs = n => { if(!human) return String(n); const u = ['', 'K', 'M', 'G']; let i = 0, v = n; while(v >= 1024 && i < 3){ v /= 1024; i++; } return i ? (v < 10 ? v.toFixed(1) : Math.round(v)) + u[i] : String(n); };
  const dec = (name, n) => { let s = name; if(color){ if(n.t === 'd') s = BLUE + name + RESET; else if(n.x) s = GREEN + name + RESET; } if(cls){ s += n.t === 'd' ? '/' : n.x ? '*' : ''; } return s; };
  const entry = (name, n) => { if(!long) return {text: dec(name, n), len: name.length + (cls && (n.t === 'd' || n.x) ? 1 : 0)}; const size = n.t === 'd' ? 4096 : new Blob([n.d]).size; const perm = (n.t === 'd' ? 'd' : '-') + (n.t === 'd' || n.x ? 'rwxr-xr-x' : 'rw-r--r--'); const links = n.t === 'd' ? 2 + Object.values(n.c).filter(c => c.t === 'd').length : 1; return {text: perm + (this.zsh ? '  ' : ' ') + links + ' ' + (this.zsh ? 'user  ' : 'user ') + grp + ' ' + hs(size).padStart(this.zsh ? 6 : 6) + ' ' + fmtTime(n.m) + ' ' + dec(name, n), len: 0, size, blocks: Math.ceil(size / 1024)}; };
  const show = (names, base, header) => {
    let list = names.slice(); if(!all && !almost) list = list.filter(x => x[0] !== '.');
    if(all && !almost) list = ['.', '..'].concat(list);
    const rows = list.map(nm => { const n = nm === '.' || nm === '..' ? (nm === '.' ? fs.get(base) : fs.get(fs.resolve(base, '..'))) : fs.get(base + (base === '/' ? '' : '/') + nm); return {nm, n}; });
    if(byTime) rows.sort((a, b) => b.n.m - a.n.m); else if(bySize) rows.sort((a, b) => (b.n.t === 'f' ? b.n.d.length : 0) - (a.n.t === 'f' ? a.n.d.length : 0)); if(rev) rows.reverse();
    if(header) io.out(header + ':\n');
    const ents = rows.map(r => entry(r.nm, r.n));
    if(long){ io.out('total ' + ents.reduce((a, e) => a + (e.blocks ? Math.max(4, Math.ceil(e.blocks / 4) * 4) : 0), 0) + '\n'); ents.forEach(e => io.out(e.text + '\n')); }
    else if(!io.tty || one) ents.forEach(e => io.out(e.text + '\n'));
    else { const W = io.cols || this.ui.cols || 80; const n = ents.length; let best = 1; for(let cols = Math.min(n, 40); cols >= 1; cols--){ const rws = Math.ceil(n / cols); const widths = []; for(let c = 0; c < cols; c++){ let w = 0; for(let r = 0; r < rws; r++){ const e = ents[c * rws + r]; if(e) w = Math.max(w, e.len); } widths.push(w); } if(widths.reduce((a, b) => a + b, 0) + 2 * (cols - 1) <= W){ best = cols; break; } }
      const rws = Math.ceil(n / best); const widths = []; for(let c = 0; c < best; c++){ let w = 0; for(let r = 0; r < rws; r++){ const e = ents[c * rws + r]; if(e) w = Math.max(w, e.len); } widths.push(w); }
      for(let r = 0; r < rws; r++){ let line = ''; for(let c = 0; c < best; c++){ const e = ents[c * rws + r]; if(!e) continue; line += e.text + (c < best - 1 && ents[(c + 1) * rws + r] ? ' '.repeat(widths[c] - e.len + 2) : ''); } io.out(line + '\n'); } }
    if(rec) for(const r of rows) if(r.n.t === 'd' && r.nm !== '.' && r.nm !== '..'){ const sub = base + (base === '/' ? '' : '/') + r.nm; io.out('\n'); show(fs.list(sub), sub, (header ? header + '/' : sub) .replace(/^(?!\.)/, '') ? ((header || '.') + '/' + r.nm) : sub); }
  };
  const targets = o.rest.length ? o.rest : ['.']; const files = [], dirs = [];
  for(const t of targets){ const p = this.P(t); const n = fs.get(p); if(!n){ io.err('ls: cannot access \'' + t + '\': No such file or directory\n'.replace('\'' + t + '\'', this.zsh ? t : '\'' + t + '\'').replace('cannot access ', this.zsh ? '' : 'cannot access ')); st = this.zsh ? 1 : 2; continue; } if(n.t === 'd' && !dirOnly) dirs.push([t, p]); else files.push([t, n]); }
  if(files.length){ if(long) files.forEach(([t, n]) => io.out(entry(t, n).text + '\n')); else files.forEach(([t, n]) => io.out(dec(t, n) + '\n')); }
  dirs.forEach(([t, p], i) => { if(files.length || i) io.out('\n'); show(fs.list(p), p, targets.length > 1 || rec ? (rec && targets.length === 1 && t === '.' ? '.' : t) : null); });
  return st; };
C.dir = C.ls; C.ll = async function(args, io){ return C.ls.call(this, ['-l'].concat(args), io); };
C.cat = async function(args, io){ const o = opts(args, {}); if(!o.rest.length && !io.stdin && io.tty !== false && false) return 0; const ins = await inputs(this, o.rest, io, 'cat'); let n = 1; for(const f of ins){ let t = f.text; if(o.f.has('n')) t = lns(t).map(l => String(n++).padStart(6) + '\t' + l).join('\n') + (t.endsWith('\n') || t === '' ? '\n' : ''); io.out(t); } return ins.err ? 1 : 0; };
C.tac = async function(args, io){ const ins = await inputs(this, args, io, 'tac'); ins.forEach(f => io.out(lns(f.text).reverse().join('\n') + '\n')); };
C.rev = async function(args, io){ const ins = await inputs(this, args, io, 'rev'); ins.forEach(f => lns(f.text).forEach(l => io.out(l.split('').reverse().join('') + '\n'))); };
C.mkdir = async function(args, io){ const o = opts(args, {}); let st = 0; if(!o.rest.length){ io.err('mkdir: missing operand\n'); return 1; } for(const a of o.rest){ try { this.fs.mkdir(this.P(a), o.f.has('p')); if(o.f.has('v')) io.out("mkdir: created directory '" + a + "'\n"); } catch(e){ io.err('mkdir: cannot create directory \'' + a + '\': ' + em(e) + '\n'); st = 1; } } return st; };
C.rmdir = async function(args, io){ let st = 0; for(const a of args.filter(x => !x.startsWith('-'))){ const p = this.P(a); if(!this.fs.exists(p)){ io.err('rmdir: failed to remove \'' + a + '\': No such file or directory\n'); st = 1; } else if(!this.fs.isDir(p)){ io.err('rmdir: failed to remove \'' + a + '\': Not a directory\n'); st = 1; } else try { this.fs.rm(p, false); } catch(e){ io.err('rmdir: failed to remove \'' + a + '\': ' + em(e) + '\n'); st = 1; } } return st; };
C.touch = async function(args, io){ let st = 0; for(const a of args.filter(x => !x.startsWith('-'))){ try { this.fs.touch(this.P(a)); } catch(e){ io.err('touch: cannot touch \'' + a + '\': ' + em(e) + '\n'); st = 1; } } if(!args.length){ io.err('touch: missing file operand\n'); return 1; } return st; };
C.rm = async function(args, io){ const o = opts(args, {}); const rec = o.f.has('r') || o.f.has('R'), force = o.f.has('f'); let st = 0; if(!o.rest.length && !force){ io.err('rm: missing operand\n'); return 1; }
  for(const a of o.rest){ const p = this.P(a); const n = this.fs.get(p); if(!n){ if(!force){ io.err('rm: cannot remove \'' + a + '\': No such file or directory\n'); st = 1; } continue; } if(n.t === 'd' && !rec){ io.err('rm: cannot remove \'' + a + '\': Is a directory\n'); st = 1; continue; } if(p === '/' || p === this.cwd && false){ io.err('rm: it is dangerous to operate recursively on \'/\'\n'); st = 1; continue; } this.fs.rm(p, true); if(o.f.has('v')) io.out("removed '" + a + "'\n"); } return st; };
C.cp = async function(args, io){ const o = opts(args, {}); const rec = o.f.has('r') || o.f.has('R'); const a = o.rest; if(a.length < 2){ io.err('cp: missing destination file operand after \'' + (a[0] || '') + '\'\n'); return 1; } const dst = this.P(a[a.length - 1]); let st = 0;
  for(const s of a.slice(0, -1)){ const sp = this.P(s), n = this.fs.get(sp); if(!n){ io.err('cp: cannot stat \'' + s + '\': No such file or directory\n'); st = 1; continue; } if(n.t === 'd' && !rec){ io.err('cp: -r not specified; omitting directory \'' + s + '\'\n'); st = 1; continue; } const target = this.fs.isDir(dst) ? dst + (dst === '/' ? '' : '/') + this.fs.split(sp).pop() : dst; try { this.fs.copy(sp, target); } catch(e){ io.err('cp: cannot create \'' + a[a.length - 1] + '\': ' + em(e) + '\n'); st = 1; } } return st; };
C.mv = async function(args, io){ const a = args.filter(x => !x.startsWith('-')); if(a.length < 2){ io.err('mv: missing destination file operand after \'' + (a[0] || '') + '\'\n'); return 1; } const dst = this.P(a[a.length - 1]); let st = 0;
  for(const s of a.slice(0, -1)){ const sp = this.P(s); if(!this.fs.exists(sp)){ io.err('mv: cannot stat \'' + s + '\': No such file or directory\n'); st = 1; continue; } const target = this.fs.isDir(dst) ? dst + (dst === '/' ? '' : '/') + this.fs.split(sp).pop() : dst; if(target === sp) continue; try { this.fs.move(sp, target); } catch(e){ io.err('mv: cannot move \'' + s + '\': ' + em(e) + '\n'); st = 1; } } return st; };
C.ln = async function(args, io){ const a = args.filter(x => !x.startsWith('-')); try { this.fs.copy(this.P(a[0]), this.P(a[1])); } catch(e){ io.err('ln: ' + em(e) + '\n'); return 1; } };
C.chmod = async function(args, io){ const a = args.filter(x => !x.startsWith('-') || /^-[rwxXst]+$/.test(x)); const mode = a[0]; let st = 0; if(a.length < 2){ io.err('chmod: missing operand\n'); return 1; }
  for(const f of a.slice(1)){ const n = this.fs.get(this.P(f)); if(!n){ io.err('chmod: cannot access \'' + f + '\': No such file or directory\n'); st = 1; continue; } if(/^[0-7]{3,4}$/.test(mode)){ if(parseInt(mode.slice(-3)[0], 8) & 1) n.x = true; else delete n.x; } else if(/^[ugoa]*[+-][rwx]+$/.test(mode)){ const add = mode.includes('+'); if(mode.split(/[+-]/)[1].includes('x')){ if(add) n.x = true; else delete n.x; } } else { io.err('chmod: invalid mode: \'' + mode + '\'\n'); return 1; } } return st; };
C.chown = C.chgrp = async function(){ return 0; };
C.head = async function(args, io){ const o = opts(args, {val: 'n'}); const n = +(o.v.n || 10); const ins = await inputs(this, o.rest, io, 'head'); ins.forEach((f, i) => { if(ins.length > 1) io.out((i ? '\n' : '') + '==> ' + f.name + ' <==\n'); io.out(lns(f.text).slice(0, n).map(l => l + '\n').join('')); }); return ins.err ? 1 : 0; };
C.tail = async function(args, io){ const o = opts(args, {val: 'n'}); let n = +(o.v.n || 10); const ins = await inputs(this, o.rest, io, 'tail'); ins.forEach((f, i) => { if(ins.length > 1) io.out((i ? '\n' : '') + '==> ' + f.name + ' <==\n'); const l = lns(f.text); io.out((String(o.v.n || '').startsWith('+') ? l.slice(n - 1) : l.slice(-n)).map(x => x + '\n').join('')); }); return ins.err ? 1 : 0; };
C.wc = async function(args, io){ const o = opts(args, {}); const ins = await inputs(this, o.rest, io, 'wc'); const all = !o.f.has('l') && !o.f.has('w') && !o.f.has('c') && !o.f.has('m'); let tl = 0, tw = 0, tc = 0;
  const row = (l, w, c, name) => { const cols = []; if(all || o.f.has('l')) cols.push(String(l).padStart(all ? 7 : 1)); if(all || o.f.has('w')) cols.push(String(w).padStart(all ? 7 : 1)); if(all || o.f.has('c') || o.f.has('m')) cols.push(String(c).padStart(all ? 7 : 1)); return cols.join(' ') + (name && name !== '-' ? ' ' + name : '') + '\n'; };
  ins.forEach(f => { const l = (f.text.match(/\n/g) || []).length, w = (f.text.match(/\S+/g) || []).length, c = new Blob([f.text]).size; tl += l; tw += w; tc += c; io.out(row(l, w, c, f.name)); }); if(ins.length > 1) io.out(row(tl, tw, tc, 'total')); return ins.err ? 1 : 0; };
C.grep = async function(args, io){
  const o = opts(args, {val: 'e'}); let pat = o.v.e; const rest = o.rest.slice(); if(pat === undefined) pat = rest.shift(); if(pat === undefined){ io.err('Usage: grep [OPTION]... PATTERNS [FILE]...\n'); return 2; }
  let re; try { let src = o.f.has('F') ? pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : (o.f.has('E') || o.f.has('P') ? pat : pat.replace(/\\([(){}|+?])/g, '\u0001$1').replace(/[(){}|+?]/g, '\\$&').replace(/\u0001/g, '')); if(o.f.has('w')) src = '\\b(?:' + src + ')\\b'; if(o.f.has('x')) src = '^(?:' + src + ')$'; re = new RegExp(src, o.f.has('i') ? 'i' : ''); } catch(e){ io.err('grep: Invalid regular expression\n'); return 2; }
  const rec = o.f.has('r') || o.f.has('R'); let files = rest;
  if(rec){ const out = []; for(const a of (rest.length ? rest : ['.'])){ const p = this.P(a); this.fs.walk(p, (pp, n) => { if(n.t === 'f') out.push({disp: (a === '.' && !rest.length ? '' : a) + pp.slice(p.length === 1 ? 0 : p.length).replace(/^\/?/, a === '.' && !rest.length ? '' : '/'), text: n.d}); }); } var ins = out.map(x => ({name: x.disp, text: x.text})); var multi = true; }
  else { var ins = await inputs(this, files, io, 'grep'); var multi = ins.length > 1; }
  let found = false; const inv = o.f.has('v'), cnt = o.f.has('c'), lst = o.f.has('l'), num = o.f.has('n'), only = o.f.has('o'), quiet = o.f.has('q');
  for(const f of ins){ let c = 0; const L = lns(f.text); for(let i = 0; i < L.length; i++){ const m = re.test(L[i]); if(m === inv) continue; c++; found = true; if(cnt || lst || quiet) continue;
      let line = L[i]; if(only){ const g = new RegExp(re.source, re.flags + 'g'); let mm; while((mm = g.exec(L[i]))){ io.out((multi ? f.name + ':' : '') + (num ? (i + 1) + ':' : '') + (io.tty ? '\x1b[1;31m' + mm[0] + RESET : mm[0]) + '\n'); if(!mm[0]) g.lastIndex++; } continue; }
      if(io.tty && !inv){ line = L[i].replace(new RegExp(re.source, re.flags + 'g'), x => x ? '\x1b[1;31m' + x + RESET : x); }
      io.out((multi ? (io.tty ? '\x1b[35m' + f.name + RESET + ':' : f.name + ':') : '') + (num ? (io.tty ? '\x1b[32m' + (i + 1) + RESET + ':' : (i + 1) + ':') : '') + line + '\n'); }
    if(cnt) io.out((multi ? f.name + ':' : '') + c + '\n'); if(lst && c) io.out(f.name + '\n'); }
  return found ? 0 : 1; };
C.egrep = async function(a, io){ return C.grep.call(this, ['-E'].concat(a), io); }; C.fgrep = async function(a, io){ return C.grep.call(this, ['-F'].concat(a), io); };
C.sort = async function(args, io){ const o = opts(args, {val: 'kt'}); const ins = await inputs(this, o.rest, io, 'sort'); let L = []; ins.forEach(f => L.push(...lns(f.text)));
  const key = o.v.k ? (l => { const f = o.v.t ? l.split(o.v.t) : l.trim().split(/\s+/); return f.slice(+o.v.k.split(',')[0].replace(/\D.*/, '') - 1).join(o.v.t || ' '); }) : (l => l);
  const cmp = o.f.has('n') ? (a, b) => (parseFloat(key(a)) || 0) - (parseFloat(key(b)) || 0) : o.f.has('h') ? (a, b) => parseFloat(key(a)) - parseFloat(key(b)) : (a, b) => { const x = o.f.has('f') ? key(a).toLowerCase() : key(a), y = o.f.has('f') ? key(b).toLowerCase() : key(b); return x < y ? -1 : x > y ? 1 : 0; };
  L.sort(cmp); if(o.f.has('r')) L.reverse(); if(o.f.has('u')) L = L.filter((x, i) => i === 0 || cmp(x, L[i - 1]) !== 0); io.out(L.map(l => l + '\n').join('')); return ins.err ? 1 : 0; };
C.uniq = async function(args, io){ const o = opts(args, {}); const ins = await inputs(this, o.rest.slice(0, 1), io, 'uniq'); const L = lns(ins[0] ? ins[0].text : ''); const out = []; L.forEach(l => { const k = o.f.has('i') ? l.toLowerCase() : l; if(out.length && out[out.length - 1].k === k) out[out.length - 1].n++; else out.push({k, l, n: 1}); });
  out.filter(x => o.f.has('d') ? x.n > 1 : o.f.has('u') ? x.n === 1 : true).forEach(x => io.out((o.f.has('c') ? String(x.n).padStart(7) + ' ' : '') + x.l + '\n')); };
C.cut = async function(args, io){ const o = opts(args, {val: 'dfc'}); const ins = await inputs(this, o.rest, io, 'cut'); const spec = o.v.f || o.v.c || ''; const d = o.v.d !== undefined ? o.v.d : '\t';
  const sel = spec.split(',').map(r => { const m = /^(\d*)-?(\d*)$/.exec(r); const a = m[1] ? +m[1] : 1; const hasDash = r.includes('-'); const b = hasDash ? (m[2] ? +m[2] : Infinity) : a; return [a, b]; });
  const pick = arr => arr.filter((_, i) => sel.some(([a, b]) => i + 1 >= a && i + 1 <= b));
  ins.forEach(f => lns(f.text).forEach(l => { if(o.v.c !== undefined) io.out(pick(l.split('')).join('') + '\n'); else { if(!l.includes(d)){ if(!o.f.has('s')) io.out(l + '\n'); return; } io.out(pick(l.split(d)).join(d) + '\n'); } })); };
C.tr = async function(args, io){ const o = opts(args, {}); const exp = s => s.replace(/\[:upper:\]/g, 'A-Z').replace(/\[:lower:\]/g, 'a-z').replace(/\[:digit:\]/g, '0-9').replace(/\[:alpha:\]/g, 'A-Za-z').replace(/\[:alnum:\]/g, 'A-Za-z0-9').replace(/\[:space:\]/g, ' \t\n').replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/([^\\])-([^\\])/g, (m, a, b) => { let r = ''; for(let c = a.charCodeAt(0); c <= b.charCodeAt(0); c++) r += String.fromCharCode(c); return r; });
  const a = exp(o.rest[0] || ''), b = exp(o.rest[1] || ''); const t = await readIn(io); let out = '';
  for(const ch of t){ const i = a.indexOf(ch); if(o.f.has('d')){ if(i < 0) out += ch; } else if(o.f.has('s') && i >= 0 && out.endsWith(b[Math.min(i, b.length - 1)] || ch) && out.length){ } else if(i >= 0) out += b.length ? b[Math.min(i, b.length - 1)] : ch; else out += ch; } io.out(out); };
C.tee = async function(args, io){ const o = opts(args, {}); const t = await readIn(io); io.out(t); for(const a of o.rest){ try { this.fs.write(this.P(a), t, o.f.has('a')); } catch(e){ io.err('tee: ' + a + ': ' + em(e) + '\n'); } } };
C.sed = async function(args, io){
  const o = opts(args, {val: 'e'}); const rest = o.rest.slice(); let scripts = []; if(o.v.e !== undefined) scripts.push(o.v.e); if(!scripts.length){ scripts.push(rest.shift()); }
  let suffix = null; if(o.f.has('i')){ if(this.zsh){ if(rest[0] === '' || (rest[0] !== undefined && rest[0].startsWith('.') && rest.length > 1 && scripts[0] === undefined)){} } }
  if(o.f.has('i') && this.zsh){ // BSD sed: -i takes a (possibly empty) suffix argument
    const k = args.indexOf('-i'); if(k >= 0){ const nxt = args[k + 1]; if(nxt === undefined || /^s\/|^\d|^\//.test(nxt) && false){} if(nxt !== undefined && (nxt === '' || /^\.\w+$/.test(nxt))) { suffix = nxt; const idx = rest.indexOf(nxt); if(idx >= 0) rest.splice(idx, 1); if(o.v.e === undefined){ scripts = [rest.shift()]; } } else { io.err('sed: 1: "' + (scripts[0] || '') + '": invalid command code ' + (scripts[0] || ' ')[0] + '\n'); return 1; } } }
  const cmds = []; for(const sc of scripts){ for(const part of splitSed(sc)){ const c = parseSed(part); if(!c){ io.err('sed: -e expression #1, char ' + part.length + ': unknown command: `' + part[0] + "'\n"); return 1; } cmds.push(c); } }
  const run = text => { const L = lns(text); const out = []; const quiet = o.f.has('n'); for(let i = 0; i < L.length; i++){ let line = L[i], del = false; const pr = [];
      for(const c of cmds){ if(c.a && !sedMatch(c, line, i + 1, L.length)) continue; if(c.cmd === 'd'){ del = true; break; } if(c.cmd === 'p') pr.push(line); if(c.cmd === 's'){ let re; try { re = new RegExp(o.f.has('E') || o.f.has('r') ? c.re : c.re.replace(/\\([(){}|+?])/g, '\u0001$1').replace(/[(){}|+?]/g, '\\$&').replace(/\u0001/g, ''), (c.flags.includes('g') ? 'g' : '') + (c.flags.includes('i') || c.flags.includes('I') ? 'i' : '')); } catch(e){ return null; } const rep = c.rep.replace(/\\(\d)/g, '$$$1').replace(/&/g, '$$&').replace(/\\&/g, '&').replace(/\\n/g, '\n'); const before = line; line = line.replace(re, rep); if(c.flags.includes('p') && before !== line) pr.push(line); } if(c.cmd === 'q'){ out.push(...pr); if(!quiet) out.push(line); return out.join('\n') + '\n'; } }
      out.push(...pr); if(!del && !quiet) out.push(line); } return out.length ? out.join('\n') + '\n' : ''; };
  if(o.f.has('i')){ for(const f of rest){ const p = this.P(f); if(!this.fs.isFile(p)){ io.err('sed: can\'t read ' + f + ': No such file or directory\n'); return 2; } const r = run(this.fs.read(p)); if(r === null){ io.err('sed: invalid regex\n'); return 1; } if(suffix) this.fs.write(p + suffix, this.fs.read(p)); this.fs.write(p, r); } return 0; }
  const ins = await inputs(this, rest, io, 'sed'); for(const f of ins){ const r = run(f.text); if(r === null){ io.err('sed: invalid regex\n'); return 1; } io.out(r); } return ins.err ? 1 : 0; };
function splitSed(s){ const parts = []; let cur = '', i = 0; while(i < s.length){ const c = s[i]; if(c === 's' && /^s(.)/.test(s.slice(i)) && (!cur.trim() || /[\d$,\/!]\s*$/.test(cur) || !cur.trim())){ const d = s[i + 1]; let j = i + 2, cnt = 0; while(j < s.length && cnt < 2){ if(s[j] === '\\') j++; else if(s[j] === d) cnt++; j++; } while(j < s.length && /[gpiI0-9]/.test(s[j])) j++; cur += s.slice(i, j); i = j; continue; } if(c === ';' || c === '\n'){ if(cur.trim()) parts.push(cur.trim()); cur = ''; i++; continue; } cur += c; i++; } if(cur.trim()) parts.push(cur.trim()); return parts; }
function parseSed(p){ let a = null, i = 0; const addr = () => { let m; if((m = /^(\d+|\$)/.exec(p.slice(i)))){ i += m[0].length; return {n: m[1] === '$' ? Infinity : +m[1]}; } if(p[i] === '/'){ let j = i + 1; while(j < p.length && p[j] !== '/'){ if(p[j] === '\\') j++; j++; } const re = p.slice(i + 1, j); i = j + 1; return {re}; } return null; };
  const a1 = addr(); let a2 = null; if(a1){ if(p[i] === ','){ i++; a2 = addr(); } a = {a1, a2}; } while(p[i] === ' ') i++; let neg = false; if(p[i] === '!'){ neg = true; i++; }
  const c = p[i]; if(c === 's'){ const d = p[i + 1]; const body = p.slice(i + 2); const parts = []; let cur = '', j = 0; while(j < body.length){ if(body[j] === '\\' && body[j + 1] === d){ cur += d; j += 2; continue; } if(body[j] === '\\'){ cur += body[j] + (body[j + 1] || ''); j += 2; continue; } if(body[j] === d){ parts.push(cur); cur = ''; j++; if(parts.length === 2) break; continue; } cur += body[j++]; } return {a, neg, cmd: 's', re: parts[0], rep: parts[1], flags: body.slice(j)}; }
  if(c === 'd' || c === 'p' || c === 'q') return {a, neg, cmd: c}; return null; }
function sedMatch(c, line, n, total){ const t = x => x.re !== undefined ? new RegExp(x.re).test(line) : (x.n === Infinity ? n === total : x.n === n); let m; if(!c.a.a2) m = t(c.a.a1); else { if(c.a.a1.re === undefined && c.a.a2.re === undefined) m = n >= c.a.a1.n && n <= (c.a.a2.n === Infinity ? total : c.a.a2.n); else { if(!c.on){ if(t(c.a.a1)) c.on = true; } m = !!c.on; if(c.on && t(c.a.a2) && !(c.a.a1.re !== undefined && false)) c.on = false; } } return c.neg ? !m : m; }
// ---------- awk ----------
C.awk = async function(args, io){
  const o = opts(args, {val: 'Fvf'}); const rest = o.rest.slice(); const prog = rest.shift(); if(prog === undefined){ io.err('usage: awk [-F fs] \'program\' [file ...]\n'); return 2; }
  let FS = o.v.F !== undefined ? o.v.F : ' '; if(FS === '\\t') FS = '\t'; const V = {NR: 0, NF: 0, FS, OFS: ' ', ORS: '\n'}; if(o.v.v){ const [k, v] = o.v.v.split('='); V[k] = isNaN(+v) ? v : +v; }
  let rules; try { rules = parseAwk(prog); } catch(e){ io.err('awk: syntax error: ' + e.message + '\n'); return 2; }
  let fields = [''], outBuf = '';
  const num = s => { if(typeof s === 'number') return s; const m = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(String(s)); return m ? parseFloat(m[0]) : 0; };
  const Fv = i => { i = Math.trunc(num(i)); const v = i < 0 ? '' : (fields[i] === undefined ? '' : fields[i]); const x = new String(v); x.valueOf = () => (/^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(v) ? parseFloat(v) : v); return x; };
  const P = a => { outBuf += a.map(x => typeof x === 'number' ? String(Math.round(x * 1e6) / 1e6) : String(x)).join(V.OFS) + V.ORS; };
  const PF = a => { outBuf += printfFmt(String(a[0]), a.slice(1).map(String)); };
  const fn = {length: s => String(s === undefined ? fields[0] : s).length, substr: (s, a, b) => String(s).substr(Math.max(0, a - 1), b === undefined ? 1e9 : b), toupper: s => String(s).toUpperCase(), tolower: s => String(s).toLowerCase(), index: (s, t) => String(s).indexOf(t) + 1, int: x => Math.trunc(num(x)), sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, exp: Math.exp, log: Math.log, sprintf: (f, ...a) => printfFmt(String(f), a.map(String)), split: (s, arr, sep) => { const p = String(s).split(sep === undefined ? /\s+/ : sep); p.forEach((x, i) => arr[i + 1] = x); return p.length; }, sub: () => 0, gsub: () => 0, M: (a, re) => re.test(String(a)), rand: Math.random};
  const env = new Proxy(V, {has: (t, k) => typeof k === 'string' && !['F', 'P', 'PF', 'Math', 'String', 'Number', 'M', 'RegExp', 'undefined', 'arguments'].includes(k) && !(k in fn), get: (t, k) => k === Symbol.unscopables ? undefined : (k in t ? t[k] : 0), set: (t, k, v) => { t[k] = v; return true; }});
  const mk = code => { try { return new Function('F', 'P', 'PF', 'fn', 'V', 'with(fn){with(V){' + code + '}}'); } catch(e){ throw new Error('bad program'); } };
  rules.forEach(r => { r.fn = mk(r.action); if(r.cond) r.cfn = mk('return (' + r.cond + ');'); });
  const arrProxy = () => new Proxy({}, {get: (t, k) => t[k] === undefined ? '' : t[k]});
  for(const r of rules) if(r.begin) r.fn(Fv, P, PF, fn, env);
  const hasMain = rules.some(r => !r.begin && !r.end); const ins = hasMain || rules.some(r => r.end) ? await inputs(this, rest, io, 'awk') : [];
  for(const f of ins){ for(const line of lns(f.text)){ V.NR++; fields = [line].concat(V.FS === ' ' ? line.trim().split(/\s+/).filter(x => x !== '') : line.split(V.FS.length === 1 ? V.FS : new RegExp(V.FS))); V.NF = fields.length - 1;
      for(const r of rules){ if(r.begin || r.end) continue; let ok = true; if(r.cond !== undefined) ok = !!r.cfn(Fv, P, PF, fn, env); if(ok){ if(r.action === null) P([line]); else r.fn(Fv, P, PF, fn, env); } } } }
  for(const r of rules) if(r.end) r.fn(Fv, P, PF, fn, env);
  io.out(outBuf); return ins.err ? 2 : 0; };
function awkExpr(e){ // awk expression -> JS
  let out = '', i = 0; const toks = []; while(i < e.length){ const c = e[i];
    if(c === '"'){ let j = i + 1; while(e[j] !== '"' && j < e.length){ if(e[j] === '\\') j++; j++; } toks.push({k: 'v', s: e.slice(i, j + 1).replace(/\\\//g, '/')}); i = j + 1; }
    else if(c === '/' && (!toks.length || toks[toks.length - 1].k === 'o' && toks[toks.length - 1].s !== ')')){ let j = i + 1; while(e[j] !== '/' && j < e.length){ if(e[j] === '\\') j++; j++; } toks.push({k: 'v', s: '/' + e.slice(i + 1, j) + '/', re: true}); i = j + 1; }
    else if(c === '$'){ i++; let j = i; if(e[j] === '('){ let d = 0; do { if(e[j] === '(') d++; if(e[j] === ')') d--; j++; } while(d > 0 && j < e.length); toks.push({k: 'v', s: 'F(' + awkExpr(e.slice(i + 1, j - 1)) + ')'}); } else { const m = /^(NF|\w+)/.exec(e.slice(i)); toks.push({k: 'v', s: 'F(' + m[0] + ')'}); j = i + m[0].length; } i = j; }
    else if(/[A-Za-z_]/.test(c)){ const m = /^\w+/.exec(e.slice(i)); toks.push({k: 'v', s: m[0], id: true}); i += m[0].length; }
    else if(/[0-9.]/.test(c)){ const m = /^[\d.]+(?:[eE][-+]?\d+)?/.exec(e.slice(i)); toks.push({k: 'v', s: m[0]}); i += m[0].length; }
    else if(/\s/.test(c)){ toks.push({k: 'ws'}); i++; }
    else { const m = /^(\+\+|--|&&|\|\||==|!=|<=|>=|\+=|-=|\*=|\/=|%=|~|!~|[-+*\/%<>=!?:,;(){}\[\]])/.exec(e.slice(i)); toks.push({k: 'o', s: m ? m[0] : c}); i += m ? m[0].length : 1; } }
  // handle ~ and !~
  for(let t = 0; t < toks.length; t++){ if(toks[t].k === 'o' && (toks[t].s === '~' || toks[t].s === '!~')){ let l = t - 1; while(toks[l] && toks[l].k === 'ws') l--; let r = t + 1; while(toks[r] && toks[r].k === 'ws') r++; const neg = toks[t].s === '!~'; toks[l].s = (neg ? '!' : '') + 'M(' + toks[l].s + ',' + (toks[r].re ? toks[r].s : 'new RegExp(' + toks[r].s + ')') + ')'; toks.splice(t, r - t + 1); t = l; } }
  const sig = toks.filter(t => t.k !== 'ws'); let prev = null, sawWs = false;
  for(const t of toks){ if(t.k === 'ws'){ sawWs = true; continue; } const isV = x => x && (x.k === 'v' || (x.k === 'o' && x.s === ')')); const startsV = t.k === 'v' || (t.k === 'o' && t.s === '('); if(prev && sawWs && isV(prev) && startsV && !(t.k === 'o' && t.s === '(' && prev.id)){ out += (prev.s[0] === '"' || t.s[0] === '"') ? '+' : '+""+'; } if(t.re && !prev){ out += 'M(F(0),' + t.s + ')'; } else out += t.s; prev = t; sawWs = false; }
  return out; }
function parseAwk(src){
  const rules = []; let i = 0; const n = src.length; const ws = () => { while(i < n && /[\s;]/.test(src[i])) i++; };
  while(ws(), i < n){
    let r = {}; const rest = src.slice(i);
    if(/^BEGIN\s*\{/.test(rest)){ r.begin = true; i += rest.indexOf('{'); }
    else if(/^END\s*\{/.test(rest)){ r.end = true; i += rest.indexOf('{'); }
    else if(src[i] !== '{'){ let j = i, d = 0, inRe = false; while(j < n && !(src[j] === '{' && d === 0 && !inRe)){ if(src[j] === '(') d++; if(src[j] === ')') d--; if(src[j] === '"'){ j++; while(src[j] !== '"') j++; } if(src[j] === '/' && (j === i || /[\s(~!=,&|]/.test(src[j - 1]))){ j++; while(src[j] !== '/') { if(src[j] === '\\') j++; j++; } } if(src[j] === '\n' && d === 0) break; j++; } r.cond = awkExpr(src.slice(i, j).trim()); i = j; ws(); if(src[i] !== '{'){ r.action = null; rules.push(r); continue; } }
    let d = 0, j = i; do { if(src[j] === '{') d++; else if(src[j] === '}') d--; else if(src[j] === '"'){ j++; while(src[j] !== '"'){ if(src[j] === '\\') j++; j++; } } j++; } while(d > 0 && j <= n); if(d) throw new Error('missing }');
    const body = src.slice(i + 1, j - 1); r.action = awkBody(body); rules.push(r); i = j;
  }
  return rules;
}
function awkBody(b){
  const stmts = []; let cur = '', d = 0, q = false; for(let i = 0; i < b.length; i++){ const c = b[i]; if(c === '"' && b[i - 1] !== '\\') q = !q; if(!q){ if('({'.includes(c)) d++; if(')}'.includes(c)) d--; if((c === ';' || c === '\n') && d === 0){ if(cur.trim()) stmts.push(cur.trim()); cur = ''; continue; } } cur += c; } if(cur.trim()) stmts.push(cur.trim());
  return stmts.map(s => { let m;
    if((m = /^print(?:\s+([\s\S]*))?$/.exec(s))){ const args = splitTop(m[1] || '$0').map(awkExpr); return 'P([' + args.join(',') + ']);'; }
    if((m = /^printf\s+([\s\S]*)$/.exec(s))){ return 'PF([' + splitTop(m[1]).map(awkExpr).join(',') + ']);'; }
    if((m = /^if\s*\(([\s\S]*)\)\s*([\s\S]*?)(?:\s*else\s+([\s\S]*))?$/.exec(s))){ return 'if(' + awkExpr(m[1]) + '){' + awkBody(m[2]) + '}' + (m[3] ? 'else{' + awkBody(m[3]) + '}' : ''); }
    if((m = /^for\s*\(([^;]*);([^;]*);([^)]*)\)\s*([\s\S]*)$/.exec(s))){ return 'for(' + awkExpr(m[1]) + ';' + awkExpr(m[2]) + ';' + awkExpr(m[3]) + '){' + awkBody(m[4].replace(/^\{|\}$/g, '')) + '}'; }
    if((m = /^\{([\s\S]*)\}$/.exec(s))) return awkBody(m[1]);
    return awkExpr(s) + ';'; }).join('\n'); }
function splitTop(s){ const out = []; let cur = '', d = 0, q = false; for(let i = 0; i < s.length; i++){ const c = s[i]; if(c === '"' && s[i - 1] !== '\\') q = !q; if(!q){ if(c === '(') d++; if(c === ')') d--; if(c === ',' && d === 0){ out.push(cur.trim()); cur = ''; continue; } } cur += c; } if(cur.trim()) out.push(cur.trim()); return out; }
// ---------- misc commands ----------
C.find = async function(args, io){
  const paths = []; let i = 0; while(i < args.length && !args[i].startsWith('-') && args[i] !== '!' && args[i] !== '('){ paths.push(args[i]); i++; } if(!paths.length) paths.push('.');
  const f = {}; let exec = null, print = false; for(; i < args.length; i++){ const a = args[i]; if(a === '-name') f.name = args[++i]; else if(a === '-iname') f.iname = args[++i]; else if(a === '-type') f.type = args[++i]; else if(a === '-maxdepth') f.maxdepth = +args[++i]; else if(a === '-mindepth') f.mindepth = +args[++i]; else if(a === '-empty') f.empty = true; else if(a === '-size') f.size = args[++i]; else if(a === '-print') print = true; else if(a === '-delete') f.del = true; else if(a === '-exec'){ exec = []; i++; while(args[i] !== ';' && args[i] !== '+' && i < args.length) exec.push(args[i++]); } else if(a === '-not' || a === '!'){ f.not = true; } else { io.err('find: unknown predicate `' + a + "'\n"); return 1; } }
  let st = 0; for(const t of paths){ const base = this.P(t); if(!this.fs.exists(base)){ io.err("find: '" + t + "': No such file or directory\n"); st = 1; continue; }
    const found = []; const walk = (p, d) => { const n = this.fs.get(p); const disp = t === '/' && p === '/' ? '/' : t + p.slice(base === '/' ? 0 : base.length); found.push([disp === '' ? t : disp, n, d]); if(n.t === 'd' && (f.maxdepth === undefined || d < f.maxdepth)) for(const k of this.fs.list(p)) walk((p === '/' ? '' : p) + '/' + k, d + 1); }; walk(base, 0);
    for(const [disp, n, d] of found){ const nm = disp.split('/').pop(); let ok = true; if(f.name !== undefined) ok = ok && new RegExp(globToRe(f.name)).test(nm); if(f.iname !== undefined) ok = ok && new RegExp(globToRe(f.iname), 'i').test(nm); if(f.type) ok = ok && (f.type === 'd' ? n.t === 'd' : f.type === 'f' ? n.t === 'f' : false); if(f.mindepth !== undefined) ok = ok && d >= f.mindepth; if(f.empty) ok = ok && (n.t === 'd' ? !Object.keys(n.c).length : !n.d.length); if(f.size){ const m = /^([+-]?)(\d+)([ckMG]?)$/.exec(f.size); if(m){ const mult = {'': 512, c: 1, k: 1024, M: 1048576, G: 1073741824}[m[3]]; const sz = n.t === 'f' ? new Blob([n.d]).size : 4096; const units = Math.ceil(sz / mult); ok = ok && (m[1] === '+' ? units > +m[2] : m[1] === '-' ? units < +m[2] : units === +m[2]); } } if(f.not) ok = !ok; if(!ok) continue;
      if(f.del){ try { this.fs.rm(this.P(disp), true); } catch(e){} continue; }
      if(exec){ const cmd = exec.map(x => x === '{}' ? disp : x); await this.runCommand(cmd, io, 0); } else io.out(disp + '\n'); } } return st; };
C.xargs = async function(args, io){ const o = opts(args, {val: 'nI'}); const t = await readIn(io); const items = t.split(/\s+/).filter(Boolean); const cmd = o.rest.length ? o.rest : ['echo']; if(o.v.I){ for(const it of items) await this.runCommand(cmd.map(x => x.split(o.v.I).join(it)), io, 0); return 0; } const n = +o.v.n || items.length || 1; if(!items.length && !o.f.has('r')) return this.runCommand(cmd, io, 0); for(let i = 0; i < items.length; i += n) await this.runCommand(cmd.concat(items.slice(i, i + n)), io, 0); return 0; };
C.basename = async function(args, io){ let p = (args[0] || '').replace(/\/+$/, '').split('/').pop() || '/'; if(args[1] && p.endsWith(args[1]) && p !== args[1]) p = p.slice(0, -args[1].length); io.out(p + '\n'); };
C.dirname = async function(args, io){ const a = (args[0] || '').replace(/\/+$/, '').split('/'); a.pop(); io.out((a.join('/') || (args[0] && args[0][0] === '/' ? '/' : '.')) + '\n'); };
C.realpath = async function(args, io){ for(const a of args.filter(x => !x.startsWith('-'))){ const p = this.P(a); if(!this.fs.exists(p)){ io.err('realpath: ' + a + ': No such file or directory\n'); return 1; } io.out(this.fs.canon(p) + '\n'); } };
C.seq = async function(args, io){ const n = args.map(Number); let a = 1, s = 1, b; if(n.length === 1) b = n[0]; else if(n.length === 2){ a = n[0]; b = n[1]; } else { a = n[0]; s = n[1]; b = n[2]; } const o = []; if(s > 0) for(let x = a; x <= b; x += s) o.push(x); else if(s < 0) for(let x = a; x >= b; x += s) o.push(x); io.out(o.map(x => x + '\n').join('')); };
C.sleep = async function(args, io){ const s = parseFloat(args[0]) || 0; await new Promise(r => setTimeout(r, Math.min(s, 3) * 100)); };
C.date = async function(args, io){ let d = new Date(); const f = args.find(x => x.startsWith('+')); const u = args.includes('-u'); if(f) io.out(strftime(f.slice(1), d) + '\n'); else io.out(strftime(this.zsh ? '%a %b %e %H:%M:%S %Z %Y' : '%a %b %e %H:%M:%S %p %Z %Y', d).replace(/ (AM|PM)/, '') + '\n'); };
C.cal = async function(args, io){ const d = new Date(), y = d.getFullYear(), m = d.getMonth(); const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate(); const title = FMON[m] + ' ' + y; io.out(' '.repeat(Math.floor((20 - title.length) / 2)) + title + '\nSu Mo Tu We Th Fr Sa\n'); let line = '   '.repeat(first); for(let k = 1; k <= days; k++){ line += String(k).padStart(2) + ' '; if((first + k) % 7 === 0){ io.out(line.trimEnd() + '\n'); line = ''; } } if(line) io.out(line.trimEnd() + '\n'); };
C.whoami = async function(args, io){ io.out('user\n'); }; C.id = async function(args, io){ io.out(this.zsh ? 'uid=501(user) gid=20(staff) groups=20(staff),12(everyone)\n' : 'uid=1000(user) gid=1000(user) groups=1000(user),27(sudo)\n'); }; C.groups = async function(args, io){ io.out((this.zsh ? 'staff everyone' : 'user sudo') + '\n'); };
C.hostname = async function(args, io){ io.out(this.host + (this.zsh ? '.local' : '') + '\n'); };
C.uname = async function(args, io){ const o = opts(args, {}); const k = this.zsh ? 'Darwin' : 'Linux'; if(o.f.has('a')) io.out(this.zsh ? 'Darwin mac.local 23.4.0 Darwin Kernel Version 23.4.0 arm64\n' : 'Linux linux 6.5.0-playground #1 SMP x86_64 GNU/Linux\n'); else if(o.f.has('r')) io.out((this.zsh ? '23.4.0' : '6.5.0-playground') + '\n'); else if(o.f.has('m')) io.out((this.zsh ? 'arm64' : 'x86_64') + '\n'); else if(o.f.has('n')) io.out(this.host + '\n'); else io.out(k + '\n'); };
C.env = async function(args, io){ if(args.length){ const a = args.slice(); const sv = []; while(a[0] && /^\w+=/.test(a[0])){ const [k, ...v] = a.shift().split('='); sv.push([k, this.vars[k]]); this.vars[k] = v.join('='); this.exp.add(k); } try { if(a.length) return await this.runCommand(a, io, 0); } finally { sv.forEach(([k, v]) => { if(v === undefined) delete this.vars[k]; else this.vars[k] = v; }); } return 0; } Object.keys(this.vars).filter(k => this.exp.has(k)).forEach(k => io.out(k + '=' + this.vars[k] + '\n')); };
C.printenv = async function(args, io){ if(args.length){ const v = this.vars[args[0]]; if(v === undefined || !this.exp.has(args[0])) return 1; io.out(v + '\n'); return 0; } return C.env.call(this, [], io); };
C.tree = async function(args, io){ const o = opts(args, {}); const t = o.rest[0] || '.'; const p = this.P(t); if(!this.fs.exists(p)){ io.err(t + ' [error opening dir]\n'); return 2; } let dirs = 0, files = 0; io.out((io.tty ? BLUE + t + RESET : t) + '\n');
  const walk = (dp, pre, depth) => { let names = this.fs.list(dp).filter(x => o.f.has('a') || x[0] !== '.'); names.forEach((nm, i) => { const last = i === names.length - 1, fp = (dp === '/' ? '' : dp) + '/' + nm, n = this.fs.get(fp); io.out(pre + (last ? '└── ' : '├── ') + (n.t === 'd' && io.tty ? BLUE + nm + RESET : nm) + '\n'); if(n.t === 'd'){ dirs++; if(!o.v.L || depth < +o.v.L) walk(fp, pre + (last ? '    ' : '│   '), depth + 1); } else files++; }); }; walk(p, '', 1); io.out('\n' + dirs + ' director' + (dirs === 1 ? 'y' : 'ies') + ', ' + files + ' file' + (files === 1 ? '' : 's') + '\n'); };
C.du = async function(args, io){ const o = opts(args, {}); const t = o.rest[0] || '.'; const p = this.P(t); const n = this.fs.get(p); if(!n){ io.err('du: cannot access \'' + t + '\': No such file or directory\n'); return 1; } const sz = this.fs.size(n); const h = x => { if(!o.f.has('h')) return String(Math.ceil(x / 1024)); const u = ['B', 'K', 'M']; let i = 0, v = x; while(v >= 1024 && i < 2){ v /= 1024; i++; } return (i ? (v < 10 ? v.toFixed(1) : Math.round(v)) : v) + u[i]; }; io.out(h(Math.max(4096, sz)) + '\t' + t + '\n'); };
C.df = async function(args, io){ io.out('Filesystem      Size  Used Avail Use% Mounted on\n/dev/vda1        50G   12G   36G  25% /\n'); };
C.free = async function(args, io){ io.out('               total        used        free\nMem:         8167892     2103412     4120044\n'); };
C.uptime = async function(args, io){ io.out(' ' + strftime('%H:%M:%S', new Date()) + ' up 3 days, 2:14,  1 user,  load average: 0.08, 0.03, 0.01\n'); };
C.ps = async function(args, io){ io.out('  PID TTY          TIME CMD\n 1021 pts/0    00:00:00 ' + (this.zsh ? 'zsh' : 'bash') + '\n 4244 pts/0    00:00:00 ps\n'); };
C.top = async function(args, io){ io.out('top - ' + strftime('%H:%M:%S', new Date()) + ' up 3 days,  1 user,  load average: 0.08, 0.03, 0.01\nTasks:   2 total,   1 running\n  PID USER      %CPU %MEM COMMAND\n 1021 user       0.0  0.1 ' + (this.zsh ? 'zsh' : 'bash') + '\n(The playground shows a snapshot, not a live view.)\n'); };
C.kill = async function(args, io){ io.err((this.zsh ? 'kill: ' : 'bash: kill: ') + '(' + (args.filter(x => !x.startsWith('-'))[0] || '') + ') - No such process\n'); return 1; }; C.killall = C.pkill = C.kill;
C.diff = async function(args, io){ const a = args.filter(x => !x.startsWith('-')); if(a.length < 2){ io.err('diff: missing operand\n'); return 2; } let x, y; try { x = this.fs.read(this.P(a[0])); } catch(e){ io.err('diff: ' + a[0] + ': ' + em(e) + '\n'); return 2; } try { y = this.fs.read(this.P(a[1])); } catch(e){ io.err('diff: ' + a[1] + ': ' + em(e) + '\n'); return 2; } if(x === y) return 0;
  if(args.includes('-u')){ io.out('--- ' + a[0] + '\n+++ ' + a[1] + '\n'); Git.unified(x, y).forEach(l => io.out(l.replace(/\x1b\[[0-9;]*m/g, '') + '\n')); return 1; }
  Git.diffOps(Git.lines(x), Git.lines(y)).forEach(o => { if(o[0] === '-') io.out('< ' + o[1] + '\n'); else if(o[0] === '+') io.out('> ' + o[1] + '\n'); }); return 1; };
C.cmp = async function(args, io){ try { return this.fs.read(this.P(args[0])) === this.fs.read(this.P(args[1])) ? 0 : (io.out(args[0] + ' ' + args[1] + ' differ\n'), 1); } catch(e){ io.err('cmp: ' + em(e) + '\n'); return 2; } };
C.file = async function(args, io){ for(const a of args){ const n = this.fs.get(this.P(a)); io.out(a + ': ' + (!n ? 'cannot open (No such file or directory)' : n.t === 'd' ? 'directory' : n.d.startsWith('#!') ? 'a ' + n.d.split('\n')[0].replace('#!', '').split('/').pop() + ' script, ASCII text executable' : n.d === '' ? 'empty' : 'ASCII text') + '\n'); } };
C.stat = async function(args, io){ for(const a of args.filter(x => !x.startsWith('-'))){ const n = this.fs.get(this.P(a)); if(!n){ io.err('stat: cannot statx \'' + a + '\': No such file or directory\n'); return 1; } io.out('  File: ' + a + '\n  Size: ' + (n.t === 'f' ? new Blob([n.d]).size : 4096) + '\tType: ' + (n.t === 'd' ? 'directory' : 'regular file') + '\nModify: ' + strftime('%F %T', new Date(n.m)) + '\n'); } };
C.nl = async function(args, io){ const ins = await inputs(this, args, io, 'nl'); ins.forEach(f => lns(f.text).forEach((l, i) => io.out(String(i + 1).padStart(6) + '\t' + l + '\n'))); };
C.column = async function(args, io){ const t = await readIn(io); const rows = lns(t).map(l => l.trim().split(/\s+/)); const w = []; rows.forEach(r => r.forEach((c, i) => w[i] = Math.max(w[i] || 0, c.length))); rows.forEach(r => io.out(r.map((c, i) => i < r.length - 1 ? c.padEnd(w[i] + 2) : c).join('') + '\n')); };
C.expr = async function(args, io){ const e = args.join(' '); try { if(/^[-+*\/%()0-9 <>=!&|]+$/.test(e.replace(/\\/g, ''))){ const v = arith(e.replace(/\\/g, ''), () => 0, () => {}); io.out(v + '\n'); return v ? 0 : 1; } if(args[1] === ':'){ const m = new RegExp('^' + args[2]).exec(args[0]); io.out((m ? (m[1] !== undefined ? m[1] : m[0].length) : 0) + '\n'); return m ? 0 : 1; } if(args[0] === 'length'){ io.out(args[1].length + '\n'); return 0; } io.out(e + '\n'); } catch(err){ io.err('expr: syntax error\n'); return 2; } };
C.bc = async function(args, io){ const t = await readIn(io); lns(t).forEach(l => { try { const v = Function('"use strict";return (' + l.replace(/\^/g, '**').replace(/scale=\d+;?/, '') + ')')(); io.out((Number.isInteger(v) ? v : Math.round(v * 1e6) / 1e6) + '\n'); } catch(e){ io.err('(standard_in) 1: syntax error\n'); } }); };
C.yes = async function(args, io){ const s = args.join(' ') || 'y'; for(let i = 0; i < 20; i++) io.out(s + '\n'); };
C.md5sum = C.sha1sum = C.sha256sum = async function(args, io, name){ const ins = await inputs(this, args, io, name); ins.forEach(f => io.out(Git.sha1(f.text) + '  ' + f.name + '\n')); };
C.shasum = C.md5sum; C.md5 = C.md5sum;
C.curl = C.wget = C.ping = C.ssh = C.scp = C.nslookup = C.dig = C.traceroute = async function(args, io, name){ io.err(name + ': the playground has no network access (that is by design, it runs entirely in your browser).\n'); return 1; };
C.sudo = async function(args, io){ const a = args.filter((x, i) => !(i === 0 && x.startsWith('-'))); if(!a.length){ io.err('usage: sudo command\n'); return 1; } io.err('[sudo] running as the simulated user "user" (no real privileges are needed in the playground)\n'); return this.runCommand(a, io, 0); };
C.su = async function(args, io){ io.err('su: Authentication is not available in the playground\n'); return 1; };
C.apt = C['apt-get'] = C.yum = C.dnf = async function(args, io, name){ io.out('Reading package lists... Done\n(Nothing is installed in the playground: ' + name + ' only demonstrates the command.)\n'); };
C.brew = async function(args, io){ io.out('==> ' + (args[0] || 'help') + '\n(Homebrew is only demonstrated here: nothing is downloaded or installed.)\n'); };
C.man = async function(args, io){ const n = args[0]; if(!n){ io.err('What manual page do you want?\n'); return 1; } const h = HELP[n]; if(!h){ io.err('No manual entry for ' + n + '\n'); return 16; } io.out(n.toUpperCase() + '(1)\t\tUser Commands\n\nNAME\n       ' + n + ' - ' + h[1] + '\n\nSYNOPSIS\n       ' + h[0] + '\n\nDESCRIPTION\n       ' + h[1] + '.\n' + (h[2] ? '\nEXAMPLES\n' + h[2].split('\n').map(l => '       ' + l).join('\n') + '\n' : '') + '\n(press q to quit - the playground prints the whole page at once)\n'); };
C.info = C.man;
C.help = async function(args, io){ if(args[0] && HELP[args[0]]){ io.out(args[0] + ': ' + HELP[args[0]][0] + '\n    ' + HELP[args[0]][1] + '.\n'); return 0; } io.out((this.zsh ? 'zsh' : 'GNU bash, version 5.2.21') + ' playground\nThese commands are built in. Type "help name" or "man name" for details.\n\n' + 'echo printf cd pwd export unset alias unalias source read test [ [[ if for while case function exit history type\n\nFile commands:  ls cat mkdir rmdir touch rm cp mv chmod head tail wc find tree du\nText commands:  grep sort uniq cut tr sed awk tee diff xargs\nSystem:         date whoami hostname uname env ps df free uptime sleep clear\nEditors:        nano vi vim code  (open the Code mode editor)\nVersion control: git (init add commit status log diff branch checkout merge ...)\n' + (this.zsh ? 'macOS extras:   open pbcopy pbpaste sw_vers brew defaults\n' : '') + '\nRead the Documentation for lessons on every one of these.\n'); };
C.nano = C.vi = C.vim = C.emacs = C.code = C.edit = async function(args, io, name){ const f = args.filter(x => !x.startsWith('-'))[0]; if(!f){ if(this.ui.edit) this.ui.edit(null); return 0; } if(this.ui.edit){ this.ui.edit(this.P(f)); io.out('Opening ' + f + ' in the Code editor (' + name + '). Save it, then return to the terminal.\n'); } else io.err(name + ': no editor available\n'); return 0; };
C.open = async function(args, io){ if(!this.zsh){ io.err('bash: open: command not found\n'); return 127; } const f = args.filter(x => !x.startsWith('-'))[0]; if(!f){ io.err('usage: open [-e] [-t] file ...\n'); return 1; } const p = this.P(f); if(!this.fs.exists(p)){ io.err('The file ' + this.cwd + '/' + f + ' does not exist.\n'); return 1; } if(this.fs.isFile(p) && this.ui.edit) this.ui.edit(p); else io.out('(Finder would open ' + f + ')\n'); };
C.pbcopy = async function(args, io){ const t = await readIn(io); this.ui.clip = t; try { navigator.clipboard && navigator.clipboard.writeText(t).catch(() => {}); } catch(e){} };
C.pbpaste = async function(args, io){ io.out(this.ui.clip || ''); };
C.sw_vers = async function(args, io){ io.out('ProductName:\t\tmacOS\nProductVersion:\t\t14.4\nBuildVersion:\t\t23E214\n'); };
C.defaults = async function(args, io){ io.out('(defaults reads and writes macOS preferences; it is only demonstrated here)\n'); };
C.say = async function(args, io){ io.out('(say would speak: ' + args.join(' ') + ')\n'); };
C.caffeinate = C.softwareupdate = C.xcode_select = async function(){ return 0; };
C.git = async function(args, io){ const sh = this; const cx = {fs: this.fs, cwd: this.cwd, home: this.home, out: io.out, err: io.err, res: p => sh.P(p), show: p => p}; try { return Git.run(args, cx); } catch(e){ if(e && e.code){ io.err('fatal: ' + em(e) + '\n'); return 128; } throw e; } };
C.bash = C.sh = C.zsh = C.ksh = async function(args, io, name){ const o = opts(args, {val: 'c'}); if(o.v.c !== undefined){ const child = this.spawn(name, o.rest, ['bash', 'sh', 'ksh'].includes(name) ? name : undefined); return child.runString(o.v.c, io); } if(!o.rest.length){ io.out('(Nested interactive shells are not supported. Run: ' + name + ' script.sh)\n'); return 0; } const p = this.P(o.rest[0]); if(!this.fs.isFile(p)){ io.err(name + ': ' + o.rest[0] + ': No such file or directory\n'); return 127; } return this.runScript(o.rest[0], this.fs.read(p), o.rest.slice(1), io, ['bash', 'sh', 'ksh'].includes(name) ? name : undefined); };
C.whence = async function(args, io){ if(!this.ksh && !this.zsh){ io.err(this.pname() + ': whence: command not found\n'); return 127; } let st = 0; for(const a of args.filter(x => !x.startsWith('-'))){ if(this.aliases[a] !== undefined) io.out(a + ' is an alias for ' + this.aliases[a] + '\n'); else if(PosixShell.cmds[a]) io.out(PosixShell.BUILTIN && PosixShell.BUILTIN.has(a) ? a + ' is a shell builtin\n' : '/usr/bin/' + a + '\n'); else st = 1; } return st; };
C.powershell = C.pwsh = C.cmd = async function(args, io, name){ io.err(name + ': this is a ' + (this.zsh ? 'macOS' : 'Linux') + ' machine. Use the CMD or PowerShell tab for Windows commands.\n'); return 127; };
C.clear_ = C.true;
const HELP = {
  ls: ['ls [OPTION]... [FILE]...', 'List directory contents', 'ls -la       long format incl. hidden files\nls -lh       human readable sizes\nls -R        recurse into folders'],
  cd: ['cd [dir]', 'Change the current directory', 'cd ..   go up one level\ncd ~    go home\ncd -    go back to the previous folder'],
  pwd: ['pwd', 'Print the current working directory'], cat: ['cat [FILE]...', 'Concatenate files and print them', 'cat -n file   number the lines'], echo: ['echo [-n] [-e] [STRING]...', 'Display a line of text'],
  mkdir: ['mkdir [-p] DIR...', 'Make directories', 'mkdir -p a/b/c   create parents as needed'], rm: ['rm [-rf] FILE...', 'Remove files or directories', 'rm -r dir   remove a folder and everything in it'],
  cp: ['cp [-r] SOURCE... DEST', 'Copy files and directories'], mv: ['mv SOURCE... DEST', 'Move or rename files'], touch: ['touch FILE...', 'Create an empty file or update its time'],
  grep: ['grep [-inrvcE] PATTERN [FILE]...', 'Print lines that match a pattern', 'grep -i hello file\ngrep -rn TODO .\ngrep -v "^#" file'], sort: ['sort [-nru] [FILE]', 'Sort lines of text'], uniq: ['uniq [-cd] [FILE]', 'Report or omit repeated lines (sort first!)'],
  wc: ['wc [-lwc] [FILE]...', 'Count lines, words and bytes'], head: ['head [-n N] [FILE]', 'Output the first lines'], tail: ['tail [-n N] [FILE]', 'Output the last lines'], cut: ['cut -d DELIM -f FIELDS [FILE]', 'Remove sections from each line'],
  sed: ['sed [-n] [-i] SCRIPT [FILE]', 'Stream editor', "sed 's/old/new/g' file\nsed -n '2,4p' file\nsed '/^#/d' file"], awk: ['awk [-F sep] PROGRAM [FILE]', 'Pattern scanning and processing language', "awk '{print $1}' file\nawk -F, '{sum += $2} END {print sum}' file"],
  find: ['find [PATH] [-name PATTERN] [-type f|d]', 'Search for files', 'find . -name "*.txt"\nfind . -type d'], chmod: ['chmod MODE FILE...', 'Change file permissions', 'chmod +x script.sh\nchmod 755 script.sh'],
  tr: ['tr SET1 [SET2]', 'Translate or delete characters', "echo hello | tr a-z A-Z"], tee: ['tee [-a] FILE', 'Read stdin, write to stdout and files'], diff: ['diff [-u] FILE1 FILE2', 'Compare files line by line'], date: ['date [+FORMAT]', 'Print the date and time', 'date +%Y-%m-%d'],
  export: ['export NAME=value', 'Mark a variable for child processes'], alias: ['alias name=\'command\'', 'Define a shortcut for a command'], git: ['git <command> [<args>]', 'The stupid content tracker', 'git init\ngit add .\ngit commit -m "message"'], printf: ['printf FORMAT [ARGUMENT]...', 'Format and print data'],
  head_: ['', ''], xargs: ['xargs COMMAND', 'Build command lines from standard input'], tree: ['tree [DIR]', 'List contents of directories in a tree-like format'], read: ['read [-p prompt] NAME...', 'Read a line from the keyboard into variables'], source: ['source FILE', 'Run a file in the current shell']
};
// everything not listed as BUILTIN counts as an external program
Object.keys(C).forEach(k => { if(!BUILTIN.has(k)) EXT.add(k); });
S.HELP = HELP; S.BUILTIN = BUILTIN; S.strftime = strftime; S.printfFmt = printfFmt; S.EXT = EXT;
})();
/* C Shell (csh/tcsh-style) simulator */
(function(){
'use strict';
const yieldNow = () => new Promise(r => setTimeout(r, 0));
class CshErr extends Error { constructor(m, st){ super(m); this.csh = true; this.st = st || 1; } }
const OPEN = /^(?:if\s*\(.*\)\s*then\s*$|foreach\s|while\s*\(|switch\s*\()/, CLOSE = /^(endif|end|endsw)\b/;
class CshShell {
  constructor(fs, ui){ this.fs = fs; this.ui = ui || {}; this.kind = 'csh'; this.home = '/home/user'; this.cwd = this.home; this.oldcwd = this.home; this.last = 0; this.hist = []; this.aliases = {}; this.ctl = {abort: false, steps: 0}; this.script = null; this.dirs = [];
    this.env = {HOME: this.home, USER: 'user', LOGNAME: 'user', SHELL: '/bin/csh', PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'en_US.UTF-8', TERM: 'xterm-256color', HOST: 'linux', HOSTTYPE: 'x86_64-linux', OSTYPE: 'linux', EDITOR: 'nano', PWD: this.cwd};
    this.vars = {prompt: ['%'], shell: ['/bin/csh'], history: ['100'], term: ['xterm-256color'], user: ['user'], home: [this.home], argv: []};
    this.px = new PosixShell('bash', fs, ui); this.px.ctl = this.ctl; this.interactive = true; }
  P(p){ return this.fs.resolve(this.cwd, p.replace(/^~(?=\/|$)/, this.home)); }
  async tick(){ if(this.ctl.abort){ this.ctl.abort = false; throw {sig: 'abort'}; } if(++this.ctl.steps % 1500 === 0) await yieldNow(); }
  pname(){ return this.script || 'csh'; }
  // ----- variables -----
  getVar(n){ switch(n){ case 'status': return [String(this.last)]; case 'cwd': return [this.cwd]; case 'path': return (this.env.PATH || '').split(':'); case 'home': return [this.home]; case 'argv': return this.vars.argv; } if(this.vars[n] !== undefined) return this.vars[n]; if(this.env[n] !== undefined) return [this.env[n]]; return undefined; }
  expandVars(text, quoted, io){ // returns array of strings (one element if quoted)
    const outs = []; let cur = ''; let any = false; let i = 0; const push = arr => { if(quoted){ cur += arr.join(' '); } else { arr.forEach((x, k) => { if(k === 0) cur += x; else { outs.push(cur); cur = x; } }); if(!arr.length) any = true; } };
    while(i < text.length){ const c = text[i];
      if(c === '\\' && i + 1 < text.length && !quoted){ cur += '\x00' + text[i + 1]; i += 2; continue; }
      if(c !== '$'){ cur += c; i++; continue; }
      const rest = text.slice(i + 1); let m;
      if(rest[0] === '$'){ cur += '4242'; i += 2; continue; }
      if(rest[0] === '<'){ push([this.readLine ? this.readLine() : '']); i += 2; continue; }
      if((m = /^\?(\w+)|^\?\{(\w+)\}/.exec(rest))){ const n = m[1] || m[2]; cur += this.getVar(n) !== undefined ? '1' : '0'; i += 1 + m[0].length; continue; }
      if((m = /^#(\w+)|^#\{(\w+)\}/.exec(rest))){ const n = m[1] || m[2]; const v = this.getVar(n); if(v === undefined) throw new CshErr(n + ': Undefined variable.'); cur += String(v.length); i += 1 + m[0].length; continue; }
      m = /^\{(\w+)\}(?:\[([^\]]*)\])?|^(\w+)(?:\[([^\]]*)\])?|^(\d)/.exec(rest);
      if(!m){ cur += '$'; i++; continue; }
      const n = m[1] || m[3] || m[5]; const sub = m[2] !== undefined ? m[2] : m[4]; let v = /^\d$/.test(n) ? (n === '0' ? [this.script || 'csh'] : (this.vars.argv[+n - 1] !== undefined ? [this.vars.argv[+n - 1]] : undefined)) : this.getVar(n);
      if(v === undefined) throw new CshErr(n + ': Undefined variable.');
      if(sub !== undefined){ const r = /^(\d+|\*)(?:-(\d*))?$/.exec(sub); if(!r) throw new CshErr('Subscript error.'); if(r[1] === '*') v = v; else { const a = +r[1]; const b = r[2] === undefined ? a : (r[2] === '' ? v.length : +r[2]); if(a < 1 || a > v.length) throw new CshErr('Subscript out of range.'); v = v.slice(a - 1, b); } }
      push(v); i += 1 + m[0].length; }
    if(!quoted){ outs.push(cur); return any && !outs.join('') ? [] : outs; } return [cur]; }
  // ----- tokenizing -----
  tokenize(line){ const toks = []; let i = 0; const n = line.length;
    while(i < n){ const c = line[i]; if(c === ' ' || c === '\t'){ i++; continue; }
      if(c === '#'){ break; }
      const two = line.slice(i, i + 3);
      let op = null; for(const o of ['>>&', '>&!', '|&', '>>!', '>>', '>&', '>!', '&&', '||', '<', '>', '|', ';', '&']){ if(line.startsWith(o, i)){ op = o; break; } }
      if(op){ toks.push({op}); i += op.length; continue; }
      if(c === '(' || c === ')'){ toks.push({op: c}); i++; continue; }
      const parts = []; let cur = '';
      while(i < n){ const d = line[i]; if(d === ' ' || d === '\t' || d === ';' || d === '|' || d === '<' || d === '>' || ((d === '&') && true) || d === '(' || d === ')') break;
        if(d === "'"){ const e = line.indexOf("'", i + 1); if(e < 0) throw new CshErr("Unmatched '."); if(cur){ parts.push({s: cur, q: null}); cur = ''; } parts.push({s: line.slice(i + 1, e), q: "'"}); i = e + 1; continue; }
        if(d === '"'){ let e = i + 1; while(e < n && line[e] !== '"'){ if(line[e] === '\\') e++; e++; } if(e >= n) throw new CshErr('Unmatched ".'); if(cur){ parts.push({s: cur, q: null}); cur = ''; } parts.push({s: line.slice(i + 1, e), q: '"'}); i = e + 1; continue; }
        if(d === '`'){ const e = line.indexOf('`', i + 1); if(e < 0) throw new CshErr("Unmatched `."); if(cur){ parts.push({s: cur, q: null}); cur = ''; } parts.push({s: line.slice(i + 1, e), q: '`'}); i = e + 1; continue; }
        if(d === '\\' && i + 1 < n){ cur += '\x00' + line[i + 1]; i += 2; continue; }
        cur += d; i++; }
      if(cur) parts.push({s: cur, q: null}); toks.push({w: parts}); }
    return toks; }
  async expandWord(parts, io, noGlob){ let fields = ['']; let glob = false; let hadQuote = false;
    for(const p of parts){ let vals;
      if(p.q === "'"){ vals = [p.s]; hadQuote = true; }
      else if(p.q === '"'){ vals = this.expandVars(p.s.replace(/\\(["$\\])/g, '\x00$1'), true, io); hadQuote = true; }
      else if(p.q === '`'){ const out = await this.capture(p.s, io); vals = out.replace(/\n$/, '').split(/\s+/).filter(Boolean); if(!vals.length) vals = []; }
      else { let s = p.s; if(/^~/.test(s)) s = s.replace(/^~(?=\/|$)/, this.home); vals = this.expandVars(s, false, io); if(/[*?\[]/.test(p.s.replace(/\x00./g, ''))) glob = true; }
      if(vals.length === 0){ continue; }
      const nf = []; for(const f of fields){ vals.forEach((v, k) => { nf.push(f + v); }); if(vals.length > 1 && p.q === null){ /* unquoted list: multiple words */ } } 
      if(vals.length === 1) fields = fields.map(f => f + vals[0]); else if(p.q === null || p.q === '`'){ const out = []; for(const f of fields){ vals.forEach((v, k) => { if(k === 0) out.push(f + v); else out.push(v); }); } fields = out; } else fields = fields.map(f => f + vals.join(' ')); }
    if(glob && !noGlob){ const res = []; for(const f of fields){ if(/[*?\[]/.test(f.replace(/\x00./g, ''))){ this.px.cwd = this.cwd; const m = this.px.glob(f.replace(/\x00(.)/g, '\\$1')); if(!m.length) throw new CshErr('No match.'); res.push(...m); } else res.push(f); } return res.map(x => x.replace(/\x00(.)/g, '$1')); }
    return fields.map(x => x.replace(/\x00(.)/g, '$1')); }
  async capture(cmd, io){ let buf = ''; const io2 = Object.assign({}, io, {out: s => buf += s, tty: false}); await this.execLine(cmd, io2); return buf; }
  // ----- expressions -----
  evalExpr(str, io){ let s = this.expandVars(str, true, io)[0]; const toks = []; const re = /\s*(\|\||&&|==|!=|=~|!~|<=|>=|<<|>>|-[edfrwxzo](?=\s)|[\/.~][^\s()!<>=&|*+]*|[-+*\/%()!<>|&^~]|"[^"]*"|'[^']*'|[^\s()!<>=&|+*\/%^~]+)/y; let m; re.lastIndex = 0; while(re.lastIndex < s.length && (m = re.exec(s))){ toks.push(m[1].replace(/^["'](.*)["']$/, '$1')); } let p = 0; const peek = () => toks[p], next = () => toks[p++];
    const num = v => /^-?\d+$/.test(String(v)) ? parseInt(v, 10) : NaN; const T = v => v === true ? '1' : v === false ? '0' : String(v);
    const prim = () => { const t = next(); if(t === undefined) throw new CshErr('Expression Syntax.'); if(t === '('){ const v = lor(); if(next() !== ')') throw new CshErr('Expression Syntax.'); return v; } if(t === '!'){ const v = prim(); return truth(v) ? '0' : '1'; } if(t === '-' && peek() !== undefined && /^\d+$/.test(peek())) return String(-parseInt(next(), 10)); if(/^-[edfrwxzo]$/.test(t)){ const f = next(); const pth = this.P(f || ''); const n = this.fs.get(pth); switch(t){ case '-e': return n ? '1' : '0'; case '-f': return n && n.t === 'f' ? '1' : '0'; case '-d': return n && n.t === 'd' ? '1' : '0'; case '-r': case '-w': case 'o': return n ? '1' : '0'; case '-x': return n && (n.t === 'd' || n.x) ? '1' : '0'; case '-z': return n && n.t === 'f' && n.d.length === 0 ? '1' : '0'; } } return t; };
    const truth = v => { v = String(v); if(v === '') return false; const k = num(v); if(!isNaN(k)) return k !== 0; return true; };
    const mul = () => { let l = prim(); while(['*', '/', '%'].includes(peek())){ const o = next(); const r = prim(); const a = num(l), b = num(r); if(isNaN(a) || isNaN(b)) throw new CshErr('Badly formed number.'); if(o !== '*' && b === 0) throw new CshErr('Divide by 0.'); l = String(o === '*' ? a * b : o === '/' ? Math.trunc(a / b) : a % b); } return l; };
    const add = () => { let l = mul(); while(['+', '-'].includes(peek())){ const o = next(); const r = mul(); const a = num(l), b = num(r); if(isNaN(a) || isNaN(b)) throw new CshErr('Badly formed number.'); l = String(o === '+' ? a + b : a - b); } return l; };
    const rel = () => { let l = add(); while(['<', '>', '<=', '>='].includes(peek())){ const o = next(); const r = add(); const a = num(l), b = num(r); const x = isNaN(a) || isNaN(b) ? l : a, y = isNaN(a) || isNaN(b) ? r : b; l = (o === '<' ? x < y : o === '>' ? x > y : o === '<=' ? x <= y : x >= y) ? '1' : '0'; } return l; };
    const eq = () => { let l = rel(); while(['==', '!=', '=~', '!~'].includes(peek())){ const o = next(); const r = rel(); if(o === '==' || o === '!='){ const a = num(l), b = num(r); const same = !isNaN(a) && !isNaN(b) ? a === b : l === r; l = (o === '==') === same ? '1' : '0'; } else { const re = new RegExp('^' + String(r).replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$'); l = (o === '=~') === re.test(l) ? '1' : '0'; } } return l; };
    const land = () => { let l = eq(); while(peek() === '&&'){ next(); const r = eq(); l = truth(l) && truth(r) ? '1' : '0'; } return l; };
    const lor = () => { let l = land(); while(peek() === '||'){ next(); const r = land(); l = truth(l) || truth(r) ? '1' : '0'; } return l; };
    if(!toks.length) throw new CshErr('Expression Syntax.'); const v = lor(); if(p < toks.length) throw new CshErr('Expression Syntax.'); return {v, t: truth(v)}; }
  // ----- running -----
  needMore(src){ if(/\\\s*$/.test(src)) return true; let q = 0; for(const ch of src){ if(ch === '"') q ^= 1; } if(q) return true; let d = 0; for(const raw of src.split('\n')){ const l = raw.trim(); if(OPEN.test(l)) d++; else if(CLOSE.test(l)) d--; } return d > 0; }
  async runString(src, io){ src = src.replace(/\\\n/g, ' '); const lines = src.split('\n'); try { await this.runLines(lines, io); return this.last; } catch(e){ if(e && e.csh){ io.err(e.message + '\n'); this.last = e.st; return e.st; } if(e && e.sig === 'exit') throw e; if(e && e.sig === 'abort') throw e; if(e && e.sig){ return this.last; } throw e; } }
  findEnd(lines, pc, kind){ let d = 0; for(let i = pc; i < lines.length; i++){ const l = lines[i].trim(); if(OPEN.test(l)) d++; else if(CLOSE.test(l)){ d--; if(d === 0) return i; } } throw new CshErr('Missing ' + (kind === 'if' ? 'endif' : kind === 'switch' ? 'endsw' : 'end') + '.'); }
  async runLines(lines, io){ let pc = 0;
    while(pc < lines.length){ await this.tick(); const line = lines[pc].trim(); if(!line || line[0] === '#'){ pc++; continue; }
      let m;
      if((m = /^(.*?)<<\s*(['"]?)(\w+)\2\s*$/.exec(line))){ let k = pc + 1; const body = []; while(k < lines.length && lines[k].trim() !== m[3]) body.push(lines[k++]); let txt = body.join('\n') + '\n'; if(!m[2]) txt = this.expandVars(txt, true, io)[0]; const io2 = Object.assign({}, io, {stdin: {buf: txt, pos: 0}}); await this.execLine(m[1], io2); pc = k + 1; continue; }
      if((m = /^if\s*\((.*)\)\s*then\s*$/.exec(line))){ const end = this.findEnd(lines, pc, 'if'); const branches = []; let d = 0, start = pc, cond = m[1];
        for(let i = pc + 1; i <= end; i++){ const l = lines[i].trim(); if(OPEN.test(l)) d++; else if(CLOSE.test(l) && d > 0) d--; else if(d === 0 && (/^else\s+if\s*\(.*\)\s*then\s*$/.test(l) || /^else\s*$/.test(l) || i === end)){ branches.push({cond, from: start + 1, to: i}); const mm = /^else\s+if\s*\((.*)\)\s*then\s*$/.exec(l); cond = mm ? mm[1] : null; start = i; } }
        for(const b of branches){ if(b.cond === null || this.evalExpr(b.cond, io).t){ await this.runLines(lines.slice(b.from, b.to), io); break; } } pc = end + 1; continue; }
      if((m = /^if\s*\((.*?)\)\s*(\S.*)$/.exec(line)) && !/^then\b/.test(m[2])){ const r = this.balanced(line); if(r){ if(this.evalExpr(r.cond, io).t) await this.execLine(r.rest, io); pc++; continue; } }
      if((m = /^foreach\s+(\w+)\s*\((.*)\)\s*$/.exec(line))){ const end = this.findEnd(lines, pc, 'foreach'); const body = lines.slice(pc + 1, end); const words = await this.expandList(m[2], io); for(const w of words){ this.vars[m[1]] = [w]; try { await this.runLines(body, io); } catch(e){ if(e && e.sig === 'break') break; if(!(e && e.sig === 'continue')) throw e; } } pc = end + 1; continue; }
      if((m = /^while\s*\((.*)\)\s*$/.exec(line))){ const end = this.findEnd(lines, pc, 'while'); const body = lines.slice(pc + 1, end); while(this.evalExpr(m[1], io).t){ await this.tick(); try { await this.runLines(body, io); } catch(e){ if(e && e.sig === 'break') break; if(!(e && e.sig === 'continue')) throw e; } } pc = end + 1; continue; }
      if((m = /^switch\s*\((.*)\)\s*$/.exec(line))){ const end = this.findEnd(lines, pc, 'switch'); const subj = (await this.expandList(m[1], io, true)).join(' '); let i = pc + 1, hit = false, d = 0; const body = lines.slice(pc + 1, end); let run = []; 
        let matched = -1; const cases = []; for(let k = 0; k < body.length; k++){ const l = body[k].trim(); if(OPEN.test(l)) d++; else if(CLOSE.test(l)) d--; else if(d === 0){ const c = /^case\s+(.*?):\s*(.*)$/.exec(l); if(c) cases.push({pat: c[1].replace(/^["']|["']$/g, ''), at: k, rest: c[2]}); else if(/^default\s*:/.test(l)) cases.push({pat: null, at: k, rest: l.replace(/^default\s*:\s*/, '')}); } }
        let ci = cases.findIndex(c => c.pat !== null && new RegExp('^' + c.pat.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$').test(subj)); if(ci < 0) ci = cases.findIndex(c => c.pat === null);
        if(ci >= 0){ const seg = body.slice(cases[ci].at + 1); const first = cases[ci].rest ? [cases[ci].rest] : []; try { await this.runLines(first.concat(seg.filter((l, k) => true)).filter(l => !/^\s*(case\s+.*:|default\s*:)/.test(l)), io); } catch(e){ if(!(e && e.sig === 'breaksw')) throw e; } }
        pc = end + 1; continue; }
      if(/^(endif|end|endsw|else)\b/.test(line)){ throw new CshErr(line.split(/\s/)[0] + ': Not in while/foreach.'); }
      if(/^breaksw\b/.test(line)) throw {sig: 'breaksw'}; if(/^break\b/.test(line)) throw {sig: 'break'}; if(/^continue\b/.test(line)) throw {sig: 'continue'};
      if((m = /^goto\s+(\w+)/.exec(line))){ const t = lines.findIndex(l => l.trim() === m[1] + ':'); if(t < 0) throw new CshErr('goto: Label not found'); pc = t + 1; continue; }
      await this.execLine(line, io); pc++; } }
  balanced(line){ const i = line.indexOf('('); let d = 0; for(let k = i; k < line.length; k++){ if(line[k] === '(') d++; else if(line[k] === ')'){ d--; if(d === 0) return {cond: line.slice(i + 1, k), rest: line.slice(k + 1).trim()}; } } return null; }
  async expandList(text, io, noGlob){ const toks = this.tokenize(text); const out = []; for(const t of toks){ if(t.w) out.push(...await this.expandWord(t.w, io, noGlob)); } return out; }
  // ----- command line -----
  async execLine(line, io){ line = line.trim(); if(!line || line[0] === '#') return;
    if(line[0] === '!' && this.interactive){ const m = /^!(!|\d+)(.*)$/.exec(line); if(m){ const h = m[1] === '!' ? this.hist[this.hist.length - 2] : this.hist[+m[1] - 1]; if(h === undefined){ throw new CshErr(line.split(/\s/)[0] + ': Event not found.'); } line = h + m[2]; io.out(line + '\n'); } }
    let m; if((m = /^@\s*(.*)$/.exec(line))) return this.atCmd(m[1], io);
    if((m = /^set\s+(\w+)\s*=\s*\((.*)\)\s*$/.exec(line))){ const l = await this.expandList(m[2], io); this.vars[m[1]] = l; if(m[1] === 'path') this.env.PATH = l.join(':'); this.last = 0; return 0; }
    if((m = /^repeat\s+(\S+)\s+(.*)$/.exec(line))){ const n = parseInt(this.expandVars(m[1], true, io)[0], 10); for(let i = 0; i < n; i++) await this.execLine(m[2], io); return; }
    let toks = this.tokenize(line); // split on ; && ||
    const stmts = []; let cur = []; let sep = ';'; let depth = 0;
    for(const t of toks){ if(t.op === '(') depth++; if(t.op === ')') depth--; if(depth === 0 && (t.op === ';' || t.op === '&&' || t.op === '||')){ stmts.push({toks: cur, sep}); cur = []; sep = t.op; } else if(!(t.op === '&' && depth === 0)) cur.push(t); }
    stmts.push({toks: cur, sep});
    for(const s of stmts){ if(!s.toks.length) continue; if(s.sep === '&&' && this.last !== 0) continue; if(s.sep === '||' && this.last === 0) continue; await this.pipeline(s.toks, io); } }
  async atCmd(expr, io){ let m; const sets = (n, v) => { this.vars[n] = [String(v)]; }; if(!expr.trim()){ Object.keys(this.vars).forEach(k => io.out(k + '\t' + this.vars[k].join(' ') + '\n')); return; }
    if((m = /^(\w+)\s*(\+\+|--)\s*$/.exec(expr))){ const v = this.getVar(m[1]); if(v === undefined) throw new CshErr(m[1] + ': Undefined variable.'); sets(m[1], parseInt(v[0], 10) + (m[2] === '++' ? 1 : -1)); this.last = 0; return; }
    if((m = /^(\w+)\s*([-+*\/%]?=)\s*(.*)$/.exec(expr))){ const rhs = this.evalExpr(m[3], io).v; let val = rhs; if(m[2] !== '='){ const cur = this.getVar(m[1]); if(cur === undefined) throw new CshErr(m[1] + ': Undefined variable.'); val = this.evalExpr(cur[0] + ' ' + m[2][0] + ' (' + rhs + ')', io).v; } sets(m[1], val); this.last = 0; return; }
    if(/^\W/.test(expr) || true){ throw new CshErr('@: Variable name must begin with a letter.'); } }
  async pipeline(toks, io){ const stages = [[]]; const merge = []; for(const t of toks){ if(t.op === '|' || t.op === '|&'){ merge[stages.length - 1] = t.op === '|&'; stages.push([]); } else stages[stages.length - 1].push(t); }
    let stdin = io.stdin || null; let status = 0;
    for(let i = 0; i < stages.length; i++){ const last = i === stages.length - 1; let buf = ''; const sio = Object.assign({}, io, {stdin}); if(!last){ sio.out = s => buf += s; sio.tty = false; if(merge[i]) sio.err = s => buf += s; }
      status = await this.stage(stages[i], sio, io); stdin = !last ? {buf, pos: 0} : null; }
    this.last = status; }
  async stage(toks, io, root){ if(!toks.length) throw new CshErr('Invalid null command.'); const words = []; const redirs = [];
    // subshell ( ... )
    if(toks[0].op === '('){ let d = 0, e = -1; for(let k = 0; k < toks.length; k++){ if(toks[k].op === '(') d++; else if(toks[k].op === ')'){ d--; if(d === 0){ e = k; break; } } } if(e < 0) throw new CshErr('Too many (\'s.'); const inner = toks.slice(1, e).map(t => t.op ? t.op : t.w.map(p => p.q ? p.q + p.s + p.q : p.s).join('')).join(' '); const sv = {cwd: this.cwd, vars: JSON.parse(JSON.stringify(this.vars)), env: Object.assign({}, this.env)}; try { await this.execLine(inner, io); } finally { this.cwd = sv.cwd; this.vars = sv.vars; this.env = sv.env; } return this.last; }
    for(let k = 0; k < toks.length; k++){ const t = toks[k]; if(t.op){ if(['>', '>>', '>&', '>>&', '>!', '>&!', '>>!', '<'].includes(t.op)){ const nx = toks[++k]; if(!nx || !nx.w) throw new CshErr('Missing name for redirect.'); const f = await this.expandWord(nx.w, io); if(f.length !== 1) throw new CshErr('Ambiguous output redirect.'); redirs.push({op: t.op, f: f[0]}); } else throw new CshErr('Invalid null command.'); } else words.push(...await this.expandWord(t.w, io, false)); }
    let sio = io; const closers = [];
    for(const r of redirs){ if(r.op === '<'){ const p = this.P(r.f); if(!this.fs.isFile(p)) throw new CshErr(r.f + ': No such file or directory.'); sio = Object.assign({}, sio, {stdin: {buf: this.fs.read(p), pos: 0}}); continue; }
      const p = this.P(r.f); const app = r.op.startsWith('>>'); const force = r.op.includes('!'); if(!app && !force && this.vars.noclobber !== undefined && this.fs.exists(p) && p !== '/dev/null') throw new CshErr(r.f + ': File exists.'); if(p === '/dev/null'){ sio = Object.assign({}, sio, {out: () => {}, tty: false}); if(r.op.includes('&')) sio.err = () => {}; continue; } try { this.fs.write(p, '', app); } catch(e){ throw new CshErr(r.f + ': No such file or directory.'); } const w = s => this.fs.write(p, s, true); sio = Object.assign({}, sio, {out: w, tty: false}); if(r.op.includes('&')) sio.err = w; }
    if(!words.length) return 0; return this.command(words, sio); }
  async command(words, io, depth){ depth = depth || 0; let name = words[0]; const args = words.slice(1);
    if(this.aliases[name] !== undefined && depth < 10){ const t = (await this.expandList(this.aliases[name].replace(/!\*/g, args.join(' ')), io, true)); return this.command(t.concat(this.aliases[name].includes('!*') ? [] : args), io, depth + 1); }
    const B = CshShell.builtins[name]; if(B){ try { const st = await B.call(this, args, io); return typeof st === 'number' ? st : 0; } catch(e){ if(e && e.csh) throw e; throw e; } }
    const c = PosixShell.cmds[name];
    if(c && !PosixShell.STRICT_MISSING.has(name) || (c && ['source', 'history'].indexOf(name) < 0 && false)){ const px = this.px; px.cwd = this.cwd; px.home = this.home; px.vars = Object.assign({}, this.env); px.exp = new Set(Object.keys(this.env)); px.ctl = this.ctl; px.hist = this.hist; px.aliases = {}; try { const st = await c.call(px, args, io, name); this.cwd = px.cwd; return typeof st === 'number' ? st : 0; } catch(e){ if(e && e.sig) throw e; if(e && e.code){ io.err(name + ': ' + (e.path || '') + ': ' + ({ENOENT: 'No such file or directory', EISDIR: 'Is a directory', ENOTDIR: 'Not a directory', EEXIST: 'File exists', ENOTEMPTY: 'Directory not empty'}[e.code] || e.code) + '\n'); return 1; } throw e; } }
    if(name.includes('/')) return this.runFile(name, args, io);
    io.err(name + ': Command not found.\n'); return 1; }
  async runFile(path, args, io){ const p = this.P(path); const n = this.fs.get(p); if(!n){ io.err(path + ': Command not found.\n'); return 1; } if(n.t === 'd'){ io.err(path + ': Permission denied.\n'); return 1; } if(!n.x){ io.err(path + ': Permission denied.\n'); return 1; }
    const m = /^#!\s*\/(?:usr\/)?(?:bin\/)?(?:env\s+)?(\w+)/.exec(n.d); if(m && ['sh', 'bash', 'ksh', 'zsh'].includes(m[1])){ this.px.cwd = this.cwd; this.px.vars = Object.assign({}, this.env); this.px.exp = new Set(Object.keys(this.env)); return this.px.runScript(path, n.d, args, io, m[1]); }
    return this.runScriptText(path, n.d, args, io); }
  async runScriptText(path, text, args, io){ const child = new CshShell(this.fs, this.ui); child.cwd = this.cwd; child.env = Object.assign({}, this.env); child.script = path; child.vars.argv = args; child.interactive = false; child.ctl = this.ctl; child.px.ctl = this.ctl; try { await child.runString(text.replace(/\r\n/g, '\n'), io); } catch(e){ if(e && e.sig === 'exit'){ return e.n; } throw e; } return child.last; }
}
const B = CshShell.builtins = {};
B.cd = B.chdir = async function(a, io){ let t = a[0]; if(t === undefined) t = this.home; if(t === '-'){ t = this.oldcwd; } const p = this.P(t); const n = this.fs.get(p); if(!n){ io.err(a[0] + ': No such file or directory.\n'); return 1; } if(n.t !== 'd'){ io.err(a[0] + ': Not a directory.\n'); return 1; } this.oldcwd = this.cwd; this.cwd = this.fs.canon(p); this.env.PWD = this.cwd; return 0; };
B.pushd = async function(a, io){ this.dirs.push(this.cwd); const st = await B.cd.call(this, a, io); if(st) this.dirs.pop(); else io.out(this.cwd + ' ' + this.dirs.slice().reverse().join(' ') + '\n'); return st; };
B.popd = async function(a, io){ if(!this.dirs.length){ io.err('popd: Directory stack empty.\n'); return 1; } this.cwd = this.dirs.pop(); io.out(this.cwd + ' ' + this.dirs.slice().reverse().join(' ') + '\n'); return 0; };
B.dirs = async function(a, io){ io.out(this.cwd + ' ' + this.dirs.slice().reverse().join(' ') + '\n'); return 0; };
B.set = async function(a, io){ if(!a.length){ const all = Object.assign({}, this.vars, {cwd: [this.cwd], status: [String(this.last)], path: this.getVar('path')}); Object.keys(all).sort().forEach(k => { const v = all[k]; io.out(k + '\t' + (v.length === 1 ? v[0] : '(' + v.join(' ') + ')') + '\n'); }); return 0; }
  // forms: set x = val | set x=val | set x = (a b) | set x[2] = v | set x
  const raw = a.join('\u0001'); let i = 0; const items = a.slice(); let name, rest;
  let first = items[0]; let m = /^(\w+)(?:\[(\d+)\])?(?:=(.*))?$/.exec(first);
  if(!m){ if(!/^[A-Za-z]/.test(first)){ io.err('set: Variable name must begin with a letter.\n'); return 1; } io.err('set: Variable name must contain alphanumeric characters.\n'); return 1; }
  name = m[1]; let valWords; if(m[3] !== undefined){ valWords = [m[3]].concat(items.slice(1)); if(valWords[0] === '') valWords.shift(); } else if(items[1] === '='){ valWords = items.slice(2); } else if(items.length === 1){ this.vars[name] = this.vars[name] || []; if(this.vars[name].length === 0) this.vars[name] = []; return 0; } else { io.err('set: Syntax Error\n'); return 1; }
  let list; if(valWords[0] === '(' ){ const e = valWords.lastIndexOf(')'); list = valWords.slice(1, e < 0 ? undefined : e); } else if(valWords.length && valWords[0].startsWith('(') ){ list = valWords.join(' ').replace(/^\(|\)$/g, '').split(/\s+/).filter(Boolean); } else list = valWords.length > 1 && false ? valWords : valWords; 
  if(m[2] !== undefined){ const cur = this.vars[name]; if(!cur){ io.err('set: ' + name + ': Undefined variable.\n'); return 1; } const k = +m[2]; if(k < 1 || k > cur.length){ io.err('set: Subscript out of range.\n'); return 1; } cur[k - 1] = list.join(' '); return 0; }
  if(name === 'path') this.env.PATH = list.join(':'); if(name === 'home') this.home = list[0];
  this.vars[name] = list; return 0; };
B.unset = async function(a, io){ for(const n of a){ if(n.includes('*')){ const re = new RegExp('^' + n.replace(/\*/g, '.*') + '$'); Object.keys(this.vars).forEach(k => { if(re.test(k)) delete this.vars[k]; }); } else delete this.vars[n]; } return 0; };
B.setenv = async function(a, io){ if(!a.length){ Object.keys(this.env).sort().forEach(k => io.out(k + '=' + this.env[k] + '\n')); return 0; } if(!/^[A-Za-z_]\w*$/.test(a[0])){ io.err('setenv: Variable name must contain alphanumeric characters.\n'); return 1; } if(a.length > 2){ io.err('setenv: Too many arguments.\n'); return 1; } this.env[a[0]] = a[1] === undefined ? '' : a[1]; return 0; };
B.unsetenv = async function(a){ for(const n of a) delete this.env[n]; return 0; };
B.printenv = async function(a, io){ if(!a.length){ Object.keys(this.env).forEach(k => io.out(k + '=' + this.env[k] + '\n')); return 0; } if(this.env[a[0]] === undefined) return 1; io.out(this.env[a[0]] + '\n'); return 0; };
B.env = async function(a, io){ if(a.length) return 0; Object.keys(this.env).forEach(k => io.out(k + '=' + this.env[k] + '\n')); return 0; };
B.alias = async function(a, io){ if(!a.length){ Object.keys(this.aliases).sort().forEach(k => io.out(k + '\t' + this.aliases[k] + '\n')); return 0; } if(a.length === 1){ if(this.aliases[a[0]] !== undefined) io.out(this.aliases[a[0]] + '\n'); return 0; } this.aliases[a[0]] = a.slice(1).join(' '); return 0; };
B.unalias = async function(a){ for(const n of a) delete this.aliases[n]; return 0; };
B.exit = async function(a){ throw {sig: 'exit', n: a[0] !== undefined ? parseInt(a[0], 10) || 0 : this.last}; };
B.logout = B.exit;
B.source = async function(a, io){ if(!a[0]){ io.err('source: Too few arguments.\n'); return 1; } const p = this.P(a[0]); if(!this.fs.isFile(p)){ io.err(a[0] + ': No such file or directory.\n'); return 1; } await this.runLines(this.fs.read(p).replace(/\r\n/g, '\n').split('\n'), io); return this.last; };
B.history = async function(a, io){ const h = this.hist; const n = a.length && /^\d+$/.test(a[0]) ? +a[0] : h.length; h.slice(-n).forEach((l, i) => io.out(String(h.length - Math.min(n, h.length) + i + 1).padStart(6) + '  ' + l + '\n')); return 0; };
B.echo = async function(a, io){ let nl = true; if(a[0] === '-n'){ nl = false; a = a.slice(1); } io.out(a.join(' ') + (nl ? '\n' : '')); return 0; };
B.eval = async function(a, io){ await this.execLine(a.join(' '), io); return this.last; };
B.exec = async function(a, io){ return this.command(a, io); };
B.rehash = B.unhash = B.hashstat = B.umask = B.limit = B.unlimit = B.bindkey = B.jobs = B.bg = B.fg = B.nice = B.nohup = async function(){ return 0; };
B.which = async function(a, io){ for(const n of a){ if(this.aliases[n] !== undefined) io.out(n + ': \t aliased to ' + this.aliases[n] + '\n'); else if(CshShell.builtins[n]) io.out(n + ': shell built-in command.\n'); else if(PosixShell.cmds[n]) io.out('/usr/bin/' + n + '\n'); else io.out(n + ': Command not found.\n'); } return 0; };
B.where = B.which;
B.time = async function(a, io){ const t0 = Date.now(); if(a.length) await this.command(a, io); io.out('0.000u 0.000s 0:00.00 0.0%\t0+0k 0+0io 0pf+0w\n'); return 0; };
B.read = undefined; delete B.read;
B.glob = async function(a, io){ io.out(a.join(' ') + '\n'); return 0; };
B.if = B.foreach = B.while = B.switch = async function(a, io){ io.err('Improper or incomplete ' + 'construct.\n'); return 1; };
window.CshShell = CshShell;
PosixShell.cmds.csh = PosixShell.cmds.tcsh = async function(args, io){ const c = new CshShell(this.fs, this.ui); c.cwd = this.cwd; c.home = this.home; c.interactive = false; c.ctl = this.ctl; c.px.ctl = this.ctl; Object.keys(this.vars || {}).forEach(k => { if(typeof this.vars[k] === 'string' && this.exp && this.exp.has(k)) c.env[k] = this.vars[k]; });
  let i = 0; while(args[i] && /^-[a-zA-Z]+$/.test(args[i]) && args[i] !== '-c') i++;
  if(args[i] === '-c'){ const st = await c.runString(args[i + 1] || '', io); return st; }
  if(args[i]){ const p = this.P(args[i]); if(!this.fs.isFile(p)){ io.err(args[i] + ': No such file or directory.\n'); return 1; } c.script = args[i]; c.vars.argv = args.slice(i + 1); try { return await c.runString(this.fs.read(p).replace(/\r\n/g, '\n'), io); } catch(e){ if(e && e.sig === 'exit') return e.n; throw e; } }
  io.err('csh: interactive csh inside a shell is not supported here; use the csh tab.\n'); return 1; };
})();
/* Windows CMD simulator */
(function(){
'use strict';
const yieldNow = () => new Promise(r => setTimeout(r, 0));
const p2 = n => String(n).padStart(2, '0');
const fmtDate = ms => { const d = new Date(ms); return p2(d.getMonth() + 1) + '/' + p2(d.getDate()) + '/' + d.getFullYear() + '  ' + p2(d.getHours() % 12 || 12) + ':' + p2(d.getMinutes()) + ' ' + (d.getHours() < 12 ? 'AM' : 'PM'); };
const commas = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const wild = pat => new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
class CmdShell {
  constructor(fs, ui){ this.fs = fs; this.ui = ui || {}; this.kind = 'cmd'; this.home = '/C:/Users/user'; this.cwd = this.home; this.last = 0; this.hist = []; this.echoOn = true; this.ctl = {abort: false, steps: 0};
    this.env = {}; Object.assign(this.env, {USERNAME: 'user', USERPROFILE: 'C:\\Users\\user', HOMEPATH: '\\Users\\user', HOMEDRIVE: 'C:', COMPUTERNAME: 'WINDOWS-PC', OS: 'Windows_NT', SYSTEMROOT: 'C:\\Windows', WINDIR: 'C:\\Windows', TEMP: 'C:\\Users\\user\\AppData\\Local\\Temp', TMP: 'C:\\Users\\user\\AppData\\Local\\Temp', PATH: 'C:\\Windows\\System32;C:\\Windows;C:\\Program Files\\Git\\cmd', PATHEXT: '.COM;.EXE;.BAT;.CMD', PROMPT: '$P$G', COMSPEC: 'C:\\Windows\\System32\\cmd.exe', PROCESSOR_ARCHITECTURE: 'AMD64', NUMBER_OF_PROCESSORS: '8', ProgramFiles: 'C:\\Program Files', SystemDrive: 'C:' }); this.envKeys = {}; Object.keys(this.env).forEach(k => this.envKeys[k.toUpperCase()] = k); }
  win(p){ return p.replace(/^\//, '').replace(/\//g, '\\') || '\\'; }
  winCwd(){ return this.win(this.cwd); }
  P(p){ p = p.replace(/^"|"$/g, '').replace(/\\/g, '/'); let m = /^([A-Za-z]):(.*)$/.exec(p); if(m){ const d = m[1].toUpperCase() + ':'; if(d !== 'C:') return null; p = m[2].startsWith('/') ? '/C:' + m[2] : (this.cwd.startsWith('/C:') ? this.cwd + '/' + m[2] : '/C:/' + m[2]); return this.fs.resolve('/', p); } if(p.startsWith('/')) return this.fs.resolve('/', '/C:' + p); return this.fs.resolve(this.cwd, p); }
  getv(n){ const k = this.envKeys[n.toUpperCase()]; return k === undefined ? undefined : this.env[k]; }
  setv(n, v){ const k = this.envKeys[n.toUpperCase()]; if(v === undefined || v === null){ if(k !== undefined){ delete this.env[k]; delete this.envKeys[n.toUpperCase()]; } return; } if(k !== undefined) this.env[k] = v; else { this.env[n] = v; this.envKeys[n.toUpperCase()] = n; } }
  async tick(){ if(this.ctl.abort){ this.ctl.abort = false; throw {sig: 'abort'}; } if(++this.ctl.steps % 1500 === 0) await yieldNow(); }
  // ---------- %var% expansion ----------
  expand(text, ctx){
    let out = '', i = 0; const n = text.length, batch = ctx.batch;
    while(i < n){ const c = text[i];
      if(c !== '%'){ out += c; i++; continue; }
      if(text[i + 1] === '%'){ out += '%%'; i += 2; continue; }
      let m = /^%(~[a-zA-Z]*)?([0-9*])/.exec(text.slice(i));
      if(m && (batch || m[2] === '*' || true) && (batch || ctx.args)){ out += this.argVal(m[1], m[2], ctx); i += m[0].length; continue; }
      const e = text.indexOf('%', i + 1); if(e < 0){ out += text.slice(i); break; }
      let name = text.slice(i + 1, e), mod = null; const ci = name.indexOf(':'); if(ci > 0){ mod = name.slice(ci + 1); name = name.slice(0, ci); }
      let v = this.special(name, ctx); if(v === undefined) v = this.getv(name);
      if(v === undefined){ if(batch){ i = e + 1; continue; } out += text.slice(i, e + 1); i = e + 1; continue; }
      if(mod !== null) v = this.modVar(v, mod);
      out += v; i = e + 1; }
    return out;
  }
  modVar(v, mod){ let m = /^~(-?\d+)(?:,(-?\d+))?$/.exec(mod); if(m){ let a = +m[1]; if(a < 0) a = Math.max(0, v.length + a); let l = m[2] === undefined ? v.length : +m[2]; if(l < 0) l = Math.max(0, v.length - a + l); return v.substr(a, l); } m = /^([^=]*)=([\s\S]*)$/.exec(mod); if(m){ if(m[1].startsWith('*')){ const i = v.toLowerCase().indexOf(m[1].slice(1).toLowerCase()); return i < 0 ? v : m[2] + v.slice(i + m[1].length - 1); } return v.split(new RegExp(m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')).join(m[2]); } return v; }
  special(name, ctx){ switch(name.toUpperCase()){ case 'ERRORLEVEL': return String(this.last); case 'CD': return this.winCwd(); case 'DATE': return new Date().toLocaleDateString('en-US', {weekday: 'short'}) + ' ' + p2(new Date().getMonth() + 1) + '/' + p2(new Date().getDate()) + '/' + new Date().getFullYear(); case 'TIME': { const d = new Date(); return p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + ',' + p2(Math.floor(d.getMilliseconds() / 10)); } case 'RANDOM': return String(Math.floor(Math.random() * 32768)); case 'CMDEXTVERSION': return '2'; case 'CMDCMDLINE': return 'cmd.exe'; } return undefined; }
  argVal(mods, d, ctx){
    if(d === '*') return (ctx.args || []).join(' '); const arg = d === '0' ? (ctx.script || 'cmd') : (ctx.args || [])[+d - 1]; let v = arg === undefined ? '' : arg;
    if(!mods) return v; const f = mods.slice(1); if(!f.length) return v.replace(/^"|"$/g, ''); v = v.replace(/^"|"$/g, ''); const full = this.win(this.P(v) || v); const parts = full.split('\\'); const file = parts.pop(); const dot = file.lastIndexOf('.'); let out = '';
    if(f.includes('f')) return full; if(f.includes('d')) out += parts[0] || 'C:'; if(f.includes('p')) out += '\\' + parts.slice(1).join('\\') + (parts.length > 1 ? '\\' : ''); if(f.includes('n')) out += dot > 0 ? file.slice(0, dot) : file; if(f.includes('x')) out += dot > 0 ? file.slice(dot) : ''; return out || v; }
  expandDelayed(text){ return text.replace(/!([^!\s][^!]*)!/g, (m, name) => { let mod = null; const ci = name.indexOf(':'); if(ci > 0){ mod = name.slice(ci + 1); name = name.slice(0, ci); } let v = this.special(name) ; if(v === undefined) v = this.getv(name); if(v === undefined) return ''; return mod !== null ? this.modVar(v, mod) : v; }); }
  // ---------- parsing ----------
  logical(text){ const raw = text.replace(/\r/g, '').split('\n'); const out = []; let cur = null, depth = 0;
    for(const l of raw){ const t = l.trim(); if(cur === null){ cur = l; depth = 0; } else cur += '\n' + l; if(/\($/.test(t) && !/^(rem|::)/i.test(t)) depth++; if(/^\)/.test(t) && depth > 0 && !/\($/.test(t)) depth--; else if(/^\)/.test(t) && /\($/.test(t)) {} if(depth <= 0){ out.push(cur); cur = null; } }
    if(cur !== null) out.push(cur); return out; }
  needMore(text){ const t = text.split('\n'); let depth = 0; for(const l of t){ const s = l.trim(); if(/\($/.test(s)) depth++; if(/^\)/.test(s) && !/\($/.test(s)) depth--; } return depth > 0; }
  parse(s){
    let i = 0; const n = s.length; const self = this;
    const ws = () => { while(i < n && (s[i] === ' ' || s[i] === '\t')) i++; };
    function seq(inBlock){ const items = []; let op = ';'; for(;;){ ws(); while(i < n && (s[i] === '\n' || (inBlock && s[i] === ';'))) { i++; ws(); } if(i >= n || (inBlock && s[i] === ')')) break; const node = pipeline(inBlock); items.push({op, node}); ws();
        if(s.startsWith('&&', i)){ op = '&&'; i += 2; } else if(s.startsWith('||', i)){ op = '||'; i += 2; } else if(s[i] === '&'){ op = ';'; i++; } else if(s[i] === '\n'){ op = ';'; } else if(inBlock && s[i] === ')') break; else if(i < n && s[i] !== '\n') { op = ';'; } else break; }
      return {t: 'seq', items}; }
    function pipeline(inBlock){ const cmds = [command(inBlock)]; ws(); while(s[i] === '|' && s[i + 1] !== '|'){ i++; ws(); cmds.push(command(inBlock)); ws(); } return cmds.length > 1 ? {t: 'pipe', cmds} : cmds[0]; }
    function simpleText(inBlock){ let st = i, q = false; for(; i < n; i++){ const c = s[i]; if(c === '^'){ i++; continue; } if(c === '"') q = !q; if(q) continue; if(c === '\n' || c === '&' || c === '|') break; if(c === ')' && inBlock) break; if(c === '(' && /^\s*(echo\b|rem\b)/i.test(s.slice(st, i)) ) { let d = 1; i++; while(i < n && d){ if(s[i] === '(') d++; if(s[i] === ')') d--; i++; } i--; } } return s.slice(st, i).trim(); }
    function command(inBlock){ ws();
      if(s[i] === '('){ i++; const b = seq(true); ws(); if(s[i] === ')') i++; return {t: 'block', body: b}; }
      const m = /^(if|for)\b/i.exec(s.slice(i)); 
      if(m && m[1].toLowerCase() === 'if'){ i += 2; ws(); let neg = false, ci = false; for(;;){ let mm; if((mm = /^\/i\b/i.exec(s.slice(i)))){ ci = true; i += 2; ws(); continue; } if((mm = /^not\b/i.exec(s.slice(i)))){ neg = !neg; i += 3; ws(); continue; } break; }
        const cond = readCond(); const then = command(inBlock); ws(); let els = null; const save = i; let j = i; while(s[j] === '\n' || s[j] === ' ' || s[j] === '\t') j++; if(/^else\b/i.test(s.slice(j, j + 5))){ i = j + 4; els = command(inBlock); } return {t: 'if', neg, ci, cond, then, els}; }
      if(m && m[1].toLowerCase() === 'for'){ const hm = /^for\s+(\/[lfdrLFDR])?\s*("[^"]*"|[^%\s]*)?\s*%%?([A-Za-z])\s+in\s*\(/i.exec(s.slice(i)); if(hm){ i += hm[0].length; let d = 1, st = i, q = false; for(; i < n && d; i++){ if(s[i] === '"') q = !q; if(!q){ if(s[i] === '(') d++; else if(s[i] === ')') d--; } } const setText = s.slice(st, i - 1); ws(); if(!/^do\b/i.test(s.slice(i))) throw new Error('The syntax of the command is incorrect.'); i += 2; const body = command(inBlock); return {t: 'for', mode: (hm[1] || '').toLowerCase(), opts: (hm[2] || '').replace(/^"|"$/g, ''), v: hm[3], set: setText, body}; } }
      return {t: 'simple', text: simpleText(inBlock)}; }
    function readCond(){ const rest = s.slice(i); let m;
      if((m = /^(exist|defined)\s+("[^"]*"|\S+)/i.exec(rest))){ i += m[0].length; return {k: m[1].toLowerCase(), a: m[2]}; }
      if((m = /^errorlevel\s+(\d+)/i.exec(rest))){ i += m[0].length; return {k: 'errorlevel', a: m[1]}; }
      if((m = /^cmdextversion\s+(\d+)/i.exec(rest))){ i += m[0].length; return {k: 'true'}; }
      if((m = /^("[^"]*"|[^\s=]+)\s*==\s*("[^"]*"|[^\s)&|]*)/.exec(rest))){ i += m[0].length; return {k: '==', a: m[1], b: m[2]}; }
      if((m = /^("[^"]*"|\S+)\s+(equ|neq|lss|leq|gtr|geq)\s+("[^"]*"|[^\s)&|]+)/i.exec(rest))){ i += m[0].length; return {k: m[2].toLowerCase(), a: m[1], b: m[3]}; }
      throw new Error('The syntax of the command is incorrect.'); }
    const r = seq(false); ws(); if(i < n && s[i] === ')') { throw new Error(') was unexpected at this time.'); } return r;
  }
  // ---------- execution ----------
  async runLine(line, ctx, io){
    await this.tick();
    let text = this.expand(line, ctx); let ast;
    try { ast = this.parse(text); } catch(e){ io.err(e.message + '\n'); this.last = 255; return; }
    await this.exec(ast, ctx, io);
  }
  async exec(node, ctx, io){
    await this.tick();
    switch(node.t){
      case 'seq': for(const it of node.items){ if(it.op === '&&' && this.last !== 0) continue; if(it.op === '||' && this.last === 0) continue; await this.exec(it.node, ctx, io); } return;
      case 'block': return this.exec(node.body, ctx, io);
      case 'pipe': { let input = null; for(let i = 0; i < node.cmds.length; i++){ const last = i === node.cmds.length - 1; let buf = ''; const io2 = Object.assign({}, io, last ? {} : {out: s => { buf += s; }, tty: false}); if(input !== null) io2.stdin = {buf: input, pos: 0}; await this.exec(node.cmds[i], ctx, io2); input = buf; } return; }
      case 'if': { const c = node.cond; let r; const nrm = s => { s = this.expandDelayedIf(s, ctx); return s; };
        const strip = s => s.replace(/^"|"$/g, '');
        if(c.k === 'exist'){ const p = this.P(strip(nrm(c.a))); r = !!p && (/[*?]/.test(p) ? this.globFiles(p).length > 0 : this.fs.exists(p)); }
        else if(c.k === 'defined') r = this.getv(strip(c.a)) !== undefined; else if(c.k === 'errorlevel') r = this.last >= +c.a; else if(c.k === 'true') r = true;
        else { let a = nrm(c.a), b = nrm(c.b); if(c.k === '=='){ if(node.ci){ a = a.toLowerCase(); b = b.toLowerCase(); } r = a === b; } else { const na = Number(strip(a)), nb = Number(strip(b)); const numeric = !isNaN(na) && !isNaN(nb) && strip(a) !== '' && strip(b) !== ''; const x = numeric ? na : (node.ci ? strip(a).toLowerCase() : strip(a)), y = numeric ? nb : (node.ci ? strip(b).toLowerCase() : strip(b)); r = ({equ: x === y, neq: x !== y, lss: x < y, leq: x <= y, gtr: x > y, geq: x >= y})[c.k]; } }
        if(node.neg) r = !r; if(r) await this.exec(node.then, ctx, io); else if(node.els) await this.exec(node.els, ctx, io); return; }
      case 'for': return this.execFor(node, ctx, io);
      case 'simple': return this.execSimple(node.text, ctx, io);
    }
  }
  expandDelayedIf(s, ctx){ return ctx.delayed ? this.expandDelayed(s) : s; }
  globFiles(p){ const parts = this.fs.split(p); const pat = parts.pop(), dir = '/' + parts.join('/'); if(!this.fs.isDir(dir)) return []; const re = wild(pat); return this.fs.list(dir).filter(k => re.test(k)).map(k => (dir === '/' ? '' : dir) + '/' + k); }
  async execFor(node, ctx, io){
    const subst = (body, val) => { const re = new RegExp('%' + (ctx.batch ? '%' : '') + node.v + '(?![A-Za-z])', 'g'); return re; };
    const runBody = async vars => { // vars: {a:'x', b:'y'}
      const clone = (b) => { if(b.t === 'simple') return {t: 'simple', text: sub(b.text)}; return JSON.parse(JSON.stringify(b), (k, v) => (k === 'text' && typeof v === 'string') ? sub(v) : (k === 'a' || k === 'b') && typeof v === 'string' ? sub(v) : v); };
      const sub = t => { for(const k in vars){ t = t.replace(new RegExp('%%?' + k + '(?![A-Za-z0-9])', 'g'), () => vars[k]); } return t; };
      await this.exec(clone(node.body), ctx, io); };
    const items = [];
    const setText = this.expandDelayedIf(node.set, ctx);
    if(node.mode === '/l'){ const [a, st, b] = setText.split(',').map(x => parseInt(x.trim(), 10)); for(let x = a; st > 0 ? x <= b : x >= b; x += st){ await runBody({[node.v]: String(x)}); } return; }
    if(node.mode === '/f'){ const opt = {tokens: '1', delims: ' \t', skip: 0, eol: ';', backq: false}; (node.opts.match(/(\w+)=("[^"]*"|\S*?)(?=\s+\w+=|$)/g) || []).forEach(kv => { const i = kv.indexOf('='); let k = kv.slice(0, i).toLowerCase(), v = kv.slice(i + 1); if(k === 'delims') opt.delims = v; else if(k === 'tokens') opt.tokens = v; else if(k === 'skip') opt.skip = +v; else if(k === 'eol') opt.eol = v; }); if(/usebackq/i.test(node.opts)) opt.backq = true;
      let lines = []; const st = setText.trim();
      if(/^"[^"]*"$/.test(st) && !opt.backq || (opt.backq && /^'[^']*'$/.test(st)) ){ lines = [st.slice(1, -1)]; }
      else if(/^'[\s\S]*'$/.test(st) || (opt.backq && /^`[\s\S]*`$/.test(st))){ let buf = ''; const io2 = Object.assign({}, io, {out: s => { buf += s; }, tty: false}); await this.runLine(st.slice(1, -1), Object.assign({}, ctx, {delayed: ctx.delayed}), io2); lines = buf.replace(/\r?\n$/, '').split(/\r?\n/); }
      else { for(const f of this.splitArgs(st)){ const p = this.P(f); if(p && this.fs.isFile(p)) lines.push(...this.fs.read(p).replace(/\r/g, '').replace(/\n$/, '').split('\n')); else io.err('The system cannot find the file ' + f.replace(/"/g, '') + '.\n'); } }
      const tk = []; opt.tokens.split(',').forEach(t => { const m = /^(\d+)-(\d+)$/.exec(t); if(m) for(let x = +m[1]; x <= +m[2]; x++) tk.push(x); else tk.push(t === '*' ? '*' : +t); });
      for(const line of lines.slice(opt.skip)){ if(line === '' || (opt.eol && line[0] === opt.eol[0])) continue; const parts = []; if(opt.delims === '') parts.push(line); else { const dl = opt.delims; let cur = '', rest = line; const sp = line.split(new RegExp('[' + dl.replace(/[\]\\^-]/g, '\\$&') + ']+')).filter((x, i, a) => !(x === '' && (i === 0 || i === a.length - 1) && /\s/.test(dl))); parts.push(...sp); }
        const vars = {}; let code = node.v.charCodeAt(0); tk.forEach(t => { const ch = String.fromCharCode(code++); if(t === '*'){ const used = tk.filter(x => x !== '*').length; const re = []; vars[ch] = parts.slice(used).join(opt.delims[0] || ' '); } else vars[ch] = parts[t - 1] === undefined ? '' : parts[t - 1]; }); await runBody(vars); } return; }
    if(node.mode === '/r'){ const base = this.P('.'); const pats = this.splitArgs(setText); const found = []; this.fs.walk(base, (p, n) => { if(n.t === 'f' && pats.some(x => wild(x).test(p.split('/').pop()))) found.push(p); }); for(const f of found) await runBody({[node.v]: this.win(f)}); return; }
    for(const tok of this.splitArgs(setText)){ const t = tok.replace(/^"|"$/g, ''); if(/[*?]/.test(t)){ const p = this.P(t); const hits = p ? this.globFiles(p).filter(x => node.mode === '/d' ? this.fs.isDir(x) : this.fs.isFile(x)) : []; const rel = !/[\\\/:]/.test(t); for(const h of hits) items.push(rel ? h.split('/').pop() : this.win(h)); } else if(node.mode === '/d'){ if(this.fs.isDir(this.P(t) || '')) items.push(t); } else items.push(t); }
    for(const it of items){ try { await runBody({[node.v]: it}); } catch(e){ throw e; } }
  }
  splitArgs(s){ const out = []; let cur = '', q = false; for(const c of s){ if(c === '"'){ q = !q; cur += c; } else if((c === ' ' || c === '\t' || c === ',') && !q){ if(cur) out.push(cur); cur = ''; } else cur += c; } if(cur) out.push(cur); return out; }
  async execSimple(text, ctx, io){
    if(!text) return; let t = text; let quiet = false; if(t[0] === '@'){ quiet = true; t = t.slice(1).trim(); } if(ctx.delayed) t = this.expandDelayed(t);
    if(t === '' ) return; if(t[0] === ':' ) return; // label or ::comment
    if(ctx.batch) t = t.replace(/%%/g, '%'); else t = t.replace(/%%/g, '%%');
    if(ctx.batch && this.echoOn && !quiet && !/^echo\s+off\b/i.test(t) && !/^rem\b/i.test(t) ) io.out(this.winCwd() + '>' + t + '\n');
    // redirections
    const rd = this.splitRedirs(t); t = rd.text; let io2 = io;
    if(rd.redirs.length){ io2 = Object.assign({}, io); for(const r of rd.redirs){
        if(r.op === '<'){ const p = this.P(r.target); if(!p || !this.fs.isFile(p)){ io.err('The system cannot find the file specified.\n'); this.last = 1; return; } io2.stdin = {buf: this.fs.read(p), pos: 0}; continue; }
        if(r.dup){ if(r.fd === 2) io2.err = io2.out; else io2.out = io2.err; continue; }
        const nul = /^nul$/i.test(r.target); let sink; if(nul) sink = () => {}; else { const p = this.P(r.target); try { this.fs.write(p, '', r.op === '>>'); } catch(e){ io.err('The system cannot find the path specified.\n'); this.last = 1; return; } sink = s => this.fs.write(p, s, true); }
        if(r.fd === 2) io2.err = sink; else { io2.out = sink; io2.tty = false; } } }
    if(t[0] === '"') return this.runExternal(t, io2, ctx);
    const m = /^([^\s\/\\:"<>|=,;()]+|\.{1,2})([\s\S]*)$/.exec(t); if(!m){ io.err("'" + t + "' is not recognized as an internal or external command,\noperable program or batch file.\n"); this.last = 9009; return; }
    let name = m[1]; let rest = m[2]; const lname = name.toLowerCase();
    // forms like echo. cd.. dir/w
    const fn = CmdShell.cmds[lname];
    if(fn){ this.last = 0; try { const r = await fn.call(this, rest, io2, ctx, lname); if(typeof r === 'number') this.last = r; } catch(e){ if(e && e.sig) throw e; if(e && e.code){ io2.err('The system cannot find the path specified.\n'); this.last = 1; } else throw e; } return; }
    // run a file
    return this.runExternal(t, io2, ctx);
  }
  splitRedirs(t){ const redirs = []; let out = '', q = false; for(let i = 0; i < t.length; i++){ const c = t[i]; if(c === '"'){ q = !q; out += c; continue; } if(c === '^'){ out += t[i + 1] || ''; i++; continue; } if(!q && (c === '>' || c === '<')){ let fd = c === '<' ? 0 : 1; if(/\d$/.test(out) && /(^|\s)\d$/.test(out)){ fd = +out.slice(-1); out = out.slice(0, -1); } let op = c; if(c === '>' && t[i + 1] === '>'){ op = '>>'; i++; } let j = i + 1; if(t[j] === '&' && /\d/.test(t[j + 1] || '')){ redirs.push({op, fd, dup: true, target: t[j + 1]}); i = j + 1; continue; } while(t[j] === ' ') j++; let st = j, qq = false; while(j < t.length && (qq || !/[\s<>&|]/.test(t[j]))){ if(t[j] === '"') qq = !qq; j++; } redirs.push({op, fd, target: t.slice(st, j).replace(/^"|"$/g, '')}); i = j - 1; continue; } out += c; } return {text: out.trim(), redirs}; }
  async runExternal(t, io, ctx){
    const parts = this.splitArgs0(t); let prog = parts[0].replace(/^"|"$/g, ''); const args = parts.slice(1);
    const cands = []; const hasExt = /\.[A-Za-z0-9]+$/.test(prog); const dirs = prog.includes('\\') || prog.includes('/') || /^[A-Za-z]:/.test(prog) ? [''] : ['', ...(this.getv('PATH') || '').split(';').map(x => x.trim()).filter(Boolean)];
    for(const d of dirs){ const base = d ? d + '\\' + prog : prog; if(hasExt) cands.push(base); else ['.bat', '.cmd', '.exe', ''].forEach(e => cands.push(base + e)); }
    for(const c of cands){ const p = this.P(c); if(p && this.fs.isFile(p)){ const ext = (p.match(/\.[^./]+$/) || [''])[0].toLowerCase();
        if(ext === '.bat' || ext === '.cmd') return this.runBatchFile(p, args, io, ctx, false);
        if(ext === '.ps1'){ io.out('(Windows opens .ps1 files in an editor by default. Run it from the PowerShell tab: .\\' + prog.replace(/^\.\\/, '') + ')\n'); return; }
        io.err('This program cannot be run in the playground: ' + prog + '\n'); this.last = 1; return; } }
    if(/^[A-Za-z]:$/.test(prog)){ if(prog.toUpperCase() === 'C:') return; io.err('The system cannot find the drive specified.\n'); this.last = 1; return; }
    io.err("'" + prog + "' is not recognized as an internal or external command,\noperable program or batch file.\n"); this.last = 9009;
  }
  splitArgs0(s){ const out = []; let cur = '', q = false; for(const c of s){ if(c === '"'){ q = !q; cur += c; } else if((c === ' ' || c === '\t') && !q){ if(cur) out.push(cur); cur = ''; } else cur += c; } if(cur) out.push(cur); return out; }
  async runBatchFile(p, args, io, parentCtx, isCall){
    const text = this.fs.read(p); const lines = this.logical(text); const labels = {}; lines.forEach((l, i) => { const m = /^\s*:([^:\s][^\s]*)/.exec(l); if(m) labels[m[1].toLowerCase()] = i; });
    const ctx = {batch: true, args, script: this.win(p), lines, labels, delayed: false, depth: (parentCtx && parentCtx.depth || 0) + 1};
    if(ctx.depth > 40){ io.err('Batch nesting is too deep.\n'); return; }
    const savedEnv = null; const r = await this.runLines(ctx, 0, io); if(!isCall && parentCtx && parentCtx.batch) throw {sig: 'exitb', n: this.last, all: true}; return r;
  }
  async runLines(ctx, pc, io){
    const saved = {env: null}; ctx.envBackup = []; 
    try { while(pc < ctx.lines.length){ try { await this.runLine(ctx.lines[pc], ctx, io); pc++; } catch(e){ if(e && e.sig === 'goto'){ if(e.label === 'eof') return; const t = ctx.labels[e.label]; if(t === undefined){ io.err('The system cannot find the batch label specified - ' + e.label + '\n'); this.last = 1; return; } pc = t + 1; continue; } throw e; } } }
    catch(e){ if(e && e.sig === 'exitb'){ if(e.all && false) throw e; return; } throw e; }
  }
}
CmdShell.cmds = {};
window.CmdShell = CmdShell;
})();
/* CMD commands */
(function(){
'use strict';
const S = CmdShell, C = S.cmds, {arith} = PX;
const p2 = n => String(n).padStart(2, '0');
const fmtDate = ms => { const d = new Date(ms); return p2(d.getMonth() + 1) + '/' + p2(d.getDate()) + '/' + d.getFullYear() + '  ' + p2(d.getHours() % 12 || 12) + ':' + p2(d.getMinutes()) + ' ' + (d.getHours() < 12 ? 'AM' : 'PM'); };
const commas = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const wild = pat => new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
const NOFILE = 'The system cannot find the file specified.\n', NOPATH = 'The system cannot find the path specified.\n';
function A(rest){ const flags = new Set(), args = []; let cur = '', q = false; const toks = []; for(const c of rest){ if(c === '"'){ q = !q; cur += c; } else if(/\s/.test(c) && !q){ if(cur) toks.push(cur); cur = ''; } else cur += c; } if(cur) toks.push(cur);
  for(const t of toks){ if(/^\/[A-Za-z?]/.test(t) && !/^\/[A-Za-z]:\\/.test(t) && !t.includes('\\')){ const m = /^\/([A-Za-z?]+)(?::(.*))?$/.exec(t); if(m){ if(m[2] !== undefined) flags.add(m[1].toLowerCase() + ':' + m[2].toLowerCase()); else m[1].split('').forEach(ch => flags.add(ch.toLowerCase())); flags.raw = (flags.raw || []).concat(t); continue; } } args.push(t.replace(/^"|"$/g, '')); } return {flags, args, toks}; }
const header = () => ' Volume in drive C has no label.\n Volume Serial Number is 4A5B-6C7D\n';
C.echo = async function(rest, io, ctx){
  let t = rest; if(t === '') { io.out('ECHO is ' + (this.echoOn ? 'on' : 'off') + '.\n'); return; } if(/^[.:(\\\/]/.test(t)){ io.out(t.slice(1) + '\n'); return; } t = t.replace(/^ /, '');
  if(/^off\s*$/i.test(t)){ this.echoOn = false; return; } if(/^on\s*$/i.test(t)){ this.echoOn = true; return; } io.out(t.replace(/\^(.)/g, '$1') + '\n'); };
C.cls = async function(rest, io){ if(this.ui.clear) this.ui.clear(); };
C.rem = async function(){}; C.title = async function(rest){ if(this.ui.title) this.ui.title(rest.trim()); }; C.color = C.mode = C.chcp = C.prompt = C.assoc = async function(rest, io, ctx, name){ if(name === 'chcp') io.out('Active code page: 437\n'); };
C.ver = async function(rest, io){ io.out('\nMicrosoft Windows [Version 10.0.22631.3447]\n'); };
C.vol = async function(rest, io){ io.out(header()); };
C.hostname = async function(rest, io){ io.out('WINDOWS-PC\n'); };
C.whoami = async function(rest, io){ io.out('windows-pc\\user\n'); };
C.pause = async function(rest, io, ctx){ io.out('Press any key to continue . . . '); await io.ask(''); io.out('\n'); };
C.date = async function(rest, io){ const d = new Date(); const s = d.toLocaleDateString('en-US', {weekday: 'short'}) + ' ' + p2(d.getMonth() + 1) + '/' + p2(d.getDate()) + '/' + d.getFullYear(); if(/\/t/i.test(rest)) io.out(s + '\n'); else { io.out('The current date is: ' + s + '\nEnter the new date: (mm-dd-yy) '); await io.ask(''); } };
C.time = async function(rest, io){ const d = new Date(); if(/\/t/i.test(rest)) io.out(p2(d.getHours() % 12 || 12) + ':' + p2(d.getMinutes()) + ' ' + (d.getHours() < 12 ? 'AM' : 'PM') + '\n'); else { io.out('The current time is: ' + this.special('TIME') + '\nEnter the new time: '); await io.ask(''); } };
C.path = async function(rest, io){ const t = rest.trim(); if(!t) io.out('PATH=' + this.getv('PATH') + '\n'); else this.setv('PATH', t.replace(/^=/, '')); };
C.cd = C.chdir = async function(rest, io){ const a = A(rest.replace(/^\.\./, ' ..').replace(/^\\/, ' \\')); let t = a.args.join(' '); if(!t){ io.out(this.winCwd() + '\n'); return; }
  const p = this.P(t); if(!p){ io.err('The system cannot find the drive specified.\n'); return 1; } if(!this.fs.isDir(p)){ io.err(NOPATH); return 1; } if(/^[A-Za-z]:/.test(t) && !a.flags.has('d') && false) return; this.cwd = this.fs.canon(p); };
C.pushd = async function(rest, io){ (this.dirs = this.dirs || []).push(this.cwd); return C.cd.call(this, rest, io); }; C.popd = async function(rest, io){ if(this.dirs && this.dirs.length) this.cwd = this.dirs.pop(); };
C.md = C.mkdir = async function(rest, io){ const a = A(rest); if(!a.args.length){ io.err('The syntax of the command is incorrect.\n'); return 1; } let st = 0; for(const t of a.args){ const p = this.P(t); try { if(this.fs.exists(p)){ io.err('A subdirectory or file ' + t + ' already exists.\n'); st = 1; continue; } this.fs.mkdir(p, true); } catch(e){ io.err(NOPATH); st = 1; } } return st; };
C.rd = C.rmdir = async function(rest, io){ const a = A(rest); const s = a.flags.has('s'), q = a.flags.has('q'); let st = 0; for(const t of a.args){ const p = this.P(t); if(!this.fs.exists(p)){ io.err(NOFILE); st = 1; continue; } if(!this.fs.isDir(p)){ io.err('The directory name is invalid.\n'); st = 1; continue; } const nonEmpty = this.fs.list(p).length > 0; if(nonEmpty && !s){ io.err('The directory is not empty.\n'); st = 1; continue; } if(s && !q){ io.out(this.win(p) + ', Are you sure (Y/N)? '); const r = await io.ask(''); if(!r || r.trim()[0].toLowerCase() !== 'y') continue; } this.fs.rm(p, true); } return st; };
C.del = C.erase = async function(rest, io){ const a = A(rest); if(!a.args.length){ io.err('The syntax of the command is incorrect.\n'); return 1; } let st = 0;
  for(const t of a.args){ const p = this.P(t); let targets = []; if(/[*?]/.test(t)) targets = this.globFiles(p); else if(this.fs.isDir(p)){ targets = this.fs.list(p).map(k => p + '/' + k).filter(x => this.fs.isFile(x)); if(!a.flags.has('q')){ io.out(this.win(p) + '\\*, Are you sure (Y/N)? '); const r = await io.ask(''); if(!r || r.trim()[0].toLowerCase() !== 'y') continue; } } else if(this.fs.isFile(p)) targets = [p]; else { io.err('Could Not Find ' + this.win(p) + '\n'); st = 1; continue; }
    targets.filter(x => this.fs.isFile(x)).forEach(x => this.fs.rm(x)); } return st; };
C.copy = async function(rest, io){ const a = A(rest); if(a.args[0] && a.args[0].toLowerCase() === 'con' && a.args[1]){ let t = ''; for(;;){ const l = await io.ask(''); if(l === null || /^\x1a/.test(l)) break; t += l + '\r\n'; } this.fs.write(this.P(a.args[1]), t); io.out('        1 file(s) copied.\n'); return; }
  if(a.args.length < 1){ io.err('The syntax of the command is incorrect.\n'); return 1; } const srcs = a.args[0].split('+'); let dst = a.args[1] ? this.P(a.args[1]) : this.cwd; let count = 0;
  if(srcs.length > 1){ let t = ''; for(const s of srcs){ const p = this.P(s); if(!this.fs.isFile(p)){ io.err(NOFILE); return 1; } t += this.fs.read(p); } this.fs.write(dst, t); io.out('        1 file(s) copied.\n'); return; }
  const p = this.P(srcs[0]); const files = /[*?]/.test(srcs[0]) ? this.globFiles(p) : (this.fs.isFile(p) ? [p] : []); if(!files.length){ io.err(NOFILE + '        0 file(s) copied.\n'); return 1; }
  for(const f of files){ const target = this.fs.isDir(dst) ? dst + '/' + f.split('/').pop() : dst; if(target.toLowerCase() === f.toLowerCase()){ io.err('The file cannot be copied onto itself.\n        0 file(s) copied.\n'); return 1; } try { this.fs.copy(f, target); count++; } catch(e){ io.err(NOPATH); return 1; } } io.out('        ' + count + ' file(s) copied.\n'); };
C.xcopy = async function(rest, io){ const a = A(rest); const src = this.P(a.args[0] || ''), dst = this.P(a.args[1] || '.'); if(!this.fs.exists(src)){ io.err('File not found - ' + (a.args[0] || '') + '\n0 File(s) copied\n'); return 4; } let n = 0;
  if(this.fs.isFile(src)){ this.fs.copy(src, this.fs.isDir(dst) ? dst + '/' + src.split('/').pop() : dst); n = 1; } else { const walk = (s, d) => { this.fs.mkdir(d, true); for(const k of this.fs.list(s)){ const sp = s + '/' + k, dp = d + '/' + k; if(this.fs.isDir(sp)){ if(a.flags.has('s') || a.flags.has('e')) walk(sp, dp); } else { this.fs.copy(sp, dp); io.out(this.win(sp) + '\n'); n++; } } }; walk(src, dst); } io.out(n + ' File(s) copied\n'); };
C.move = async function(rest, io){ const a = A(rest); if(a.args.length < 2){ io.err('The syntax of the command is incorrect.\n'); return 1; } const s = this.P(a.args[0]); let d = this.P(a.args[1]); if(!this.fs.exists(s)){ io.err(NOFILE); return 1; } if(this.fs.isDir(d)) d = d + '/' + s.split('/').pop(); this.fs.move(s, d); io.out('        1 file(s) moved.\n'); };
C.ren = C.rename = async function(rest, io){ const a = A(rest); if(a.args.length < 2){ io.err('The syntax of the command is incorrect.\n'); return 1; } const s = this.P(a.args[0]); if(!this.fs.exists(s)){ io.err(NOFILE); return 1; } const parts = s.split('/'); parts.pop(); const d = parts.join('/') + '/' + a.args[1]; if(this.fs.exists(d)){ io.err('A duplicate file name exists, or the file\ncannot be found.\n'); return 1; } this.fs.move(s, d); };
C.type = async function(rest, io){ const a = A(rest); if(!a.args.length){ io.err('The syntax of the command is incorrect.\n'); return 1; } let st = 0; for(const t of a.args){ const p = this.P(t); if(this.fs.isFile(p)) io.out(this.fs.read(p).replace(/(?<!\r)\n/g, '\r\n').replace(/\r\n/g, '\n')); else if(this.fs.isDir(p)){ io.err('Access is denied.\n'); st = 1; } else { io.err('The system cannot find the file specified.\n'); st = 1; } } return st; };
C.more = async function(rest, io){ const a = A(rest); if(a.args.length){ return C.type.call(this, rest, io); } if(io.stdin){ io.out(io.stdin.buf.slice(io.stdin.pos)); io.stdin.pos = io.stdin.buf.length; } };
C.attrib = async function(rest, io){ const a = A(rest); for(const t of a.args){ const p = this.P(t); if(this.fs.isFile(p)) io.out('A            ' + this.win(p) + '\n'); else if(!this.fs.exists(p)){ io.err('File not found - ' + t + '\n'); return 1; } } };
C.dir = async function(rest, io){
  const a = A(rest.replace(/^\//, ' /')); const bare = a.flags.has('b'), rec = a.flags.has('s'), wide = a.flags.has('w'); const af = [...a.flags].find(f => f.startsWith('a:')) ; const onlyDirs = af === 'a:d' || a.flags.has('ad'), onlyFiles = af === 'a:-d';
  let spec = a.args[0] || '.'; let base = this.P(spec); if(!base){ io.err('The system cannot find the drive specified.\n'); return 1; }
  let dirPath = base, pat = null; if(/[*?]/.test(spec)){ const parts = this.fs.split(base); pat = parts.pop(); dirPath = '/' + parts.join('/'); } else if(this.fs.isFile(base)){ const parts = this.fs.split(base); pat = parts.pop(); dirPath = '/' + parts.join('/'); }
  if(!this.fs.isDir(dirPath)){ if(!bare) io.out(header() + '\n'); io.err(NOFILE); return 1; }
  let totalFiles = 0, totalBytes = 0, totalDirs = 0; const out = [];
  const one = (dp) => { const names = this.fs.list(dp).filter(k => !pat || wild(pat).test(k)); const dirs = names.filter(k => this.fs.isDir(dp + '/' + k)), files = names.filter(k => this.fs.isFile(dp + '/' + k)); const lines = []; let nf = 0, nb = 0, nd = 0;
    if(bare){ (onlyFiles ? [] : dirs).forEach(k => lines.push(rec ? this.win(dp + '/' + k) : k)); (onlyDirs ? [] : files).forEach(k => lines.push(rec ? this.win(dp + '/' + k) : k)); return {lines, nf: 0, nb: 0, nd: 0, empty: !lines.length}; }
    lines.push(' Directory of ' + this.win(dp), '');
    const isRoot = this.fs.split(dp).length <= 1; const dm = this.fs.get(dp).m;
    if(!pat && !isRoot && !onlyFiles){ lines.push(fmtDate(dm) + '    <DIR>          .', fmtDate(dm) + '    <DIR>          ..'); nd += 2; }
    if(wide){ const all = [...(onlyFiles ? [] : dirs.map(k => '[' + k + ']')), ...(onlyDirs ? [] : files)]; if(!pat && !isRoot) all.unshift('[.]', '[..]'); let row = ''; all.forEach((k, i) => { row += k.padEnd(18); if((i + 1) % 4 === 0){ lines.push(row.trimEnd()); row = ''; } }); if(row) lines.push(row.trimEnd()); }
    else { if(!onlyFiles) dirs.forEach(k => { lines.push(fmtDate(this.fs.get(dp + '/' + k).m) + '    <DIR>          ' + k); nd++; }); if(!onlyDirs) files.forEach(k => { const n = this.fs.get(dp + '/' + k), sz = new Blob([n.d]).size; lines.push(fmtDate(n.m) + commas(sz).padStart(18) + ' ' + k); nf++; nb += sz; }); }
    if(onlyFiles) nd = 0; else if(!pat && !isRoot){} nd = Math.max(0, nd); if(!pat && !isRoot && onlyFiles) nd = 0;
    lines.push(String(nf).padStart(16) + ' File(s) ' + commas(nb).padStart(14) + ' bytes'); return {lines, nf, nb, nd, dirs, empty: false}; };
  if(!bare) io.out(header() + '\n');
  const walk = dp => { const r = one(dp); totalFiles += r.nf; totalBytes += r.nb; totalDirs += r.nd; if(bare){ r.lines.forEach(l => io.out(l + '\n')); } else { r.lines.forEach(l => io.out(l + '\n')); if(!rec) io.out(String(r.nd).padStart(16) + ' Dir(s) ' + commas(36421988352).padStart(15) + ' bytes free\n'); else io.out('\n'); } if(rec) for(const k of this.fs.list(dp)) if(this.fs.isDir(dp + '/' + k)) walk(dp + '/' + k); };
  if(!bare && pat && !this.fs.list(dirPath).some(k => wild(pat).test(k))){ io.out(' Directory of ' + this.win(dirPath) + '\n\n'); io.err('File Not Found\n'); return 1; }
  walk(dirPath);
  if(rec && !bare){ io.out('     Total Files Listed:\n' + String(totalFiles).padStart(16) + ' File(s) ' + commas(totalBytes).padStart(14) + ' bytes\n' + String(totalDirs).padStart(16) + ' Dir(s) ' + commas(36421988352).padStart(15) + ' bytes free\n'); } };
C.tree = async function(rest, io){ const a = A(rest); const p = this.P(a.args[0] || '.'); if(!this.fs.isDir(p)){ io.err('Invalid path - ' + (a.args[0] || '') + '\nNo subfolders exist \n'); return 1; } const showFiles = a.flags.has('f'); io.out('Folder PATH listing\nVolume serial number is 4A5B-6C7D\n' + (p === this.cwd && !a.args[0] ? this.win(p) + '\n'.replace('', '') : this.win(p) + '\n').replace(/^([A-Z]):\\/, '$1:\\').replace(/(.*)/, '$1'));
  let any = false; const walk = (dp, pre) => { const names = this.fs.list(dp); const dirs = names.filter(k => this.fs.isDir(dp + '/' + k)), files = showFiles ? names.filter(k => this.fs.isFile(dp + '/' + k)) : []; const bar = showFiles && dirs.length ? '│   ' : '    ';
    if(showFiles) files.forEach(f => io.out(pre + (dirs.length ? '│   ' : '    ') + f + '\n')); if(showFiles && files.length && dirs.length) io.out(pre + '│\n');
    dirs.forEach((k, i) => { any = true; const last = i === dirs.length - 1; io.out(pre + (last ? '└───' : '├───') + k + '\n'); walk(dp + '/' + k, pre + (last ? '    ' : '│   ')); }); }; walk(p, ''); if(!any && !showFiles) io.out('No subfolders exist \n'); };
C.set = async function(rest, io, ctx){ let t = rest.replace(/^\s/, '');
  if(!t){ Object.keys(this.env).sort((x, y) => x.toLowerCase() < y.toLowerCase() ? -1 : 1).forEach(k => io.out(k + '=' + this.env[k] + '\n')); return; }
  let m;
  if((m = /^\/a\s+([\s\S]*)$/i.exec(t))){ let v = 0; try { const expr = m[1].replace(/^"|"$/g, ''); for(const part of expr.split(',')) v = arith(part, n => { const x = this.getv(n); return x === undefined ? 0 : x; }, (n, x) => this.setv(n, String(x))); } catch(e){ io.err('Missing operator.\n'); return 1; } if(!ctx.batch) io.out(v + '\n'); return 0; }
  if((m = /^\/p\s+("?)([^=]+)=([\s\S]*?)\1$/i.exec(t))){ io.out(m[3]); const line = await io.ask(''); if(line === null) return 1; this.setv(m[2].trim(), line); return 0; }
  if(t[0] === '"' && t.endsWith('"')) t = t.slice(1, -1);
  const i = t.indexOf('='); if(i < 0){ const k = Object.keys(this.env).filter(x => x.toLowerCase().startsWith(t.toLowerCase())).sort(); if(!k.length){ io.err('Environment variable ' + t + ' not defined\n'); return 1; } k.forEach(x => io.out(x + '=' + this.env[x] + '\n')); return 0; }
  const name = t.slice(0, i), val = t.slice(i + 1); if(!name){ io.err('The syntax of the command is incorrect.\n'); return 1; } this.setv(name, val === '' ? null : val); return 0; };
C.setlocal = async function(rest, io, ctx){ ctx.delayed = /enabledelayedexpansion/i.test(rest) || ctx.delayed; ctx.envBackup = ctx.envBackup || []; ctx.envBackup.push(JSON.stringify(this.env)); };
C.endlocal = async function(rest, io, ctx){ if(ctx.envBackup && ctx.envBackup.length){ this.env = JSON.parse(ctx.envBackup.pop()); this.envKeys = {}; Object.keys(this.env).forEach(k => this.envKeys[k.toUpperCase()] = k); } };
C.shift = async function(rest, io, ctx){ if(ctx.args) ctx.args.shift(); };
C.goto = async function(rest, io, ctx){ const l = rest.trim().replace(/^:/, '').toLowerCase().split(/\s/)[0]; if(!ctx.batch){ io.err('Goto is only available in batch files.\n'); return 1; } throw {sig: 'goto', label: l}; };
C.exit = async function(rest, io, ctx){ const a = A(rest); const n = parseInt(a.args[0], 10); if(a.flags.has('b')){ if(!isNaN(n)) this.last = n; throw {sig: 'exitb', n: this.last}; } throw {sig: 'exit', n: isNaN(n) ? this.last : n}; };
C.call = async function(rest, io, ctx){ const t = rest.trim(); if(t[0] === ':'){ if(!ctx.batch){ io.err('Call to labels is only available in batch files.\n'); return 1; } const parts = this.splitArgs0(t); const label = parts[0].slice(1).toLowerCase(); const pc = ctx.labels[label]; if(pc === undefined){ io.err('The system cannot find the batch label specified - ' + label + '\n'); return 1; } const sub = Object.assign({}, ctx, {args: parts.slice(1), script: ctx.script}); await this.runLines(sub, pc + 1, io); return; }
  const parts = this.splitArgs0(t); if(!parts.length) return; const text = this.expand(t, ctx).replace(/%%/g, '%'); const first = this.splitArgs0(text)[0].toLowerCase();
  if(CmdShell.cmds[first]) return this.execSimple(text, ctx, io); const prog = this.splitArgs0(text)[0].replace(/^"|"$/g, ''); const cands = /\.[A-Za-z0-9]+$/.test(prog) ? [prog] : [prog + '.bat', prog + '.cmd']; for(const c of cands){ const p = this.P(c); if(p && this.fs.isFile(p)) return this.runBatchFile(p, this.splitArgs0(text).slice(1), io, ctx, true); } return this.execSimple(text, ctx, io); };
C.start = async function(rest, io){ const a = A(rest); const f = a.args.filter(x => x !== '')[0]; if(f && this.ui.edit && this.fs.isFile(this.P(f))){ this.ui.edit(this.P(f)); return; } if(f && /^(notepad|code)/i.test(f)) return C.notepad.call(this, a.args.slice(1).join(' '), io); io.out('(start would open ' + (f || 'a new window') + ' in Windows)\n'); };
C.notepad = C.edit = C.code = async function(rest, io){ const a = A(rest); const f = a.args[0]; if(!f){ if(this.ui.edit) this.ui.edit(null); return; } if(this.ui.edit){ this.ui.edit(this.P(f)); io.out('Opening ' + f + ' in the Code editor. Save it, then return to the terminal.\n'); } };
C.find = async function(rest, io){ const a = A(rest); const pat = a.args[0]; if(pat === undefined){ io.err('FIND: Parameter format not correct\n'); return 2; } const ci = a.flags.has('i'), cnt = a.flags.has('c'), inv = a.flags.has('v'), num = a.flags.has('n'); const files = a.args.slice(1); const ins = [];
  if(files.length){ for(const f of files){ const p = this.P(f); if(!this.fs.isFile(p)){ io.err('File not found - ' + f.toUpperCase() + '\n'); continue; } ins.push({name: f.toUpperCase(), text: this.fs.read(p)}); } } else { const t = io.stdin ? io.stdin.buf.slice(io.stdin.pos) : ''; if(io.stdin) io.stdin.pos = io.stdin.buf.length; ins.push({name: null, text: t}); }
  let found = false; for(const f of ins){ if(f.name) io.out('\n---------- ' + f.name + '\n'); let c = 0; f.text.replace(/\r/g, '').split('\n').forEach((l, i, arr) => { if(i === arr.length - 1 && l === '') return; const m = ci ? l.toLowerCase().includes(pat.toLowerCase()) : l.includes(pat); if(m !== inv){ c++; found = true; if(!cnt) io.out((num ? '[' + (i + 1) + ']' : '') + l + '\n'); } }); if(cnt) io.out((f.name ? '' : '') + (f.name ? '' : '') + c + '\n'.replace('', '')); } return found ? 0 : 1; };
C.findstr = async function(rest, io){ const a = A(rest); let pats = []; const lit = a.toks.filter(t => /^\/c:/i.test(t)).map(t => t.slice(3).replace(/^"|"$/g, '')); let args = a.toks.filter(t => !/^\/[A-Za-z]/.test(t));
  if(lit.length) pats = lit; else { const first = args.shift(); if(first === undefined){ io.err('FINDSTR: Bad command line\n'); return 2; } pats = first.replace(/^"|"$/g, '').split(' ').filter(Boolean); }
  const ci = a.flags.has('i'), num = a.flags.has('n'), inv = a.flags.has('v'), rx = a.flags.has('r'), rec = a.flags.has('s'), listOnly = a.flags.has('m'); const res = pats.map(p => new RegExp(rx ? p : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ci ? 'i' : ''));
  const ins = []; const files = args.map(x => x.replace(/^"|"$/g, '')); if(files.length){ for(const f of files){ const p = this.P(f); if(rec){ const base = f.includes('*') ? this.fs.split(p).slice(0, -1) : null; const dp = '/' + (base ? base.join('/') : this.fs.split(this.cwd).join('/')); const re = wild(f.split('\\').pop()); this.fs.walk(dp, (pp, n) => { if(n.t === 'f' && re.test(pp.split('/').pop())) ins.push({name: this.win(pp), text: n.d}); }); } else if(/[*?]/.test(f)) this.globFiles(p).forEach(x => ins.push({name: x.split('/').pop(), text: this.fs.read(x)})); else if(this.fs.isFile(p)) ins.push({name: f, text: this.fs.read(p)}); else io.err('FINDSTR: Cannot open ' + f + '\n'); } } else { const t = io.stdin ? io.stdin.buf.slice(io.stdin.pos) : ''; ins.push({name: null, text: t}); }
  let found = false; for(const f of ins){ const L = f.text.replace(/\r/g, '').split('\n'); if(L[L.length - 1] === '') L.pop(); let any = false; L.forEach((l, i) => { const m = res.some(r => r.test(l)); if(m !== inv){ any = true; found = true; if(!listOnly) io.out((f.name && (ins.length > 1 || rec) ? f.name + ':' : '') + (num ? (i + 1) + ':' : '') + l + '\n'); } }); if(listOnly && any) io.out(f.name + '\n'); } return found ? 0 : 1; };
C.sort = async function(rest, io){ const a = A(rest); let t; if(a.args.length){ const p = this.P(a.args[0]); if(!this.fs.isFile(p)){ io.err('The system cannot find the file specified.\n'); return 1; } t = this.fs.read(p); } else { t = io.stdin ? io.stdin.buf.slice(io.stdin.pos) : ''; } const L = t.replace(/\r/g, '').split('\n'); if(L[L.length - 1] === '') L.pop(); L.sort((x, y) => x.toLowerCase() < y.toLowerCase() ? -1 : x.toLowerCase() > y.toLowerCase() ? 1 : 0); if(a.flags.has('r')) L.reverse(); io.out(L.map(l => l + '\n').join('')); };
C.fc = async function(rest, io){ const a = A(rest); if(a.args.length < 2){ io.err('FC: Insufficient number of file specifications\n'); return 1; } let x, y; try { x = this.fs.read(this.P(a.args[0])); y = this.fs.read(this.P(a.args[1])); } catch(e){ io.err('FC: cannot open file - No such file or folder\n'); return 2; } io.out('Comparing files ' + a.args[0] + ' and ' + a.args[1] + '\n'); if(x === y){ io.out('FC: no differences encountered\n'); return 0; } Git.diffOps(Git.lines(x), Git.lines(y)).forEach(o => { if(o[0] !== ' ') io.out((o[0] === '-' ? '< ' : '> ') + o[1] + '\n'); }); return 1; };
C.where = async function(rest, io){ const a = A(rest); let st = 1; for(const t of a.args){ const known = Object.keys(S.cmds); if(['cmd', 'find', 'findstr', 'sort', 'more', 'tree', 'attrib', 'xcopy', 'ping', 'ipconfig', 'tasklist', 'taskkill', 'whoami', 'hostname', 'notepad', 'powershell'].includes(t.toLowerCase().replace(/\.exe$/, ''))){ io.out('C:\\Windows\\System32\\' + t.toLowerCase().replace(/\.exe$/, '') + '.exe\n'); st = 0; } else if(t.toLowerCase() === 'git'){ io.out('C:\\Program Files\\Git\\cmd\\git.exe\n'); st = 0; } } if(st) io.err('INFO: Could not find files for the given pattern(s).\n'); return st; };
C.tasklist = async function(rest, io){ io.out('\nImage Name                     PID Session Name        Session#    Mem Usage\n========================= ======== ================ =========== ============\nSystem Idle Process              0 Services                   0          8 K\ncmd.exe                       4120 Console                    1      4,212 K\nexplorer.exe                  5532 Console                    1     82,640 K\n'); };
C.taskkill = async function(rest, io){ io.err('ERROR: The process was not found (the playground has no real processes).\n'); return 128; };
C.ipconfig = async function(rest, io){ io.out('\nWindows IP Configuration\n\nEthernet adapter Ethernet:\n\n   IPv4 Address. . . . . . . . . . . : 192.168.1.42\n   Subnet Mask . . . . . . . . . . . : 255.255.255.0\n   Default Gateway . . . . . . . . . : 192.168.1.1\n'); };
C.ping = C.nslookup = C.tracert = C.curl = C.netstat = async function(rest, io, ctx, name){ io.err(name + ': the playground has no network access (it runs entirely in your browser).\n'); return 1; };
C.systeminfo = async function(rest, io){ io.out('Host Name:                 WINDOWS-PC\nOS Name:                   Microsoft Windows 11 Home\nOS Version:                10.0.22631 N/A Build 22631\nSystem Type:               x64-based PC\nTotal Physical Memory:     16,263 MB\n'); };
C.shutdown = C.logoff = async function(rest, io, ctx, n){ io.out('(' + n + ' is only demonstrated in the playground)\n'); };
C.git = async function(rest, io){ const sh = this; const args = this.splitArgs(rest.trim()).map(x => x.replace(/^"|"$/g, '')); const cx = {fs: this.fs, cwd: this.cwd, home: this.home, out: io.out, err: io.err, res: p => sh.P(p), show: p => sh.win(p)}; return Git.run(args, cx); };
C.powershell = C.pwsh = async function(rest, io){ const m = /(?:-command|-c)\s+([\s\S]*)$/i.exec(rest) || null; const f = /-file\s+("[^"]*"|\S+)/i.exec(rest); if(this.ui.psExec){ if(m) return this.ui.psExec(m[1].trim().replace(/^"([\s\S]*)"$/, '$1'), io); if(f) return this.ui.psExec('& ' + f[1], io, /-executionpolicy\s+bypass/i.test(rest)); } io.out('(Use the PowerShell tab for an interactive PowerShell session.)\n'); };
C.cmd = async function(rest, io, ctx){ const m = /\/[ck]\s+([\s\S]*)$/i.exec(rest); if(m){ await this.runLine(m[1].replace(/^"([\s\S]*)"$/, '$1'), {batch: false, args: [], lines: [], labels: {}}, io); return; } io.out('(Nested cmd sessions are not supported; use: cmd /c "command")\n'); };
C.wsl = C.bash = async function(rest, io, ctx, name){ io.err("'" + name + "' is not recognized as an internal or external command,\noperable program or batch file.\n"); return 9009; };
C.help = async function(rest, io){ const t = rest.trim().toLowerCase(); if(t && HELP[t]){ io.out(HELP[t] + '\n'); return; } io.out('For more information on a specific command, type HELP command-name\nASSOC          Displays or modifies file extension associations.\nATTRIB         Displays or changes file attributes.\nCD             Displays the name of or changes the current directory.\nCLS            Clears the screen.\nCOPY           Copies one or more files to another location.\nDATE           Displays or sets the date.\nDEL            Deletes one or more files.\nDIR            Displays a list of files and subdirectories in a directory.\nECHO           Displays messages, or turns command echoing on or off.\nEXIT           Quits the CMD.EXE program (command interpreter).\nFC             Compares two files and displays the differences between them.\nFIND           Searches for a text string in a file or files.\nFINDSTR        Searches for strings in files.\nFOR            Runs a specified command for each item in a set.\nGOTO           Directs the command interpreter to a labeled line in a batch program.\nIF             Performs conditional processing in batch programs.\nMD             Creates a directory.\nMORE           Displays output one screen at a time.\nMOVE           Moves one or more files from one directory to another.\nPAUSE          Suspends processing of a batch file and displays a message.\nREN            Renames a file or files.\nRD             Removes a directory.\nSET            Displays, sets, or removes CMD.EXE environment variables.\nSORT           Sorts input.\nTREE           Graphically displays the directory structure of a drive or path.\nTYPE           Displays the contents of a text file.\nVER            Displays the Windows version.\n\n(git, notepad and code also work in this playground.)\n'); };
const HELP = {dir: 'Displays a list of files and subdirectories in a directory.\n\nDIR [path] [/B] [/S] [/W] [/A:D]\n\n  /B  Uses bare format (no heading information or summary).\n  /S  Displays files in specified directory and all subdirectories.\n  /W  Uses wide list format.\n  /A:D  Displays directories only.', echo: 'Displays messages, or turns command-echoing on or off.\n\n  ECHO [ON | OFF]\n  ECHO [message]\n\nType ECHO. to print an empty line.', set: 'Displays, sets, or removes cmd.exe environment variables.\n\nSET [variable=[string]]\nSET /A expression      arithmetic\nSET /P variable=prompt  read a line from the keyboard', copy: 'Copies one or more files to another location.\n\nCOPY source destination', del: 'Deletes one or more files.\n\nDEL [/Q] names', for: 'Runs a specified command for each file in a set of files.\n\nFOR %variable IN (set) DO command\nFOR /L %variable IN (start,step,end) DO command\nFOR /F "options" %variable IN (file) DO command', if: 'Performs conditional processing in batch programs.\n\nIF [NOT] ERRORLEVEL number command\nIF [NOT] string1==string2 command\nIF [NOT] EXIST filename command'};
S.HELP = HELP;
})();
/* PowerShell parser + evaluator core */
(function(){
'use strict';
const yieldNow = () => new Promise(r => setTimeout(r, 0));
class Incomplete extends Error {} class PSyntax extends Error {}
class SB { constructor(body, scope, text, params){ this.body = body; this.scope = scope; this.text = text; this.params = params; } }
class Hash { constructor(){ this.m = new Map(); } get(k){ const e = this.m.get(lk(k)); return e ? e[1] : undefined; } has(k){ return this.m.has(lk(k)); } set(k, v){ const q = lk(k); const e = this.m.get(q); if(e) e[1] = v; else this.m.set(q, [k, v]); } del(k){ return this.m.delete(lk(k)); } keys(){ return [...this.m.values()].map(e => e[0]); } vals(){ return [...this.m.values()].map(e => e[1]); } get size(){ return this.m.size; } }
const lk = k => typeof k === 'string' ? k.toLowerCase() : k;
class PSErr { constructor(msg, cat, id, target, cmd){ this.message = msg; this.cat = cat || 'NotSpecified'; this.id = id || 'RuntimeException'; this.target = target; this.cmd = cmd; this.pos = null; } }
class Scope { constructor(parent){ this.p = parent || null; this.v = new Map(); }
  find(n){ n = n.toLowerCase(); for(let s = this; s; s = s.p) if(s.v.has(n)) return s; return null; }
  get(n){ const s = this.find(n); return s ? s.v.get(n.toLowerCase()) : undefined; }
  set(n, v){ const s = this.find(n); (s || this).v.set(n.toLowerCase(), v); }
  setLocal(n, v){ this.v.set(n.toLowerCase(), v); } root(){ let s = this; while(s.p) s = s.p; return s; } }
const KW = new Set(['if', 'elseif', 'else', 'foreach', 'for', 'while', 'do', 'function', 'filter', 'return', 'break', 'continue', 'throw', 'try', 'catch', 'finally', 'switch', 'param', 'exit', 'in', 'until']);
const OPS = ['ceq', 'cne', 'ieq', 'ine', 'eq', 'ne', 'gt', 'ge', 'lt', 'le', 'cgt', 'cge', 'clt', 'cle', 'igt', 'ige', 'ilt', 'ile', 'like', 'notlike', 'clike', 'cnotlike', 'match', 'notmatch', 'cmatch', 'cnotmatch', 'contains', 'notcontains', 'in', 'notin', 'replace', 'creplace', 'ireplace', 'split', 'csplit', 'join', 'is', 'isnot', 'as', 'and', 'or', 'xor', 'not', 'band', 'bor', 'bxor', 'bnot', 'shl', 'shr', 'f'];
class Parser {
  constructor(src){ this.s = src; this.i = 0; this.nc = false; }
  eof(){ return this.i >= this.s.length; } ch(){ return this.s[this.i]; } rest(){ return this.s.slice(this.i); }
  fail(m, inc){ if(inc || this.eof()) throw new Incomplete(m); throw new PSyntax(m + ' at char ' + (this.i + 1)); }
  ws(){ for(;;){ const c = this.s[this.i]; if(c === ' ' || c === '\t'){ this.i++; } else if(c === '`' && (this.s[this.i + 1] === '\n' || this.s[this.i + 1] === '\r')){ this.i += 2; if(this.s[this.i - 1] === '\r' && this.s[this.i] === '\n') this.i++; } else if(c === '#'){ while(this.i < this.s.length && this.s[this.i] !== '\n') this.i++; } else if(c === '<' && this.s[this.i + 1] === '#'){ const e = this.s.indexOf('#>', this.i + 2); if(e < 0) this.fail('Missing #> in block comment', true); this.i = e + 2; } else break; } }
  wsnl(){ for(;;){ this.ws(); const c = this.s[this.i]; if(c === '\n' || c === '\r' || c === ';') this.i++; else break; } }
  lit(t){ this.ws(); if(this.s.startsWith(t, this.i)){ this.i += t.length; return true; } return false; }
  expect(t){ if(!this.lit(t)) this.fail("Missing '" + t + "'"); }
  word(){ const m = /^[A-Za-z]+/.exec(this.s.slice(this.i, this.i + 12)); return m ? m[0].toLowerCase() : ''; }
  // ---------- statements ----------
  program(){ const body = this.stmts(null); if(!this.eof()) this.fail('Unexpected token'); return {t: 'block', body}; }
  stmts(close){ const out = []; for(;;){ this.wsnl(); if(this.eof()) { if(close) this.fail("Missing closing '" + close + "'", true); break; } if(close && this.ch() === close) break; if(!close && (this.ch() === '}' || this.ch() === ')')) break; out.push(this.stmt()); this.ws(); const c = this.ch(); if(c !== undefined && c !== '\n' && c !== '\r' && c !== ';' && c !== close){ if(c === '}' || c === ')') { if(!close) break; this.fail("Unexpected token '" + c + "'"); } this.fail("Unexpected token '" + this.rest().split(/\s/)[0] + "' in expression or statement."); } } return out; }
  block(){ this.ws(); if(this.ch() !== '{') this.fail("Missing statement block"); const st = this.i; this.i++; const sv = this.nc; this.nc = false; const params = this.maybeParam(); const body = this.stmts('}'); this.i++; this.nc = sv; return {t: 'block', body, params, text: this.s.slice(st + 1, this.i - 1)}; }
  maybeParam(){ this.wsnl(); if(/^param\s*\(/i.test(this.rest())){ this.i += 5; this.ws(); return this.paramList(); } return null; }
  paramList(){ this.expect('('); const ps = []; for(;;){ this.wsnl(); if(this.ch() === ')'){ this.i++; break; } let type = null; while(this.ch() === '['){ const e = this.s.indexOf(']', this.i); const inner = this.s.slice(this.i + 1, e); if(!/^\s*(Parameter|ValidateSet|ValidateNotNull|ValidateRange|Alias|CmdletBinding|Validate)/i.test(inner)) type = inner.trim(); this.i = e + 1; if(/^\s*(Parameter|Validate)/i.test(inner)){ /* skip nested parens already included */ } this.ws(); }
      const m = /^\$(\w+)/.exec(this.rest()); if(!m) this.fail('Bad parameter list'); this.i += m[0].length; let def = null; this.ws(); if(this.ch() === '='){ this.i++; const sv = this.nc; this.nc = true; def = this.expr(); this.nc = sv; } ps.push({name: m[1], def, type}); this.wsnl(); if(this.ch() === ','){ this.i++; } } return ps; }
  cond(){ this.expect('('); const sv = this.nc; this.nc = false; const p = this.pipeline(); this.wsnl(); this.expect(')'); this.nc = sv; return p; }
  stmt(){ this.ws(); const start = this.i; const w = this.word(); const after = this.s[this.i + w.length];
    if(w && KW.has(w) && !/[\w-]/.test(after || ' ')){ const r = this.keyword(w, start); if(r) return r; }
    if(w === 'foreach' && /^foreach\s*\(/i.test(this.rest())) return this.keyword('foreach', start);
    const c = this.ch();
    if(c === '$' || c === '['){ const save = this.i; try { const target = this.postfix(); this.ws(); const m = /^(\+|-|\*|\/|%)?=(?!=)/.exec(this.rest()); if(m){ this.i += m[0].length; this.wsnl(); const rhs = this.stmtRhs(); return {t: 'assign', target, op: m[1] || '', rhs, pos: [start, this.i]}; } } catch(e){ if(!(e instanceof PSyntax) && !(e instanceof Incomplete)) throw e; } this.i = save; }
    return this.pipeline(); }
  stmtRhs(){ this.ws(); const w = this.word(); if(w === 'if' || w === 'foreach' || w === 'switch' || w === 'try') return this.stmt(); return this.pipeline(); }
  keyword(w, start){ const kw = w; this.i += w.length;
    switch(w){
      case 'if': { const clauses = []; let els = null; clauses.push({c: this.cond(), b: this.block()}); for(;;){ const save = this.i; this.wsnl(); const w2 = this.word(); if(w2 === 'elseif'){ this.i += 6; clauses.push({c: this.cond(), b: this.block()}); } else if(w2 === 'else'){ this.i += 4; els = this.block(); break; } else { this.i = save; break; } } return {t: 'if', clauses, els}; }
      case 'foreach': { this.expect('('); this.ws(); const m = /^\$(\w+)/.exec(this.rest()); if(!m) this.fail('Missing variable in foreach'); this.i += m[0].length; this.ws(); if(this.word() !== 'in') this.fail("Missing 'in'"); this.i += 2; const sv = this.nc; this.nc = false; const list = this.pipeline(); this.nc = sv; this.wsnl(); this.expect(')'); return {t: 'foreach', v: m[1], list, body: this.block()}; }
      case 'for': { this.expect('('); const sv = this.nc; this.nc = false; this.wsnl(); const init = this.ch() === ';' ? null : this.stmt(); this.wsnl(); const c = this.ch() === ';' ? null : this.pipeline(); this.wsnl(); if(this.ch() === ';') this.i++; this.wsnl(); const step = this.ch() === ')' ? null : this.stmt(); this.wsnl(); this.expect(')'); this.nc = sv; return {t: 'for', init, c, step, body: this.block()}; }
      case 'while': { const c = this.cond(); return {t: 'while', c, body: this.block()}; }
      case 'do': { const body = this.block(); this.wsnl(); const w2 = this.word(); if(w2 !== 'while' && w2 !== 'until') this.fail("Missing 'while' or 'until'"); this.i += w2.length; const c = this.cond(); return {t: 'do', body, c, until: w2 === 'until'}; }
      case 'function': case 'filter': { this.ws(); const m = /^[\w-:.]+/.exec(this.rest()); if(!m) this.fail('Missing function name'); this.i += m[0].length; this.ws(); let params = null; if(this.ch() === '(') params = this.paramList(); const body = this.block(); if(!params) params = body.params; return {t: 'func', name: m[0], params, body}; }
      case 'return': { const e = this.optExpr(); return {t: 'return', e}; }
      case 'throw': { const e = this.optExpr(); return {t: 'throw', e, pos: [start, this.i]}; }
      case 'exit': { const e = this.optExpr(); return {t: 'exit', e}; }
      case 'break': return {t: 'break'}; case 'continue': return {t: 'continue'};
      case 'try': { const body = this.block(); const catches = []; let fin = null; for(;;){ const save = this.i; this.wsnl(); const w2 = this.word(); if(w2 === 'catch'){ this.i += 5; this.ws(); const types = []; while(this.ch() === '['){ const e = this.s.indexOf(']', this.i); types.push(this.s.slice(this.i + 1, e)); this.i = e + 1; this.ws(); if(this.ch() === ','){ this.i++; this.ws(); } } catches.push({types, b: this.block()}); } else if(w2 === 'finally'){ this.i += 7; fin = this.block(); } else { this.i = save; break; } } if(!catches.length && !fin) this.fail('The Try statement is missing its Catch or Finally block.'); return {t: 'try', body, catches, fin}; }
      case 'switch': { this.ws(); const opts = {}; while(this.ch() === '-'){ const m = /^-(\w+)/.exec(this.rest()); opts[m[1].toLowerCase()] = true; this.i += m[0].length; this.ws(); } const subj = this.cond(); this.wsnl(); this.expect('{'); const cases = []; let def = null; for(;;){ this.wsnl(); if(this.ch() === '}'){ this.i++; break; } if(this.eof()) this.fail("Missing '}'", true); if(this.word() === 'default' && /^default\s*\{/i.test(this.rest())){ this.i += 7; def = this.block(); continue; } const sv = this.nc; this.nc = true; const test = this.primaryOnly(); this.nc = sv; cases.push({test, b: this.block()}); } return {t: 'switch', subj, opts, cases, def}; }
      case 'param': this.i = start; return null;
    } this.i = start; return null; }
  optExpr(){ this.ws(); const c = this.ch(); if(c === undefined || c === '\n' || c === '\r' || c === ';' || c === '}' || c === ')') return null; return this.pipeline(); }
  primaryOnly(){ this.ws(); return this.postfix(); }
  // ---------- pipelines ----------
  pipeline(){ const start = this.i; const els = []; for(;;){ els.push(this.element()); this.ws(); if(this.ch() === '|' && this.s[this.i + 1] !== '|'){ this.i++; this.wsnl2(); continue; } break; } return {t: 'pipe', els, pos: [start, this.i]}; }
  wsnl2(){ for(;;){ this.ws(); if(this.ch() === '\n' || this.ch() === '\r') this.i++; else break; } }
  isExprStart(){ const c = this.ch(), r = this.rest(); if(c === undefined) return false; if('$([@"\'{!+'.includes(c)) return true; if(/\d/.test(c)) return true; if(c === '.' && /^\.\d/.test(r)) return true; if(c === '-') return /^-(?:[0-9.$(]|not\b|bnot\b|split\b|join\b|-)/i.test(r) && !/^--?\w+\s*:?$/.test(r.split(/\s/)[0]) || /^-(?:not|bnot|split|join)\b/i.test(r); return false; }
  element(){ this.ws(); const start = this.i; let node; const c = this.ch(); if(c === undefined || c === '\n' || c === '\r' || c === ';' || c === '|') this.fail('An empty pipe element is not allowed.');
    if(c === '&' || (c === '.' && /^\.\s/.test(this.rest()))){ this.i++; this.ws(); const nameExpr = this.argValue(); node = {t: 'cmd', nameExpr, args: this.cmdArgs(), pos: [start, this.i], call: true}; }
    else if(this.isExprStart()){ const e = this.expr(); node = {t: 'expr', e, pos: [start, this.i]}; }
    else { const m = /^[^\s|;(){}'"`,<>]+/.exec(this.rest()); if(!m) this.fail("Unexpected token '" + this.ch() + "'"); this.i += m[0].length; const nameEnd = this.i; node = {t: 'cmd', name: m[0], args: this.cmdArgs(), pos: [start, this.i], nameEnd}; }
    node.redirs = node.redirs || []; this.ws(); return node; }
  cmdArgs(){ const args = []; const redirs = []; for(;;){ this.ws(); const c = this.ch(); if(c === undefined || c === '\n' || c === '\r' || c === ';' || c === '|' || c === '}' || c === ')') break;
      let m; if((m = /^(\d?>>?)(&1|\$null)?/.exec(this.rest())) && (m[0] === '>' || m[0] === '>>' || /^\d>/.test(m[0]) || m[2])){ this.i += m[0].length; if(m[2]){ redirs.push({op: m[1], to: m[2]}); continue; } this.ws(); redirs.push({op: m[1], to: this.argValue()}); continue; }
      if((m = /^-([A-Za-z_]\w*)(:)?/.exec(this.rest()))){ this.i += m[0].length; if(m[2]){ this.ws(); if(/[\s\n]/.test(this.ch() || ' ')) args.push({p: m[1]}); else args.push({p: m[1], v: this.argList()}); } else args.push({p: m[1]}); continue; }
      args.push({v: this.argList()}); }
    this.lastRedirs = redirs; const self = this; this._r = redirs; args.redirs = redirs; return args; }
  argList(){ const items = [this.argValue()]; for(;;){ const save = this.i; this.ws(); if(this.ch() === ','){ this.i++; this.wsnl2(); items.push(this.argValue()); } else { this.i = save; break; } } return items.length === 1 ? items[0] : {t: 'arr', items}; }
  argValue(){ this.ws(); const c = this.ch(); if(c === undefined) this.fail('Missing argument');
    if('$("\'@{['.includes(c)){ const sv = this.nc; let e; if(c === '$' || c === '(' || c === '@' || c === '[') { this.nc = true; e = this.postfix(); this.nc = sv; } else e = this.primary(); const n = this.ch(); if(n !== undefined && !/[\s|;,)}\n\r]/.test(n) && c === '$'){ const m = /^[^\s|;,)}]+/.exec(this.rest()); if(m){ this.i += m[0].length; return {t: 'cat', parts: [e, {t: 'str', v: m[0]}]}; } } return e; }
    const m = /^[^\s|;,(){}'"`]+/.exec(this.rest()); if(!m){ this.i++; return {t: 'str', v: c}; } this.i += m[0].length; let w = m[0]; if(/^-?\d+(\.\d+)?$/.test(w)) return {t: 'num', v: parseFloat(w)}; if(w.includes('$')) return this.expandStr(w, false); return {t: 'str', v: w}; }
  // ---------- expressions ----------
  expr(){ return this.orx(); }
  orx(){ let l = this.cmp(); for(;;){ this.ws(); const m = /^-(and|or|xor)\b/i.exec(this.rest()); if(!m) break; this.i += m[0].length; this.wsnl2(); l = {t: 'bin', op: m[1].toLowerCase(), l, r: this.cmp()}; } return l; }
  cmp(){ let l = this.add(); for(;;){ this.ws(); const m = /^-(c|i)?(eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|replace|split|join|is|isnot|as|band|bor|bxor|shl|shr)\b/i.exec(this.rest()); if(!m) break; this.i += m[0].length; this.wsnl2(); const op = m[2].toLowerCase(), cs = (m[1] || '').toLowerCase() === 'c'; l = {t: 'bin', op, cs, l, r: (op === 'is' || op === 'isnot' || op === 'as') ? this.typeOrExpr() : this.add()}; } return l; }
  typeOrExpr(){ this.ws(); if(this.ch() === '['){ const e = this.s.indexOf(']', this.i); const t = this.s.slice(this.i + 1, e); this.i = e + 1; return {t: 'str', v: t}; } return this.add(); }
  add(){ let l = this.mul(); for(;;){ this.ws(); const c = this.ch(); if((c === '+' || c === '-') && this.s[this.i + 1] !== '=' && !(c === '-' && /[A-Za-z]/.test(this.s[this.i + 1] || '')) && !(this.s[this.i + 1] === c)){ this.i++; this.wsnl2(); l = {t: 'bin', op: c, l, r: this.mul()}; } else break; } return l; }
  mul(){ let l = this.fmt(); for(;;){ this.ws(); const c = this.ch(); if((c === '*' || c === '/' || c === '%') && this.s[this.i + 1] !== '='){ this.i++; this.wsnl2(); l = {t: 'bin', op: c, l, r: this.fmt()}; } else break; } return l; }
  fmt(){ let l = this.range(); for(;;){ this.ws(); const m = /^-f\b/i.exec(this.rest()); if(!m) break; this.i += 2; this.wsnl2(); l = {t: 'bin', op: 'f', l, r: this.range()}; } return l; }
  range(){ let l = this.unary(); for(;;){ this.ws(); if(this.s.startsWith('..', this.i)){ this.i += 2; l = {t: 'bin', op: '..', l, r: this.unary()}; } else break; } return l; }
  unary(){ this.ws(); const r = this.rest(); let m;
    if((m = /^(-not\b|!)\s*/i.exec(r))){ this.i += m[0].length; return {t: 'un', op: 'not', e: this.unary()}; }
    if((m = /^-bnot\b\s*/i.exec(r))){ this.i += m[0].length; return {t: 'un', op: 'bnot', e: this.unary()}; }
    if((m = /^-(split|join)\b\s*/i.exec(r))){ this.i += m[0].length; return {t: 'un', op: m[1].toLowerCase(), e: this.unary()}; }
    if((m = /^(\+\+|--)\s*/.exec(r))){ this.i += m[0].length; return {t: 'incr', pre: true, d: m[1] === '++' ? 1 : -1, target: this.postfix()}; }
    if(r[0] === '-' && !/^-\s*$/.test(r.slice(0, 2))){ this.i++; return {t: 'un', op: 'neg', e: this.unary()}; }
    if(r[0] === '+'){ this.i++; return {t: 'un', op: 'pos', e: this.unary()}; }
    return this.comma(); }
  comma(){ const first = this.postfix(); if(this.nc) return first; const save = this.i; this.ws(); if(this.ch() !== ',') { this.i = save; return first; } const items = [first]; while(this.ch() === ','){ this.i++; this.wsnl2(); items.push(this.postfix()); this.ws(); } return {t: 'arr', items}; }
  postfix(){ let e = this.primary(); for(;;){ const c = this.ch();
      if(c === '.' && this.s[this.i + 1] !== '.'){ const r = this.s.slice(this.i + 1); let m; if((m = /^([A-Za-z_]\w*)/.exec(r))){ this.i += 1 + m[0].length; if(this.ch() === '('){ e = {t: 'call', obj: e, name: m[1], args: this.callArgs()}; } else e = {t: 'mem', obj: e, name: {t: 'str', v: m[1]}}; continue; } if(r[0] === '$'){ this.i++; const v = this.primary(); e = {t: 'mem', obj: e, name: v}; continue; } if(r[0] === '"' || r[0] === "'"){ this.i++; const v = this.primary(); e = {t: 'mem', obj: e, name: v}; continue; } if(r[0] === '('){ this.i++; const v = this.paren(); e = {t: 'mem', obj: e, name: v}; continue; } break; }
      if(c === ':' && this.s[this.i + 1] === ':'){ this.i += 2; const m = /^[A-Za-z_]\w*/.exec(this.rest()); if(!m) this.fail('Missing static member name'); this.i += m[0].length; if(this.ch() === '(') e = {t: 'scall', type: e, name: m[0], args: this.callArgs()}; else e = {t: 'smem', type: e, name: m[0]}; continue; }
      if(c === '['){ this.i++; const sv = this.nc; this.nc = false; this.ws(); const idx = this.expr(); this.ws(); if(this.eof()) this.fail("Missing ']'", true); this.expect(']'); this.nc = sv; e = {t: 'idx', obj: e, idx}; continue; }
      if((c === '+' && this.s[this.i + 1] === '+') || (c === '-' && this.s[this.i + 1] === '-')){ if(e.t === 'var' || e.t === 'mem' || e.t === 'idx'){ this.i += 2; e = {t: 'incr', pre: false, d: c === '+' ? 1 : -1, target: e}; continue; } }
      break; } return e; }
  callArgs(){ this.expect('('); const sv = this.nc; this.nc = true; const args = []; for(;;){ this.wsnl(); if(this.ch() === ')'){ this.i++; break; } if(this.eof()) this.fail("Missing ')'", true); args.push(this.expr()); this.wsnl(); if(this.ch() === ',') this.i++; } this.nc = sv; return args; }
  paren(){ const sv = this.nc; this.nc = false; const stmts = this.stmts(')'); this.i++; this.nc = sv; return {t: 'sub', body: stmts}; }
  primary(){ this.ws(); const c = this.ch(); const r = this.rest(); let m;
    if(c === undefined) this.fail('Unexpected end of input', true);
    if((m = /^0x[0-9a-f]+/i.exec(r))){ this.i += m[0].length; return {t: 'num', v: parseInt(m[0], 16)}; }
    if((m = /^(\d+(?:\.(?!\.)\d*)?|\.\d+)(?:e[+-]?\d+)?(kb|mb|gb|tb)?/i.exec(r))){ this.i += m[0].length; let v = parseFloat(m[0]); const u = (m[2] || '').toLowerCase(); if(u) v *= {kb: 1024, mb: 1048576, gb: 1073741824, tb: 1099511627776}[u]; return {t: 'num', v}; }
    if(c === "'"){ let j = this.i + 1, out = ''; for(;;){ if(j >= this.s.length) this.fail('The string is missing the terminator: \'.', true); if(this.s[j] === "'"){ if(this.s[j + 1] === "'"){ out += "'"; j += 2; continue; } break; } out += this.s[j++]; } this.i = j + 1; return {t: 'str', v: out}; }
    if(c === '"'){ let j = this.i + 1; let raw = ''; for(;;){ if(j >= this.s.length) this.fail('The string is missing the terminator: ".', true); const d = this.s[j]; if(d === '`'){ raw += d + (this.s[j + 1] || ''); j += 2; continue; } if(d === '"'){ if(this.s[j + 1] === '"'){ raw += '""'; j += 2; continue; } break; } if(d === '$' && this.s[j + 1] === '('){ const e = skipParen(this.s, j + 1); if(e < 0) this.fail("Missing ')'", true); raw += this.s.slice(j, e + 1); j = e + 1; continue; } raw += d; j++; } this.i = j + 1; return this.expandStr(raw, true); }
    if(r.startsWith('@"') || r.startsWith("@'")){ const q = r[1]; const nl = r.indexOf('\n'); if(nl < 0) this.fail('Unterminated here-string', true); const re = new RegExp('\\r?\\n' + q + '@', 'g'); re.lastIndex = nl; const em = re.exec(r); if(!em) this.fail('The here-string is missing its terminator', true); const text = r.slice(nl + 1, em.index); this.i += em.index + em[0].length; return q === '"' ? this.expandStr(text, true) : {t: 'str', v: text}; }
    if(r.startsWith('@(')){ this.i += 2; const sv = this.nc; this.nc = false; const body = this.stmts(')'); this.i++; this.nc = sv; return {t: 'arrsub', body}; }
    if(r.startsWith('@{')){ this.i += 2; const sv = this.nc; this.nc = false; const pairs = []; for(;;){ this.wsnl(); if(this.ch() === '}'){ this.i++; break; } if(this.eof()) this.fail("Missing '}'", true); let key; if(this.ch() === '"' || this.ch() === "'") key = this.primary(); else { const km = /^[^\s=]+/.exec(this.rest()); if(!km) this.fail('Missing = in hash literal'); this.i += km[0].length; key = {t: 'str', v: km[0]}; } this.ws(); this.expect('='); this.wsnl(); const val = this.stmtRhs(); pairs.push([key, val]); } this.nc = sv; return {t: 'hash', pairs}; }
    if(r.startsWith('$(')){ this.i += 2; const sv = this.nc; this.nc = false; const body = this.stmts(')'); this.i++; this.nc = sv; return {t: 'sub', body, arr: true}; }
    if(c === '('){ this.i++; return this.paren(); }
    if(c === '{'){ return {t: 'sb', blk: this.block()}; }
    if(c === '$'){ if((m = /^\$\{([^}]*)\}/.exec(r))){ this.i += m[0].length; return {t: 'var', name: m[1]}; } m = /^\$(?:(env|global|script|local|private|variable|function):)?([A-Za-z_]\w*|\?|\$|\^)/i.exec(r); if(m){ this.i += m[0].length; return {t: 'var', name: m[2], scope: m[1] ? m[1].toLowerCase() : null}; } this.fail("Variable reference is not valid. '$' was not followed by a valid variable name character."); }
    if(c === '['){ const e = matchBracket(this.s, this.i); if(e < 0) this.fail("Missing ']'", true); const type = this.s.slice(this.i + 1, e); if(!/^[\w.,\[\] `]+$/.test(type)) this.fail('Unexpected token'); this.i = e + 1; this.ws0(); if(this.s.startsWith('::', this.i)) return {t: 'type', name: type.trim()}; const save = this.i; this.ws(); if(this.s.startsWith('::', this.i)) return {t: 'type', name: type.trim()}; this.i = save; const sv = this.nc; this.nc = true; const operand = this.unaryCast(); this.nc = sv; return {t: 'cast', type: type.trim(), e: operand}; }
    this.fail("Unexpected token '" + r.split(/\s/)[0] + "' in expression or statement."); }
  ws0(){ }
  unaryCast(){ this.ws(); const r = this.rest(); if(/^-(not|bnot|split|join)\b/i.test(r) || r[0] === '!' || r[0] === '-' || r[0] === '+') return this.unary(); return this.postfix(); }
  expandStr(raw, dq){ const parts = []; let cur = ''; let i = 0; const flush = () => { if(cur){ parts.push({t: 'str', v: cur}); cur = ''; } };
    while(i < raw.length){ const c = raw[i];
      if(dq && c === '`'){ const n = raw[i + 1]; const map = {n: '\n', t: '\t', r: '\r', '0': '\0', a: '\x07', b: '\b', f: '\f', v: '\v', '`': '`', '"': '"', "'": "'", '$': '$'}; cur += map[n] !== undefined ? map[n] : (n || ''); i += 2; continue; }
      if(dq && c === '"' && raw[i + 1] === '"'){ cur += '"'; i += 2; continue; }
      if(c === '$'){ if(raw[i + 1] === '('){ const e = skipParen(raw, i + 1); const sub = new Parser(raw.slice(i + 2, e)); flush(); parts.push({t: 'sub', body: sub.stmts(null), arr: true}); i = e + 1; continue; }
        let m = /^\$\{([^}]*)\}/.exec(raw.slice(i)); if(m){ flush(); parts.push({t: 'var', name: m[1]}); i += m[0].length; continue; }
        m = /^\$(?:(env|global|script|local):)?([A-Za-z_]\w*|\?|\$|\^)((?:\.[A-Za-z_]\w*)*)/i.exec(raw.slice(i)); if(m){ flush(); let node = {t: 'var', name: m[2], scope: m[1] ? m[1].toLowerCase() : null}; if(m[3]) m[3].slice(1).split('.').forEach(n => node = {t: 'mem', obj: node, name: {t: 'str', v: n}}); parts.push(node); i += m[0].length; continue; } }
      cur += c; i++; }
    flush(); if(!parts.length) return {t: 'str', v: ''}; if(parts.length === 1 && parts[0].t === 'str') return parts[0]; return {t: 'exp', parts}; }
}
function skipParen(s, i){ let d = 0, q = null; for(let j = i; j < s.length; j++){ const c = s[j]; if(q){ if(c === '`' && q === '"') { j++; continue; } if(c === q) q = null; continue; } if(c === '"' || c === "'") q = c; else if(c === '(') d++; else if(c === ')'){ d--; if(!d) return j; } } return -1; }
function matchBracket(s, i){ let d = 0; for(let j = i; j < s.length; j++){ if(s[j] === '[') d++; else if(s[j] === ']'){ d--; if(!d) return j; } else if(s[j] === '\n') return -1; } return -1; }
window.PSCore = {Parser, Incomplete, PSyntax, SB, Hash, PSErr, Scope, KW, yieldNow, lk};
})();
/* PowerShell evaluator */
(function(){
'use strict';
const {Parser, Incomplete, PSyntax, SB, Hash, PSErr, Scope, yieldNow, lk} = PSCore;
const p2 = n => String(n).padStart(2, '0');
class PObj { constructor(o, type, str){ this.o = o || {}; this.type = type || 'custom'; this.str = str || null; this.methods = null; } keys(){ return Object.keys(this.o); } }
class Fmt { constructor(text){ this.text = text; } }
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MONS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function netDate(d, f){
  if(f.length === 1){ switch(f){ case 'd': return (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear(); case 'D': return netDate(d, 'dddd, MMMM d, yyyy'); case 't': return netDate(d, 'h:mm tt'); case 'T': return netDate(d, 'h:mm:ss tt'); case 'g': return netDate(d, 'd') + ' ' + netDate(d, 't'); case 'G': return netDate(d, 'd') + ' ' + netDate(d, 'T'); case 'f': return netDate(d, 'D') + ' ' + netDate(d, 't'); case 'F': return netDate(d, 'D') + ' ' + netDate(d, 'T'); case 's': return netDate(d, "yyyy-MM-dd'T'HH:mm:ss"); case 'o': case 'O': return netDate(d, "yyyy-MM-dd'T'HH:mm:ss.fffffff"); case 'u': return netDate(d, 'yyyy-MM-dd HH:mm:ss') + 'Z'; case 'M': case 'm': return MONS[d.getMonth()] + ' ' + d.getDate(); case 'Y': case 'y': return MONS[d.getMonth()] + ' ' + d.getFullYear(); } }
  return f.replace(/'([^']*)'|yyyy|yy|MMMM|MMM|MM|M|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|fffffff|fff|ff|f|tt|t/g, (m, q) => { if(q !== undefined) return q; switch(m){ case 'yyyy': return String(d.getFullYear()).padStart(4, '0'); case 'yy': return p2(d.getFullYear() % 100); case 'MMMM': return MONS[d.getMonth()]; case 'MMM': return MONS[d.getMonth()].slice(0, 3); case 'MM': return p2(d.getMonth() + 1); case 'M': return String(d.getMonth() + 1); case 'dddd': return DAYS[d.getDay()]; case 'ddd': return DAYS[d.getDay()].slice(0, 3); case 'dd': return p2(d.getDate()); case 'd': return String(d.getDate()); case 'HH': return p2(d.getHours()); case 'H': return String(d.getHours()); case 'hh': return p2(d.getHours() % 12 || 12); case 'h': return String(d.getHours() % 12 || 12); case 'mm': return p2(d.getMinutes()); case 'm': return String(d.getMinutes()); case 'ss': return p2(d.getSeconds()); case 's': return String(d.getSeconds()); case 'fffffff': return String(d.getMilliseconds()).padStart(3, '0') + '0000'; case 'fff': return String(d.getMilliseconds()).padStart(3, '0'); case 'ff': return String(d.getMilliseconds()).padStart(3, '0').slice(0, 2); case 'f': return String(d.getMilliseconds()).padStart(3, '0')[0]; case 'tt': return d.getHours() < 12 ? 'AM' : 'PM'; case 't': return d.getHours() < 12 ? 'A' : 'P'; } return m; }); }
const grp = s => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function netNum(v, f){ const m = /^([A-Za-z])(\d*)$/.exec(f); if(m){ const c = m[1].toUpperCase(), n = m[2] === '' ? null : +m[2]; switch(c){ case 'N': { const s = Math.abs(v).toFixed(n === null ? 2 : n).split('.'); return (v < 0 ? '-' : '') + grp(s[0]) + (s[1] ? '.' + s[1] : ''); } case 'F': return v.toFixed(n === null ? 2 : n); case 'D': return (v < 0 ? '-' : '') + String(Math.abs(Math.trunc(v))).padStart(n || 0, '0'); case 'P': return (v * 100).toFixed(n === null ? 2 : n) + ' %'; case 'C': return (v < 0 ? '-' : '') + '$' + grp(Math.abs(v).toFixed(n === null ? 2 : n)); case 'X': return Math.trunc(v).toString(16)[m[1] === 'x' ? 'toString' : 'toString'](); case 'E': return v.toExponential(n === null ? 6 : n).toUpperCase(); case 'G': return String(v); } }
  if(/^[#0,.%]+$/.test(f)){ const pct = f.includes('%'); if(pct) v *= 100; const dec = (f.split('.')[1] || '').replace(/%/g, ''); const minDec = (dec.match(/0/g) || []).length, maxDec = dec.length; let s = Math.abs(v).toFixed(maxDec); if(maxDec > minDec){ s = s.replace(new RegExp('0{1,' + (maxDec - minDec) + '}$'), '').replace(/\.$/, ''); } let [ip, fp] = s.split('.'); const intPat = f.split('.')[0].replace(/[^#0,]/g, ''); const minInt = (intPat.match(/0/g) || []).length; ip = ip.padStart(minInt, '0'); if(intPat.includes(',')) ip = grp(ip); if(minInt === 0 && ip === '0') ip = ''; return (v < 0 ? '-' : '') + ip + (fp ? '.' + fp : '') + (pct ? '%' : ''); }
  return String(v); }
function netFormat(ps, fmt, args){ return fmt.replace(/\{\{|\}\}|\{(\d+)(?:,(-?\d+))?(?::([^}]*))?\}/g, (m, i, al, spec) => { if(m === '{{') return '{'; if(m === '}}') return '}'; let v = args[+i]; if(v === undefined) throw new PSErr('Index (zero based) must be greater than or equal to zero and less than the size of the argument list.', 'InvalidOperation', 'FormatError'); let s; if(spec !== undefined && typeof v === 'number') s = netNum(v, spec); else if(spec !== undefined && v instanceof Date) s = netDate(v, spec); else s = ps.toStr(v); if(al){ const w = Math.abs(+al); s = +al < 0 ? s.padEnd(w) : s.padStart(w); } return s; }); }
function banker(x){ const f = Math.floor(x), d = x - f; if(d === 0.5) return f % 2 === 0 ? f : f + 1; return Math.round(x); }
const wildRe = (p, cs) => new RegExp('^' + p.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\[([^\]]*)\]/g, '[$1]').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', cs ? '' : 'i');
class PsShell {
  constructor(fs, ui){ this.fs = fs; this.ui = ui || {}; this.kind = 'ps'; this.home = '/C:/Users/user'; this.cwd = this.home; this.last = 0; this.hist = []; this.ctl = {abort: false, steps: 0}; this.policy = 'Restricted'; this.funcs = new Map(); this.aliases = new Map(); this.errors = []; this.dirs = []; this.gs = new Scope(); this.io = null; this.src = ''; this.cur = null; this.errPref = 'continue'; this.ok = true; this.initVars(); }
  initVars(){ const g = this.gs; this.env = {USERNAME: 'user', USERPROFILE: 'C:\\Users\\user', HOMEPATH: '\\Users\\user', HOMEDRIVE: 'C:', COMPUTERNAME: 'WINDOWS-PC', OS: 'Windows_NT', SystemRoot: 'C:\\Windows', windir: 'C:\\Windows', TEMP: 'C:\\Users\\user\\AppData\\Local\\Temp', TMP: 'C:\\Users\\user\\AppData\\Local\\Temp', Path: 'C:\\Windows\\system32;C:\\Windows;C:\\Program Files\\Git\\cmd', PATHEXT: '.COM;.EXE;.BAT;.CMD;.VBS;.JS;.PS1', PROCESSOR_ARCHITECTURE: 'AMD64', NUMBER_OF_PROCESSORS: '8'};
    g.setLocal('true', true); g.setLocal('false', false); g.setLocal('null', null); g.setLocal('home', 'C:\\Users\\user'); g.setLocal('pid', 4242); g.setLocal('host', new PObj({Name: 'ConsoleHost', Version: '5.1.22621.2506'}, 'host')); g.setLocal('erroractionpreference', 'Continue'); g.setLocal('lastexitcode', 0); g.setLocal('?', true); g.setLocal('args', []);
    const v = new Hash(); v.set('PSVersion', '5.1.22621.2506'); v.set('PSEdition', 'Desktop'); v.set('Platform', 'Win32NT'); v.set('OS', 'Microsoft Windows 10.0.22631'); g.setLocal('psversiontable', v); }
  win(p){ return p.replace(/^\//, '').replace(/\//g, '\\') || '\\'; }
  winCwd(){ return this.win(this.cwd); }
  P(p){ p = String(p).replace(/^"|"$/g, '').replace(/\\/g, '/'); if(p === '~' || p.startsWith('~/')) p = this.home + p.slice(1); let m = /^([A-Za-z]):(.*)$/.exec(p); if(m){ const d = m[1].toUpperCase() + ':'; if(d !== 'C:') return null; p = m[2].startsWith('/') ? '/C:' + m[2] : (this.cwd + '/' + m[2]); return this.fs.resolve('/', p); } if(p.startsWith('/')) return this.fs.resolve('/', '/C:' + p); return this.fs.resolve(this.cwd, p); }
  async tick(){ if(this.ctl.abort){ this.ctl.abort = false; throw {sig: 'abort'}; } if(++this.ctl.steps % 1500 === 0) await yieldNow(); }
  // ---------- conversions ----------
  truthy(v){ if(v === null || v === undefined) return false; if(Array.isArray(v)) return v.length === 0 ? false : (v.length === 1 ? this.truthy(v[0]) : true); if(typeof v === 'string') return v.length > 0; if(typeof v === 'number') return v !== 0; return !!v; }
  toNum(v){ if(typeof v === 'number') return v; if(v === null || v === undefined || v === '') return 0; if(typeof v === 'boolean') return v ? 1 : 0; if(typeof v === 'string'){ const t = v.trim(); if(/^0x[0-9a-f]+$/i.test(t)) return parseInt(t, 16); if(/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return parseFloat(t); throw new PSErr("Cannot convert value \"" + v + "\" to type \"System.Int32\". Error: \"Input string was not in a correct format.\"", 'InvalidArgument', 'InvalidCastFromStringToInteger'); } if(Array.isArray(v) && v.length === 1) return this.toNum(v[0]); if(v instanceof Date) return v.getTime(); throw new PSErr('Cannot convert value to a number.', 'InvalidArgument', 'InvalidCast'); }
  toStr(v){ if(v === null || v === undefined) return ''; if(typeof v === 'string') return v; if(typeof v === 'boolean') return v ? 'True' : 'False'; if(typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toPrecision(15)); if(Array.isArray(v)) return v.map(x => this.toStr(x)).join(' '); if(v instanceof Date) return netDate(v, 'MM/dd/yyyy HH:mm:ss'); if(v instanceof Hash) return 'System.Collections.Hashtable'; if(v instanceof SB) return v.text; if(v instanceof RegExp) return v.source; if(v instanceof PObj){ if(v.str) return typeof v.str === 'function' ? v.str(v) : v.str; if(v.type === 'file' || v.type === 'dir') return v.o.FullName; if(v.type === 'path') return v.o.Path; return '@{' + v.keys().map(k => k + '=' + this.toStr(v.o[k])).join('; ') + '}'; } if(v instanceof Fmt) return v.text; return String(v); }
  items(v){ if(v === null || v === undefined) return []; return Array.isArray(v) ? v : [v]; }
  getProp(o, name){ if(o === null || o === undefined) return undefined; name = String(name); const ln = name.toLowerCase();
    if(o instanceof PObj){ for(const k of Object.keys(o.o)) if(k.toLowerCase() === ln) return o.o[k]; if(o.type === 'match' && ln === 'value') return o.o.Line; return undefined; }
    if(o instanceof Hash){ if(o.has(name)) return o.get(name); if(ln === 'count') return o.size; if(ln === 'keys') return o.keys(); if(ln === 'values') return o.vals(); if(ln === 'isreadonly') return false; return undefined; }
    if(Array.isArray(o)){ if(ln === 'count' || ln === 'length') return o.length; if(ln === 'rank') return 1; const r = []; for(const x of o){ const v = this.getProp(x, name); if(v !== undefined) r.push(v); } return r.length ? r : undefined; }
    if(typeof o === 'string'){ if(ln === 'length') return o.length; if(ln === 'chars') return [...o]; return undefined; }
    if(typeof o === 'number' || typeof o === 'boolean') return undefined;
    if(o instanceof Date){ switch(ln){ case 'year': return o.getFullYear(); case 'month': return o.getMonth() + 1; case 'day': return o.getDate(); case 'hour': return o.getHours(); case 'minute': return o.getMinutes(); case 'second': return o.getSeconds(); case 'millisecond': return o.getMilliseconds(); case 'dayofweek': return DAYS[o.getDay()]; case 'dayofyear': return Math.floor((o - new Date(o.getFullYear(), 0, 0)) / 864e5); case 'date': return new Date(o.getFullYear(), o.getMonth(), o.getDate()); case 'ticks': return o.getTime() * 1e4 + 621355968000000000; case 'timeofday': return this.mkSpan(o.getHours() * 36e5 + o.getMinutes() * 6e4 + o.getSeconds() * 1e3); } return undefined; }
    if(o instanceof SB){ if(ln === 'ast') return undefined; } return undefined; }
  setProp(o, name, v){ const ln = String(name).toLowerCase(); if(o instanceof Hash){ o.set(name, v); return; } if(o instanceof PObj){ for(const k of Object.keys(o.o)) if(k.toLowerCase() === ln){ o.o[k] = v; return; } if(o.type === 'custom'){ throw new PSErr("The property '" + name + "' cannot be found on this object. Verify that the property exists and can be set.", 'InvalidOperation', 'PropertyAssignmentException'); } o.o[name] = v; return; } throw new PSErr("The property '" + name + "' cannot be found on this object. Verify that the property exists and can be set.", 'InvalidOperation', 'PropertyAssignmentException'); }
  mkSpan(ms){ const t = ms; const o = {Days: Math.trunc(t / 864e5), Hours: Math.trunc(t % 864e5 / 36e5), Minutes: Math.trunc(t % 36e5 / 6e4), Seconds: Math.trunc(t % 6e4 / 1e3), Milliseconds: Math.trunc(t % 1e3), TotalDays: t / 864e5, TotalHours: t / 36e5, TotalMinutes: t / 6e4, TotalSeconds: t / 1e3, TotalMilliseconds: t}; const p = new PObj(o, 'timespan', x => (o.Days ? o.Days + '.' : '') + p2(o.Hours) + ':' + p2(o.Minutes) + ':' + p2(o.Seconds)); p.ms = ms; return p; }
  // ---------- comparison ----------
  eq(a, b, cs){ if(a === null || a === undefined) return b === null || b === undefined; if(b === null || b === undefined) return false; if(typeof a === 'string'){ const bs = this.toStr(b); return cs ? a === bs : a.toLowerCase() === bs.toLowerCase(); } if(typeof a === 'number'){ try { return a === this.toNum(b); } catch(e){ return false; } } if(typeof a === 'boolean') return a === this.truthy(b); if(a instanceof Date && b instanceof Date) return a.getTime() === b.getTime(); if(Array.isArray(a)) return a === b; return a === b; }
  cmpv(a, b, cs){ if(typeof a === 'string' && typeof b !== 'number'){ const x = cs ? a : a.toLowerCase(), y = cs ? this.toStr(b) : this.toStr(b).toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; } if(a instanceof Date && b instanceof Date) return a - b; const x = this.toNum(a), y = this.toNum(b); return x < y ? -1 : x > y ? 1 : 0; }
  like(s, p, cs){ return wildRe(this.toStr(p), cs).test(this.toStr(s)); }
  async binop(op, l, r, n, sc){
    const arrFilter = ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'like', 'notlike', 'match', 'notmatch'];
    if(Array.isArray(l) && arrFilter.includes(op)){ const out = []; for(const x of l){ if(await this.binop(op, x, r, n, sc) === true) out.push(x); } return out; }
    const cs = n.cs;
    switch(op){
      case 'eq': return this.eq(l, r, cs); case 'ne': return !this.eq(l, r, cs);
      case 'gt': return this.cmpv(l, r, cs) > 0; case 'ge': return this.cmpv(l, r, cs) >= 0; case 'lt': return this.cmpv(l, r, cs) < 0; case 'le': return this.cmpv(l, r, cs) <= 0;
      case 'like': return this.like(l, r, cs); case 'notlike': return !this.like(l, r, cs);
      case 'match': case 'notmatch': { const re = r instanceof RegExp ? new RegExp(r.source, cs ? '' : 'i') : new RegExp(this.toStr(r), cs ? '' : 'i'); const m = re.exec(this.toStr(l)); if(op === 'match'){ if(m){ const h = new Hash(); m.forEach((x, i) => { if(i === 0 || x !== undefined) h.set(i, x); }); if(m.groups) for(const k in m.groups) h.set(k, m.groups[k]); sc.root().setLocal('matches', h); } return !!m; } return !m; }
      case 'contains': return this.items(l).some(x => this.eq(x, r, cs)); case 'notcontains': return !this.items(l).some(x => this.eq(x, r, cs));
      case 'in': return this.items(r).some(x => this.eq(x, l, cs)); case 'notin': return !this.items(r).some(x => this.eq(x, l, cs));
      case 'and': return this.truthy(l) && this.truthy(r); case 'or': return this.truthy(l) || this.truthy(r); case 'xor': return this.truthy(l) !== this.truthy(r);
      case 'band': return this.toNum(l) & this.toNum(r); case 'bor': return this.toNum(l) | this.toNum(r); case 'bxor': return this.toNum(l) ^ this.toNum(r); case 'shl': return this.toNum(l) << this.toNum(r); case 'shr': return this.toNum(l) >> this.toNum(r);
      case 'replace': { const a = this.items(r); const re = new RegExp(this.toStr(a[0]), cs ? 'g' : 'gi'); const rep = a[1] === undefined ? '' : this.toStr(a[1]).replace(/\$\{(\w+)\}/g, '$<$1>'); const f = x => this.toStr(x).replace(re, rep); return Array.isArray(l) ? l.map(f) : f(l); }
      case 'split': { const a = this.items(r); const re = a[0] instanceof RegExp ? a[0] : new RegExp(this.toStr(a[0]), cs ? '' : 'i'); const f = x => { let parts = this.toStr(x).split(new RegExp(re.source, re.flags.replace('g', '') )); if(a[1] > 0){ const out = []; let s = this.toStr(x); for(let i = 0; i < a[1] - 1; i++){ const m = new RegExp(re.source, re.flags).exec(s); if(!m) break; out.push(s.slice(0, m.index)); s = s.slice(m.index + m[0].length); } out.push(s); parts = out; } return parts.filter(p => p !== undefined); }; return Array.isArray(l) ? [].concat(...l.map(f)) : f(l); }
      case 'join': return this.items(l).map(x => this.toStr(x)).join(r === undefined ? '' : this.toStr(r));
      case 'is': case 'isnot': { const t = this.toStr(r).toLowerCase().replace(/^system\./, ''); let ok; switch(t){ case 'string': ok = typeof l === 'string'; break; case 'int': case 'int32': case 'long': case 'double': case 'decimal': case 'single': ok = typeof l === 'number'; break; case 'bool': case 'boolean': ok = typeof l === 'boolean'; break; case 'array': case 'object[]': ok = Array.isArray(l); break; case 'hashtable': ok = l instanceof Hash; break; case 'datetime': ok = l instanceof Date; break; case 'scriptblock': ok = l instanceof SB; break; case 'pscustomobject': ok = l instanceof PObj && l.type === 'custom'; break; default: ok = false; } return op === 'is' ? ok : !ok; }
      case 'as': return this.cast(this.toStr(r), l, true);
      case '+': return this.plus(l, r); case '-': return this.minus(l, r);
      case '*': if(typeof l === 'string'){ return l.repeat(Math.max(0, this.toNum(r))); } if(Array.isArray(l)){ let o = []; for(let i = 0; i < this.toNum(r); i++) o = o.concat(l); return o; } return this.toNum(l) * this.toNum(r);
      case '/': { const d = this.toNum(r); if(d === 0) throw new PSErr('Attempted to divide by zero.', 'NotSpecified', 'RuntimeException'); return this.toNum(l) / d; }
      case '%': { const d = this.toNum(r); if(d === 0) throw new PSErr('Attempted to divide by zero.', 'NotSpecified', 'RuntimeException'); return this.toNum(l) % d; }
      case 'f': return netFormat(this, this.toStr(l), this.items(r).length || r === null ? this.items(r) : [r]);
      case '..': { const a = this.toNum(l), b = this.toNum(r); const o = []; if(Math.abs(b - a) > 1e6) throw new PSErr('Range too large.', 'InvalidOperation', 'RangeTooLarge'); if(a <= b) for(let i = a; i <= b; i++) o.push(i); else for(let i = a; i >= b; i--) o.push(i); return o; }
    } throw new PSErr('Unsupported operator ' + op, 'NotImplemented', 'NotImplemented'); }
  plus(l, r){ if(l === null || l === undefined) return r; if(Array.isArray(l)) return l.concat(Array.isArray(r) ? r : [r]); if(typeof l === 'string') return l + this.toStr(r); if(l instanceof Hash && r instanceof Hash){ const h = new Hash(); l.keys().forEach(k => h.set(k, l.get(k))); r.keys().forEach(k => { if(h.has(k)) throw new PSErr('Item has already been added. Key in dictionary: \'' + k + '\'', 'InvalidOperation', 'AddHashValueError'); h.set(k, r.get(k)); }); return h; } if(l instanceof Date && r instanceof PObj && r.type === 'timespan') return new Date(l.getTime() + r.ms); return this.toNum(l) + this.toNum(r); }
  minus(l, r){ if(l instanceof Date && r instanceof Date) return this.mkSpan(l - r); if(l instanceof Date && r instanceof PObj && r.type === 'timespan') return new Date(l.getTime() - r.ms); return this.toNum(l) - this.toNum(r); }
  cast(type, v, soft){ const t = type.toLowerCase().replace(/^system\./, '').replace(/\s/g, ''); try { switch(t){
      case 'int': case 'int32': case 'int16': case 'long': case 'int64': case 'byte': case 'uint32': case 'uint64': { if(v === null) return 0; const n = this.toNum(v); return banker(n); }
      case 'double': case 'float': case 'single': case 'decimal': return this.toNum(v);
      case 'string': return Array.isArray(v) ? v.map(x => this.toStr(x)).join(' ') : this.toStr(v);
      case 'bool': case 'boolean': return this.truthy(v);
      case 'char': return typeof v === 'number' ? String.fromCharCode(v) : this.toStr(v)[0];
      case 'datetime': { if(v instanceof Date) return v; const d = new Date(this.toStr(v)); if(isNaN(d)) throw new PSErr('Cannot convert value "' + this.toStr(v) + '" to type "System.DateTime".', 'InvalidArgument', 'InvalidCastParseTargetInvocationWithFormatProvider'); return d; }
      case 'string[]': return this.items(v).map(x => this.toStr(x)); case 'int[]': case 'int32[]': return this.items(v).map(x => banker(this.toNum(x))); case 'double[]': return this.items(v).map(x => this.toNum(x)); case 'char[]': return [...this.toStr(v)];
      case 'array': case 'object[]': return this.items(v).slice();
      case 'regex': return new RegExp(this.toStr(v)); case 'scriptblock': return v;
      case 'hashtable': case 'ordered': return v;
      case 'pscustomobject': case 'psobject': { if(v instanceof Hash){ const o = {}; v.keys().forEach(k => o[k] = v.get(k)); return new PObj(o); } return v; }
      case 'timespan': return v;
      case 'xml': case 'version': return this.toStr(v);
      case 'switch': case 'switchparameter': return this.truthy(v);
      case 'guid': return this.toStr(v);
      } } catch(e){ if(soft) return null; if(e instanceof PSErr && /Cannot convert value/.test(e.message) === false && t !== 'datetime'){ throw new PSErr('Cannot convert value "' + this.toStr(v) + '" to type "' + (type.length < 8 && /^(int|long|double)/i.test(type) ? 'System.' + type[0].toUpperCase() + type.slice(1).toLowerCase().replace('int', 'Int32') : type) + '". Error: "Input string was not in a correct format."', 'InvalidArgument', 'InvalidCastFromStringTo' + type); } throw e; }
    if(soft) return null; return v; }
  tname(v){ if(v === null || v === undefined) return null; if(typeof v === 'string') return 'System.String'; if(typeof v === 'number') return Number.isInteger(v) ? 'System.Int32' : 'System.Double'; if(typeof v === 'boolean') return 'System.Boolean'; if(Array.isArray(v)) return 'System.Object[]'; if(v instanceof Hash) return 'System.Collections.Hashtable'; if(v instanceof Date) return 'System.DateTime'; if(v instanceof SB) return 'System.Management.Automation.ScriptBlock'; if(v instanceof PObj) return v.type === 'custom' ? 'System.Management.Automation.PSCustomObject' : v.type === 'file' ? 'System.IO.FileInfo' : v.type === 'dir' ? 'System.IO.DirectoryInfo' : v.type === 'timespan' ? 'System.TimeSpan' : 'System.Object'; return 'System.Object'; }
  // ---------- variables ----------
  getVar(n, sc){ const s = n.scope; if(s === 'env'){ const k = Object.keys(this.env).find(x => x.toLowerCase() === n.name.toLowerCase()); return k === undefined ? null : this.env[k]; } if(s === 'global') sc = this.gs; else if(s === 'script') sc = sc.root(); const name = n.name; const lname = name.toLowerCase();
    if(lname === 'pwd') return new PObj({Path: this.winCwd()}, 'path'); if(lname === '_' || lname === 'psitem') { const v = sc.get('_'); return v === undefined ? null : v; } if(lname === 'input') { const v = sc.get('input'); return v === undefined ? [] : v; } if(lname === 'error') return this.errors; if(lname === 'psscriptroot'){ const v = sc.get('psscriptroot'); return v === undefined ? '' : v; } if(lname === 'executioncontext' || lname === 'profile') return null; if(lname === 'psculture') return 'en-US'; if(lname === 'verbosepreference') return 'SilentlyContinue'; if(lname === 'confirmpreference') return 'High';
    const v = sc.get(name); return v === undefined ? null : v; }
  setVar(n, v, sc){ if(n.scope === 'env'){ if(v === null) { const k = Object.keys(this.env).find(x => x.toLowerCase() === n.name.toLowerCase()); if(k) delete this.env[k]; return; } const k = Object.keys(this.env).find(x => x.toLowerCase() === n.name.toLowerCase()); this.env[k || n.name] = this.toStr(v); return; } if(n.scope === 'global') sc = this.gs; else if(n.scope === 'script') sc = sc.root(); const ln = n.name.toLowerCase(); if(ln === 'erroractionpreference') this.errPref = this.toStr(v).toLowerCase(); if(['true', 'false', 'null', 'pid', 'home'].includes(ln)) throw new PSErr("Cannot overwrite variable " + n.name + " because it is read-only or constant.", 'WriteError', 'VariableNotWritable'); sc.set(n.name, v); }
  // ---------- evaluation ----------
  async evalList(arr, sc){ const o = []; for(const n of arr) o.push(await this.ev(n, sc)); return o; }
  async runBody(stmts, sc, out){ for(const s of stmts){ await this.tick(); await this.exec(s, sc, out); } }
  async subExpr(body, sc, wantArr){ const out = []; await this.runBody(body, sc, out); if(wantArr) return out.length === 1 ? out[0] : (out.length ? out : null); return out.length === 1 ? out[0] : (out.length ? out : null); }
  async ev(n, sc){ switch(n.t){
    case 'num': return n.v; case 'str': return n.v;
    case 'exp': { let s = ''; for(const p of n.parts){ const v = await this.ev(p, sc); s += this.toStr(v); } return s; }
    case 'cat': { let s = ''; for(const p of n.parts) s += this.toStr(await this.ev(p, sc)); return s; }
    case 'var': return this.getVar(n, sc);
    case 'arr': { const o = []; for(const it of n.items){ const v = await this.ev(it, sc); if(Array.isArray(v) && it.t !== 'arr') o.push(...v); else o.push(v); } return o; }
    case 'arrsub': { const out = []; await this.runBody(n.body, sc, out); return out; }
    case 'sub': return this.subExpr(n.body, sc, n.arr);
    case 'hash': { const h = new Hash(); for(const [k, v] of n.pairs){ const key = await this.ev(k, sc); let val = await this.ev(v, sc); h.set(key, val); } return h; }
    case 'sb': return new SB(n.blk, sc, n.blk.text, n.blk.params);
    case 'un': { const v = await this.ev(n.e, sc); switch(n.op){ case 'not': return !this.truthy(v); case 'neg': return -this.toNum(v); case 'pos': return this.toNum(v); case 'bnot': return ~this.toNum(v); case 'join': return this.items(v).map(x => this.toStr(x)).join(''); case 'split': return this.toStr(v).split(/\s+/).filter(Boolean); } break; }
    case 'bin': { if(n.op === 'and'){ const l = await this.ev(n.l, sc); return this.truthy(l) ? this.truthy(await this.ev(n.r, sc)) : false; } if(n.op === 'or'){ const l = await this.ev(n.l, sc); return this.truthy(l) ? true : this.truthy(await this.ev(n.r, sc)); } const l = await this.ev(n.l, sc), r = await this.ev(n.r, sc); return this.binop(n.op, l, r, n, sc); }
    case 'cast': { const v = await this.ev(n.e, sc); return this.cast(n.type, v); }
    case 'type': return {__type: n.name};
    case 'mem': { const o = await this.ev(n.obj, sc); const name = await this.ev(n.name, sc); if(o && o.__type) return this.staticMember(o.__type, this.toStr(name)); const v = this.getProp(o, name); if(v === undefined && o instanceof PObj && o.type === 'custom' && false) return null; return v === undefined ? null : v; }
    case 'smem': { const t = await this.ev(n.type, sc); return this.staticMember(t.__type, n.name); }
    case 'scall': { const t = await this.ev(n.type, sc); const args = await this.evalList(n.args, sc); return this.staticCall(t.__type, n.name, args, sc); }
    case 'call': { const o = await this.ev(n.obj, sc); const args = await this.evalList(n.args, sc); return this.method(o, n.name, args, sc); }
    case 'idx': { const o = await this.ev(n.obj, sc); const i = await this.ev(n.idx, sc); return this.index(o, i); }
    case 'incr': { const cur = this.toNum(await this.ev(n.target, sc)); await this.assignTo(n.target, cur + n.d, sc); return n.pre ? cur + n.d : cur; }
    case 'pipe': { const out = []; await this.exec(n, sc, out); return out.length === 1 ? out[0] : (out.length ? out : null); }
    } throw new PSErr('Cannot evaluate ' + n.t, 'NotImplemented', 'NotImplemented'); }
  index(o, i){ if(o === null || o === undefined) throw new PSErr('Cannot index into a null array.', 'InvalidOperation', 'NullArray'); if(o instanceof Hash){ const v = o.get(i); return v === undefined ? null : v; } if(Array.isArray(i)) return i.map(x => this.index(o, x)); if(typeof o === 'string'){ let k = this.toNum(i); if(k < 0) k += o.length; return o[k] === undefined ? null : o[k]; } if(Array.isArray(o)){ let k = this.toNum(i); if(k < 0) k += o.length; if(k >= o.length || k < 0) return null; return o[k]; } if(o instanceof PObj){ const v = this.getProp(o, i); return v === undefined ? null : v; } throw new PSErr('Unable to index into an object of type ' + this.tname(o) + '.', 'InvalidOperation', 'CannotIndex'); }
  async assignTo(t, v, sc){ if(t.t === 'var'){ this.setVar(t, v, sc); return; } if(t.t === 'cast'){ return this.assignTo(t.e, this.cast(t.type, v), sc); } if(t.t === 'mem'){ const o = await this.ev(t.obj, sc); this.setProp(o, await this.ev(t.name, sc), v); return; } if(t.t === 'idx'){ const o = await this.ev(t.obj, sc); const i = await this.ev(t.idx, sc); if(o instanceof Hash){ o.set(i, v); return; } if(Array.isArray(o)){ let k = this.toNum(i); if(k < 0) k += o.length; if(k >= o.length) throw new PSErr('Index was outside the bounds of the array.', 'OperationStopped', 'RuntimeException'); o[k] = v; return; } if(o instanceof PObj){ this.setProp(o, i, v); return; } throw new PSErr('Unable to index into an object.', 'InvalidOperation', 'CannotIndex'); } throw new PSErr('The assignment expression is not valid.', 'ParserError', 'InvalidLeftHandSide'); }
  // ---------- statements ----------
  push(out, v){ if(v === undefined) return; if(Array.isArray(v)) { for(const x of v) out.push(x); } else out.push(v); }
  async exec(n, sc, out){ switch(n.t){
    case 'pipe': { const res = await this.runPipe(n, sc); this.push(out, res); return; }
    case 'assign': { let v; const o2 = []; if(n.rhs.t === 'pipe') { v = await this.rhsVal(n.rhs, sc); } else { await this.exec(n.rhs, sc, o2); v = o2.length === 1 ? o2[0] : (o2.length ? o2 : null); } if(n.op){ const cur = await this.ev(n.target.t === 'cast' ? n.target.e : n.target, sc); const op = n.op; v = await this.binop(op, cur, v, {}, sc); } await this.assignTo(n.target, v, sc); return; }
    case 'if': { for(const c of n.clauses){ if(this.truthy(await this.condVal(c.c, sc))){ await this.runBody(c.b.body, sc, out); return; } } if(n.els) await this.runBody(n.els.body, sc, out); return; }
    case 'while': { for(;;){ await this.tick(); if(!this.truthy(await this.condVal(n.c, sc))) break; try { await this.runBody(n.body.body, sc, out); } catch(e){ if(e.sig === 'break') break; if(e.sig !== 'continue') throw e; } } return; }
    case 'do': { for(;;){ await this.tick(); try { await this.runBody(n.body.body, sc, out); } catch(e){ if(e.sig === 'break') break; if(e.sig !== 'continue') throw e; } const c = this.truthy(await this.condVal(n.c, sc)); if(n.until ? c : !c) break; } return; }
    case 'for': { if(n.init) await this.exec(n.init, sc, out); for(;;){ await this.tick(); if(n.c && !this.truthy(await this.condVal(n.c, sc))) break; try { await this.runBody(n.body.body, sc, out); } catch(e){ if(e.sig === 'break') break; if(e.sig !== 'continue') throw e; } if(n.step) await this.exec(n.step, sc, []); } return; }
    case 'foreach': { const list = this.items(await this.rhsVal(n.list, sc)); for(const x of list){ await this.tick(); sc.set(n.v, x); try { await this.runBody(n.body.body, sc, out); } catch(e){ if(e.sig === 'break') break; if(e.sig !== 'continue') throw e; } } return; }
    case 'switch': { const subj = this.items(await this.rhsVal(n.subj, sc)); let matched = false; outer: for(const s of subj){ matched = false; sc.set('_', s); for(const c of n.cases){ let t = await this.ev(c.test, sc); let hit; if(t instanceof SB){ hit = this.truthy((await this.callSB(t, [], sc, s)).slice(-1)[0]); } else if(n.opts.regex) hit = new RegExp(this.toStr(t), 'i').test(this.toStr(s)); else if(n.opts.wildcard) hit = wildRe(this.toStr(t)).test(this.toStr(s)); else hit = this.eq(s, t, n.opts.casesensitive); if(hit){ matched = true; try { await this.runBody(c.b.body, sc, out); } catch(e){ if(e.sig === 'break') break outer; if(e.sig !== 'continue') throw e; else continue outer; } } } if(!matched && n.def){ try { await this.runBody(n.def.body, sc, out); } catch(e){ if(e.sig === 'break') break outer; if(e.sig !== 'continue') throw e; } } } return; }
    case 'func': this.funcs.set(n.name.toLowerCase(), {name: n.name, params: n.params || [], body: n.body, scope: sc, text: n.body.text}); return;
    case 'return': { if(n.e){ const v = await this.rhsVal(n.e, sc); this.push(out, v); } throw {sig: 'return'}; }
    case 'break': throw {sig: 'break'}; case 'continue': throw {sig: 'continue'};
    case 'exit': { const v = n.e ? this.toNum(await this.rhsVal(n.e, sc)) : 0; throw {sig: 'exit', n: v}; }
    case 'throw': { let v = n.e ? await this.rhsVal(n.e, sc) : 'ScriptHalted'; let e; if(v instanceof PObj && v.type === 'error') e = v.err; else { e = new PSErr(this.toStr(v), 'OperationStopped', this.toStr(v), this.toStr(v)); e.isThrow = true; e.catName = 'OperationStopped'; e.exType = 'RuntimeException'; } e.pos = n.pos; e.src = this.src; e.cmdText = null; throw e; }
    case 'try': { try { try { await this.runBody(n.body.body, sc, out); } catch(e){ if(e && e.sig) throw e; const pe = this.wrapErr(e); const c = n.catches.find(c => !c.types.length || c.types.some(t => /^(System\.)?(Exception|Management\.Automation\.RuntimeException|RuntimeException|.*)$/.test(t) && (this.catchMatch(t, pe)))); if(!c) throw e; sc.set('_', this.errRecord(pe)); await this.runBody(c.b.body, sc, out); } } finally { if(n.fin) await this.runBody(n.fin.body, sc, out); } return; }
    case 'block': await this.runBody(n.body, sc, out); return;
    case 'expr': { this.push(out, await this.ev(n.e, sc)); return; }
    case 'cmd': { const res = await this.runPipe({t: 'pipe', els: [n]}, sc); this.push(out, res); return; }
    } throw new PSErr('Cannot execute ' + n.t, 'NotImplemented', 'NotImplemented'); }
  catchMatch(t, e){ const l = t.toLowerCase(); if(l.endsWith('exception') && /system\.exception$|^exception$/.test(l.replace(/^system\./, '').replace(/^/, ''))) return true; if(/ioexception|filenotfound|itemnotfound/.test(l)) return e.cat === 'ObjectNotFound'; if(/divideby/.test(l)) return /divide by zero/.test(e.message); if(/runtimeexception|exception$/.test(l)) return true; return true; }
  wrapErr(e){ if(e instanceof PSErr) return e; if(e instanceof RangeError) return new PSErr('Stack overflow.', 'OperationStopped', 'RuntimeException'); if(e instanceof Error) return new PSErr(e.message, 'NotSpecified', 'RuntimeException'); return e; }
  errRecord(e){ const o = {Exception: new PObj({Message: e.message, GetType: null}, 'exception', e.message), TargetObject: e.target === undefined ? null : e.target, CategoryInfo: new PObj({Category: e.cat, Activity: e.cmd || '', Reason: e.exType || 'RuntimeException', TargetName: e.target === undefined ? '' : this.toStr(e.target), TargetType: 'String'}, 'category', e.cat + ': (' + this.toStr(e.target) + ':String) [' + (e.cmd || '') + '], ' + (e.exType || 'RuntimeException')), FullyQualifiedErrorId: e.id, ScriptStackTrace: ''}; const r = new PObj(o, 'error', e.message); r.err = e; return r; }
  async condVal(p, sc){ const r = await this.rhsVal(p, sc); return r; }
  async rhsVal(p, sc){ const out = []; await this.exec(p, sc, out); return out.length === 1 ? out[0] : (out.length ? out : null); }
}
window.PsShell = PsShell; window.PS = {PObj, Fmt, netDate, netNum, netFormat, banker, wildRe, DAYS, MONS};
})();
/* PowerShell runtime: pipeline, invoke, members, formatting, errors */
(function(){
'use strict';
const {Parser, Incomplete, PSyntax, SB, Hash, PSErr, Scope, lk} = PSCore;
const {PObj, Fmt, netDate, netNum, netFormat, banker, wildRe, DAYS, MONS} = PS;
const P = PsShell.prototype;
PsShell.cmdlets = {}; PsShell.specs = {};
PsShell.aliasMap = {ls: 'Get-ChildItem', dir: 'Get-ChildItem', gci: 'Get-ChildItem', cd: 'Set-Location', chdir: 'Set-Location', sl: 'Set-Location', pwd: 'Get-Location', gl: 'Get-Location', cat: 'Get-Content', type: 'Get-Content', gc: 'Get-Content', echo: 'Write-Output', write: 'Write-Output', cls: 'Clear-Host', clear: 'Clear-Host', cp: 'Copy-Item', copy: 'Copy-Item', cpi: 'Copy-Item', mv: 'Move-Item', move: 'Move-Item', mi: 'Move-Item', rm: 'Remove-Item', del: 'Remove-Item', erase: 'Remove-Item', rd: 'Remove-Item', ri: 'Remove-Item', rmdir: 'Remove-Item', ren: 'Rename-Item', rni: 'Rename-Item', man: 'Get-Help', help: 'Get-Help', ps: 'Get-Process', gps: 'Get-Process', kill: 'Stop-Process', spps: 'Stop-Process', sort: 'Sort-Object', select: 'Select-Object', where: 'Where-Object', '?': 'Where-Object', foreach: 'ForEach-Object', '%': 'ForEach-Object', measure: 'Measure-Object', group: 'Group-Object', ft: 'Format-Table', fl: 'Format-List', fw: 'Format-Wide', oh: 'Out-Host', sls: 'Select-String', iex: 'Invoke-Expression', sleep: 'Start-Sleep', sc: 'Set-Content', ac: 'Add-Content', gm: 'Get-Member', gcm: 'Get-Command', gal: 'Get-Alias', sal: 'Set-Alias', ni: 'New-Item', gi: 'Get-Item', gv: 'Get-Variable', sv: 'Set-Variable', h: 'Get-History', history: 'Get-History', pushd: 'Push-Location', popd: 'Pop-Location', curl: 'Invoke-WebRequest', wget: 'Invoke-WebRequest', iwr: 'Invoke-WebRequest', irm: 'Invoke-RestMethod', saps: 'Start-Process', start: 'Start-Process', tee: 'Tee-Object', gsv: 'Get-Service', gjs: 'Get-Job', rvpa: 'Resolve-Path', rp: 'Resolve-Path', cvpa: 'Convert-Path', ise: 'Start-Process', epcsv: 'Export-Csv', ipcsv: 'Import-Csv', ogv: 'Out-GridView', diff: 'Compare-Object', compare: 'Compare-Object', gu: 'Get-Unique', si: 'Set-Item', clv: 'Clear-Variable', rv: 'Remove-Variable', mkdir: 'New-Directory', md: 'New-Directory', ni_: 'New-Item', r: 'Invoke-History', cli: 'Clear-Item', gp: 'Get-ItemProperty', date_: 'Get-Date'};
const EXTERN = new Set(['git', 'cmd', 'ipconfig', 'ping', 'whoami', 'hostname', 'findstr', 'find', 'tree', 'attrib', 'xcopy', 'notepad', 'code', 'tasklist', 'systeminfo', 'taskkill', 'netstat', 'nslookup', 'tracert', 'more', 'fc', 'wsl', 'shutdown', 'chcp', 'ver', 'vol', 'where.exe', 'robocopy', 'cscript', 'calc', 'mspaint', 'explorer']);
// ---------- errors ----------
P.lineCol = function(src, pos){ const before = src.slice(0, pos); const line = before.split('\n').length; const col = pos - before.lastIndexOf('\n'); return {line, col, text: (src.split('\n')[line - 1] || '').replace(/\r$/, '')}; };
P.errText = function(e){ if(!(e instanceof PSErr)) return String(e && e.message || e) + '\n'; const src = e.src !== undefined ? e.src : this.src; const pos = e.pos; const name = e.cmdName; let t = '';
  if(e.isThrow) t += e.message + '\n'; else if(name) t += name + ' : ' + e.message + '\n'; else t += e.message + '\n';
  if(pos && src !== undefined){ const lc = this.lineCol(src, pos[0]); const w = Math.max(1, Math.min(pos[1] - pos[0], lc.text.length - lc.col + 1)); t += 'At ' + (e.file ? e.file + ':' : 'line:') + lc.line + ' char:' + lc.col + '\n+ ' + lc.text.trim() + '\n+ ' + ' '.repeat(Math.max(0, lc.col - 1 - (lc.text.length - lc.text.trimStart().length))) + '~'.repeat(w) + '\n'; }
  t += '    + CategoryInfo          : ' + (e.catName || e.cat) + ': (' + (e.target === undefined ? '' : this.toStr(e.target)) + ':' + (e.target === undefined || typeof e.target === 'string' ? 'String' : 'Object') + ') [' + (name || '') + '], ' + (e.exType || 'ParentContainsErrorRecordException') + '\n    + FullyQualifiedErrorId : ' + e.id + (name && PsShell.cmdlets[name.toLowerCase()] && !e.isThrow ? ',Microsoft.PowerShell.Commands.' + name.replace(/-/g, '') + 'Command' : '') + '\n'; return t; };
P.err = function(a, msg, cat, id, target, exType){ const e = new PSErr(msg, cat, id, target); e.exType = exType; e.cmdName = this.cur ? this.cur.canon : null; e.pos = this.cur ? this.cur.pos : null; e.src = this.src; const ea = String((a && a.erroraction) || '').toLowerCase(); if(ea === 'stop' || (!ea && this.errPref === 'stop')) throw e; this.ok = false; if(ea === 'silentlycontinue' || ea === 'ignore' || (!ea && this.errPref === 'silentlycontinue')){ this.errors.unshift(this.errRecord(e)); return; } this.errors.unshift(this.errRecord(e)); if(!this.suppressErr) this.io.err(this.errText(e)); };
P.report = function(e, io){ if(e && e.sig){ if(e.sig === 'abort' || e.sig === 'exit') throw e; return; } if(e instanceof PSErr){ this.errors.unshift(this.errRecord(e)); if(!this.suppressErr) io.err(this.errText(e)); } else if(e instanceof RangeError){ io.err('Stack overflow: the script recursed too deeply.\n'); } else if(e instanceof Error){ io.err('Internal error: ' + e.message + '\n'); if(this.ui.debug) console.error(e); } else io.err(String(e) + '\n'); this.ok = false; this.last = 1; };
// ---------- top-level ----------
P.runString = async function(src, io, opt){ opt = opt || {}; const sv = {io: this.io, src: this.src, top: this.topOut}; this.io = io; this.src = src; let ast; const p = new Parser(src);
  try { ast = p.program(); } catch(e){ if(e instanceof Incomplete) { this.io = sv.io; this.src = sv.src; throw e; } if(e instanceof PSyntax){ const lc = this.lineCol(src, Math.min(p.i, src.length)); io.err(e.message.replace(/ at char \d+$/, '') + '\nAt line:' + lc.line + ' char:' + lc.col + '\n+ ' + lc.text.trim() + '\n    + CategoryInfo          : ParserError: (:) [], ParentContainsErrorRecordException\n    + FullyQualifiedErrorId : UnexpectedToken\n'); this.last = 1; this.io = sv.io; this.src = sv.src; return 1; } throw e; }
  try { for(const st of ast.body){ await this.tick(); const out = []; this.topOut = out; this.ok = true; try { await this.exec(st, this.gs, out); } catch(e){ this.flushOut(); this.report(e, io); if(e instanceof PSErr && e.isThrow) break; if(e && e.sig === undefined && !(e instanceof PSErr) && !(e instanceof Error)) throw e; } this.flushOut(); this.gs.setLocal('?', this.ok); } } finally { this.io = sv.io; this.src = sv.src; this.topOut = sv.top; }
  return this.ok ? 0 : 1; };
P.flushOut = function(){ const o = this.topOut; if(o && o.length){ const t = this.fmtOut(o.splice(0)); if(t) this.io.out(t); } };
P.evalCapture = async function(src, sc){ const ast = new Parser(src).program(); const out = []; const sv = this.src; this.src = src; try { await this.runBody(ast.body, sc || this.gs, out); } finally { this.src = sv; } return out; };
// ---------- pipeline ----------
P.runPipe = async function(node, sc){ let res = [], input = null; const n = node.els.length;
  for(let i = 0; i < n; i++){ const el = node.els[i]; if(el.t === 'expr'){ const v = await this.ev(el.e, sc); if(el.e.t === 'incr'){ res = []; input = res; continue; } res = v === null || v === undefined ? [] : (Array.isArray(v) ? v : [v]); } else res = await this.runCmd(el, sc, input, i === n - 1); input = res; }
  return res; };
P.runCmd = async function(el, sc, input, last){ const args = []; for(const a of el.args){ const o = {}; if(a.p !== undefined) o.p = a.p; if('v' in a){ o.hasV = true; o.v = await this.ev(a.v, sc); } args.push(o); }
  let name; if(el.call){ const v = await this.ev(el.nameExpr, sc); if(v instanceof SB){ const vals = args.filter(a => a.p === undefined).map(a => a.v); return this.callSB(v, vals, sc, undefined, input); } if(v instanceof PObj && v.o.FullName) name = v.o.FullName; else name = this.toStr(v); } else name = el.name;
  const redirs = el.args.redirs || []; const sv = {cur: this.cur, sup: this.suppressErr}; this.cur = {canon: name, pos: [el.pos[0], el.pos[1]]}; let res;
  if(redirs.some(r => /^2>/.test(r.op) && r.to !== '&1')) this.suppressErr = true;
  const mergeErr = redirs.some(r => r.to === '&1'); let io0 = this.io, errBuf = [];
  if(mergeErr){ this.io = Object.assign({}, io0, {err: s => errBuf.push(s.replace(/\n$/, ''))}); }
  try { res = await this.invoke(name, args, input, sc, last); } finally { this.cur = sv.cur; this.suppressErr = sv.sup; if(mergeErr) this.io = io0; }
  if(mergeErr) res = (res || []).concat(errBuf);
  for(const r of redirs){ if(r.op === '>' || r.op === '>>' || r.op === '1>' || r.op === '1>>'){ if(r.to && r.to.t === undefined && false) continue; const target = typeof r.to === 'string' ? null : await this.ev(r.to, sc); if(target === null || target === undefined) { continue; } const tp = this.P(this.toStr(target)); const text = this.fmtOut(res); try { this.fs.write(tp, text, /\>\>/.test(r.op)); } catch(e){ this.io.err('Out-File : Could not find a part of the path.\n'); } res = []; } else if(r.op === '2>' && r.to && typeof r.to !== 'string'){ /* error redirect to file: ignored (errors suppressed) */ } }
  return res || []; };
P.resolve = function(name){ let ln = name.toLowerCase(); if(this.aliases.has(ln)) ln = this.aliases.get(ln).toLowerCase(); else if(PsShell.aliasMap[ln] && !this.funcs.has(ln)) ln = PsShell.aliasMap[ln].toLowerCase(); if(this.funcs.has(ln)) return {kind: 'func', f: this.funcs.get(ln), canon: ln}; if(PsShell.cmdlets[ln]) return {kind: 'cmdlet', c: PsShell.cmdlets[ln], canon: PsShell.canon[ln]}; return null; };
P.invoke = async function(name, args, input, sc, last){ await this.tick(); const r = this.resolve(name);
  if(r && r.kind === 'func') return this.callFunc(r.f, args, input, sc);
  if(r){ this.cur.canon = r.canon; const a = this.bind(r.canon, args, PsShell.specs[r.canon.toLowerCase()] || {}); const out = await r.c.call(this, a, input, sc, last); return out === undefined ? [] : (Array.isArray(out) ? out : [out]); }
  const ln = name.toLowerCase();
  if(/[\\\/]/.test(name) || /\.(ps1|bat|cmd|exe)$/i.test(name)){ const p = this.P(name); if(!p || !this.fs.isFile(p)){ if(p && this.fs.isDir(p)) return this.notFound(name, 'Command', true); return this.notFound(name); } if(/\.ps1$/i.test(name)) return this.runScript(p, name, args, sc); if(/\.(bat|cmd)$/i.test(name)) return this.runExternal('cmd', ['/c', this.win(p)].concat(args.map(a => a.v)), input); return this.notFound(name); }
  const base = ln.replace(/\.exe$/, ''); if(EXTERN.has(base) && CmdShell.cmds[base === 'where.exe' ? 'where' : base]) return this.runExternal(base, args.map(a => a.p !== undefined ? '-' + a.p : a.v).concat([]), input, args);
  if(!name.includes('.') && !name.includes('-')){ const cp = this.P(name + '.ps1'); /* current dir not searched */ }
  return this.notFound(name); };
P.notFound = function(name, kind, isDir){ const e = new PSErr(isDir ? "The term '" + name + "' is not recognized as the name of a cmdlet, function, script file, or operable program. Check the spelling of the name, or if a path was included, verify that the path is correct and try again." : "The term '" + name + "' is not recognized as the name of a cmdlet, function, script file, or operable program. Check the spelling of the name, or if a path was included, verify that the path is correct and try again.", 'ObjectNotFound', 'CommandNotFoundException', name); e.exType = 'CommandNotFoundException'; e.cmdName = name; e.pos = this.cur ? this.cur.pos : null; e.src = this.src; const hint = /^[A-Za-z]/.test(name) && this.fs.exists(this.P(name) || '/x') ? '\nSuggestion [3,General]: The command ' + name + ' was not found, but does exist in the current location. Windows PowerShell does not load commands from the current location by default. If you trust this command, instead type: ".\\' + name + '".' : ''; throw e; };
P.bind = function(cname, args, spec){ const a = {rest: []}; const pos = []; const sws = spec.sw || []; const all = (spec.p || []).concat(sws, ['erroraction', 'errorvariable', 'verbose', 'debug', 'whatif', 'confirm', 'outvariable']);
  for(let i = 0; i < args.length; i++){ const x = args[i]; if(x.p !== undefined){ const ln = x.p.toLowerCase(); let m = all.filter(k => k === ln); if(!m.length){ if(ln === 'ea') m = ['erroraction']; else m = all.filter(k => k.startsWith(ln)); } if(!m.length){ const e = new PSErr("A parameter cannot be found that matches parameter name '" + x.p + "'.", 'InvalidArgument', 'NamedParameterNotFound', x.p); e.exType = 'ParameterBindingException'; e.cmdName = cname; e.pos = this.cur ? this.cur.pos : null; e.src = this.src; throw e; } if(m.length > 1){ const e = new PSErr("Parameter cannot be processed because the parameter name '" + x.p + "' is ambiguous. Possible matches include: " + m.map(k => '-' + k).join(' ') + '.', 'InvalidArgument', 'AmbiguousParameter', x.p); e.exType = 'ParameterBindingException'; e.cmdName = cname; e.pos = this.cur ? this.cur.pos : null; e.src = this.src; throw e; } const k = m[0];
      if(sws.includes(k) || ['verbose', 'debug', 'whatif', 'confirm'].includes(k)){ a[k] = x.hasV ? this.truthy(x.v) : true; } else { if(x.hasV) a[k] = x.v; else { const nx = args[i + 1]; if(!nx || nx.p !== undefined){ const e = new PSErr("Missing an argument for parameter '" + x.p + "'. Specify a parameter of type 'System.String' and try again.", 'InvalidArgument', 'MissingArgument', x.p); e.exType = 'ParameterBindingException'; e.cmdName = cname; e.pos = this.cur ? this.cur.pos : null; e.src = this.src; throw e; } a[k] = nx.v; i++; } } }
    else pos.push(x.v); }
  let pi = 0; for(const nm of (spec.pos || [])){ if(nm.endsWith('*')){ if(pi < pos.length) a[nm.slice(0, -1)] = pos.slice(pi); pi = pos.length; break; } if(a[nm] !== undefined){ continue; } if(pi >= pos.length) break; a[nm] = pos[pi++]; } a.rest = pos.slice(pi); return a; };
P.callFunc = async function(f, args, input, sc){ const fs = new Scope(sc); const params = f.params || []; const pnames = params.map(p => p.name.toLowerCase()); const pos = []; const named = {};
  for(let i = 0; i < args.length; i++){ const x = args[i]; if(x.p !== undefined){ const ln = x.p.toLowerCase(); let m = pnames.filter(k => k === ln); if(!m.length) m = pnames.filter(k => k.startsWith(ln)); if(!m.length){ const e = new PSErr("A parameter cannot be found that matches parameter name '" + x.p + "'.", 'InvalidArgument', 'NamedParameterNotFound', x.p); e.exType = 'ParameterBindingException'; e.cmdName = f.name; e.pos = this.cur ? this.cur.pos : null; e.src = this.src; throw e; } const pd = params[pnames.indexOf(m[0])]; if(pd.type && /switch/i.test(pd.type)) named[m[0]] = x.hasV ? x.v : true; else if(x.hasV) named[m[0]] = x.v; else { named[m[0]] = args[i + 1] ? args[i + 1].v : null; i++; } } else pos.push(x.v); }
  let pi = 0; const bound = {}; for(const p of params){ const ln = p.name.toLowerCase(); let v; if(named[ln] !== undefined) v = named[ln]; else if(pi < pos.length) v = pos[pi++]; else if(p.def) v = await this.ev(p.def, fs); else v = (p.type && /switch/i.test(p.type)) ? false : null; if(p.type && !/switch/i.test(p.type) && v !== null) { try { v = this.cast(p.type, v); } catch(e){ throw e; } } fs.setLocal(p.name, v); }
  fs.setLocal('args', pos.slice(pi)); fs.setLocal('input', input || []); const out = []; const sv = this.cur; try { await this.runBody(f.body.body, fs, out); } catch(e){ if(!(e && e.sig === 'return')) throw e; } finally { this.cur = sv; } return out; };
P.callSB = async function(sb, args, sc, it, input){ const s = new Scope(sb.scope || sc); if(it !== undefined) s.setLocal('_', it); if(sb.params){ sb.params.forEach((p, i) => s.setLocal(p.name, args[i] !== undefined ? args[i] : (p.def ? null : null))); s.setLocal('args', args.slice(sb.params.length)); } else s.setLocal('args', args); if(input) s.setLocal('input', input); const out = []; try { await this.runBody(sb.body.body, s, out); } catch(e){ if(!(e && e.sig === 'return')) throw e; } return out; };
P.runScript = async function(path, shown, args, sc, bypass){ if(this.policy === 'Restricted' && !bypass && !this.policyBypass && !this.bypassOnce){ const e = new PSErr('File ' + this.win(path) + ' cannot be loaded because running scripts is disabled on this system. For more information, see about_Execution_Policies at https:/go.microsoft.com/fwlink/?LinkID=135170.', 'SecurityError', 'UnauthorizedAccess', shown); e.exType = 'PSSecurityException'; e.cmdName = shown; e.pos = this.cur ? this.cur.pos : null; e.src = this.src; e.noCmdlet = true; e.hint = true; throw e; }
  const text = this.fs.read(path); const ss = new Scope(this.gs); ss.setLocal('psscriptroot', this.win(path.split('/').slice(0, -1).join('/'))); ss.setLocal('pscommandpath', this.win(path)); const p = new Parser(text); let params, body; try { params = p.maybeParam(); body = p.stmts(null); } catch(e){ if(e instanceof PSyntax || e instanceof Incomplete){ this.io.err('Parse error in ' + shown + ': ' + e.message + '\n'); return []; } throw e; }
  const svSrc = this.src; this.src = text; try { return await this.callFunc({name: shown, params: params || [], body: {body}}, args, null, ss); } catch(e){ if(e instanceof PSErr && !e.file) e.file = shown; throw e; } finally { this.src = svSrc; } };
P.cmdShell = function(){ if(!this._cmd){ this._cmd = new CmdShell(this.fs, this.ui); } this._cmd.cwd = this.cwd; return this._cmd; };
P.runExternal = async function(name, vals, input, rawArgs){ const cmd = this.cmdShell(); let base = name.replace(/\.exe$/i, ''); const fn = CmdShell.cmds[base]; if(!fn){ return this.notFound(name); } const q = v => { const s = this.toStr(v); return /[\s]/.test(s) ? '"' + s + '"' : s; }; const rest = vals.map(q).join(' '); const lines = []; const io0 = this.io; const cio = {out: s => lines.push(s), err: s => io0.err(s), tty: false, ask: (p, o) => io0.ask(p, o), cols: io0.cols, stdin: input && input.length ? {buf: input.map(x => this.toStr(x)).join('\n') + '\n', pos: 0} : null};
  let st = 0; try { st = await fn.call(cmd, rest, cio, {batch: false, args: [], lines: [], labels: {}}, base); } catch(e){ if(e && e.sig === 'exit'){ } else throw e; } this.cwd = cmd.cwd; this.gs.setLocal('lastexitcode', st || 0); if(st) this.ok = false; const text = lines.join(''); if(!text) return []; const o = text.replace(/\r/g, '').split('\n'); if(o[o.length - 1] === '') o.pop(); return o; };
// ---------- formatting ----------
P.cell = function(v){ if(v === null || v === undefined) return ''; if(Array.isArray(v)) return '{' + v.map(x => this.toStr(x)).join(', ') + '}'; return this.toStr(v); };
P.table = function(heads, rows, rightCols){ const w = heads.map((h, i) => Math.max(h.length, ...rows.map(r => r[i].length))); const fmt = (r, hd) => r.map((c, i) => i === r.length - 1 && !(rightCols[i]) ? c : (rightCols[i] ? c.padStart(w[i]) : c.padEnd(w[i]))).join(' ').replace(/\s+$/, ''); return '\n' + fmt(heads) + '\n' + fmt(w.map(n => '-'.repeat(n)).map((d, i) => d.slice(0, heads[i].length))) .replace(/^/, '') + '\n' + rows.map(r => fmt(r)).join('\n') + (rows.length ? '\n' : '') + '\n'; };
P.tableObjs = function(objs, cols){ const heads = cols.map(c => c[0]); const rows = objs.map(o => cols.map(c => this.cell(typeof c[1] === 'function' ? c[1](o) : this.getProp(o, c[1])))); const right = cols.map((c, i) => objs.length && objs.every(o => { const v = typeof c[1] === 'function' ? c[1](o) : this.getProp(o, c[1]); return typeof v === 'number' || v === null || v === undefined; }) && objs.some(o => typeof (typeof c[1] === 'function' ? c[1](o) : this.getProp(o, c[1])) === 'number')); const w = heads.map((h, i) => Math.max(h.length, ...rows.map(r => r[i].length))); const line = r => r.map((c, i) => right[i] ? c.padStart(w[i]) : c.padEnd(w[i])).join(' ').replace(/\s+$/, ''); const dash = heads.map((h, i) => '-'.repeat(h.length)); return '\n' + line(heads) + '\n' + line(dash.map((d, i) => right[i] ? d : d)) + '\n' + rows.map(line).join('\n') + '\n\n'; };
P.listObj = function(o, keys){ const w = Math.max(...keys.map(k => k.length)); return keys.map(k => k.padEnd(w) + ' : ' + this.cell(this.getProp(o, k))).join('\n') + '\n\n'; };
const dtShort = d => (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear();
P.fileTable = function(items){ let text = ''; const groups = []; for(const it of items){ const key = it.type === 'dir' ? it.o.Parent : it.o.DirectoryName; let g = groups[groups.length - 1]; if(!g || g.key !== key){ g = {key, items: []}; groups.push(g); } g.items.push(it); }
  for(const g of groups){ text += '\n\n    Directory: ' + g.key + '\n\n'; const line = (m, d, l, n) => m.padEnd(13) + ' ' + d.padStart(20) + ' ' + l.padStart(14) + ' ' + n; text += line('Mode', 'LastWriteTime', 'Length', 'Name').replace(/\s+$/, '') + '\n' + line('----', '-------------', '------', '----') + '\n'; for(const it of g.items){ const d = it.o.LastWriteTime; const ds = dtShort(d) + ' ' + netDate(d, 'h:mm tt').padStart(9); text += line(it.o.Mode, ds, it.type === 'file' ? String(it.o.Length) : '', it.o.Name) + '\n'; } } return text.replace(/^\n/, '') + '\n'; };
P.fmtOut = function(items){ let text = '', i = 0; while(i < items.length){ const v = items[i];
    if(v instanceof Fmt){ text += v.text; i++; continue; }
    if(v instanceof PObj && (v.type === 'file' || v.type === 'dir')){ const g = []; while(i < items.length && items[i] instanceof PObj && (items[i].type === 'file' || items[i].type === 'dir')) g.push(items[i++]); text += '\n' + this.fileTable(g).replace(/^\n/, ''); continue; }
    if(v instanceof PObj && (v.type === 'match' || v.type === 'error')){ text += this.toStr(v) + '\n'; i++; continue; }
    if(v instanceof PObj){ const g = [v]; i++; const ks = v.keys().join('|'); while(i < items.length && items[i] instanceof PObj && items[i].type === v.type && items[i].keys().join('|') === ks) g.push(items[i++]);
      if(v.cols){ text += this.tableObjs(g, v.cols); continue; } const keys = v.keys(); if(keys.length === 0) continue; if(keys.length <= 4 && v.type !== 'timespan') text += this.tableObjs(g, keys.map(k => [k, k])); else for(const o of g) text += this.listObj(o, keys); continue; }
    if(v instanceof Hash){ const rows = v.keys().map(k => [this.cell(k), this.cell(v.get(k))]); const w0 = Math.max(4, ...rows.map(r => r[0].length)); text += '\n' + 'Name'.padEnd(w0) + ' Value\n' + '----'.padEnd(w0) + ' -----\n' + rows.map(r => r[0].padEnd(w0) + ' ' + r[1]).join('\n') + '\n\n'; i++; continue; }
    if(v instanceof Date){ text += netDate(v, 'dddd, MMMM d, yyyy h:mm:ss tt') + '\n'; i++; continue; }
    if(v instanceof SB){ text += v.text + '\n'; i++; continue; }
    if(v && v.__type){ text += '\nIsPublic IsSerial Name\n-------- -------- ----\nTrue     False    ' + v.__type + '\n\n'; i++; continue; }
    text += (Array.isArray(v) ? v.map(x => this.toStr(x)).join('\n') : this.toStr(v)) + '\n'; i++; }
  return text; };
// ---------- members ----------
const pad = (s, n, c, left) => left ? s.padStart(n, c) : s.padEnd(n, c);
P.method = async function(o, name, args, sc){ const ln = name.toLowerCase(); const s0 = args[0];
  if(o === null || o === undefined) throw new PSErr("You cannot call a method on a null-valued expression.", 'InvalidOperation', 'InvokeMethodOnNull');
  if(typeof o === 'string'){ switch(ln){ case 'toupper': case 'toupperinvariant': return o.toUpperCase(); case 'tolower': case 'tolowerinvariant': return o.toLowerCase(); case 'trim': return s0 === undefined ? o.trim() : o.replace(new RegExp('^[' + this.esc(args.flat().join('')) + ']+|[' + this.esc(args.flat().join('')) + ']+$', 'g'), ''); case 'trimstart': return s0 === undefined ? o.trimStart() : o.replace(new RegExp('^[' + this.esc(args.flat().join('')) + ']+'), ''); case 'trimend': return s0 === undefined ? o.trimEnd() : o.replace(new RegExp('[' + this.esc(args.flat().join('')) + ']+$'), ''); case 'replace': return o.split(this.toStr(s0)).join(this.toStr(args[1])); case 'split': { if(s0 === undefined) return o.split(/\s+/); const seps = [].concat(...args.filter(a => typeof a !== 'number').map(a => Array.isArray(a) ? a : [a])).map(x => this.toStr(x)); let parts = [o]; for(const sp of seps){ parts = [].concat(...parts.map(p => p.split(sp))); } return parts; } case 'contains': return o.includes(this.toStr(s0)); case 'startswith': return o.toLowerCase().startsWith(this.toStr(s0).toLowerCase()) && (args[1] === undefined || true); case 'endswith': return o.toLowerCase().endsWith(this.toStr(s0).toLowerCase()); case 'substring': { const a = this.toNum(s0); if(a > o.length || a < 0) throw new PSErr('Exception calling "Substring" with "' + args.length + '" argument(s): "startIndex cannot be larger than length of string."', 'NotSpecified', 'ArgumentOutOfRangeException'); return args[1] === undefined ? o.slice(a) : o.substr(a, this.toNum(args[1])); } case 'indexof': return o.toLowerCase().indexOf(this.toStr(s0).toLowerCase(), args[1] === undefined ? 0 : args[1]); case 'lastindexof': return o.toLowerCase().lastIndexOf(this.toStr(s0).toLowerCase()); case 'padleft': return o.padStart(s0, args[1] === undefined ? ' ' : args[1]); case 'padright': return o.padEnd(s0, args[1] === undefined ? ' ' : args[1]); case 'insert': return o.slice(0, s0) + this.toStr(args[1]) + o.slice(s0); case 'remove': return args[1] === undefined ? o.slice(0, s0) : o.slice(0, s0) + o.slice(s0 + args[1]); case 'tochararray': return [...o]; case 'equals': return o === this.toStr(s0); case 'compareto': return o < this.toStr(s0) ? -1 : o > this.toStr(s0) ? 1 : 0; case 'tostring': return o; case 'gettype': return new PObj({Name: 'String', FullName: 'System.String', BaseType: 'System.Object'}, 'type', 'System.String'); case 'normalize': return o; case 'isnullorempty': return o === ''; case 'getenumerator': return [...o]; case 'matches': return o; case 'format': return o; case 'chars': return o[s0]; case 'clone': return o; case 'gethashcode': return o.length; } }
  if(Array.isArray(o)){ switch(ln){ case 'contains': return o.some(x => this.eq(x, s0)); case 'indexof': return o.findIndex(x => this.eq(x, s0)); case 'add': o.push(s0); return o.__al ? o.length - 1 : undefined; case 'addrange': o.push(...this.items(s0)); return; case 'remove': { const k = o.findIndex(x => this.eq(x, s0)); if(k >= 0) o.splice(k, 1); return; } case 'removeat': o.splice(s0, 1); return; case 'insert': o.splice(s0, 0, args[1]); return; case 'clear': o.length = 0; return; case 'reverse': o.reverse(); return; case 'sort': o.sort((a, b) => this.cmpv(a, b)); return; case 'tostring': return this.toStr(o); case 'getenumerator': return o; case 'copy': case 'clone': return o.slice(); case 'toarray': return o.slice(); case 'getlength': return o.length; case 'join': return o.map(x => this.toStr(x)).join(this.toStr(s0)); case 'foreach': { const out = []; for(const x of o) out.push(...(await this.callSB(s0, [], sc, x))); return out; } case 'where': { const out = []; for(const x of o){ const r = await this.callSB(s0, [], sc, x); if(this.truthy(r.length === 1 ? r[0] : r)) out.push(x); } return out; } case 'gettype': return new PObj({Name: 'Object[]', FullName: 'System.Object[]', BaseType: 'System.Array'}, 'type', 'System.Object[]'); case 'getvalue': return o[s0]; case 'setvalue': o[args[1]] = s0; return; case 'peek': return o[o.length - 1]; case 'push': o.push(s0); return; case 'pop': return o.pop(); case 'enqueue': o.push(s0); return; case 'dequeue': return o.shift(); } }
  if(o instanceof Hash){ switch(ln){ case 'add': if(o.has(s0)) throw new PSErr('Exception calling "Add" with "2" argument(s): "Item has already been added. Key in dictionary: \'' + this.toStr(s0) + '\'  Key being added: \'' + this.toStr(s0) + '\'"', 'NotSpecified', 'ArgumentException'); o.set(s0, args[1]); return; case 'remove': o.del(s0); return; case 'containskey': case 'contains': return o.has(s0); case 'containsvalue': return o.vals().some(v => this.eq(v, s0)); case 'clear': o.m.clear(); return; case 'getenumerator': return o.keys().map(k => new PObj({Name: k, Value: o.get(k), Key: k}, 'entry')); case 'tostring': return 'System.Collections.Hashtable'; case 'clone': { const h = new Hash(); o.keys().forEach(k => h.set(k, o.get(k))); return h; } case 'gettype': return new PObj({Name: 'Hashtable', FullName: 'System.Collections.Hashtable'}, 'type', 'System.Collections.Hashtable'); } }
  if(typeof o === 'number'){ switch(ln){ case 'tostring': return s0 === undefined ? this.toStr(o) : (typeof s0 === 'string' && /^[A-Za-z]\d*$/.test(s0) && s0[0] !== 'x' && s0[0] !== 'X' ? netNum(o, s0) : (/^[xX]/.test(s0) ? o.toString(16) : netNum(o, s0))); case 'equals': return o === s0; case 'compareto': return o < s0 ? -1 : o > s0 ? 1 : 0; case 'gettype': return new PObj({Name: Number.isInteger(o) ? 'Int32' : 'Double', FullName: Number.isInteger(o) ? 'System.Int32' : 'System.Double'}, 'type', Number.isInteger(o) ? 'System.Int32' : 'System.Double'); } }
  if(typeof o === 'boolean'){ if(ln === 'tostring') return this.toStr(o); }
  if(o instanceof Date){ const add = (f) => { const d = new Date(o.getTime()); f(d); return d; }; switch(ln){ case 'adddays': return add(d => d.setDate(d.getDate() + s0)); case 'addhours': return add(d => d.setHours(d.getHours() + s0)); case 'addminutes': return add(d => d.setMinutes(d.getMinutes() + s0)); case 'addseconds': return add(d => d.setSeconds(d.getSeconds() + s0)); case 'addmonths': return add(d => d.setMonth(d.getMonth() + s0)); case 'addyears': return add(d => d.setFullYear(d.getFullYear() + s0)); case 'tostring': return s0 === undefined ? this.toStr(o) : netDate(o, this.toStr(s0)); case 'toshortdatestring': return netDate(o, 'd'); case 'tolongdatestring': return netDate(o, 'D'); case 'toshorttimestring': return netDate(o, 't'); case 'tolongtimestring': return netDate(o, 'T'); case 'subtract': return this.mkSpan(o - s0); case 'compareto': return o - s0; case 'touniversaltime': case 'tolocaltime': return o; case 'equals': return o.getTime() === s0.getTime(); } }
  if(o instanceof SB){ switch(ln){ case 'invoke': case 'invokereturnasis': { const r = await this.callSB(o, args, sc); return r.length === 1 ? r[0] : (r.length ? r : null); } case 'getnewclosure': return o; case 'tostring': return o.text; } }
  if(o instanceof PObj){ if(o.methods && o.methods[ln]) return o.methods[ln].call(this, ...args); if(ln === 'tostring') return s0 !== undefined && o.type === 'timespan' ? this.toStr(o) : this.toStr(o); if(ln === 'gettype') return new PObj({Name: this.tname(o).split('.').pop(), FullName: this.tname(o)}, 'type', this.tname(o)); if(ln === 'equals') return o === s0; if(ln === 'gethashcode') return 1; if(o.type === 'timespan'){ } if((o.type === 'file' || o.type === 'dir') && ln === 'delete'){ this.fs.rm(this.P(o.o.FullName), true); return; } if(o.type === 'error' && ln === 'tostring') return o.str; const f = this.getProp(o, name); if(f instanceof SB) return (await this.callSB(f, args, sc)).slice(-1)[0]; }
  if(o && o.__type) return this.staticCall(o.__type, name, args, sc);
  if(ln === 'gettype') return new PObj({Name: String(this.tname(o)).split('.').pop(), FullName: this.tname(o)}, 'type', this.tname(o));
  if(ln === 'tostring') return this.toStr(o); if(ln === 'equals') return this.eq(o, s0);
  throw new PSErr("Method invocation failed because [" + this.tname(o) + "] does not contain a method named '" + name + "'.", 'InvalidOperation', 'MethodNotFound', name); };
P.esc = s => s.replace(/[\]\\^-]/g, '\\$&');
const norm = t => t.toLowerCase().replace(/^system\./, '').replace(/\s/g, '');
P.staticMember = function(type, name){ const t = norm(type), n = name.toLowerCase(); const num = Number; switch(t){ case 'math': if(n === 'pi') return Math.PI; if(n === 'e') return Math.E; break; case 'int': case 'int32': if(n === 'maxvalue') return 2147483647; if(n === 'minvalue') return -2147483648; break; case 'double': if(n === 'maxvalue') return Number.MAX_VALUE; if(n === 'minvalue') return -Number.MAX_VALUE; if(n === 'epsilon') return Number.EPSILON; if(n === 'positiveinfinity') return Infinity; if(n === 'nan') return NaN; break; case 'datetime': if(n === 'now') return new Date(); if(n === 'today'){ const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); } if(n === 'utcnow') return new Date(); if(n === 'minvalue') return new Date(1, 0, 1); break; case 'environment': switch(n){ case 'newline': return '\r\n'; case 'currentdirectory': return this.winCwd(); case 'machinename': return 'WINDOWS-PC'; case 'username': return 'user'; case 'osversion': return 'Microsoft Windows NT 10.0.22631.0'; case 'is64bitoperatingsystem': return true; case 'processorcount': return 8; case 'tickcount': return Date.now() % 2147483647; } break; case 'string': if(n === 'empty') return ''; break; case 'io.path': if(n === 'directoryseparatorchar') return '\\'; if(n === 'pathseparator') return ';'; break; case 'console': break; case 'guid': if(n === 'empty') return '00000000-0000-0000-0000-000000000000'; break; case 'stringcomparison': return name; } throw new PSErr("Unable to find type [" + type + "] member '" + name + "'.", 'InvalidOperation', 'PropertyNotFound'); };
P.staticCall = async function(type, name, args, sc){ const t = norm(type), n = name.toLowerCase(), a = args; const num = x => this.toNum(x);
  switch(t){
    case 'math': { switch(n){ case 'abs': return Math.abs(num(a[0])); case 'round': { const d = a[1] === undefined ? 0 : num(a[1]); const f = Math.pow(10, d); const x = num(a[0]) * f; return banker(Math.round(x * 1e8) / 1e8) / f; } case 'floor': return Math.floor(num(a[0])); case 'ceiling': return Math.ceil(num(a[0])); case 'truncate': return Math.trunc(num(a[0])); case 'sqrt': return Math.sqrt(num(a[0])); case 'pow': return Math.pow(num(a[0]), num(a[1])); case 'min': return Math.min(num(a[0]), num(a[1])); case 'max': return Math.max(num(a[0]), num(a[1])); case 'sin': return Math.sin(num(a[0])); case 'cos': return Math.cos(num(a[0])); case 'tan': return Math.tan(num(a[0])); case 'log': return a[1] === undefined ? Math.log(num(a[0])) : Math.log(num(a[0])) / Math.log(num(a[1])); case 'log10': return Math.log10(num(a[0])); case 'exp': return Math.exp(num(a[0])); case 'sign': return Math.sign(num(a[0])); } break; }
    case 'string': switch(n){ case 'join': { const sep = this.toStr(a[0]); const rest = a.length === 2 ? this.items(a[1]) : a.slice(1); return rest.map(x => this.toStr(x)).join(sep); } case 'isnullorempty': return a[0] === null || a[0] === undefined || a[0] === ''; case 'isnullorwhitespace': return a[0] === null || a[0] === undefined || /^\s*$/.test(this.toStr(a[0])); case 'format': return netFormat(this, this.toStr(a[0]), a.length === 2 && Array.isArray(a[1]) ? a[1] : a.slice(1)); case 'concat': return a.map(x => this.toStr(x)).join(''); case 'new': return this.toStr(a[0]).repeat(1); case 'compare': { const x = this.toStr(a[0]).toLowerCase(), y = this.toStr(a[1]).toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; } } break;
    case 'int': case 'int32': case 'double': case 'decimal': case 'long': case 'int64': if(n === 'parse') return t === 'int' || t === 'int32' || t === 'long' || t === 'int64' ? banker(num(a[0])) : num(a[0]); if(n === 'tryparse'){ const ok = /^\s*[+-]?\d+(\.\d+)?\s*$/.test(this.toStr(a[0])); return ok; } break;
    case 'datetime': if(n === 'parse' || n === 'parseexact') return this.cast('datetime', a[0]); if(n === 'now') return new Date(); if(n === 'daysinmonth') return new Date(a[0], a[1], 0).getDate(); if(n === 'isleapyear') return (a[0] % 4 === 0 && a[0] % 100 !== 0) || a[0] % 400 === 0; break;
    case 'environment': if(n === 'getenvironmentvariable'){ const k = Object.keys(this.env).find(x => x.toLowerCase() === this.toStr(a[0]).toLowerCase()); return k ? this.env[k] : null; } if(n === 'setenvironmentvariable'){ this.env[a[0]] = a[1]; return; } if(n === 'exit') throw {sig: 'exit', n: num(a[0])}; if(n === 'getfolderpath') return 'C:\\Users\\user'; break;
    case 'io.path': switch(n){ case 'combine': return a.map(x => this.toStr(x)).reduce((x, y) => x ? (/[\\\/]$/.test(x) ? x + y : x + '\\' + y) : y, ''); case 'getfilename': return this.toStr(a[0]).split(/[\\\/]/).pop(); case 'getfilenamewithoutextension': return this.toStr(a[0]).split(/[\\\/]/).pop().replace(/\.[^.]*$/, ''); case 'getextension': { const m = /\.[^.\\\/]*$/.exec(this.toStr(a[0])); return m ? m[0] : ''; } case 'getdirectoryname': { const s = this.toStr(a[0]); const i = Math.max(s.lastIndexOf('\\'), s.lastIndexOf('/')); return i < 0 ? '' : s.slice(0, i); } case 'getfullpath': return this.win(this.P(this.toStr(a[0])) || ''); case 'gettemppath': return 'C:\\Users\\user\\AppData\\Local\\Temp\\'; case 'ispathrooted': return /^([A-Za-z]:)?[\\\/]/.test(this.toStr(a[0])); } break;
    case 'io.file': { const p = this.P(this.toStr(a[0])); const nf = () => new PSErr('Could not find file \'' + this.win(p) + '\'.', 'ObjectNotFound', 'FileNotFoundException'); switch(n){ case 'exists': return !!p && this.fs.isFile(p); case 'readalltext': if(!this.fs.isFile(p)) throw nf(); return this.fs.read(p); case 'readalllines': { if(!this.fs.isFile(p)) throw nf(); const l = this.fs.read(p).split('\n'); if(l[l.length - 1] === '') l.pop(); return l; } case 'writealltext': this.fs.write(p, this.toStr(a[1])); return; case 'writealllines': this.fs.write(p, this.items(a[1]).map(x => this.toStr(x)).join('\n') + '\n'); return; case 'appendalltext': this.fs.write(p, this.toStr(a[1]), true); return; case 'delete': if(this.fs.isFile(p)) this.fs.rm(p); return; case 'copy': this.fs.copy(p, this.P(this.toStr(a[1]))); return; case 'move': this.fs.move(p, this.P(this.toStr(a[1]))); return; } break; }
    case 'io.directory': { const p = this.P(this.toStr(a[0])); switch(n){ case 'exists': return !!p && this.fs.isDir(p); case 'createdirectory': this.fs.mkdir(p, true); return; case 'getfiles': return this.fs.list(p).filter(k => this.fs.isFile(p + '/' + k)).map(k => this.win(p + '/' + k)); case 'getdirectories': return this.fs.list(p).filter(k => this.fs.isDir(p + '/' + k)).map(k => this.win(p + '/' + k)); case 'getcurrentdirectory': return this.winCwd(); case 'delete': this.fs.rm(p, !!a[1]); return; } break; }
    case 'guid': if(n === 'newguid') return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); break;
    case 'convert': switch(n){ case 'toint32': case 'toint64': return banker(num(a[0])); case 'todouble': return num(a[0]); case 'tostring': return a[1] === 2 || a[1] === 8 || a[1] === 16 ? num(a[0]).toString(a[1]) : this.toStr(a[0]); case 'toboolean': return this.truthy(a[0]); case 'tobase64string': return btoa(this.items(a[0]).map(x => String.fromCharCode(x)).join('')); case 'frombase64string': return [...atob(this.toStr(a[0]))].map(c => c.charCodeAt(0)); } break;
    case 'array': if(n === 'reverse'){ a[0].reverse(); return; } if(n === 'sort'){ a[0].sort((x, y) => this.cmpv(x, y)); return; } if(n === 'indexof') return a[0].findIndex(x => this.eq(x, a[1])); break;
    case 'regex': { const flags = 'g'; switch(n){ case 'ismatch': return new RegExp(this.toStr(a[1]), 'i').test(this.toStr(a[0])); case 'replace': return this.toStr(a[0]).replace(new RegExp(this.toStr(a[1]), 'gi'), this.toStr(a[2])); case 'escape': return this.toStr(a[0]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); case 'split': return this.toStr(a[0]).split(new RegExp(this.toStr(a[1]), 'i')); case 'match': { const m = new RegExp(this.toStr(a[1]), 'i').exec(this.toStr(a[0])); return new PObj({Success: !!m, Value: m ? m[0] : '', Index: m ? m.index : 0, Groups: m ? [...m] : []}, 'match2', m ? m[0] : ''); } case 'matches': return [...this.toStr(a[0]).matchAll(new RegExp(this.toStr(a[1]), 'gi'))].map(m => new PObj({Success: true, Value: m[0], Index: m.index}, 'match2', m[0])); } break; }
    case 'console': if(n === 'writeline'){ this.flushOut(); this.io.out((a.length ? this.toStr(a[0]) : '') + '\n'); return; } if(n === 'write'){ this.flushOut(); this.io.out(this.toStr(a[0])); return; } if(n === 'readline'){ const r = await this.io.ask(''); return r; } if(n === 'clear'){ if(this.ui.clear) this.ui.clear(); return; } break;
    case 'timespan': { const mul = {fromdays: 864e5, fromhours: 36e5, fromminutes: 6e4, fromseconds: 1e3, frommilliseconds: 1}[n]; if(mul) return this.mkSpan(num(a[0]) * mul); break; }
    case 'char': if(n === 'isdigit') return /\d/.test(this.toStr(a[0])); if(n === 'isletter') return /[A-Za-z]/.test(this.toStr(a[0])); if(n === 'toupper') return this.toStr(a[0]).toUpperCase(); if(n === 'tolower') return this.toStr(a[0]).toLowerCase(); break;
    case 'pscustomobject': break;
    case 'threading.thread': if(n === 'sleep'){ await new Promise(r => setTimeout(r, Math.min(300, num(a[0])))); return; } break;
  }
  throw new PSErr("Method invocation failed because [" + type + "] does not contain a method named '" + name + "'.", 'InvalidOperation', 'MethodNotFound', name); };
})();
/* PowerShell cmdlets */
(function(){
'use strict';
const {Parser, SB, Hash, PSErr, Scope} = PSCore;
const {PObj, Fmt, netDate, netNum, wildRe} = PS;
PsShell.canon = {};
const D = (name, spec, fn) => { PsShell.cmdlets[name.toLowerCase()] = fn; PsShell.specs[name.toLowerCase()] = spec; PsShell.canon[name.toLowerCase()] = name; };
const hasWild = s => /[*?]/.test(s);
const COLORS = {black: 30, darkred: 31, darkgreen: 32, darkyellow: 33, darkblue: 34, darkmagenta: 35, darkcyan: 36, gray: 37, darkgray: 90, red: 91, green: 92, yellow: 93, blue: 94, magenta: 95, cyan: 96, white: 97};
const byteLen = s => new TextEncoder().encode(s).length;
const P = PsShell.prototype;
P.mkItem = function(p){ const n = this.fs.get(p); const parts = p.split('/'); const name = parts[parts.length - 1]; const parent = this.win(parts.slice(0, -1).join('/')) || 'C:\\'; const isD = n.t === 'd'; const full = this.win(p); const ext = isD ? '' : (/\.[^.]*$/.exec(name) || [''])[0]; const o = {Mode: isD ? 'd-----' : '-a----', LastWriteTime: new Date(n.m || Date.now()), Name: name, FullName: full, BaseName: isD ? name : name.replace(/\.[^.]*$/, ''), Extension: ext, PSIsContainer: isD, Attributes: isD ? 'Directory' : 'Archive', CreationTime: new Date(n.m || Date.now())}; if(!isD){ o.Length = byteLen(n.d); o.DirectoryName = parent; o.IsReadOnly = false; } else o.Parent = parent; const it = new PObj(o, isD ? 'dir' : 'file'); it.str = full; return it; };
P.pathList = function(v){ return this.items(v).map(x => x instanceof PObj && x.o.FullName ? x.o.FullName : this.toStr(x)); };
P.glob = function(raw){ const p = this.P(raw); if(p === null) return []; const parts = this.fs.split(p); const last = parts[parts.length - 1] || ''; if(!hasWild(raw.replace(/.*[\\\/]/, ''))) return [p]; const dir = '/' + parts.slice(0, -1).join('/'); if(!this.fs.isDir(dir)) return []; const re = wildRe(last); return this.fs.list(dir).filter(k => re.test(k)).sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1).map(k => (dir === '/' ? '' : dir) + '/' + k); };
P.nopath = function(a, raw){ const w = this.P(raw); this.err(a, "Cannot find path '" + (w ? this.win(w) : raw) + "' because it does not exist.", 'ObjectNotFound', 'PathNotFound', w ? this.win(w) : raw, 'ItemNotFoundException'); };
P.propList = function(v){ return this.items(v).flat(); };
P.getByName = async function(o, spec, sc){ if(spec instanceof SB){ const r = await this.callSB(spec, [], sc, o); return r.length === 1 ? r[0] : (r.length ? r : null); } const v = this.getProp(o, this.toStr(spec)); return v === undefined ? null : v; };
P.sortKey = function(v){ return typeof v === 'string' ? v.toLowerCase() : v; };
const strOf = (ps, v) => v instanceof PObj ? ps.toStr(v) : ps.toStr(v);
// ----- navigation & files -----
D('Get-Location', {sw: ['stack']}, function(){ return new PObj({Path: this.winCwd()}, 'path'); });
D('Set-Location', {pos: ['path'], p: ['path', 'literalpath'], sw: ['passthru']}, function(a){ let raw = a.path !== undefined ? a.path : a.literalpath; if(raw === undefined) raw = '~'; raw = this.toStr(raw); if(raw === '-'){ if(!this.prevCwd) return; raw = this.win(this.prevCwd); } const p = this.P(raw); if(p === null){ this.err(a, "Cannot find drive. A drive with the name '" + raw.slice(0, 1) + "' does not exist.", 'ObjectNotFound', 'DriveNotFound', raw, 'DriveNotFoundException'); return; } if(!this.fs.exists(p)){ this.nopath(a, raw); return; } if(!this.fs.isDir(p)){ this.err(a, "Cannot find path '" + this.win(p) + "' because it is not a container.", 'InvalidArgument', 'PathNotContainer', raw); return; } this.prevCwd = this.cwd; this.cwd = this.fs.canon(p); if(a.passthru) return new PObj({Path: this.winCwd()}, 'path'); });
D('Push-Location', {pos: ['path']}, function(a){ const sv = this.cwd; PsShell.cmdlets['set-location'].call(this, a); if(this.cwd !== sv || true) this.dirs.push(sv); });
D('Pop-Location', {}, function(){ if(this.dirs.length) this.cwd = this.dirs.pop(); });
D('Get-ChildItem', {pos: ['path'], p: ['path', 'literalpath', 'filter', 'include', 'exclude', 'depth', 'attributes'], sw: ['recurse', 'force', 'name', 'file', 'directory', 'hidden']}, async function(a){ const raws = a.path !== undefined ? this.pathList(a.path) : (a.literalpath !== undefined ? this.pathList(a.literalpath) : ['.']); const out = [];
  const filt = a.filter ? wildRe(this.toStr(a.filter)) : null, inc = a.include ? this.items(a.include).map(x => wildRe(this.toStr(x))) : null, exc = a.exclude ? this.items(a.exclude).map(x => wildRe(this.toStr(x))) : null; const depth = a.depth !== undefined ? this.toNum(a.depth) : (a.recurse ? Infinity : 0);
  const keep = (name, isDir) => { if(a.file && isDir) return false; if(a.directory && !isDir) return false; if(filt && !filt.test(name)) return false; if(inc && !inc.some(r => r.test(name))) return false; if(exc && exc.some(r => r.test(name))) return false; return true; };
  const sortKids = dp => this.fs.list(dp).sort((x, y) => x.toLowerCase() < y.toLowerCase() ? -1 : x.toLowerCase() > y.toLowerCase() ? 1 : 0);
  for(const raw of raws){ if(/^env:/i.test(raw)){ const f = raw.replace(/^env:\\?/i, ''); Object.keys(this.env).sort((x, y) => x.toLowerCase() < y.toLowerCase() ? -1 : 1).filter(k => !f || wildRe(f).test(k)).forEach(k => { const o = new PObj({Name: k, Value: this.env[k]}, 'env'); out.push(o); }); continue; }
    const paths = this.glob(raw); if(!paths.length || (paths.length === 1 && !this.fs.exists(paths[0]))){ if(hasWild(raw) && false) continue; this.nopath(a, raw); continue; }
    for(const p of paths){ if(this.fs.isFile(p)){ out.push(a.name ? this.fs.split(p).pop() : this.mkItem(p)); continue; } if(hasWild(raw.replace(/.*[\\\/]/, '')) && this.fs.isDir(p)){ if(keep(this.fs.split(p).pop(), true)) out.push(a.name ? this.fs.split(p).pop() : this.mkItem(p)); if(!a.recurse) continue; }
      const walk = (dp, d, rel) => { for(const k of sortKids(dp)){ const cp = dp + '/' + k; const isD = this.fs.isDir(cp); if(!a.force && k.startsWith('.') && false) continue; if(keep(k, isD)) out.push(a.name ? (rel ? rel + '\\' : '') + k : this.mkItem(cp)); } if(d < depth) for(const k of sortKids(dp)){ const cp = dp + '/' + k; if(this.fs.isDir(cp)) walk(cp, d + 1, (rel ? rel + '\\' : '') + k); } };
      walk(p, 0, ''); } }
  return out; });
D('Get-Item', {pos: ['path'], p: ['path', 'literalpath', 'filter', 'include', 'exclude'], sw: ['force']}, function(a){ const out = []; for(const raw of this.pathList(a.path !== undefined ? a.path : a.literalpath)){ if(/^env:/i.test(raw)){ const k = raw.replace(/^env:\\?/i, ''); const kk = Object.keys(this.env).find(x => x.toLowerCase() === k.toLowerCase()); if(kk) out.push(new PObj({Name: kk, Value: this.env[kk]}, 'env')); else this.err(a, "Cannot find path 'Env:\\" + k + "' because it does not exist.", 'ObjectNotFound', 'PathNotFound', k); continue; } const ps = this.glob(raw).filter(p => this.fs.exists(p)); if(!ps.length){ this.nopath(a, raw); continue; } ps.forEach(p => out.push(this.mkItem(p))); } return out; });
D('Get-Content', {pos: ['path'], p: ['path', 'literalpath', 'totalcount', 'head', 'tail', 'first', 'last', 'encoding', 'readcount'], sw: ['raw', 'wait']}, function(a, input){ const raws = a.path !== undefined ? this.pathList(a.path) : (a.literalpath !== undefined ? this.pathList(a.literalpath) : (input || []).map(x => this.toStr(x))); const out = [];
  if(!raws.length){ this.err(a, "Cannot bind argument to parameter 'Path' because it is null.", 'InvalidData', 'ParameterArgumentValidationErrorNullNotAllowed'); return; }
  for(const raw of raws){ const ps = this.glob(raw); if(!ps.length || !this.fs.exists(ps[0])){ this.nopath(a, raw); continue; } for(const p of ps){ if(this.fs.isDir(p)){ this.err(a, "Access to the path '" + this.win(p) + "' is denied.", 'PermissionDenied', 'GetContentReaderUnauthorizedAccessError', this.win(p), 'UnauthorizedAccessException'); continue; } const t = this.fs.read(p).replace(/\r/g, ''); if(a.raw){ out.push(t); continue; } let lines = t.split('\n'); if(lines[lines.length - 1] === '') lines.pop(); const h = a.totalcount !== undefined ? a.totalcount : (a.head !== undefined ? a.head : a.first); if(h !== undefined) lines = lines.slice(0, this.toNum(h)); const tl = a.tail !== undefined ? a.tail : a.last; if(tl !== undefined) lines = lines.slice(-this.toNum(tl)); out.push(...lines); } } return out; });
const writeContent = function(a, input, append, name){ const raw = a.path !== undefined ? a.path : a.literalpath; if(raw === undefined){ this.err(a, "Cannot bind argument to parameter 'Path' because it is null.", 'InvalidData', 'ParameterArgumentValidationErrorNullNotAllowed'); return; } const vals = a.value !== undefined ? this.items(a.value) : (input || []); const text = vals.map(v => this.toStr(v)).join('\n') + (vals.length ? '\n' : ''); for(const r of this.pathList(raw)){ const p = this.P(r); try { if(p && this.fs.isDir(p)){ this.err(a, "Access to the path '" + this.win(p) + "' is denied.", 'PermissionDenied', 'WriteError', this.win(p), 'UnauthorizedAccessException'); continue; } this.fs.write(p, text, append); } catch(e){ this.err(a, "Could not find a part of the path '" + this.win(p) + "'.", 'ObjectNotFound', 'WriteError', this.win(p), 'DirectoryNotFoundException'); } } if(a.passthru) return vals; };
D('Set-Content', {pos: ['path', 'value'], p: ['path', 'literalpath', 'value', 'encoding'], sw: ['passthru', 'force', 'nonewline']}, function(a, i){ return writeContent.call(this, a, i, false); });
D('Add-Content', {pos: ['path', 'value'], p: ['path', 'literalpath', 'value', 'encoding'], sw: ['passthru', 'force', 'nonewline']}, function(a, i){ return writeContent.call(this, a, i, true); });
D('Clear-Content', {pos: ['path'], p: ['path']}, function(a){ for(const r of this.pathList(a.path)){ const p = this.P(r); if(p && this.fs.isFile(p)) this.fs.write(p, ''); else this.nopath(a, r); } });
D('Out-File', {pos: ['filepath'], p: ['filepath', 'encoding', 'width'], sw: ['append', 'force', 'noclobber', 'nonewline']}, function(a, input){ const p = this.P(this.toStr(a.filepath)); if(!p) return; const text = this.fmtOut(input || []); try { this.fs.write(p, text, !!a.append); } catch(e){ this.err(a, "Could not find a part of the path '" + this.win(p) + "'.", 'OpenError', 'FileOpenFailure', this.win(p)); } });
D('New-Item', {pos: ['path', 'itemtype', 'value'], p: ['path', 'name', 'itemtype', 'value'], sw: ['force']}, function(a){ let raw = a.path !== undefined ? this.toStr(a.path) : '.'; if(a.name !== undefined) raw = raw.replace(/[\\\/]$/, '') + '\\' + this.toStr(a.name); const p = this.P(raw); const type = this.toStr(a.itemtype || (a.value !== undefined ? 'file' : '')).toLowerCase(); if(!type){ this.err(a, 'Specify the type of item to create.', 'InvalidArgument', 'NewItemTypeNotSpecified'); return; } if(this.fs.exists(p) && !a.force){ this.err(a, "An item with the specified name " + this.win(p) + " already exists.", 'ResourceExists', 'NewItemIOError', this.win(p), 'IOException'); return; } try { if(type === 'directory' || type === 'dir' || type === 'folder') { if(!this.fs.exists(p)) this.fs.mkdir(p, true); } else { const parent = this.fs.split(p).slice(0, -1); if(a.force) this.fs.mkdir('/' + parent.join('/'), true); this.fs.write(p, a.value !== undefined ? this.items(a.value).map(x => this.toStr(x)).join('\n') : ''); } } catch(e){ this.err(a, "Could not find a part of the path '" + this.win(p) + "'.", 'WriteError', 'NewItemIOError', this.win(p), 'DirectoryNotFoundException'); return; } return this.mkItem(p); });
D('New-Directory', {pos: ['path*'], p: ['path']}, function(a){ const out = []; for(const r of this.items(a.path)){ const p = this.P(this.toStr(r)); if(this.fs.exists(p)){ this.err(a, "An item with the specified name " + this.win(p) + " already exists.", 'ResourceExists', 'DirectoryExist', this.win(p), 'IOException'); continue; } this.fs.mkdir(p, true); out.push(this.mkItem(p)); } return out; });
D('Remove-Item', {pos: ['path'], p: ['path', 'literalpath', 'filter', 'include', 'exclude'], sw: ['recurse', 'force']}, async function(a){ for(const raw of this.pathList(a.path !== undefined ? a.path : a.literalpath)){ const ps = this.glob(raw); if(!ps.length || !this.fs.exists(ps[0])){ this.nopath(a, raw); continue; } for(const p of ps){ if(this.fs.isDir(p) && this.fs.list(p).length && !a.recurse){ this.io.out('\nConfirm\nThe item at ' + this.win(p) + ' has children and the -Recurse parameter was not specified. If you continue, all children will be removed with the item. Are you sure you want to continue?\n[Y] Yes  [A] Yes to All  [N] No  [L] No to All  [S] Suspend  [?] Help (default is "Y"): '); const r = await this.io.ask(''); if(r !== null && /^n|^l/i.test(r.trim())) continue; } this.fs.rm(p, true); } } });
D('Copy-Item', {pos: ['path', 'destination'], p: ['path', 'destination', 'literalpath', 'filter'], sw: ['recurse', 'force', 'passthru']}, function(a){ const out = []; if(a.destination === undefined){ this.err(a, "Cannot bind argument to parameter 'Destination' because it is null.", 'InvalidData', 'ParameterArgumentValidationError'); return; } for(const raw of this.pathList(a.path)){ const ps = this.glob(raw); if(!ps.length || !this.fs.exists(ps[0])){ this.nopath(a, raw); continue; } for(const p of ps){ let d = this.P(this.toStr(a.destination)); const name = this.fs.split(p).pop(); if(this.fs.isDir(d)) d = d + '/' + name; if(this.fs.isDir(p)){ if(!a.recurse){ const kids = this.fs.list(p); this.fs.mkdir(d, true); continue; } const cp = (s, t) => { this.fs.mkdir(t, true); for(const k of this.fs.list(s)){ if(this.fs.isDir(s + '/' + k)) cp(s + '/' + k, t + '/' + k); else this.fs.copy(s + '/' + k, t + '/' + k); } }; cp(p, d); } else { try { this.fs.copy(p, d); } catch(e){ this.err(a, "Could not find a part of the path '" + this.win(d) + "'.", 'WriteError', 'CopyDirectoryInfoItemIOError', this.win(d)); continue; } } if(a.passthru) out.push(this.mkItem(d)); } } return out; });
D('Move-Item', {pos: ['path', 'destination'], p: ['path', 'destination', 'literalpath'], sw: ['force', 'passthru']}, function(a){ for(const raw of this.pathList(a.path)){ const ps = this.glob(raw); if(!ps.length || !this.fs.exists(ps[0])){ this.nopath(a, raw); continue; } for(const p of ps){ let d = this.P(this.toStr(a.destination)); if(this.fs.isDir(d)) d = d + '/' + this.fs.split(p).pop(); try { this.fs.move(p, d); } catch(e){ this.err(a, "Cannot move item because the destination is invalid.", 'WriteError', 'MoveItemIOError', this.win(d)); } } } });
D('Rename-Item', {pos: ['path', 'newname'], p: ['path', 'newname', 'literalpath'], sw: ['force', 'passthru']}, function(a){ const raw = this.toStr(a.path); const p = this.P(raw); if(!this.fs.exists(p)){ this.nopath(a, raw); return; } const parent = this.fs.split(p).slice(0, -1); const d = '/' + parent.join('/') + '/' + this.toStr(a.newname); if(this.fs.exists(d)){ this.err(a, 'Cannot rename because item at \'' + this.win(p) + '\' already exists.', 'WriteError', 'RenameItemIOError', this.win(p), 'IOException'); return; } this.fs.move(p, d); });
D('Test-Path', {pos: ['path'], p: ['path', 'literalpath', 'pathtype', 'filter'], sw: ['isvalid']}, function(a){ const res = this.pathList(a.path !== undefined ? a.path : a.literalpath).map(raw => { if(/^env:/i.test(raw)) return Object.keys(this.env).some(k => k.toLowerCase() === raw.replace(/^env:\\?/i, '').toLowerCase()); const ps = this.glob(raw); const ex = ps.length && this.fs.exists(ps[0]); if(!ex) return false; const t = this.toStr(a.pathtype).toLowerCase(); if(t === 'leaf') return this.fs.isFile(ps[0]); if(t === 'container') return this.fs.isDir(ps[0]); return true; }); return res.length === 1 ? res[0] : res; });
D('Join-Path', {pos: ['path', 'childpath'], p: ['path', 'childpath']}, function(a){ return this.items(a.path).map(b => { const s = this.toStr(b); return (/[\\\/]$/.test(s) ? s : s + '\\') + this.toStr(a.childpath).replace(/^[\\\/]/, ''); }); });
D('Split-Path', {pos: ['path'], p: ['path'], sw: ['parent', 'leaf', 'qualifier', 'noqualifier', 'isabsolute']}, function(a){ return this.pathList(a.path).map(s => { const i = Math.max(s.lastIndexOf('\\'), s.lastIndexOf('/')); if(a.leaf) return s.slice(i + 1); if(a.qualifier) return /^[A-Za-z]:/.test(s) ? s.slice(0, 2) : ''; if(a.isabsolute) return /^([A-Za-z]:)?[\\\/]/.test(s); return i < 0 ? '' : (i === 2 && /^[A-Za-z]:/.test(s) ? s.slice(0, 3) : s.slice(0, i)); }); });
D('Resolve-Path', {pos: ['path'], p: ['path', 'literalpath'], sw: ['relative']}, function(a){ const out = []; for(const raw of this.pathList(a.path)){ const ps = this.glob(raw).filter(p => this.fs.exists(p)); if(!ps.length){ this.nopath(a, raw); continue; } ps.forEach(p => out.push(new PObj({Path: this.win(p)}, 'path'))); } return out; });
D('Convert-Path', {pos: ['path'], p: ['path']}, function(a){ return this.pathList(a.path).map(r => this.win(this.P(r))); });
D('Set-ExecutionPolicy', {pos: ['executionpolicy', 'scope'], p: ['executionpolicy', 'scope'], sw: ['force']}, function(a){ const v = this.toStr(a.executionpolicy); const ok = ['restricted', 'allsigned', 'remotesigned', 'unrestricted', 'bypass', 'undefined', 'default']; if(!ok.includes(v.toLowerCase())){ this.err(a, "Cannot bind parameter 'ExecutionPolicy'. Cannot convert value \"" + v + "\" to type \"Microsoft.PowerShell.ExecutionPolicy\". Error: \"Unable to match the identifier name " + v + " to a valid enumerator name. Specify one of the following enumerator names and try again: Unrestricted, RemoteSigned, AllSigned, Restricted, Default, Bypass, Undefined\"", 'InvalidArgument', 'CannotConvertArgumentNoMessage'); return; } this.policy = v.toLowerCase() === 'default' ? 'Restricted' : v[0].toUpperCase() + v.slice(1).toLowerCase().replace('signed', 'Signed'); if(this.policy === 'Remotesigned') this.policy = 'RemoteSigned'; if(this.policy === 'Allsigned') this.policy = 'AllSigned'; if(this.ui.persist) this.ui.persist(); });
D('Get-ExecutionPolicy', {sw: ['list']}, function(){ return this.policy; });
const setPolicyBypass = PsShell.prototype; Object.defineProperty(PsShell.prototype, 'policyBypass', {get(){ return this.policy !== 'Restricted' && this.policy !== 'AllSigned'; }});
// ----- output -----
D('Write-Host', {pos: ['object*'], p: ['object', 'foregroundcolor', 'backgroundcolor', 'separator'], sw: ['nonewline']}, function(a){ this.flushOut(); const sep = a.separator !== undefined ? this.toStr(a.separator) : ' '; let t = this.items(a.object).map(x => Array.isArray(x) ? x.map(y => this.toStr(y)).join(' ') : this.toStr(x)).join(sep); const fg = COLORS[this.toStr(a.foregroundcolor).toLowerCase()]; if(fg) t = '\x1b[' + fg + 'm' + t + '\x1b[0m'; this.io.out(t + (a.nonewline ? '' : '\n')); });
D('Write-Output', {pos: ['inputobject*'], p: ['inputobject'], sw: ['noenumerate']}, function(a){ return this.items(a.inputobject).flat ? this.items(a.inputobject) : []; });
D('Write-Error', {pos: ['message'], p: ['message', 'category', 'errorid', 'targetobject']}, function(a){ this.err(a, this.toStr(a.message), 'NotSpecified', 'Microsoft.PowerShell.Commands.WriteErrorException', a.targetobject, 'WriteErrorException'); });
D('Write-Warning', {pos: ['message'], p: ['message']}, function(a){ this.flushOut(); this.io.out('\x1b[93mWARNING: ' + this.toStr(a.message) + '\x1b[0m\n'); });
D('Write-Verbose', {pos: ['message'], p: ['message']}, function(){}); D('Write-Debug', {pos: ['message'], p: ['message']}, function(){}); D('Write-Information', {pos: ['messagedata'], p: ['messagedata']}, function(){});
D('Clear-Host', {}, function(){ if(this.ui.clear) this.ui.clear(); });
D('Read-Host', {pos: ['prompt'], p: ['prompt'], sw: ['assecurestring', 'maskinput']}, async function(a){ this.flushOut(); const pr = a.prompt !== undefined ? this.toStr(a.prompt) + ': ' : ''; const r = await this.io.ask(pr, {secret: !!(a.assecurestring || a.maskinput)}); if(r === null) throw {sig: 'abort'}; return r; });
D('Out-Null', {}, function(){ return []; });
D('Out-Host', {sw: ['paging']}, function(a, input){ this.flushOut(); const t = this.fmtOut(input || []); if(t) this.io.out(t); return []; });
D('Out-Default', {}, function(a, input){ return input; });
D('Out-String', {sw: ['stream'], p: ['width']}, function(a, input){ const t = this.fmtOut(input || []); if(a.stream) return t.replace(/\n$/, '').split('\n'); return t; });
D('Tee-Object', {pos: ['filepath'], p: ['filepath', 'variable'], sw: ['append']}, function(a, input){ if(a.filepath !== undefined) this.fs.write(this.P(this.toStr(a.filepath)), this.fmtOut(input || []), !!a.append); if(a.variable !== undefined) this.gs.set(this.toStr(a.variable), input && input.length === 1 ? input[0] : input); return input; });
// ----- formatting cmdlets -----
const calc = async function(ps, o, spec, sc){ if(spec instanceof Hash){ const nm = spec.get('Name') !== undefined ? spec.get('Name') : (spec.get('N') !== undefined ? spec.get('N') : spec.get('Label')); const ex = spec.get('Expression') !== undefined ? spec.get('Expression') : spec.get('E'); return [ps.toStr(nm), ex instanceof SB ? (await ps.callSB(ex, [], sc, o)).slice(-1)[0] : ps.getProp(o, ex)]; } return null; };
const colsFor = async function(a, input, sc){ const first = input.find(x => x instanceof PObj || x instanceof Hash); let specs = a.property !== undefined ? this.items(a.property).flat() : null; if(!specs){ if(first instanceof PObj){ if(first.type === 'file' || first.type === 'dir') specs = ['Mode', 'LastWriteTime', 'Length', 'Name']; else specs = first.keys(); } else if(first instanceof Hash) specs = first.keys(); else specs = []; } const cols = []; for(const s of specs){ if(s instanceof Hash){ const nm = this.toStr(s.get('Name') !== undefined ? s.get('Name') : (s.get('N') !== undefined ? s.get('N') : s.get('Label'))); const ex = s.get('Expression') !== undefined ? s.get('Expression') : s.get('E'); const vals = new Map(); for(const o of input) vals.set(o, ex instanceof SB ? (await this.callSB(ex, [], sc, o)).slice(-1)[0] : this.getProp(o, ex)); cols.push([nm, o => vals.get(o)]); } else if(hasWild(this.toStr(s))){ const re = wildRe(this.toStr(s)); (first instanceof PObj ? first.keys() : []).filter(k => re.test(k)).forEach(k => cols.push([k, k])); } else cols.push([this.toStr(s), this.toStr(s)]); } return cols; };
D('Format-Table', {pos: ['property*'], p: ['property', 'groupby', 'view'], sw: ['autosize', 'wrap', 'hidetableheaders', 'force']}, async function(a, input, sc){ input = input || []; if(!input.length) return []; const prim = input.every(x => !(x instanceof PObj) && !(x instanceof Hash)); if(prim){ return new Fmt(this.tableObjs(input.map(x => new PObj({Value: x})), [['Value', 'Value']])); } if(input[0] instanceof Hash && a.property === undefined){ return new Fmt(this.fmtOut(input)); } const cols = await colsFor.call(this, a, input, sc); const objs = input.map(x => x); return new Fmt(this.tableObjs(objs, cols.map(c => [c[0], typeof c[1] === 'function' ? c[1] : (o => this.getProp(o, c[1]))]))); });
D('Format-List', {pos: ['property*'], p: ['property', 'groupby', 'view'], sw: ['force']}, async function(a, input, sc){ input = input || []; let text = ''; for(const o of input){ if(!(o instanceof PObj) && !(o instanceof Hash)){ text += this.toStr(o) + '\n'; continue; } let keys; if(a.property !== undefined){ const cols = await colsFor.call(this, a, [o], sc); const w = Math.max(...cols.map(c => c[0].length)); text += cols.map(c => c[0].padEnd(w) + ' : ' + this.cell(typeof c[1] === 'function' ? c[1](o) : this.getProp(o, c[1]))).join('\n') + '\n\n'; continue; } keys = o instanceof Hash ? o.keys() : (o.type === 'file' || o.type === 'dir' ? Object.keys(o.o) : o.keys()); text += this.listObj(o, keys.map(k => this.toStr(k))); } return new Fmt(text); });
D('Format-Wide', {pos: ['property'], p: ['property', 'column']}, function(a, input){ const names = (input || []).map(o => a.property !== undefined ? this.toStr(this.getProp(o, a.property)) : (o instanceof PObj && o.o.Name !== undefined ? o.o.Name : this.toStr(o))); const cols = a.column ? +a.column : 2; const w = Math.max(...names.map(n => n.length)) + 1; let t = '\n'; for(let i = 0; i < names.length; i += cols) t += names.slice(i, i + cols).map(n => n.padEnd(w)).join(' ').trimEnd() + '\n'; return new Fmt(t + '\n'); });
// ----- pipeline cmdlets -----
D('Where-Object', {pos: ['property', 'value'], p: ['filterscript', 'property', 'value', 'eq', 'ne', 'gt', 'ge', 'lt', 'le', 'like', 'notlike', 'match', 'notmatch', 'contains', 'notcontains', 'in', 'notin', 'ceq', 'cne', 'cgt', 'clt', 'clike', 'cmatch', 'is', 'isnot', 'inputobject'], sw: ['not']}, async function(a, input, sc){ const out = []; let fs = a.filterscript; if(fs === undefined && a.property instanceof SB){ fs = a.property; a.property = undefined; } const opn = ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'like', 'notlike', 'match', 'notmatch', 'contains', 'notcontains', 'in', 'notin', 'ceq', 'cne', 'cgt', 'clt', 'clike', 'cmatch', 'is', 'isnot'].find(o => a[o] !== undefined);
  for(const x of (input || [])){ await this.tick(); let ok; if(fs){ const r = await this.callSB(fs, [], sc, x); ok = this.truthy(r.length === 1 ? r[0] : (r.length ? r : null)); } else if(a.property !== undefined){ const pv = this.getProp(x, a.property); if(opn){ const rv = a[opn]; const op = opn.replace(/^c/, ''); const cs = /^c/.test(opn) && opn.length === 3 || ['ceq', 'cne', 'cgt', 'clt', 'clike', 'cmatch'].includes(opn); ok = await this.binop(op, pv === undefined ? null : pv, rv, {cs}, sc); ok = this.truthy(ok); } else ok = this.truthy(pv); } else ok = this.truthy(x); if(a.not) ok = !ok; if(ok) out.push(x); } return out; });
D('ForEach-Object', {pos: ['process*'], p: ['process', 'begin', 'end', 'membername', 'inputobject'], sw: ['parallel']}, async function(a, input, sc){ const out = []; const procs = this.items(a.process); let begin = a.begin, end = a.end; let blocks = procs.filter(x => x instanceof SB); if(!blocks.length && procs.length && !(procs[0] instanceof SB)){ const nm = this.toStr(procs[0]); for(const x of (input || [])){ const v = this.getProp(x, nm); if(v !== undefined) out.push(...this.items(v)); else out.push(...this.items(await this.method(x, nm, procs.slice(1), sc))); } return out; } let proc = blocks[0], endB = a.end || blocks[1] || null; if(blocks.length === 3){ begin = blocks[0]; proc = blocks[1]; endB = blocks[2]; } else if(blocks.length === 2 && !a.end && !a.begin){ begin = blocks[0]; proc = blocks[1]; endB = null; } if(begin) out.push(...await this.callSB(begin, [], sc)); for(const x of (input || [])){ await this.tick(); out.push(...await this.callSB(proc, [], sc, x)); } if(endB) out.push(...await this.callSB(endB, [], sc)); return out; });
D('Select-Object', {pos: ['property*'], p: ['property', 'first', 'last', 'skip', 'expandproperty', 'inputobject', 'index'], sw: ['unique']}, async function(a, input, sc){ let list = (input || []).slice(); if(a.skip !== undefined) list = list.slice(this.toNum(a.skip)); if(a.first !== undefined) list = list.slice(0, this.toNum(a.first)); if(a.last !== undefined) list = list.slice(-this.toNum(a.last)); if(a.index !== undefined) list = this.items(a.index).map(i => list[i]).filter(x => x !== undefined);
  if(a.expandproperty !== undefined){ const out = []; for(const x of list){ const v = this.getProp(x, a.expandproperty); if(v === undefined){ this.err(a, "Property \"" + this.toStr(a.expandproperty) + "\" cannot be found.", 'InvalidArgument', 'ExpandPropertyNotFound', x, 'PSArgumentException'); continue; } out.push(...this.items(v)); } return out; }
  if(a.property !== undefined){ const specs = this.items(a.property).flat(); const out = []; for(const x of list){ const o = {}; for(const s of specs){ if(s instanceof Hash){ const [k, v] = await calc(this, x, s, sc); o[k] = v; } else { const nm = this.toStr(s); if(hasWild(nm)){ const re = wildRe(nm); const ks = x instanceof PObj ? x.keys() : (x instanceof Hash ? x.keys() : []); ks.filter(k => re.test(k)).forEach(k => o[k] = this.getProp(x, k)); } else { const v = this.getProp(x, nm); o[x instanceof PObj ? (x.keys().find(k => k.toLowerCase() === nm.toLowerCase()) || nm) : nm] = v === undefined ? null : v; } } } out.push(new PObj(o)); } if(a.unique){ const seen = new Set(); return out.filter(x => { const k = JSON.stringify(Object.values(x.o).map(v => this.toStr(v))); if(seen.has(k)) return false; seen.add(k); return true; }); } return out; }
  if(a.unique){ const seen = new Set(); list = list.filter(x => { const k = this.toStr(x).toLowerCase(); if(seen.has(k)) return false; seen.add(k); return true; }); } return list; });
D('Sort-Object', {pos: ['property*'], p: ['property', 'inputobject'], sw: ['descending', 'unique', 'casesensitive']}, async function(a, input, sc){ const list = (input || []).slice(); const specs = a.property !== undefined ? this.items(a.property).flat() : [null]; const keys = []; for(const x of list){ const ks = []; for(const s of specs){ if(s === null) ks.push(x); else if(s instanceof Hash){ const ex = s.get('Expression') !== undefined ? s.get('Expression') : s.get('E'); ks.push(ex instanceof SB ? (await this.callSB(ex, [], sc, x)).slice(-1)[0] : this.getProp(x, ex)); } else ks.push(await this.getByName(x, s, sc)); } keys.push(ks); } const idx = list.map((_, i) => i); idx.sort((i, j) => { for(let k = 0; k < specs.length; k++){ let desc = a.descending; const s = specs[k]; if(s instanceof Hash && s.get('Descending') !== undefined) desc = this.truthy(s.get('Descending')); const x = keys[i][k], y = keys[j][k]; let c; if(x === null || x === undefined) c = (y === null || y === undefined) ? 0 : -1; else if(y === null || y === undefined) c = 1; else if(typeof x === 'number' && typeof y === 'number') c = x - y; else { const xs = this.toStr(x), ys = this.toStr(y); const xl = a.casesensitive ? xs : xs.toLowerCase(), yl = a.casesensitive ? ys : ys.toLowerCase(); c = xl < yl ? -1 : xl > yl ? 1 : 0; } if(c) return desc ? -c : c; } return i - j; }); let out = idx.map(i => list[i]); if(a.unique){ const seen = new Set(); out = out.filter(x => { const k = this.toStr(x).toLowerCase(); if(seen.has(k)) return false; seen.add(k); return true; }); } return out; });
D('Group-Object', {pos: ['property*'], p: ['property'], sw: ['noelement', 'ashashtable', 'asstring']}, async function(a, input, sc){ const groups = new Map(); for(const x of (input || [])){ const k = a.property !== undefined ? this.items(a.property).map(s => this.toStr(this.getProp(x, s))).join(', ') : this.toStr(x); const kk = k.toLowerCase(); if(!groups.has(kk)) groups.set(kk, {name: k, items: []}); groups.get(kk).items.push(x); } if(a.ashashtable){ const h = new Hash(); for(const g of groups.values()) h.set(g.name, g.items); return h; } const r = []; for(const g of groups.values()){ const o = new PObj({Count: g.items.length, Name: g.name, Group: g.items}); o.cols = a.noelement ? [['Count', 'Count'], ['Name', 'Name']] : [['Count', 'Count'], ['Name', 'Name'], ['Group', 'Group']]; r.push(o); } return r; });
D('Measure-Object', {pos: ['property*'], p: ['property'], sw: ['sum', 'average', 'maximum', 'minimum', 'line', 'word', 'character']}, function(a, input){ const list = input || []; const prop = a.property !== undefined ? this.toStr(this.items(a.property)[0]) : null; const o = {Count: list.length}; if(a.line || a.word || a.character){ const t = list.map(x => this.toStr(x)).join('\n'); if(a.line) o.Lines = list.length; if(a.word) o.Words = (t.match(/\S+/g) || []).length; if(a.character) o.Characters = t.replace(/\n/g, '').length; o.Property = null; return new PObj(o); } const vals = list.map(x => prop ? this.getProp(x, prop) : x).filter(v => v !== null && v !== undefined).map(v => this.toNum(v)); const want = a.sum || a.average || a.maximum || a.minimum; o.Average = a.average ? (vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null) : null; o.Sum = a.sum ? vals.reduce((s, v) => s + v, 0) : null; o.Maximum = a.maximum ? Math.max(...vals) : null; o.Minimum = a.minimum ? Math.min(...vals) : null; o.Property = prop; return new PObj(o); });
D('Get-Unique', {sw: ['asstring']}, function(a, input){ const out = []; for(const x of (input || [])) if(!out.length || this.toStr(out[out.length - 1]) !== this.toStr(x)) out.push(x); return out; });
D('Compare-Object', {pos: ['referenceobject', 'differenceobject'], p: ['referenceobject', 'differenceobject', 'property'], sw: ['includeequal']}, function(a){ const r = this.items(a.referenceobject), d = this.items(a.differenceobject); const out = []; r.forEach(x => { if(!d.some(y => this.eq(x, y))) out.push(new PObj({InputObject: x, SideIndicator: '<='})); }); d.forEach(y => { if(!r.some(x => this.eq(x, y))) out.push(new PObj({InputObject: y, SideIndicator: '=>'})); }); return out; });
D('Select-String', {pos: ['pattern', 'path'], p: ['pattern', 'path', 'literalpath', 'context', 'inputobject'], sw: ['simplematch', 'casesensitive', 'notmatch', 'list', 'quiet']}, function(a, input){ const pat = this.toStr(a.pattern); const re = new RegExp(a.simplematch ? pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : pat, a.casesensitive ? '' : 'i'); const out = []; const srcs = []; if(a.path !== undefined){ for(const raw of this.pathList(a.path)){ const ps = this.glob(raw).filter(p => this.fs.isFile(p)); if(!ps.length){ this.nopath(a, raw); continue; } ps.forEach(p => srcs.push({name: this.fs.split(p).pop(), path: this.win(p), lines: this.fs.read(p).replace(/\r/g, '').split('\n')})); } } else srcs.push({name: null, lines: (input || []).flatMap(x => this.toStr(x).split('\n'))}); for(const s of srcs){ const L = s.lines; if(s.name && L[L.length - 1] === '') L.pop(); L.forEach((l, i) => { const m = re.test(l); if(m !== !!a.notmatch){ const o = new PObj({IgnoreCase: !a.casesensitive, LineNumber: i + 1, Line: l, Filename: s.name || 'InputStream', Path: s.path || 'InputStream', Pattern: pat}, 'match'); o.str = s.name ? s.name + ':' + (i + 1) + ':' + l : l; out.push(o); } }); } if(a.quiet) return out.length > 0; return out; });
D('Get-Member', {pos: ['name'], p: ['name', 'membertype'], sw: ['static']}, function(a, input){ const x = (input || [])[0]; if(x === undefined) return; const rows = []; const tn = this.tname(x); if(x instanceof PObj) x.keys().forEach(k => rows.push(new PObj({TypeName: tn, Name: k, MemberType: 'NoteProperty', Definition: this.tname(x.o[k]) ? this.tname(x.o[k]).replace('System.', '').toLowerCase().replace('int32', 'int') + ' ' + k + '=' + this.cell(x.o[k]) : k}))); else if(typeof x === 'string') ['Contains', 'EndsWith', 'IndexOf', 'Insert', 'PadLeft', 'PadRight', 'Remove', 'Replace', 'Split', 'StartsWith', 'Substring', 'ToLower', 'ToUpper', 'Trim', 'TrimEnd', 'TrimStart'].forEach(m => rows.push(new PObj({Name: m, MemberType: 'Method'}))), rows.push(new PObj({Name: 'Length', MemberType: 'Property'})); else if(x instanceof Hash) ['Add', 'Clear', 'ContainsKey', 'Remove', 'Count', 'Keys', 'Values'].forEach(m => rows.push(new PObj({Name: m, MemberType: m[0] === m[0].toUpperCase() && ['Count', 'Keys', 'Values'].includes(m) ? 'Property' : 'Method'}))); rows.forEach(r => r.cols = [['Name', 'Name'], ['MemberType', 'MemberType']]); this.io.out('\n   TypeName: ' + tn + '\n'); return rows; });
D('Measure-Command', {pos: ['expression'], p: ['expression']}, async function(a, i, sc){ const t0 = Date.now(); if(a.expression instanceof SB) await this.callSB(a.expression, [], sc); return this.mkSpan(Date.now() - t0); });
// ----- conversion -----
const jsonVal = function(v, depth, ind, compress){ const sp = compress ? '' : ' '.repeat(4 * (ind + 1)), sp0 = compress ? '' : ' '.repeat(4 * ind), nl = compress ? '' : '\n', colon = compress ? ':' : ':  '; if(v === null || v === undefined) return 'null'; if(typeof v === 'boolean') return v ? 'true' : 'false'; if(typeof v === 'number') return String(v); if(typeof v === 'string') return JSON.stringify(v); if(v instanceof Date) return JSON.stringify(netDate(v, "yyyy-MM-dd'T'HH:mm:ss")); if(depth <= 0) return JSON.stringify(this.toStr(v)); if(Array.isArray(v)){ if(!v.length) return '[]'; return '[' + nl + v.map(x => sp + jsonVal.call(this, x, depth - 1, ind + 1, compress)).join(',' + nl) + nl + sp0 + ']'; } let ks, get; if(v instanceof Hash){ ks = v.keys(); get = k => v.get(k); } else if(v instanceof PObj){ ks = v.keys(); get = k => v.o[k]; } else return JSON.stringify(this.toStr(v)); if(!ks.length) return '{}'; return '{' + nl + ks.map(k => sp + JSON.stringify(String(k)) + colon + jsonVal.call(this, get(k), depth - 1, ind + 1, compress)).join(',' + nl) + nl + sp0 + '}'; };
D('ConvertTo-Json', {pos: ['inputobject'], p: ['inputobject', 'depth'], sw: ['compress']}, function(a, input){ let v = a.inputobject !== undefined ? a.inputobject : (input && input.length === 1 ? input[0] : input); return jsonVal.call(this, v, a.depth === undefined ? 2 : this.toNum(a.depth), 0, !!a.compress); });
const fromJ = (ps, j) => { if(Array.isArray(j)) return j.map(x => fromJ(ps, x)); if(j && typeof j === 'object'){ const o = {}; for(const k of Object.keys(j)) o[k] = fromJ(ps, j[k]); return new PObj(o); } return j; };
D('ConvertFrom-Json', {pos: ['inputobject'], p: ['inputobject']}, function(a, input){ const t = a.inputobject !== undefined ? this.toStr(a.inputobject) : (input || []).map(x => this.toStr(x)).join('\n'); try { return fromJ(this, JSON.parse(t)); } catch(e){ this.err(a, 'Conversion from JSON failed with error: ' + e.message, 'NotSpecified', 'System.ArgumentException,Microsoft.PowerShell.Commands.ConvertFromJsonCommand'); } });
const csvq = s => '"' + String(s).replace(/"/g, '""') + '"';
const csvParse = t => { const rows = []; let row = [], cur = '', q = false; for(let i = 0; i < t.length; i++){ const c = t[i]; if(q){ if(c === '"'){ if(t[i + 1] === '"'){ cur += '"'; i++; } else q = false; } else cur += c; } else if(c === '"') q = true; else if(c === ','){ row.push(cur); cur = ''; } else if(c === '\n' || c === '\r'){ if(c === '\r' && t[i + 1] === '\n') i++; row.push(cur); cur = ''; if(row.length > 1 || row[0] !== '') rows.push(row); row = []; } else cur += c; } if(cur !== '' || row.length){ row.push(cur); rows.push(row); } return rows; };
const csvObjs = rows => { const h = rows[0] || []; return rows.slice(1).map(r => { const o = {}; h.forEach((k, i) => o[k] = r[i] === undefined ? null : r[i]); return new PObj(o); }); };
const csvOut = function(a, list){ if(!list.length) return []; const keys = list[0] instanceof PObj ? list[0].keys() : Object.keys(list[0]); const lines = []; if(!a.notypeinformation && false) lines.push('#TYPE System.Management.Automation.PSCustomObject'); lines.push(keys.map(csvq).join(',')); list.forEach(o => lines.push(keys.map(k => csvq(this.toStr(this.getProp(o, k)))).join(','))); return lines; };
D('ConvertTo-Csv', {p: ['delimiter'], sw: ['notypeinformation']}, function(a, input){ return csvOut.call(this, a, input || []); });
D('ConvertFrom-Csv', {pos: ['inputobject'], p: ['inputobject', 'header', 'delimiter']}, function(a, input){ return csvObjs(csvParse((a.inputobject !== undefined ? this.items(a.inputobject) : (input || [])).map(x => this.toStr(x)).join('\n'))); });
D('Export-Csv', {pos: ['path'], p: ['path', 'delimiter', 'encoding'], sw: ['notypeinformation', 'append', 'force']}, function(a, input){ this.fs.write(this.P(this.toStr(a.path)), csvOut.call(this, a, input || []).join('\n') + '\n'); });
D('Import-Csv', {pos: ['path'], p: ['path', 'delimiter', 'header']}, function(a){ const p = this.P(this.toStr(a.path)); if(!this.fs.isFile(p)){ this.nopath(a, this.toStr(a.path)); return; } return csvObjs(csvParse(this.fs.read(p))); });
// ----- misc -----
D('Get-Date', {pos: ['date'], p: ['date', 'format', 'uformat', 'year', 'month', 'day', 'hour', 'minute', 'second'], sw: ['displayhint']}, function(a){ let d = a.date instanceof Date ? a.date : (a.date !== undefined ? this.cast('datetime', a.date) : new Date()); if(a.year !== undefined || a.month !== undefined || a.day !== undefined){ d = new Date(a.year || d.getFullYear(), (a.month || d.getMonth() + 1) - 1, a.day || d.getDate(), a.hour !== undefined ? a.hour : d.getHours(), a.minute !== undefined ? a.minute : d.getMinutes(), a.second !== undefined ? a.second : d.getSeconds()); } if(a.format !== undefined) return netDate(d, this.toStr(a.format)); if(a.uformat !== undefined) return this.toStr(a.uformat).replace(/%(\w)/g, (m, c) => ({Y: 'yyyy', m: 'MM', d: 'dd', H: 'HH', M: 'mm', S: 'ss', y: 'yy', B: 'MMMM', b: 'MMM', A: 'dddd', a: 'ddd', p: 'tt', I: 'hh'}[c] ? netDate(d, {Y: 'yyyy', m: 'MM', d: 'dd', H: 'HH', M: 'mm', S: 'ss', y: 'yy', B: 'MMMM', b: 'MMM', A: 'dddd', a: 'ddd', p: 'tt', I: 'hh'}[c]) : m)); return d; });
D('New-TimeSpan', {p: ['days', 'hours', 'minutes', 'seconds', 'start', 'end']}, function(a){ if(a.start instanceof Date) return this.mkSpan((a.end instanceof Date ? a.end : new Date()) - a.start); return this.mkSpan(this.toNum(a.days || 0) * 864e5 + this.toNum(a.hours || 0) * 36e5 + this.toNum(a.minutes || 0) * 6e4 + this.toNum(a.seconds || 0) * 1e3); });
D('Start-Sleep', {pos: ['seconds'], p: ['seconds', 'milliseconds']}, async function(a){ const ms = a.milliseconds !== undefined ? this.toNum(a.milliseconds) : this.toNum(a.seconds || 0) * 1000; this.flushOut(); await new Promise(r => setTimeout(r, Math.min(ms, 400))); });
D('Get-Random', {p: ['minimum', 'maximum', 'inputobject', 'count', 'setseed']}, function(a, input){ if(a.inputobject !== undefined || (input && input.length)){ const l = a.inputobject !== undefined ? this.items(a.inputobject) : input; const n = a.count !== undefined ? this.toNum(a.count) : 1; const c = l.slice().sort(() => Math.random() - 0.5).slice(0, n); return n === 1 ? c[0] : c; } const mn = a.minimum !== undefined ? this.toNum(a.minimum) : 0, mx = a.maximum !== undefined ? this.toNum(a.maximum) : 2147483647; return mn + Math.floor(Math.random() * (mx - mn)); });
D('Get-Variable', {pos: ['name'], p: ['name', 'valueonly'], sw: ['valueonly']}, function(a){ if(a.name === undefined){ const out = []; for(let s = this.gs; s; s = s.p) for(const [k, v] of s.v) out.push(new PObj({Name: k, Value: v})); return out; } const v = this.getVar({name: this.toStr(a.name)}, this.gs); if(a.valueonly) return v; return new PObj({Name: this.toStr(a.name), Value: v}); });
D('Set-Variable', {pos: ['name', 'value'], p: ['name', 'value', 'scope'], sw: ['passthru', 'force']}, function(a){ this.setVar({name: this.toStr(a.name)}, a.value === undefined ? null : a.value, this.gs); });
D('New-Variable', {pos: ['name', 'value'], p: ['name', 'value']}, function(a){ this.setVar({name: this.toStr(a.name)}, a.value === undefined ? null : a.value, this.gs); });
D('Remove-Variable', {pos: ['name'], p: ['name']}, function(a){ const s = this.gs.find(this.toStr(a.name)); if(s) s.v.delete(this.toStr(a.name).toLowerCase()); });
D('Clear-Variable', {pos: ['name'], p: ['name']}, function(a){ this.setVar({name: this.toStr(a.name)}, null, this.gs); });
D('Get-Alias', {pos: ['name'], p: ['name']}, function(a){ const all = Object.assign({}, PsShell.aliasMap); this.aliases.forEach((v, k) => all[k] = v); delete all.ni_; delete all.date_; const keys = Object.keys(all).filter(k => a.name === undefined || wildRe(this.toStr(a.name)).test(k)).sort(); if(a.name !== undefined && !keys.length && !hasWild(this.toStr(a.name))){ this.err(a, "This command cannot find a matching alias because an alias with the name '" + this.toStr(a.name) + "' does not exist.", 'ObjectNotFound', 'ItemNotFoundException,Microsoft.PowerShell.Commands.GetAliasCommand', this.toStr(a.name)); return; } return keys.map(k => { const o = new PObj({CommandType: 'Alias', Name: k + ' -> ' + all[k], Version: '', Source: ''}); o.cols = [['CommandType', 'CommandType'], ['Name', 'Name']]; return o; }); });
D('Set-Alias', {pos: ['name', 'value'], p: ['name', 'value']}, function(a){ this.aliases.set(this.toStr(a.name).toLowerCase(), this.toStr(a.value)); }); PsShell.cmdlets['new-alias'] = PsShell.cmdlets['set-alias']; PsShell.specs['new-alias'] = PsShell.specs['set-alias']; PsShell.canon['new-alias'] = 'New-Alias';
D('Get-Command', {pos: ['name'], p: ['name', 'commandtype', 'verb', 'noun']}, function(a){ const q = a.name !== undefined ? this.toStr(a.name) : '*'; const names = Object.values(PsShell.canon).filter(n => wildRe(q).test(n)); const fn = [...this.funcs.values()].filter(f => wildRe(q).test(f.name)).map(f => f.name); if(!names.length && !fn.length){ const al = PsShell.aliasMap[q.toLowerCase()]; if(al) return new PObj({CommandType: 'Alias', Name: q + ' -> ' + al, Version: '', Source: ''}); if(!hasWild(q)){ this.err(a, "The term '" + q + "' is not recognized as the name of a cmdlet, function, script file, or operable program. Check the spelling of the name, or if a path was included, verify that the path is correct and try again.", 'ObjectNotFound', 'CommandNotFoundException', q, 'CommandNotFoundException'); } return; } return names.sort().map(n => { const o = new PObj({CommandType: 'Cmdlet', Name: n, Version: '3.1.0.0', Source: 'Microsoft.PowerShell.Management'}); return o; }).concat(fn.map(n => new PObj({CommandType: 'Function', Name: n, Version: '', Source: ''}))); });
D('Get-Help', {pos: ['name'], p: ['name'], sw: ['examples', 'full', 'detailed']}, function(a){ const n = a.name === undefined ? '' : this.toStr(a.name); const c = PsShell.canon[n.toLowerCase()] || PsShell.aliasMap[n.toLowerCase()]; if(!n) return new Fmt('\nTOPIC\n    Windows PowerShell Help System\n\nSHORT DESCRIPTION\n    Displays help about Windows PowerShell cmdlets and concepts.\n\n    Try: Get-Help Get-ChildItem   |   Get-Command   |   Get-Member\n'); if(!c){ this.err(a, 'Get-Help could not find ' + n + ' in a help file in this session.', 'ObjectNotFound', 'HelpNotFound', n); return; } const sp = PsShell.specs[c.toLowerCase()] || {}; const params = (sp.p || []).concat(sp.sw || []); return new Fmt('\nNAME\n    ' + c + '\n\nSYNTAX\n    ' + c + ' ' + (sp.pos || []).map(p => '[[-' + p.replace('*', '') + '] <String>]').join(' ') + ' ' + params.filter(p => !(sp.pos || []).includes(p)).map(p => '[-' + p + (sp.sw && sp.sw.includes(p) ? '' : ' <Object>') + ']').join(' ') + '\n\nREMARKS\n    This is a simplified help page from the playground.\n    See the documentation page for worked examples.\n'); });
D('Get-History', {}, function(){ return this.hist.map((l, i) => { const o = new PObj({Id: i + 1, CommandLine: l}); return o; }); });
D('Get-Process', {pos: ['name'], p: ['name', 'id']}, function(a){ const all = [['svchost', 1100, 4], ['explorer', 5532, 1], ['powershell', 4242, 1], ['chrome', 6120, 1], ['System', 4, 0], ['conhost', 4260, 1]]; const rows = all.filter(r => a.name === undefined || wildRe(this.toStr(a.name)).test(r[0])); if(a.name !== undefined && !rows.length && !hasWild(this.toStr(a.name))){ this.err(a, "Cannot find a process with the name \"" + this.toStr(a.name) + "\". Verify the process name and call the cmdlet again.", 'ObjectNotFound', 'NoProcessFoundForGivenName', this.toStr(a.name), 'ProcessCommandException'); return; } return rows.map(r => { const o = new PObj({Handles: 200 + r[1] % 400, 'NPM(K)': 12, 'PM(K)': 20000 + r[1] % 9000, 'WS(K)': 30000 + r[1] % 15000, 'CPU(s)': +(r[1] % 90 / 7).toFixed(2), Id: r[1], SI: r[2], ProcessName: r[0]}); o.cols = Object.keys(o.o).map(k => [k, k]); return o; }); });
D('Stop-Process', {pos: ['name'], p: ['name', 'id'], sw: ['force']}, function(a){ this.err(a, 'The playground has no real processes to stop.', 'PermissionDenied', 'CouldNotStopProcess', a.name || a.id); });
D('Get-Service', {pos: ['name'], p: ['name']}, function(a){ const all = [['Running', 'Dhcp', 'DHCP Client'], ['Running', 'Dnscache', 'DNS Client'], ['Stopped', 'Spooler', 'Print Spooler'], ['Running', 'WinDefend', 'Microsoft Defender Antivirus Service']]; return all.filter(r => a.name === undefined || wildRe(this.toStr(a.name)).test(r[1])).map(r => { const o = new PObj({Status: r[0], Name: r[1], DisplayName: r[2]}); o.cols = [['Status', 'Status'], ['Name', 'Name'], ['DisplayName', 'DisplayName']]; return o; }); });
D('Get-Host', {}, function(){ return new PObj({Name: 'ConsoleHost', Version: '5.1.22621.2506', InstanceId: '2d4a3c1e-0000-4000-8000-1a2b3c4d5e6f'}); });
D('Get-Job', {}, function(){}); D('Import-Module', {pos: ['name'], p: ['name']}, function(){}); D('Set-StrictMode', {p: ['version']}, function(){}); D('Set-PSReadLineOption', {}, function(){});
D('Invoke-Expression', {pos: ['command'], p: ['command']}, async function(a, i, sc){ return this.evalCapture(this.toStr(a.command), sc); });
D('New-Object', {pos: ['typename', 'argumentlist'], p: ['typename', 'argumentlist', 'property']}, function(a){ const t = this.toStr(a.typename).toLowerCase().replace(/^system\./, ''); const args = this.items(a.argumentlist); if(/^collections\.arraylist$|^collections\.generic\.list|^collections\.queue|^collections\.stack/.test(t)){ const l = []; Object.defineProperty(l, '__al', {value: /arraylist$/.test(t), enumerable: false}); return l; } if(t === 'collections.hashtable' || /^collections\.generic\.dictionary/.test(t) || t === 'collections.specialized.ordereddictionary') return new Hash(); if(t === 'pscustomobject' || t === 'management.automation.pscustomobject'){ return new PObj({}); } if(t === 'random'){ const o = new PObj({}, 'random'); o.methods = {next: (x, y) => y === undefined ? Math.floor(Math.random() * (x === undefined ? 2147483647 : x)) : x + Math.floor(Math.random() * (y - x)), nextdouble: () => Math.random()}; return o; } if(t === 'datetime') return args.length >= 3 ? new Date(args[0], args[1] - 1, args[2], args[3] || 0, args[4] || 0, args[5] || 0) : new Date(); if(t === 'text.stringbuilder'){ const o = new PObj({Length: 0}, 'sb'); let buf = args[0] ? this.toStr(args[0]) : ''; const upd = () => { o.o.Length = buf.length; return o; }; o.methods = {append: x => { buf += this.toStr(x); return upd(); }, appendline: x => { buf += (x === undefined ? '' : this.toStr(x)) + '\n'; return upd(); }, tostring: () => buf, clear: () => { buf = ''; return upd(); }}; upd(); o.str = () => buf; return o; } if(t === 'string') return this.toStr(args[0]); if(t === 'io.streamreader' || t === 'io.streamwriter') { this.err(a, 'Streams are not supported in the playground; use Get-Content / Set-Content.', 'NotImplemented', 'NotImplemented'); return; } this.err(a, "Cannot find type [" + this.toStr(a.typename) + "]: verify that the assembly containing this type is loaded.", 'InvalidType', 'TypeNotFound', this.toStr(a.typename), 'PSArgumentException'); });
D('Start-Process', {pos: ['filepath', 'argumentlist'], p: ['filepath', 'argumentlist', 'workingdirectory'], sw: ['wait', 'passthru', 'nonewwindow']}, function(a){ const f = this.toStr(a.filepath); const arg = a.argumentlist !== undefined ? this.toStr(this.items(a.argumentlist)[0]) : null; if(/^(notepad|code|notepad\+\+)(\.exe)?$/i.test(f)){ if(this.ui.edit){ this.ui.edit(arg ? this.P(arg) : null); } return; } const p = this.P(f); if(p && this.fs.isFile(p) && this.ui.edit){ this.ui.edit(p); return; } this.io.out('(Start-Process ' + f + ': the playground cannot launch real programs)\n'); });
D('Invoke-WebRequest', {pos: ['uri'], p: ['uri', 'outfile', 'method']}, function(a){ this.err(a, 'Unable to connect to the remote server (the playground has no network access).', 'InvalidOperation', 'WebCmdletWebResponseException', this.toStr(a.uri), 'WebException'); }); PsShell.cmdlets['invoke-restmethod'] = PsShell.cmdlets['invoke-webrequest']; PsShell.specs['invoke-restmethod'] = PsShell.specs['invoke-webrequest']; PsShell.canon['invoke-restmethod'] = 'Invoke-RestMethod';
D('Test-Connection', {pos: ['computername'], p: ['computername', 'count'], sw: ['quiet']}, function(a){ this.err(a, 'Testing connection failed: the playground has no network access.', 'ResourceUnavailable', 'TestConnectionException', this.toStr(a.computername)); });
D('Get-ComputerInfo', {}, function(){ return new PObj({CsName: 'WINDOWS-PC', WindowsProductName: 'Windows 11 Home', OsVersion: '10.0.22631', OsArchitecture: '64-bit'}); });
D('Out-GridView', {}, function(){ this.io.out('(Out-GridView needs a GUI; showing nothing in the playground)\n'); });
D('Get-ItemProperty', {pos: ['path'], p: ['path']}, function(a){ return PsShell.cmdlets['get-item'].call(this, a); });
D('Set-Item', {pos: ['path', 'value'], p: ['path', 'value']}, function(a){ const m = /^env:\\?(.*)$/i.exec(this.toStr(a.path)); if(m) this.env[m[1]] = this.toStr(a.value); });
D('Exit', {pos: ['code']}, function(a){ throw {sig: 'exit', n: a.code || 0}; });
// ----- completion & prompt -----
P.prompt = function(){ return 'PS ' + this.winCwd() + '> '; };
P.complete = function(line){ const m = /(^|[\s|;(])([^\s|;(]*)$/.exec(line); const word = m ? m[2] : ''; const first = !/\S/.test(line.slice(0, line.length - word.length).replace(/^.*[|;(]/, '')); const lw = word.toLowerCase(); let c = [];
  if(first && !/[\\\/]/.test(word)){ c = Object.values(PsShell.canon).concat([...this.funcs.values()].map(f => f.name), Object.keys(PsShell.aliasMap).filter(k => !k.endsWith('_'))).filter(n => n.toLowerCase().startsWith(lw)); }
  if(!c.length || /[\\\/]/.test(word) || !first){ const dm = /^(.*[\\\/])?([^\\\/]*)$/.exec(word); const dirPart = dm[1] || '', base = dm[2].toLowerCase(); const dp = this.P(dirPart || '.'); if(dp && this.fs.isDir(dp)) c = this.fs.list(dp).filter(k => k.toLowerCase().startsWith(base)).map(k => dirPart + k + (this.fs.isDir(dp + '/' + k) ? '\\' : '')); }
  return {word, list: [...new Set(c)].sort()}; };
})();
