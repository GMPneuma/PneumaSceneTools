const MODULE_ID="pneuma-nettools";
import {scanner} from "./nettools.js";
import { accessPointTypes, typeImage } from "./nettools.js";
import { gm, trapData, updateTrap, center, regionPosition, hazardPlacementElevation, type Hazard } from "./records.js";
import type { TrapConfig } from "./model.js";
import {requireSceneToolsDestination} from "../netspace-scene.js";
export async function syncAccessPoint(d: Hazard): Promise<void> {
  gm();
  const t = trapData(d)!, scene = d.parent!;
  const marker = t.apId ? scene.tokens.get(t.apId) : undefined, device = scene.tokens.get(t.bodyId || t.deviceId);
  if (!t.apType) {
    if (marker) {
      await marker.delete();
      if (scene.tokens.has(marker.id!)) throw Error("Hazard access point deletion was cancelled.");
    }
    if (t.apId)
      await updateTrap(d, { apId: "" });
    return;
  }
  if (!marker) {
    if (t.apId)
      await updateTrap(d, { apId: "" });
    return;
  }
  if (!scanner()) return;
  const p = device ? center(device) : undefined, size = scene.grid.size * 0.5;
  const position = p ? { x: p.x - size / 2, y: p.y - size / 2, elevation: device!.elevation } : {};
  const changedType = accessPointTypes().some(type => type.id === t.apType) && foundry.utils.getProperty(marker, `flags.${MODULE_ID}.type`) !== t.apType;
  const template = game.actors?.find(a => foundry.utils.getProperty(a, `flags.${MODULE_ID}.templateType`) === t.apType);
  await marker.update({ ...position, name: t.name, ...(changedType ? { "texture.src": template?.prototypeToken.texture.src || typeImage(t.apType), [`flags.${MODULE_ID}.type`]: t.apType } : {}) } as object);
}
/** Place an ordinary Scanner AP from the GM's existing native Actor template. */
export async function createHazardAccessPoint(scene: Scene, t: TrapConfig): Promise<TokenDocument> {
  requireSceneToolsDestination(scene);
  gm();
  if (!t.name.trim())
    throw Error("Name the hazard first.");
  if (!accessPointTypes().some(a => a.id === t.apType))
    throw Error("Choose a NetArch access point type first.");
  const existing = scene.tokens.get(t.apId);
  if (existing)
    return existing;
  const template = () => game.actors?.find(a => foundry.utils.getProperty(a, `flags.${MODULE_ID}.templateType`) === t.apType);
  const actor = template();
  if (!actor)
    throw Error("The selected access point template is unavailable.");
  const body = scene.tokens.get(t.bodyId), region = scene.regions.get(t.triggerRegionId);
  const point = body ? center(body) : region ? regionPosition(region) : canvas.scene?.id === scene.id ? canvas.stage?.pivot : { x: 0, y: 0 };
  const size = scene.grid.size * 0.5;
  const native = await actor.getTokenDocument({ name: t.name, x: (point?.x ?? 0) - size / 2, y: (point?.y ?? 0) - size / 2, elevation: hazardPlacementElevation(region, body), hidden: true, actorLink: false, appendNumber: false, flags: { [MODULE_ID]: scanner()!.freshAP(t.apType) } });
  requireSceneToolsDestination(scene);
  const [created] = (await scene.createEmbeddedDocuments("Token", [native.toObject()] as TokenDocument.CreateData[])) ?? [];
  if (!created)
    throw Error("Access point creation was cancelled.");
  return created;
}
