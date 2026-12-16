import {prepareWindowPage} from './v13-window-fixture.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.PNEUMA_PLAYWRIGHT_MODULE || 'playwright');
const browser=await chromium.launch({channel:'msedge',headless:true});
const dist=process.env.PNEUMA_SCENETOOLS_DIST ?? fileURLToPath(new URL('../dist/',import.meta.url));
const readDist=path=>readFile(resolve(dist,path),'utf8');
// Run the actual v13 entrypoint, isolating unrelated Scene Tools features.
const otherImports={
 'scene-preview':['registerScenePreviews'],lifecycle:['registerFeature'],
 'patrol-runtime':['registerPatrolRuntime'],'patrol-ui':['openPatrols','registerPatrolUI'],
 'modular-creator':['registerModularCreator'],'traps/main':[],'map-pins':['registerMapPins'],
 settings:['registerDefaults','MODULE_ID'],'settings-layout':['registerSettingsLayout'],
 creator:['openSceneCreator','registerSceneCreator'],'world-folders':['ensureSceneToolsFolder','WORLD_FOLDERS']
};
async function startSoundboardClient(previousBinding,enabled=true,isGM=true) {
 const page=await browser.newPage({viewport:{width:900,height:800}});
 await prepareWindowPage(page);
 await page.route('http://soundboard.test/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
 await page.route('http://soundboard.test/scripts/**',async route=>{
  const file=new URL(route.request().url()).pathname.slice(1);
  const stubs=otherImports[file.slice('scripts/'.length,-3)];
  const body=stubs?stubs.map(name=>'export const '+name+'=()=>{};').join('\n'):await readDist(file);
  await route.fulfill({contentType:'text/javascript',body});
 });
 await page.goto('http://soundboard.test/');
 await page.setContent(`<div id="pvt-audio-tools"><div class="window-content" style="width:660px"><div class="pvt-audio-panel"><div class="pvt-sound-grid"><div class="pvt-sound-cell" data-track="s" data-playlist="p"><button class="pvt-sound-tile" data-action="play" title="Metal door opening"><i>♪</i><span>Door</span></button></div></div></div></div></div>`);
 await page.addStyleTag({content:await readDist('styles/soundboard.css')});
 await page.evaluate(({enabled,isGM})=>{
  window.hooks={};window.calls=[];
  window.PlaylistSound=class {sync(){if(this.sound)this.sound.loop=this.repeat;}};
  window.CONFIG={PlaylistSound:{documentClass:PlaylistSound}};
  const listeners=new Map();
  function subscribe(name,fn,once=false) {
   if(!listeners.has(name))listeners.set(name,new Set());
   const registered=listeners.get(name);
   const handler=once?(...args)=>{registered.delete(handler);return fn(...args);}:fn;
   registered.add(handler);
   hooks[name]=(...args)=>{for(const listener of [...registered])listener(...args);};
  }
  window.Hooks={on:(name,fn)=>subscribe(name,fn),once:(name,fn)=>subscribe(name,fn,true)};
  window.foundry={helpers:{interaction:{KeyboardManager:{MODIFIER_KEYS:{ALT:'Alt',SHIFT:'Shift'}}}},utils:{getProperty:(obj,path)=>path.split('.').reduce((o,k)=>o?.[k],obj),mergeObject:(a,b)=>({...a,...b})}};
  window.CONST={PLAYLIST_MODES:{DISABLED:-1}};
  const effects=[];
  window.sound={playing:true,currentTime:30,duration:100,effects,volume:.7,context:{createGain:()=>({gain:{value:1}})},addEventListener(){},applyEffects(next){this.effects=next}};
  window.track={id:'s',name:'Door',path:'door.ogg',playing:true,pausedTime:null,flags:{'pneuma-visualtools':{soundDescription:'Metal door opening'}},sound,async update(data,options){calls.push(data);Object.assign(this,data);hooks.updatePlaylistSound?.(this,data,options);}};
  const tracks=new Map([['s',track]]); tracks.contents=[track];
  window.playlist={id:'p',name:'Effects',mode:-1,visible:true,flags:{'pneuma-visualtools':{includeSoundboard:true},'pneuma-scenetools':{}},sounds:tracks,async playSound(){calls.push('play')},async stopSound(){calls.push('stop')},async stopAll(){calls.push('stop-all')}};
  const settings=new Map();
  window.bindings={};window.keyboardInitialized=false;
  window.game={release:{generation:13},
   settings:{
    register(namespace,key,options){settings.set(namespace+'.'+key,key==='soundboardEnabled'?enabled:options.default);},
    get(namespace,key){
     const id=namespace+'.'+key;
     if(!settings.has(id))throw Error('"'+id+'" is not a registered game setting');
     return settings.get(id);
    }
   },
   keybindings:{register(_namespace,key,config){
    if(keyboardInitialized)throw Error('Cannot register a binding after keyboard initialization');
    bindings[key]=config;
   }},
   user:{isGM},playlists:new Map([['p',playlist]])
  };
  game.playlists[Symbol.iterator]=function*(){yield playlist;};
  window.directoryNode=(folder,entries=[],children=[])=>({folder,entries,children,visible:true});
  game.playlists.tree=directoryNode(null,[playlist]);
  Object.defineProperty(playlist,'playbackOrder',{get(){return this.sounds.contents.map(sound=>sound.id);}});
  playlist.sounds[Symbol.iterator]=function*(){yield track;};
  window.ui={notifications:{error:e=>calls.push(e)}};
 },{enabled,isGM});
 const initialized=await page.evaluate(async(previous)=>{
  window.audio=await import('/scripts/soundboard.js');
  await import('/scripts/main.js');
  audio.Soundboard.prototype.render=function(){window.renderCalls=(window.renderCalls??0)+1;this.rendered=true;return Promise.resolve(this)};
  // Foundry 13 fires init before registering core.keybindings.
  hooks.init();
  const saved=previous===undefined?{}:{'pneuma-visualtools.toggleSoundboard':previous};
  game.settings.register('core','keybindings',{default:saved});
  hooks.setup();
  if (!!hooks.pvtRenderDockButtons !== (game.settings.get('pneuma-scenetools','soundboardEnabled') && game.user.isGM)) throw Error('Unexpected Soundboard dock registration');
  const controls={tokens:{tools:{}}};
  hooks.getSceneControlButtons?.(controls);hooks.getSceneControlButtons?.(controls);
  const directory=document.createElement('section');
  directory.innerHTML='<header class="directory-header"></header>';
  hooks.renderPlaylistDirectory?.({},directory);hooks.renderPlaylistDirectory?.({},directory);
  return {
   enabled:game.settings.get('pneuma-scenetools','soundboardEnabled'),
   tokenControl:typeof controls.tokens.tools['st-soundboard']?.onChange,
   playlistButtons:directory.querySelectorAll('.directory-header [data-pvt-soundboard-open]').length
  };
 },previousBinding);
 assert.deepEqual(initialized,{enabled,tokenControl:enabled&&isGM?'function':'undefined',playlistButtons:enabled&&isGM?1:0},'GM launchers follow the Soundboard setting after setup');
 if(!enabled || !isGM)return page;
 await page.evaluate(()=>{
  window.keyboardInitialized=true;
  window.app=new audio.Soundboard();app.bindContent([document.querySelector('#pvt-audio-tools')]);
 });
 assert.deepEqual(await page.evaluate(()=>bindings.toggleSoundboard.editable),previousBinding??[{key:'KeyS',modifiers:['Alt','Shift']}]);
 return page;
}
try {
 for(const previousBinding of [[{key:'KeyD',modifiers:['Alt']}],[]]){
  const migrated=await startSoundboardClient(previousBinding);
  await migrated.close();
 }
 const progressPage=await startSoundboardClient();
 await checkPlaylistProgress(progressPage);
 await progressPage.close();
 const playerPage=await startSoundboardClient(undefined,true,false);
 await mountPlayingRow(playerPage,false);
 const playerPosition=playerPage.getByRole('slider',{name:'Playback position'});
 assert.equal(await playerPosition.isDisabled(),true,'players see progress even when Soundboard is disabled');
 await playerPage.evaluate(()=>{sound.currentTime=36;});
 await playerPage.waitForFunction(()=>document.querySelector('[data-st-playback-position]').value==='36');
 await setPosition(playerPosition,80);
 assert.equal(await playerPage.evaluate(()=>sharedUpdates.length),0,'players cannot seek via a synthetic change');
 await playerPage.close();
 const page=await startSoundboardClient();
 assert.equal(await page.evaluate(()=>audio.Soundboard.DEFAULT_OPTIONS.window.title),'Scene Tools - Soundboard');
 await page.evaluate(()=>bindings.toggleSoundboard.onDown());
 assert.equal(await page.evaluate(()=>renderCalls),1);
 await page.evaluate(()=>{game.user.isGM=true; const form=document.createElement('form');form.innerHTML='<div class="form-group"><select name="mode"></select></div><div class="form-group"><input name="path"></div><button type="submit">Save</button>';document.body.append(form);hooks.renderPlaylistConfig({document:playlist},form);hooks.renderPlaylistSoundConfig({document:track},form);window.form=form;});
 assert.equal(await page.evaluate(()=>form.querySelector('input[type=checkbox]').name),'flags.pneuma-scenetools.includeSoundboard');
 assert.equal(await page.evaluate(()=>form.querySelector('textarea')),null);
 assert.equal(await page.evaluate(()=>form.querySelector('[data-pvt-sound-image] file-picker').closest('form')===form),true);
 await page.evaluate(()=>{
   const form2=document.createElement('form');form2.innerHTML='<div class="form-group"><select name="mode"><option value="-1">Soundboard Only</option><option value="0" selected>Sequential</option></select></div><button type="submit">Save</button>';document.body.append(form2);hooks.renderPlaylistConfig({document:playlist},form2);window.modeForm=form2;
 });
 assert.equal(await page.evaluate(()=>modeForm.querySelector('[data-pvt-include-soundboard]').hidden),true);
 assert.equal(await page.evaluate(()=>modeForm.querySelector('input').disabled),true);
 await page.evaluate(()=>{modeForm.querySelector('select').value='-1';modeForm.querySelector('select').dispatchEvent(new Event('change'));});
 assert.equal(await page.evaluate(()=>modeForm.querySelector('[data-pvt-include-soundboard]').hidden),false);
 assert.equal(await page.evaluate(()=>modeForm.querySelector('input').disabled),false);
 await page.evaluate(()=>{playlist.mode=0;});
 assert.equal(await page.evaluate(()=>app.getData().boards.length),0);
 await page.evaluate(()=>{playlist.mode=-1;});
 assert.equal(await page.evaluate(()=>app.getData().boards[0].sounds[0].description),'Metal door opening');
 await page.evaluate(()=>{track.description='Rmshot !';track.flags['pneuma-visualtools'].soundDescription='';});
 assert.equal(await page.evaluate(()=>app.getData().boards[0].sounds[0].description),'Rmshot !');
 await page.evaluate(()=>{playlist.flags['pneuma-scenetools'].includeSoundboard=false;}); assert.equal(await page.evaluate(()=>app.getData().boards.length),0);
 const box=await page.locator('.pvt-sound-tile').boundingBox(); assert.ok(Math.abs(box.width-box.height)<2);
 await page.evaluate(()=>{
   const sidebar=document.createElement('div'); sidebar.innerHTML='<div class="currently-playing"><li class="sound" data-sound-id="s" data-playlist-id="p"><input class="sound-volume" type="range" min="0" max="1" step=".01" value=".7"></li></div>';document.body.append(sidebar);
   game.user.isGM=true;track.playing=true;sound.currentTime=30;hooks.renderPlaylistDirectory({},sidebar);hooks.renderPlaylistDirectory({},sidebar);
 });
 assert.equal(await page.locator('.currently-playing .sound-volume').count(),1);
 assert.equal(await page.locator('.sound-volume').inputValue(),'0.7');
 assert.equal(await page.locator('[data-pvt-soundboard-open]').count(),1);
 await page.evaluate(()=>{
   const board=document.createElement('div');board.id='pvt-soundboard';board.style.width='220px';board.innerHTML='<div class="window-content"><h4>Effects</h4><div class="pvt-sound-grid"></div></div>';
   const grid=board.querySelector('.pvt-sound-grid');for(let i=0;i<7;i++){const cell=document.createElement('div');cell.className='pvt-sound-cell';cell.innerHTML='<button class="pvt-sound-tile" title="Metal door opening"><i>♪</i><span>Door '+i+'</span></button>';grid.append(cell);}document.body.append(board);
 });
 const tiles=await page.locator('#pvt-soundboard .pvt-sound-tile').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
 assert.equal(tiles[0].y,tiles[2].y);assert.ok(tiles[3].y>tiles[0].y);assert.ok(tiles[0].w<100);assert.ok(Math.abs(tiles[0].w-tiles[0].h)<2);
 assert.equal(await page.locator('#pvt-soundboard input[type="range"]').count(),0);
 const template=await readDist('templates/soundboard.hbs');assert.ok(!/data-mixer|data-time|data-stop/.test(template));
 await page.evaluate(()=>{
   const parent={id:'parent',uuid:'Folder.parent',name:'Effects',color:'#456',folder:null};
   const child={id:'child',uuid:'Folder.child',name:'Doors',color:null,folder:parent};
   playlist.folder=child;playlist.flags['pneuma-scenetools'].includeSoundboard=true;game.folders={_expanded:{'Folder.child':true}};
   game.playlists.tree=directoryNode(null,[],[directoryNode(parent,[],[directoryNode(child,[playlist])])]);
   window.boardApp=new audio.Soundboard();
 });
 assert.deepEqual(await page.evaluate(()=>{const d=boardApp.getData();return {roots:d.folders.length,parent:d.folders[0].name,child:d.folders[0].children[0].name,sounds:d.boards[0].sounds.length,collapsed:d.folders[0].children[0].collapsed};}),{roots:1,parent:'Effects',child:'Doors',sounds:1,collapsed:false});
 await page.evaluate(()=>{
   const container=document.querySelector('#pvt-soundboard .window-content');
   container.innerHTML='<ol class="directory-list"><li class="directory-item folder collapsed" data-uuid="Folder.child"><header class="folder-header" tabindex="0"><h3>Doors</h3></header><div class="folder-contents"><div class="pvt-sound-grid"><button class="pvt-sound-tile" title="Metal door opening">Door</button></div></div></li></ol>';
   boardApp.bindContent([container]);
 });
 assert.equal(await page.locator('#pvt-soundboard .folder-contents').isVisible(),false);
 await page.click('#pvt-soundboard .folder-header');
 assert.equal(await page.locator('#pvt-soundboard .folder-contents').isVisible(),true);
 assert.equal(await page.evaluate(()=>game.folders._expanded["Folder.child"]),true);
 await page.locator('#pvt-soundboard .folder-header').press('Enter');
 assert.equal(await page.locator('#pvt-soundboard .folder-contents').isVisible(),false);
 assert.equal(await page.evaluate(()=>game.folders._expanded["Folder.child"]),undefined);
 assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('#pvt-soundboard')).backgroundColor),'rgba(12, 14, 18, 0.78)');
 await page.evaluate(async()=>{
   game.user.isGM=true;window.onceTrack=new PlaylistSound();
   Object.assign(onceTrack,{repeat:true,playing:false,flags:{},parent:{mode:-1},sound:{playing:true,loop:true,addEventListener(_type,fn){window.oncePlayListener=fn;}},async update(change){hooks.preUpdatePlaylistSound(this,change,{});for(const [key,value] of Object.entries(change)){if(key==='flags.pneuma-scenetools.soundboardOnce')this.flags['pneuma-scenetools']={soundboardOnce:value};else this[key]=value;}this.sync();}});
   await audio.playSoundboardOnce(onceTrack);
 });
 assert.equal(await page.evaluate(()=>onceTrack.sound.loop),false);
 assert.equal(await page.evaluate(()=>onceTrack.repeat),true);
 assert.equal(await page.evaluate(()=>onceTrack.pausedTime),null);
 await page.evaluate(()=>{onceTrack.sound.loop=true;oncePlayListener();});
 assert.equal(await page.evaluate(()=>onceTrack.sound.loop),false);
 await page.evaluate(async()=>{await onceTrack.update({playing:true});});
 assert.equal(await page.evaluate(()=>onceTrack.sound.loop),true);
 assert.equal(await page.evaluate(()=>onceTrack.repeat),true);
 await page.evaluate(()=>{const change={sounds:[{_id:'s',playing:true}]};hooks.preUpdatePlaylist(playlist,change);window.nativeChange=change;});
 assert.equal(await page.evaluate(()=>nativeChange.sounds[0]['flags.pneuma-scenetools.soundboardOnce']),false);
 await page.addStyleTag({content:'.directory .directory-item {width:100%;margin-left:8px}.directory .subdirectory {width:100%;padding-left:8px}.directory .directory-list {overflow:auto}'});
 await page.evaluate(()=>{
   const content=document.querySelector('#pvt-soundboard .window-content');content.innerHTML='<div class="pvt-simple-soundboard directory"><ol class="directory-list"></ol></div>';
   let list=content.querySelector('ol');
   for(let depth=0;depth<3;depth++){
     const folder=document.createElement('li');folder.className='directory-item folder';folder.innerHTML='<header class="folder-header"><h3>Folder</h3></header><div class="folder-contents"><div class="pvt-sound-grid"></div><ol class="subdirectory"></ol></div>';list.append(folder);
     const grid=folder.querySelector('.pvt-sound-grid');for(let i=0;i<6;i++){const cell=document.createElement('div');cell.className='pvt-sound-cell';cell.innerHTML='<button class="pvt-sound-tile"><span>Long sound effect name</span></button>';grid.append(cell);}list=folder.querySelector('ol');
   }
 });
 const widths=await page.locator('#pvt-soundboard .pvt-sound-grid').evaluateAll(nodes=>nodes.map(node=>({width:node.clientWidth,scroll:node.scrollWidth,right:node.lastElementChild.getBoundingClientRect().right,parentRight:node.parentElement.getBoundingClientRect().right})));
 assert.ok(widths.every(w=>w.scroll<=w.width && w.right<=w.parentRight+1));
 assert.ok(widths[2].width<widths[0].width);
 const overflow=await page.locator('#pvt-soundboard .directory-list, #pvt-soundboard .subdirectory').evaluateAll(nodes=>nodes.map(node=>node.scrollWidth<=node.clientWidth));
 assert.ok(overflow.every(Boolean));
 await page.evaluate(()=>{
   const board=document.querySelector('#pvt-soundboard');board.style.cssText='width:220px;height:320px;display:flex;flex-direction:column';
   const header=document.createElement('header');header.className='window-header';header.style.cssText='height:30px;flex:0 0 30px';header.textContent='Scene Tools - Soundboard';board.prepend(header);
 });
 assert.equal(await page.locator('#pvt-soundboard .window-content').evaluate(node=>node.scrollHeight>node.clientHeight),true);
 await page.locator('#pvt-soundboard .window-content').evaluate(node=>{node.scrollTop=node.scrollHeight;});
 assert.equal(await page.locator('#pvt-soundboard .window-content').evaluate(node=>node.scrollTop>0),true);
 assert.equal(await page.locator('#pvt-soundboard .window-content').evaluate(node=>node.scrollWidth<=node.clientWidth),true);
 const tileTemplate=await readDist('templates/soundboard-tile.hbs');
 assert.ok(tileTemplate.includes('class="pvt-sound-playing"'));
 await page.evaluate(()=>{
   const content=document.querySelector('#pvt-soundboard .window-content');
   content.innerHTML='<div class="pvt-sound-grid"><div data-track="s" data-playlist="p"><button class="pvt-sound-tile" data-action="play"><div class="pvt-sound-art"><i class="fas fa-volume-up"></i><div class="pvt-sound-playing"><b></b><b></b><b></b><b></b></div></div><span>Door</span></button></div></div>';
   game.user.isGM=true;track.parent=playlist;track.playing=false;calls.length=0;boardApp.bindContent([content]);
 });
 const tile=page.locator('#pvt-soundboard .pvt-sound-tile');
 assert.equal(await tile.locator('.pvt-sound-playing').isVisible(),false);
 await tile.click();
 await page.waitForFunction(()=>track.playing && !document.querySelector('#pvt-soundboard .pvt-sound-tile').disabled);
 assert.equal(await tile.getAttribute('aria-label'),'Stop Door');
 assert.equal(await tile.getAttribute('aria-pressed'),'true');
 assert.equal(await tile.locator('.pvt-sound-playing').isVisible(),true);
 assert.equal(await tile.locator('b').first().evaluate(node=>getComputedStyle(node).animationName),'pvt-sound-playing');
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await tile.locator('b').first().evaluate(node=>getComputedStyle(node).animationName),'none');
 await tile.click();
 await page.waitForFunction(()=>!track.playing && !document.querySelector('#pvt-soundboard .pvt-sound-tile').disabled);
 assert.equal(await tile.getAttribute('aria-label'),'Play Door');
 assert.equal(await tile.locator('.pvt-sound-playing').isVisible(),false);
 assert.deepEqual(await page.evaluate(()=>calls.splice(0)),[{playing:true,pausedTime:null,'flags.pneuma-scenetools.soundboardOnce':true},{playing:false,pausedTime:null}]);
 await tile.click();
 await page.waitForFunction(()=>track.playing);
 await page.evaluate(async()=>{await track.update({playing:false});});
 assert.equal(await tile.locator('.pvt-sound-playing').isVisible(),false);
 await checkBoardSearch(page);
 await checkBoardOrder(page);
 console.log('Soundboard v13 startup, launchers, keybinding migration, playback, folder and playlist order, scrolling, empty board, track search and Currently Playing seek checks passed.');
} finally {await browser.close();}

