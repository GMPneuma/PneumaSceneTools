import {NativeFilePicker} from './file-picker.js';
import {load} from './token-dynamic.js';
import {customFrame} from './token-render.js';

const MODULE = 'pneuma-scenetools';
type Entry = {name:string; path:string};
declare global {
  interface SettingConfig {'pneuma-scenetools.tokenFrames':Entry[]}
}
const changes = new EventTarget();
const frames = () => game.settings!.get(MODULE,'tokenFrames');

export function bindFrameList(select:HTMLSelectElement, saved:string, dialog:foundry.applications.api.DialogV2) {
  function fill() {
    const current = select.options.length ? select.value : saved;
    const list = frames();
    select.replaceChildren(new Option(list.length ? 'Select a frame' : 'No frames configured',''));
    for (const entry of list) select.add(new Option(entry.name,entry.path));
    if (current && !list.some(entry => entry.path === current)) {
      select.add(new Option(current === saved ? 'Saved frame' : 'Current frame',current));
    }
    select.value = current;
    select.disabled = select.options.length < 2;
    const empty = select.closest('.pvt-creator-fields')?.querySelector<HTMLElement>('[data-empty]');
    if (empty) empty.hidden = !!select.parentElement?.hidden || !select.disabled;
    select.title = current || 'Scene Tools → Token Creator → Manage Frames';
  }
  fill();
  changes.addEventListener('change',fill);
  dialog.addEventListener('close',()=>changes.removeEventListener('change',fill),{once:true});
}

export function registerTokenFrames() {
  const settings = game.settings!;
  settings.register(MODULE,'tokenFrames',{scope:'world',type:Array,default:[],config:false,
    onChange:()=>changes.dispatchEvent(new Event('change'))});

  class FrameManager extends foundry.applications.api.DialogV2 {
    constructor() {
      super({
        window:{title:'Custom Token Frames'},position:{width:600},
        content:'<div class="pvt-frame-manager"></div>',form:{closeOnSubmit:false},
        buttons:[{action:'save',label:'Save',icon:'fa-solid fa-floppy-disk',callback:()=>this.saveFrames()}],
      });
      this.addEventListener('render',()=>this.setup());
    }
    private busy = false;
    private initial = JSON.stringify(frames());

    private setup() {
      const host = this.element.querySelector<HTMLElement>('.pvt-frame-manager')!;
      host.innerHTML = '<p class="hint">Use a PNG or WebP with a closed, opaque border and a transparent center. Removing an entry keeps the file and existing tokens.</p><div class="pvt-frame-list"></div><button type="button" data-add><i class="fa-solid fa-plus"></i> Add Frame</button>';
      const list = host.querySelector<HTMLElement>('.pvt-frame-list')!;
      const resize = () => this.setPosition({height:'auto'});
      const add = (entry:Entry = {name:'',path:''}) => {
        const row = document.createElement('div');
        row.className = 'pvt-frame-row';
        row.innerHTML = '<img alt=""><div><input type="text" data-name aria-label="Frame name" placeholder="Frame name" maxlength="80" required><input type="text" data-path aria-label="Frame path" placeholder="Frame path" required></div><button type="button" data-browse title="Browse images" aria-label="Browse images"><i class="fa-solid fa-folder-open"></i></button><button type="button" data-remove title="Remove frame" aria-label="Remove frame"><i class="fa-solid fa-trash"></i></button>';
        const name = row.querySelector<HTMLInputElement>('[data-name]')!;
        const path = row.querySelector<HTMLInputElement>('[data-path]')!;
        const preview = row.querySelector('img')!;
        name.value = entry.name;
        path.value = entry.path;
        function refresh() {
          if (path.value.trim()) preview.src = path.value.trim();
          else preview.removeAttribute('src');
        }
        refresh();
        path.onchange = refresh;
        row.querySelector<HTMLButtonElement>('[data-browse]')!.onclick = () => {
          new NativeFilePicker({type:'image',current:path.value,callback:value=>{
            path.value = value;
            if (!name.value.trim()) name.value = value.split('/').pop()!.replace(/\.[^.]+$/,'').replace(/%20/g,' ');
            refresh();
          }}).render(true);
        };
        row.querySelector<HTMLButtonElement>('[data-remove]')!.onclick = () => {row.remove();resize();};
        list.append(row);
        return name;
      };
      for (const entry of frames()) add(entry);
      host.querySelector<HTMLButtonElement>('[data-add]')!.onclick = () => {
        const field = add();
        resize();
        field.focus();
      };
      resize();
    }

    private async saveFrames() {
      if (!game.user?.isGM) return;
      const host = this.element.querySelector<HTMLElement>('.pvt-frame-manager');
      if (this.busy || !host?.querySelector('.pvt-frame-list')) return;
      this.busy = host.inert = true;
      try {
        const entries:Entry[] = [];
        for (const row of Array.from(host.querySelectorAll('.pvt-frame-row'))) {
          const name = row.querySelector<HTMLInputElement>('[data-name]')!.value.trim();
          const path = row.querySelector<HTMLInputElement>('[data-path]')!.value.trim();
          if (!name || !/\.(png|webp)(?:[?#].*)?$/i.test(path)) throw Error('Each frame needs a name and a PNG or WebP path.');
          if (entries.some(f=>f.name.toLowerCase() === name.toLowerCase() || f.path === path))
            throw Error('Use unique names and files for each frame.');
          if (!frames().some(f=>f.path === path)) {
            try { customFrame(await load(path),512); }
            catch (error) { throw Error(name + ' — ' + String(error)); }
          }
          entries.push({name,path});
        }
        if (this.initial !== JSON.stringify(frames())) throw Error('The list changed. Reopen Manage Frames before saving.');
        if (!this.rendered) return;
        await settings.set(MODULE,'tokenFrames',entries);
        await this.close();
      } catch (error) { ui.notifications!.error(String(error)); }
      finally { this.busy = host.inert = false; }
    }
  }
  settings.registerMenu(MODULE,'tokenFrameManager',{name:'Custom Frames',label:'Manage Frames',
    hint:'Manage the token frames available to GMs in this world.',icon:'fa-solid fa-images',type:FrameManager,restricted:true});
}
