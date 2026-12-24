import {renderSceneTemplate} from "../scene-templates.js";
import {ScenePanel, SceneWindow} from "../scene-window.js";
import {MODULE_ID} from './constants.js';

export interface NamePart {tableId:string}
export type NameRecipe=NamePart[];
export const blankNameRecipe=():NameRecipe=>Array.from({length:3},()=>({tableId:''}));
export function validateNameRecipe(value:NameRecipe):NameRecipe {
  if(!Array.isArray(value)||value.length!==3||value.some(part=>!part||(typeof part.tableId!=='string'||part.tableId.length>200)))throw Error('Configure exactly three name parts.');
  return value.map(part=>({tableId:part.tableId}));
}
declare global {interface SettingConfig {'pneuma-scenetools.mookNameRecipe':NameRecipe}}
export function defaultNameRecipe():NameRecipe {return validateNameRecipe(game.settings!.get(MODULE_ID,'mookNameRecipe')??blankNameRecipe());}
export function assembleName(recipe:NameRecipe,values:string[]):string {
  return recipe.map((_part,index)=>values[index]?.trim()??'').filter(Boolean).join(' ').trim();
}
type NameGender = 'M' | 'F';
const genderTag = /\s*\(([MF])\)$/i;
function nameTables() {
  return (game.tables?.contents as RollTable[] | undefined)?.filter(table => {
    const name = table.name?.trim() ?? '';
    return /^(?:Mook|Names)/i.test(name) || genderTag.test(name);
  }).map(table => ({id:table.id, name:table.name})) ?? [];
}

function resolveNamePart(part:NamePart, gender:NameGender):NamePart {
  if(!part.tableId)return part;
  const table=game.tables?.get(part.tableId);
  if(!table)throw Error('A configured name RollTable is unavailable. Check the name settings.');
  const name = table.name.trim();
  const tag = name.match(genderTag);
  if (tag?.[1]?.toUpperCase() === gender) return part;

  const base = name.replace(genderTag, '');
  const target = `${base} (${gender})`;
  const matches = (game.tables!.contents as RollTable[]).filter(candidate => {
    const other = candidate.name.trim();
    return other.match(genderTag)?.[1]?.toUpperCase() === gender
      && other.replace(genderTag, '').toLowerCase() === base.toLowerCase();
  });
  if (!matches.length) {
    if (!tag) return part;
    throw Error(`Missing matching RollTable “${target}” for “${name}”.`);
  }
  const local = matches.filter(candidate => candidate.folder?.id === table.folder?.id);
  const choices = local.length ? local : matches;
  if (choices.length !== 1) throw Error(`Multiple RollTables match “${target}”. Keep one matching table in the same folder.`);
  return {tableId:choices[0]!.id!};
}