// Mirrors the v13 playing and sound-partial templates, including the separate native volume control.
async function mountPlayingRow(page,isGM=true) {
 await page.evaluate(isGM=>{
  game.user.isGM=isGM;
  Object.assign(track,{parent:playlist,uuid:'Playlist.p.PlaylistSound.s',playing:true,pausedTime:null,repeat:true});
  Object.assign(track.flags,{'pneuma-scenetools':{soundboardOnce:true}});
  Object.assign(sound,{playing:true,loaded:true,duration:100,currentTime:30});
  window.sharedUpdates=[];
  track.update=async function(change,options){
   hooks.preUpdatePlaylistSound?.(this,change,options);
   sharedUpdates.push({change:{...change},options:{...options}});
   if(window.rejectNext){window.rejectNext=false;throw Error('Simulated transport failure');}
   for(const [key,value] of Object.entries(change)){
    if(key==='flags.pneuma-scenetools.soundboardOnce')this.flags['pneuma-scenetools'].soundboardOnce=value;
    else this[key]=value;
   }
   sound.playing=this.playing;
   if(this.playing && change.playing)sound.currentTime=this.pausedTime ?? 0;
   hooks.updatePlaylistSound?.(this,change,options);
   return this;
  };
  window.renderPlaylistPanel=(directory,app)=>{
   directory.innerHTML='<header class="directory-header"></header><div class="currently-playing global-control">'+
    '<header class="playlist-header"><strong>Currently Playing</strong></header><ol class="playlist-sounds plain">'+
    '<li class="sound playing" data-playlist-id="p" data-sound-id="s" data-sound-uuid="Playlist.p.PlaylistSound.s">'+
    '<header><label>Door</label><button data-action="soundStop">Stop</button></header><div class="sound-playback flexrow">'+
    '<div class="sound-timer"><span class="current">0:30</span> / <span class="duration">1:40</span></div>'+
    '<input class="sound-volume" type="range" min="0" max="1" step=".01" value=".7"><button data-action="soundPause">Pause</button>'+
    '</div></li></ol></div><div class="directory-list"><li class="sound" data-playlist-id="p" data-sound-id="s"></li></div>';
   hooks.renderPlaylistDirectory?.(app,directory);
  };
  const directory=document.createElement('section');
  directory.className='playlists-sidebar';directory.id='progress-directory';document.body.append(directory);
  window.playlistApp={element:directory};
  renderPlaylistPanel(directory,playlistApp);
  hooks.renderPlaylistDirectory?.(playlistApp,directory);
 },isGM);
}

