import {prepareWindowPage} from './v13-window-fixture.mjs';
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
 await page.addStyleTag({content:await readFile('dist/styles/pneuma-scenetools.css','utf8')});
 await page.addStyleTag({content:await readFile('dist/styles/mookmaker.css','utf8')});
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
 await page.locator('[data-generate]').click();await page.waitForFunction(()=>document.querySelector('[name=generatedName]').value==='Tim Smith');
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
 await page.evaluate(async()=>{const {normalizeCategories}=await import('/modules/pneuma-scenetools/scripts/token-artwork.js');const row={name:'NCPD',kind:'mook',folder:'art/ncpd',nameRecipe:configResult};if(JSON.stringify(normalizeCategories([row])[0].nameRecipe)!==JSON.stringify(configResult))throw Error('Override lost');});
 await page.evaluate(async()=>{
  Handlebars.registerHelper('localize',key=>key.split('.').at(-1));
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
  wrap.querySelectorAll('form > fieldset:not(:first-child),form > footer').forEach(el=>el.remove());
 });
 const positions=await page.evaluate(()=>{const bounds=s=>document.querySelector(s).getBoundingClientRect();return {name:bounds('[name=name]').top,role:bounds('[name=role]').top,display:bounds('[name=displayName]').top,promote:bounds('[data-action=promote]').top,overflow:document.querySelector('.pneuma-mook-name-row').scrollWidth>document.querySelector('.pneuma-mook-name-row').clientWidth};});
 assert.ok(positions.name<positions.role&&positions.role<positions.display);assert.ok(Math.abs(positions.role-positions.promote)<15);assert.equal(positions.overflow,false);
 await page.screenshot({path:'docs/mook-name-layout-preview.png'});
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
  if(created.length!==3||created.some(table=>table.results.length!==5||table.formula!=='1d5'||table.folder!=='names-folder'))throw Error('Bundled table provisioning failed');
  if(stored.get('mookNameRecipe').some(part=>!part.tableId))throw Error('Starter tables not selected');
  if(created.some(table=>!table.img.endsWith('/name-generator.svg')))throw Error('Missing starter icon');
  created[0].img='icons/svg/d20-grey.svg';created[1].img='custom.webp';
  await ensureNameTables();if(!created[0].img.endsWith('/name-generator.svg')||created[1].img!=='custom.webp')throw Error('Existing icon update failed');
  if(!created.every(table=>table.results.every(result=>result.type==='text' && result.description)))throw Error('Missing v13 text result description');
  created[0].results[0].description='Edited';await ensureNameTables();if(created[0].results[0].description!=='Edited')throw Error('Starter edit overwritten');
 });
 assert.deepEqual(errors,[]);console.log('Mook name browser checks passed: order, quoting, rerolls, manual tables/edits, cancellation, config save, and category overrides.');
}finally{await browser.close();}
