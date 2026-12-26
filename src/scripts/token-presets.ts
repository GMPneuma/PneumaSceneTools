import type {Design} from './token-dynamic.js';
import type {NativeSettingScope} from './user-scope.js';

const MODULE = 'pneuma-scenetools';
export type Style = Omit<Design,'source'|'output'|'radius'|'resolution'|'baked'|'destination'|'x'|'y'>;
interface Preset { name:string; style:Style }
declare global {
  interface SettingConfig {'pneuma-scenetools.tokenCreatorPresets':Preset[]}
}
export function registerPresets() {
  game.settings!.register(MODULE,'tokenCreatorPresets',{scope:'user' as NativeSettingScope,config:false,type:Array,default:[]});
}

export function bindPresets(root:HTMLElement, read:()=>Design|undefined, apply:(style:Style)=>Promise<void>) {
  const settings = game.settings!;
  const list = () => settings.get(MODULE,'tokenCreatorPresets');
  const host = root.querySelector<HTMLElement>('.pst-art-presets')!;
  host.innerHTML = '<label>Preset<select aria-label="Token preset"></select></label>' +
    '<div><input type="text" maxlength="64" placeholder="Preset name" aria-label="Preset name">' +
    '<button type="button" data-save-preset title="Save preset" aria-label="Save preset"><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i></button>' +
    '<button type="button" data-delete-preset title="Delete preset" aria-label="Delete preset"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></div>';
  const select = host.querySelector('select')!;
  const name = host.querySelector('input')!;
  const remove = host.querySelector<HTMLButtonElement>('[data-delete-preset]')!;
  const save = host.querySelector<HTMLButtonElement>('[data-save-preset]')!;
  function syncButtons() {
    const key = name.value.trim();
    save.disabled = !key;
    remove.disabled = !select.value || select.value !== key;
  }
  name.oninput = syncButtons;
  function fill(value = '') {
    select.replaceChildren(new Option('Choose a preset',''));
    for (const item of list()) select.add(new Option(item.name,item.name));
    select.value = name.value = value;
    syncButtons();
  }
  fill();
  select.onchange = () => {
    const entry = list().find(item=>item.name === select.value);
    name.value = entry?.name ?? '';
    syncButtons();
    if (entry) void apply(entry.style).catch(error=>ui.notifications!.error(String(error)));
  };
  async function change(deleting:boolean) {
    if (!game.user?.isGM || host.inert) return;
    const key = deleting ? select.value : name.value.trim();
    if (!key) {name.focus();ui.notifications!.warn('Enter a preset name.');return;}
    const draft = deleting ? undefined : read();
    if (!deleting && !draft) return;
    host.inert = true;
    try {
      const entries = list();
      const matches = (p:Preset)=>p.name.toLowerCase() === key.toLowerCase();
      if (entries.some(matches)) {
        const message = document.createElement('p');
        message.textContent = (deleting ? 'Delete ' : 'Replace ') + key + '? Existing tokens will stay unchanged.';
        if (!await foundry.applications.api.DialogV2.confirm({
          window:{title:'Token Presets'} as foundry.applications.api.ApplicationV2.WindowConfiguration,
          content:message.outerHTML,rejectClose:false})) return;
      }
      const next = entries.filter(p=>!matches(p));
      if (draft) {
        const {source,output,radius,resolution,baked,destination,x,y,...style} = draft;
        next.push({name:key,style});
      }
      await settings.set(MODULE,'tokenCreatorPresets',next.sort((a,b)=>a.name.localeCompare(b.name)));
      fill(deleting ? '' : key);
    } catch (error) {ui.notifications!.error(String(error));}
    finally {host.inert=false;}
  }
  save.onclick = ()=>void change(false);
  remove.onclick = ()=>void change(true);
}