async function setPosition(slider,seconds){
 await slider.evaluate((input,value)=>{
  input.value=String(value);
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new Event('change',{bubbles:true}));
 },seconds);
}

async function checkPlaylistProgress(page){
 await mountPlayingRow(page);
 const directory=page.locator('#progress-directory');
 const position=directory.getByRole('slider',{name:'Playback position'});
 const back=directory.getByRole('button',{name:'Back 20 seconds'});
 const forward=directory.getByRole('button',{name:'Forward 20 seconds'});
 assert.equal(await position.count(),1,'one seek control after repeated v13 directory render hooks');
 assert.equal(await position.inputValue(),'30');assert.equal(await position.getAttribute('max'),'100');
 assert.equal(await directory.locator('.directory-list [data-st-playback-position]').count(),0);
 assert.equal(await directory.locator('.sound-timer .current').textContent(),'0:30');
 const volume=directory.locator('.sound-volume');
 assert.equal(await volume.inputValue(),'0.7');
 await page.evaluate(()=>{sound.currentTime=32;});
 await page.waitForFunction(()=>document.querySelector('[data-st-playback-position]').value==='32');
 assert.equal(await page.evaluate(()=>sharedUpdates.length),0,'progress ticks are local reads');
 await position.evaluate(slider=>{
  slider.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));slider.value='51';
  slider.dispatchEvent(new Event('input',{bubbles:true}));sound.currentTime=33;
  hooks.updatePlaylistSound(track,{},{});
 });
 assert.equal(await position.inputValue(),'51','native sound updates leave a drag in progress alone');
 await position.evaluate(slider=>{slider.dispatchEvent(new PointerEvent('pointercancel'));hooks.updatePlaylistSound(track,{},{});});
 assert.equal(await position.inputValue(),'33','cancelling a drag resumes progress updates');

 // Open a second instance against the same track, as with the v13 Playlists popout.
 await page.evaluate(()=>{
  const popout=document.createElement('section');popout.className='playlists-sidebar';popout.id='playlist-popout';document.body.append(popout);
  renderPlaylistPanel(popout,{element:popout,isPopout:true});
  track.repeat=true;
 });
 await setPosition(position,65);
 await page.waitForFunction(()=>track.playing&&sound.currentTime===65);
 const changes=()=>page.evaluate(()=>sharedUpdates.splice(0));
 const seekUpdates=await changes();
 assert.deepEqual(seekUpdates.map(({change})=>change),[{playing:false,pausedTime:65},{playing:true,pausedTime:65}]);
 assert.ok(seekUpdates.every(({options})=>options.render===false && options.sceneToolsSeek===true));
 assert.equal(await page.evaluate(()=>track.flags['pneuma-scenetools'].soundboardOnce),true);
 assert.equal(await page.evaluate(()=>track.repeat),true);
 await page.waitForFunction(()=>document.querySelector('#playlist-popout [data-st-playback-position]').value==='65');
 await page.evaluate(()=>{sound.playing=false;sound.duration=NaN;sound.currentTime=NaN;hooks.updatePlaylistSound(track,{},{});});
 assert.equal(await position.getAttribute('max'),'100','a stream restart retains its last known duration');
 assert.equal(await position.inputValue(),'65','the shared pause offset supplies position while a stream reloads');
 await page.evaluate(()=>{sound.playing=true;sound.duration=100;sound.currentTime=65;});
 await back.click();await page.waitForFunction(()=>track.playing&&sound.currentTime===45);
 await forward.click();await page.waitForFunction(()=>track.playing&&sound.currentTime===65);
 assert.equal((await changes()).length,4,'each skip performs only its own seek');
 await page.evaluate(()=>{sound.currentTime=98;});
 await forward.click();await page.waitForFunction(()=>track.playing&&sound.currentTime>99&&sound.currentTime<100);
 assert.equal(await volume.inputValue(),'0.7');
 assert.equal(await page.evaluate(()=>sound.volume),.7);
 await changes();

 await page.evaluate(()=>{
  track.playing=false;track.pausedTime=25;sound.playing=false;
  renderPlaylistPanel(playlistApp.element,playlistApp);
 });
 assert.equal(await position.inputValue(),'25','paused position comes from the shared document');
 await setPosition(position,76);
 await page.waitForFunction(()=>track.pausedTime===76);
 assert.equal(await page.evaluate(()=>track.playing),false,'seeking a paused track does not start it');
 assert.equal((await changes()).length,1,'paused seek makes one shared update');
 await position.focus();await position.press('ArrowLeft');
 await page.waitForFunction(()=>track.pausedTime<76);
 assert.ok(await page.evaluate(()=>track.pausedTime>=74));
 await page.evaluate(()=>{window.rejectNext=true;});
 await setPosition(position,16);
 await page.waitForFunction(()=>calls.some(call=>String(call).includes('Simulated transport failure')));
 await setPosition(position,28);await page.waitForFunction(()=>track.pausedTime===28);
 assert.equal(await position.isEnabled(),true,'a rejected seek releases the control for retry');
}

