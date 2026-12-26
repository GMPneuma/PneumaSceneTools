import {MODULE_ID} from "./settings.js";

const FEATURES = [
  {title:"Quick Scene Importer", keys:["defaultGrid","defaultDarkness","defaultGlobalLight"]},
  {title:"Soundboard", keys:["soundboardEnabled"]},
  {title:"Scene Previews", keys:["scenePreviewsEnabled"]},
  {title:"Map POI", keys:["mapPinDefaultsMenu"]},
  {title:'Token Creator',keys:['tokenCreatorEnabled','tokenFrameManager','tokenCreatorSettings']},
  {title:"Artwork", keys:["mookArtworkMenu","vehicleArtworkMenu"]},
  {title:"Scene Tools HUD", keys:["vehicleHudColorMode","vehicleHudColor"]},
  {title:"MookMaker", keys:["mookNameSettings","skillClassificationsMenu","confirmPurgeGear","retainWeaponAmmunition"]},
] as const;

export function groupFeatureSettings(html:JQuery|HTMLElement):void {
  const root=html instanceof HTMLElement?html:html[0];
  if(!root||root.querySelector(".pneuma-feature-settings"))return;
  const groups=FEATURES.map(feature=>({title:feature.title,rows:feature.keys.map(key=>
    (()=>{const control=root.querySelector(`[name="${MODULE_ID}.${key}"], [data-key="${MODULE_ID}.${key}"], [data-submenu="${MODULE_ID}.${key}"]`);
      return control?.closest<HTMLElement>(".pneuma-ap-reveal-settings")??control?.closest<HTMLElement>(".form-group");})()
  ).filter((row):row is HTMLElement=>Boolean(row))})).filter(group=>group.rows.length);
  const rows=new Set(groups.flatMap(group=>group.rows));
  const anchor=[...root.querySelectorAll<HTMLElement>(".form-group,.pneuma-ap-reveal-settings")].find(row=>rows.has(row));
  if(!anchor)return;
  // Keep native controls and listeners intact, including settings-menu buttons.
  for(const group of groups){
    const section=document.createElement("fieldset");section.className="pneuma-feature-settings";section.dataset.category=MODULE_ID;
    const legend=document.createElement("legend");legend.textContent=group.title;section.append(legend);
    anchor.before(section);
  }
  [...root.querySelectorAll(".pneuma-feature-settings")].forEach((section,index)=>{
    for(const row of new Set(groups[index]!.rows))section.append(row);
  });
}

export function registerSettingsLayout():void {
  Hooks.once("setup", () => {
    for (const key of ["soundboardEnabled", "scenePreviewsEnabled", "tokenCreatorEnabled"] as const) {
      const setting = game.settings!.settings.get(`${MODULE_ID}.${key}`);
      if (setting) setting.config = !!game.user?.isGM;
    }
  });
  Hooks.on("renderSettingsConfig",(_app:SettingsConfig,html:JQuery)=>groupFeatureSettings(html));
}
