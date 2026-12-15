const article = document.getElementById('document');
const comments = document.getElementById('comments');
const compose = document.getElementById('compose');
// A comment the agent has not picked up after this long offers the copy-to-agent fallback.
const STALE_MS = 30_000;
let state;
let current = { path: '', sha: '', html: '' };
let selected;
let mermaidPromise;
// The document HTML comes from the local server's markdown-it renderer with raw HTML disabled,
// so it is the only string allowed into an HTML sink. The CSP reports any other write.
const documentPolicy = window.trustedTypes?.createPolicy('paved-document', { createHTML: (html) => html });

function loadMermaid() {
  if (window.mermaid) return Promise.resolve(window.mermaid);
  if (!mermaidPromise) {
    mermaidPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/mermaid@12.2.0/dist/mermaid.min.js';
      script.integrity = 'sha384-8xUhuLNMjW/cI2Dacg3DR4WliYznvIg0LVG1stctThKD/YVrJFI9TNCFxft5NYgp';
      script.crossOrigin = 'anonymous';
      script.onload = () => resolve(window.mermaid);
      script.onerror = () => { mermaidPromise = null; reject(new Error('Mermaid could not be loaded.')); };
      document.head.append(script);
    });
  }
  return mermaidPromise;
}

const darkScheme = window.matchMedia('(prefers-color-scheme: dark)');

async function renderDiagrams(nodes) {
  try {
    // Keep each diagram's source so it can be drawn again when the color scheme changes.
    for (const node of nodes) {
      if (node.dataset.source === undefined) node.dataset.source = node.textContent;
      else { node.textContent = node.dataset.source; node.removeAttribute('data-processed'); }
    }
    const mermaid = await loadMermaid();
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: darkScheme.matches ? 'dark' : 'default' });
    await mermaid.run({ nodes });
  }
  catch { message('Um diagrama Mermaid não pôde ser renderizado.'); }
}

darkScheme.addEventListener('change', () => {
  const diagrams = article.querySelectorAll('pre.mermaid[data-source]');
  if (diagrams.length > 0) renderDiagrams([...diagrams]);
});

let messageTimer;
function message(text) {
  document.getElementById('message').textContent = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { document.getElementById('message').textContent = ''; }, 8000);
}

async function request(path, payload) {
  const response = await fetch(path, payload === undefined ? {} : {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || `HTTP ${response.status}`);
  return value;
}

function requestedPath() {
  const hash = decodeURIComponent(location.hash.slice(1));
  return state.documents.some((entry) => entry.path === hash) ? hash : state.documents[0]?.path;
}

function textRange(start, length) {
  const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let node;
  let offset = 0;
  let started = false;
  while ((node = walker.nextNode())) {
    const end = offset + node.textContent.length;
    if (!started && start < end) { range.setStart(node, start - offset); started = true; }
    if (started && start + length <= end) { range.setEnd(node, start + length - offset); return range; }
    offset = end;
  }
  return null;
}

const documentComments = () => state.review.comments.filter((entry) => entry.document === current.path);
const pending = () => state.review.comments.filter((entry) => entry.status !== 'resolved');

function highlights() {
  if (!window.CSS?.highlights) return;
  const all = article.textContent;
  const ranges = [];
  for (const comment of documentComments().filter((entry) => entry.status !== 'resolved')) {
    let position = all.slice(comment.offset, comment.offset + comment.quote.length) === comment.quote ? comment.offset : -1;
    if (position < 0) position = all.indexOf(comment.quote);
    if (position >= 0) {
      const range = textRange(position, comment.quote.length);
      if (range) ranges.push(range);
    }
  }
  CSS.highlights.set('paved-comments', new Highlight(...ranges));
}

const STATUS = {
  open: 'Enviado · aguardando o agente receber',
  received: 'Recebido pelo agente',
  working: 'Agente trabalhando neste comentário',
  resolved: 'Resolvido pelo agente',
};

function renderNavigation() {
  const folder = state.kind === 'folder';
  document.getElementById('navigation').hidden = !folder;
  document.getElementById('pager').hidden = !folder || state.documents.length < 2;
  const list = document.getElementById('documents');
  list.replaceChildren();
  for (const entry of state.documents) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = `#${encodeURIComponent(entry.path)}`;
    const prefix = state.target === '.' ? '' : `${state.target}/`;
    link.textContent = folder && entry.path.startsWith(prefix) ? entry.path.slice(prefix.length) : entry.path;
    if (entry.path === current.path) link.setAttribute('aria-current', 'page');
    item.append(link);
    if (entry.unresolved > 0) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = String(entry.unresolved);
      item.append(badge);
    }
    list.append(item);
  }
  const index = state.documents.findIndex((entry) => entry.path === current.path);
  document.getElementById('previous').disabled = index <= 0;
  document.getElementById('next').disabled = index < 0 || index >= state.documents.length - 1;
}