async function checkBoardSearch(page) {
 const templateNames=['soundboard','soundboard-tile','soundboard-folder','soundboard-playlist'];
 const templates=await Promise.all(templateNames.map(async name=>[
  'modules/pneuma-scenetools/templates/'+name+'.hbs',
  await readDist('templates/'+name+'.hbs')
 ]));
 await page.addScriptTag({content:await readFile(new URL('../node_modules/handlebars/dist/handlebars.js',import.meta.url),'utf8')});
 await page.evaluate(templates=>{
  for(const [name,template] of templates)Handlebars.registerPartial(name,template);
  const [templateName,body]=templates[0],render=Handlebars.compile(body);
  window.renderTemplate=(name,data)=>{
   if(name!==templateName)throw Error('Unexpected template: '+name);
   return render(data);
  };
  document.querySelector('#pvt-soundboard').remove();
  delete audio.Soundboard.prototype.render;
  game.playlists[Symbol.iterator]=game.playlists.values;
  const child=playlist.folder;
  const sibling={id:'sibling',uuid:'Folder.sibling',name:'Weather',folder:child.folder};
  const makeTrack=(id,name,description='')=>({id,name,description,flags:{},path:id+'.ogg',playing:false});
  track.description='Distant alarm ringing';
  const latch=makeTrack('latch','Quiet latch');
  playlist.sounds.set(latch.id,latch);playlist.sounds.contents.push(latch);
  const addPlaylist=(id,folder,sounds,options={})=>{
   const collection=new Map(sounds.map(sound=>[sound.id,sound]));collection.contents=sounds;
   game.playlists.set(id,{id,name:id,folder,mode:-1,visible:true,flags:{'pneuma-scenetools':{includeSoundboard:true}},sounds:collection,playbackOrder:sounds.map(s=>s.id),...options});
  };
  addPlaylist('loose',null,[makeTrack('bell','Alarm bell'),makeTrack('quiet','Quiet room')],{name:'City sounds'});
  const rain=makeTrack('rain','Storm');
  rain.flags={'pneuma-visualtools':{soundDescription:'Overhead thunder'}};
  addPlaylist('weather',sibling,[rain]);
  addPlaylist('private',null,[makeTrack('hidden','Alarm')],{visible:false});
  addPlaylist('excluded',null,[makeTrack('optedOut','Alarm')],{flags:{}});
  addPlaylist('music',null,[makeTrack('sequential','Alarm')],{mode:0});
  const tree=game.playlists.tree;
  tree.entries=[...game.playlists.values()].filter(list=>!list.folder);
  tree.children[0].children.push(directoryNode(sibling,[game.playlists.get('weather')]));
  game.folders._expanded={'Folder.sibling':true};
  hooks.updatePlaylist(playlist);
 },templates);

 const board=page.locator('#pvt-soundboard');
 const search=board.getByRole('searchbox',{name:'Search tracks'});
 const tracks=()=>board.locator('.pvt-sound-cell:visible').evaluateAll(nodes=>nodes.map(n=>n.dataset.track).sort());
 const folders=()=>board.locator('[data-folder-id] > .folder-header:visible').evaluateAll(nodes=>nodes.map(n=>n.parentElement.dataset.folderId).sort());
 const playlists=()=>board.locator('.pvt-playlist-name:visible').allTextContents().then(names=>names.map(name=>name.trim()).sort());
 await board.waitFor();
 assert.equal(await search.count(),1,'the packaged board exposes a labeled search field');
 assert.deepEqual(await tracks(),['bell','quiet'],'collapsed folders and excluded playlists on initial render');
 assert.deepEqual(await folders(),['parent']);
 await page.evaluate(()=>{
   window.loadTemplates=async()=>{};
   const host=document.createElement('div');
   host.style='position:fixed;bottom:4px;left:64px;z-index:9999';
   document.body.append(host);
   hooks.pvtRenderDockButtons(host);
   hooks.pvtRenderDockButtons(host);
   track.playing=false;
 });
 const launcher=page.getByRole('button',{name:'Soundboard',exact:true});
 const popup=page.locator('#st-dock-soundboard');
 await launcher.click();
 await popup.locator('[data-track="s"]').waitFor({timeout:2000});
 assert.equal(await popup.locator('[data-track]:visible').count(),5);
 assert.equal(await popup.locator('details:not([open]),.collapsed').count(),0);
 await popup.locator('[data-folder-id="parent"] > header').click();
 await page.keyboard.press('Escape');
 assert.equal(await popup.isVisible(),false);
 await launcher.click();
 await popup.locator('[data-track="s"] button').click({timeout:2000});
 assert.equal(await popup.isVisible(),false);
 assert.equal(await page.evaluate(()=>track.playing),true);
 assert.deepEqual(await page.evaluate(()=>game.folders._expanded),{'Folder.sibling':true});
 assert.equal(await board.isVisible(),true);
 await launcher.click();
 await popup.locator('[data-track="s"] button').click({timeout:2000});
 assert.equal(await page.evaluate(()=>track.playing),false);
 assert.equal(await popup.isVisible(),false);
 assert.deepEqual(await playlists(),['City sounds'],'unfiled tracks have a visible playlist heading');
 assert.equal(await board.locator('[data-soundboard-playlist="loose"] [data-track="bell"]').isVisible(),true);
 await checkTileLayout(page,board);
 await checkCanvasTheme(page,board);
 await search.fill('aLArM');
 assert.deepEqual(await tracks(),['bell','s'],'matches names and descriptions across included playlists');
 assert.deepEqual(await folders(),['child','parent'],'only matching folder ancestors remain visible');
 assert.deepEqual(await playlists(),['City sounds','Effects'],'matching tracks retain playlist headings at root and inside folders');
 assert.equal(await board.locator('[data-folder-id="child"] [data-track="s"]').isVisible(),true);
 assert.deepEqual(await page.evaluate(()=>game.folders._expanded),{'Folder.sibling':true});

 const matchingSound=board.locator('[data-track="s"] .pvt-sound-tile');
 await matchingSound.click();
 await page.waitForFunction(()=>track.playing&&latestApp.element?.querySelector('[data-track="s"] .playing'));
 assert.equal(await search.inputValue(),'aLArM','playback updates retain the active query');
 assert.deepEqual(await tracks(),['bell','s']);
 assert.equal(await matchingSound.getAttribute('aria-pressed'),'true');

 await search.fill('  ALARM   door  ');
 assert.deepEqual(await tracks(),['s'],'search terms can match the track name and description in any order');
 await search.fill('THUNDER');
 assert.deepEqual(await tracks(),['rain'],'legacy sound descriptions remain searchable');
 assert.deepEqual(await folders(),['parent','sibling']);
 assert.deepEqual(await playlists(),['weather']);
 await search.fill('no such track');
 assert.deepEqual(await tracks(),[]);
 assert.deepEqual(await folders(),[]);
 assert.deepEqual(await playlists(),[]);
 assert.equal(await board.getByText('No matching tracks.',{exact:true}).isVisible(),true);
 await search.fill('');
 assert.deepEqual(await tracks(),['bell','quiet']);
 assert.deepEqual(await folders(),['parent'],'clearing restores the original collapsed folder');
 assert.deepEqual(await playlists(),['City sounds']);
 assert.equal(await board.getByText('No matching tracks.',{exact:true}).isVisible(),false);
 await board.locator('[data-folder-id="parent"] > .folder-header').click();
 assert.deepEqual(await tracks(),['bell','quiet','rain'],'clearing restores collapsed and expanded descendants');

 await page.evaluate(()=>{game.playlists.clear();game.playlists.tree=directoryNode(null);hooks.deletePlaylist(playlist);});
 await board.getByText(/Soundboard Only/i).waitFor();
 assert.equal(await search.isVisible(),true,'empty Soundboard keeps its search field visible');
 assert.equal(await search.isDisabled(),true,'search is disabled until an included playlist has tracks');
 await page.evaluate(()=>{
  const sounds=new Map();sounds.contents=[];
  const empty={id:'empty',name:'Empty playlist',mode:-1,visible:true,flags:{'pneuma-scenetools':{includeSoundboard:true}},sounds,playbackOrder:[]};
  game.playlists.set(empty.id,empty);game.playlists.tree.entries.push(empty);hooks.createPlaylist(empty);
 });
 await board.getByText(/add a sound to an included playlist/i).waitFor();
 assert.equal(await search.isDisabled(),true);
}

