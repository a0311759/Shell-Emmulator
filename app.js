/* Shell Playground UI: terminal + code mode */
(function(){
'use strict';
const $ = s => document.querySelector(s), el = (t, c, txt) => { const e = document.createElement(t); if(c) e.className = c; if(txt !== undefined) e.textContent = txt; return e; };
const SHELLS = {
  bash: {label: 'Bash', sub: 'Linux', machine: 'linux', lang: 'sh'},
  sh: {label: 'sh', sub: 'Bourne', machine: 'linux', lang: 'sh'},
  ksh: {label: 'ksh', sub: 'Korn', machine: 'linux', lang: 'sh'},
  csh: {label: 'csh', sub: 'C shell', machine: 'linux', lang: 'sh'},
  zsh: {label: 'Terminal', sub: 'macOS · zsh', machine: 'mac', lang: 'sh'},
  cmd: {label: 'CMD', sub: 'Windows', machine: 'win', lang: 'bat'},
  ps: {label: 'PowerShell', sub: 'Windows', machine: 'win', lang: 'ps1'},
  git: {label: 'Git', sub: 'version control', machine: 'linux', lang: 'sh'}
};
const ORDER = ['bash', 'sh', 'ksh', 'csh', 'zsh', 'cmd', 'ps', 'git'];
const GITSUB = ['init', 'status', 'add', 'commit', 'log', 'branch', 'checkout', 'switch', 'merge', 'diff', 'show', 'reset', 'restore', 'stash', 'tag', 'config', 'remote', 'clone', 'rebase', 'revert', 'cherry-pick', 'blame', 'reflog', 'help', 'version'];
const PSX = ['bash', 'sh', 'ksh', 'zsh', 'git'];
const ss = { get(k){ try { return sessionStorage.getItem(k); } catch(e){ return null; } }, set(k, v){ try { sessionStorage.setItem(k, v); } catch(e){} }, del(k){ try { sessionStorage.removeItem(k); } catch(e){} } };
// ---------- machines ----------
const machines = {};
for(const m of ['linux', 'mac', 'win']){ let root = null; const j = ss.get('shp-fs-' + m); if(j){ try { root = JSON.parse(j); } catch(e){} } machines[m] = new FS(m, root || undefined); }
let ui = {mode: 'term', shell: 'bash', tabs: [], active: -1, collapsed: {}}; try { Object.assign(ui, JSON.parse(ss.get('shp-ui') || '{}')); } catch(e){}
if(!SHELLS[ui.shell]) ui.shell = 'bash';
// ---------- ANSI rendering ----------
function ansiWrite(out, st, text){
  const re = /\x1b\[([0-9;]*)m/g; let last = 0, m; const add = s => { if(!s) return; const sp = el('span', st.cls.join(' ')); sp.textContent = s; out.appendChild(sp); };
  while((m = re.exec(text))){ add(text.slice(last, m.index)); last = re.lastIndex; const codes = m[1] === '' ? [0] : m[1].split(';').map(Number);
    for(let i = 0; i < codes.length; i++){ const c = codes[i]; if(c === 0) st.cls = []; else if(c === 1) st.cls = st.cls.filter(x => x !== 'b').concat('b'); else if(c === 4) st.cls = st.cls.filter(x => x !== 'u').concat('u'); else if(c === 7) st.cls = st.cls.concat('inv'); else if((c >= 30 && c <= 37) || (c >= 90 && c <= 97)) st.cls = st.cls.filter(x => !/^f\d+$/.test(x)).concat('f' + c); else if((c >= 40 && c <= 47) || (c >= 100 && c <= 107)) st.cls = st.cls.filter(x => !/^g\d+$/.test(x)).concat('g' + c); else if(c === 39) st.cls = st.cls.filter(x => !/^f\d+$/.test(x)); else if(c === 49) st.cls = st.cls.filter(x => !/^g\d+$/.test(x)); else if(c === 38 || c === 48){ if(codes[i + 1] === 5) i += 2; else if(codes[i + 1] === 2) i += 4; } } }
  add(text.slice(last)); }
// ---------- sessions ----------
const sessions = {};
function makeSession(name){
  const meta = SHELLS[name]; const fs = machines[meta.machine]; const s = {name, meta, fs, hist: [], hpos: 0, cont: '', st: {cls: []}, running: false, askRes: null, view: el('div', 'out'), nextTab: null};
  const sui = {
    clear(){ s.view.innerHTML = ''; }, title(t){ document.title = t + ' - Shell Playground'; },
    edit(path){ openInEditor(path, s); }, persist(){ schedule(); },
    async psExec(cmd, io, bypass){ const p = new PsShell(fs, sui); p.cwd = s.sh.cwd; if(bypass) p.policy = 'Bypass'; try { await p.runString(cmd, io); } catch(e){ if(!(e && e.sig)) throw e; } }
  };
  s.ui = sui;
  if(name === 'git') s.sh = new PosixShell('bash', fs, sui); else if(name === 'csh') s.sh = new CshShell(fs, sui); else if(PSX.includes(name)) s.sh = new PosixShell(name, fs, sui); else if(name === 'cmd') s.sh = new CmdShell(fs, sui); else s.sh = new PsShell(fs, sui);
  s.io = { tty: true, stdin: null, cols: 100, out: t => write(s, t), err: t => write(s, s.name === 'ps' ? '\x1b[91m' + t + '\x1b[0m' : t), ask: (p, o) => ask(s, p, o) };
  // restore
  const saved = ss.get('shp-sess-' + name); let restored = false;
  if(saved){ try { const d = JSON.parse(saved); const sh = s.sh; if(d.cwd && fs.isDir(d.cwd)) sh.cwd = d.cwd; if(d.vars && sh.vars) Object.assign(sh.vars, d.vars); if(d.exp && sh.exp) d.exp.forEach(x => sh.exp.add(x)); if(d.aliases && sh.aliases && !(sh.aliases instanceof Map)) Object.assign(sh.aliases, d.aliases); if(d.env && name === 'cmd'){ sh.env = d.env; sh.envKeys = {}; Object.keys(sh.env).forEach(k => sh.envKeys[k.toUpperCase()] = k); } if(d.env && name === 'csh') sh.env = d.env; if(d.policy && name === 'ps') sh.policy = d.policy; if(d.hist){ s.hist = d.hist; sh.hist = d.hist.slice(); } if(d.html){ s.view.innerHTML = d.html; restored = true; } } catch(e){} }
  if(!restored) banner(s);
  return s;
}
function banner(s){ const n = s.name; let t; if(n === 'sh') t = 'sh (Bourne / POSIX shell, simulated like dash). No arrays, no [[ ]], no brace expansion: that is the point.\nType \x1b[1mls\x1b[0m to start, or compare with the Bash tab.\n'; else if(n === 'ksh') t = 'ksh93 (Korn shell, simulated). print, typeset, whence, [[ ]], arrays and ${var} tricks work.\nType \x1b[1mls\x1b[0m to start.\n'; else if(n === 'csh') t = 'csh (C shell, simulated). Different syntax: set x = 1, setenv, @ n = $n + 1, foreach ... end, if (...) then.\nType \x1b[1mls\x1b[0m to start. $status, not $?.\n'; else if(n === 'git') t = 'Git tool. Type git commands with or without the word git: init, status, add, commit, log --oneline --graph, branch, merge...\nThe panel shows branch, status and the commit graph live. Other shell commands (ls, cd, echo, cat, nano) work too.\n'; else if(n === 'bash') t = 'Bash 5.2 (simulated) on a virtual Linux machine. Type \x1b[1mhelp\x1b[0m for commands, \x1b[1mls\x1b[0m to look around.\nEverything runs in your browser; files live in this tab\'s sessionStorage.\n'; else if(n === 'zsh') t = 'Last login: ' + new Date().toString().slice(0, 24) + ' on ttys000\nThe default interactive shell is now zsh. (macOS Terminal, simulated)\nType \x1b[1mhelp\x1b[0m or \x1b[1mls\x1b[0m to start.\nmacOS differences (BSD sed -i \'\', open, pbcopy, brew) are modelled.\n'; else if(n === 'zsh2') t = 'Zsh 5.9 (simulated) on a virtual macOS machine. Type \x1b[1mhelp\x1b[0m or \x1b[1mls\x1b[0m to start.\nmacOS differences (BSD sed -i \'\', open, pbcopy, brew) are modelled.\n'; else if(n === 'cmd') t = 'Microsoft Windows [Version 10.0.22631.3447]\n(c) Microsoft Corporation. All rights reserved. (simulated)\nType \x1b[1mhelp\x1b[0m for commands, \x1b[1mdir\x1b[0m to look around.\n'; else t = 'Windows PowerShell (simulated)\nCopyright (C) Microsoft Corporation. All rights reserved.\nTry: \x1b[1mGet-ChildItem\x1b[0m, \x1b[1mGet-Help\x1b[0m, \x1b[1m$PSVersionTable\x1b[0m\n'; write(s, t + '\n'); }
function write(s, text){ ansiWrite(s.view, s.st, text); trim(s); if(ui.mode === 'term' && ui.shell === s.name) stick(); }
function trim(s){ const v = s.view; while(v.childNodes.length > 6000) v.removeChild(v.firstChild); }
function stick(){ const t = $('#termscroll'); t.scrollTop = t.scrollHeight; }
function promptText(s){ const sh = s.sh; if(s.cont) return s.contPrompt; switch(s.name){
  case 'sh': return '$ ';
  case 'ksh': return '$ ';
  case 'csh': { const h = sh.home; let d = sh.cwd === h ? '~' : sh.cwd.startsWith(h + '/') ? '~' + sh.cwd.slice(h.length) : sh.cwd; return '\x1b[1;32mlinux\x1b[0m:\x1b[1;34m' + d + '\x1b[0m% '; }
  case 'git': return '\x1b[1;33m' + (s.branch ? '(' + s.branch + ') ' : '') + '\x1b[1;35mgit>\x1b[0m ';
  case 'bash': { const h = sh.home; let d = sh.cwd === h ? '~' : sh.cwd.startsWith(h + '/') ? '~' + sh.cwd.slice(h.length) : sh.cwd; return '\x1b[1;32muser@linux\x1b[0m:\x1b[1;34m' + d + '\x1b[0m$ '; }
  case 'zsh': { const h = sh.home; let d = sh.cwd === h ? '~' : sh.cwd.startsWith(h + '/') ? '~' + sh.cwd.slice(h.length) : sh.cwd; if(d !== '~' && d !== '/') d = d.split('/').pop(); return 'user@Mac ' + d + ' % '; }
  case 'cmd': return sh.winCwd() + '>';
  default: return 'PS ' + sh.winCwd() + '> '; } }
// ---------- input handling ----------
const inp = () => $('#cmd');
function showPrompt(){ const s = cur(); const pe = $('#prompt'); pe.innerHTML = ''; ansiWrite(pe, {cls: []}, s.askPrompt !== undefined ? s.askPrompt : promptText(s)); const i = inp(); i.type = s.askSecret ? 'password' : 'text'; i.value = ''; $('#inputline').style.display = (s.running && s.askPrompt === undefined) ? 'none' : 'flex'; if(!s.running || s.askPrompt !== undefined) focusInput(); stick(); }
function focusInput(){ if(ui.mode === 'term') { const i = inp(); if(document.activeElement !== i) i.focus({preventScroll: true}); } }
const cur = () => sessions[ui.shell];
function ask(s, prompt, opt){ return new Promise(res => { s.askRes = res; s.askPrompt = prompt || ''; s.askSecret = !!(opt && opt.secret); if(s === cur()) showPrompt(); }); }
function endAsk(s, val, echo){ const r = s.askRes; s.askRes = null; const pr = s.askPrompt; s.askPrompt = undefined; const sec = s.askSecret; s.askSecret = false; write(s, pr + (echo === null ? '' : (sec ? '' : echo)) + '\n'); r(val); }
async function submit(line){ const s = cur();
  if(s.askRes){ endAsk(s, line, line); return; }
  if(s.running) return;
  const full = s.cont ? s.cont + '\n' + line : line; const isCont = !!s.cont;
  write(s, promptText(s).replace(/$/, '') + line + '\n'); s.cont = '';
  if(!full.trim()){ showPrompt(); return; }
  if(needsMore(s, full)){ s.cont = full; s.contPrompt = s.name === 'cmd' ? 'More? ' : (s.name === 'ps' ? '>> ' : '> '); showPrompt(); return; }
  if(!isCont || true){ s.hist.push(full.split('\n').length > 1 ? full.replace(/\n/g, '; ') : full); s.hpos = s.hist.length; s.sh.hist.push(full); }
  await exec(s, full); }
function needsMore(s, src){ try { if(s.name === 'csh') return s.sh.needMore(src); if(s.name === 'git') return /\\\s*$/.test(src); if(PSX.includes(s.name)){ PX.parse(src); return false; } if(s.name === 'ps'){ new PSCore.Parser(src).program(); return false; } if(s.name === 'cmd') return s.sh.needMore(src); } catch(e){ return (s.name === 'ps' ? e instanceof PSCore.Incomplete : e instanceof PX.Incomplete); } return false; }
async function exec(s, src){ s.running = true; showPrompt(); s.sh.ctl.abort = false;
  try { if(s.name === 'cmd') await s.sh.runLine(src, {batch: false, args: [], lines: [], labels: {}}, s.io); else { let line = src; if(s.name === 'git'){ const w = src.trim().split(/\s+/)[0]; if(GITSUB.includes(w)) line = 'git ' + src; } await s.sh.runString(line, s.io); } }
  catch(e){ if(e && e.sig === 'abort') write(s, s.name === 'ps' ? '\n' : '^C\n'); else if(e && e.sig === 'exit'){ write(s, (s.name === 'cmd' || s.name === 'ps' ? '' : 'logout\n') + '[Shell exited and restarted. Files are kept.]\n\n'); s.sh.cwd = s.sh.home; if(s.sh.vars) s.sh.last = 0; } else if(e && e.sig){ /* stray flow signal */ } else { write(s, 'Internal error: ' + (e && e.message || e) + '\n'); console.error(e); } }
  if(s.name === 'cmd' && s.sh.last !== undefined && false){}
  s.running = false; s.askRes = null; s.askPrompt = undefined; if(s.name === 'git') await gitPanel(s); showPrompt(); schedule(); if(ui.mode === 'code') refreshTree(); }
async function programmatic(s, cmds){ // run cmds as if typed, joining continuation lines
  let buf = ''; for(const c of cmds){ const full = buf ? buf + '\n' + c : c; if(needsMore(s, full)){ write(s, (buf ? s.cprompt : promptText(s)) + c + '\n'); s.cprompt = s.name === 'cmd' ? 'More? ' : (s.name === 'ps' ? '>> ' : '> '); buf = full; continue; } s.sh.hist.push(full); s.hist.push(full.replace(/\n/g, '; ')); s.hpos = s.hist.length; write(s, (buf ? s.cprompt : promptText(s)) + c + '\n'); buf = ''; await exec(s, full); } }
function interrupt(){ const s = cur(); if(s.askRes){ endAsk(s, null, '^C'); s.sh.ctl.abort = true; return; } if(s.running){ s.sh.ctl.abort = true; return; } write(s, promptText(s) + inp().value + '^C\n'); s.cont = ''; showPrompt(); }
function onKey(e){ const s = cur(); const i = inp();
  if(e.key === 'Enter'){ e.preventDefault(); const v = i.value; i.value = ''; submit(v); return; }
  if(e.ctrlKey && e.key.toLowerCase() === 'c' && i.selectionStart === i.selectionEnd){ e.preventDefault(); interrupt(); return; }
  if(e.ctrlKey && e.key.toLowerCase() === 'l'){ e.preventDefault(); s.view.innerHTML = ''; showPrompt(); return; }
  if(e.ctrlKey && e.key.toLowerCase() === 'u'){ e.preventDefault(); i.value = i.value.slice(i.selectionStart); return; }
  if(e.ctrlKey && e.key.toLowerCase() === 'a'){ e.preventDefault(); i.setSelectionRange(0, 0); return; }
  if(e.ctrlKey && e.key.toLowerCase() === 'e'){ e.preventDefault(); i.setSelectionRange(i.value.length, i.value.length); return; }
  if(e.ctrlKey && e.key.toLowerCase() === 'd'){ if(s.askRes){ e.preventDefault(); endAsk(s, null, null); return; } if(i.value === ''){ e.preventDefault(); write(s, promptText(s) + 'exit\n'); s.running = false; exec(s, 'exit'); } return; }
  if(e.key === 'ArrowUp' && !s.askRes){ e.preventDefault(); if(s.hpos > 0){ s.hpos--; i.value = s.hist[s.hpos]; } return; }
  if(e.key === 'ArrowDown' && !s.askRes){ e.preventDefault(); if(s.hpos < s.hist.length - 1){ s.hpos++; i.value = s.hist[s.hpos]; } else { s.hpos = s.hist.length; i.value = ''; } return; }
  if(e.key === 'Tab'){ e.preventDefault(); if(!s.askRes && !s.running) complete(s); return; }
  if(e.key === 'Escape'){ i.value = ''; } }
function lcp(a){ if(!a.length) return ''; let p = a[0]; for(const x of a){ while(!x.toLowerCase().startsWith(p.toLowerCase())) p = p.slice(0, -1); } return p; }
let lastTab = null;
function complete(s){ const i = inp(); const line = i.value.slice(0, i.selectionStart); let word, list;
  if(s.name === 'ps'){ const r = s.sh.complete(line); word = r.word; list = r.list; }
  else { const m = /(^|[\s|;&(<>])([^\s|;&(<>]*)$/.exec(line); word = m ? m[2] : ''; const before = line.slice(0, line.length - word.length); const first = !/\S/.test(before.replace(/^.*[|;&(]/, ''));
    const win = s.name === 'cmd'; const sh = s.sh; const sep = win ? '\\' : '/'; const dm = /^(.*[\\\/])?([^\\\/]*)$/.exec(word); let dirPart = dm[1] || '', base = dm[2]; list = [];
    if(first && !dirPart){ const names = win ? Object.keys(CmdShell.cmds) : Object.keys(PosixShell.cmds).concat(Object.keys(sh.funcs || {}), Object.keys(sh.aliases || {})).concat(s.name === 'git' ? GITSUB : []); list = names.filter(n => n.toLowerCase().startsWith(base.toLowerCase())); }
    let dp; try { dp = win ? sh.P(dirPart || '.') : sh.fs.resolve(sh.cwd, dirPart ? dirPart.replace(/^~/, sh.home) : '.'); } catch(e){ dp = null; }
    if(dp && s.fs.isDir(dp)){ const files = s.fs.list(dp).filter(k => k.toLowerCase().startsWith(base.toLowerCase()) && (base.startsWith('.') || !k.startsWith('.'))).map(k => dirPart + k + (s.fs.isDir((dp === '/' ? '' : dp) + '/' + k) ? sep : '')); list = list.concat(files); } list = [...new Set(list)].sort(); }
  if(!list.length) return; const rest = line.length - word.length; const common = lcp(list); const quote = x => /\s/.test(x) && !/^"/.test(x) ? '"' + x : x;
  if(list.length === 1){ const w = list[0]; i.value = line.slice(0, rest) + quote(w) + (/[\\\/]$/.test(w) ? '' : ' ') + i.value.slice(i.selectionStart); lastTab = null; return; }
  if(common.length > word.length){ i.value = line.slice(0, rest) + common + i.value.slice(i.selectionStart); lastTab = null; return; }
  if(lastTab === line){ write(s, promptText(s) + line + '\n' + list.join('  ') + '\n'); lastTab = null; } else lastTab = line; }
// ---------- tabs / modes ----------
function buildTabs(){ const t = $('#shelltabs'); t.innerHTML = ''; for(const n of ORDER){ const b = el('button', 'tab' + (n === ui.shell ? ' on' : ''), SHELLS[n].label); b.title = SHELLS[n].sub; const sub = el('small', null, SHELLS[n].sub); b.appendChild(sub); b.onclick = () => switchShell(n); t.appendChild(b); } }
function switchShell(n){ if(!sessions[n]) sessions[n] = makeSession(n); ui.shell = n; const host = $('#termview'); host.innerHTML = ''; host.appendChild(sessions[n].view); buildTabs(); showPrompt(); schedule(); if(ui.mode === 'code'){ refreshTree(); } updateHint(); chrome(); if(n === 'git') gitPanel(sessions[n]); }
const HINTS = {sh: 'Try: echo {a,b} (no brace expansion) · [[ 1 == 1 ]] (not found) · x=5; echo $x · ls -la', ksh: 'Try: print hello · typeset -i n=5 · whence ls · a=(x y z); print ${a[1]} · [[ abc == a* ]] && print ok', csh: 'Try: set x = 5 · echo $x · setenv EDITOR vim · @ n = 2 * 3 · foreach f (a b c) ... end · echo $status', git: 'Try: init · status · add . · commit -m "first" · branch dev · checkout dev · log --oneline --graph', bash: 'Try: ls -la · mkdir demo · echo hi > a.txt · cat a.txt · git init · nano hello.sh', zsh: 'Try: ls · echo $SHELL · sed -i \'\' s/a/b/ f · open f.txt · git status · print -l $path', cmd: 'Try: dir · mkdir demo · echo hi > a.txt · type a.txt · hello.bat Ann · notepad a.txt', ps: 'Try: Get-ChildItem · "hi" | Set-Content a.txt · Get-Help Get-Content · Set-ExecutionPolicy RemoteSigned · .\\hello.ps1'};
function chrome(){ const mac = ui.shell === 'zsh'; const t = $('#mactitle'); t.style.display = mac ? 'flex' : 'none'; $('#termpane').classList.toggle('mac', mac); document.body.classList.toggle('gitmode', ui.shell === 'git'); if(mac){ const s = cur(); const d = s.sh.cwd === s.sh.home ? '~' : s.sh.cwd.split('/').pop() || '/'; $('#mactitle span').textContent = 'user — ' + d + ' — -zsh — 80×24'; } }
async function gitPanel(s){ const run = async c => { let b = ''; const io = {out: t => b += t, err: t => b += t, tty: false, stdin: null, cols: 60, ask: async () => null}; const p = new PosixShell('bash', s.fs, s.ui); p.cwd = s.sh.cwd; try { await p.runString(c, io); } catch(e){} return b.replace(/\x1b\[[0-9;]*m/g, ''); };
  const br = (await run('git rev-parse --abbrev-ref HEAD')).trim(); const nr = /not a git repository|fatal/i.test(br); s.branch = nr ? '' : (br || 'HEAD');
  const box = $('#gitbody'); if(!box || ui.shell !== 'git') return; if(nr){ box.textContent = 'Not a git repository.\n\nRun:  git init'; return; }
  const st = (await run('git status -s')).trim() || '(clean)'; const lg = (await run('git log --oneline --graph --all -n 15')).trim() || '(no commits yet)'; const bl = (await run('git branch')).trim();
  box.textContent = 'BRANCHES\n' + bl + '\n\nSTATUS (short)\n' + st + '\n\nLOG (graph)\n' + lg; }
function updateHint(){ $('#hint').textContent = HINTS[ui.shell]; }
function setMode(m){ ui.mode = m; $('#termpane').style.display = m === 'term' ? 'flex' : 'none'; $('#codepane').style.display = m === 'code' ? 'flex' : 'none'; $('#bTerm').classList.toggle('on', m === 'term'); $('#bCode').classList.toggle('on', m === 'code'); if(m === 'term'){ showPrompt(); stick(); } else { refreshTree(); loadActive(); } schedule(); }
// ---------- persistence ----------
let timer = null; function schedule(){ clearTimeout(timer); timer = setTimeout(save, 150); }
function save(){ for(const m in machines) ss.set('shp-fs-' + m, machines[m].toJSON()); for(const n in sessions){ const s = sessions[n], sh = s.sh; const d = {cwd: sh.cwd, hist: s.hist.slice(-200)}; if(sh.vars){ const v = {}; for(const k in sh.vars){ const x = sh.vars[k]; if(typeof x === 'string' || typeof x === 'number' || Array.isArray(x)) v[k] = x; } d.vars = v; d.exp = sh.exp ? [...sh.exp] : []; d.aliases = sh.aliases; } if(n === 'csh') d.env = sh.env; if(n === 'cmd') d.env = sh.env; if(n === 'ps') d.policy = sh.policy; let html = '', len = 0; const ch = s.view.childNodes; for(let i = ch.length - 1; i >= 0 && len < 60000; i--){ const h = ch[i].outerHTML || ''; len += h.length; html = h + html; } d.html = html; ss.set('shp-sess-' + n, JSON.stringify(d)); } ui.tabsSave = ui.tabs.map(t => ({path: t.path, machine: t.machine})); ss.set('shp-ui', JSON.stringify({mode: ui.mode, shell: ui.shell, collapsed: ui.collapsed, tabs: ui.tabs.map(t => ({path: t.path, machine: t.machine, text: t.dirty ? t.text : null, dirty: t.dirty})), active: ui.active})); }
// ---------- dialogs ----------
function dialog(title, opts){ return new Promise(res => { const ov = el('div', 'overlay'); const box = el('div', 'dlg'); box.appendChild(el('h3', null, title)); let inpEl = null; if(opts.msg) box.appendChild(el('p', null, opts.msg)); if(opts.input !== undefined){ inpEl = el('input'); inpEl.value = opts.input; inpEl.spellcheck = false; box.appendChild(inpEl); } const row = el('div', 'row'); const ok = el('button', 'btn pri', opts.ok || 'OK'), no = el('button', 'btn', 'Cancel'); row.append(no, ok); box.appendChild(row); ov.appendChild(box); document.body.appendChild(ov); const done = v => { ov.remove(); res(v); }; ok.onclick = () => done(inpEl ? inpEl.value.trim() : true); no.onclick = () => done(null); ov.onclick = e => { if(e.target === ov) done(null); }; box.onkeydown = e => { if(e.key === 'Enter') ok.click(); if(e.key === 'Escape') no.click(); }; (inpEl || ok).focus(); if(inpEl) inpEl.select(); }); }
// ---------- code mode ----------
const curMachine = () => SHELLS[ui.shell].machine; const curFS = () => machines[curMachine()];
const homeOf = () => ({linux: '/home/user', mac: '/Users/user', win: '/C:/Users/user'}[curMachine()]);
const isWin = () => curMachine() === 'win';
const showPath = p => isWin() ? p.replace(/^\//, '').replace(/\//g, '\\') : p;
let selected = null;
function refreshTree(){ const fs = curFS(); const root = $('#tree'); root.innerHTML = ''; const rootPath = isWin() ? '/C:' : '/';
  const draw = (p, depth, host) => { let names; try { names = fs.list(p); } catch(e){ return; } names.sort((a, b) => { const da = fs.isDir(p + '/' + a), db = fs.isDir(p + '/' + b); return da !== db ? (da ? -1 : 1) : a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
    for(const k of names){ const cp = (p === '/' ? '' : p) + '/' + k; const d = fs.isDir(cp); const row = el('div', 'node' + (selected === cp ? ' sel' : '')); row.style.paddingLeft = (6 + depth * 12) + 'px'; const open = ui.collapsed[curMachine() + cp] === false || (ui.collapsed[curMachine() + cp] === undefined && (homeOf() + '/').startsWith(cp + '/')); row.textContent = (d ? (open ? '▾ ' : '▸ ') : '  ') + k + (d ? '' : ''); if(!d) row.classList.add('file'); row.onclick = () => { selected = cp; if(d){ ui.collapsed[curMachine() + cp] = !open ? false : true; refreshTree(); } else { openFile(cp); $('#side').classList.remove('open'); } refreshTree(); }; host.appendChild(row); if(d && open) draw(cp, depth + 1, host); } };
  draw(rootPath, 0, root); }
const langOf = path => { const n = path.split('/').pop().toLowerCase(); const m = /\.([a-z0-9]+)$/.exec(n); const e = m ? m[1] : ''; if(e === 'csh' || e === 'tcsh' || n === '.cshrc') return 'csh'; if(e === 'sh' || e === 'bash' || e === 'zsh' || e === 'ksh' || n === '.bashrc' || n === '.zshrc' || n === '.profile') return 'sh'; if(e === 'bat' || e === 'cmd') return 'bat'; if(e === 'ps1' || e === 'psm1') return 'ps1'; if(e === 'json') return 'json'; if(e === 'md') return 'md'; if(e === 'js') return 'js'; if(e === 'py') return 'py'; if(n === '.gitconfig' || n === '.gitignore' || e === 'ini' || e === 'cfg' || e === 'conf') return 'ini'; return 'plain'; };
async function openFile(p){ const fs = curFS(); if(!fs.isFile(p)) return; const m = curMachine(); let i = ui.tabs.findIndex(t => t.path === p && t.machine === m); if(i < 0){ ui.tabs.push({path: p, machine: m, text: fs.read(p), dirty: false}); i = ui.tabs.length - 1; } ui.active = i; renderTabs(); loadActive(); }
async function openInEditor(path, s){ const fs = s.fs; setMode('code'); if(!path){ const n = await dialog('New file', {input: 'untitled.txt', ok: 'Create'}); if(!n) return; path = s.sh.P ? s.sh.P(n) : fs.resolve(s.sh.cwd, n); } if(!fs.exists(path)){ try { fs.write(path, ''); } catch(e){ await dialog('Cannot create file', {msg: 'The folder does not exist: ' + showPath(path)}); return; } } selected = path; ui.collapsed[SHELLS[s.name].machine + path.split('/').slice(0, -1).join('/')] = false; ui.edit_hint = true; await openFile(path); refreshTree(); }
function renderTabs(){ const t = $('#edtabs'); t.innerHTML = ''; const m = curMachine(); ui.tabs.forEach((tb, i) => { if(tb.machine !== m) return; const b = el('div', 'etab' + (i === ui.active ? ' on' : '')); b.append(el('span', null, tb.path.split('/').pop() + (tb.dirty ? ' ●' : ''))); const x = el('b', null, '×'); x.onclick = async ev => { ev.stopPropagation(); if(tb.dirty && !(await dialog('Unsaved changes', {msg: tb.path.split('/').pop() + ' has unsaved changes. Close without saving?', ok: 'Close'}))) return; ui.tabs.splice(i, 1); if(ui.active >= ui.tabs.length) ui.active = ui.tabs.length - 1; renderTabs(); loadActive(); schedule(); }; b.appendChild(x); b.onclick = () => { ui.active = i; renderTabs(); loadActive(); }; t.appendChild(b); }); }
function activeTab(){ const t = ui.tabs[ui.active]; return t && t.machine === curMachine() ? t : null; }
function loadActive(){ const t = activeTab(); const ta = $('#editor'); $('#epath').textContent = t ? showPath(t.path) : '(no file open — pick one on the left or use New file)'; ['bSave', 'bRun', 'bRen', 'bDel'].forEach(id => $('#' + id).disabled = !t); ta.disabled = !t; if(!t){ ta.value = ''; hl(); return; } const fs = curFS(); if(!t.dirty && fs.isFile(t.path)) t.text = fs.read(t.path); ta.value = t.text; $('#lang').textContent = langOf(t.path); hl(); }
function hl(){ const t = activeTab(); const ta = $('#editor'); const lang = t ? langOf(t.path) : 'plain'; $('#hl').innerHTML = highlight(lang, ta.value) + '\n'; const n = ta.value.split('\n').length; let g = ''; for(let i = 1; i <= n; i++) g += i + '\n'; $('#gutter').textContent = g; syncScroll(); }
function syncScroll(){ const ta = $('#editor'); $('#hl').style.transform = 'translate(' + (-ta.scrollLeft) + 'px,' + (-ta.scrollTop) + 'px)'; $('#gutter').style.transform = 'translateY(' + (-ta.scrollTop) + 'px)'; }
function saveActive(){ const t = activeTab(); if(!t) return; t.text = $('#editor').value; curFS().write(t.path, t.text); t.dirty = false; renderTabs(); schedule(); flash('Saved ' + t.path.split('/').pop()); }
function flash(msg){ const f = $('#flash'); f.textContent = msg; f.classList.add('on'); clearTimeout(flash.t); flash.t = setTimeout(() => f.classList.remove('on'), 1600); }
function onEdit(){ const t = activeTab(); if(!t) return; t.text = $('#editor').value; if(!t.dirty){ t.dirty = true; renderTabs(); } hl(); schedule(); }
function onEditorKey(e){ const ta = e.target; if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's'){ e.preventDefault(); saveActive(); return; }
  if(e.key === 'Tab'){ e.preventDefault(); const a = ta.selectionStart, b = ta.selectionEnd; ta.setRangeText('  ', a, b, 'end'); onEdit(); return; }
  if(e.key === 'Enter'){ const a = ta.selectionStart; const line = ta.value.slice(0, a).split('\n').pop(); const ind = /^\s*/.exec(line)[0]; e.preventDefault(); ta.setRangeText('\n' + ind, a, ta.selectionEnd, 'end'); onEdit(); return; } }
async function newNode(dir){ const fs = curFS(); let base = selected ? (fs.isDir(selected) ? selected : selected.split('/').slice(0, -1).join('/')) : homeOf(); if(!base) base = homeOf(); const defaults = {sh: 'script.sh', bat: 'script.bat', ps1: 'script.ps1'}; const n = await dialog(dir ? 'New folder' : 'New file', {msg: 'Created inside ' + showPath(base), input: dir ? 'folder' : defaults[SHELLS[ui.shell].lang], ok: 'Create'}); if(!n) return; if(/[\\\/:*?"<>|]/.test(n)){ await dialog('Invalid name', {msg: 'A name cannot contain \\ / : * ? " < > |'}); return; } const p = base + '/' + n; if(fs.exists(p)){ await dialog('Already exists', {msg: n + ' already exists here.'}); return; } if(dir) fs.mkdir(p, true); else { let body = ''; if(/\.sh$/.test(n)) body = '#!/bin/' + (SHELLS[ui.shell].machine === 'mac' ? 'zsh' : 'bash') + '\n'; else if(/\.bat$/.test(n)) body = '@echo off\r\n'; fs.write(p, body); if(/\.sh$/.test(n)) { try { fs.get(p).x = true; } catch(e){} } } selected = p; if(!dir) await openFile(p); refreshTree(); schedule(); }
async function renameNode(){ const fs = curFS(); const p = selected || (activeTab() && activeTab().path); if(!p) return; const old = p.split('/').pop(); const n = await dialog('Rename', {input: old, ok: 'Rename'}); if(!n || n === old) return; if(/[\\\/:*?"<>|]/.test(n)){ await dialog('Invalid name', {msg: 'A name cannot contain \\ / : * ? " < > |'}); return; } const np = p.split('/').slice(0, -1).join('/') + '/' + n; if(fs.exists(np)){ await dialog('Already exists', {msg: n + ' already exists.'}); return; } fs.move(p, np); ui.tabs.forEach(t => { if(t.machine === curMachine() && (t.path === p || t.path.startsWith(p + '/'))) t.path = np + t.path.slice(p.length); }); selected = np; renderTabs(); loadActive(); refreshTree(); schedule(); }
async function deleteNode(){ const fs = curFS(); const p = selected || (activeTab() && activeTab().path); if(!p) return; if(!(await dialog('Delete', {msg: 'Delete ' + showPath(p) + (fs.isDir(p) ? ' and everything inside it?' : '?'), ok: 'Delete'}))) return; fs.rm(p, true); ui.tabs = ui.tabs.filter(t => !(t.machine === curMachine() && (t.path === p || t.path.startsWith(p + '/')))); ui.active = ui.tabs.length - 1; selected = null; renderTabs(); loadActive(); refreshTree(); schedule(); }
async function runActive(){ const t = activeTab(); if(!t) return; saveActive(); const lang = langOf(t.path); const m = curMachine(); const file = t.path; let target = null, cmd = null; const rel = base => { const s = sessions[target]; const sh = s.sh; return base; };
  if(lang === 'sh' || lang === 'csh'){ if(m === 'win'){ await dialog('Cannot run here', {msg: 'Shell scripts (.sh, .csh) run in the Linux/macOS tabs (Bash, sh, ksh, csh, Terminal). Windows files are .bat (CMD) and .ps1 (PowerShell).'}); return; } if(lang === 'csh') target = 'csh'; else target = ['bash', 'sh', 'ksh', 'zsh'].includes(ui.shell) ? ui.shell : (m === 'mac' ? 'zsh' : 'bash'); if(m === 'mac' && target !== 'zsh') target = 'zsh'; if(m !== 'mac' && target === 'zsh') target = 'bash'; cmd = (target === 'csh' ? 'csh ' : target + ' ') + q(file); }
  else if(lang === 'bat'){ if(m !== 'win'){ await dialog('Cannot run here', {msg: '.bat files run in the CMD tab (Windows machine).'}); return; } target = 'cmd'; cmd = '"' + showPath(file) + '"'; }
  else if(lang === 'ps1'){ if(m !== 'win'){ await dialog('Cannot run here', {msg: '.ps1 files run in the PowerShell tab (Windows machine).'}); return; } target = 'ps'; cmd = "powershell -ExecutionPolicy Bypass -File '" + showPath(file) + "'"; }
  else { await dialog('Cannot run this file', {msg: 'The playground runs .sh, .bat and .ps1 scripts. This is a ' + lang + ' file — you can still edit and save it, and print it with cat / type / Get-Content.'}); return; }
  switchShell(target); setMode('term'); const s = sessions[target]; if(s.running) return; if(target === 'ps'){ s.sh.bypassOnce = true; write(s, '\x1b[33m# Run button: execution policy bypassed for this one run\x1b[0m\n'); try { await programmatic(s, ["& '" + showPath(file) + "'"]); } finally { s.sh.bypassOnce = false; } } else await programmatic(s, [cmd]); }
const q = p => /[\s'"$]/.test(p) ? "'" + p.replace(/'/g, "'\\''") + "'" : p;
// ---------- highlighting ----------
const KW = {
  sh: ['if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'in', 'function', 'select', 'return', 'exit', 'break', 'continue', 'foreach', 'end', 'endif', 'endsw', 'switch', 'breaksw', 'setenv', 'unsetenv', 'repeat', 'print', 'whence', 'local', 'export', 'readonly', 'declare', 'typeset', 'set', 'unset', 'source', 'alias', 'shift', 'trap', 'eval', 'exec'],
  bat: ['if', 'else', 'for', 'in', 'do', 'goto', 'call', 'exit', 'set', 'setlocal', 'endlocal', 'enabledelayedexpansion', 'echo', 'not', 'exist', 'defined', 'errorlevel', 'equ', 'neq', 'lss', 'leq', 'gtr', 'geq', 'shift', 'pause', 'title', 'cls', 'cd', 'mkdir', 'md', 'rd', 'del', 'copy', 'move', 'type', 'dir', 'start', 'rem', 'off', 'on'],
  ps1: ['if', 'elseif', 'else', 'foreach', 'for', 'while', 'do', 'until', 'switch', 'function', 'param', 'return', 'break', 'continue', 'try', 'catch', 'finally', 'throw', 'in', 'begin', 'process', 'end', 'filter', 'exit'],
  js: ['const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'new', 'class', 'extends', 'import', 'export', 'from', 'async', 'await', 'try', 'catch', 'finally', 'throw', 'true', 'false', 'null', 'undefined', 'this', 'typeof'],
  py: ['def', 'class', 'return', 'if', 'elif', 'else', 'for', 'while', 'in', 'import', 'from', 'as', 'try', 'except', 'finally', 'raise', 'with', 'lambda', 'pass', 'break', 'continue', 'True', 'False', 'None', 'and', 'or', 'not', 'is']
};
const kw = a => '\\b(?:' + a.join('|') + ')\\b';
const RULES = {
  sh: [['sh', '^#![^\\n]*'], ['c', '#[^\\n]*'], ['s', '"(?:\\\\.|[^"\\\\])*"|\'[^\']*\''], ['v', '\\$(?:\\{[^}]*\\}|\\(\\(|\\(|[A-Za-z_][\\w]*|[0-9@#?*!$-])'], ['k', kw(KW.sh)], ['n', '\\b\\d+\\b'], ['o', '[|&;<>]+|\\[\\[|\\]\\]|\\(\\(|\\)\\)'], ['f', '(?<=^|[|;&(]\\s*)[A-Za-z_./-][\\w./-]*(?=\\s|$)']],
  bat: [['c', '(?:^|(?<=\\n))[ \\t]*(?:rem\\b|::)[^\\n]*'], ['l', '(?:^|(?<=\\n))[ \\t]*:[A-Za-z_][\\w]*'], ['s', '"[^"\\n]*"'], ['v', '%%?~?[\\w]+|%[^%\\s]+%|![^!\\s]+!'], ['k', '(?i:' + kw(KW.bat) + ')'], ['n', '\\b\\d+\\b'], ['o', '[|&<>()]+|@|/[A-Za-z]\\b']],
  ps1: [['c', '<#[\\s\\S]*?#>|#[^\\n]*'], ['s', '"(?:`.|[^"`])*"|\'(?:\'\'|[^\'])*\''], ['v', '\\$(?:\\{[^}]*\\}|(?:env:|global:|script:)?[\\w?_]+)'], ['t', '\\[[A-Za-z][\\w.\\[\\]]*\\]'], ['k', '(?i:' + kw(KW.ps1) + ')'], ['f', '\\b[A-Z][A-Za-z]+-[A-Za-z]+\\b'], ['p', '(?<=\\s)-[A-Za-z]\\w*'], ['n', '\\b\\d+(?:\\.\\d+)?\\b'], ['o', '[|;=+*/%<>!]+']],
  json: [['pk', '"(?:\\\\.|[^"\\\\])*"(?=\\s*:)'], ['s', '"(?:\\\\.|[^"\\\\])*"'], ['n', '-?\\b\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b'], ['k', '\\b(?:true|false|null)\\b']],
  md: [['k', '(?:^|(?<=\\n))#{1,6} [^\\n]*'], ['s', '`[^`\\n]*`'], ['v', '\\*\\*[^*\\n]+\\*\\*'], ['f', '\\[[^\\]\\n]*\\]\\([^)\\n]*\\)'], ['o', '(?:^|(?<=\\n))\\s*(?:[-*+]|\\d+\\.) ']],
  js: [['c', '//[^\\n]*|/\\*[\\s\\S]*?\\*/'], ['s', '`(?:\\\\.|[^`\\\\])*`|"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\''], ['k', kw(KW.js)], ['n', '\\b\\d+(?:\\.\\d+)?\\b']],
  py: [['c', '#[^\\n]*'], ['s', '"""[\\s\\S]*?"""|"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\''], ['k', kw(KW.py)], ['n', '\\b\\d+(?:\\.\\d+)?\\b']],
  ini: [['c', '[#;][^\\n]*'], ['k', '(?:^|(?<=\\n))\\[[^\\]\\n]*\\]'], ['v', '(?:^|(?<=\\n))[ \\t]*[\\w.-]+(?=[ \\t]*=)'], ['s', '"[^"\\n]*"']],
  plain: []
};
const COMPILED = {};
RULES.csh = RULES.sh;
function highlight(lang, text){ const rules = RULES[lang] || []; const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); if(!rules.length) return esc(text); let re = COMPILED[lang]; if(!re){ try { re = COMPILED[lang] = new RegExp(rules.map(r => '(' + r[1] + ')').join('|'), 'gm'); } catch(e){ re = COMPILED[lang] = null; } } if(!re) return esc(text); re.lastIndex = 0; let out = '', last = 0, m; while((m = re.exec(text))){ if(m[0] === ''){ re.lastIndex++; continue; } let gi = 1; while(m[gi] === undefined) gi++; out += esc(text.slice(last, m.index)) + '<span class="h-' + rules[gi - 1][0] + '">' + esc(m[0]) + '</span>'; last = m.index + m[0].length; } return out + esc(text.slice(last)); }
// ---------- init ----------
function measureCols(){ const out = $('#termscroll'); const probe = el('span', 'probe', 'MMMMMMMMMM'); probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;font:inherit'; out.appendChild(probe); const w = probe.getBoundingClientRect().width / 10 || 8; probe.remove(); const cols = Math.max(30, Math.floor((out.clientWidth - 20) / w)); for(const n in sessions) sessions[n].io.cols = cols; }
async function init(){
  buildTabs(); const first = ui.shell; switchShell(first); updateHint();
  // restore editor tabs
  try { const d = JSON.parse(ss.get('shp-ui') || '{}'); ui.tabs = (d.tabs || []).filter(t => machines[t.machine] && machines[t.machine].isFile(t.path)).map(t => ({path: t.path, machine: t.machine, text: t.dirty && t.text !== null ? t.text : machines[t.machine].read(t.path), dirty: !!t.dirty})); ui.active = Math.min(d.active === undefined ? -1 : d.active, ui.tabs.length - 1); } catch(e){ ui.tabs = []; ui.active = -1; }
  const i = inp(); i.addEventListener('keydown', onKey); $('#termscroll').addEventListener('mouseup', () => { if(!String(getSelection())) focusInput(); }); $('#termscroll').addEventListener('touchend', () => setTimeout(() => { if(!String(getSelection())) focusInput(); }, 0));
  $('#bTerm').onclick = () => setMode('term'); $('#bCode').onclick = () => setMode('code'); $('#bBack').onclick = () => setMode('term');
  $('#bNew').onclick = () => newNode(false); $('#bDir').onclick = () => newNode(true); $('#bSave').onclick = saveActive; $('#bRen').onclick = renameNode; $('#bDel').onclick = deleteNode; $('#bRun').onclick = runActive;
  $('#bFiles').onclick = () => $('#side').classList.toggle('open'); $('#bCloseSide').onclick = () => $('#side').classList.remove('open');
  $('#bReset').onclick = async () => { if(await dialog('Reset playground', {msg: 'This deletes all files you created and all terminal history in this tab, and restores the starting files.', ok: 'Reset'})){ Object.keys(sessionStorage).filter(k => k.startsWith('shp-')).forEach(k => ss.del(k)); location.reload(); } };
  $('#kbar').addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return; const k = b.dataset.k; const s = cur(); if(k === 'tab') complete(s); else if(k === 'up') onKey({key: 'ArrowUp', preventDefault(){}}); else if(k === 'down') onKey({key: 'ArrowDown', preventDefault(){}}); else if(k === 'c') interrupt(); else if(k === 'l'){ s.view.innerHTML = ''; showPrompt(); } focusInput(); });
  const ed = $('#editor'); ed.addEventListener('input', onEdit); ed.addEventListener('keydown', onEditorKey); ed.addEventListener('scroll', syncScroll);
  window.addEventListener('resize', measureCols); window.addEventListener('beforeunload', save); document.addEventListener('visibilitychange', () => { if(document.hidden) save(); });
  renderTabs(); setMode(ui.mode === 'code' ? 'code' : 'term'); measureCols();
  // pending lesson from docs
  const pj = ss.get('shp-pending'); if(pj){ ss.del('shp-pending'); try { const p = JSON.parse(pj); if(p.shell && SHELLS[p.shell]) switchShell(p.shell); setMode('term'); const s = cur(); const fs = s.fs; const home = s.sh.home; for(const f in (p.files || {})){ const path = f.startsWith('/') ? f : home + '/' + f; const dir = path.split('/').slice(0, -1).join('/'); if(dir && !fs.isDir(dir)) fs.mkdir(dir, true); fs.write(path, p.files[f]); if(p.exec && p.exec.includes(f)) { try { fs.get(path).x = true; } catch(e){} } } if(p.note) write(s, '\x1b[33m# ' + p.note + '\x1b[0m\n'); if(p.cmds && p.cmds.length) await programmatic(s, p.cmds); } catch(e){ console.error(e); } }
  showPrompt(); chrome(); if(ui.shell === 'git') gitPanel(cur()); window.__shp = {sessions, machines, ui, switchShell, setMode, openFile, dialog};
}
window.addEventListener('DOMContentLoaded', init);
})();
