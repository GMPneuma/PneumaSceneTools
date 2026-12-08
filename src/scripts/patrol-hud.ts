import {MODULE_ID} from "./settings.js";
import {patrolAvailable,patrolConfig,savePatrol} from "./patrol-runtime.js";
import {hudButton, hudControls, styleVehicleHud} from "./vehicle-hud-style.js";

export function registerPatrolHud(edit:(token:TokenDocument)=>Promise<void>):void {
  let refresh:((token:TokenDocument)=>void)|undefined;
  const mount=(hud:TokenHUD,root:HTMLElement)=>{
    const token=hud.object?.document;
    if(!root||!token)return;
    root.querySelectorAll('[data-patrol-hud]').forEach(button=>button.remove());
    refresh=changed=>{if(changed.uuid===token.uuid&&root.isConnected)mount(hud,root);};
    if(!game.user?.isGM||!patrolAvailable(token))return;
    const controls = hudControls(root);
    let busy=false;
    const add=(action:string,label:string,icon:string,run:()=>Promise<void>)=>{
      const button = hudButton(label, `<i class="fas ${icon}" aria-hidden="true"></i>`);
      button.dataset.patrolHud = action;
      const activate=(event:Event)=>{
        event.preventDefault();event.stopPropagation();
        if(busy||!game.user?.isGM)return;
        busy=true;button.setAttribute('aria-disabled','true');
        void run().catch(error=>ui.notifications?.error(String(error))).finally(()=>{busy=false;if(root.isConnected)mount(hud,root);});
      };
      button.addEventListener('click',activate);controls.append(button);
    };
    add('edit','Edit Patrol','fa-route',()=>edit(token));
    const enabled=patrolConfig(token).enabled;
    add('toggle',enabled?'Stop Patrol':'Start Patrol',enabled?'fa-stop':'fa-play',async()=>{
      const config=patrolConfig(token);await savePatrol(token,{...config,enabled:!config.enabled});
    });
    requestAnimationFrame(()=>styleVehicleHud(root));
  };
  Hooks.on('renderTokenHUD',mount);
  Hooks.on('updateToken',(token:TokenDocument,changes:Record<string,unknown>)=>{
    const flags=foundry.utils.getProperty(changes,`flags.${MODULE_ID}`) as Record<string,unknown>|undefined;
    if(flags&&('patrol' in flags||'-=patrol' in flags)||Object.keys(changes).some(key=>key.startsWith(`flags.${MODULE_ID}.patrol`)||key===`flags.${MODULE_ID}.-=patrol`))refresh?.(token);
  });
  Hooks.on('canvasTearDown',()=>{refresh=undefined;});
}