async function checkTileLayout(page,board) {
 // Native v13 buttons have explicit dimensions and the directory hides nested folders using its own expansion class.
 await page.addStyleTag({content:`@layer elements {
  button { --button-size:2em; display:flex; height:var(--button-size); min-height:var(--button-size); }
  button.ui-control { --control-size:32px; width:var(--control-size); height:var(--control-size); background:var(--control-bg-color); color:var(--control-icon-color); border:1px solid var(--control-border-color); }
  .directory li.folder:not(.expanded) .subdirectory { display:none; }
 }`});
 const boxes=await board.locator('[data-track="bell"] .pvt-sound-tile, [data-track="quiet"] .pvt-sound-tile').evaluateAll(buttons=>buttons.map(button=>{
  const {x,y,width,height}=button.getBoundingClientRect();
  const art=button.querySelector('.pvt-sound-art').getBoundingClientRect();
  const label=button.querySelector('span').getBoundingClientRect();
  return {x,y,width,height,artHeight:art.height,artBottom:art.bottom,labelTop:label.top,labelHeight:label.height};
 }));
 assert.equal(boxes.length,2);
 for(const box of boxes){
  assert.ok(box.width>32&&box.width<100&&Math.abs(box.width-box.height)<2,'a track is a compact square under Foundry button styles');
  assert.ok(box.artHeight>0&&box.labelHeight>0&&box.labelTop>=box.artBottom-1,'track name is below its artwork');
 }
 assert.equal(boxes[0].y,boxes[1].y,'two tracks share one row');
 assert.ok(boxes[1].x>=boxes[0].x+boxes[0].width-1,'side-by-side tiles do not overlap');
}

