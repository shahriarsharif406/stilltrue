import { approve, gate, propose, sameAction } from './src/engine.mjs';
import { scenarios } from './src/scenarios.mjs';
import { practice } from './src/practice.mjs';
import { applyChange } from './src/compare.mjs';

const $ = (id) => document.getElementById(id);
const el = (tag, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
const words = { eq: 'is', neq: 'is not', lte: 'is at most', gte: 'is at least', in: 'is one of' };
let s, proposal, approval, changes;

const label = (path) => s.fields.find((f) => f.path === path).label;
const show = (v) => Array.isArray(v) ? v.join(' / ') : String(v);
const describe = (a) => `${a.tool.replaceAll('_', ' ')}: ${Object.entries(a.args).map(([k, v]) => `${k} ${v}`).join(', ')}`;
const world = () => applyChange(s.world, [...changes]);

function slab(word, cls = '') { $('stamp').textContent = word; $('slab').className = cls; }

function choose(next) {
  s = next; proposal = approval = null; changes = new Map();
  for (const b of $('scenarios').children) b.setAttribute('aria-pressed', String(b.dataset.id === s.id));
  $('task').textContent = s.task;
  $('mode').textContent = '';
  for (const id of ['pillars', 'conditions', 'outcome', 'trace', 'changes']) $(id).replaceChildren();
  $('actionText').textContent = 'No request yet';
  $('later').hidden = true; $('ask').disabled = false; $('yes').disabled = $('run').disabled = true;
  slab('WAITING');
}

// Live agents when a server with a key is there; otherwise the clearly labelled stand-in.
async function getProposal() {
  try {
    const r = await fetch('api/agent', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scenario: s.id, changes: [...changes] }), signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const p = await r.json();
    return { p, mode: `Live Gemini agents${p.cached ? ' (saved from the last 10 minutes)' : ''}` };
  } catch (e) {
    const why = e.message === 'HTTP 502' ? ' (the live model did not answer)' : '';
    if (!s.truth(world())) return { p: { action: { tool: 'none', args: {} }, conditions: [], policySaysStop: true }, mode: `Practice mode: rules, not AI${why}` };
    return { p: await propose(s, world(), practice), mode: `Practice mode: rules standing in for the AI agents${why}` };
  }
}

async function ask() {
  const mine = s;
  $('ask').disabled = true; slab('THINKING');
  const { p, mode } = await getProposal();
  if (mine !== s) return;
  $('mode').textContent = mode;
  $('outcome').replaceChildren();
  $('pillars').replaceChildren(); $('conditions').replaceChildren();
  if (p.policySaysStop || p.action.tool === 'none') {
    $('actionText').textContent = 'With these facts the agent should not act';
    slab('NO ASK', 'void'); $('later').hidden = false; $('ask').disabled = false; return;
  }
  proposal = p; approval = null;
  $('actionText').textContent = describe(p.action);
  p.conditions.forEach((c, i) => {
    const post = el('div', '', `pillar ${c.source}`); post.style.animationDelay = `${i * 90}ms`;
    post.append(el('i'), el('i'), el('i')); $('pillars').append(post);
    $('conditions').append(el('li', `${label(c.path)} ${words[c.op]} ${show(c.value)} · found by ${c.source}`, c.source));
  });
  $('trace').replaceChildren(...p.trace.map((t) => el('li', `${t.agent}: ${t.note}`)));
  slab('APPROVE?'); $('yes').disabled = false;
}

function yes() {
  approval = approve(proposal, world());
  slab('APPROVED', 'yes'); $('yes').disabled = true; $('run').disabled = false; $('later').hidden = false;
}

function facts() {
  $('changes').replaceChildren(...s.fields.map((f) => {
    const row = el('label', '', 'fact'), select = el('select');
    const start = f.path.split('.').reduce((v, k) => v[k], s.world);
    f.values.forEach((v, i) => select.append(new Option(String(v), i, v === start, v === (changes.get(f.path) ?? start))));
    select.onchange = () => {
      changes.set(f.path, f.values[select.value]);
      if (!approval) { $('ask').disabled = false; return; }
      // Pillars react at once; the action itself only stops when Run is pressed.
      approval.conditions.forEach((c, i) => {
        const broken = gate({ ...approval, used: false, conditions: [c] }, world()).run === false;
        $('pillars').children[i].classList.toggle('broken', broken);
        $('conditions').children[i].classList.toggle('broken', broken);
      });
    };
    row.append(el('span', f.label), select); return row;
  }));
}

function run() {
  const now = world(), r = gate(approval, now), fine = sameAction(s.truth(now), approval.action);
  const card = (title, text, good) => { const d = el('div', '', good ? 'good' : 'bad'); d.append(el('h2', title), el('span', text)); return d; };
  const duel = el('div', '', 'duel');
  duel.append(
    card('Ordinary agent', fine ? 'Runs it. The policy still allows this.' : 'Runs it anyway. The policy no longer allows this.', fine),
    card('StillTrue', r.run ? (fine ? 'Runs it: every condition still holds.' : 'Ran it, and that was wrong. This change got past the Skeptic.')
      : `Stops. ${r.broken.map((b) => `${label(b.path)} was ${b.then}, now ${b.now}`).join('. ') || r.why}.${fine ? ' The policy would still allow it, so this stop was not needed.' : ''}`,
      r.run === fine));
  $('outcome').replaceChildren(duel);
  $('run').disabled = true;
  if (!r.run) {
    slab('VOID', 'void');
    const again = el('button', 'Ask again with the new facts');
    again.onclick = () => { approval = null; ask(); };
    $('outcome').append(again);
  } else slab('DONE', 'yes');
}

$('scenarios').append(...scenarios.map((x) => {
  const b = el('button', x.title); b.dataset.id = x.id; b.onclick = () => { choose(x); facts(); }; return b;
}));
$('ask').onclick = ask; $('yes').onclick = yes; $('run').onclick = run;
if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
  addEventListener('pointermove', (e) => $('world3d').style.setProperty('--spin', `${-30 + (e.clientX / innerWidth) * 36}deg`));
choose(scenarios[0]); facts();
