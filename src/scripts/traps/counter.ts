import {MODULE_ID} from "../settings.js";
import {escapeHTML} from "../escape-html.js";
import {isNetspaceScene,requireSceneToolsDestination} from "../netspace-scene.js";
import {COUNTER_SKILL} from "./model.js";
import {authority,findHazard,trapData,traps,updateTrap,type Hazard} from "./records.js";
import {underNetControl,withNetDeviceTransaction} from "./nettools.js";
import {registerCounterRequests,requestHazardCounter,type CounterAction,type CounterRequest} from "./counter-channel.js";

type Grant={actorId:string;userId:string;previous:number|null};
type Control={id:string;deviceId:string;operatorId:string;userId:string;total:number;grant:Grant|null};
type Attempt={id:string;deviceId:string;operatorId:string;readyAt:number;dv:number;seconds:number};
type CounterState={counterControl?:Control;counterAttempts?:Record<string,Attempt>};
type CounterButton={label:string;action:CounterAction;revision?:string;disabled?:boolean};
type NativeSkill=Item & {createRoll(type:"skill",actor:Actor):{resultTotal:number;roll():Promise<unknown>}};
const state=(hazard:Hazard)=>hazard.config as CounterState|undefined;
const clock=()=>game.time?.worldTime ?? 0;
let queue=Promise.resolve();
function serial<T>(work:()=>Promise<T>):Promise<T> {
  const next=queue.then(work);
  queue=next.then(()=>{},()=>{});
  return next;
}

function hazardFor(device:TokenDocument) {
  const scene=device.parent, uuid=foundry.utils.getProperty(device,`flags.${MODULE_ID}.hazardBody`);
  if (!scene || typeof uuid!=="string" || !device.id) return;
  const hazard=findHazard(scene,uuid.split(".").at(-1)!);
  return hazard?.uuid===uuid && hazard.config?.bodyId===device.id ? hazard : undefined;
}
export function counterControl(device:TokenDocument) {
  const hazard=hazardFor(device);
  const control=hazard && state(hazard)?.counterControl;
  return control?.deviceId===device.id ? control : undefined;
}
const positiveHP=(token:TokenDocument)=>Number(foundry.utils.getProperty(token.actor ?? {},"system.derivedStats.hp.value"))>0;

function sameGrant(a:Grant|null|undefined,b:Grant|null|undefined) {
  return !!a && !!b && a.actorId===b.actorId && a.userId===b.userId;
}
function otherGrants(hazard:Hazard) {
  return Array.from(game.scenes ?? []).flatMap(scene=>traps(scene))
    .filter(other=>other.uuid!==hazard.uuid).map(other=>state(other)?.counterControl?.grant);
}

async function saveControl(hazard:Hazard,control:Control|undefined,save:()=>Promise<void>) {
  const before=state(hazard)?.counterControl?.grant, after=control?.grant, others=otherGrants(hazard);
  const undo:(()=>Promise<void>)[]=[];
  const owner=CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  async function change(grant:Grant,value:number|null,expected:number|null) {
    const actor=game.actors?.get(grant.actorId);
    if (!actor || (actor.ownership[grant.userId] ?? null)!==expected) return;
    const update=async(level:number|null)=>{
      const key="ownership."+(level===null ? "-=" : "")+grant.userId;
      await actor.update({[key]:level} as object);
      if ((actor.ownership[grant.userId] ?? null)!==level) throw Error("Hazard ownership could not be saved.");
    };
    await update(value);
    undo.push(()=>update(expected));
  }
  try {
    if (after && !sameGrant(before,after) && !others.some(grant=>sameGrant(grant,after)))
      await change(after,owner,after.previous);
    if (before && !sameGrant(before,after) && !others.some(grant=>sameGrant(grant,before)))
      await change(before,before.previous,owner);
    await save();
  } catch (error) {
    for (const restore of undo.reverse()) await restore().catch(console.error);
    throw error;
  }
}

function grantFor(hazard:Hazard,device:TokenDocument,user:User):Grant|undefined {
  if (user.isGM) return;
  const base=device.baseActor ?? (device.actorLink ? device.actor : undefined);
  if (!base?.id || !user.id) throw Error("This Hazard Actor cannot be assigned to the operator.");
  const previous=otherGrants(hazard).find(grant=>grant?.actorId===base.id && grant.userId===user.id);
  if (previous || base.testUserPermission(user,"OWNER")) return previous ?? undefined;
  return {actorId:base.id,userId:user.id,previous:base.ownership[user.id] ?? null};
}