async function checkCanvasTheme(page,board) {
 const colors=()=>board.evaluate(element=>{
  const style=getComputedStyle(element),tile=getComputedStyle(element.querySelector('[data-track="bell"] button'));
  return {panel:style.backgroundColor,ink:style.color,tile:tile.backgroundColor,tileInk:tile.color,field:getComputedStyle(element.querySelector('input[type="search"]')).backgroundColor};
 });
 await page.evaluate(()=>{
  const controls=document.createElement('div');controls.id='interface';controls.className='theme-light';document.body.append(controls);
  document.querySelector('#pvt-soundboard').classList.add('theme-dark');
 });
 const light=await colors();
 assert.equal(light.panel,light.tile,'native light canvas supplies both board and tile backgrounds with dark application windows');
 assert.equal(light.ink,light.tileInk);
 await page.locator('#interface').evaluate(el=>el.className='theme-dark');
 const dark=await colors();
 assert.equal(dark.panel,dark.tile);
 assert.notEqual(light.panel,dark.panel,'changing only the native canvas theme changes the board');

 // Simulate the distinct surface and control variables supplied by Visual Tools' canvas theme.
 const custom=await page.addStyleTag({content:`
  html[data-pvt-canvas] { --pvt-sidebar-bg:#abcdef; }
  html[data-pvt-canvas] #pvt-soundboard {
   --pvt-ui-bg:#234567; --pvt-ui-ink:#e3e4e5; --pvt-ui-field:#345678;
  }
  html[data-pvt-canvas] #pvt-soundboard .ui-control { --control-bg-color:var(--pvt-ui-bg); --control-icon-color:var(--pvt-ui-ink); }`});
 await page.evaluate(()=>document.documentElement.dataset.pvtCanvas='dark');
 assert.deepEqual(await colors(),{panel:'rgb(35, 69, 103)',ink:'rgb(227, 228, 229)',tile:'rgb(35, 69, 103)',tileInk:'rgb(227, 228, 229)',field:'rgb(52, 86, 120)'});
 await custom.evaluate(el=>el.remove());
 await page.evaluate(()=>{delete document.documentElement.dataset.pvtCanvas;document.querySelector('#interface').remove();});
}

