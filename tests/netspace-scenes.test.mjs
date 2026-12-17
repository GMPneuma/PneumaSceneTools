import "./window-environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import {environment,makeScene} from "./netarch/helpers.mjs";

const {isNetspaceScene}=await import("../dist/scripts/netspace-scene.js");
const {addSceneButton}=await import("../dist/scripts/scene-controls.js");
const {createMapPin,pinningEnabled}=await import("../dist/scripts/map-pins-data.js");
const {importPins}=await import("../dist/scripts/map-pin-transfer.js");
const {placeModularTile}=await import("../dist/scripts/modular-scenes.js");
const {recordModularEdit,undoModularEdit}=await import("../dist/scripts/modular-undo.js");
const {applySceneOverrides,prepareScene}=await import("../dist/scripts/scene-import.js");
const {ensureRegionHazard,saveTrap,sceneHazard}=await import("../dist/scripts/traps/documents.js");
const {createHazardAccessPoint}=await import("../dist/scripts/traps/access-points.js");
const {blankTrap}=await import("../dist/scripts/traps/model.js");

const netFlags={links:{architectureUuid:"Item.arch",meatspaceSceneUuid:"Scene.meat"}};
function setup(){
  environment();
  const scene=makeScene();
  scene.flags={"pneuma-nettools":structuredClone(netFlags),"pneuma-scenetools":{mapPinning:true}};
  globalThis.canvas={scene};
  game.modules=new Map([["pneuma-combattools",{active:true}]]);
  return scene;
}

test("Scene Tools recognizes linked and stored NetSpace and tells the GM on toolbar click",()=>{
  const scene=setup();
  const warnings=[];
  globalThis.ui={notifications:{warn:message=>warnings.push(message)}};
  assert.equal(isNetspaceScene(scene),true);
  assert.equal(isNetspaceScene({flags:{"pneuma-nettools":{sourceArchitecture:"Item.arch"}}}),true);
  assert.equal(isNetspaceScene({flags:{"pneuma-nettools":{accessPoint:true}}}),false);
  const controls={tokens:{tools:{}}};
  let opened=0;
  addSceneButton(controls,"tokens","hazards","Hazards","triangle",()=>opened++);
  assert.equal(warnings.length,0);
  controls.tokens.tools.hazards.onChange();
  assert.equal(opened,0);
  assert.equal(warnings.length,1);
  assert.match(warnings[0],/NetSpace.*MeatSpace/);
  canvas.scene=makeScene();
  controls.tokens.tools.hazards.onChange();
  assert.equal(opened,1);
  assert.equal(warnings.length,1);
});

test("NetSpace rejects hazards, pins, tiles, undo and scene imports before creating documents",async()=>{
  const scene=setup();
  const region={parent:scene,id:"region"};
  assert.equal(pinningEnabled(scene),false);
  scene.update=scene.createEmbeddedDocuments=()=>assert.fail("NetSpace must not be written");
  const blocked=/cannot add content to NetSpace/;
  for (const operation of [
    ()=>ensureRegionHazard(region),
    ()=>saveTrap(sceneHazard(scene,"hazard"),blankTrap()),
    ()=>createHazardAccessPoint(scene,blankTrap()),
    ()=>createMapPin(scene,{}),
    ()=>importPins(scene,"invalid bundle"),
    ()=>placeModularTile(scene,0,0,"tile.webp"),
    ()=>recordModularEdit(scene,()=>assert.fail("a protected scene may not be edited")),
    ()=>undoModularEdit(scene),
    ()=>applySceneOverrides(scene,{},{}),
    ()=>prepareScene("map.webp",{kind:"Foundry Scene",data:{flags:scene.flags}},[],false,"json"),
  ]) await assert.rejects(operation,blocked);
});
