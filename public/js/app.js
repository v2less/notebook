/* ── State ── */
const state = {
  notes: [],
  allTags: [],
  activeTag: null,
  currentId: null,
  currentDir: '',
  currentContent: '',
  dirty: false,
  viewMode: 'split',
  debounceTimer: null,
  titleToId: {},
  expandedDirs: new Set(),
};

/* ── DOM refs ── */
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

const noteList = $('#noteList');
const emptyState = $('#emptyState');
const editorView = $('#editorView');
const editor = $('#editor');
const previewPane = $('#previewPane');
const noteTitle = $('#noteTitle');
const dirBadge = $('#dirBadge');
const tagBar = $('#tagBar');
const btnNew = $('#btnNew');
const btnNewDir = $('#btnNewDir');
const btnSave = $('#btnSave');
const btnDelete = $('#btnDelete');
const btnSplit = $('#btnSplit');
const btnPreview = $('#btnPreview');
const btnTags = $('#btnTags');
const toast = $('#toast');
const modalContainer = $('#modalContainer');

/* ── Toast ── */
let toastTimer;
function showToast(msg, type = 'success') {
  clearTimeout(toastTimer);
  toast.textContent = msg;
  toast.className = `toast ${type} show`;
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
}

/* ── API ── */
async function api(method, path, body) {
  const opts = { method, headers: {} };
  if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const r = await fetch(path, opts);
  if (!r.ok) throw new Error((await r.json()).error || r.statusText);
  return r.json();
}

/* ── Helpers ── */
function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

function normalizeTitle(title) {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

/* ── Markdown rendering with wiki-links ── */
function renderMarkdown(md) {
  if (!md) return '<p style="color:var(--text-dim);">Start writing...</p>';

  // Process wiki-links: [[Note Title]] -> placeholder
  let processed = md.replace(/\[\[([^\]]+)\]\]/g, (match, title) => {
    const key = normalizeTitle(title);
    const id = state.titleToId[key];
    const cls = id ? 'wiki-link' : 'wiki-link missing';
    const dataId = id ? `data-id="${escapeHtml(id)}"` : '';
    return `<a href="#" class="${cls}" ${dataId}>${escapeHtml(title.trim())}</a>`;
  });

  const html = marked.parse(processed, { breaks: true });
  const div = document.createElement('div');
  div.innerHTML = html;
  div.querySelectorAll('pre code').forEach((block) => {
    try { hljs.highlightElement(block); } catch (_) {}
  });
  return div.innerHTML;
}

function updatePreview() {
  previewPane.innerHTML = renderMarkdown(editor.value);
}

/* ── Tag bar ── */
function updateTagBar() {
  if (!state.allTags.length) {
    tagBar.innerHTML = '';
    return;
  }
  let html = '';
  for (const tag of state.allTags) {
    const count = state.notes.filter(n => n.tags.includes(tag)).length;
    const active = tag === state.activeTag ? 'active' : '';
    html += `<span class="tag-chip ${active}" data-tag="${tag}">#${escapeHtml(tag)} <span class="count">${count}</span></span>`;
  }
  if (state.activeTag) {
    html += `<span class="tag-chip" data-tag="">✕ clear</span>`;
  }
  tagBar.innerHTML = html;
}

/* ── Note list with dir tree ── */
function updateNoteList() {
  if (!state.notes.length) {
    noteList.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-dim);font-size:13px;">No notes yet.</div>';
    return;
  }

  // Group notes by directory
  const groups = {};
  const rootNotes = [];
  for (const n of state.notes) {
    if (n.dir) {
      if (!groups[n.dir]) groups[n.dir] = [];
      groups[n.dir].push(n);
    } else {
      rootNotes.push(n);
    }
  }

  const dirs = Object.keys(groups).sort();
  let html = '';

  // Root notes (no dir)
  for (const n of rootNotes) {
    html += renderNoteItem(n);
  }

  // Grouped notes
  for (const dir of dirs) {
    const collapsed = state.expandedDirs.has(dir) ? '' : 'collapsed';
    html += `<div class="dir-section">
      <div class="dir-header" data-dir="${escapeHtml(dir)}">
        <span class="arrow ${collapsed}">&#9660;</span> 📁 ${escapeHtml(dir)}
      </div>
      <div class="dir-children ${collapsed}">`;
    for (const n of groups[dir]) {
      html += renderNoteItem(n);
    }
    html += `</div></div>`;
  }

  noteList.innerHTML = html;
}

function renderNoteItem(n) {
  const active = n.id === state.currentId ? 'active' : '';
  const tagsHtml = n.tags && n.tags.length
    ? `<div class="tags-row">${n.tags.map(t => `<span class="mini-tag">#${escapeHtml(t)}</span>`).join('')}</div>`
    : '';
  return `<div class="note-item ${active}" data-id="${n.id}">
    <div class="title">${escapeHtml(n.title || 'Untitled')}</div>
    <div class="preview">${escapeHtml(n.preview || '')}</div>
    ${tagsHtml}
    <button class="delete-btn" data-id="${n.id}" title="Delete">✕</button>
  </div>`;
}

