import {netCommandOnly} from "../user-update.js";
import {hazardsAvailable, HAZARD_DEPENDENCY_MESSAGE} from "./dependency.js";
import {MODULE_ID} from "../settings.js";
import {authority, triggerRegion, trapData, traps, syncAccessPoint, updateTrap,  cleanupHazardActor} from "./documents.js";
import {hasTrigger} from "./model.js";
import {activation, isActivationAction} from "./activation-state.js";
import {resolve} from "./activation.js";
import {enqueue} from "./queue.js";
import {cleanupEffects} from "./effect-cleanup.js";
import {eligible, proposeTargets, scanCamera, devicesMoved} from "./triggers.js";
import {releaseHazardCounter} from "./counter.js";

// Preserve existing entry points while keeping implementation responsibilities separate.
export {activation} from "./activation-state.js";
export type {Activation} from "./activation-state.js";
export {card} from "./activation-card.js";
export {resolve, applyCombatEffect} from "./activation.js";
export {enqueue} from "./queue.js";
export {cleanupEffects} from "./effect-cleanup.js";
export {cameraSees, propose, regionEvent, registerBehavior, manualTrigger} from "./triggers.js";

const hitPoints = new Map<string, number>();
const currentScene=(scene:Scene|null|undefined):scene is Scene=>!!scene&&canvas.ready&&scene.id===canvas.scene?.id;
/** Persist deactivation for destroyed bodies, including unlinked token Actors. Healing never reactivates. */
async function disableDestroyedHazards(scene:Scene):Promise<void>{
  if(!authority()||!currentScene(scene))return;
  for(const d of traps(scene)){
    const t=trapData(d)!,body=scene.tokens.get(t.bodyId),hp=Number(foundry.utils.getProperty(body?.actor??{},"system.derivedStats.hp.value"));
    if(body?.actor&&Number.isFinite(hp)&&hp<=0){
      if(t.armed)await updateTrap(d,{armed:false});
      await releaseHazardCounter(d);
    }
  }
}
// Coalesce maintenance only; player actions and damage events retain their ordering.
const pendingMaintenance = new Map<Scene, {destroyed: boolean; scan: boolean}>();
function maintain(scene: Scene, destroyed = false, scan = true): void {
  if (!authority()||!currentScene(scene)) return;
  const pending = pendingMaintenance.get(scene);
  if (pending) {pending.destroyed ||= destroyed; pending.scan ||= scan; return;}
  const work = {destroyed, scan};pendingMaintenance.set(scene, work);
  void enqueue(async () => {
    pendingMaintenance.delete(scene);
    if (!authority()||!currentScene(scene)) return;
    if (work.destroyed) await disableDestroyedHazards(scene);
    await cleanupEffects(scene);
    if (work.scan && scene.id === canvas.scene?.id) for (const d of traps(scene)) await scanCamera(d);
  });
}
function actorScenes(actor: Actor): Scene[] {
  return (currentScene(canvas.scene)?[canvas.scene]:[]).filter(scene =>
    scene.tokens.some(token => token.actor === actor || token.actor?.uuid === actor.uuid || (!actor.isToken && token.actorId === actor.id)));
}
export function registerRuntime():void {
  Hooks.on("renderChatMessageHTML",(message:ChatMessage,root:HTMLElement)=>{
    const state=activation(message);
    if (!state) return;
    for (const link of root.querySelectorAll<HTMLButtonElement>("[data-trap-message]")) {
      link.onclick=event=>{
        event.preventDefault();
        const selector='[data-message-id="'+CSS.escape(link.dataset.trapMessage!)+'"]';
        const sidebar=ui.sidebar as unknown as {changeTab(tab:string,group:string):void};
        sidebar?.changeTab("chat","primary");
        const target=root.closest(".chat-log")?.querySelector<HTMLElement>(selector)
          ?? document.querySelector<HTMLElement>(".chat-log "+selector);
        if (!target) {ui.notifications?.warn("That card is not loaded in chat. Scroll up in chat to load earlier messages.");return;}
        target.scrollIntoView({behavior:"smooth",block:"center"});
        target.animate([{outline:"2px solid currentColor"},{outline:"2px solid transparent"}],{duration:1500});
      };
    }
    const buttons=root.querySelectorAll<HTMLButtonElement>("[data-trap-action]");
    const available=hazardsAvailable();
    const enabled=available && authority();
    for (const button of buttons) {
      button.disabled=!enabled;
      button.title=available ? "" : HAZARD_DEPENDENCY_MESSAGE;
      button.onclick=event=>{
        event.preventDefault();
        const action=button.dataset.trapAction!;
        if (button.disabled || !authority() || !isActivationAction(action)) return;
        for (const control of buttons) control.disabled=true;
        void enqueue(async()=>{try{await resolve(message,action,state.revision);}finally{ui.chat?.updateMessage(message);}});
      };
    }
  });
  if (!hazardsAvailable()) return;
  const pendingLighting = new Set<Scene>();
  // Foundry fires this after rebuilding light sources, including token and ambient lights.
  Hooks.on("lightingRefresh", () => {
    const scene = canvas.scene;
    if (!authority() || !currentScene(scene) || pendingLighting.has(scene)) return;
    pendingLighting.add(scene);
    void enqueue(async () => {
      pendingLighting.delete(scene);
      if (!authority() || !currentScene(scene)) return;
      for (const device of traps(scene)) {
        const config = device.config;
        if (config?.armed && !config.darkness && hasTrigger(config, "detect")) await scanCamera(device);
      }
    });
  });
  Hooks.on("canvasReady",()=>{
    hitPoints.clear();
    for (const token of canvas.scene?.tokens??[]) {if(token.actor)hitPoints.set(token.actor.uuid,Number(foundry.utils.getProperty(token.actor,"system.derivedStats.hp.value")));}
    if(canvas.scene)maintain(canvas.scene,true);
  });
  Hooks.on("createToken",(token:TokenDocument)=>{if(token.actor)hitPoints.set(token.actor.uuid,Number(foundry.utils.getProperty(token.actor,"system.derivedStats.hp.value")));enqueue(async()=>{
    if(!authority()||!currentScene(token.parent))return;
    for(const d of traps(token.parent)){const t=trapData(d)!;

      if(hasTrigger(t,"detect"))await scanCamera(d);
    }
  });});
  const pendingMoves=new Set<TokenDocument>();
  Hooks.on("canvasTearDown",()=>pendingMoves.clear());
  Hooks.on("updateToken",(token:TokenDocument,change:Record<string,unknown>)=>{
    if(!currentScene(token.parent))return;
    if (["x","y","elevation","rotation","hidden","width","height"].some(k=>k in change)) {
      const queued=pendingMoves.size>0;pendingMoves.add(token);
      if(!queued)enqueue(async()=>{const moved=[...pendingMoves].filter(doc=>currentScene(doc.parent));pendingMoves.clear();await devicesMoved(moved);});
    }
    // Membership also changes for plain effect-area Regions with no trap behavior.
    if (("_regions" in change||"delta" in change||Object.keys(change).some(k=>k.startsWith("delta."))) && token.parent) maintain(token.parent,true,false);
  });
  Hooks.on("deleteToken",(token:TokenDocument)=>{enqueue(async()=>{
    if (!authority() || !token.parent || token.parent.tokens.has(token.id!))return;
    pendingMoves.delete(token);
    if(token.actor)hitPoints.delete(token.actor.uuid);
    if(token.actor){const ids=token.actor.effects.filter(e=>foundry.utils.getProperty(e,`flags.${MODULE_ID}.trapEffect.token`)===token.uuid).map(e=>e.id!);if(ids.length)await token.actor.deleteEmbeddedDocuments("ActiveEffect",ids);}
    try {
      for(const d of traps(token.parent)){
        const t=d.config,changes:Record<string,unknown>={};
        if(t?.moveProgress&&Object.hasOwn(t.moveProgress,token.id!))changes[`moveProgress.-=${token.id}`]=null;
        if(t?.bodyId===token.id)changes.armed=false;
        if(Object.keys(changes).length)await updateTrap(d,changes);
        if(t?.bodyId===token.id&&currentScene(token.parent))await syncAccessPoint(d);
      }
      if(currentScene(token.parent))await cleanupEffects(token.parent);
    } finally {await cleanupHazardActor(token);}
  });});
  Hooks.on("deleteScene",(scene:Scene)=>{enqueue(async()=>{
    if(!authority())return;
    pendingMaintenance.delete(scene);
    for(const token of scene.tokens){
      pendingMoves.delete(token);
      if(token.actor)hitPoints.delete(token.actor.uuid);
      await cleanupHazardActor(token);
    }
  });});
  Hooks.on("updateCombat",(combat:Combat,change:Record<string,unknown>)=>{
    if (!("turn" in change || "round" in change) || !currentScene(combat.scene))return;
    const scene=combat.scene,current=combat.combatant?.tokenId;
    const event=`Combat.${combat.id}.${combat.round}.${combat.turn}`;
    enqueue(async()=>{if(!authority()||!currentScene(scene))return;
      for(const d of traps(scene)){
        const t=trapData(d)!;
        if(hasTrigger(t,"detect"))await scanCamera(d);
        if(current===t.bodyId&&hasTrigger(t,"deviceTurn")){
          const targets=Array.from(triggerRegion(d,t)?.tokens??[]).filter(target=>eligible(t,target)&&Number(foundry.utils.getProperty(target.actor??{},"system.derivedStats.hp.value"))>0);
          await proposeTargets(d,targets,event+".deviceTurn");
        }
      }
      await cleanupEffects(scene);
    });
  });
  Hooks.on("updateWorldTime",()=>{if(canvas.scene)maintain(canvas.scene);});
  for(const hook of ["createWall","updateWall","deleteWall"])Hooks.on(hook,(wall:WallDocument)=>{
    if(wall.parent?.id===canvas.scene?.id)maintain(wall.parent!);
  });
  Hooks.on("updateScene",(scene:Scene,change:Record<string,unknown>)=>{
    if(scene.id===canvas.scene?.id && Object.keys(change).some(key=>["globalLight","globalLightThreshold","darkness","grid","width","height","padding"].includes(key.split(".")[0]!)))maintain(scene);
  });
  Hooks.on("updateActor",(actor:Actor,change:Record<string,unknown>={})=>{
    const old=hitPoints.get(actor.uuid),next=Number(foundry.utils.getProperty(actor,"system.derivedStats.hp.value"));hitPoints.set(actor.uuid,next);
    if(Object.is(old,next) && !Object.keys(change).some(key=>key==="ownership" || key.startsWith("ownership.")))return;
    if(old===undefined && !Number.isFinite(next))return;
    if(old!==undefined&&next<old)void enqueue(async()=>{
      if(!authority())return;
      const ids=actor.effects.filter(e=>foundry.utils.getProperty(e,`flags.${MODULE_ID}.trapEffect.endOnDamage`)===true).map(e=>e.id!);
      if(ids.length)await actor.deleteEmbeddedDocuments("ActiveEffect",ids);
    });
    for(const scene of actorScenes(actor))maintain(scene,true);
  });
  Hooks.on("deleteActiveEffect",(effect:ActiveEffect)=>{
    if(!foundry.utils.getProperty(effect,`flags.${MODULE_ID}.trapEffect`))return;
    const actor=effect.parent;
    if(actor?.documentName === "Actor")for(const scene of actorScenes(actor))maintain(scene,false,false);
  });
  Hooks.on("deleteActor",(actor:Actor)=>{hitPoints.delete(actor.uuid);for(const scene of actorScenes(actor))maintain(scene,false,false);});
  Hooks.on("ready",()=>{if(!currentScene(canvas.scene))return;for(const token of canvas.scene.tokens){if(token.actor)hitPoints.set(token.actor.uuid,Number(foundry.utils.getProperty(token.actor,"system.derivedStats.hp.value")));}maintain(canvas.scene,true);});
  Hooks.on("canvasTearDown",()=>{hitPoints.clear();});
  const refreshPendingCards = () => {
    if (!game.user?.isGM) return;
    for (const message of game.messages ?? []) {
      const state = activation(message);
      if (state && !["done", "skipped"].includes(state.state)) ui.chat?.updateMessage(message);
    }
  };
  Hooks.on("userConnected", refreshPendingCards);
  Hooks.on("updateUser", (_user: User, changes: object) => {
    if (!netCommandOnly(changes)) refreshPendingCards();
  });
  Hooks.on("deleteRegion",(region:RegionDocument)=>enqueue(async()=>{
    if(authority() && currentScene(region.parent))await cleanupEffects(region.parent);

  }));
}
