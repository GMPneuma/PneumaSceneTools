import type {Hazard} from "./records.js";

const id="pneuma-nettools";
type APType={id:string;label:string;img:string;enabled:boolean};
type Scanner={accessPointTypes():APType[];typeImage(type:string):string;freshAP(type:string):object};
function netTools(){
  const module=game.modules?.get(id) as {active?:boolean;api?:{
    netArchScanner?:Scanner;
    hasDeviceControl?(token:TokenDocument):boolean;
    withDeviceControlTransaction?(apply:()=>Promise<void>):Promise<void>;
    withReplacedDeviceLinks?(oldToken:TokenDocument,newToken:TokenDocument,apply:()=>Promise<void>):Promise<void>;
  }}|undefined;
  return module?.active ? module.api : undefined;
}
export const scanner=()=>netTools()?.netArchScanner;
export function withNetDeviceTransaction(apply:()=>Promise<void>) {
  const api=netTools();
  return api?.withDeviceControlTransaction ? api.withDeviceControlTransaction(apply) : apply();
}
export const accessPointTypes=()=>scanner()?.accessPointTypes() ?? [];
export const typeImage=(type:string)=>scanner()?.typeImage(type);
export const isAP=(token:TokenDocument)=>["pneuma-nettools","pneuma-scenetools"].some(scope=>foundry.utils.getProperty(token,"flags."+scope+".accessPoint")===true);

export function underNetControl(hazard:Hazard):boolean {
  const token=hazard.parent.tokens.get(hazard.config?.bodyId ?? "");
  return !!token && (netTools()?.hasDeviceControl?.(token) ?? false);
}

export function replaceNetDevice(oldToken:TokenDocument,newToken:TokenDocument,apply:()=>Promise<void>) {
  const api=netTools();
  return api?.withReplacedDeviceLinks ? api.withReplacedDeviceLinks(oldToken,newToken,apply) : apply();
}
