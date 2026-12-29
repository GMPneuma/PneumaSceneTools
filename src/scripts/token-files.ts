import {filePicker, forgePath, forgeSource} from './file-picker.js';
const local = (path: string) => !/^(?:[a-z]+:|\/|icons\/|ui\/|systems\/|modules\/)/i.test(path);
// Keep the existing string setting readable for User Data folders.
export function tokenFolder(dir:string) {
  return dir.startsWith('forgevtt:') ? {storage:forgeSource,target:dir.slice('forgevtt:'.length)} : {storage:'data' as const,target:dir};
}

export function selectedTokenFolder(storage:FilePicker.SourceType,path:string) {
  if (storage === forgeSource) return 'forgevtt:' + forgePath(path).replace(/^\/+/, '');
  if (storage === 'data') return path;
  throw Error('Select a User Data or Forge Assets folder.');
}

const tokenSuffix = /-STToken(?: \(\d+\))?\.webp$/i;

function filenameOf(path:string) {
  const clean = path.split(/[?#]/)[0]!;
  const name = clean.slice(clean.lastIndexOf('/')+1);
  try { return decodeURIComponent(name); } catch { return name; }
}

export function numberedToken(path:string) {
  return /-STToken \(\d+\)\.webp$/i.test(filenameOf(path));
}

export function matchTokenFile(files:string[], name:string) {
  const key = name.toLowerCase();
  let fallback: {path:string;name:string} | undefined;
  for (const path of files) {
    const actual = filenameOf(path);
    if (actual === name) return {path,name:actual};
    if (!fallback && actual.toLowerCase() === key) fallback = {path,name:actual};
  }
  return fallback;
}

export function destination(portrait: string, folder: string | null, previous?: string) {
  const clean = portrait.split(/[?#]/)[0]!;
  const slash = clean.lastIndexOf('/');
  const base = (portrait.startsWith('data:') ? 'actor' : decodeURIComponent(clean.slice(slash+1))).replace(/\.[^.]+$/, '').replace(/(?:-STToken)+$/i, '').replace(/[^\p{L}\p{N} _.-]/gu, '_');
  const dir = folder === null ? '' : folder || (local(clean) ? clean.slice(0, Math.max(0,slash)) : '');
  const directory = dir.replace(/\/+$/, '');
  if (previous && directory) {
    const path = previous.split(/[?#]/)[0]!;
    const index = path.lastIndexOf('/');
    const name = filenameOf(path);
    if (decodeURIComponent(path.slice(0,index)) === decodeURIComponent(directory) && /^[\p{L}\p{N} _.-]+-STToken(?: \(\d+\))?\.webp$/iu.test(name))
      return {dir:directory,name};
  }
  return {dir:directory, name: (base || 'actor') + '-STToken.webp'};
}

async function encode(canvas:HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', .96));
  if (!blob || blob.type !== 'image/webp') throw new Error('Could not encode WebP.');
  return blob;
}

export async function downloadToken(canvas:HTMLCanvasElement, portrait:string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(await encode(canvas));
  link.href = url;
  link.download = destination(portrait,'').name;
  document.body.append(link);
  try { link.click(); }
  finally {
    link.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
}

export async function writeToken(canvas: HTMLCanvasElement, portrait: string, folder: string | null,
                                 complete: (path: string) => Promise<void>, source = portrait,
                                 mode:'portrait'|'folder'|'bake' = 'portrait', previous?:string) {
  if (!game.user?.isGM) throw Error('Token Creator is GM-only.');
  const picker = filePicker();
  const {dir, name:filename} = destination(portrait, folder, previous);
  const encoded = await encode(canvas);

  async function upload(dir: string) {
    const {storage,target} = tokenFolder(dir);
    if (!target || !local(target) || decodeURIComponent(target).split(/[\\/]/).includes('..')) throw new Error('Select a writable User Data or Forge Assets subfolder.');
    let name = filename;
    while (true) {
      const full = (decodeURIComponent(target) + '/' + name).toLowerCase();
      let protectedArt = [source,portrait].some(path=>decodeURIComponent(path.split(/[?#]/)[0]!).toLowerCase() === full);
      if (!protectedArt) {
        const match = matchTokenFile((await picker.browse(storage,target)).files,name);
        if (!match) break;
        name = match.name;
        // Forge returns CDN URLs even when the destination folder is relative.
        protectedArt = [source,portrait].some(path=>decodeURIComponent(path.split(/[?#]/)[0]!).toLowerCase() ===
          decodeURIComponent(match.path.split(/[?#]/)[0]!).toLowerCase());
      }
      const warning = document.createElement('p');
      warning.textContent = target + '/' + name + (protectedArt
        ? ' is the source artwork. Choose another name to keep it intact.'
        : ' already exists. Overwriting changes every token using that file.');
      const action = await foundry.applications.api.DialogV2.wait({
        window:{title:'Token filename'} as foundry.applications.api.ApplicationV2.WindowConfiguration,
        content:warning.outerHTML,rejectClose:false,buttons:[
          {action:'cancel',label:'Cancel'},
          ...(!protectedArt ? [{action:'overwrite',label:'Overwrite'}] : []),
          mode === 'bake' ? {action:'saveAs',label:'Save As',default:true} :
            {action:'number',label:'Save with appended #',default:true},
        ],
      });
      if (!protectedArt && action === 'overwrite') break;
      if (action === 'number') {
        const files = (await picker.browse(storage,target)).files;
        const names = new Set(files.map(file=>filenameOf(file).toLowerCase()));
        const stem = name.replace(/(?: \(\d+\))?\.webp$/i,'');
        const sources = [source,portrait].map(path=>decodeURIComponent(path.split(/[?#]/)[0]!).toLowerCase());
        let number = 1;
        do { name = stem + ' (' + number++ + ').webp'; }
        while (names.has(name.toLowerCase()) || sources.includes((decodeURIComponent(target)+'/'+name).toLowerCase()));
        break;
      }
      if (action !== 'saveAs') return;
      const input = document.createElement('input');
      input.name = 'filename';
      input.type = 'text';
      input.required = true;
      input.value = input.defaultValue = name.replace(tokenSuffix,'');
      const next = await foundry.applications.api.DialogV2.prompt({
        window:{title:'Save Token As'},rejectClose:false,
        content:'<label>Filename ' + input.outerHTML + '</label><p class="hint">The suffix -STToken.webp is added automatically.</p>',
        ok:{label:'Save',callback:(_event,button)=>button.form?.querySelector<HTMLInputElement>('input[name=filename]')?.value.trim()},
      });
      if (!next || typeof next !== 'string') return;
      const base = next.replace(/\.webp$/i,'').replace(/(-STToken)+$/i,'').trim();
      if (!base || !/^[\p{L}\p{N} _.-]+$/u.test(base) || /^\.+$/.test(base)) {
        ui.notifications!.warn('Use a filename without folders or special characters.');
        continue;
      }
      name = base + '-STToken.webp';
    }
    const file = new File([encoded], name, {type:encoded.type});
    if (!game.user?.isGM) return;
    const result = await picker.upload(storage,target,file,{}, {notify:false});
    if (!result || !result.path) throw new Error('Upload failed. Check folder and upload permissions.');
    return result.path;
  }

  function chooseFolder() {
    const fallback = new picker({type:'folder', activeSource:'data', callback: async target => {
      try {
        const saved = await upload(selectedTokenFolder(fallback.activeSource,target));
        if (saved) await complete(saved);
      } catch (e) { ui.notifications!.error(String(e)); }
    }});
    void fallback.render(true);
  }
  if (!dir || (mode === 'folder' && !folder?.trim())) return chooseFolder();
  let path;
  try { path = await upload(dir); }
  catch (error) {
    ui.notifications!.warn(error instanceof Error ? error.message : 'Select a writable User Data or Forge Assets folder.');
    chooseFolder();
    return;
  }
  if (path) await complete(path);
}
