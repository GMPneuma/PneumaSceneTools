import {MODULE_ID} from "./settings.js";

declare global {interface SettingConfig {
  "pneuma-scenetools.vehicleHudColorMode":string;
  "pneuma-scenetools.vehicleHudColor":string;
}}

export function hudControls(root: HTMLElement, side: "left" | "right" = "left"): HTMLElement {
  const existing = root.querySelector<HTMLElement>('.pneuma-vehicle-controls[data-hud-side="' + side + '"]');
  if (existing) return existing;
  const group = document.createElement("div");
  group.className = "pneuma-vehicle-controls";
  group.dataset.hudSide = side;
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Scene Tools controls");
  const native = root.querySelector(":scope > .col." + side + ":not(.pneuma-combat-column)");
  // A standalone combat HUD has only the action column, sometimes inside a template wrapper.
  const standalone = side === "right" && !native ? root.querySelector(".col.right.pneuma-combat-column") : null;
  (native ?? standalone ?? root).append(group);
  return group;
}

export function hudButton(label: string, markup: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "control-icon";
  button.dataset.tooltip = label;
  button.setAttribute("aria-label", label);
  button.innerHTML = markup;
  return button;
}

export function styleVehicleHud(root:HTMLElement):void {
  const groups=root.querySelectorAll<HTMLElement>('.pneuma-vehicle-controls');
  const controls=groups[0];
  if(!controls)return;
  // Attribute controls (such as elevation) use larger numeric text than HUD icons.
  // Match an actual native icon button, not the first control in the column.
  const native=[...root.querySelectorAll<HTMLElement>(':scope > .col > :is(button[data-action], .control-icon)')]
    .find(button=>!button.matches('.attribute')&&!button.querySelector('input')&&(!button.children.length || button.querySelector(':scope > i')));
  if(native){
    const style=getComputedStyle(native);
    if(native.parentElement)controls.style.rowGap=getComputedStyle(native.parentElement).rowGap;
    for(const button of controls.querySelectorAll<HTMLElement>(':scope > .control-icon')){
      for(const property of ['width','height','min-width','min-height','padding','margin','box-sizing','font-size','line-height','border-radius'])button.style.setProperty(property,style.getPropertyValue(property));
    }
    const icon=native.querySelector('i');
    controls.style.setProperty('--vehicle-hud-icon-size',icon?getComputedStyle(icon).fontSize:style.fontSize);
  }
  const mode=game.settings?.get(MODULE_ID,'vehicleHudColorMode');
  const color=mode==='combat' && game.modules?.get('pneuma-combattools')?.active
    ? 'var(--pneuma-cth-icon-color, currentColor)'
    : mode==='custom'?game.settings?.get(MODULE_ID,'vehicleHudColor'):undefined;
  for(const group of groups){
    if(color)group.style.setProperty('--vehicle-hud-color',color);
    else group.style.removeProperty('--vehicle-hud-color');
  }
}

export function registerVehicleHudStyle():void {
  const refresh=()=>{const root=document.getElementById('token-hud');if(root)styleVehicleHud(root);};
  game.settings!.register(MODULE_ID,'vehicleHudColorMode',{
    name:'Scene Tools HUD icon color',hint:'Use native colors, a custom color, or match Combat Tools when active.',scope:'world',config:true,type:String,default:'native',
    choices:{native:'Native',custom:'Custom',...(game.modules?.get('pneuma-combattools')?.active?{combat:'Match to Combat Tools'}:{})},onChange:refresh,
  });
  game.settings!.register(MODULE_ID,'vehicleHudColor',{
    name:'Scene Tools HUD custom color',hint:'Used when Scene Tools HUD icon color is Custom.',scope:'world',config:true,default:'#ffffff',
    // Foundry v12 supports DataField settings, omitted by the pinned typings.
    // @ts-expect-error Native ColorField renders the color picker.
    type:new foundry.data.fields.ColorField(),onChange:refresh,
  });
}
