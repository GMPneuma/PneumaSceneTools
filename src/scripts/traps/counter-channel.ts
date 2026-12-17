import {MODULE_ID} from "../settings.js";

export type CounterAction="start"|"finish"|"release"|"attack";
export interface CounterRequest {action:CounterAction;scene:string;device:string;operator?:string;revision?:string}
interface Request extends CounterRequest {id:string}
interface Reply {id:string;message?:string;error?:string}
const requestPath=`flags.${MODULE_ID}.hazardCounterRequest`;
const replyPath=`flags.${MODULE_ID}.hazardCounterReply`;
const pending=new Map<string,{gm:string;finish(reply:Reply):void}>();
const handled=new Map<string,Promise<Reply>>();
type Execute=(request:CounterRequest,user:User)=>Promise<string|undefined>;
let execute:Execute;
const errorText=(error:unknown)=>error instanceof Error ? error.message : String(error);
const shortId=(value:unknown)=>typeof value==="string" && !!value.length && value.length<=64;

export function registerCounterRequests(handler:Execute) {
  execute=handler;
  // The author ID comes from Foundry's User update, rather than a client-supplied identity.
  Hooks.on("updateUser",(user:User,changes:object,_options:object,authorId:string)=>{
    const response=foundry.utils.getProperty(changes,replyPath);
    if (user.id===game.user?.id && authorId===game.users?.activeGM?.id && typeof response==="string") {
      try {
        const reply=JSON.parse(response) as Reply;
        const wait=pending.get(reply.id);
        if (wait && wait.gm===authorId) wait.finish(reply);
      } catch { /* Ignore unrelated or malformed updates. */ }
    }
    const json=foundry.utils.getProperty(changes,requestPath);
    if (!game.user?.isGM || game.user.id!==game.users?.activeGM?.id || authorId!==user.id || typeof json!=="string" || json.length>800) return;
    let request:Request;
    try { request=JSON.parse(json); } catch { return; }
    if (!request || ![request.id,request.scene,request.device].every(shortId) ||
        !["start","finish","release","attack"].includes(request.action) ||
        [request.operator,request.revision].some(value=>value!==undefined && !shortId(value))) return;
    const key=user.id+":"+request.id;
    let work=handled.get(key);
    if (!work) {
      work=handler(request,user).then(message=>({id:request.id,message}),error=>({id:request.id,error:errorText(error)}));
      handled.set(key,work);
      void work.then(()=>{if (handled.size>128) handled.delete(handled.keys().next().value!);});
    }
    void work.then(reply=>user.update({[replyPath]:JSON.stringify({...reply,delivery:foundry.utils.randomID()})} as object))
      .catch(console.error);
  });
}

export async function requestHazardCounter(request:CounterRequest):Promise<string|undefined> {
  const user=game.user, gm=game.users?.activeGM;
  if (!user || !gm?.id) throw Error("An active GM is required to counter hazards.");
  if (user.id===gm.id) return execute(request,user);
  const id=foundry.utils.randomID();
  return new Promise((resolve,reject)=>{
    const finish=(reply:Reply)=>{
      clearTimeout(timer);
      pending.delete(id);
      if (reply.error) reject(Error(reply.error));else resolve(reply.message);
    };
    const timer=setTimeout(()=>finish({id,error:"The GM did not reply. Check the hazard before trying again."}),15000);
    pending.set(id,{gm:gm.id!,finish});
    void user.update({[requestPath]:JSON.stringify({...request,id})} as object).catch(error=>finish({id,error:errorText(error)}));
  });
}
