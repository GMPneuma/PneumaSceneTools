import {bindPresets, registerPresets, type Style} from './token-presets.js';
import {filePicker} from './file-picker.js';
import {applyScene, registerTokenArtControls, sceneTargets} from './token-art-controls.js';
import {bindFrameList, registerTokenFrames} from './token-frames.js';
import type {NativeSettingScope} from './user-scope.js';
import {analyze, customFrame, paint, type Shape, type Frame} from './token-render.js';
import {tokenFolder,selectedTokenFolder,destination,downloadToken,matchTokenFile,numberedToken,writeToken} from './token-files.js';

import {designFor, load, registerDynamicTokens, viewFor, type Design} from './token-dynamic.js';

const MODULE = 'pneuma-scenetools';
const rings = {round:'Round', tech:'Neon Iris', hex:'Hexagon', square:'Mil-Spec'};
declare global {
  interface SettingConfig {
    'pneuma-scenetools.tokenCreatorEnabled': boolean;
    'pneuma-scenetools.tokenCreatorHideRings': boolean;
    'pneuma-scenetools.tokenCreatorAuto': boolean;
    'pneuma-scenetools.tokenCreatorRing': string;
    'pneuma-scenetools.tokenCreatorColor': string;
    'pneuma-scenetools.tokenCreatorSize': string;
    'pneuma-scenetools.tokenCreatorFolder': string;
  }
}
type Subject = Actor.Implementation;
function permitted(actor?: Subject): actor is Subject {
  return !!actor && !!game.user?.isGM && !actor.isToken && !actor.pack && actor.isOwner;
}
function placeholder(path:string|null|undefined) {
  return !path || path === CONST.DEFAULT_TOKEN ||
    /^\/?systems\/cyberpunk-red-core\/icons\/compendium\/default\/(?:Default_CPR_Mystery_Man|Default_Mook|Default_Container|default-blackice|default-demon)\.svg(?:[?#]|$)/i.test(path);
}
function initial(actor: Subject) {
  const proto = actor.prototypeToken;
  const src = proto.texture.src;
  return !designFor(proto) && !proto.randomImg && !proto.ring.enabled && (placeholder(src) || src === actor.img);
}
async function assign(actor: Subject, path: string, design?:Design) {
  if (!permitted(actor)) throw new Error('Cannot edit this prototype token.');
  // A return value alone cannot distinguish a no-op from a rejected update.
  // Keep the expected values separate from the patch Foundry can mutate.
  const expected = design ? {...design,output:path} : undefined;
  function differences() {
    const proto = actor.prototypeToken;
    const missing:string[] = [];
    if (proto.texture.src !== path) missing.push('artwork');
    if (proto.ring.enabled) missing.push('native ring');
    if (proto.randomImg) missing.push('random image');
    if (expected) {
      const actual = designFor(proto);
      if (!actual) missing.push('Token Creator settings');
      else for (const key of Object.keys(expected) as (keyof Design)[]) {
        if (actual[key] !== expected[key]) missing.push(key);
      }
    }
    return missing;
  }
  if (!differences().length) return;
  await actor.update({prototypeToken:{texture:{src:path}, ring:{enabled:false},
    ...(expected ? {flags:{[MODULE]:{artEnabled:true,creator:{...expected}}}} : {}), randomImg:false}});
  const missing = differences();
  if (missing.length) throw new Error('Foundry did not save these prototype token fields: ' + missing.join(', ') + '.');
}
function report(error: unknown) { ui.notifications!.error(String(error)); }

function colorRow(name:string, label:string, value:string) {
  return `<div class="pvt-token-color">
    <label>${label}<input name="${name}" type="color" value="${value}"></label>
    <input name="${name}Hex" type="text" aria-label="${label} hex" placeholder="#ffffff"
      autocomplete="off" spellcheck="false" pattern="#?(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})" required title="Use #RGB or #RRGGBB">
  </div>`;
}

function bindHex(picker:HTMLInputElement, hex:HTMLInputElement) {
  const sync = () => { hex.value = picker.value; };
  sync();
  picker.addEventListener('input',sync);
  picker.addEventListener('change',sync);
  hex.addEventListener('focus',()=>hex.select());
  hex.addEventListener('input',()=>{
    if (!hex.validity.valid) return;
    const digits = hex.value.replace(/^#/,'');
    picker.value = '#' + (digits.length === 3 ? digits.replace(/./g,'$&$&') : digits);
  });
  hex.addEventListener('blur',()=>{if (hex.validity.valid) sync();});
}

const content = `<div class="pvt-creator">
  <div>
    <canvas aria-label="Token preview"></canvas>
    <p class="hint">Drag to position · Scroll to zoom</p>
    <div class="pvt-creator-tools">
      <button type="button" data-reset>Reset</button>
      <button type="button" data-clear-art hidden>Clear Token Art</button>
      <div class="pst-export-actions">
        <button type="button" data-browser-download title="Download to computer" aria-label="Download"><i class="fa-solid fa-download"></i></button>
      </div>
    </div>
    <div class="pst-update-options" role="group" aria-label="Token assignment">
      <div data-method="dynamic">Dynamic<small>Rendered at runtime without a file</small></div>
      <div data-method="portrait">Actor Artwork Folder</div>
      <div data-file-preview="portrait"></div>
      <div data-method="folder">Token Folder</div>
      <div data-file-preview="folder"></div>
    </div>
  </div>
  <div class="pvt-creator-fields">
    <div class="pst-art-presets"></div>
    <label>Artwork<select name="source"><option value="portrait">Actor portrait</option><option value="token">Current token</option></select></label>
    <fieldset>
      <legend>Ring</legend>
      <label>Ring<select name="ring">${Object.entries(rings).map(([id,label]) => `<option value="${id}">${label}</option>`).join('')}<option value="custom">Custom</option></select></label>
      ${colorRow('color','Ring Color','#e24935')}
      <label data-custom hidden>Custom Frame<select name="customFrame"></select></label>
      <small data-empty hidden>Ask a GM to add frames in Scene Tools under Token Creator.</small>
    </fieldset>
    <fieldset>
      <legend>Token</legend>
      <label>Zoom<input name="zoom" type="range" min="20" max="500" value="100"></label>
      <label>Rotation<input name="rotation" type="range" min="-180" max="180" value="0"></label>
      <label>Transparent BG<input type="checkbox" name="clear" checked></label>
      ${colorRow('background','Background Color','#20242a')}
    </fieldset>
    <fieldset>
      <legend>Tint</legend>
      ${colorRow('tint','Tint','#ffffff')}
      <label>Strength <output data-strength>0%</output><input name="strength" type="range" min="0" max="100" value="0"></label>
    </fieldset>
    <fieldset>
      <legend>Replace Ring</legend>
      <label>Replace existing ring<input type="checkbox" name="replace"></label>
      <label>Padding<input name="padding" type="range" min="0" max="35" value="3" disabled></label>
      <small data-detection></small>
    </fieldset>
  </div>
</div>`;

export type Border = Omit<Design,'source'|'output'|'baked'|'destination'>;
interface BorderEditor {name:string; sample:Promise<string | undefined>; border:Border; apply:(border:Border)=>void}

export function editMookBorder(editor:BorderEditor) {
  return openCreator(undefined,false,undefined,undefined,editor);
}

async function openCreator(actor: Subject | undefined, automatic = false, placed?:TokenDocument.Implementation, closed?:()=>void, editor?:BorderEditor) {
  if (editor) {
    if (!game.user?.isGM) throw Error('Only GMs can configure artwork sets.');
  } else if (!permitted(actor) || !game.settings!.get(MODULE,'tokenCreatorEnabled')) { closed?.(); return; }
  const scene = game.scenes?.current;
  const current = () => placed ?? actor?.prototypeToken;
  const canUpdatePrototype = () => !placed || placed.actorLink;
  // Open the set editor independently of remote folder and image availability.
  const portrait = editor ? 'icons/svg/mystery-man.svg' : actor?.img ?? CONST.DEFAULT_TOKEN;
  const original = current()?.texture.src;
  const token = original && !placeholder(original) && (placed || !actor?.prototypeToken.randomImg) ? original : '';
  let saved = designFor(current(),true);
  const snapshot = () => JSON.stringify([current()?.texture.src,current()?.ring.enabled,
    !placed && actor?.prototypeToken.randomImg,designFor(current(),true)]);
  let baseline = snapshot();
  const paths = {portrait,token,saved:saved?.source ?? ''};
  let selection = saved && saved.source !== portrait && saved.source !== token ? 'saved'
    : token && (saved?.source === token || placeholder(portrait)) ? 'token' : 'portrait';
  let image: HTMLImageElement;
  try { image = await load(paths[selection as keyof typeof paths]); }
  catch (error) {
    if (!saved) throw error;
    selection = 'token';
    image = await load(token);
    ui.notifications!.warn('Saved artwork unavailable. Showing the current token.');
  }
  let result = analyze(image, paths[selection as keyof typeof paths]);
  const unchanged = () => (actor?.img ?? CONST.DEFAULT_TOKEN) === portrait && snapshot() === baseline;
  if (automatic && actor) {
    if (result.confidence === 'medium') {
      const create = await foundry.applications.api.DialogV2.confirm({window:{title:'Possible token detected'} as foundry.applications.api.ApplicationV2.WindowConfiguration,
        content:'<p>This portrait may already have a ring. Use it as the token or open Token Creator?</p>',
        yes:{action:'yes',label:'Create Token'}, no:{action:'no',label:'Use image'}, rejectClose:true}).catch(() => null);
      if (create === null) return;
      if (!create) result.confidence = 'high';
    }
    if (!unchanged() || !initial(actor)) return;
    if (result.confidence === 'high') {
      if (original !== portrait) await assign(actor, portrait);
      return;
    }
  }
  const settings = game.settings!;
  let busy = false, loading = true;
  const dialog = new foundry.applications.api.DialogV2({
    window:{title:'Token Creator · ' + (editor?.name ?? actor?.name)}, classes:['pvt-creator-dialog'],position:{width:740},
    content:'<div class="pvt-creator-host"></div>', form:{closeOnSubmit:false},
    buttons:[
      ...((editor ? [] : ['dynamic','portrait','folder']) as Output[]).flatMap(output=>[
        {action:'scene-'+output,label:'Tokens on Scene',callback:()=>updateFrom(output,'scene')},
        {action:'save-'+output,label:'Prototype Token',callback:()=>updateFrom(output,'prototype')},
      ]),
      {action:'dismiss',label:'Close',callback:async ():Promise<void>=>{await dialog.close();}},
      {action:'save-design',label:'Save',callback:()=>saveDynamic()},
    ],
  });
  if (closed) dialog.addEventListener('close',closed,{once:true});
  await dialog.render({force:true});
  const root = dialog.element;
  // DialogV2 can filter canvas elements from HTML passed as dialog content.
  // Mount the static editor once the dialog has finished rendering.
  const host = root.querySelector<HTMLElement>('.pvt-creator-host');
  if (!host) {
    await dialog.close();
    throw new Error("Token Creator could not initialize the editor.");
  }
  host.outerHTML = content;

  if (editor) {
    root.querySelector('.pst-update-options')?.remove();
    root.querySelector('.pst-export-actions')?.remove();
    root.querySelector('[name=source]')?.closest('label')?.setAttribute('hidden','');
  }
  const input = (name: string) => root.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const canvas = root.querySelector('canvas')!;
  canvas.width = canvas.height = editor?.border.resolution ?? saved?.resolution ?? Number(settings.get(MODULE,'tokenCreatorSize'));
  const ring = input('ring'), color = input('color'), source = input('source');
  const zoom = input('zoom'), rotation = input('rotation'), clear = input('clear'), background = input('background');
  const tint = input('tint'), tintHex = input('tintHex'), strength = input('strength');
  const colorHex = input('colorHex'), backgroundHex = input('backgroundHex');
  const replace = input('replace'), padding = input('padding');
  const custom = root.querySelector<HTMLSelectElement>('[name=customFrame]')!;
  bindFrameList(custom,saved?.shape === 'custom' ? saved.frame : '',dialog);
  const base = placeholder(portrait) && token ? token : portrait;
  const configuredFolder = () => settings.get(MODULE,'tokenCreatorFolder').trim();
  // Keep each directory's assigned name independent when editing both outputs.
  const assigned = new Map<string,string>();
  function directory(path:string) {
    const clean = path.split(/[?#]/)[0]!;
    const dir = clean.slice(0,Math.max(0,clean.lastIndexOf('/')));
    try { return decodeURIComponent(dir); } catch { return dir; }
  }
  function remember(path:string) {
    assigned.set(directory(path),path);
  }
  function assignedFile(doc:Parameters<typeof designFor>[0]) {
    const src = doc?.texture.src;
    if (!src || doc.randomImg || src === portrait) return;
    if (designFor(doc,true)?.baked || numberedToken(src)) return src;
  }
  const sceneFiles = new Map<string,Set<string>>();
  for (const doc of actor ? sceneTargets(scene,actor) : []) {
    const path = assignedFile(doc);
    if (!path) continue;
    const dir = directory(path);
    if (!sceneFiles.has(dir)) sceneFiles.set(dir,new Set());
    sceneFiles.get(dir)!.add(path);
  }
  for (const files of sceneFiles.values()) if (files.size === 1) remember([...files][0]!);
  for (const doc of [actor?.prototypeToken,placed]) {
    const path = assignedFile(doc);
    if (path) remember(path);
  }
  function previous(folder:string|null) {
    const {dir} = destination(base,folder);
    return assigned.get(directory(dir+'/'));
  }
  type Output = NonNullable<Design['destination']>;
  async function updateFrom(output:Output,target:'prototype'|'scene') {
    if (!permitted(actor) || busy || loading) return;
    return save(target,'',output);
  }
  const saveButton = root.querySelector<HTMLButtonElement>('button[data-action=save-design]')!;
  function dynamicTargets() {
    const dynamic = (doc:Parameters<typeof designFor>[0]) => {
      const active = designFor(doc);
      return !!active && !active.baked && active.source === active.output;
    };
    return {
      tokens:actor ? sceneTargets(scene,actor).filter(dynamic) : [],
      prototype:!!actor && canUpdatePrototype() && dynamic(actor.prototypeToken),
    };
  }
  function refreshAssignments() {
    if (!actor) return;
    const targets = dynamicTargets();
    saveButton.disabled = !targets.prototype && !targets.tokens.length;
    saveButton.title = saveButton.disabled ? 'Assign dynamic artwork first.' :
      'Save dynamic artwork for ' + [targets.tokens.length ? targets.tokens.length+' scene token'+(targets.tokens.length===1?'':'s') : '',
        targets.prototype ? 'the prototype' : ''].filter(Boolean).join(' and ');
    const portraitFile = destination(base,'',previous(''));
    const tokenFile = destination(base,configuredFolder() || null,previous(configuredFolder() || null));
    function filePath(file:typeof portraitFile) {
      return file.dir ? file.dir + '/' + file.name : '';
    }
    function normalize(path:string) {
      const clean = path.split(/[?#]/)[0]!;
      try { return decodeURIComponent(clean); } catch { return clean; }
    }
    const portraitPath = normalize(filePath(portraitFile));
    const tokenPath = normalize(filePath(tokenFile));
    function method(doc:Parameters<typeof designFor>[0]):Output | undefined {
      if (!doc?.texture.src || doc.randomImg) return;
      const active = designFor(doc);
      if (active && !active.baked) return 'dynamic';
      const src = normalize(doc.texture.src);
      if (src === portraitPath && src !== tokenPath) return 'portrait';
      if (src === tokenPath && src !== portraitPath) return 'folder';
      // Saved destinations also disambiguate shared directories and Save As files.
      if (active?.baked) {
        if (active.destination === 'portrait' || active.destination === 'folder') return active.destination;
        const dir = src.slice(0,src.lastIndexOf('/'));
        if (dir && dir === normalize(portraitFile.dir)) return 'portrait';
        if (dir && dir === normalize(tokenFile.dir)) return 'folder';
      }
      return;
    }
    const sceneMethods = sceneTargets(scene,actor).map(method);
    const prototypeMethod = method(actor.prototypeToken);
    for (const output of ['dynamic','portrait','folder'] as const) {
      const heading = root.querySelector<HTMLElement>('[data-method="'+output+'"]')!;
      const file = output === 'folder' ? tokenFile : portraitFile;
      const hint = output === 'dynamic' ? 'Dynamic artwork, no file written' :
        filePath(file) || 'Choose a folder on update for ' + file.name;
      const actions = heading.parentElement!.querySelector<HTMLElement>('[data-output="'+output+'"]') ?? document.createElement('div');
      actions.className = 'pst-update-actions';
      actions.dataset.output = output;
      if (!actions.parentElement) heading.after(actions);
      function icon(action:string,label:string,glyph:string,reason:string,count:number,total:number) {
        const button = root.querySelector<HTMLButtonElement>('button[data-action="'+action+'-'+output+'"]')!;
        const usage = action === 'scene' ? count+' of '+total+' tokens use this method.' :
          count ? 'Prototype uses this method.' : 'Prototype does not use this method.';
        button.disabled = !!reason;
        button.title = label;
        button.setAttribute('aria-label',label);
        button.setAttribute('aria-description',usage+' '+(reason || hint));
        button.innerHTML = '<i aria-hidden="true" class="fa-solid '+glyph+'"></i>';
        delete button.dataset.usage;
        if (count) {
          button.dataset.usage = count === total ? 'all' : 'mixed';
          const badge = document.createElement('span');
          badge.setAttribute('aria-hidden','true');
          badge.className = 'pst-usage fa-solid ' + (count === total ? 'fa-check' : 'fa-minus');
          button.append(badge);
        }
        if (button.parentElement !== actions) actions.append(button);
      }
      icon('scene','Tokens on Scene','fa-users',sceneMethods.length ? '' : 'No matching tokens on this scene.',
        sceneMethods.filter(value=>value===output).length,sceneMethods.length);
      icon('save','Prototype Token','fa-user',canUpdatePrototype() ? '' : 'Open the source actor to update its prototype.',
        Number(prototypeMethod===output),1);
    }
  }
  refreshAssignments();
  const previews = root.querySelectorAll<HTMLElement>('[data-file-preview]');
  let previewVersion = 0;
  function refreshFiles() {
    const version = ++previewVersion;
    const listings = new Map<string,Promise<string[]>>();
    for (const row of previews) {
      const actorFolder = row.dataset.filePreview === 'portrait';
      const folder = actorFolder ? '' : configuredFolder() || null;
      const {dir,name} = destination(base,folder,previous(folder));
      row.innerHTML = '<div class="pst-file-thumbnail" role="status"></div><div><small></small><button type="button"></button></div>';
      const box = row.querySelector<HTMLElement>('.pst-file-thumbnail')!;
      const button = row.querySelector('button')!;
      row.querySelector('small')!.textContent = dir ? dir + '/' + name : 'Choose a folder when saving';
      button.onclick = () => void save('export',actorFolder ? '' : configuredFolder() || null);
      button.textContent = 'Save File from Preview';
      if (!dir) {
        box.textContent = actorFolder ? 'No local folder' : 'Folder not set';
        continue;
      }
      box.textContent = 'Checking...';
      button.disabled = true;
      const {storage,target} = tokenFolder(dir);
      if (!listings.has(dir)) listings.set(dir,filePicker().browse(storage,target).then(result=>result.files));
      void listings.get(dir)!.then(files=>{
        if (version !== previewVersion || !dialog.rendered) return;
        const match = matchTokenFile(files,name);
        button.disabled = false;
        if (!match) {
          box.textContent = 'File does not exist yet';
          button.textContent = 'Create File from Preview';
          return;
        }
        button.textContent = 'Replace File with New Token from Preview';
        const img = document.createElement('img');
        img.alt = 'Current token in ' + dir;
        img.onerror = () => { box.textContent = 'Preview unavailable'; };
        row.querySelector('small')!.textContent = dir + '/' + match.name;
        img.src = match.path + (match.path.includes('?') ? '&' : '?') + 'pst=' + Date.now();
        box.replaceChildren(img);
      }).catch(()=>{
        box.textContent = 'Cannot check file';
        button.disabled = false;
      });
    }
  }
  refreshFiles();
  dialog.setPosition({height:'auto'});
  if (selection === 'saved') source.append(new Option('Saved artwork','saved'));
  if (!token || token === portrait) source.querySelector('[value=token]')?.remove();
  if (token === portrait && selection === 'token') selection = 'portrait';
  source.value = selection;
  source.disabled = source.children.length < 2;
  const preferred = settings.get(MODULE,'tokenCreatorRing');
  const defaultFrame = settings.get(MODULE,'tokenFrames').find(entry=>'frame:'+entry.path === preferred);
  ring.value = defaultFrame ? 'custom' : Object.hasOwn(rings,preferred) ? preferred : 'tech';
  color.value = settings.get(MODULE,'tokenCreatorColor');
  let frame: Frame | undefined;
  let x = 0, y = 0, framePath = '';
  function design(targetMode?:Output):Design {
    const path = paths[selection as keyof typeof paths];
    return {source:path,output:path,baked:targetMode === 'folder' || targetMode === 'portrait',...(targetMode ? {destination:targetMode} : {}),
      shape:ring.value as Shape,frame:ring.value === 'custom' ? framePath : '',
      tint:tint.value,strength:Number(strength.value),color:color.value,background:background.value,transparent:clear.checked,resolution:canvas.width,
      x,y,zoom:Number(zoom.value),angle:Number(rotation.value),replace:replace.checked,
      padding:Number(padding.value),radius:result.radius};
  }
  function draw() {
    root.querySelector('output[data-strength]')!.textContent = strength.value + '%';
    const useCustom = ring.value === 'custom';
    custom.parentElement!.hidden = !useCustom;
    color.closest<HTMLElement>('.pvt-token-color')!.hidden = useCustom;
    root.querySelector<HTMLElement>('[data-empty]')!.hidden = !useCustom || !custom.disabled;
    colorHex.disabled = color.disabled = useCustom;
    backgroundHex.disabled = background.disabled = clear.checked;
    padding.disabled = !replace.checked;
    const style = useCustom && frame ? frame : {shape:ring.value as Shape, color:color.value};
    paint(canvas,image,style,viewFor(design()));
  }
  function reset() {
    x = y = 0;
    zoom.value = '100'; rotation.value = '0'; padding.value = '3';
    replace.checked = result.confidence === 'high';
    root.querySelector('[data-detection]')!.textContent = result.confidence === 'low' ? 'No clear border detected.' :
      'Possible existing token. Adjust padding to hide the old ring.';
    draw();
  }
  source.onchange = async () => {
    loading = source.disabled = true;
    try {
      const path = paths[source.value as keyof typeof paths];
      const next = await load(path);
      result = analyze(next,path);
      selection = source.value;
      image = next;
      reset();
    } catch (error) { source.value = selection; report(error); }
    finally { loading = source.disabled = false; }
  };
  let request = 0;
  async function selectFrame() {
    const id = ++request;
    const path = custom.value;
    frame = undefined;
    framePath = '';
    custom.title = path;
    draw();
    if (!path) return;
    try {
      const art = await load(path);
      if (id !== request) return;
      frame = customFrame(art,canvas.width);
      framePath = path;
      draw();
    } catch (error) {
      if (id === request) { custom.value = ''; report(error); }
    }
  }
  custom.onchange = () => void selectFrame();
  ring.onchange = draw;
  root.querySelector<HTMLButtonElement>('[data-reset]')!.onclick = reset;
  root.addEventListener('input', draw);
  canvas.onwheel = e => {
    e.preventDefault();
    zoom.value = String(Number(zoom.value) + (e.deltaY < 0 ? 5 : -5));
    draw();
  };
  let lastX = 0, lastY = 0;
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    lastX = e.clientX; lastY = e.clientY;
  };
  canvas.onpointermove = e => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    const scale = 2 / canvas.getBoundingClientRect().width;
    x += (e.clientX-lastX)*scale; y += (e.clientY-lastY)*scale;
    lastX = e.clientX; lastY = e.clientY;
    draw();
  };
  async function applyStyle(style:Style) {

    zoom.value = String(style.zoom); rotation.value = String(style.angle);
    padding.value = String(style.padding); replace.checked = style.replace;
    color.value = colorHex.value = style.color;
    background.value = backgroundHex.value = style.background;
    clear.checked = style.transparent;
    tint.value = tintHex.value = style.tint ?? '#ffffff';
    strength.value = String(style.strength ?? 0);
    ring.value = style.shape;
    if (style.shape === 'custom') {
      if (![...custom.options].some(option=>option.value === style.frame))
        custom.add(new Option('Preset frame',style.frame));
      custom.disabled = false;
      custom.value = style.frame;
      await selectFrame();
    }
    draw();
  }
  bindHex(color,colorHex);
  bindHex(background,backgroundHex);
  bindHex(tint,tintHex);
  bindPresets(root,()=> {
    if (loading || busy || !valid()) return;
    return design();
  },applyStyle);
  reset();
  if (editor) {
    x = editor.border.x; y = editor.border.y;
    result.radius = editor.border.radius;
    await applyStyle(editor.border);
    const hint = root.querySelector<HTMLElement>('[data-detection]')!;
    hint.textContent = 'Loading artwork set preview…';
    void editor.sample.then(async path => {
      if (!path || !root.isConnected) return false;
      const preview = await load(path);
      if (!root.isConnected) return false;
      image = preview;
      draw();
      return true;
    }).catch(() => false).then(loaded => {
      hint.textContent = loaded ? '' : 'Using a placeholder because no still image could be loaded.';
    });
  } else if (saved && saved.source === paths[selection as keyof typeof paths]) {
    x = saved.x; y = saved.y;
    result.radius = saved.radius;
    await applyStyle(saved);
  } else if (defaultFrame) {
    custom.value = defaultFrame.path;
    await selectFrame();
  }
  loading = false;
  const remove = root.querySelector<HTMLButtonElement>('[data-clear-art]')!;
  remove.hidden = !saved;
  remove.onclick = async () => {
    if (!permitted(actor) || !saved || busy || loading) return;
    busy = true;
    try {
      if (!await foundry.applications.api.DialogV2.confirm({
        window:{title:'Clear Token Art'} as foundry.applications.api.ApplicationV2.WindowConfiguration,
        content:'<p>Restore the source image and clear the design on ' + (placed ? 'this placed token' : 'the prototype token') + '? No files will be deleted.</p>',rejectClose:false})) return;
      if (!unchanged()) throw Error('Artwork changed. Reopen Token Creator.');
      const patch = {texture:{src:saved.source},flags:{[MODULE]:{creator:null,artEnabled:false}}};
      if (placed) await placed.update(patch);
      else if (permitted(actor)) await actor.update({prototypeToken:patch});
      if (current()?.texture.src !== saved.source || designFor(current(),true)) throw Error('Foundry did not clear the token design.');
      await dialog.close();
    } catch (error) { report(error); }
    finally { busy = false; }
  };
  function valid() {
    if (!colorHex.reportValidity() || !backgroundHex.reportValidity() || !tintHex.reportValidity()) return false;
    if (ring.value === 'custom' && !frame) { ui.notifications!.warn('Choose a custom frame first.'); return false; }
    return true;
  }
  if (!editor) root.querySelector<HTMLButtonElement>('[data-browser-download]')!.onclick = () => void save('download');
  function refreshSavedDesign() {
    saved = designFor(current(),true);
    baseline = snapshot();
    remove.hidden = !saved;
  }
  async function saveDynamic() {
    if (editor) {
      if (!game.user?.isGM || busy || loading || !valid()) return;
      const {source,output,baked,destination,...border} = design();
      editor.apply(border);
      await dialog.close();
      return;
    }
    if (!permitted(actor) || busy || loading || !valid()) return;
    if (!unchanged() || scene !== game.scenes?.current) return ui.notifications!.warn('Artwork or scene changed. Reopen Token Creator.');
    const {tokens,prototype} = dynamicTargets();
    if (!tokens.length && !prototype) return refreshAssignments();
    busy = true;
    try {
      const draft = design('dynamic');
      if (prototype && !permitted(actor)) throw Error('Cannot edit this prototype token.');
      if (scene && tokens.length) {
        await applyScene(scene,tokens,draft);
        if (placed && tokens.some(doc=>doc.id===placed.id)) refreshSavedDesign();
      }
      if (prototype) {
        await assign(actor,draft.source,draft);
        if (!placed) refreshSavedDesign();
        ui.notifications!.info('Saved dynamic prototype artwork.');
      }
    } catch (error) { report(error); }
    finally {
      busy = false;
      if (dialog.rendered) refreshAssignments();
    }
  }
  async function save(target:'prototype'|'scene'|'export'|'download',previewFolder:string|null = '',output?:Output) {
    const apply = target === 'prototype' || target === 'scene';
    if (!permitted(actor) || busy || loading) return;
    if (!valid()) return;

    if (!unchanged()) return ui.notifications!.warn('Artwork changed. Reopen Token Creator.');
    busy = true;
    try {
      const draft = design(output);
      const sceneEdit = target === 'scene';
      if (target === 'prototype' && !canUpdatePrototype()) throw Error('Open the source actor to update this prototype.');
      if (sceneEdit) {
        const matches = sceneTargets(scene,actor);
        if (!matches.length || scene !== game.scenes?.current) throw Error('No matching tokens on the current scene.');
        if (matches.some(doc=>!doc.canUserModify(game.user!,'update'))) throw Error('You cannot edit all matching tokens.');
      }
      async function commit(path:string) {
        if (!dialog.rendered || !permitted(actor)) return;
        if (!unchanged()) throw Error('Artwork changed. Reopen Token Creator.');
        if (target === 'prototype' && canUpdatePrototype()) await assign(actor,path,draft);
        else if (sceneEdit && scene) await applyScene(scene,sceneTargets(scene,actor),{...draft,output:path});
        else throw Error('The selected update is no longer available.');
        if (!dialog.rendered) return;
        if (sceneEdit === !!placed) refreshSavedDesign();
        if (draft.baked) {
          remember(path);
          refreshFiles();
        }
        refreshAssignments();
        dialog.setPosition({height:'auto'});
        if (!sceneEdit) ui.notifications!.info('Updated prototype token.');
      }
      if (apply && !draft.baked) return await commit(draft.source);

      if (target === 'download') { await downloadToken(canvas,base); return; }
      const folder = apply ? (draft.destination === 'folder' ? configuredFolder() || null : '') : previewFolder;
      await writeToken(canvas,base,folder,async path => {
        ui.notifications!.info('Token exported to ' + path);
        if (apply) await commit(path);
        else if (dialog.rendered) refreshFiles();
      },draft.source,apply ? 'bake' : folder === '' ? 'portrait' : 'folder',previous(folder));
    } catch (error) { report(error); }
    finally { busy = false; }
  }
}

export function registerTokenCreator() {
  const common = {scope:'user' as NativeSettingScope,config:false};
  const settings = game.settings!;
  settings.register(MODULE,'tokenCreatorEnabled',{...common,config:true,name:'Enable Token Creator',type:Boolean,default:true,
    hint:'Show editing controls and allow portrait prompts. Existing artwork stays visible when disabled.'});
  settings.register(MODULE,'tokenCreatorHideRings',{...common,name:'Hide native Dynamic Token Ring controls',type:Boolean,default:false});
  registerDynamicTokens();
  registerTokenArtControls(openCreator);
  registerTokenFrames();
  registerPresets();
  settings.register(MODULE,'tokenCreatorAuto',{...common,name:'Create tokens on portrait selection',
    hint:'Check new actor art for existing borders and open Token Creator for default tokens.',type:Boolean,default:true});
  settings.register(MODULE,'tokenCreatorRing',{...common,name:'Default ring',type:String,default:'tech'});
  settings.register(MODULE,'tokenCreatorColor',{...common,name:'Default ring color',type:String,default:'#e24935',hint:'Hex color, e.g. #e24935'});
  settings.register(MODULE,'tokenCreatorSize',{...common,name:'Token resolution',type:String,default:'512',choices:{256:'256 px',512:'512 px',1024:'1024 px'}});
  settings.register(MODULE,'tokenCreatorFolder',{...common,name:'Save Token folder',type:String,default:'',
    hint:'Default folder for baked tokens and folder exports.'});
  class TokenCreatorSettings extends foundry.applications.api.DialogV2 {
    private saving = false;
    constructor() {
      super({
        window:{title:'Token Creator Settings'},position:{width:480},
        content:'<div class="pst-creator-settings"></div>',form:{closeOnSubmit:false},
        buttons:[{action:'save',label:'Save',icon:'fa-solid fa-floppy-disk',callback:()=>this.saveOptions()}],
      });
      this.addEventListener('render',()=>this.populate());
    }
    private populate() {
      const host = this.element.querySelector<HTMLElement>('.pst-creator-settings')!;
      host.innerHTML = `<div class="pvt-creator-fields">
        <label>Create tokens on portrait selection<input type="checkbox" name="tokenCreatorAuto"></label>
        <label>Hide native Dynamic Token Ring controls<input type="checkbox" name="tokenCreatorHideRings"></label>
        <p class="hint">Hides Foundry's ring controls in Token Properties. Existing rings stay active.</p>
        <label>Default ring<select name="tokenCreatorRing"></select></label>
        ${colorRow('tokenCreatorColor','Default ring color','#e24935')}
        <label>Token resolution<select name="tokenCreatorSize">
          <option value="256">256 px</option><option value="512">512 px</option><option value="1024">1024 px</option>
        </select></label>
        <label>Save Token folder<input type="text" name="tokenCreatorFolder"><button type="button" class="pvt-token-folder fa-solid fa-folder-open" aria-label="Choose token folder"></button></label>
        <p class="hint">Leave blank to choose a folder when saving to Token Folder.</p>
      </div>`;
      const ring = host.querySelector<HTMLSelectElement>('[name=tokenCreatorRing]')!;
      for (const [id,name] of Object.entries(rings)) ring.add(new Option(name,id));
      for (const item of settings.get(MODULE,'tokenFrames')) ring.add(new Option('Custom - '+item.name,'frame:'+item.path));
      for (const key of ['tokenCreatorAuto','tokenCreatorHideRings'] as const)
        host.querySelector<HTMLInputElement>('[name='+key+']')!.checked = settings.get(MODULE,key);
      for (const key of ['tokenCreatorRing','tokenCreatorSize','tokenCreatorFolder','tokenCreatorColor'] as const)
        host.querySelector<HTMLInputElement>('[name='+key+']')!.value = settings.get(MODULE,key);
      if (!ring.value) ring.value = 'tech';
      bindHex(host.querySelector('[name=tokenCreatorColor]')!,host.querySelector('[name=tokenCreatorColorHex]')!);
      const folder = host.querySelector<HTMLInputElement>('[name=tokenCreatorFolder]')!;
      host.querySelector<HTMLButtonElement>('.pvt-token-folder')!.onclick = () => {
        const {storage,target} = tokenFolder(folder.value);
        const picker = new (filePicker())({type:'folder',current:target,activeSource:storage,
          callback:path => {
            try { folder.value = selectedTokenFolder(picker.activeSource,path); }
            catch (error) { report(error); }
          }});
        void picker.render(true);
      };
      this.setPosition({height:'auto'});
    }
    private async saveOptions() {
      if (!game.user?.isGM) return;
      const host = this.element.querySelector<HTMLElement>('.pst-creator-settings')!;
      if (this.saving || !host.querySelector<HTMLInputElement>('[name=tokenCreatorColorHex]')?.reportValidity()) return;
      this.saving = host.inert = true;
      try {
        for (const key of ['tokenCreatorAuto','tokenCreatorHideRings'] as const) {
          const value = host.querySelector<HTMLInputElement>('[name='+key+']')!.checked;
          if (value !== settings.get(MODULE,key)) await settings.set(MODULE,key,value);
        }
        for (const key of ['tokenCreatorRing','tokenCreatorColor','tokenCreatorSize','tokenCreatorFolder'] as const) {
          const value = host.querySelector<HTMLInputElement>('[name='+key+']')!.value.trim();
          if (value !== settings.get(MODULE,key)) await settings.set(MODULE,key,value);
        }
        await this.close();
      } catch (error) { report(error); }
      finally { this.saving = host.inert = false; }
    }
  }
  settings.registerMenu(MODULE,'tokenCreatorSettings',{name:'Token Creator Settings',label:'Token Creator Settings',
    hint:'Configure your defaults, portrait prompts and native ring controls.',icon:'fa-solid fa-sliders',type:TokenCreatorSettings,restricted:true});
  function addButton(sheet:{actor:Subject; isEditable:boolean}, root:HTMLElement) {
    if (!game.user?.isGM || !settings.get(MODULE,'tokenCreatorEnabled')) return;
    const placed = sheet.actor.isToken ? sheet.actor.token ?? undefined : undefined;
    const actor = placed?.baseActor ?? sheet.actor;
    const image = root.querySelector<HTMLElement>('img[data-edit="img"], img[data-action="editImage"], img.profile-img');
    const host = image?.parentElement;
    if (!host || !sheet.isEditable || !permitted(actor) || host.querySelector('.pvt-create-token')) return;
    if (getComputedStyle(host).position === 'static') host.classList.add('pvt-portrait-anchor');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pvt-create-token';
    button.innerHTML = '<i class="fa-solid fa-circle-user" aria-hidden="true"></i>';
    button.dataset.tooltip = button.ariaLabel = 'Create Token';
    button.onclick = event => { event.stopPropagation(); void openCreator(actor,false,placed).catch(report); };
    host.append(button);
  }
  Hooks.on('renderActorSheetV2',addButton);
  Hooks.on('renderActorSheet',(sheet:Parameters<typeof addButton>[0],html:JQuery) => {
    if (html[0]) addButton(sheet,html[0]);
  });
  function auto(actor:Subject, userId:string) {
    if (userId !== game.user?.id || !settings.get(MODULE,'tokenCreatorEnabled') || !settings.get(MODULE,'tokenCreatorAuto') || !permitted(actor) ||
        placeholder(actor.img) || !initial(actor)) return;
    void openCreator(actor,true).catch(report);
  }
  Hooks.on('updateActor',(actor:Subject, changes:{img?:string|null}, _options:unknown, id:string) => {
    if (changes.img) auto(actor,id);
  });
  Hooks.on('createActor',(actor:Subject,_options:unknown,id:string) => auto(actor,id));
}
