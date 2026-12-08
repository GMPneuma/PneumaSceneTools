const id="pneuma-nettools";
type APType={id:string;label:string;img:string;enabled:boolean};
type Scanner={accessPointTypes():APType[];typeImage(type:string):string;freshAP(type:string):object};
export function scanner(){
  const module=game.modules?.get(id) as {active?:boolean;api?:{netArchScanner?:Scanner}}|undefined;
  return module?.active ? module.api?.netArchScanner : undefined;
}
export const accessPointTypes=()=>scanner()?.accessPointTypes() ?? [];
export const typeImage=(type:string)=>scanner()?.typeImage(type);
export const isAP=(token:TokenDocument)=>["pneuma-nettools","pneuma-scenetools"].some(scope=>foundry.utils.getProperty(token,"flags."+scope+".accessPoint")===true);
