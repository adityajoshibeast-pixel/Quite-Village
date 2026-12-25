// node tools/host.mjs   Makes host/ from dist/ for artifact pages on claude.ai, without touching the tested program.
// That host hands out .bin and .glb files only to the owner of a page. So the three binary files travel as JSON text, and a few lines in
// front of the program turn them back when it asks for them. Decoders that no shipped file needs are left out.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SRC = path.join(ROOT, 'dist'), OUT = path.join(ROOT, 'host');
const SHIM = `<script>
/* This host gives binary files to the owner of a page only. They are delivered as JSON text and turned back here. */
{ const load = window.fetch.bind(window); window.fetch = async (what, how) => { const url = String(what?.url ?? what); if (!/\\.(bin|glb)$/.test(url)) return load(what, how); const r = await load(url + '.json'); if (!r.ok) return r; const text = atob((await r.json()).base64), bytes = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i); return new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } }); }; }
</script>`;
fs.rmSync(OUT, { recursive: true, force: true }); let n = 0, wrapped = 0;
for (const e of fs.readdirSync(SRC, { recursive: true, withFileTypes: true })) {
  if (!e.isFile()) continue; const f = path.join(e.parentPath, e.name), rel = path.relative(SRC, f).split(path.sep).join('/'); if (/^assets\/lib\/|^js\/(basis|draco)/.test(rel)) continue;
  const to = path.join(OUT, rel); fs.mkdirSync(path.dirname(to), { recursive: true }); n++;
  if (/\.(bin|glb)$/.test(rel)) { fs.writeFileSync(to + '.json', JSON.stringify({ base64: fs.readFileSync(f).toString('base64') })); wrapped++; } else if (rel === 'index.html') { const s = fs.readFileSync(f, 'utf8'), i = s.indexOf('<script type="module"'); if (i < 0) throw new Error('no place for the loader'); fs.writeFileSync(to, s.slice(0, i) + SHIM + '\n' + s.slice(i)); } else fs.copyFileSync(f, to);
}
console.log(`${n} files in host/, ${wrapped} of them wrapped as text`);
