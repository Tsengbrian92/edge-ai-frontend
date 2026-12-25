import type {Command,Snapshot} from "./ground";
export function flightRejections(command:Command|undefined,snapshot:Snapshot|undefined):string[]{
 if(!command)return [];
 const start=Date.parse(command.created_at)-250,end=Date.parse(command.updated_at)+2000;
 const entries=snapshot?.data?.entries;
 if(!Array.isArray(entries))return [];
 return entries.filter((e):e is {ts_ms:number;message:string}=>!!e&&typeof e==="object"&&typeof e.ts_ms==="number"&&typeof e.message==="string"&&e.ts_ms>=start&&e.ts_ms<=end&&/^FC:.*(?:Arm:|PreArm:|not armable|requires mission)/i.test(e.message)).slice(-4).map(e=>e.message.replace(/^FC:\s*/,""));
}
