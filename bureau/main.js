// GUIDE DE SURVIE : application de bureau (Electron). Le guide est 100 % hors ligne ;
// l'IA locale (llamafile + modèle GGUF) est optionnelle et se télécharge une seule fois.
const { app, BrowserWindow, protocol, net, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const LLAMAFILE_URL = 'https://github.com/mozilla-ai/llamafile/releases/download/0.10.7/llamafile-0.10.7';
const MODELES = {
  grand: { nom: 'Qwen2.5-7B-Instruct-Q4_K_M.gguf', url: 'https://huggingface.co/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/main/Qwen2.5-7B-Instruct-Q4_K_M.gguf' },
  petit: { nom: 'Qwen2.5-1.5B-Instruct-Q4_K_M.gguf', url: 'https://huggingface.co/bartowski/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/Qwen2.5-1.5B-Instruct-Q4_K_M.gguf' },
};
const EXE = process.platform === 'win32' ? 'llamafile.exe' : 'llamafile';
const APP_DIR = path.join(__dirname, 'app');
// Mise à jour du contenu : si app/maj.json donne une adresse, la dernière version du guide
// est téléchargée au démarrage (quand Internet est là) et gardée pour les lancements hors ligne.
const MAJ = (() => { try { return JSON.parse(fs.readFileSync(path.join(APP_DIR, 'maj.json'), 'utf8')); } catch { return null; } })();
const majDir = () => path.join(app.getPath('userData'), 'maj');
let iaProc = null;
let enTelechargement = false;

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// Dossiers où chercher l'IA : à côté de l'exécutable (clé USB, version portable) puis dans les données de l'utilisateur.
function dossiersIA() {
  const pres = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath);
  return [path.join(pres, 'ia'), path.join(app.getPath('userData'), 'ia')];
}
function trouverIA() {
  for (const d of dossiersIA()) {
    const exe = path.join(d, EXE);
    const gguf = fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.gguf')).sort().reverse()[0] : null;
    if (fs.existsSync(exe) && gguf) return { exe, modele: path.join(d, gguf) };
  }
  return null;
}
function demarrerIA() {
  const ia = trouverIA();
  if (!ia || iaProc) return !!ia;
  if (process.platform !== 'win32') fs.chmodSync(ia.exe, 0o755);
  iaProc = spawn(ia.exe, ['--server', '--gpu', 'disable', '-c', '8192', '--host', '127.0.0.1', '--port', '8080', '-m', ia.modele],
    { windowsHide: true, stdio: 'ignore' });
  iaProc.on('exit', () => { iaProc = null; });
  return true;
}

async function telecharger(url, dest, nom, envoyer) {
  const tmp = dest + '.part';
  const res = await net.fetch(url);
  if (!res.ok) throw new Error(`${nom} : HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  const out = fs.createWriteStream(tmp);
  let recu = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    recu += value.length;
    if (!out.write(value)) await new Promise(r => out.once('drain', r));
    envoyer({ nom, recu, total });
  }
  await new Promise((r, j) => out.end(e => (e ? j(e) : r())));
  if (total && fs.statSync(tmp).size !== total) throw new Error(`${nom} : fichier incomplet`);
  fs.renameSync(tmp, dest);
}

ipcMain.handle('ia:etat', () => ({ installee: !!trouverIA(), active: !!iaProc, enTelechargement, ram: Math.round(os.totalmem() / 2 ** 30) }));
ipcMain.handle('ia:installer', async e => {
  if (enTelechargement) return { ok: false, erreur: 'déjà en cours' };
  enTelechargement = true;
  const envoyer = p => e.sender.send('ia:progres', p);
  try {
    const dir = dossiersIA()[1];
    fs.mkdirSync(dir, { recursive: true });
    const m = os.totalmem() >= 14 * 2 ** 30 ? MODELES.grand : MODELES.petit;
    if (!fs.existsSync(path.join(dir, EXE))) await telecharger(LLAMAFILE_URL, path.join(dir, EXE), 'Moteur IA (llamafile)', envoyer);
    if (!fs.existsSync(path.join(dir, m.nom))) await telecharger(m.url, path.join(dir, m.nom), 'Modèle ' + m.nom, envoyer);
    demarrerIA();
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: String(err.message || err) };
  } finally {
    enTelechargement = false;
  }
});

app.whenReady().then(() => {
  protocol.handle('app', req => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
    const f = path.normalize(path.join(APP_DIR, rel));
    if (!f.startsWith(APP_DIR)) return new Response('interdit', { status: 403 });
    const recent = path.join(majDir(), rel);
    if (MAJ && rel === 'index.html' && fs.existsSync(recent)) return net.fetch(pathToFileURL(recent).toString());
    return net.fetch(pathToFileURL(f).toString());
  });
  demarrerIA();
  const win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 380, title: 'Guide de Survie', backgroundColor: '#f7f5ef',
    icon: path.join(APP_DIR, 'icone-512.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.loadURL('app://guide/index.html');
  if (MAJ) verifierMaj(win);
});

async function verifierMaj(win) {
  try {
    const res = await net.fetch(MAJ.url + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return;
    const html = await res.text();
    if (!html.includes('GUIDE DE SURVIE') || !html.includes('const D =')) return;
    const dest = path.join(majDir(), 'index.html');
    const actuel = fs.existsSync(dest) ? fs.readFileSync(dest, 'utf8') : fs.readFileSync(path.join(APP_DIR, 'index.html'), 'utf8');
    if (html === actuel) return;
    fs.mkdirSync(majDir(), { recursive: true });
    fs.writeFileSync(dest + '.part', html);
    fs.renameSync(dest + '.part', dest);
    if (!win.isDestroyed()) win.webContents.reload();
  } catch { /* hors ligne : on garde la version déjà présente */ }
}
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { if (iaProc) iaProc.kill(); });