async function checkBoardOrder(page) {
 await page.evaluate(()=>{
  const folder=(id,parent=null)=>({id,uuid:'Folder.'+id,name:id,folder:parent,sorting:'m'});
  const zulu=folder('Zulu'),alpha=folder('Alpha'),bells=folder('Bells',zulu),wind=folder('Wind',zulu);
  const excluded=folder('Excluded');
  const makePlaylist=(id,folder,ids)=>{
   const tracks=ids.map(id=>({id,name:id,description:'order fixture',path:id+'.ogg',flags:{}}));
   const sounds=new Map(tracks.map(track=>[track.id,track]));sounds.contents=tracks;
   const item={id,name:id,folder,mode:-1,visible:true,flags:{'pneuma-scenetools':{includeSoundboard:true}},sounds,playbackOrder:[...sounds.keys()].reverse()};
   game.playlists.set(id,item);
   return item;
  };
  game.playlists.clear();
  const first=makePlaylist('First',zulu,['hit-a','hit-z']),last=makePlaylist('Last',zulu,['whistle']);
  const bell=makePlaylist('Bell',bells,['chime']),breeze=makePlaylist('Breeze',wind,['gust']);
  const ambience=makePlaylist('Ambience',alpha,['hum']);
  const ignored=makePlaylist('Ignored',excluded,['excluded']);ignored.flags={};
  const looseA=makePlaylist('Loose A',null,['loose-a']),looseZ=makePlaylist('Loose Z',null,['loose-z']);
  // These are native collection.tree outputs. The world collection was deliberately inserted in a different order.
  const zuluNode=directoryNode(zulu,[last,first],[directoryNode(wind,[breeze]),directoryNode(bells,[bell])]);
  const alphaNode=directoryNode(alpha,[ambience]),excludedNode=directoryNode(excluded,[ignored]);
  game.playlists.tree=directoryNode(null,[looseZ,looseA],[zuluNode,excludedNode,alphaNode]);
  game.playlists.sortingMode='m';
  game.folders._expanded=Object.fromEntries([zulu,alpha,bells,wind].map(f=>[f.uuid,true]));
  hooks.updateFolder(zulu);
 });
 const board=page.locator('#pvt-soundboard');
 const folderOrder=()=>board.locator('[data-folder-id] > .folder-header:visible').evaluateAll(nodes=>nodes.map(n=>n.parentElement.dataset.folderId));
 const trackOrder=(folder=null)=>board.locator('[data-track]:visible').evaluateAll((nodes,folder)=>nodes.filter(n=>(n.closest('[data-folder-id]')?.dataset.folderId??null)===folder).map(n=>n.dataset.track),folder);
 const playlistOrder=(folder=null)=>board.locator('.pvt-playlist-name:visible').evaluateAll((nodes,folder)=>nodes.filter(n=>(n.closest('[data-folder-id]')?.dataset.folderId??null)===folder).map(n=>n.textContent.trim()),folder);
 await board.locator('[data-folder-id="Zulu"]').waitFor();
 assert.deepEqual(await folderOrder(),['Zulu','Wind','Bells','Alpha'],'manual root and nested folder order');
 assert.deepEqual(await playlistOrder('Zulu'),['Last','First'],'playlists in a folder retain their own names and order');
 assert.deepEqual(await playlistOrder(),['Loose Z','Loose A'],'unfiled playlists retain their own names and order');
 assert.deepEqual(await trackOrder('Zulu'),['whistle','hit-z','hit-a'],'playlists follow the directory and tracks follow each playback order');
 assert.deepEqual(await trackOrder(),['loose-z','loose-a'],'loose playlists follow root order');
 const search=board.getByRole('searchbox',{name:'Search tracks'});
 const lastGroup=board.locator('[data-soundboard-playlist="Last"]');
 await lastGroup.locator('.pvt-playlist-name').click();
 assert.equal(await lastGroup.locator('[data-track="whistle"]').isVisible(),false);
 await search.fill('order');
 assert.deepEqual(await folderOrder(),['Zulu','Wind','Bells','Alpha'],'search retains manual folder order and excludes ineligible branches');
 assert.deepEqual(await trackOrder('Zulu'),['whistle','hit-z','hit-a']);
 await search.fill('');
 assert.deepEqual(await folderOrder(),['Zulu','Wind','Bells','Alpha'],'clearing search restores the same order');
 assert.equal(await lastGroup.locator('[data-track="whistle"]').isVisible(),false,'clearing restores a previously collapsed playlist');
 await lastGroup.locator('.pvt-playlist-name').click();

 await page.evaluate(()=>{
  const root=game.playlists.tree,zulu=root.children.find(n=>n.folder.id==='Zulu');
  zulu.folder.sorting='a';
  const byName=(a,b)=>a.name.localeCompare(b.name);
  const byFolder=(a,b)=>byName(a.folder,b.folder);
  zulu.children.sort(byFolder);zulu.entries.sort(byName);
  hooks.updateFolder(zulu.folder);
 });
 await board.locator('[data-folder-id="Zulu"] > .folder-contents > .subdirectory > [data-folder-id="Bells"]:first-child').waitFor();
 assert.deepEqual(await folderOrder(),['Zulu','Bells','Wind','Alpha'],'a folder can change to alphabetical order independently of the root');
 await page.evaluate(()=>{
  const root=game.playlists.tree;
  game.playlists.sortingMode='a';
  game.playlists.tree={...root,children:[...root.children].sort((a,b)=>a.folder.name.localeCompare(b.folder.name)),entries:[...root.entries].sort((a,b)=>a.name.localeCompare(b.name))};
  hooks.renderPlaylistDirectory({},document.createElement('section'));
 });
 await board.locator('.directory-list > [data-folder-id="Alpha"]:first-child').waitFor();
 assert.deepEqual(await folderOrder(),['Alpha','Zulu','Bells','Wind'],'an open board picks up native alphabetical order');
 assert.deepEqual(await playlistOrder('Zulu'),['First','Last']);
 assert.deepEqual(await playlistOrder(),['Loose A','Loose Z']);
 assert.deepEqual(await trackOrder('Zulu'),['hit-z','hit-a','whistle']);
 assert.deepEqual(await trackOrder(),['loose-a','loose-z']);
}
