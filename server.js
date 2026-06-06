import express from 'express';
import { readFile, writeFile, readdir, unlink, stat, mkdir } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { existsSync, mkdirSync } from 'node:fs';

const app = express();
const PORT = process.env.PORT || 3456;
const NOTES_DIR = join(process.cwd(), 'notes');

app.use(express.json({ limit: '5mb' }));
app.use(express.static('public'));

if (!existsSync(NOTES_DIR)) mkdirSync(NOTES_DIR, { recursive: true });

/* ── Helpers ── */

function parseTags(content) {
  const tags = new Set();
  // Remove code blocks first
  const text = content.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  // Match #tag patterns (word chars after #, can include hyphens)
  const re = /(?<!\w)#([a-zA-Z][\w-]*)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    // Exclude markdown heading lines (lines starting with # + space)
    const lineStart = text.lastIndexOf('\n', m.index) + 1;
    const line = text.slice(lineStart, text.indexOf('\n', m.index) >= 0 ? text.indexOf('\n', m.index) : undefined);
    if (/^#+\s/.test(line.trim())) continue;
    tags.add(m[1]);
  }
  return [...tags];
}

async function scanNotes(dir, relativePath = '') {
  const entries = [];
  let items;
  try {
    items = await readdir(join(NOTES_DIR, relativePath), { withFileTypes: true });
  } catch {
    return entries;
  }
  for (const item of items) {
    const rel = relativePath ? `${relativePath}/${item.name}` : item.name;
    if (item.isDirectory()) {
      entries.push(...await scanNotes(dir, rel));
    } else if (item.isFile() && extname(item.name) === '.md') {
      const filePath = join(NOTES_DIR, rel);
      const s = await stat(filePath);
      const content = await readFile(filePath, 'utf-8');
      const head = content.trim().split('\n')[0] || '';
      const id = rel.replace(/\.md$/, '');
      const noteDir = relativePath || '';
      entries.push({
        id,
        title: head.replace(/^#+\s*/, '') || item.name.replace('.md', ''),
        preview: content.replace(/<[^>]*>/g, '').trim().slice(0, 120),
        tags: parseTags(content),
        dir: noteDir,
        filename: rel,
        mtime: s.mtimeMs,
      });
    }
  }
  return entries;
}

/* ── API Routes ── */

// List all notes
app.get('/api/notes', async (req, res) => {
  try {
    const tagFilter = req.query.tag;
    let notes = await scanNotes(NOTES_DIR);
    if (tagFilter) {
      notes = notes.filter(n => n.tags.includes(tagFilter));
    }
    notes.sort((a, b) => b.mtime - a.mtime);
    // Collect all unique tags
    const allTags = [...new Set(notes.flatMap(n => n.tags))].sort();
    res.json({ notes, tags: allTags });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get single note — wildcard route to support subdirs
app.get('/api/notes/*', async (req, res) => {
  try {
    const id = req.params[0].replace(/\.\./g, ''); // basic sanitize
    const content = await readFile(join(NOTES_DIR, `${id}.md`), 'utf-8');
    res.json({ id, content });
  } catch {
    res.status(404).json({ error: 'Note not found' });
  }
});

// Create / update note
app.post('/api/notes/*', async (req, res) => {
  try {
    const id = req.params[0].replace(/\.\./g, '');
    const filePath = join(NOTES_DIR, `${id}.md`);
    // Ensure parent dir exists
    const parent = dirname(filePath);
    if (!existsSync(parent)) mkdirSync(parent, { recursive: true });
    await writeFile(filePath, req.body.content, 'utf-8');
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete note
app.delete('/api/notes/*', async (req, res) => {
  try {
    const id = req.params[0].replace(/\.\./g, '');
    const filePath = join(NOTES_DIR, `${id}.md`);
    await unlink(filePath);
    res.json({ success: true });
  } catch {
    res.status(404).json({ error: 'Note not found' });
  }
});

app.listen(PORT, () => {
  console.log(`Notebook running at http://localhost:${PORT}`);
});
