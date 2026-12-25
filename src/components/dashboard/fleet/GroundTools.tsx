"use client";
import React,{useEffect,useState} from "react";
import {useGroundFleet} from "../../../hooks/useGroundFleet";
import {groundFetch,label,terminal} from "../../../lib/ground";
import {flightRejections} from "../../../lib/flightFeedback";
import {Localize} from "./Language";
export type Ask=(title:string,description:string,path:string,body:unknown)=>void;
export const groundTools=[
 ["arm","解鎖"],["disarm","上鎖"],["set_mode_guided","引導模式"],["set_mode_auto","自動任務"],
 ["loiter","定點懸停"],["takeoff","起飛"],["start_mission","開始任務"],["set_current_waypoint","設定目前航點"],
 ["goto_location","前往指定座標"],["return_to_home","返航"],["land","降落"],["pause","暫停任務"],["resume","繼續任務"],
] as const;
// Ground currently exposes 13 tools; keep the catalogue aligned with service.TOOLS.
export function GroundTools({ask,enabled}:{ask:Ask;enabled:boolean}){
 const {uavs,selectedId,commands,control,connected,snapshots}=useGroundFleet();
 const u=uavs.find(x=>x.uav_id===selectedId),d=u?.telemetry.data;
 const [tool,setTool]=useState<string>("takeoff"),[alt,setAlt]=useState("20"),[lat,setLat]=useState(""),[lon,setLon]=useState(""),[seq,setSeq]=useState("0"),[timeout,setTimeout]=useState("120");
 const armed=d?.armed===true,grounded=typeof d?.alt_rel_m==="number"&&Math.abs(d.alt_rel_m)<1;
 const armingMode=d?.mode==="GUIDED"||d?.mode==="STABILIZE";
 const mission=snapshots[`${selectedId}/mission`];
 const hasMission=mission?.state==="fresh"&&Array.isArray(mission.data?.waypoints)&&mission.data.waypoints.length>0;
 const latest=commands.filter(c=>c.uav_id===selectedId).sort((a,b)=>b.created_at.localeCompare(a.created_at))[0];
 const failed=latest?.state==="FAILED"?latest:undefined;
 const reasons=flightRejections(failed,snapshots[`${selectedId}/logs`]);
 const title=groundTools.find(x=>x[0]===tool)?.[1]??tool;
 const coordinates=tool==="goto_location",altitude=coordinates||tool==="takeoff";
 const number=(s:string)=>s.trim()!==""&&Number.isFinite(Number(s));
 const valid=number(timeout)&&Number(timeout)>0&&Number(timeout)<=600&&(!altitude||(number(alt)&&Number(alt)>=2&&Number(alt)<=120))&&(!coordinates||(number(lat)&&Math.abs(Number(lat))<=90&&number(lon)&&Math.abs(Number(lon))<=180))&&(tool!=="set_current_waypoint"||(number(seq)&&Number.isInteger(Number(seq))&&Number(seq)>=0&&Number(seq)<=65534));
 const toolReady=tool==="arm"?!armed&&armingMode:tool==="disarm"?armed&&grounded:tool==="takeoff"?armed&&d?.mode==="GUIDED":true;
 const operationReady=toolReady&&(!["set_mode_auto","start_mission","resume"].includes(tool)||hasMission)&&(!["land","return_to_home"].includes(tool)||armed);
 const pending=commands.filter(c=>c.uav_id===selectedId&&!terminal.has(c.state));
 function submit(){
  const params:Record<string,number>={};
  if(tool==="takeoff")params.altitude_m=Number(alt);
  if(coordinates)Object.assign(params,{lat_deg:Number(lat),lon_deg:Number(lon),alt_m:Number(alt)});
  if(tool==="set_current_waypoint")params.seq=Number(seq);
  ask(title,"請核對目前機體、位置、模式及操作參數。此操作可能改變飛行狀態。"+" "+JSON.stringify(params),"commands",{tool,params,timeout_s:Number(timeout)});
 }
 return <Localize><div className="ground-tools">
  <div className="action-pair arming-actions">
   <button className="outline-button" disabled={!enabled||armed||!armingMode} onClick={()=>ask("解鎖","解鎖只啟動馬達待命，不會自動起飛。請確認選取機體與飛控檢查結果。","commands",{tool:"arm",params:{}})}>解鎖 ARM</button>
   <button className="outline-button" disabled={!enabled||!armed||!grounded} onClick={()=>ask("上鎖","僅在已落地時停止馬達。系統不使用強制上鎖。","commands",{tool:"disarm",params:{}})}>上鎖 DISARM</button>
  </div>
  {!armed&&!armingMode&&<p className="error-text" role="status">目前模式不開放解鎖。請先選擇 GUIDED 或 STABILIZE，再確認飛控檢查結果。</p>}
  {failed&&<div className="flight-feedback" role="status"><strong>最近一次失敗 · {label(failed.uav_id)}</strong><p>{new Date(failed.created_at).toLocaleTimeString()} · {String((failed.body?.ApplyTool as {tool_name?:string}|undefined)?.tool_name??failed.route)}</p>{reasons.length?reasons.map((reason,i)=><p key={i}><code>{reason}</code></p>):<p>飛控拒絕命令，請開啟操作詳細紀錄查看 ACK 回覆。</p>}{reasons.some(x=>x.includes("RTL mode not armable"))&&<p>RTL 不能解鎖；請明確切換至 GUIDED 後再操作。</p>}{reasons.some(x=>x.includes("requires mission"))&&<p>AUTO 缺少任務；請先上傳並核對機上任務。</p>}</div>}
  <p className="subtle">{armed?"已解鎖":"未解鎖"} · {grounded?"相對高度接近零，請確認已落地":"高度未知或相對高度尚未接近零"}</p>
  <StartMissionButton ask={ask} enabled={enabled}/>
  <details className="advanced-controls"><summary>完整飛行操作</summary>
   <form onSubmit={e=>{e.preventDefault();if(enabled&&valid&&operationReady)submit();}}>
    <label>操作<select aria-label="飛行操作" value={tool} onChange={e=>setTool(e.target.value)}>{groundTools.map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>
    {altitude&&<label>相對高度 m<input aria-label="操作高度" type="number" min="2" max="120" step="0.1" required value={alt} onChange={e=>setAlt(e.target.value)}/></label>}
    {coordinates&&<><label>緯度<input aria-label="目標緯度" type="number" min="-90" max="90" step="any" required value={lat} onChange={e=>setLat(e.target.value)}/></label><label>經度<input aria-label="目標經度" type="number" min="-180" max="180" step="any" required value={lon} onChange={e=>setLon(e.target.value)}/></label></>}
    {tool==="set_current_waypoint"&&<label>航點序號<input aria-label="航點序號" type="number" min="0" max="65534" step="1" required value={seq} onChange={e=>setSeq(e.target.value)}/></label>}
    {tool==="set_current_waypoint"&&<p className="subtle">序號 0 為任務起飛項目，1 為第一個規劃航點；實際任務項目請核對機上快照。</p>}
    <label>等待結果秒數<input aria-label="等待結果秒數" type="number" min="1" max="600" required value={timeout} onChange={e=>setTimeout(e.target.value)}/></label>
    {tool==="arm"&&!armingMode&&<p className="error-text">目前模式不開放解鎖。請先選擇 GUIDED 或 STABILIZE，再確認飛控檢查結果。</p>}
    {["set_mode_auto","start_mission","resume"].includes(tool)&&!hasMission&&<p className="error-text">AUTO／開始任務需要已載入的有效機上任務。</p>}
    {["land","return_to_home"].includes(tool)&&!armed&&<p className="error-text">返航與降落需要機體已解鎖。</p>}
    {tool==="takeoff"&&<p className="subtle">起飛前必須已解鎖且位於 GUIDED 模式，不會自動解鎖。</p>}
    {tool==="disarm"&&<p className="subtle">上鎖需要已解鎖與接近零的有效相對高度；仍須確認已落地。</p>}
    <button className="outline-button" type="submit" disabled={!enabled||!valid||!operationReady}>檢查並確認操作</button>
   </form>
  </details>
  <details className="command-queue"><summary>命令佇列（{pending.length}）</summary>
   <p className="subtle">只可取消尚未派送的命令；取消不是緊急停止。</p>
   {pending.length?pending.map(c=><div className="queue-row" key={c.id}><span>{c.body?.ApplyTool?String((c.body.ApplyTool as {tool_name?:string}).tool_name):c.route} · {c.state}</span><button className="outline-button" disabled={!connected||!control||c.state!=="QUEUED"} onClick={()=>ask("取消排隊命令","只取消此筆尚未派送的命令，不會停止已派送的動作。",`@cancel/${c.id}`,{})}>取消排隊命令</button></div>):<p>目前沒有待處理命令</p>}
  </details>
 </div></Localize>;
}
export {LlmAvailability} from "./LlmPlanner";
export function GroundDiagnostics(){
 const {selectedId}=useGroundFleet();const [data,setData]=useState<Record<string,unknown>>({}),[error,setError]=useState("");
 useEffect(()=>{let disposed=false;async function refresh(){try{const resources=["health","api/uavs",...(selectedId?[`api/uavs/${encodeURIComponent(selectedId)}`,...["telemetry","position","status","mission","logs","mavlink_logs"].map(r=>`api/uavs/${encodeURIComponent(selectedId)}/${r}`)]:[])];const results=await Promise.all(resources.map(async r=>[r,await groundFetch<unknown>(r)] as const));if(!disposed){setData(Object.fromEntries(results));setError("");}}catch(e){if(!disposed)setError(e instanceof Error?e.message:String(e));}}void refresh();const timer=setInterval(()=>void refresh(),5000);return()=>{disposed=true;clearInterval(timer);};},[selectedId]);
 return <Localize><section className="fleet-panel ground-diagnostics"><header><h2>Ground 與機體診斷 · {selectedId?label(selectedId):"未選取"}</h2></header><div className="settings-body"><p>每五秒更新健康狀態與各類快照。展開可查看完整欄位；過期資料不代表機體目前狀態。</p>{error&&<p role="alert">{error}</p>}{Object.entries(data).map(([key,value])=><details key={key}><summary>{key}</summary><pre>{JSON.stringify(value,null,2)}</pre></details>)}</div></section></Localize>;
}

export function StartMissionButton({ask,enabled}:{ask:Ask;enabled:boolean}){
 const {selectedId,uavs,snapshots}=useGroundFleet();
 const u=uavs.find(x=>x.uav_id===selectedId),mission=snapshots[`${selectedId}/mission`];
 const hasMission=mission?.state==="fresh"&&Array.isArray(mission.data?.waypoints)&&mission.data.waypoints.length>0;
 const armed=u?.telemetry.data?.armed===true;
 return <Localize><div className="start-mission-panel">
 <button type="button" className="action-main start-mission-shortcut" disabled={!enabled||!hasMission||!armed} onClick={()=>ask("開始任務","將切換至 AUTO 並啟動已上傳的機上任務，可能立即起飛。請核對目標機體及航點。","commands",{tool:"start_mission",params:{}})}>開始任務</button>
 <p className="subtle">{!hasMission?"請先上傳任務，等待機上任務資料更新。":!armed?"任務已載入；請先切換 GUIDED 並解鎖，再開始任務。":!enabled?"目前無法控制，請查看連線與命令狀態。":"執行已上傳的機上任務；按下後仍須再次確認。"}</p>
 </div></Localize>;
}
