import {MODULE_ID} from './constants.js';
import {ensureSceneToolsFolder} from '../world-folders.js';
import {defaultNameRecipe} from './names.js';

declare global {interface SettingConfig {
  'pneuma-scenetools.mookNameTablesReady':boolean;
  'pneuma-scenetools.mookNamePairsReady':boolean;
}}
const NAME_TABLE_ICON=`modules/${MODULE_ID}/assets/name-generator.svg`;
export async function ensureNameTables():Promise<void> {
  if(!game.user?.isGM||(game.users?.activeGM&&game.users.activeGM.id!==game.user.id))return;
  for(const key of ['first','firstM','firstF','last','handle']){
    const table=game.tables?.find(table=>foundry.utils.getProperty(table,`flags.${MODULE_ID}.starterNameTable`)===key);
    if(table&&(!table.img||table.img==='icons/svg/d20-grey.svg'))await table.update({img:NAME_TABLE_ICON});
  }
  if(game.settings!.get(MODULE_ID,'mookNamePairsReady'))return;
  const upgrading=game.settings!.get(MODULE_ID,'mookNameTablesReady');
  if(upgrading){
    // Only supplement the original mixed starter. Leave edited and removed tables alone.
    const first=game.tables?.find(table=>foundry.utils.getProperty(table,`flags.${MODULE_ID}.starterNameTable`)==='first');
    const original=['Joe','Tim','Maya','Alex','Rosa'];
    const entries=first?.results.contents;
    if(first?.name!=='Mook First Names'||entries?.length!==original.length||
      !entries.every((entry,i)=>foundry.utils.getProperty(entry,'description')===original[i])){
      await game.settings!.set(MODULE_ID,'mookNamePairsReady',true);
      return;
    }
  }
  const response=await fetch(`modules/${MODULE_ID}/templates/mook-name-tables.json`);
  if(!response.ok)throw Error('Could not load bundled Mook name tables.');
  const definitions=await response.json() as {key:string;name:string;entries:string[]}[];
  const folder=await ensureSceneToolsFolder('RollTable','Mook Names');
  const recipe=[];
  for(const definition of definitions){
    if(upgrading && !definition.key.startsWith('first'))continue;
    if(upgrading && game.tables?.find(table=>table.name.trim().toLowerCase()===definition.name.toLowerCase()))continue;
    let table=game.tables?.find(table=>foundry.utils.getProperty(table,`flags.${MODULE_ID}.starterNameTable`)===definition.key);
    if(!table)table=await RollTable.create({name:definition.name,img:NAME_TABLE_ICON,folder:folder.id,formula:'1d5',replacement:true,displayRoll:false,
      flags:{[MODULE_ID]:{starterNameTable:definition.key}},
      results:definition.entries.map((description,index)=>({type:CONST.TABLE_RESULT_TYPES.TEXT,description,weight:1,range:[index+1,index+1],drawn:false}))} as RollTable.CreateData);
    if(!table)throw Error(`Could not create ${definition.name}.`);
    if(definition.key!=='firstF')recipe.push({tableId:table.id!});
  }
  if(!upgrading){
    if(!defaultNameRecipe().some(part=>part.tableId))await game.settings!.set(MODULE_ID,'mookNameRecipe',recipe);
    await game.settings!.set(MODULE_ID,'mookNameTablesReady',true);
  }
  await game.settings!.set(MODULE_ID,'mookNamePairsReady',true);
}
