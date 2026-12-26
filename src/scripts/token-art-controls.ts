import {designFor,showDynamic,type Design} from './token-dynamic.js';

type ActorDoc = Actor.Implementation;
type Placed = TokenDocument.Implementation;
type ArtDoc = Placed | ActorDoc['prototypeToken'];
type Editor = (actor:ActorDoc, automatic:boolean, placed?:Placed, closed?:()=>void)=>Promise<void>;
const MODULE = 'pneuma-scenetools';

export function sceneTargets(scene:Scene | null | undefined, actor:ActorDoc) {
  return scene && actor.id ? scene.tokens.filter(doc => doc.actorId === actor.id) : [];
}

export async function applyScene(scene:Scene, tokens:Placed[], design:Design) {
  if (!game.user?.isGM) throw Error('Token Creator is GM-only.');
  if (!tokens.length || scene !== game.scenes?.current) throw Error('The matching tokens are no longer on the current scene.');
  if (tokens.some(doc=>!doc.canUserModify(game.user!,'update'))) throw Error('You cannot edit all matching tokens.');
  const updates = tokens.map(doc=>({_id:doc.id!,texture:{src:design.output},ring:{enabled:false},
    flags:{[MODULE]:{artEnabled:true,creator:{...design}}}}));
  await scene.updateEmbeddedDocuments('Token',updates);
  const failed = tokens.filter(doc=>{
    const actual = designFor(scene.tokens.get(doc.id!));
    return !actual || (Object.keys(design) as (keyof Design)[]).some(key=>actual[key] !== design[key]);
  });
  if (failed.length) throw Error('Foundry did not save artwork on ' + failed.length + ' of ' + tokens.length + ' tokens.');
  ui.notifications!.info('Updated ' + tokens.length + (tokens.length === 1 ? ' token.' : ' tokens.'));
}

interface Sheet {
  document?:Placed; token?:ArtDoc; actor?:ActorDoc; isEditable?:boolean;
  options?:{token?:ArtDoc;actor?:ActorDoc};
}
export function registerTokenArtControls(open:Editor) {
  let nextToggleId = 0;
  function attach(app:Sheet,root:HTMLElement,prototype:boolean) {
    if (!game.user?.isGM) return;
    const enabled = game.settings!.get(MODULE,'tokenCreatorEnabled');
    root.classList.toggle('pst-hide-token-rings',enabled && game.settings!.get(MODULE,'tokenCreatorHideRings'));
    if (!enabled) return;
    const candidate = app.document ?? app.token ?? app.options?.token;
    const placed = prototype ? undefined : candidate as Placed | undefined;
    const owner = prototype ? app.actor ?? app.options?.actor ?? (candidate?.actor as ActorDoc | undefined) :
      placed?.baseActor ?? (placed?.actorId ? game.actors?.get(placed.actorId) : undefined);
    if (!owner || (!prototype && !placed)) return;
    const actor = owner as ActorDoc;
    if (actor.pack || !actor.isOwner || app.isEditable === false) return;

    const path = root.querySelector<HTMLElement>('[name="texture.src"]');
    const row = path?.closest<HTMLElement>('.form-group');
    if (!row || !path || row.parentElement?.querySelector('.pvt-token-art')) return;
    const group = document.createElement('div');
    group.className = 'form-group pvt-token-art';
    group.innerHTML = '<label>Scene Tools Token Art</label><div class="form-fields"><input type="checkbox"><img alt="Token preview"><small></small><button type="button" data-edit>Edit</button></div>';
    row.after(group);
    const toggle = group.querySelector('input')!;
    const preview = group.querySelector('img')!;
    const edit = group.querySelector<HTMLButtonElement>('[data-edit]')!;
    toggle.id = 'pst-token-art-' + ++nextToggleId;
    group.querySelector('label')!.htmlFor = toggle.id;
    const status = group.querySelector('small')!;
    const current = () => placed ?? actor.prototypeToken;
    const fields = row.querySelector<HTMLElement>('.form-fields') ?? row;
    const wasInert = fields.inert;
    function refresh() {
      const token = current();
      const design = toggle.checked ? designFor(token,true) : undefined;
      fields.inert = wasInert || toggle.checked;
      fields.classList.toggle('pvt-art-locked',toggle.checked);
      status.textContent = design ? design.baked ? 'Baked' : 'Dynamic' : '';
      const src = token.texture.src;
      preview.hidden = !src || src.includes('*');
      if (!preview.hidden) {
        preview.src = src!;
        if (design && !design.baked) showDynamic(preview,{texture:token.texture,flags:{[MODULE]:{creator:design}}});
      }
    }
    let previousPath = current().texture.src;
    function sync() {
      const src = current().texture.src;
      // Do not let a later sheet submission restore the image used before Edit.
      if (path && src && src !== previousPath && "value" in path) path.value = src;
      previousPath = src;
      toggle.checked = !!designFor(current());
      toggle.removeAttribute('name');
      refresh();
    }
    function launch() {
      void open(actor,false,placed,sync).catch(error=>{sync();ui.notifications!.error(String(error));});
    }
    toggle.onchange = () => {
      refresh();
      if (toggle.checked && !designFor(current(),true)) {launch();return;}
      if (toggle.checked === !!designFor(current())) toggle.removeAttribute('name');
      else toggle.name = 'flags.' + MODULE + '.artEnabled';
    };
    edit.onclick = launch;
    sync();
  }
  Hooks.on('renderTokenConfig',(app:Sheet,root:HTMLElement)=>attach(app,root,false));
  Hooks.on('renderPrototypeTokenConfig',(app:Sheet,root:HTMLElement)=>attach(app,root,true));
}
