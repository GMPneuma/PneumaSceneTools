import {MODULE_ID} from "../settings.js";
import {requireHazards} from "./dependency.js";
import {requireSceneToolsDestination} from "../netspace-scene.js";
import {isAP, underNetControl} from "./nettools.js";
import {type Hazard, authority, center, triggerRegion, effectRegion, operational, regionBehaviorEnabled, TRAP_BEHAVIOR, trapData, traps, syncAccessPoint, updateTrap} from "./documents.js";
import {hasTrigger, type TrapConfig} from "./model.js";
import {activation, type Activation} from "./activation-state.js";
import {card} from "./activation-card.js";
import {enqueue} from "./queue.js";
import {cleanupEffects} from "./effect-cleanup.js";
export function eligible(t: TrapConfig, target: TokenDocument): boolean {
  if (!target.actor || isAP(target) || target.id === t.bodyId || target.id === t.deviceId || foundry.utils.getProperty(target, `flags.${MODULE_ID}.hazardBody`) || foundry.utils.getProperty(target, `flags.${MODULE_ID}.hazardCondition`))
    return false;
  return t.targets === "all" || target.actor.hasPlayerOwner;
}
export function cameraSees(d: Hazard, target: TokenDocument, point = center(target), t = trapData(d)!): boolean {
  const scene = d.parent!, source = scene.tokens.get(t.deviceId);
  if (!source || target.elevation < (d.elevation.bottom ?? -Infinity) || target.elevation > (d.elevation.top ?? Infinity) || scene.id !== canvas.scene?.id)
    return false;
  const origin = center(source), radius = t.range * scene.grid.size / scene.grid.distance;
  const distance = Math.hypot(point.x - origin.x, point.y - origin.y, (target.elevation - source.elevation) * scene.grid.size / scene.grid.distance);
  if (distance > radius)
    return false;
  if (t.walls && CONFIG.Canvas.polygonBackends.sight.testCollision(origin, point, {type: "sight", mode: "any"}))
    return false;
  if (!t.darkness && !(canvas.environment?.globalLightSource?.active ?? scene.environment.globalLight.enabled)) {
    const light = canvas.effects?.lightSources;
    if (!light || !Array.from(light.values()).some(source => source.active && source.shape.contains(point.x, point.y)))
      return false;
  }
  return true;
}
/** One transient lookup per activation batch; never retain stale chat state across events. */
function blockedTargets(d: Hazard, event: string): Set<string> {
  const targets = new Set<string>();
  for (const message of game.messages ?? []) {
    const a = activation(message);
    if (a?.region === d.uuid && (!["done", "skipped"].includes(a.state) || a.event === event && event.startsWith("Combat.")))
      targets.add(a.target);
  }
  return targets;
}
export async function propose(d: Hazard, target: TokenDocument, event: string, chain: string[] = [], batch = foundry.utils.randomID(), blocked?: Set<string>): Promise<void> {
  if (!authority() || !operational(d))
    return;
  const t = trapData(d)!;
  if (chain.includes(d.uuid) || chain.length >= 100 || !eligible(t, target))
    return;
  const existing = blocked ?? blockedTargets(d, event);
  if (existing.has(target.uuid))
    return;
  const a: Activation = {region: d.uuid, target: target.uuid, event, kind: "trap", state: "pending", index: 0, config: structuredClone(t), chain: [...chain, d.uuid], error: "", batch, targetName: target.name, rolled: null, revision: 0};
  const created = await ChatMessage.create({
    content: card(a), whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id!),
    speaker: {alias: "Scene Tools · Hazards"}, flags: {[MODULE_ID]: {trapActivation: a}}
  } as unknown as ChatMessage.CreateData);
  if (created) existing.add(target.uuid);
}
export async function proposeTargets(d: Hazard, target: TokenDocument | TokenDocument[], event: string, chain: string[] = []): Promise<void> {
  const triggering = Array.isArray(target) ? target : [target];
  if (!triggering.length || !authority() || !operational(d) || chain.includes(d.uuid) || chain.length >= 100) return;
  const t = trapData(d)!, area = effectRegion(d, t);
  if (!area)
    throw Error("The affected Region no longer exists.");
  const targets = t.targetMode === "region" ? Array.from(area.tokens) : triggering;
  const blocked = blockedTargets(d, event);
  // Region cards share their group; triggering-token cards retain independent groups.
  const batch = t.targetMode === "region" ? foundry.utils.randomID() : undefined;
  for (const token of targets)
    await propose(d, token, event, chain, batch ?? foundry.utils.randomID(), blocked);
}
// These v13 movement events and document methods are absent from the v12 declarations.
const MOVE_IN = "tokenMoveIn";
const MOVE_WITHIN = "tokenMoveWithin";
type Waypoint = {x: number; y: number; elevation: number};
type RegionMovement = {origin: Waypoint; passed: {waypoints: Waypoint[]}};
type Segment = {type: number; from: Waypoint; to: Waypoint; action: string};
type MovingToken = TokenDocument & {segmentizeRegionMovementPath(region: RegionDocument, path: Waypoint[]): Segment[]; testInsideRegion(region: RegionDocument, position: Waypoint): boolean};

