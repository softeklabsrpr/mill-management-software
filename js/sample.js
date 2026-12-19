// "Try with sample data": copies the made-up sample folder (samples/sample-folder.json, built by
// scripts/make-sample-folder.js) into a folder in this browser's private storage (OPFS), so the app can be
// tried without picking a folder on the PC. Everything (save, backups, log, undo, print) then works there.
// The sample folder is never remembered as the data folder and never copied into a real one.
export const SAMPLE_URL = 'samples/sample-folder.json';
export const SAMPLE_ZIP = 'samples/mill-sample-data.zip';

// Shown only on a page opened with ?sample=1.
export const sampleWanted = (search) => new URLSearchParams(search).get('sample') === '1';

// Make `name` inside `root` hold exactly the bundle's files (a fresh copy each time). Returns the folder.
export async function writeSample(root, bundle) {
  const name = bundle && bundle.name;
  if (!name || !bundle.files || typeof bundle.files !== 'object') throw new Error('The sample data file is not readable.');
  await root.removeEntry(name, { recursive: true }).catch((e) => { if (!e || e.name !== 'NotFoundError') throw e; });
  const dir = await root.getDirectoryHandle(name, { create: true });
  for (const [path, text] of Object.entries(bundle.files)) {
    const parts = path.split('/');
    if (parts.some((p) => !p || p === '.' || p === '..')) throw new Error('Bad file name in the sample data: ' + path);
    let d = dir;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable();
    await w.write(String(text));
    await w.close();
  }
  return dir;
}