function renderComments() {
  comments.replaceChildren();
  const here = documentComments();
  const open = here.filter((entry) => entry.status !== 'resolved').length;
  const total = pending().length;
  document.getElementById('count').textContent = state.kind === 'folder'
    ? `${open} aqui · ${total} no total` : `${open} pendente${open === 1 ? '' : 's'}`;
  for (const comment of here.toReversed()) {
    const card = document.createElement('section');
    card.className = `comment ${comment.status}`;
    const quote = document.createElement('blockquote');
    quote.textContent = comment.quote;
    const body = document.createElement('p');
    body.textContent = comment.body;
    const status = document.createElement('span');
    status.className = `status ${comment.status}`;
    status.textContent = STATUS[comment.status];
    card.append(quote, body, status);
    if (comment.reply) {
      const reply = document.createElement('p');
      reply.className = 'reply';
      reply.textContent = comment.reply;
      card.append(reply);
    }
    comments.append(card);
  }
  highlights();
}

function renderHandoff() {
  const waiting = pending();
  const stale = waiting.some((entry) => entry.status === 'open' && Date.now() - Date.parse(entry.created_at) > STALE_MS);
  const show = waiting.length > 0 && (!state.watching || stale);
  document.getElementById('handoff').hidden = !show;
  if (show) {
    document.getElementById('handoff-reason').textContent = state.watching
      ? 'O agente ainda não pegou alguns comentários. Copie o prompt e cole no terminal do agente.'
      : 'O agente não está acompanhando esta revisão. Copie o prompt e cole no terminal do agente (Claude, Codex ou outro).';
  }
}

function handoffPrompt() {
  const lines = [
    `Aplique os comentários de revisão do preview do Paved em \`${state.target}\`.`,
    'Para cada comentário: rode `paved preview working ' + state.target + ' <id> --json`, altere o documento indicado,'
      + ' e depois rode `paved preview resolve ' + state.target + ' <id> --reply "<o que mudou>" --json`.',
    'Não invente informação; se um comentário pedir algo que o repositório e a conversa não sustentam, pergunte.',
    `Ao terminar, continue a revisão com \`paved preview wait ${state.target} ${state.review.revision} --json\` sem encerrar o turno.`,
    '',
  ];
  for (const comment of pending()) {
    lines.push(`- id: ${comment.id}`, `  documento: ${comment.document}`, `  trecho: "${comment.quote.replace(/\s+/g, ' ')}"`,
      `  comentário: ${comment.body.replace(/\n/g, '\n  ')}`, '');
  }
  return lines.join('\n');
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

async function refresh() {
  try {
    state = await request('/api/state');
    document.getElementById('connection').textContent = state.watching ? 'Conectado · agente acompanhando' : 'Conectado · agente não está acompanhando';
    document.getElementById('target').textContent = state.target;
    const path = requestedPath();
    const entry = state.documents.find((item) => item.path === path);
    if (entry && (entry.path !== current.path || entry.sha !== current.sha)) {
      const changedDocument = entry.path !== current.path;
      current = await request(`/api/document?path=${encodeURIComponent(entry.path)}`);
      article.innerHTML = documentPolicy ? documentPolicy.createHTML(current.html) : current.html;
      const diagrams = article.querySelectorAll('pre.mermaid');
      // Not awaited: a slow or unreachable CDN must not hold up the next state poll.
      if (diagrams.length > 0) renderDiagrams(diagrams);
      for (const link of article.querySelectorAll('a')) { link.rel = 'noreferrer noopener'; link.target = '_blank'; }
      compose.hidden = true;
      if (changedDocument) window.scrollTo(0, 0);
    }
    document.getElementById('filename').textContent = current.path;
    document.getElementById('version').textContent = current.sha ? `Versão ${current.sha.slice(0, 8)}` : '';
    renderNavigation();
    renderComments();
    renderHandoff();
  } catch (error) {
    document.getElementById('connection').textContent = 'Desconectado';
    message(error.message);
  }
}

function go(step) {
  const index = state.documents.findIndex((entry) => entry.path === current.path);
  const target = state.documents[index + step];
  if (target) location.hash = encodeURIComponent(target.path);
}

function captureSelection() {
  if (!state || !current.path) return;
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !article.contains(selection.anchorNode) || !article.contains(selection.focusNode)) return;
  const range = selection.getRangeAt(0);
  const raw = range.toString();
  const quote = raw.trim();
  if (!quote || quote.length > 4000) return;
  const before = document.createRange();
  before.selectNodeContents(article);
  before.setEnd(range.startContainer, range.startOffset);
  const offset = before.toString().length + raw.length - raw.trimStart().length;
  const full = article.textContent;
  selected = { document: current.path, quote, prefix: full.slice(Math.max(0, offset - 80), offset),
    suffix: full.slice(offset + quote.length, offset + quote.length + 80), offset, document_sha256: current.sha };
  document.getElementById('selection-quote').textContent = quote;
  compose.hidden = false;
  document.getElementById('comment-body').focus();
}