/* ── Load notes ── */
async function loadNotes() {
  try {
    const query = state.activeTag ? `?tag=${encodeURIComponent(state.activeTag)}` : '';
    const data = await api('GET', `/api/notes${query}`);
    state.notes = data.notes;
    state.allTags = data.tags;

    // Build title→id map for wiki-links
    state.titleToId = {};
    for (const n of state.notes) {
      const key = normalizeTitle(n.title);
      state.titleToId[key] = n.id;
    }

    updateTagBar();
    updateNoteList();

    if (state.currentId && state.notes.some(n => n.id === state.currentId)) {
      // keep selected
    } else {
      closeEditor();
    }
  } catch (e) {
    showToast('Failed to load notes', 'error');
  }
}

/* ── Open note ── */
async function openNote(id) {
  try {
    const data = await api('GET', `/api/notes/${encodeURIComponent(id)}`);
    state.currentId = id;
    state.currentContent = data.content;
    editor.value = data.content;
    dirtyCheck();

    const firstLine = data.content.trim().split('\n')[0] || '';
    noteTitle.value = firstLine.replace(/^#+\s*/, '') || id.split('/').pop();

    // Show dir badge
    const note = state.notes.find(n => n.id === id);
    state.currentDir = note ? note.dir : '';
    if (state.currentDir) {
      dirBadge.textContent = `📁 ${state.currentDir}`;
      dirBadge.style.display = 'inline';
    } else {
      dirBadge.style.display = 'none';
    }

    showEditor();
    updatePreview();
    updateNoteList();
    const item = noteList.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (item) item.scrollIntoView({ block: 'nearest' });
  } catch (e) {
    showToast('Could not open note', 'error');
  }
}

function showEditor() {
  emptyState.style.display = 'none';
  editorView.style.display = 'flex';
}

function closeEditor() {
  state.currentId = null;
  state.currentDir = '';
  state.currentContent = '';
  editor.value = '';
  noteTitle.value = '';
  dirBadge.style.display = 'none';
  previewPane.innerHTML = '';
  emptyState.style.display = 'flex';
  editorView.style.display = 'none';
  updateNoteList();
}

function dirtyCheck() {
  state.dirty = editor.value !== state.currentContent;
  btnSave.textContent = state.dirty ? '💾 Save*' : '💾 Save';
}

/* ── Save ── */
async function saveNote() {
  if (!state.currentId) return;
  try {
    const content = editor.value;
    await api('POST', `/api/notes/${encodeURIComponent(state.currentId)}`, { content });
    state.currentContent = content;
    state.dirty = false;
    btnSave.textContent = '💾 Save';
    showToast('Saved');
    loadNotes();
  } catch (e) {
    showToast('Save failed', 'error');
  }
}

/* ── Create note ── */
async function createNote(dir) {
  const dirPrefix = dir ? `${dir}/` : '';
  const id = dirPrefix + 'note-' + Date.now();
  const content = `# Untitled\n\nStart writing...`;
  try {
    await api('POST', `/api/notes/${encodeURIComponent(id)}`, { content });
    await loadNotes();
    await openNote(id);
    showToast('New note created');
    editor.focus();
    editor.setSelectionRange(0, 0);
  } catch (e) {
    showToast('Could not create note', 'error');
  }
}

/* ── Delete ── */
async function deleteNote() {
  if (!state.currentId) return;
  if (!confirm('Delete this note?')) return;
  try {
    await api('DELETE', `/api/notes/${encodeURIComponent(state.currentId)}`);
    showToast('Note deleted');
    closeEditor();
    loadNotes();
  } catch (e) {
    showToast('Delete failed', 'error');
  }
}

/* ── View mode ── */
function setViewMode(mode) {
  state.viewMode = mode;
  btnSplit.classList.toggle('active', mode === 'split');
  btnPreview.classList.toggle('active', mode === 'preview');
  const ep = document.getElementById('editorPane');
  if (mode === 'preview') {
    ep.style.display = 'none';
    previewPane.style.flex = '1';
  } else {
    ep.style.display = 'block';
    previewPane.style.flex = '1';
  }
}

/* ── Modal ── */
function showModal(html) {
  modalContainer.innerHTML = `<div class="modal-overlay" id="modalOverlay"><div class="modal">${html}</div></div>`;
  const overlay = $('#modalOverlay');
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeModal();
  });
}

function closeModal() {
  modalContainer.innerHTML = '';
}

