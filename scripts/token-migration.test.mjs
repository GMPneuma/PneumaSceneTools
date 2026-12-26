import assert from 'node:assert/strict';
import {migrateTokenCreator} from '../dist/scripts/token-migration.js';
import {designFor} from '../dist/scripts/token-dynamic.js';

const values = new Map();
const saved = new Map();
const storage = {getItem:(key,user)=>values.get([key,user].join(':')) ?? null};
const settings = {
  storage:new Map([['world',storage]]),
  set:async(module,key,value)=>{
    assert.equal(module,'pneuma-scenetools');
    const user=key==='tokenFrames' ? undefined : game.user.id;
    values.set([module+'.'+key,user].join(':'),JSON.stringify(value));
    saved.set(key,value);
  }
};
globalThis.game={settings,user:{id:'player',isGM:false},users:{activeGM:{id:'gm'}}};
await migrateTokenCreator();
assert.equal(saved.size,0);
const frames=[{name:'Copper',path:'frames/copper.webp'}];
values.set('pneuma-visualtools.tokenFrames:',JSON.stringify(frames));
values.set('pneuma-visualtools.tokenCreatorAuto:player','false');
values.set('pneuma-visualtools.tokenCreatorMode:player','"dynamic"');
values.set('pneuma-visualtools.tokenCreatorSize:player','1024');
values.set('pneuma-visualtools.tokenCreatorColor:player','"#ffaa00"');
values.set('pneuma-scenetools.tokenCreatorColor:player','"#ffffff"');
values.set('pneuma-visualtools.tokenCreatorRing:gm','"tech"');
await migrateTokenCreator();
assert.equal(saved.size,0);
game.user.isGM=true;
await migrateTokenCreator();
assert.deepEqual(Object.fromEntries(saved),{tokenCreatorAuto:false,tokenCreatorSize:'1024'});
saved.clear();
game.user.id='gm';
await migrateTokenCreator();
assert.deepEqual(Object.fromEntries(saved),{tokenFrames:frames,tokenCreatorRing:'tech'});
saved.clear();
await migrateTokenCreator();
assert.equal(saved.size,0);
const old={source:'old.png',output:'old.png',resolution:512};
const doc={flags:{'pneuma-visualtools':{creator:old},'pneuma-scenetools':{patrol:true}},texture:{src:old.output}};
assert.equal(designFor(doc),old);
doc.flags['pneuma-scenetools'].artEnabled=false;
assert.equal(designFor(doc),undefined);
assert.equal(designFor(doc,true),old);
doc.flags['pneuma-scenetools']={creator:{...old,baked:true}};
assert.equal(designFor(doc).baked,true);
console.log('Token settings migration, frame ownership, fresh worlds and legacy design precedence passed.');
