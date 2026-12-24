import {loadModuleStyles, prepareWindowPage} from './v13-window-fixture.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true,channel:process.env.PNEUMA_BROWSER_CHANNEL});
try {
 const page=await browser.newPage({viewport:{width:1100,height:800}}),errors=[];
  await prepareWindowPage(page);page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://names.test/**',async route=>{const path=new URL(route.request().url()).pathname.replace(/^\/modules\/pneuma-scenetools\//,'');if(path==='/')return route.fulfill({contentType:'text/html',body:'<html><body></body></html>'});return route.fulfill({contentType:path.endsWith('.js')?'text/javascript':'text/plain',body:await readFile(resolve('dist',path))});});
 await page.goto('https://names.test/');
 await page.addScriptTag({content:await readFile('node_modules/handlebars/dist/handlebars.js','utf8')});
 await loadModuleStyles(page);
 // Exercise module-layer styles against Visual Tools' separate unlayered theme link.
 const mookStyles=await readFile('dist/styles/mookmaker.css','utf8');
 await page.addStyleTag({content:`@layer modules { ${mookStyles} }`});
 await page.addStyleTag({content:'body{font:14px Arial}.dialog{width:580px;padding:12px;background:#ddd}.form-group{display:flex;gap:6px;margin:8px 0}input,select{min-width:0;flex:1}button{cursor:pointer}footer{display:flex}fieldset{margin:8px 0}'});
 await page.evaluate(async()=>{
  window.FormApplication=class {};
  window.game={user:{isGM:true},settings:{get:()=>window.recipe}};
  window.CONST={TABLE_RESULT_TYPES:{TEXT:"text"}};
  let roll=0;window.calls=[];
  const rows=[{id:'first',name:'Mook First names',text:'Joe'},{id:'last',name:'Names Last names',text:'Smith'},{id:'handle',name:'mook Handles',text:'"The Hammer"'},{id:'loot',name:'Loot',text:'Excluded'},{id:'other',name:'Other Names',text:'Excluded'}];
  game.tables={contents:rows,get:id=>{const row=rows.find(r=>r.id===id);return row?{...row,roll:async options=>{calls.push(options);return {results:[{type:"text",description:row.id==='first'&&roll++>0?'Tim':row.text}]}}}:undefined;}};
  window.renderTemplate=async(path,data)=>Handlebars.compile(await(await fetch('/'+path)).text())(data);
  window.Dialog=class {constructor(data){this.data=data;}render(){this.root=document.createElement('div');this.root.className='dialog';this.root.innerHTML=this.data.content;document.body.append(this.root);this.data.render?.([this.root]);return this;}async close(){this.root.remove();this.data.close?.();}};
  window.names=await import('/modules/pneuma-scenetools/scripts/mookmaker/names.js');
  window.recipe=[{tableId:'first',prefix:'',suffix:''},{tableId:'handle',prefix:'"',suffix:'"'},{tableId:'last',prefix:'',suffix:''}];
  if(await names.generateName(recipe)!=='Joe "The Hammer" Smith')throw Error('Ordered names failed');
  if(await names.generateName(recipe)!=='Tim "The Hammer" Smith')throw Error('Reroll failed');
  if(names.assembleName([recipe[1],recipe[0],recipe[2]],['"The Hammer"','Joe','Smith'])!=='"The Hammer" Joe Smith')throw Error('Handle order failed');
  if(calls.some(c=>c.recursive!==false))throw Error('Recursive rolls allowed');
  window.manualResult=undefined;void names.manualName(recipe,'Draft').then(value=>manualResult=value);
 });
 await page.waitForSelector('[data-generate]');
 await page.locator('.dialog').screenshot({path:'docs/mook-name-generator-preview.png'});
 assert.equal(await page.locator('select').count(),3);
 assert.deepEqual(await page.locator('select').first().locator('option').allTextContents(),['Skip this part','Mook First names','Names Last names','mook Handles']);
 assert.equal(await page.locator('[name*=prefix],[name*=suffix]').count(),0);
 const columns=await page.locator('.mook-name-parts select').evaluateAll(nodes=>nodes.map(el=>({x:el.getBoundingClientRect().x,y:el.getBoundingClientRect().y})));
 assert.ok(columns[0].x<columns[1].x&&columns[1].x<columns[2].x);assert.equal(columns[0].y,columns[2].y);
 await page.locator('[name=table1]').selectOption('');
 await page.getByRole('button',{name:'Roll Selected'}).click();await page.waitForFunction(()=>document.querySelector('[name=generatedName]').value==='Tim Smith');
 await page.locator('[name=generatedName]').fill("Officer Tim O'Mally");await page.locator('[data-save]').click();
 assert.equal(await page.evaluate(()=>manualResult),"Officer Tim O'Mally");
 await page.evaluate(()=>{window.cancelResult=undefined;void names.manualName(recipe,'Original').then(value=>cancelResult=value);});
 await page.locator('[data-cancel]').click();assert.equal(await page.evaluate(()=>cancelResult),null);
 await page.evaluate(()=>{window.configResult=undefined;void names.editNameRecipe(recipe).then(value=>configResult=value);});
 await page.waitForSelector('[name="0.tableId"]');
 const assertSaveFooter = async (footer, save, secondary) => {
  const [bounds, saveBounds, secondaryBounds] = await Promise.all([
   footer.boundingBox(), footer.locator(save).boundingBox(), footer.locator(secondary).boundingBox(),
  ]);
  assert.ok(secondaryBounds.x + secondaryBounds.width <= saveBounds.x);
  assert.ok(Math.abs(saveBounds.x + saveBounds.width - bounds.x - bounds.width) < 2);
 };
 await assertSaveFooter(page.locator('.mook-name-config footer'), '[data-save]', '[data-cancel]');
 assert.deepEqual(await page.locator('[name="0.tableId"] option').allTextContents(),['Skip this part','Mook First names','Names Last names','mook Handles']);await page.locator('[name="0.tableId"]').selectOption('last');await page.locator('[data-save]').click();
 assert.deepEqual(await page.evaluate(()=>configResult[0]),{tableId:'last'});
 await page.evaluate(async()=>{
  const rows=game.tables.contents;
  rows.push(
   {id:'m',name:'Names - Chinese First Names (M)',text:'Bo',folder:{id:'main'}},
   {id:'f',name:'Names - Chinese First Names (F)',text:'Mei',folder:{id:'main'}},
   {id:'f2',name:'Names - Chinese First Names (F)',text:'Wrong folder',folder:{id:'other'}},
   {id:'cm',name:'Custom (M)',text:'Mr.'},
   {id:'cf',name:'Custom (f)',text:'Ms.'}
  );
  window.pair=[{tableId:'cm'},{tableId:'m'},{tableId:'last'}];
  const saved=JSON.stringify(pair);
  if(await names.generateName(pair,'F')!=='Ms. Mei Smith'||JSON.stringify(pair)!==saved)throw Error('Paired roll changed selection');
  rows[rows.length-4].folder.id='other';
  await names.generateName(pair,'F').then(()=>{throw Error('Ambiguity ignored');},e=>{if(!/Multiple RollTables/.test(e.message))throw e;});
  rows.splice(-4,2);
  const count=calls.length;
  await names.generateName(pair,'F').then(()=>{throw Error('Missing pair ignored');},e=>{if(!e.message.includes('Chinese First Names (F)'))throw e;});
  if(calls.length!==count)throw Error('Partially rolled an invalid pair');
  rows.push({id:'f',name:'Names - Chinese First Names (F)',text:'Mei'});
  void names.manualName(pair,'Draft').then(value=>manualResult=value);
 });
 // Load window button rules after Scene Tools, as in a themed Foundry application.
 await page.addStyleTag({content:process.env.PNEUMA_WINDOW_CSS
   ? await readFile(process.env.PNEUMA_WINDOW_CSS,'utf8')
   : 'html[data-pvt-base] .application button {background:#ccc;color:#202020} html[data-pvt-base] .application button:not(:disabled):not(.swatch):hover {background:#505050}'});
 const assertRollColors=async()=>{
  await page.evaluate(()=>{
   document.body.classList.add('application');
   if(!document.body.querySelector(':scope > .window-header')){
    const header=document.createElement('header');
    header.className='window-header';
    document.body.prepend(header);
   }
   document.body.style.cssText+=';--pvt-base-panel:#ccc;--pvt-base-text:#202020;--pvt-base-accent:#535353;--pvt-base-border:#808080';
  });
  const rolls=page.locator('button[data-gender]');
  const promote=page.locator('.pneuma-mook-name-row [data-action=promote]');
  const symbols=()=>rolls.evaluateAll(buttons=>buttons.map(b=>{
   const icon=b.querySelector('svg,i');
   return icon.matches('svg')?getComputedStyle(icon).stroke:getComputedStyle(icon).color;
  }));
  const neutral=page.locator('[data-action="manual-name"],[data-generate]:not([data-gender])');
  const surface=b=>[getComputedStyle(b).backgroundColor,getComputedStyle(b).color];
  for(const theme of ['', 'pneuma-light','pneuma-dark','pneuma-hub']){
   await page.mouse.move(0,0);
   await page.evaluate(base=>{
    if(base)document.documentElement.dataset.pvtBase=base;else delete document.documentElement.dataset.pvtBase;
    const dark=base==='pneuma-dark', hub=base==='pneuma-hub';
    document.body.style.setProperty('--pvt-base-panel',dark?'#414141':hub?'#16313d':'#ccc');
    document.body.style.setProperty('--pvt-base-text',dark||hub?'#eee':'#202020');
   },theme);
   const expected=theme==='pneuma-dark'||theme==='pneuma-hub'
    ? ['rgb(121, 198, 255)','rgb(255, 146, 202)']
    : ['rgb(0, 91, 170)','rgb(190, 18, 105)'];
   assert.deepEqual(await symbols(),expected,theme+' icon colors');
   for(const i of [0,1])assert.deepEqual(await rolls.nth(i).evaluate(surface),await neutral.evaluate(surface),theme+' native button colors');
   if(await promote.count()){
    const purge=page.locator('[data-action=purge-gear]');
    for(const [button,accent,edge] of [[promote,'rgb(255, 192, 45)','rgb(101, 76, 18)'],[purge,'rgb(255, 80, 80)','rgb(100, 31, 31)']]){
     const outline=()=>button.evaluate(b=>[getComputedStyle(b).borderBottomColor,getComputedStyle(b).boxShadow,getComputedStyle(b).borderTopColor]);
     assert.deepEqual(await button.evaluate(surface),await neutral.evaluate(surface),theme+' theme fill and text');
     const [border,glow,top]=await outline();
     assert.equal(border,accent);
     assert.equal(top,edge);
     assert.ok(glow.includes(accent)&&glow.includes(edge)&&glow.includes('inset'));
     await neutral.hover();
     const hovered=await neutral.evaluate(surface);
     await button.hover();
     assert.deepEqual(await button.evaluate(surface),hovered,theme+' theme hover');
     assert.equal((await outline())[0],accent);
     assert.notEqual((await outline())[1],glow);
     await page.mouse.move(0,0);
     await neutral.focus();
     const focused=await neutral.evaluate(surface);
     await button.focus();
     assert.deepEqual(await button.evaluate(surface),focused,theme+' theme focus');
     assert.equal((await outline())[0],accent);
     await button.blur();
    }
    await purge.evaluate(b=>b.disabled=true);
    assert.ok(await purge.evaluate(b=>Number(getComputedStyle(b).opacity)<1));
    await purge.evaluate(b=>b.disabled=false);
   }
   for(const i of [0,1]){
    await rolls.nth(i).hover();
    assert.deepEqual(await symbols(),expected,theme+' hover icon colors');
   }
   await page.mouse.move(0,0);
   await page.keyboard.press('Tab');
   for(const i of [0,1]){
    await rolls.nth(i).focus();
    assert.deepEqual(await symbols(),expected,theme+' keyboard focus icon colors');
   }
   await page.evaluate(()=>document.activeElement.blur());
  }
  await page.mouse.move(0,0);
  await page.evaluate(()=>{
   document.documentElement.dataset.pvtBase='pneuma-light';
   document.body.style.setProperty('--pvt-base-panel','#ccc');
   document.body.style.setProperty('--pvt-base-text','#202020');
  });
  assert.equal(await neutral.evaluate(b=>getComputedStyle(b).backgroundColor),'rgb(204, 204, 204)');
 };
 await page.waitForSelector('[data-generate]');
 await assertRollColors();
 await page.getByRole('button',{name:'Roll Female'}).click();
 assert.equal(await page.locator('[name=generatedName]').inputValue(),'Ms. Mei Smith');
 await page.locator('[name=table1]').selectOption('f');
 await page.getByRole('button',{name:'Roll Male'}).click();
 assert.equal(await page.locator('[name=generatedName]').inputValue(),'Mr. Bo Smith');
 await page.getByRole('button',{name:'Roll Selected'}).click();
 assert.equal(await page.locator('[name=generatedName]').inputValue(),'Mr. Mei Smith');
 await page.locator('[data-cancel]').click();
 await page.evaluate(async()=>{const {normalizeCategories}=await import('/modules/pneuma-scenetools/scripts/token-artwork.js');const row={name:'NCPD',kind:'mook',folder:'art/ncpd',nameRecipe:configResult};if(JSON.stringify(normalizeCategories([row])[0].nameRecipe)!==JSON.stringify(configResult))throw Error('Override lost');});
 await page.evaluate(async()=>{
  const strings=await (await fetch('/modules/pneuma-scenetools/lang/en.json')).json();
  Handlebars.registerHelper('localize',key=>strings[key]??key.split('.').at(-1));
  const classifications = await renderTemplate('modules/pneuma-scenetools/templates/skill-classifications.hbs', {
   skills: [{name: 'Accounting', key: 'accounting', isTertiary: true}],
  });
  const dialog = document.createElement('div');
  dialog.style.width = '520px';
  dialog.innerHTML = classifications;
  document.body.append(dialog);
 });
 await assertSaveFooter(page.locator('.pneuma-mook-maker-skill-config-form footer'), 'button[type="submit"]', '[data-action="reset-skill-classifications"]');
 await page.evaluate(async()=>{
  document.querySelector('.pneuma-mook-maker-skill-config-form').parentElement.remove();
  const html=await renderTemplate('modules/pneuma-scenetools/templates/mook-maker.hbs',{name:'Joe Smith',noRole:true,activeRoleLevel:0,tokenFields:[{name:'displayName',label:'Display Name',choices:[{value:0,label:'Never'}]},{name:'tokenDisposition',label:'Token Disposition',choices:[{value:0,label:'Neutral'}]}]});
  const wrap=document.createElement('div');wrap.style.cssText='width:748px;padding:16px;background:#ddd';wrap.innerHTML=html;document.body.append(wrap);
  wrap.querySelector('[data-action=purge-gear]').disabled=false;
  wrap.querySelectorAll('form > fieldset:not(:first-child):not(.pneuma-mook-maker-section-gear),form > footer').forEach(el=>el.remove());
 });
 const positions=await page.evaluate(()=>{const bounds=s=>document.querySelector(s).getBoundingClientRect();return {name:bounds('[name=name]').top,role:bounds('[name=role]').top,display:bounds('[name=displayName]').top,promote:bounds('[data-action=promote]').top,overflow:document.querySelector('.pneuma-mook-name-row').scrollWidth>document.querySelector('.pneuma-mook-name-row').clientWidth};});
 assert.ok(positions.name<positions.promote&&positions.promote<positions.role&&positions.role<positions.display);assert.equal(positions.overflow,false);
 const actionCenters=await page.locator('.pneuma-mook-name-row button').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return r.top+r.height/2;}));
 assert.ok(Math.max(...actionCenters)-Math.min(...actionCenters)<1,'Promote and name controls are vertically centered');
 const [promote,male,female]=await page.locator('.pneuma-mook-name-row button').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()));
 assert.equal(promote.height,30);
 assert.deepEqual(await page.locator('[data-action=promote]').evaluate(b=>{
  const s=getComputedStyle(b);
  return [s.fontSize,s.paddingLeft,s.paddingRight,!!b.querySelector('i.fa-user-graduate')];
 }),['12px','6px','6px',true]);
 assert.ok(male.left-promote.right>=24 && female.left-male.right<=6,'Promote sits apart from the grouped name buttons');
 assert.ok(await page.locator('[data-action=promote]').evaluate(b=>b.scrollWidth<=b.clientWidth),'Promote label fits');
 await assertRollColors();
 assert.equal(await page.getByRole('button',{name:'Promote to actor',exact:true}).count(),1);
 await page.locator('.pneuma-mook-maker-section-gear').evaluate(el=>el.remove());
 assert.equal(await page.getByRole('button',{name:'Roll Custom'}).count(),1);
 assert.equal(await page.locator('.pneuma-mook-name-row button svg:visible').count(),3);
 await page.screenshot({path:'docs/mook-name-layout-preview.png'});
 if(process.env.PNEUMA_ACTION_PREVIEW)await page.locator('.pneuma-mook-name-row').screenshot({path:process.env.PNEUMA_ACTION_PREVIEW});
 await page.evaluate(async()=>{
  const ID='pneuma-scenetools';const stored=new Map([['mookNameRecipe',names.blankNameRecipe()]]);
  game.settings={get:(_id,key)=>stored.get(key),set:async(_id,key,value)=>stored.set(key,value)};
  const root={id:'tables-root',name:'SceneTools',type:'RollTable',folder:null};
  game.folders=[root,{id:'names-folder',name:'Mook Names',type:'RollTable',folder:root}];
  window.foundry={utils:{getProperty:(o,p)=>p.split('.').reduce((v,k)=>v?.[k],o)}};
  const created=[];game.tables.find=fn=>created.find(fn);
  window.RollTable={create:async data=>{const table={...data,id:'table-'+created.length,async update(changes){Object.assign(this,changes);}};created.push(table);return table;}};
  const {ensureNameTables}=await import('/modules/pneuma-scenetools/scripts/mookmaker/name-tables.js');
  await ensureNameTables();await ensureNameTables();
  if(created.length!==4||created.some(table=>table.results.length!==5||table.formula!=='1d5'||table.folder!=='names-folder'))throw Error('Bundled table provisioning failed');
  if(stored.get('mookNameRecipe').map(p=>p.tableId).join()!=='table-0,table-2,table-3')throw Error('Starter tables not selected');
  if(created.some(table=>!table.img.endsWith('/name-generator.svg')))throw Error('Missing starter icon');
  created[0].img='icons/svg/d20-grey.svg';created[1].img='custom.webp';
  await ensureNameTables();if(!created[0].img.endsWith('/name-generator.svg')||created[1].img!=='custom.webp')throw Error('Existing icon update failed');
  if(!created.every(table=>table.results.every(result=>result.type==='text' && result.description)))throw Error('Missing v13 text result description');
  created[0].results[0].description='Edited';await ensureNameTables();if(created[0].results[0].description!=='Edited')throw Error('Starter edit overwritten');
  const old={name:'Mook First Names',id:'old',img:'mine.webp',flags:{[ID]:{starterNameTable:'first'}},results:{contents:['Joe','Tim','Maya','Alex','Rosa'].map(description=>({description}))}};
  created.splice(0,created.length,old);
  stored.set('mookNamePairsReady',false);
  stored.set('mookNameRecipe',recipe);
  old.results.contents[0].description='Edited';
  await ensureNameTables();
  if(created.length!==1||stored.get('mookNameRecipe')!==recipe)throw Error('Modified starter changed');
  old.results.contents[0].description='Joe';
  stored.set('mookNamePairsReady',false);
  await ensureNameTables();await ensureNameTables();
  if(created.length!==3||created[0]!==old||stored.get('mookNameRecipe')!==recipe)throw Error('Legacy starter upgrade failed');
  game.tables.contents=created;
  game.tables.get=id=>({...created.find(t=>t.id===id),roll:async()=>({results:[{type:'text',description:id}]})});
  for(const [gender,id] of [['M','table-1'],['F','table-2']]){
   if(await names.generateName([{tableId:'old'},{tableId:''},{tableId:''}],gender)!==id)throw Error('Legacy starter pairing failed');
  }
 });
 assert.deepEqual(errors,[]);console.log('Mook name browser checks passed: order, quoting, rerolls, manual tables/edits, cancellation, config save, and category overrides.');
}finally{await browser.close();}