function counterSettings(hazard:Hazard) {
  const config=trapData(hazard);
  if (!config || !(config.disarmDV>0) || !(config.disarmSeconds>=0)) return;
  return {dv:config.disarmDV,seconds:config.disarmSeconds};
}
function skillFor(operator:TokenDocument) {
  const name=COUNTER_SKILL.toLowerCase();
  return operator.actor?.items.find(item=>String(item.type)==="skill" &&
    item.name.toLowerCase()===name) as NativeSkill|undefined;
}
const canOperate=(operator:TokenDocument,user:User)=>
  !hazardFor(operator) && positiveHP(operator) && !!operator.actor?.testUserPermission(user,"OWNER");

function operatorFor(hazard:Hazard,id:string|undefined,user:User) {
  const operator=hazard.parent.tokens.get(id ?? "");
  if (!operator || !canOperate(operator,user))
    throw Error("Select a conscious character you own on this scene.");
  return operator;
}
function attackReservation() {
  const combat=game.modules?.get("pneuma-combattools") as {active?:boolean;api?:{
    reserveControlledHazardAttack?(token:TokenDocument,apply:()=>Promise<void>,operator?:TokenDocument):Promise<void>;
  }}|undefined;
  if (!combat?.active || !combat.api?.reserveControlledHazardAttack) throw Error("Update Combat Tools to fire a countered hazard.");
  return combat.api.reserveControlledHazardAttack;
}

async function resolveCounter(request:CounterRequest,user:User) {
  if (!authority() || !user.id) throw Error("An active GM is required to counter hazards.");
  const scene=game.scenes?.get(request.scene,{invalid:false}), device=scene?.tokens.get(request.device);
  const hazard=device && hazardFor(device);
  if (!device || !hazard) throw Error("This Hazard Actor is unavailable.");
  requireSceneToolsDestination(scene);
  const current=counterControl(device);
  if (request.action==="release") {
    if (!current || (current.userId!==user.id && !user.isGM) || current.id!==request.revision)
      throw Error("You no longer control this hazard.");
    await saveControl(hazard,undefined,()=>updateTrap(hazard,{"-=counterControl":null}));
    return "Released control of "+device.name+".";
  }
  if ((device.hidden && !user.isGM) || !positiveHP(device)) throw Error("This hazard is hidden or destroyed.");
  if (underNetControl(hazard)) throw Error("This hazard is under NET control.");
  if (request.action==="attack") {
    if (!current || current.id!==request.revision || (!user.isGM && current.userId!==user.id))
      throw Error("You no longer control this hazard.");
    const owner=game.users?.get(current.userId,{invalid:false});
    if (!owner) throw Error("The operator is unavailable.");
    const operator=operatorFor(hazard,current.operatorId,owner);
    await attackReservation()(device,async()=>{},operator);
    return;
  }
  const settings=counterSettings(hazard);
  if (!settings) throw Error("This hazard has no Electronics/Security counter configured.");
  const operator=operatorFor(hazard,request.operator,user);
  const skill=skillFor(operator);
  if (!skill?.createRoll) throw Error("This character is missing the Electronics/Security Tech skill.");
  if (current?.userId===user.id) throw Error("You already control this hazard.");
  const attemptKey="counterAttempts."+user.id;
  const attempt=state(hazard)?.counterAttempts?.[user.id];
  const valid=attempt?.operatorId===operator.id && attempt.deviceId===device.id && attempt.dv===settings.dv && attempt.seconds===settings.seconds;
  const work=valid ? attempt : undefined;
  if (request.action==="start" && settings.seconds>0) {
    if (!valid) {
      const readyAt=clock()+settings.seconds;
      await updateTrap(hazard,{[attemptKey]:{id:foundry.utils.randomID(),deviceId:device.id!,operatorId:operator.id!,readyAt,...settings}});
    }
    return "Counter started. Finish after "+Math.max(0,Math.ceil((valid ? attempt.readyAt : clock()+settings.seconds)-clock()))+" seconds of game time.";
  }
  if (settings.seconds>0 && (!valid || !work || work.id!==request.revision)) throw Error("Start a new counter attempt.");
  if (work && clock()<work.readyAt) throw Error("Counter ready in "+Math.ceil(work.readyAt-clock())+" seconds of game time.");
  const roll=skill.createRoll("skill",operator.actor!);
  await roll.roll();
  const total=Number(roll.resultTotal), dv=Math.max(settings.dv,current?.total ?? 0);
  if (!Number.isFinite(total)) throw Error("The counter skill roll did not produce a result.");
  const success=total>dv;
  const result=success ? "Now controls "+device.name+"." : "Counter failed.";
  const resolved=attempt ? {["counterAttempts.-="+user.id]:null} : {};
  if (success) {
    const control={id:foundry.utils.randomID(),deviceId:device.id!,operatorId:operator.id!,userId:user.id,total,
      grant:grantFor(hazard,device,user) ?? null};
    await saveControl(hazard,control,()=>updateTrap(hazard,{...resolved,counterControl:control}));
  }
  else if (work) await updateTrap(hazard,resolved);
  const summary=`${COUNTER_SKILL} ${total} vs DV ${dv}. ${result}`;
  await ChatMessage.create({speaker:ChatMessage.getSpeaker({scene,token:operator,actor:operator.actor!}),
    content:`<p><strong>Counter ${escapeHTML(device.name)}:</strong> ${escapeHTML(summary)}</p>`}).catch(console.error);
  return summary;
}

