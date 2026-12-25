"use client";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import dictionary from "../../../lib/fleet-translations.json";
type Language = "zh-Hant" | "en";
const phrases = Object.entries(dictionary).sort((a,b)=>b[0].length-a[0].length);
const exact = dictionary as Record<string,string>;
const pattern = new RegExp(phrases.map(([key])=>key.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|"),"g");
const Context = createContext({language:"zh-Hant" as Language, setLanguage: (value:Language)=>{void value;}, t:(s:string)=>s});
export function LanguageProvider({children}:{children:React.ReactNode}) {
 const [language,setLanguage]=useState<Language>("zh-Hant");
 const [loaded,setLoaded]=useState(false);
 useEffect(()=>{try {if(localStorage.getItem("sar-language")==="en")setLanguage("en");}catch{}setLoaded(true);},[]);
 useEffect(()=>{document.documentElement.lang=language;if(loaded)try{localStorage.setItem("sar-language",language);}catch{}},[language,loaded]);
 const t=useCallback((s:string)=>language==="en"?(exact[s]??s.replace(pattern,key=>exact[key])):s,[language]);
 return <Context.Provider value={{language,setLanguage,t}}>{children}</Context.Provider>;
}
export function useLanguage(){return useContext(Context);}
// Translate React text nodes and accessible labels without mutating DOM or API payloads.
// Input values, raw result blocks and keys/IDs are deliberately left intact.
export function Localize({children}:{children:React.ReactNode}) {
 const {t}=useLanguage();
 function visit(node:React.ReactNode):React.ReactNode {
  if(typeof node==="string")return t(node);
  if(Array.isArray(node))return node.map(visit);
  if(!React.isValidElement(node))return node;
  const element=node as React.ReactElement<Record<string,unknown>>;
  if(["pre","code","script"].includes(String(element.type))||element.props["data-no-translate"])return node;
  const props:Record<string,unknown>={};
  for(const key of ["title","aria-label","placeholder","alt"]){const value=element.props[key];if(typeof value==="string")props[key]=t(value);}
  if(element.props.children!==undefined)props.children=visit(element.props.children as React.ReactNode);
  return React.cloneElement(element,props);
 }
 return <>{visit(children)}</>;
}
export function LanguageSwitch(){
 const {language,setLanguage}=useLanguage();
 return <div className="language-switch" role="group" aria-label="Language / 語言">
 <button type="button" lang="zh-Hant" aria-pressed={language==="zh-Hant"} onClick={()=>setLanguage("zh-Hant")}>繁中</button>
 <button type="button" lang="en" aria-pressed={language==="en"} onClick={()=>setLanguage("en")}>English</button>
 </div>;
}