export async function rollNamePart(part:NamePart):Promise<string> {
  if(!part.tableId)return '';
  const table=game.tables?.get(part.tableId);
  if(!table)throw Error('A configured name RollTable is unavailable. Check the name settings.');
  const {results}=await table.roll({recursive:false});
  if(results.length!==1||results[0]!.type!==CONST.TABLE_RESULT_TYPES.TEXT)throw Error(`${table.name}: use one text result per roll for name parts.`);
  const text=(results[0] as TableResult & {description:string}).description?.trim()??'';
  return new DOMParser().parseFromString(text,'text/html').body.textContent?.trim()??'';
}
export async function generateName(recipe:NameRecipe, gender?:NameGender):Promise<string> {
  validateNameRecipe(recipe);
  if(!recipe.some(part=>part.tableId))throw Error('Configure name RollTables in Scene Tools settings or this artwork set first.');
  const parts=gender?recipe.map(part=>resolveNamePart(part,gender)):recipe;
  const values=[];for(const part of parts)values.push(await rollNamePart(part));
  const name=assembleName(recipe,values);
  if(!name)throw Error('The name RollTables returned an empty name.');
  return name;
}
export async function editNameRecipe(initial:NameRecipe,title='Three-part name'):Promise<NameRecipe|null> {
  const recipe=validateNameRecipe(initial);
  const tables=nameTables();
  const content=await renderSceneTemplate(`modules/${MODULE_ID}/templates/mook-name-config.hbs`,{parts:recipe.map((part,index)=>({...part,index,number:index+1,tables:tables.map(table=>({...table,selected:table.id===part.tableId})),missing:part.tableId&&!tables.some(table=>table.id===part.tableId)}))});
  return new Promise(resolve=>{
    let result:NameRecipe|null=null;
    const dialog=new ScenePanel({title,content,render:html=>{
      const root=html[0]!;
      root.querySelector('[data-save]')!.addEventListener('click',()=>{
        try {
          if(!game.user?.isGM)throw Error('Only GMs can configure names.');
          result=validateNameRecipe(recipe.map((_part,index)=>{
            const read=(key:string)=>(root.querySelector(`[name="${index}.${key}"]`) as HTMLInputElement).value;
            return {tableId:read('tableId')};
          }));
          void dialog.close();
        }catch(error){root.querySelector('[role=alert]')!.textContent=String(error);}
      });
      root.querySelector('[data-cancel]')!.addEventListener('click',()=>void dialog.close());
    },close:()=>resolve(result)},{width:580,classes:['dialog','pneuma-mook-maker-dialog']});dialog.render(true);
  });
}
export async function manualName(initial:NameRecipe,current:string):Promise<string|null> {
  const recipe=validateNameRecipe(initial),tables=nameTables();
  const content=await renderSceneTemplate(`modules/${MODULE_ID}/templates/mook-name-manual.hbs`,{current,parts:recipe.map((part,index)=>({...part,index,number:index+1,tables:tables.map(table=>({...table,selected:table.id===part.tableId}))}))});
  return new Promise(resolve=>{
    let result:string|null=null;
    const dialog=new ScenePanel({title:'Roll Custom Name',content,render:html=>{
      const root=html[0]!,name=root.querySelector<HTMLInputElement>('[name="generatedName"]')!;
      for(const button of root.querySelectorAll<HTMLButtonElement>('[data-generate]'))button.addEventListener('click',async()=>{
        root.querySelectorAll<HTMLButtonElement>('button').forEach(button=>button.disabled=true);
        try {
          root.querySelector('[role=alert]')!.textContent='';
          const gender=button.dataset.gender;
          const selected=recipe.map((_,index)=>({tableId:root.querySelector<HTMLSelectElement>(`[name="table${index}"]`)!.value}));
          name.value=await generateName(selected,gender==='M'||gender==='F'?gender:undefined);
        }catch(error){root.querySelector('[role=alert]')!.textContent=String(error);}
        finally {root.querySelectorAll<HTMLButtonElement>('button').forEach(button=>button.disabled=false);}
      });
      root.querySelector('[data-save]')!.addEventListener('click',()=>{if(!name.value.trim()){root.querySelector('[role=alert]')!.textContent='Enter or generate a name.';return;}result=name.value.trim();void dialog.close();});
      root.querySelector('[data-cancel]')!.addEventListener('click',()=>void dialog.close());
    },close:()=>resolve(result)},{width:580,classes:['dialog','pneuma-mook-maker-dialog']});dialog.render(true);
  });
}
class NameSettings extends SceneWindow {
  constructor(){super({});}
  override async render():Promise<this> {
    void editNameRecipe(defaultNameRecipe(),'Default Mook Name RollTables').then(async recipe=>{if(recipe)await game.settings!.set(MODULE_ID,'mookNameRecipe',recipe);}).catch(error=>ui.notifications?.error(String(error)));
    return this;
  }
  protected override async saveForm():Promise<void> {}
}
export function registerNameSettings():void {
  game.settings!.register(MODULE_ID,'mookNameTablesReady',{scope:'world',config:false,type:Boolean,default:false});
  game.settings!.register(MODULE_ID,'mookNamePairsReady',{scope:'world',config:false,type:Boolean,default:false});
  game.settings!.register(MODULE_ID,'mookNameRecipe',{scope:'world',config:false,type:Array,default:blankNameRecipe()});
  game.settings!.registerMenu(MODULE_ID,'mookNameSettings',{name:'Mook Name RollTables',label:'Configure three-part names',hint:'Choose ordered RollTables for names, handles, titles, or ranks. Artwork sets can override these defaults.',icon:'fas fa-dice',type:NameSettings,restricted:true});
}
