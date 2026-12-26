import {customFrame, paint, type Shape} from './token-render.js';

export interface Design {
  baked: boolean;
  destination?: 'dynamic'|'portrait'|'folder';
  source: string;
  output: string;
  shape: Shape;
  frame: string;
  color: string;
  tint?: string;
  strength?: number;
  background: string;
  transparent: boolean;
  resolution: number;
  x: number;
  y: number;
  zoom: number;
  angle: number;
  replace: boolean;
  padding: number;
  radius: number;
}
type TokenArt = {flags?:object; texture:{src?:string|null}; ring?:{enabled:boolean}; randomImg?:boolean};

export function designFor(doc?:TokenArt | null, includeDisabled = false): Design | undefined {
  type ArtFlags = {creator?:Design; artEnabled?:boolean};
  const flags = doc?.flags as Record<string,ArtFlags|undefined> | undefined;
  const current = flags?.['pneuma-scenetools'];
  const legacy = flags?.['pneuma-visualtools'];
  const design = current && Object.hasOwn(current,'creator') ? current.creator : legacy?.creator;
  const enabled = current?.artEnabled ?? (current?.creator ? true : legacy?.artEnabled);
  if (!includeDisabled && enabled === false) return;
  if (!design || design.output !== doc?.texture.src || !design.source || doc?.ring?.enabled ||
      doc?.randomImg || ![256,512,1024].includes(design.resolution)) return;
  return design;
}

export function viewFor(d:Design) {
  const extent = d.shape === 'square' ? 1.06 : d.shape === 'custom' ? 1.42 : .89;
  const crop = d.replace ? Math.max(1,extent/d.radius) * (1+d.padding/100) : 1;
  return {x:d.x,y:d.y,zoom:crop*d.zoom/100,angle:d.angle,tint:d.tint,strength:d.strength,background:d.transparent ? '' : d.background};
}

export async function load(path:string) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = path;
  try { await image.decode(); }
  catch { throw new Error('Cannot read artwork. Use an accessible image or upload it to Foundry.'); }
  return image;
}

type Rendered = {canvas:HTMLCanvasElement; thumbnail?:string; texture?:PIXI.Texture; users:number};
export async function compose(d:Design):Promise<Rendered> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = d.resolution;
  const image = await load(d.source);
  const frame = d.shape === 'custom' ? customFrame(await load(d.frame),d.resolution) : d;
  paint(canvas,image,frame,viewFor(d));
  return {canvas,users:0};
}

// Share one in-flight composition per design. Bound idle canvas memory, and
// release GPU resources when the last placed token leaves the scene.
const cache = new Map<string,Promise<Rendered | undefined>>();
function render(design:Design) {
  const key = JSON.stringify(design);
  const existing = cache.get(key);
  if (existing) cache.delete(key);
  const result = existing ?? compose(design).catch(error => {
    if (cache.get(key) === result) cache.delete(key);
    console.warn('Scene Tools | Using original token artwork',error);
    return undefined;
  });
  cache.set(key,result);
  if (cache.size > 16) cache.delete(cache.keys().next().value!);
  return result;
}

export function showDynamic(img:HTMLImageElement, doc?:TokenArt|null, fullSize=false):boolean {
  const design = designFor(doc);
  if (!design || design.baked || design.source !== design.output) return false;
  const original = img.src;
  void render(design).then(result => {
    if (img.src !== original) return;
    if (!result || designFor(doc) !== design) {
      if (!original && doc?.texture.src) img.src = doc.texture.src;
      return;
    }
    if (fullSize) {
      img.src = result.canvas.toDataURL('image/webp',.96);
      return;
    }
    if (!result.thumbnail) {
      const small = document.createElement('canvas');
      small.width = small.height = 160;
      small.getContext('2d')!.drawImage(result.canvas,0,0,160,160);
      result.thumbnail = small.toDataURL('image/webp',.92);
    }
    img.src = result.thumbnail;
  });
  return true;
}

type Binding = {original:Token['texture']; result?:Rendered};
const bindings = new WeakMap<Token,Binding>();
function release(token:Token) {
  const current = bindings.get(token);
  bindings.delete(token);
  const result = current?.result;
  if (!result?.texture) return;
  if (token.texture === result.texture) token.texture = current?.original;
  if (token.mesh?.texture === result.texture && current?.original) token.mesh.texture = current.original;
  if (--result.users === 0) {
    result.texture.destroy(true);
    result.texture = undefined;
  }
}
function draw(token:Token) {
  release(token);
  const design = designFor(token.document);
  if (!design || design.baked || design.source !== design.output || !token.mesh) return;
  const binding:Binding = {original:token.texture};
  bindings.set(token,binding);
  void render(design).then(result => {
    if (!result || bindings.get(token) !== binding || token.destroyed || !token.mesh ||
        designFor(token.document) !== design) return;
    result.texture ??= new PIXI.Texture(new PIXI.BaseTexture(result.canvas));
    result.users++;
    binding.result = result;
    token.texture = token.mesh.texture = result.texture;
    token.renderFlags.set({refreshMesh:true,refreshSize:true});
  });
}

export function registerDynamicTokens() {
  Hooks.on('drawToken', draw);
  Hooks.on('destroyToken',release);
  Hooks.on('updateToken',(doc:TokenDocument.Implementation,changes:{flags?:Record<string,unknown>;texture?:unknown;ring?:unknown}) => {
    if (doc.object && (changes.flags?.['pneuma-scenetools'] ||
        changes.texture || changes.ring)) draw(doc.object);
  });
  Hooks.on('renderCombatTracker',(app:{viewed?:Combat|null},root:HTMLElement) => {
    const combat = app.viewed;
    if (!combat) return;
    for (const row of Array.from(root.querySelectorAll<HTMLElement>('[data-combatant-id]'))) {
      const entry = combat.combatants.get(row.dataset.combatantId!);
      const img = row.querySelector<HTMLImageElement>('img.token-image, img.token-img, img.avatar');
      if (!entry || !img || (entry.hidden && !game.user?.isGM)) continue;
      const doc = entry.token ?? entry.actor?.prototypeToken;
      if (doc?.texture.src && img.getAttribute('src') === doc.texture.src) showDynamic(img,doc);
    }
  });
}