/** Consume native Region membership and movement segments; Foundry handles shape holes and elevation. */
export async function regionEvent(event: RegionDocument.RegionEvent, behaviorId?: string): Promise<void> {
  const region = event.region;
  if (!authority() || !canvas.ready || region.parent?.id!==canvas.scene?.id || !regionBehaviorEnabled(region))
    return;
  if (behaviorId && region.behaviors.find(b => String(b.type) === TRAP_BEHAVIOR && !b.disabled)?.id !== behaviorId)
    return;
  if (event.name === CONST.REGION_EVENTS.TOKEN_EXIT) {
    await cleanupEffects(region.parent!);
    return;
  }
  for (const d of traps(region.parent!))
    if (triggerRegion(d)?.id === region.id)
      await hazardRegionEvent(d, event);
}
async function hazardRegionEvent(d: Hazard, event: RegionDocument.RegionEvent): Promise<void> {
  const t = trapData(d)!, region = event.region;
  const data = event.data as {
    token?: TokenDocument;
    movement?: RegionMovement;
    combatant?: Combatant;
  };
  const token = data.token;
  if (!token)
    return;
  if (event.name === CONST.REGION_EVENTS.TOKEN_EXIT) {
    await cleanupEffects(d.parent!);
    return;
  }
  if (!operational(d) || !eligible(t, token))
    return;
  if (hasTrigger(t, "enter") && event.name === CONST.REGION_EVENTS.TOKEN_ENTER)
    await proposeTargets(d, token, "Entered hazard Region");
  // WITHIN also fires on exit. MOVE_OUT would count the same portion twice.
  const eventName: string = event.name;
  if (hasTrigger(t, "move") && data.movement && (eventName === MOVE_IN || eventName === MOVE_WITHIN)) {
    const grid = d.parent!.grid;
    if (!("measurePath" in grid))
      throw Error("Native Region movement measurement is unavailable.");
    const {origin, passed} = data.movement;
    const segments = (token as MovingToken).segmentizeRegionMovementPath(region, [origin, ...passed.waypoints]);
    const {actions} = (CONFIG.Token as unknown as {movement: {actions: Record<string, {teleport: boolean}>}}).movement;
    const {MOVE} = (CONST as unknown as {REGION_MOVEMENT_SEGMENTS: {MOVE: number}}).REGION_MOVEMENT_SEGMENTS;
    let moved = 0;
    for (const segment of segments) {
      if (segment.type === MOVE && !actions[segment.action]!.teleport)
        moved += grid.measurePath([segment.from, segment.to], {}).distance;
    }
    const distance = (eventName === MOVE_WITHIN ? t.moveProgress[token.id!] ?? 0 : 0) + moved;
    if (moved > 0 && (t.distance === 0 || distance >= t.distance))
      await proposeTargets(d, token, "Movement inside hazard Region");
    const end = passed.waypoints.at(-1) ?? origin;
    const progress = (token as MovingToken).testInsideRegion(region, end) && t.distance > 0 ? distance % t.distance : 0;
    if (progress !== (t.moveProgress[token.id!] ?? 0))
      await updateTrap(d, {[`moveProgress.${token.id}`]: progress});
  }
  if (hasTrigger(t, "turnStart") && event.name === CONST.REGION_EVENTS.TOKEN_TURN_START && region.tokens.has(token)) {
    const combat = data.combatant?.parent;
    await proposeTargets(d, token, `Combat.${combat?.id}.${combat?.round}.${combat?.turn}.turnStart`);
  }
  if (hasTrigger(t, "turnEnd") && event.name === CONST.REGION_EVENTS.TOKEN_TURN_END) {
    const combat = data.combatant?.parent;
    await proposeTargets(d, token, `Combat.${combat?.id}.${combat?.round}.${combat?.turn}.turnEnd`);
  }
}
export function registerBehavior(): void {
  class TrapBehavior extends foundry.data.regionBehaviors.RegionBehaviorType<{}> {
    static override defineSchema() {return {};}
    static override events = Object.fromEntries([
      CONST.REGION_EVENTS.TOKEN_ENTER, CONST.REGION_EVENTS.TOKEN_EXIT, MOVE_IN, MOVE_WITHIN,
      CONST.REGION_EVENTS.TOKEN_TURN_START, CONST.REGION_EVENTS.TOKEN_TURN_END
    ].map(name => [name, async function(this: TrapBehavior, event: RegionDocument.RegionEvent) {await enqueue(() => regionEvent(event, this.behavior?.id ?? undefined));}]));
  }
  const config = CONFIG as unknown as {
    RegionBehavior: {
      dataModels: Record<string, unknown>;
    };
  };
  config.RegionBehavior.dataModels[TRAP_BEHAVIOR] = TrapBehavior;
}
export async function deviceMoved(token:TokenDocument):Promise<void>{await devicesMoved([token]);}
/** Coalesce a vehicle and its passengers without dropping any target's detection check. */
export async function devicesMoved(tokens:TokenDocument[]):Promise<void>{
 const scene=tokens[0]?.parent;if(!authority()||!scene)return;
 const moved=tokens.filter(token=>token.parent===scene&&scene.tokens.get(token.id!)===token);
 const byUuid=new Map(moved.map(token=>[token.uuid,token]));
 for(const instance of scene.tokens){
  const target=byUuid.get(String(foundry.utils.getProperty(instance,`flags.${MODULE_ID}.hazardCondition.target`)));
  if(target)await instance.update({x:target.x+(target.width??1)*scene.grid.size,y:target.y,elevation:target.elevation,hidden:target.hidden});
 }
 for(const d of traps(scene)){
  const t=trapData(d)!,body=moved.find(token=>token.id===t.bodyId);
  if(body){await updateTrap(d,{anchor:center(body)});await syncAccessPoint(d);}
  const full=moved.some(token=>token.id===t.bodyId||token.id===t.deviceId||!!Number(token.light?.bright)||!!Number(token.light?.dim));
  await scanCamera(d,full?undefined:moved);
 }
}
export async function scanCamera(d: Hazard, moved?: TokenDocument|TokenDocument[]): Promise<void> {
  const t = trapData(d)!;
  if (!hasTrigger(t, "detect"))
    return;
  if (!operational(d)) {
    if (t.detected.length)
      await updateTrap(d, {detected: []});
    return;
  }
  const targets=moved ? Array.isArray(moved)?moved:[moved] : undefined;
  const changed=new Set(targets?.map(token=>token.id));
  const previous = new Set(t.detected);
  const seen = (targets ?? d.parent!.tokens.contents).filter(target => eligible(t, target) && cameraSees(d, target, center(target), t));
  await proposeTargets(d, seen.filter(target => !previous.has(target.id!)), "Camera detected target");
  const visible = new Set(seen.map(target => target.id!));
  const ids = moved
    ? d.parent!.tokens.filter(target => changed.has(target.id) ? visible.has(target.id!) : previous.has(target.id!)).map(target => target.id!)
    : [...visible];
  if (JSON.stringify(ids) !== JSON.stringify(t.detected))
    await updateTrap(d, {detected: ids});
}
export async function manualTrigger(d: Hazard, tokens: TokenDocument[]): Promise<void> {
  requireHazards();
  if (!authority())
    throw Error("Use the active GM client to trigger hazards.");
  requireSceneToolsDestination(d.parent);
  if (underNetControl(d)) throw Error("This hazard is under NET control.");
  if (!operational(d))
    throw Error("Complete and activate the hazard before triggering it.");
  if (!tokens.length)
    throw Error("Select target tokens first.");
  await proposeTargets(d, tokens, "Manual trigger");
}