export function counterButton(source:TokenDocument|undefined,device:TokenDocument):CounterButton|undefined {
  const hazard=hazardFor(device), user=game.user;
  if (!hazard || !user?.id || isNetspaceScene(hazard.parent)) return;
  const control=counterControl(device);
  if (control && (control.userId===user.id || user.isGM))
    return {label:"Release hazard control",action:"release",revision:control.id};
  const settings=counterSettings(hazard);
  if (!positiveHP(device) || !settings || (device.hidden && !user.isGM)) return;
  if (!source || source.parent!==device.parent || !canOperate(source,user))
    return {label:"Select a character you control to counter this hazard",action:"start",disabled:true};
  const attempt=state(hazard)?.counterAttempts?.[user.id];
  if (attempt?.operatorId===source.id && attempt.deviceId===device.id && attempt.dv===settings.dv && attempt.seconds===settings.seconds) {
    const remaining=Math.max(0,Math.ceil(attempt.readyAt-clock()));
    return {label:remaining ? "Finish counter ("+remaining+" seconds remaining)" : "Finish Electronics/Security Tech counter",
      action:"finish",revision:attempt.id};
  }
  return {label:"Counter with Electronics/Security Tech",action:"start"};
}

export function useCounterButton(source:TokenDocument|undefined,device:TokenDocument) {
  const button=counterButton(source,device);
  if (!button || button.disabled) throw Error(button?.label ?? "This counter action is unavailable.");
  return requestHazardCounter({action:button.action,scene:device.parent!.id!,device:device.id!,
    operator:source?.id ?? undefined,revision:button.revision});
}

export function counterDeviceAttack(device:TokenDocument) {
  const control=counterControl(device);
  if (!control) return;
  const user=game.user, owner=game.users?.get(control.userId,{invalid:false});
  if (!user || !owner || (user.id!==owner.id && !user.isGM)) throw Error("Another character controls this hazard.");
  const operator=operatorFor(hazardFor(device)!,control.operatorId,owner);
  return {operatorName:operator.actor!.name,async commit(){
    await requestHazardCounter({action:"attack",scene:device.parent!.id!,device:device.id!,revision:control.id});
  }};
}

export function releaseHazardCounter(hazard:Hazard) {
  const control=state(hazard)?.counterControl;
  if (!control) return Promise.resolve();
  return serial(()=>withNetDeviceTransaction(async()=>{
    if (state(hazard)?.counterControl?.id!==control.id) return;
    await saveControl(hazard,undefined,async()=>{
      if (game.scenes?.get(hazard.parent.id!)===hazard.parent)
        await updateTrap(hazard,{"-=counterControl":null});
    });
  }));
}

export function registerHazardCounter() {
  registerCounterRequests((request,user)=>serial(async()=>{
    let message:string|undefined;
    await withNetDeviceTransaction(async()=>{message=await resolveCounter(request,user);});
    return message;
  }));
  Hooks.on("deleteToken",(token:TokenDocument)=>{
    if (!authority() || !token.parent) return;
    for (const hazard of traps(token.parent)) {
      const control=state(hazard)?.counterControl;
      if (control && (control.deviceId===token.id || control.operatorId===token.id)) void releaseHazardCounter(hazard).catch(console.error);
    }
  });
  Hooks.on("deleteScene",(scene:Scene)=>{
    if (authority()) for (const hazard of traps(scene)) void releaseHazardCounter(hazard).catch(console.error);
  });
}