/* ── Tag edit modal ── */
function showTagEditor() {
  if (!state.currentId) return;
  const note = state.notes.find(n => n.id === state.currentId);
  const currentTags = note ? note.tags.join(', ') : '';
  showModal(`
    <h3>Edit Tags</h3>
    <label for="tagInput">Tags (comma-separated)</label>
    <input id="tagInput" value="${escapeHtml(currentTags)}" placeholder="e.g. project, ideas, journal">
    <p style="font-size:11px;color:var(--text-dim);margin:-8px 0 12px;">Tags are also parsed from #hashtags in your content</p>
    <div class="modal-actions">
      <button class="btn-icon" onclick="closeModal()">Cancel</button>
      <button class="btn-icon save-btn" id="applyTagsBtn">Apply</button>
    </div>
  `);
  $('#applyTagsBtn').addEventListener('click', () => {
    const input = $('#tagInput');
    // Tags from modal are written as #tags in the content frontmatter
    const tags = input.value.split(',').map(s => s.trim()).filter(Boolean);
    const tagLine = tags.map(t => `#${t}`).join(' ');
    // Insert at top of content after title
    const lines = editor.value.split('\n');
    let insertIdx = 0;
    // Skip blank lines after heading
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '' || lines[i].trim().startsWith('#')) {
        insertIdx = i;
      } else break;
    }
    // Remove existing tag lines (lines starting with just #tags and no other content)
    const filtered = [];
    let inHead = true;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (inHead && (line === '' || /^#[a-zA-Z]/.test(line))) {
        // Check if this is a pure tag line (only #hashtags)
        const tagsOnly = line.split(/\s+/).every(t => t.startsWith('#'));
        if (tagsOnly) continue;
      }
      inHead = false;
      filtered.push(lines[i]);
    }
    if (tagLine) {
      // Find first non-empty line after heading
      let spliceAt = 1;
      for (let i = 1; i < filtered.length; i++) {
        if (filtered[i].trim() === '') spliceAt = i + 1;
        else break;
      }
      filtered.splice(spliceAt, 0, '', tagLine);
    }
    editor.value = filtered.join('\n');
    updatePreview();
    dirtyCheck();
    closeModal();
  });
}

/* ── New folder modal ── */
function showNewFolderModal() {
  showModal(`
    <h3>New Folder</h3>
    <label for="folderName">Folder name</label>
    <input id="folderName" placeholder="e.g. projects/ideas">
    <p style="font-size:11px;color:var(--text-dim);margin:-8px 0 12px;">Nested folders supported: notes/recipes/italian</p>
    <div class="modal-actions">
      <button class="btn-icon" onclick="closeModal()">Cancel</button>
      <button class="btn-icon save-btn" id="createFolderBtn">Create & add note</button>
    </div>
  `);
  $('#createFolderBtn').addEventListener('click', () => {
    const name = $('#folderName').value.trim();
    if (!name) return;
    closeModal();
    createNote(name);
  });
}

/* ── Event listeners ── */

// Note list clicks (delegated)
noteList.addEventListener('click', (e) => {
  const delBtn = e.target.closest('.delete-btn');
  if (delBtn) {
    e.stopPropagation();
    const id = delBtn.dataset.id;
    if (confirm('Delete this note?')) {
      (async () => {
        await api('DELETE', `/api/notes/${encodeURIComponent(id)}`);
        if (state.currentId === id) closeEditor();
        showToast('Note deleted');
        loadNotes();
      })();
    }
    return;
  }

  const dirHeader = e.target.closest('.dir-header');
  if (dirHeader) {
    const dir = dirHeader.dataset.dir;
    if (state.expandedDirs.has(dir)) state.expandedDirs.delete(dir);
    else state.expandedDirs.add(dir);
    updateNoteList();
    return;
  }

  const item = e.target.closest('.note-item');
  if (item) {
    const id = item.dataset.id;
    if (id && id !== state.currentId) openNote(id);
  }
});

// Preview wiki-link clicks (delegated)
previewPane.addEventListener('click', (e) => {
  const link = e.target.closest('.wiki-link');
  if (link && link.dataset.id) {
    e.preventDefault();
    openNote(link.dataset.id);
  }
});

// Save
btnSave.addEventListener('click', saveNote);

// New note
btnNew.addEventListener('click', () => {
  if (state.currentDir) {
    createNote(state.currentDir);
  } else {
    createNote('');
  }
});

// New folder
btnNewDir.addEventListener('click', showNewFolderModal);

// Delete
btnDelete.addEventListener('click', deleteNote);

// View mode
btnSplit.addEventListener('click', () => setViewMode('split'));
btnPreview.addEventListener('click', () => setViewMode('preview'));

// Tags button
btnTags.addEventListener('click', showTagEditor);

// Tag bar (delegated)
tagBar.addEventListener('click', (e) => {
  const chip = e.target.closest('.tag-chip');
  if (!chip) return;
  const tag = chip.dataset.tag;
  state.activeTag = tag || null;
  loadNotes();
});

// Editor
editor.addEventListener('input', () => {
  updatePreview();
  dirtyCheck();
  clearTimeout(state.debounceTimer);
  state.debounceTimer = setTimeout(saveNote, 3000);
});

// Title editing
noteTitle.addEventListener('change', () => {
  const lines = editor.value.split('\n');
  if (lines[0] && lines[0].startsWith('#')) {
    lines[0] = '# ' + noteTitle.value;
  } else {
    lines.unshift('# ' + noteTitle.value);
  }
  editor.value = lines.join('\n');
  updatePreview();
  dirtyCheck();
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveNote(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'n') { e.preventDefault(); createNote(state.currentDir); }
  if (e.key === 'Escape') {
    if ($('#modalOverlay')) closeModal();
    else if (state.viewMode === 'preview') setViewMode('split');
  }
});

/* ── Init ── */
loadNotes();
