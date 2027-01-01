import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
globalThis.foundry={applications:{apps:{FilePicker:class {}}}};
const {destination,matchTokenFile}=await import('../dist/scripts/token-files.js');
assert.deepEqual(destination('Actors/blue.png','Tokens','Tokens/Blue-STToken%20%282%29.WEBP?v=1'),
  {dir:'Tokens',name:'Blue-STToken (2).WEBP'});
assert.equal(destination('Actors/blue.png','Other','Tokens/Blue-STToken (2).webp').name,'blue-STToken.webp');
assert.equal(matchTokenFile(['Tokens/BLUE.webp','Tokens/blue.webp'],'blue.webp').path,'Tokens/blue.webp');
const visual=process.env.PNEUMA_VISUAL_TOOLS_DIST;
assert.deepEqual(destination('Actors/Johnny%20Silverhand.webp?v=3',''),{dir:'Actors',name:'Johnny Silverhand-STToken.webp'});
assert.equal(destination('Actors/face.v2.png','').name,'face.v2-STToken.webp');
assert.equal(destination('Actors/face-STToken.webp','').name,'face-STToken.webp');
assert.equal(destination('https://host/portrait.jpg','').dir,'');
assert.equal(destination('systems/cpr/portrait.jpg','').dir,'');
const {chromium} = await import(process.env.PNEUMA_PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({channel:process.env.PNEUMA_BROWSER_CHANNEL,headless:true});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  page.on('pageerror', e=>console.error(e));
  const png=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d');
    ctx.strokeStyle='lime';ctx.lineWidth=12;ctx.strokeRect(32,32,192,192);
    return canvas.toDataURL().split(',')[1];
  });
  await page.route('http://fixture/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('.js')) return route.fulfill({contentType:'text/javascript',body:await readFile(path.startsWith('/visual/') ? resolve(visual,path.slice(8)) : new URL('../dist/scripts'+path,import.meta.url))});
    if (path.endsWith('.png') || path.toLowerCase().endsWith('.webp')) return route.fulfill({contentType:'image/png',body:Buffer.from(png,'base64')});
    if (path.endsWith('.svg')) return route.fulfill({contentType:'image/svg+xml',body:
      '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">'+(path.includes('circle') ?
        '<circle cx="128" cy="128" r="112" fill="blue" stroke="red" stroke-width="32"/>' :
        '<rect width="256" height="256" fill="blue"/>')+'</svg>'});
    return route.fulfill({contentType:'text/html',body:'<header class="window-header"><h1 class="window-title"></h1></header><div class="actor-details-image" style="width:100px;height:100px"><img data-edit="img" width="100" height="100" src="Actors/blue.svg"></div>'});
  });
  await page.goto('http://fixture/');
  await page.addStyleTag({content:await readFile(new URL('../dist/styles/token-creator.css',import.meta.url),'utf8')});
  await page.evaluate(async () => {
    const hooks = {}, settings = {}, configs = {};
    Object.assign(window,{hooks, settings, configs, uploads:[], updates:[], errors:[], dialogs:0, prompts:0, accept:false,
      Hooks:{on:(k,v)=>hooks[k]=v},CONST:{DEFAULT_TOKEN:'default.svg'},
      game:{user:{id:'me',isGM:true,can:()=>false},settings:{register:(_,k,v)=>{settings[k]=v.default;configs[k]=v;},
        registerMenu:(_,k,v)=>{window[k]=v;},get:(_,k)=>settings[k],
        set:async(_,k,v)=>{settings[k]=v;configs[k].onChange?.(v);}}},
      ui:{notifications:{error:e=>errors.push(e),warn:()=>{},info:()=>{}}},
      actor:{id:'a',img:'Actors/blue.svg',isOwner:true,prototypeToken:{flags:{},actorLink:true,texture:{src:'default.svg'},ring:{enabled:false}},
        update:async data=>{
          updates.push(structuredClone(data));
          if (window.rejectWrite) return;
          Object.assign(actor.prototypeToken,structuredClone(data.prototypeToken));
          delete data.prototypeToken.flags;
          // A successful update can leave the caller without a return value.
        }},
    });
    class DialogV2 extends EventTarget {
      setPosition(){}
      static async wait(config){window.choices=config.buttons.map(b=>b.label);prompts++;return window.nextAction ?? (accept?'overwrite':'cancel');}
      static async prompt(){window.nextAction='cancel';return 'Blue Guard';}
      static async confirm(){prompts++;return accept;}
      constructor(config){super();this.config=config;dialogs++;}
      render(){
        this.rendered=true;
        this.element=document.createElement('div');
        if (this.config.classes?.includes('pvt-creator-dialog')) {
          this.element.className='pvt-creator-dialog';
          this.element.style.width=(this.config.position.width-32)+'px';
        }
        this.element.innerHTML=this.config.content+'<footer><button data-action="save">Save Token</button></footer>';
        // Simulate a DialogV2 content filter that removes embedded canvases.
        this.element.querySelector('canvas')?.remove();
        document.body.append(this.element);
        const footer=this.element.querySelector("footer");
        footer.replaceChildren();
        for(const config of this.config.buttons){
          const button=document.createElement("button");
          button.dataset.action=config.action;
          button.textContent=config.label;
          button.onclick=config.callback;
          footer.append(button);
        }
        // An early submit must not access uninitialized editor state.
        if (this.element.querySelector('.pvt-creator-host')) this.config.buttons.find(b=>b.action!=='dismiss').callback().catch(error=>errors.push(String(error)));
        this.dispatchEvent(new Event('render'));
      }
      close(){this.element.remove();this.rendered=false;this.dispatchEvent(new Event("close"));}
    }
    class FilePicker {
      static async browse(_,dir){return {files:uploads.map(u=>u.path).filter(path=>path.startsWith(dir+'/'))};}
      static async upload(_,dir,file){
        const path=dir+'/'+file.name;
        const bitmap=await createImageBitmap(file);
        uploads.push({path,width:bitmap.width,type:file.type});
        return {path};
      }
      constructor(opts){this.opts=opts;this.activeSource='data';}
      render(){this.opts.callback('Fallback');}
    }
    window.foundry={applications:{api:{DialogV2},apps:{FilePicker}}};
    (await import('/token-creator.js')).registerTokenCreator();
    const {registerSettingsLayout}=await import('/settings-layout.js');
    Hooks.once=Hooks.on;
    game.settings.settings=new Map(Object.entries(configs).map(([key,v])=>['pneuma-scenetools.'+key,v]));
    registerSettingsLayout();
    game.user.isGM=false;
    game.user.can=()=>true;
    hooks.setup();
    if (configs.tokenCreatorEnabled.config || !tokenCreatorSettings.restricted || !tokenFrameManager.restricted)
      throw Error('Player has Token Creator settings');
    settings.tokenCreatorHideRings=true;
    const testForm=document.createElement('form');
    testForm.innerHTML='<div class="form-group"><input name="texture.src"></div>';
    hooks.renderTokenConfig({document:{baseActor:actor}},testForm);
    hooks.renderPrototypeTokenConfig({token:{actor}},testForm);
    hooks.renderActorSheetV2({actor,isEditable:true},document.body);
    hooks.renderActorSheet({actor,isEditable:true},[document.body]);
    hooks.updateActor(actor,{img:actor.img},{},'me');
    hooks.createActor(actor,{},'me');
    if (testForm.querySelector('.pvt-token-art') || testForm.classList.contains('pst-hide-token-rings') ||
        document.querySelector('.pvt-create-token') || dialogs || updates.length) throw Error('Player can edit token art');
    settings.tokenCreatorHideRings=false;
    game.user.isGM=true;
    game.user.can=()=>false;
    hooks.setup();
    const change=()=>hooks.updateActor(actor,{img:actor.img},{},'me');
    actor.prototypeToken.texture.src='custom.webp';
    change();
    actor.prototypeToken.texture.src='default.svg';
    hooks.updateActor(actor,{img:actor.img},{},'other');
    hooks.renderActorSheetV2({actor,isEditable:true},document.body);
    document.querySelector('.pvt-create-token').remove();
    hooks.renderActorSheet({actor,isEditable:true},[document.body]);
    hooks.renderActorSheet({actor,isEditable:true},[document.body]);
    change();
  });
  const layout = await page.evaluate(async()=>{
    const {groupFeatureSettings}=await import('/settings-layout.js');
    const root=document.createElement('form');
    for (const key of Object.keys(configs).filter(key=>configs[key].config)) {
      root.insertAdjacentHTML('beforeend','<div class="form-group"><input name="pneuma-scenetools.'+key+'"></div>');
    }
    for(const key of ['tokenCreatorSettings','tokenFrameManager']){
      root.insertAdjacentHTML('beforeend','<div class="form-group"><button data-submenu="pneuma-scenetools.'+key+'">'+window[key].label+'</button></div>');
    }
    groupFeatureSettings(root);
    return [root.querySelector('legend')?.textContent,root.querySelectorAll('.form-group').length,
      root.querySelector('fieldset input')?.name,...Array.from(root.querySelectorAll('fieldset button'),el=>el.textContent)];
  });
  assert.deepEqual(layout,['Token Creator',3,'pneuma-scenetools.tokenCreatorEnabled','Manage Frames','Token Creator Settings']);
  await page.waitForFunction(()=>document.querySelector('canvas') || errors.length);
  assert.deepEqual(await page.evaluate(()=>errors),[]);
  await page.waitForSelector('canvas');
  assert.equal(await page.evaluate(()=>dialogs),1);
  const pixels = await page.evaluate(async ()=>{
    const {paint,analyze,customFrame}=await import('/token-render.js');
    const image=new Image();image.src='Actors/circle.svg';await image.decode();
    const detection=analyze(image,image.src);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d');
    const view={x:0,y:0,zoom:.89/detection.radius*1.03,angle:0,background:''};
    const frames=[];
    for(const shape of ['round','tech','hex','square']) {
      paint(canvas,image,{shape,color:'#00ff00'},view);
      frames.push([ctx.getImageData(0,0,1,1).data[3],ctx.getImageData(128,128,1,1).data[2]]);
    }
    paint(canvas,image,{shape:'round',color:'#00ff00'},view);
    const oldRed=ctx.getImageData(12,128,232,1).data.filter((v,i)=>i%4===0 && v>100).length;
    const frame=new Image();
    ctx.clearRect(0,0,256,256);ctx.strokeStyle='lime';ctx.lineWidth=10;ctx.strokeRect(48,48,160,160);
    frame.src=canvas.toDataURL();await frame.decode();
    paint(canvas,image,customFrame(frame,256),view);
    return {frames,oldRed,detection,custom:[ctx.getImageData(25,128,1,1).data[3],ctx.getImageData(128,128,1,1).data[2]]};
  });
  assert.deepEqual(await page.locator('[name=ring] option').allTextContents(),['Round','Neon Iris','Hexagon','Mil-Spec','Custom']);
  const borders=await page.evaluate(async()=>{
    const {paint}=await import('/token-render.js');
    const img=new Image(); img.src='Actors/blue.svg'; await img.decode();
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const results=[];
    for (const size of [256,512,1024]) {
      canvas.width=canvas.height=size;
      for (const shape of ['tech','square']) {
        const render=color=>{
          paint(canvas,img,{shape,color},{x:0,y:0,zoom:2,angle:0,background:''});
          return ctx.getImageData(0,0,size,size).data;
        };
        const red=render('#ff0000'), green=render('#00ff00');
        let recolored=0, leaked=0;
        for(let i=0;i<red.length;i+=4) {
          if(red[i]>120 && green[i+1]>120 && green[i]<90) recolored++;
          if(red[i+3]!==green[i+3]) leaked++;
        }
        const at=(x,y)=>4*(Math.floor(y*size)*size+Math.floor(x*size));
        results.push({recolored:recolored/(size*size),leaked,center:red[at(.5,.5)+2],
          corner:red[3],shoulder:red[at(.18,.115)+3],outside:red[at(.12,.15)+3],shape});
      }
    }
    return results;
  });
  for (const border of borders) {
    assert.ok(border.recolored>.015,JSON.stringify(border));
    assert.equal(border.leaked,0);
    assert.equal(border.center,255);
    assert.equal(border.corner,0);
    assert.equal(border.shoulder,border.shape==='tech'?0:255);
    if (border.shape==='tech') assert.equal(border.outside,0);
  }
  const tintPixels=await page.evaluate(async()=>{
    const {paint,customFrame}=await import('/token-render.js');
    const img=new Image(), art=new Image();
    img.src='Actors/circle.svg';art.src='Frames/Green.png';
    await Promise.all([img.decode(),art.decode()]);
    const c=document.createElement('canvas'); c.width=c.height=256;
    const pixel=x=>Array.from(c.getContext('2d').getImageData(x,128,1,1).data);
    const view={x:0,y:0,angle:0,zoom:.4,tint:'#ff0000',strength:100,background:'#ffff00'};
    const frame=customFrame(art,256);
    paint(c,img,frame,view);
    const result=[pixel(128),pixel(32),pixel(60),pixel(0)];
    paint(c,img,{shape:'round',color:'#00ff00'},{...view,background:''});
    return [...result,pixel(128),pixel(8),pixel(60)];
  });
  assert.deepEqual(tintPixels,[[255,0,0,255],[0,255,0,255],[255,255,0,255],[0,0,0,0],[255,0,0,255],[0,255,0,255],[0,0,0,0]]);
  assert.equal(pixels.detection.confidence,'high');
  assert.equal(pixels.oldRed,0);
  for (const pair of [...pixels.frames,pixels.custom]) assert.deepEqual(pair,[0,255]);
  await page.waitForSelector('.pvt-creator-fields > .pst-art-presets:first-child + label [name=source]');
  assert.deepEqual(await page.locator('.pvt-creator-fields > fieldset').evaluateAll(groups =>
    groups.map(group=>[group.querySelector('legend').textContent,...Array.from(group.querySelectorAll('[name]'),input=>input.name)])),[
    ['Ring','ring','color','colorHex','customFrame'],
    ['Token','zoom','rotation','clear','background','backgroundHex'],
    ['Tint','tint','tintHex','strength'],
    ['Replace Ring','replace','padding']
  ]);
  const previewCanvas = page.locator('.pvt-creator canvas');
  const bounds = await previewCanvas.boundingBox();
  const hint = page.locator('.pvt-creator canvas + .hint');
  const hintBounds = await hint.boundingBox();
  assert.equal(await hint.evaluate(el=>getComputedStyle(el).textAlign),'center');
  assert.ok(Math.abs(hintBounds.x+hintBounds.width/2-bounds.x-bounds.width/2)<1);
  assert.ok(Math.abs(bounds.width - Math.min(page.viewportSize().height*.28,300))<1);
  assert.equal(bounds.width,bounds.height);
  assert.equal(await previewCanvas.evaluate(canvas=>canvas.width),512);
  const zoomBefore = Number(await page.inputValue('[name=zoom]'));
  await previewCanvas.hover();
  await page.mouse.wheel(0,-100);
  await page.waitForFunction(z=>Number(document.querySelector('[name=zoom]').value)===z+5,zoomBefore);
  const artPixels = () => previewCanvas.evaluate(canvas=>canvas.toDataURL());
  const beforeDrag = await artPixels();
  await page.mouse.down();
  await page.mouse.move(bounds.x+bounds.width*.9,bounds.y+bounds.height*.5,{steps:4});
  await page.mouse.up();
  assert.ok(await artPixels() !== beforeDrag);
  await page.click('[data-reset]');
  assert.equal(Number(await page.inputValue('[name=zoom]')),zoomBefore);
  const closeAfterAssignment = async action=>{
    await page.waitForSelector('[data-action="'+action+'"][data-usage=all]');
    assert.equal(await page.isVisible('.pvt-creator canvas'),true);
    assert.equal(await page.locator('.pst-update-actions').count(),3);
    await page.click('.pvt-creator-dialog footer [data-action=dismiss]');
    await page.waitForSelector('canvas',{state:'detached'});
  };
  const saveDesign = '[data-action=save-design]';
  assert.equal(await page.isDisabled(saveDesign),true);
  const prototypeAction = '[data-action=save-dynamic]';
  const sceneAction = '[data-action=scene-dynamic]';
  const usage = action=>page.getAttribute('[data-action='+action+']','data-usage');
  assert.equal(await page.locator('.pst-update-options input[type=radio]').count(),0);
  assert.equal(await page.locator('.pst-update-actions').count(),3);
  assert.equal(await page.locator('.pst-update-actions button > i').count(),6);
  assert.equal(await page.locator('.pst-update-actions [aria-label="Prototype Token"]:enabled').count(),3);
  assert.deepEqual(await page.locator('.pst-update-actions button').evaluateAll(buttons=>buttons.map(b=>b.title)),
    Array(3).fill(['Tokens on Scene','Prototype Token']).flat());
  const actorPreview = page.locator('[data-file-preview=portrait]');
  const folderPreview = page.locator('[data-file-preview=folder]');
  assert.match(await actorPreview.innerText(),/File does not exist yet/);
  assert.match(await folderPreview.innerText(),/Folder not set/);
  await actorPreview.locator('button').click();
  await actorPreview.locator('img').waitFor();
  assert.match(await actorPreview.locator('button').textContent(),/Replace File/);
  await page.waitForFunction(()=>uploads.length===1);
  assert.deepEqual(await page.evaluate(()=>uploads[0]),{path:'Actors/blue-STToken.webp',width:512,type:'image/webp'});
  assert.equal(await page.locator('.pst-export-actions button').count(),1);
  const [download] = await Promise.all([page.waitForEvent('download'),page.click('[data-browser-download]')]);
  assert.equal(download.suggestedFilename(),'blue-STToken.webp');
  const data=await readFile(await download.path());
  assert.equal(data.toString('ascii',8,12),'WEBP');
  assert.equal(await page.evaluate(()=>uploads.length),1);
  await folderPreview.locator('button').click();
  await page.waitForFunction(()=>uploads.length===2);
  assert.equal(await page.evaluate(()=>uploads.at(-1).path),'Fallback/blue-STToken.webp');
  await page.evaluate(()=>{
    settings.tokenCreatorFolder='Art/Tokens';
    uploads.push({path:'Art/Tokens/blue-STToken.webp'},{path:'Art/Tokens/blue-STToken%20(1).webp'},{path:'Art/Tokens/blue-STToken (3).webp'});
    window.nextAction='number';
  });
  await folderPreview.locator('button').click();
  await page.waitForFunction(()=>uploads.length===6);
  assert.deepEqual(await page.evaluate(()=>choices),['Cancel','Overwrite','Save with appended #']);
  assert.equal(await page.evaluate(()=>uploads.at(-1).path),'Art/Tokens/blue-STToken (2).webp');
  await actorPreview.locator('button').click();
  await page.waitForFunction(()=>uploads.length===7);
  assert.equal(await page.evaluate(()=>uploads.at(-1).path),'Actors/blue-STToken (1).webp');
  await page.evaluate(()=>{window.nextAction='cancel';});
  await actorPreview.locator('button').click();
  await page.waitForFunction(()=>prompts===3);
  assert.equal(await page.evaluate(()=>uploads.length),7);
  await page.evaluate(()=>{window.nextAction='overwrite';});
  await folderPreview.locator('img').waitFor();
  const oldImage = await folderPreview.locator('img').getAttribute('src');
  await folderPreview.locator('button').click();
  await page.waitForFunction(()=>uploads.length===8);
  await folderPreview.locator('img').waitFor();
  assert.notEqual(await folderPreview.locator('img').getAttribute('src'),oldImage);
  assert.equal(await page.locator('.pst-usage').count(),0);
  assert.equal(await page.evaluate(()=>uploads.at(-1).path),'Art/Tokens/blue-STToken.webp');
  assert.deepEqual(await page.evaluate(()=>updates),[]);
  await page.evaluate(()=>{uploads.splice(1);settings.tokenCreatorFolder='';window.nextAction=undefined;window.prompts=0;});
  await page.click('[data-action=save-portrait]');
  await page.waitForFunction(()=>prompts===1);
  assert.deepEqual(await page.evaluate(()=>updates),[]);
  for (const value of ['dynamic','portrait','folder']) {
    const label = await page.locator('[data-method='+value+']').boundingBox();
    const actions = await page.locator('.pst-update-actions[data-output='+value+']').boundingBox();
    assert.ok(actions.x >= label.x+label.width && Math.abs(actions.y+actions.height/2-label.y-label.height/2)<2);
  }
  await page.evaluate(()=>{settings.tokenCreatorFolder='Tokens';});
  await page.click('[data-action=save-folder]');
  await page.waitForFunction(()=>updates.length===1);
  await closeAfterAssignment('save-folder');
  assert.deepEqual(await page.evaluate(()=>errors),[]);
  const baked = await page.evaluate(()=>updates[0].prototypeToken);
  assert.equal(baked.texture.src,'Tokens/blue-STToken.webp');
  assert.equal(baked.ring.enabled,false);
  assert.equal(baked.flags['pneuma-scenetools'].creator.destination,'folder');
  assert.equal(baked.flags['pneuma-scenetools'].creator.baked,true);
  assert.equal(baked.flags['pneuma-scenetools'].creator.source,'Actors/blue.svg');
  await page.evaluate(()=>{actor.prototypeToken={flags:{},actorLink:true,texture:{src:'default.svg'},ring:{enabled:false}};actor.img='Actors/circle.svg';hooks.updateActor(actor,{img:actor.img},{},'me');});
  await page.waitForFunction(()=>updates.length===2);
  assert.equal(await page.evaluate(()=>updates[1].prototypeToken.texture.src),'Actors/circle.svg');
  assert.equal(await page.locator('.actor-details-image .pvt-create-token').count(),1);
  assert.equal(await page.locator('header .pvt-create-token').count(),0);
  const box=await page.locator('.pvt-create-token').boundingBox();
  const portraitBox=await page.locator('img[data-edit]').boundingBox();
  assert.equal(box.x+box.width,portraitBox.x+portraitBox.width-4);
  assert.equal(box.y+box.height,portraitBox.y+portraitBox.height-4);
  await page.click('.pvt-create-token');
  await page.waitForFunction(()=>document.querySelector('canvas') || errors.length);
  assert.deepEqual(await page.evaluate(()=>errors),[]);
  await page.waitForSelector('canvas');
  assert.equal(await page.isChecked('[name=replace]'),true);
  assert.deepEqual(await page.evaluate(()=>errors),[]);
  await page.evaluate(async()=>{
    const {writeToken}=await import('/token-files.js');
    await writeToken(document.querySelector('canvas'),'https://remote/Face.png','',async path=>{window.fallbackPath=path;});
  });
  await page.waitForFunction(()=>window.fallbackPath);
  assert.deepEqual(await page.evaluate(async()=>{
    const {writeToken,selectedTokenFolder}=await import('/token-files.js');
    const calls=[];
    const base=foundry.applications.apps.FilePicker;
    base.implementation=class {
      static async browse(source,path){calls.push([source,path]);return {files:[]};}
      static async upload(source,path,file){calls.push([source,path,file.name]);return {path:'https://cdn.test/me/Tokens/'+file.name};}
    };
    try {
      await writeToken(document.querySelector('canvas'),'Face.png',selectedTokenFolder('forgevtt','Tokens'),async path=>calls.push(path));
      return calls;
    } finally {delete base.implementation;}
  }),[['forgevtt','Tokens'],['forgevtt','Tokens','Face-STToken.webp'],'https://cdn.test/me/Tokens/Face-STToken.webp']);
  assert.equal(await page.evaluate(()=>window.fallbackPath),'Fallback/Face-STToken.webp');
  await page.evaluate(()=>{
    actor.prototypeToken.texture.src='default.svg';
    actor.img='Actors/possible-token.svg';
    hooks.updateActor(actor,{img:actor.img},{},'me');
  });
  await page.waitForFunction(()=>updates.length===3);
  assert.equal(await page.evaluate(()=>updates[2].prototypeToken.texture.src),'Actors/possible-token.svg');
  assert.equal(await page.evaluate(()=>prompts),2);
  await page.evaluate(()=>{
    document.querySelector('canvas').parentElement.parentElement.parentElement.remove();
    actor.img='Actors/blue.svg';
    actor.prototypeToken.actorLink=true;
  });
  const open = async () => {
    await page.click('.pvt-create-token');
    await page.waitForFunction(()=>document.querySelector('canvas') || errors.length);
    assert.deepEqual(await page.evaluate(()=>errors),[]);
    await page.waitForSelector('canvas');
  };
  await open();
  assert.equal(await page.getAttribute(prototypeAction,'title'),'Prototype Token');
  const n = await page.evaluate(()=>uploads.length);
  assert.equal(await page.inputValue('[name=colorHex]'),'#e24935');
  assert.equal(await page.isDisabled('[name=backgroundHex]'),true);
  await page.uncheck('[name=clear]');
  await page.fill('[name=backgroundHex]','aBc');
  assert.equal(await page.inputValue('[name=background]'),'#aabbcc');
  await page.fill('[name=colorHex]','#FFFFF');
  assert.equal(await page.locator('[name=colorHex]').evaluate(el=>el.validity.valid),false);
  await page.fill('[name=colorHex]','#AbC123');
  assert.equal(await page.inputValue('[name=color]'),'#abc123');
  assert.equal(await page.inputValue('[name=backgroundHex]'),'#aabbcc');
  await page.locator('[name=background]').evaluate(el=>{
    el.value='#abc123';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.equal(await page.inputValue('[name=backgroundHex]'),'#abc123');
  await page.selectOption('[name=ring]','hex');
  await page.fill('[name=rotation]','35');
  await page.fill('[name=zoom]','145');
  await page.click(prototypeAction);
  await page.waitForFunction(()=>updates.length===4);
  await closeAfterAssignment('save-dynamic');
  assert.equal(await page.evaluate(()=>uploads.length),n);
  await page.evaluate(()=>{
    actor.prototypeToken=structuredClone({...updates[3].prototypeToken,actorLink:true});
    // Simulate an existing Visual Tools world with unrelated Scene Tools flags.
    actor.prototypeToken.flags={'pneuma-visualtools':actor.prototypeToken.flags['pneuma-scenetools'],'pneuma-scenetools':{other:true}};
  });
  await open();
  assert.equal(await page.getAttribute(prototypeAction,'title'),'Prototype Token');
  assert.equal(await page.inputValue('[name=ring]'),'hex');
  assert.equal(await page.inputValue('[name=colorHex]'),'#abc123');
  assert.equal(await page.inputValue('[name=backgroundHex]'),'#abc123');
  assert.equal(await page.inputValue('[name=rotation]'),'35');
  assert.equal(await page.inputValue('[name=zoom]'),'145');
  await page.evaluate(()=>{
    window.PIXI={Texture:class {constructor(base){this.base=base;} destroy(){this.destroyed=true;}},BaseTexture:class{constructor(canvas){this.canvas=canvas;}}};
    const token=()=>({document:structuredClone(actor.prototypeToken),texture:'original',mesh:{texture:'original'},renderFlags:{set(){}}});
    window.first=token();window.second=token();
    hooks.drawToken(first);hooks.drawToken(second);
    const list=document.createElement('div');
    list.innerHTML='<div data-combatant-id="a"><img class="token-image" src="Actors/blue.svg"></div>';
    window.tracker=list.querySelector('img');
    hooks.renderCombatTracker({viewed:{combatants:new Map([['a',{token:first.document}]])}},list);
  });
  if (visual) {
    await page.evaluate(async()=>{
      const {renderChatCard}=await import('/visual/chat-cards.js');
      game.actors=new Map([['a',actor]]);
      settings.chatFallbackImage='';
      function portrait(preference) {
        settings.chatPortraitSource=preference;
        const root=document.createElement('li');
        root.innerHTML='<header class="message-header"></header><div class="message-content"></div>';
        const message={isRoll:true,visible:true,speaker:{actor:'a'},flags:{}};
        renderChatCard(message,root);
        return root.querySelector('img');
      }
      window.nativeChat=portrait('token');
      const {showDynamic}=await import('/token-dynamic.js');
      game.modules=new Map([['pneuma-scenetools',{active:true,api:{tokenArt:{showDynamic}}}]]);
      window.fullArt=new Image();
      if(!showDynamic(fullArt,actor.prototypeToken,true)) throw Error('Expected full-size artwork');
      window.tokenChat=portrait('token');
      await Promise.resolve();
      window.actorChat=portrait('actor');
    });
    await page.waitForFunction(()=>tokenChat.src.startsWith('data:image/webp') && fullArt.naturalWidth===512);
    assert.equal(await page.evaluate(()=>actorChat.getAttribute('src')),'Actors/blue.svg');
    assert.equal(await page.evaluate(()=>nativeChat.getAttribute('src')),'Actors/blue.svg');
  }
  await page.waitForFunction(()=>first.texture!=='original' && tracker.src.startsWith('data:image/webp'));
  assert.deepEqual(await page.evaluate(()=>{
    const texture = first.texture;
    const shared = texture===second.mesh.texture;
    hooks.destroyToken(first);
    const alive = !texture.destroyed;
    hooks.destroyToken(second);
    return [shared,alive,texture.destroyed,first.texture];
  }),[true,true,true,'original']);
  await page.evaluate(()=>{window.accept=true;});
  await page.fill('[name=rotation]','40');
  await page.click(prototypeAction);
  await page.waitForFunction(()=>updates.length===5);
  await closeAfterAssignment('save-dynamic');
  await page.evaluate(()=>{
    actor.prototypeToken={...updates[4].prototypeToken,actorLink:false};
  });
  await open();
  assert.equal(await page.getAttribute(prototypeAction,'title'),'Prototype Token');
  assert.equal(await page.inputValue('[name=zoom]'),'145');
  assert.equal(await page.inputValue('[name=source]'),'portrait');
  assert.deepEqual(await page.evaluate(()=>errors),[]);
  for (const linked of [true,false]) {
    await page.evaluate(linked=>{
      document.querySelector('canvas').closest('.pvt-creator').parentElement.remove();
      actor.prototypeToken={flags:{},texture:{src:'default.svg'},ring:{enabled:false},actorLink:linked};
    },linked);
    await open();
    assert.equal(await page.locator('[data-method][title]').count(),0);
    assert.equal(await page.locator('.pst-update-actions [aria-label="Prototype Token"]:enabled').count(),3);
    assert.equal(await page.isDisabled(sceneAction),true);
  }
  await page.evaluate(()=>{document.querySelector('.pvt-creator').parentElement.remove();actor.prototypeToken.actorLink=true;});
  await open();
  await page.selectOption('[name=ring]','custom');
  const field = page.locator('[name=customFrame]');
  assert.equal(await field.isDisabled(),true);
  const manage = async()=>page.evaluate(()=>{
    if (!tokenFrameManager.restricted) throw Error('Missing GM restriction');
    window.manager=new tokenFrameManager.type();
    manager.render();
  });
  const saveList = async()=>{
    await page.click('.pvt-frame-manager + footer button');
    await page.waitForFunction(()=>!manager.rendered);
  };
  await manage();
  await page.click('[data-add]');
  await page.fill('[data-name]','Green');
  await page.fill('[data-path]','Frames/Green.png');
  await saveList();
  assert.equal(await field.isEnabled(),true);
  await field.selectOption({label:'Green'});
  await page.waitForFunction(()=>document.querySelector('canvas').getContext('2d').getImageData(64,256,1,1).data[1]===255);
  await manage();
  await page.fill('[data-name]','Emerald');
  await saveList();
  assert.equal(await field.locator('option:checked').textContent(),'Emerald');
  await page.click(prototypeAction);
  await page.waitForFunction(()=>updates.length===6);
  await closeAfterAssignment('save-dynamic');
  await page.evaluate(()=>{actor.prototypeToken={...updates[5].prototypeToken,actorLink:true};});
  await manage();
  await page.click('[data-remove]');
  await saveList();
  await open();
  await page.waitForFunction(()=>document.querySelector('canvas').getContext('2d').getImageData(64,256,1,1).data[1]===255);
  assert.equal(await field.locator('option:checked').textContent(),'Saved frame');
  assert.equal(await field.inputValue(),'Frames/Green.png');
  assert.deepEqual(await page.evaluate(()=>errors),[]);
  // Applying an unchanged design should close without another document write.
  await page.click(prototypeAction);
  await closeAfterAssignment('save-dynamic');
  assert.equal(await page.evaluate(()=>updates.length),6);
  await open();
  await page.waitForFunction(()=>document.querySelector('canvas').getContext('2d').getImageData(64,256,1,1).data[1]===255);
  await page.fill('[name=zoom]','165');
  await page.evaluate(()=>{window.rejectWrite=true;});
  await page.click(prototypeAction);
  await page.waitForFunction(()=>errors.length===1);
  assert.match(await page.evaluate(()=>errors.pop()),/prototype token.*zoom/i);
  assert.equal(await page.isVisible('canvas'),true);
  await page.evaluate(()=>{window.rejectWrite=false;});
  await page.click(prototypeAction);
  await closeAfterAssignment('save-dynamic');
  assert.equal(await page.evaluate(()=>actor.prototypeToken.flags['pneuma-scenetools'].creator.zoom),165);
  assert.deepEqual(await page.evaluate(()=>errors),[]);
  await page.evaluate(()=>{
    window.prototypeBefore=JSON.stringify(actor.prototypeToken);
    const tokens=new Map(['one','two','other'].map(id=>[id,{id,actorId:id==='other'?'b':'a',actorLink:false,
      baseActor:actor,canUserModify:()=>true,texture:{src:'Actors/blue.svg'},ring:{enabled:false},flags:{}}]));
    tokens.get('one').texture.src='Actors/blue-STToken.webp';
    tokens.get('two').texture.src='Tokens/blue-STToken.webp';
    tokens.filter=fn=>Array.from(tokens.values()).filter(fn);
    game.scenes={current:{id:'scene',tokens,updateEmbeddedDocuments:async(type,patches)=>{
      window.sceneIds=patches.map(p=>p._id);
      for(const patch of patches) Object.assign(tokens.get(patch._id),patch);
    }}};
    window.config=(proto)=>{
      const root=document.createElement('form');
      root.innerHTML='<div class="form-group"><label>Image Path</label><div class="form-fields"><input name="texture.src"><button type="button">Pick</button></div></div>';
      document.body.append(root);
      if(proto) hooks.renderPrototypeTokenConfig({token:{actor}},root);
      else hooks.renderTokenConfig({document:tokens.get('one')},root);
      return root;
    };
    window.properties=config(true);
  });
  assert.equal(await page.isChecked('.pvt-token-art input'),true);
  assert.equal(await page.locator('.pvt-token-art small').textContent(),'Dynamic');
  assert.equal(await page.locator('.pvt-art-locked').evaluate(el=>el.inert),true);
  const artToggle = page.getByRole('checkbox',{name:'Scene Tools Token Art'});
  assert.equal(await page.locator('.pvt-token-art .form-fields > input[type=checkbox]').count(),1);
  assert.deepEqual(await page.locator('.pvt-token-art button').allTextContents(),['Edit']);
  await page.click('.pvt-token-art > label');
  assert.equal(await artToggle.isChecked(),false);
  assert.equal(await page.locator('.pvt-art-locked').count(),0);
  assert.equal(await artToggle.getAttribute('name'),'flags.pneuma-scenetools.artEnabled');
  await page.click('.pvt-token-art > label');
  assert.equal(await artToggle.isChecked(),true);
  assert.equal(await page.locator('.pvt-art-locked').evaluate(el=>el.inert),true);
  await page.click('.pvt-token-art [data-edit]');
  await page.waitForSelector(sceneAction);
  assert.equal(await page.isEnabled(prototypeAction),true);
  assert.equal(await usage('save-dynamic'),'all');
  assert.equal(await usage('scene-dynamic'),null);
  for (const method of ['portrait','folder']) {
    assert.equal(await usage('scene-'+method),'mixed');
    assert.match(await page.getAttribute('[data-action=scene-'+method+']','aria-description'),/1 of 2 tokens use this method/);
    assert.equal(await usage('save-'+method),null);
  }
  await page.fill('[name=zoom]','115');
  await page.click(sceneAction);
  await closeAfterAssignment('scene-dynamic');
  assert.deepEqual(await page.evaluate(()=>sceneIds),['one','two']);
  assert.equal(await page.evaluate(()=>JSON.stringify(actor.prototypeToken)===prototypeBefore),true);
  await page.evaluate(()=>{properties.remove(); window.properties=config(false);});
  assert.deepEqual(await page.locator('.pvt-token-art button').allTextContents(),['Edit']);
  assert.equal(await artToggle.isChecked(),true);
  await page.click('.pvt-token-art [data-edit]');
  await page.waitForSelector(sceneAction);
  assert.equal(await page.locator('.pst-update-actions [aria-label="Prototype Token"]:disabled').count(),3);
  assert.equal(await page.inputValue('[name=zoom]'),'115');
  assert.equal(await page.locator('.pst-update-actions [aria-label="Prototype Token"]:disabled').count(),3);
  await page.fill('[name=zoom]','125');
  await page.click(saveDesign);
  await page.waitForFunction(()=>game.scenes.current.tokens.get('one').flags['pneuma-scenetools'].creator.zoom===125);
  assert.equal(await page.evaluate(()=>JSON.stringify(actor.prototypeToken)===prototypeBefore),true);
  assert.deepEqual(await page.locator('.pvt-creator-dialog footer button').allTextContents(),['Close','Save']);
  assert.equal(await page.locator('[data-action=single]').count(),0);
  await page.click(sceneAction);
  await closeAfterAssignment('scene-dynamic');
  assert.deepEqual(await page.evaluate(()=>sceneIds),['one','two']);
  assert.deepEqual(await page.evaluate(()=>errors),[]);
  await page.evaluate(()=>{
    properties.remove();
    actor.prototypeToken.actorLink=false;
    window.properties=config(true);
  });
  await page.click('.pvt-token-art [data-edit]');
  await page.waitForSelector(sceneAction);
  assert.equal(await page.locator('.pst-update-actions [aria-label="Prototype Token"]:enabled').count(),3);
  assert.equal(await page.locator('[data-action=single]').count(),0);
  assert.equal(await page.isEnabled(sceneAction),true);
  assert.equal(await usage('save-dynamic'),'all');
  assert.equal(await usage('scene-dynamic'),'all');
  assert.deepEqual(await page.locator('.pvt-creator-dialog footer button').allTextContents(),['Close','Save']);
  const savedFiles = await page.evaluate(()=>uploads.length);
  await page.fill('[name=zoom]','135');
  await page.click(saveDesign);
  await page.waitForFunction(()=>actor.prototypeToken.flags['pneuma-scenetools'].creator.zoom===135);
  assert.equal(await page.evaluate(()=>game.scenes.current.tokens.get('two').flags['pneuma-scenetools'].creator.zoom),135);
  assert.equal(await page.evaluate(()=>uploads.length),savedFiles);
  await page.evaluate(()=>{
    const other=game.scenes.current.tokens.get('two');
    other.texture.src='Tokens/blue-STToken.webp';
    other.flags={};
  });
  await page.fill('[name=zoom]','140');
  await page.click(saveDesign);
  await page.waitForFunction(()=>actor.prototypeToken.flags['pneuma-scenetools'].creator.zoom===140);
  assert.deepEqual(await page.evaluate(()=>sceneIds),['one']);
  assert.equal(await usage('scene-dynamic'),'mixed');
  assert.equal(await usage('scene-folder'),'mixed');
  assert.equal(await page.evaluate(()=>uploads.length),savedFiles);
  await page.fill('[name=zoom]','145');
  const beforeClose = await page.evaluate(()=>JSON.stringify([actor.prototypeToken,uploads,sceneIds]));
  await page.click('.pvt-creator-dialog footer [data-action=dismiss]');
  await page.waitForSelector('canvas',{state:'detached'});
  assert.equal(await page.evaluate(()=>JSON.stringify([actor.prototypeToken,uploads,sceneIds])),beforeClose);
  await page.click('.pvt-token-art [data-edit]');
  await page.fill('[name=zoom]','155');
  await page.click('[data-action=scene-folder]');
  await page.waitForSelector('[data-action=scene-folder][data-usage=all]');
  assert.equal(await usage('scene-dynamic'),null);
  assert.equal(await usage('save-dynamic'),'all');
  assert.equal(await page.inputValue('[name=zoom]'),'155');
  const bakedScene = await page.evaluate(()=>JSON.stringify(game.scenes.current.tokens.get('one').flags));
  await page.click(saveDesign);
  await page.waitForFunction(()=>actor.prototypeToken.flags['pneuma-scenetools'].creator.zoom===155);
  assert.equal(await page.evaluate(()=>JSON.stringify(game.scenes.current.tokens.get('one').flags)),bakedScene);
  await page.fill('[name=zoom]','160');
  await page.click(sceneAction);
  await page.waitForSelector('[data-action=scene-dynamic][data-usage=all]');
  assert.equal(await usage('scene-folder'),null);
  await page.click('[data-action=scene-folder]');
  await closeAfterAssignment('scene-folder');
  assert.equal(await page.evaluate(()=>game.scenes.current.tokens.get('one').texture.src),'Tokens/blue-STToken.webp');
  assert.equal(await page.evaluate(()=>actor.prototypeToken.texture.src),'Actors/blue.svg');
  assert.deepEqual(await page.evaluate(()=>errors),[]);
  // No matching placement is required to configure the source mook.
  await page.evaluate(()=>{
    properties.remove();
    window.testScene=game.scenes.current;game.scenes.current=undefined;
    actor.img='systems/cyberpunk-red-core/icons/compendium/default/Default_Mook.svg';
    actor.prototypeToken={actorLink:false,flags:{},texture:{src:actor.img},ring:{enabled:false}};
    hooks.createActor(actor,{},'me');
  });
  assert.equal(await page.locator('canvas').count(),0);
  await page.evaluate(()=>{actor.img='Actors/new-mook.svg';hooks.updateActor(actor,{img:actor.img},{},'me');});
  await page.waitForSelector('canvas');
  assert.equal(await page.isDisabled(sceneAction),true);
  assert.equal(await page.getAttribute(prototypeAction,'title'),'Prototype Token');
  await page.fill('[name=tintHex]','#ff0033');
  await page.fill('[name=strength]','60');
  await page.fill('[name=zoom]','132');
  assert.deepEqual(await page.locator('.pst-art-presets button').evaluateAll(buttons=>
    buttons.map(b=>[b.title,b.getAttribute('aria-label'),b.textContent])),[
    ['Save preset','Save preset',''],['Delete preset','Delete preset','']]);
  const presetLayout = await page.locator('.pvt-creator').evaluate(editor=>{
    const presets = editor.querySelector('.pst-art-presets');
    const canvas = editor.querySelector('canvas');
    const bounds = presets.getBoundingClientRect();
    const preview = canvas.getBoundingClientRect();
    const controls = presets.querySelector('div');
    return {right:bounds.left >= preview.right, aligned:Math.abs(bounds.top-preview.top)<1,
      fits:controls.scrollWidth<=controls.clientWidth, height:editor.offsetHeight};
  });
  assert.ok(presetLayout.right && presetLayout.aligned && presetLayout.fits,JSON.stringify(presetLayout));
  assert.equal(await page.isDisabled('[data-save-preset]'),true);
  assert.equal(await page.isDisabled('[data-delete-preset]'),true);
  await page.fill('[aria-label="Preset name"]','Red squad');
  await page.click('[data-save-preset]');
  await page.waitForFunction(()=>settings.tokenCreatorPresets.length===1);
  assert.deepEqual(await page.evaluate(()=>Object.keys(settings.tokenCreatorPresets[0].style).sort()),
    ['angle','background','color','frame','padding','replace','shape','strength','tint','transparent','zoom']);
  await page.click(prototypeAction);
  await closeAfterAssignment('save-dynamic');
  assert.equal(await page.evaluate(()=>actor.prototypeToken.flags['pneuma-scenetools'].creator.strength),60);
  // Render the serialized design with independent browser caches and a fresh page load.
  const serialized=await page.evaluate(()=>JSON.stringify(actor.prototypeToken));
  const batch=async client=>client.evaluate(async json=>{
    const hooks={};
    window.Hooks={on:(key,fn)=>hooks[key]=fn};
    let allocations=0;
    window.PIXI={Texture:class {constructor(base){this.base=base;allocations++;} destroy(){this.destroyed=true;}},BaseTexture:class{constructor(canvas){this.canvas=canvas;}}};
    (await import('/token-dynamic.js')).registerDynamicTokens();
    const tokens=Array.from({length:50},()=>({document:JSON.parse(json),texture:'initial',mesh:{texture:'initial'},renderFlags:{set(){}}}));
    tokens.forEach(hooks.drawToken);
    for(let i=0;i<100 && tokens.some(t=>t.texture==='initial');i++) await new Promise(r=>setTimeout(r,10));
    const texture=tokens[0].texture;
    const shared=tokens.every(t=>t.mesh.texture===texture);
    const rgb=Array.from(texture.base.canvas.getContext('2d').getImageData(256,256,1,1).data);
    tokens.forEach(hooks.destroyToken);
    return {allocations,shared,rgb,released:texture.destroyed};
  },serialized);
  const second=await browser.newPage();
  const install=async client=>{
    await client.route('http://token.test/**',async route=>{
      const path=new URL(route.request().url()).pathname;
      if(path.endsWith('.js')) return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../dist/scripts'+path,import.meta.url))});
      if(path.endsWith('.svg')) return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="blue"/></svg>'});
      return route.fulfill({contentType:'text/html',body:'<body></body>'});
    });
    await client.goto('http://token.test/');
  };
  const third=await browser.newPage();
  await Promise.all([install(second),install(third)]);
  const [resultA,resultB]=await Promise.all([batch(second),batch(third)]);
  assert.deepEqual(resultA,resultB);
  assert.equal(resultA.allocations,1);
  assert.equal(resultA.shared && resultA.released,true);
  assert.ok(resultA.rgb[0]>140 && resultA.rgb[0]<165);
  await second.reload();
  assert.deepEqual(await batch(second),resultA);
  await second.close();await third.close();
  await open();
  assert.equal(await page.inputValue('[name=tintHex]'),'#ff0033');
  await page.click('[data-clear-art]');
  await page.waitForSelector('canvas',{state:'detached'});
  assert.equal(await page.evaluate(()=>actor.prototypeToken.texture.src),'Actors/new-mook.svg');
  assert.equal(await page.evaluate(()=>actor.prototypeToken.flags['pneuma-scenetools'].creator),null);
  await page.evaluate(()=>{
    actor.img='Actors/second.svg';
    actor.prototypeToken={actorLink:true,flags:{},texture:{src:'default.svg'},ring:{enabled:false}};
    settings.tokenFrames=[{name:'Green',path:'Frames/Green.png'}];
    settings.tokenCreatorRing='frame:Frames/Green.png';
  });
  await open();
  await page.waitForFunction(()=>document.querySelector('canvas').getContext('2d').getImageData(64,256,1,1).data[1]===255);
  assert.equal(await page.inputValue('[name=customFrame]'),'Frames/Green.png');
  await page.selectOption('[aria-label="Token preset"]','Red squad');
  assert.equal(await page.inputValue('[name=strength]'),'60');
  assert.equal(await page.inputValue('[name=zoom]'),'132');
  assert.equal(await page.locator('.pst-usage').count(),0);
  await page.click('[data-delete-preset]');
  await page.waitForFunction(()=>!settings.tokenCreatorPresets.length);
  await page.evaluate(()=>{window.nextAction='saveAs';uploads.push({path:'Tokens/second-STToken.webp'});});
  await page.click('[data-action=save-folder]');
  await page.waitForSelector('[data-action=save-folder][data-usage=all]');
  assert.match(await folderPreview.innerText(),/Blue Guard-STToken/);
  await closeAfterAssignment('save-folder');
  assert.equal(await page.evaluate(()=>actor.prototypeToken.texture.src),'Tokens/Blue Guard-STToken.webp');
  assert.equal(await page.evaluate(()=>actor.prototypeToken.flags['pneuma-scenetools'].creator.source),'Actors/second.svg');
  await open();
  assert.equal(await usage('save-folder'),'all');
  assert.match(await page.getAttribute('[data-action=save-folder]','aria-description'),/Tokens\/Blue Guard-STToken\.webp$/);
  await page.click('[data-clear-art]');
  await page.waitForSelector('canvas',{state:'detached'});
  assert.equal(await page.evaluate(()=>actor.prototypeToken.texture.src),'Actors/second.svg');
  assert.deepEqual(await page.evaluate(()=>errors),[]);
  // A directly assigned numbered file coexists with the original. Preserve the server spelling.
  await page.evaluate(()=>{
    actor.prototypeToken.texture.src='Tokens/second-STToken%20(2).webp';
    uploads.push({path:'Tokens/SECOND-STToken%20(2).WEBP'},{path:'Tokens/SECOND-STToken%20(1).WEBP'});
    window.nextAction='overwrite';
  });
  await open();
  await folderPreview.locator('img').waitFor();
  assert.equal(await folderPreview.locator('small').textContent(),'Tokens/SECOND-STToken (2).WEBP');
  assert.match(await folderPreview.locator('img').getAttribute('src'),/SECOND-STToken%20\(2\)\.WEBP\?/);
  await folderPreview.locator('button').click();
  await page.waitForFunction(()=>uploads.at(-1).path==='Tokens/SECOND-STToken (2).WEBP');
  await page.evaluate(()=>{window.nextAction='number';});
  await folderPreview.locator('button').click();
  await page.waitForFunction(()=>uploads.at(-1).path==='Tokens/SECOND-STToken (3).webp');
  assert.equal(await page.evaluate(()=>actor.prototypeToken.texture.src),'Tokens/second-STToken%20(2).webp');
  await page.click('.pvt-creator-dialog footer [data-action=dismiss]');
  await page.waitForSelector('canvas',{state:'detached'});
  const preferences=async()=>page.evaluate(()=>{
    window.prefs=new tokenCreatorSettings.type();
    prefs.render();
  });
  await preferences();
  const options=page.locator('.pst-creator-settings');
  assert.equal(await options.locator('[name=tokenCreatorHideRings]').isChecked(),false);
  await options.locator('[name=tokenCreatorHideRings]').check();
  await options.locator('[name=tokenCreatorAuto]').uncheck();
  assert.equal(await options.locator('[name=tokenCreatorMode]').count(),0);
  await options.locator('[name=tokenCreatorRing]').selectOption('hex');
  await options.locator('[name=tokenCreatorColorHex]').fill('#ffff00');
  await options.locator('[name=tokenCreatorSize]').selectOption('256');
  await options.locator('.pvt-token-folder').click();
  await page.click('.pst-creator-settings + footer button');
  await page.waitForFunction(()=>!prefs.rendered);
  await preferences();
  assert.deepEqual(await options.evaluate(root=>Array.from(root.querySelectorAll('[name]'),el=>el.type==='checkbox'?el.checked:el.value)),
    [false,true,'hex','#ffff00','#ffff00','256','Fallback']);
  await page.evaluate(()=>prefs.close());
  const controls=await page.evaluate(()=>{
    game.scenes.current=window.testScene;
    function check(prototype,simplified) {
      const root=document.createElement('form');
      const ring='<fieldset><legend>Native Ring</legend><input type="checkbox" name="ring.enabled" checked><input name="ring.subject.texture" value="my.webp"></fieldset>';
      root.innerHTML='<div class="form-group"><input name="texture.src"></div>'+(simplified?'<details open><summary>Native Ring</summary>'+ring+'</details>':ring);
      document.body.append(root);
      if(prototype) hooks.renderPrototypeTokenConfig({actor},root);
      else hooks.renderTokenConfig({document:game.scenes.current.tokens.get('one')},root);
      const result=[getComputedStyle(root.querySelector('details,fieldset')).display==='none',
        root.querySelector('[name="texture.src"]').getClientRects().length>0,
        new FormData(root).get('ring.subject.texture'),!!root.querySelector('.pvt-token-art')];
      root.remove();
      return result;
    }
    const result=[check(true,false),check(false,true)];
    settings.tokenCreatorHideRings=false;
    result.push(check(true,false));
    settings.tokenCreatorHideRings=true;
    settings.tokenCreatorEnabled=false;
    result.push(check(false,false));
    const sheet=document.createElement('div');
    sheet.innerHTML='<div><img data-edit="img"></div>';
    hooks.renderActorSheetV2({actor,isEditable:true},sheet);
    result.push(!!sheet.querySelector('.pvt-create-token'));
    return result;
  });
  assert.deepEqual(controls,[[true,true,'my.webp',true],[true,true,'my.webp',true],[false,true,'my.webp',true],[false,true,'my.webp',false],false]);
  const border = await page.evaluate(async()=>{
    settings.tokenCreatorEnabled=true;
    const {editMookBorder}=await import('/token-creator.js');
    let saved;
    await editMookBorder({name:'Street',sample:Promise.resolve('Actors/blue.svg'),apply:value=>saved=value,
      border:{shape:'round',frame:'',color:'#123456',resolution:512,transparent:true,background:'#222222',
        x:0,y:0,angle:0,zoom:100,replace:false,padding:3,radius:.87}});
    const dialog=[...document.querySelectorAll('.pvt-creator-dialog')].at(-1);
    if (!dialog || dialog.querySelector('[data-method],[data-browser-download]')) throw Error('Invalid border editor');
    dialog.querySelector('[name=ring]').value='hex';
    dialog.querySelector('[data-action=save-design]').click();
    return saved;
  });
  assert.equal(border.shape,'hex');
  assert.equal(border.color,'#123456');
  assert.ok(!('source' in border) && !('output' in border));
  console.log('Token Creator passed',pixels);
} finally {await browser.close();}
