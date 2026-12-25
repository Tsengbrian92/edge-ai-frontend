"use client";
import React,{useEffect,useState} from "react";
import {Sparkles,Send,Activity,CheckCircle2} from "lucide-react";
import {groundFetch,label} from "../../../lib/ground";
import {useLanguage} from "./Language";
type Step={uav_id:string;tool:string;params:Record<string,number>};
type Proposal={id:string;state:string;explanation:string;error?:string;auto_execute?:boolean;steps?:Step[];step_results?:{command_id:string;state:string;telemetry_confirmed?:boolean}[]};
export function LlmAvailability(){
 const {language}=useLanguage();const en=language==="en";
 const [prompt,setPrompt]=useState(""),[p,setP]=useState<Proposal|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[requestId,setRequestId]=useState<string|null>(null);
 const text=(zh:string,english:string)=>en?english:zh;
 const planId=p?.id,planState=p?.state;
 useEffect(()=>{if(!planId||planState!=="EXECUTING")return;const id=setInterval(()=>{void groundFetch<Proposal>(`api/llm/proposals/${planId}`).then(setP).catch(e=>setError(String(e)));},1000);return()=>clearInterval(id);},[planId,planState]);
 async function send(){setBusy(true);setError("");const id=requestId??crypto.randomUUID();setRequestId(id);try{
  setP(await groundFetch<Proposal>("api/llm/proposals",{method:"POST",body:JSON.stringify({prompt,request_id:id}),signal:AbortSignal.timeout(55000)}));
 }catch(e){setError(text("請求結果未確認，請用相同請求查詢或重試。","Request outcome unconfirmed; retry using the same request.")+" "+String(e));}finally{setBusy(false);}}
 async function refresh(){if(!requestId)return;setBusy(true);try{setP(await groundFetch<Proposal>(`api/llm/proposals/${requestId}`));setError("");}catch(e){setError(String(e));}finally{setBusy(false);}}
 const running=p?.state==="EXECUTING";
 const names:Record<string,string>={arm:text("解鎖","Arm"),disarm:text("上鎖","Disarm"),set_mode_guided:text("引導模式","GUIDED"),set_mode_auto:text("自動模式","AUTO"),takeoff:text("起飛","Takeoff"),goto_location:text("前往座標","Go to coordinates"),loiter:text("定點懸停","Loiter"),return_to_home:text("返航","Return home"),land:text("降落","Land"),start_mission:text("開始機上任務","Start onboard mission"),set_current_waypoint:text("切換航點","Set waypoint"),pause:text("暫停任務","Pause"),resume:text("繼續任務","Resume")};
 const states:Record<string,string>={EXECUTING:text("任務執行中","Executing"),SUCCEEDED:text("指令流程完成","Sequence complete"),CLARIFICATION:text("需要補充資訊","More information needed"),FAILED:text("執行中止","Execution stopped"),BLOCKED:text("無法執行","Blocked"),UNKNOWN:text("結果待確認","Outcome unconfirmed"),PENDING:text("等待執行","Pending")};
 return <section className="fleet-panel llm-availability mission-brain" aria-label={text("LLM 任務指揮中心","LLM mission command center")}>
 <header><div className="brain-title"><span className="brain-icon"><Sparkles size={22}/></span><div><span className="brain-eyebrow">AI MISSION COMMAND</span><h2>{text("LLM 任務指揮中心","LLM mission command center")}</h2></div></div><span className="brain-mode"><i className="dot"/>{text("直接執行模式","Direct execution")}</span></header>
 <div className="brain-workspace"><div className="brain-composer">
 <label htmlFor="mission-prompt" className="brain-lead">{text("這次的搜救任務是什麼？","What is the next mission?")}</label>
 <textarea id="mission-prompt" aria-label={text("任務需求","Mission request")} value={prompt} maxLength={4000} disabled={busy||running||!!requestId} onChange={e=>setPrompt(e.target.value)} placeholder={text("派 UAV1 飛到北緯 23.5642、東經 120.4733，高度 10 公尺搜查，UAV2 待命。","Send UAV1 to 23.5642 N, 120.4733 E at 10 m. UAV2 stays on standby.")}/>
 <div className="brain-composer-footer"><p>{text("送出後可能解鎖並起飛 · 預設高度 15 m","Sending may arm and take off · Default altitude 15 m")}</p><button disabled={busy||running||!prompt.trim()||!!p} className="brain-send" onClick={()=>void send()}><Send size={15}/>{busy?text("正在規劃…","Planning…"):text(requestId?"以相同請求重試":"送出並執行",requestId?"Retry same request":"Send and execute")}</button></div>
 <div className="brain-secondary">{requestId&&<button disabled={busy} onClick={()=>void refresh()}>{text("查詢執行狀態","Check execution")}</button>}{requestId&&!running&&<button disabled={busy} onClick={()=>{setP(null);setRequestId(null);setPrompt("");setError("");}}>{text("新增任務","New task")}</button>}</div>
 {error&&<p role="alert" className="brain-error">{error}</p>}</div>
 {p&&<div className="brain-result" role="status"><div className="brain-result-heading"><Activity size={16}/><h3>{text("任務理解與執行進度","Mission plan & progress")}</h3>{p&&<span className={`brain-plan-state ${p.state==="SUCCEEDED"?"complete":""}`}>{states[p.state]??p.state}</span>}</div>
 <p className="brain-explanation">{p.explanation}</p>{p.error&&<p role="alert" className="brain-error">{p.error}</p>}<ol className="brain-steps">{p.steps?.map((s,i)=>{const r=p.step_results?.[i];return <li key={i} className={r?.state==="SUCCEEDED"?"done":""}><span className="brain-step-index">{r?.state==="SUCCEEDED"?<CheckCircle2 size={16}/>:i+1}</span><div><b>{label(s.uav_id)} · {names[s.tool]??s.tool}</b>{Object.keys(s.params).length>0&&<small>{s.tool==="goto_location"?`${s.params.lat_deg}, ${s.params.lon_deg} · ${s.params.alt_m} m`:s.tool==="takeoff"?`${s.params.altitude_m} m`:Object.values(s.params).join(", ")}</small>}</div><span>{r?.state==="SUCCEEDED"?text("已完成","Done"):r?.state??text("等待中","Waiting")}</span></li>})}</ol></div>}</div></section>;
}