// Pointer covers mouse, pen and touch. Keyboard selections (Shift + arrows with caret browsing)
// fire keyup on whatever has focus, so listen on the document; captureSelection checks the range.
article.addEventListener('pointerup', captureSelection);
// Touch selections can end without pointerup (long press cancels the pointer stream, and
// dragging the selection handles fires no pointer events on the article), so also react to
// selectionchange once it settles, unless a pointer is still down or the user is typing a comment.
let pointerDown = false;
let shiftDown = false; // a keyboard selection in progress; the Shift keyup handler captures it
let selectionTimer;
document.addEventListener('keydown', (event) => { if (event.key === 'Shift') shiftDown = true; });
window.addEventListener('blur', () => { shiftDown = false; pointerDown = false; });
article.addEventListener('pointerdown', () => { pointerDown = true; });
document.addEventListener('pointerup', () => { pointerDown = false; });
document.addEventListener('pointercancel', () => { pointerDown = false; });
document.addEventListener('selectionchange', () => {
  clearTimeout(selectionTimer);
  selectionTimer = setTimeout(() => {
    if (!pointerDown && !shiftDown && !compose.contains(document.activeElement)) captureSelection();
  }, 500);
});
document.addEventListener('keyup', (event) => {
  if (event.key !== 'Shift') return;
  shiftDown = false;
  if (!compose.contains(event.target)) captureSelection();
});

document.getElementById('cancel-comment').addEventListener('click', () => { compose.hidden = true; });
document.getElementById('send-comment').addEventListener('click', async () => {
  try {
    const body = document.getElementById('comment-body').value.trim();
    await request('/api/comments', { ...selected, body });
    compose.hidden = true;
    document.getElementById('comment-body').value = '';
    message(state.watching ? 'Comentário enviado. Acompanhe o status: recebido, trabalhando, resolvido.'
      : 'Comentário salvo, mas o agente não está acompanhando. Use "Copiar prompt para o agente" e cole no terminal.');
    await refresh();
  } catch (error) { message(error.message); }
});
document.getElementById('copy-prompt').addEventListener('click', async () => {
  const prompt = handoffPrompt();
  const fallback = document.getElementById('prompt-fallback');
  if (await copy(prompt)) {
    fallback.hidden = true;
    message('Prompt copiado. Cole no terminal do agente.');
    return;
  }
  fallback.value = prompt;
  fallback.hidden = false;
  fallback.focus();
  fallback.select();
  message('Não foi possível copiar automaticamente. O prompt está selecionado abaixo; copie e cole no terminal do agente.');
});
document.getElementById('previous').addEventListener('click', () => go(-1));
document.getElementById('next').addEventListener('click', () => go(1));
window.addEventListener('hashchange', refresh);
const POLL_MS = 1500;
let pollTimer;
async function poll() {
  clearTimeout(pollTimer);
  await refresh();
  // A hidden tab stops polling; visibilitychange refreshes as soon as it is shown again.
  clearTimeout(pollTimer);
  if (!document.hidden) pollTimer = setTimeout(poll, POLL_MS);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); else clearTimeout(pollTimer); });
poll();
