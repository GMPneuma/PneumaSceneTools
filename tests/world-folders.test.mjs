import './window-environment.mjs';
globalThis.Token = class {_applyRenderFlags(){}};
import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {Collection, environment, getPath} from "./netarch/helpers.mjs";
import {ensureSceneToolsFolder, findSceneToolsFolder, WORLD_FOLDERS} from "../dist/scripts/world-folders.js";


test("concurrent Actor features share one SceneTools root; Scene and Item roots remain separate",async()=> {
  environment();
  const [templates,promoted,root]=await Promise.all([ensureSceneToolsFolder("Actor",WORLD_FOLDERS.mookTemplates),ensureSceneToolsFolder("Actor",WORLD_FOLDERS.mookPromoted),ensureSceneToolsFolder("Actor")]);
  const roots=game.folders.filter(folder=>folder.name==="SceneTools");assert.equal(roots.length,1);
  for(const child of [templates,promoted]) assert.equal(child.folder.id,roots[0].id);
  const imported=await ensureSceneToolsFolder("Scene",WORLD_FOLDERS.scenes),itemFolder=await ensureSceneToolsFolder("Item","Generated Items");
  assert.notEqual(imported.folder,templates.folder);assert.notEqual(itemFolder.folder,templates.folder);
  assert.equal(game.folders.filter(folder=>folder.name==="SceneTools").length,3);
  assert.equal((await ensureSceneToolsFolder("Actor")).id,root.id);
});

test("players cannot provision in-world folders",async()=>{
  const {player}=environment();game.user=player;
  await assert.rejects(ensureSceneToolsFolder("Actor"),/Only a GM/);assert.equal(game.folders.size,0);
});

test("renamed current roots and children are reused when restoring a missing folder",async()=>{
  environment();
  const root=await Folder.create({name:"Renamed root",type:"Actor",folder:null,flags:{"pneuma-scenetools":{SceneToolsFolder:"root"}}});
  const templates=await Folder.create({name:"Renamed templates",type:"Actor",folder:root.id,flags:{"pneuma-scenetools":{SceneToolsFolder:"MookMaker Templates"}}});
  assert.equal(await ensureSceneToolsFolder("Actor",WORLD_FOLDERS.mookTemplates),templates);
  const promoted=await ensureSceneToolsFolder("Actor",WORLD_FOLDERS.mookPromoted);
  assert.equal(promoted.folder.id,root.id);
  assert.equal(game.folders.filter(folder=>folder.folder===null).length,1);
  assert.equal(game.folders.size,3);
});

test("Scene and MookMaker startup use one module namespace without duplicate settings or APIs",async()=> {
  const env=environment(),settings=new Set(),menus=new Set(),hooks=[];
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
  CONFIG.PlaylistSound={documentClass:class {sync(){}}};
  foundry.helpers={interaction:{KeyboardManager:{MODIFIER_KEYS:{ALT:'Alt',SHIFT:'Shift'}}}};
  game.keybindings={register(){}};
  foundry.data.fields={ColorField:class {}};
  CONFIG.Token={objectClass:class {_onUpdate(){} control(){return true}}};
  globalThis.PrimarySpriteMesh=class {resize() {}};
  globalThis.Application=class {static get defaultOptions(){return {};}};
  globalThis.FormApplication=class extends Application {};
  globalThis.FilePicker=class extends Application {};
  globalThis.window=new EventTarget();
  globalThis.document={addEventListener(){}};
  game.modules=new Map([["pneuma-scenetools",{}]]);
  game.settings.register=(scope,key,config)=>{assert.equal(scope,"pneuma-scenetools");assert.ok(!settings.has(key),`Duplicate setting ${key}`);settings.add(key);env.values.set(key,config.default);};
  game.settings.registerMenu=(scope,key)=>{assert.equal(scope,"pneuma-scenetools");assert.ok(!menus.has(key));menus.add(key);};
  const callbacks=new Map();Hooks.once=(key,callback)=>{const list=callbacks.get(key)??[];list.push(callback);callbacks.set(key,list);};
  Hooks.on=(key,callback)=>hooks.push({key,callback});
  await import("../dist/scripts/main.js");await import("../dist/scripts/mookmaker/entry.js");for (const callback of callbacks.get("init")) callback();
  const api=game.modules.get("pneuma-scenetools").api;
  assert.equal(typeof api.openSceneCreator,"function");assert.equal(api.netArchScanner,undefined);
  assert.deepEqual(Object.keys(api).sort(),["hazardCounter","openModularSceneCreator","openPatrols","openSceneCreator","sceneEffects","tokenArt","traps"]);
  assert.equal(typeof api.tokenArt.showDynamic,"function");
  assert.ok(!settings.has("tokenCreatorMode") && settings.has("tokenCreatorRing") && menus.has("tokenFrameManager"));
  assert.equal(typeof api.openPatrols,"function");
  assert.equal(typeof api.openModularSceneCreator,"function");assert.ok(settings.has("modularCollections"));
  assert.equal(typeof api.sceneEffects.apply,"function");
  assert.equal(typeof api.traps.open,"function");assert.ok(settings.has("trapPresets"));
  assert.equal(settings.has("hideRevealAll"),false);assert.equal(settings.has("showLabels"),false);assert.equal(env.values.get("showRevealAll"),true);
  assert.ok(settings.has("skillClassifications"));assert.ok(!settings.has("apTypes"));assert.ok(settings.has("defaultGrid"));
  assert.ok(settings.has("pinTemplate"));assert.ok(hooks.some(hook=>hook.key==="hoverNote"));
  assert.ok(!menus.has("manageTypes"));assert.ok(hooks.some(hook=>hook.key==="renderSceneDirectory"));
  assert.equal(hooks.filter(hook=>hook.key==="preCreateToken").length,2);
});

test("MookMaker provisions its own default template",async()=> {
  environment();
  game.users.activeGM=game.user;
  globalThis.FormApplication=class {};
  foundry.utils.getProperty=getPath;
  game.i18n={localize:key=>key.includes("DefaultMook") ? "Default Mook" : key};
  const template=JSON.parse(await readFile(new URL("../src/templates/default-mook.json",import.meta.url),"utf8"));
  const originalFetch=globalThis.fetch;globalThis.fetch=async path=>{assert.equal(path,"modules/pneuma-scenetools/templates/default-mook.json");return {ok:true,json:async()=>structuredClone(template)};};
  const originalCreate=Folder.create;
  Folder.create=async data=>{
    const folder=await originalCreate(data);
    folder.folder=game.folders.get(data.folder)??null;
    folder.setFlag=async(scope,key,value)=>{folder.flags??={};folder.flags[scope]??={};folder.flags[scope][key]=value;};
    return folder;
  };
  Actor.create=async data=>{
    const actor={...structuredClone(data),id:"default-mook",folder:game.folders.get(data.folder),items:new Collection(data.items.map((item,i)=>({...item,id:`item-${i}`})))};
    game.actors.set(actor.id,actor);return actor;
  };
  try {
    const {ensureMookMakerFolders,isTemplateActor}=await import("../dist/scripts/mookmaker/folders.js");

    await ensureMookMakerFolders();
    assert.equal(game.folders.filter(folder=>folder.name==="SceneTools"&&folder.type==="Actor").length,1);
    for(const name of [WORLD_FOLDERS.mookTemplates,WORLD_FOLDERS.mookPromoted]) assert.ok(game.folders.find(folder=>folder.name===name));
    assert.equal(game.actors.size,1);assert.equal(isTemplateActor(game.actors.get("default-mook")),true);
    assert.equal(game.actors.get("default-mook").img,"modules/pneuma-scenetools/assets/actor/default-mook.png");
    await ensureMookMakerFolders();assert.equal(game.actors.size,1);assert.equal(game.folders.size,3);
  } finally {globalThis.fetch=originalFetch;}
});

test("moved current Mook templates including intentionally empty Actors are preserved without fetching defaults",async()=>{
 environment();game.users.activeGM=game.user;
 const actor={id:"custom",type:"character",name:"Custom",folder:{id:"elsewhere"},items:new Collection(),flags:{"pneuma-scenetools":{IsDefaultMookTemplate:true}}};
 game.actors.set(actor.id,actor);
 const fetch=globalThis.fetch;globalThis.fetch=()=>{throw Error("Must not fetch or overwrite current template")};
 try {const {ensureMookMakerFolders}=await import("../dist/scripts/mookmaker/folders.js");await ensureMookMakerFolders();}
 finally {globalThis.fetch=fetch;}
 assert.equal(game.actors.size,1);assert.equal(actor.folder.id,"elsewhere");assert.equal(actor.name,"Custom");assert.equal(actor.items.size,0);
});

test("promoted Actors cannot replace the default template",async()=>{
 environment();game.users.activeGM=game.user;game.i18n={localize:key=>key};
 const folder=await ensureSceneToolsFolder("Actor",WORLD_FOLDERS.mookPromoted);
 game.actors.set("legacy",{id:"legacy",type:"character",folder,flags:{"pneuma-scenetools":{IsDefaultMookTemplate:true}}});
 game.actors.set("moved",{id:"moved",type:"character",folder:{id:"elsewhere"},flags:{"pneuma-scenetools":{IsDefaultMookTemplate:true,PromotedFromMookMaker:true}}});
 const original=globalThis.fetch;globalThis.fetch=async()=>({ok:true,json:async()=>({items:[]})});
 let created;Actor.create=async data=>created=data;
 try {const {ensureMookMakerFolders}=await import("../dist/scripts/mookmaker/folders.js");await ensureMookMakerFolders();}
 finally {globalThis.fetch=original;}
 assert.equal(created.flags["pneuma-scenetools"].IsDefaultMookTemplate,true);
 assert.equal(created.folder,findSceneToolsFolder("Actor",WORLD_FOLDERS.mookTemplates).id);
});
