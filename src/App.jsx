import { useState, useEffect, useRef, createContext, useContext } from "react";
import * as Tone from "tone";
import { supabase } from "./supabaseClient";

/* ───────────────── THEME ───────────────── */
const ThemeContext = createContext();
const L = {
  bg:"#fff", bg2:"#f6f6f6", bg3:"#f8f8f8", bgH:"#f0f0f0",
  tx:"#000", tx2:"#666", tx3:"#999", tx4:"#ccc",
  bd:"#eee", bd2:"#ddd", bd3:"#000",
  nav:"#fff", navSh:"0 2px 12px rgba(0,0,0,0.06)",
  side:"#fff", sideSh:"4px 0 24px rgba(0,0,0,0.12)",
  over:"rgba(0,0,0,0.35)",
  rG:"rgba(42,157,143,0.08)", rR:"rgba(230,57,70,0.06)",
  rGB:"rgba(42,157,143,0.2)", rRB:"rgba(230,57,70,0.15)",
  btn:"#000", btnT:"#fff", sel:"#fff", miss:"#fff0f0",
  ftBg:"#E8F4FD", ftC:"#4A5568",
};
const D = {
  bg:"#000", bg2:"#111", bg3:"#1a1a1a", bgH:"#222",
  tx:"#fafafa", tx2:"#aaa", tx3:"#777", tx4:"#444",
  bd:"#222", bd2:"#333", bd3:"#fff",
  nav:"#000", navSh:"0 2px 12px rgba(0,0,0,0.4)",
  side:"#111", sideSh:"4px 0 24px rgba(0,0,0,0.5)",
  over:"rgba(0,0,0,0.6)",
  rG:"rgba(42,157,143,0.15)", rR:"rgba(230,57,70,0.12)",
  rGB:"rgba(42,157,143,0.3)", rRB:"rgba(230,57,70,0.25)",
  btn:"#fff", btnT:"#000", sel:"#111", miss:"#2a1215",
  ftBg:"#111", ftC:"#888",
};
function useT(){return useContext(ThemeContext);}
function useWindowWidth(){const[w,setW]=useState(window.innerWidth);useEffect(()=>{const h=()=>setW(window.innerWidth);window.addEventListener("resize",h);return()=>window.removeEventListener("resize",h);},[]);return w;}

const F="'Nunito', sans-serif";
const GREEN="#2A9D8F", RED="#E63946", AMBER="#F4A261", AMBER_TX="#1a1a1a";
const REST="#457B9D", REST_MAX=3;   // rest-day colour + rest days allowed per month
const GOAL_MINS=180;
const AMBER_MINS=GOAL_MINS/2;   // day: 1.5h to <3h = amber, under 1.5h = red            // 3h focus per day = goal
const APP_START="2026-05-24";   // first tracked day

/* ───────────────── SOUNDS ───────────────── */
let bellReady=false,bellSynth=null;
function initBell(){if(bellReady)return;bellSynth=new Tone.PolySynth(Tone.Synth,{oscillator:{type:"sine"},envelope:{attack:0.005,decay:0.8,sustain:0.01,release:1.2},volume:-6}).toDestination();bellReady=true;}
function playBell(){try{if(!bellReady)initBell();Tone.start();const n=Tone.now();bellSynth.triggerAttackRelease("C6","8n",n);bellSynth.triggerAttackRelease("E6","8n",n+0.15);bellSynth.triggerAttackRelease("G6","8n",n+0.3);bellSynth.triggerAttackRelease("C7","4n",n+0.5);}catch(e){}}

/* ───────────────── DATA LAYER (Supabase) ───────────────── */
async function uid(){const{data:{user}}=await supabase.auth.getUser();return user?user.id:null;}

async function loadSessions(){const{data,error}=await supabase.from("sessions").select("*").order("ts",{ascending:true});if(error)return[];return data.map(r=>({id:r.id,tag:r.tag,duration:r.duration,date:r.date,ts:Number(r.ts)}));}
async function insertSession(s){const u=await uid();if(!u)return null;const{data,error}=await supabase.from("sessions").insert({user_id:u,tag:s.tag,duration:s.duration,date:s.date,ts:s.ts}).select().single();if(error)return null;return{id:data.id,tag:data.tag,duration:data.duration,date:data.date,ts:Number(data.ts)};}
async function deleteSession(id){await supabase.from("sessions").delete().eq("id",id);}

async function loadReflections(){const{data,error}=await supabase.from("reflections").select("*");if(error)return{};const m={};data.forEach(r=>{m[r.date]={note:r.note||"",hrsOverride:r.hrs_override};});return m;}
async function upsertReflection(date,note,hrsOverride){const u=await uid();if(!u)return;await supabase.from("reflections").upsert({user_id:u,date,note,hrs_override:hrsOverride},{onConflict:"user_id,date"});}

async function loadHabits(){const{data,error}=await supabase.from("habits").select("*").order("created_at",{ascending:true});if(error)return[];return data;}
async function insertHabit(name,icon,startDate){const u=await uid();if(!u)return null;const{data,error}=await supabase.from("habits").insert({user_id:u,name,icon,start_date:startDate}).select().single();if(error)return null;return data;}
async function loadHabitLogs(){const{data,error}=await supabase.from("habit_logs").select("*");if(error)return[];return data;}
async function toggleHabitLog(habitId,date,exists){const u=await uid();if(!u)return null;if(exists){await supabase.from("habit_logs").delete().eq("habit_id",habitId).eq("date",date);return null;}const{data,error}=await supabase.from("habit_logs").insert({user_id:u,habit_id:habitId,date}).select().single();if(error)return null;return data;}

async function loadSleepLogs(){const{data,error}=await supabase.from("sleep_logs").select("*").order("date",{ascending:false});if(error)return[];return data;}
async function upsertSleepLog(date,sleepStart,wakeUp,totalMins){const u=await uid();if(!u)return null;const{data,error}=await supabase.from("sleep_logs").upsert({user_id:u,date,sleep_start:sleepStart,wake_up:wakeUp,total_mins:totalMins},{onConflict:"user_id,date"}).select().single();if(error)return null;return data;}

async function loadSpending(){const{data,error}=await supabase.from("spending").select("*").order("date",{ascending:false});if(error)return[];return data;}
async function insertSpending(date,amount,label,category){const u=await uid();if(!u)return null;const{data,error}=await supabase.from("spending").insert({user_id:u,date,amount,label,category}).select().single();if(error)return null;return data;}
async function deleteSpendingDB(id){await supabase.from("spending").delete().eq("id",id);}

/* NEW: 3 bullet goals per year / quarter / month / week / day, and week + month notes */
async function loadBulletGoals(){const{data,error}=await supabase.from("bullet_goals").select("*");if(error)return{};const m={};data.forEach(r=>{if(!m[r.scope_key])m[r.scope_key]=[{t:"",d:false},{t:"",d:false},{t:"",d:false}];if(r.idx>=0&&r.idx<3)m[r.scope_key][r.idx]={t:r.text||"",d:!!r.done};});return m;}
async function upsertBulletGoal(scopeKey,idx,text,done){const u=await uid();if(!u)return;await supabase.from("bullet_goals").upsert({user_id:u,scope_key:scopeKey,idx,text,done},{onConflict:"user_id,scope_key,idx"});}
async function loadPeriodNotes(){const{data,error}=await supabase.from("period_notes").select("*");if(error)return{};const m={};data.forEach(r=>{m[r.scope_key]=r.note||"";});return m;}
async function upsertPeriodNote(scopeKey,note){const u=await uid();if(!u)return;await supabase.from("period_notes").upsert({user_id:u,scope_key:scopeKey,note},{onConflict:"user_id,scope_key"});}

/* ───────────────── HELPERS ───────────────── */
function toIST(d){return new Date(d.toLocaleString("en-US",{timeZone:"Asia/Kolkata"}));}
function dateToStr(d){return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;}
function todayStr(){return dateToStr(toIST(new Date()));}
function nowIST(){return toIST(new Date());}
function formatHM(mins){const h=Math.floor(mins/60);const m=Math.round(mins%60);if(h===0)return`${m}m`;if(m===0)return`${h}h`;return`${h}h ${m}m`;}
function getDayTotals(sessions){const t={};sessions.forEach(s=>{t[s.date]=(t[s.date]||0)+s.duration;});return t;}
const r1=n=>Math.round(n*10)/10;
const pad=n=>String(n).padStart(2,"0");
const isoDate=(y,m,d)=>`${y}-${pad(m+1)}-${pad(d)}`;
const daysIn=(y,m)=>new Date(y,m+1,0).getDate();
const MONTHS=["January","February","March","April","May","June","July","August","September","October","November","December"];
const calcSleepMins=(start,wake)=>{const[sh,sm]=start.split(":").map(Number);const[wh,wm]=wake.split(":").map(Number);let s=sh*60+sm;let w=wh*60+wm;if(w<=s)w+=1440;return w-s;};

function eachDate(a,b,fn){const d=new Date(a+"T12:00:00");const e=new Date(b+"T12:00:00");while(d<=e){fn(dateToStr(d));d.setDate(d.getDate()+1);}}
/* A day is GREEN when focus >= 3h AND every active habit is done. A rest day also counts (keeps the streak). */
function buildDayInfo(sessions,habits,habitLogs,restSet){
  const focus={};sessions.forEach(s=>{focus[s.date]=(focus[s.date]||0)+s.duration;});
  const done={};habitLogs.forEach(l=>{(done[l.date]||(done[l.date]=new Set())).add(l.habit_id);});
  const habitsDone=(date)=>{const a=habits.filter(h=>h.start_date<=date);if(!a.length)return true;const s=done[date];return!!s&&a.every(h=>s.has(h.id));};
  const isRest=(date)=>!!restSet&&restSet.has(date);
  const isGreen=(date)=>isRest(date)||((focus[date]||0)>=GOAL_MINS&&habitsDone(date));
  return{focus,habitsDone,isGreen,isRest};
}
const daysBetween=(a,b)=>Math.round((new Date(b+"T12:00:00")-new Date(a+"T12:00:00"))/86400000);
const dayFrac=()=>{const n=nowIST();return(n.getHours()*60+n.getMinutes())/1440;};

/* ───────────────── CHROME ───────────────── */
function ThemeToggle({isDark,onToggle}){
  return(<div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"0 4px",fontFamily:F}}><span style={{fontSize:12,fontWeight:600,color:isDark?"#aaa":"#666"}}>{isDark?"🌙 Dark":"☀️ Light"}</span><button onClick={onToggle} style={{width:44,height:24,borderRadius:12,border:"none",background:isDark?"#fff":"#000",position:"relative",cursor:"pointer",transition:"background 0.3s ease"}}><div style={{width:18,height:18,borderRadius:"50%",background:isDark?"#000":"#fff",position:"absolute",top:3,left:isDark?22:4,transition:"left 0.3s ease",boxShadow:"0 1px 3px rgba(0,0,0,0.2)"}}/></button></div>);
}

function TopNavBar({sessions,streak,streakState,restSet,onMenuClick,locked}){
  const T=useT();const[visible,setVisible]=useState(true);const lastY=useRef(0);const w=useWindowWidth();const mob=w<480;
  useEffect(()=>{const h=()=>{const y=window.scrollY;if(y>lastY.current&&y>60)setVisible(false);else setVisible(true);lastY.current=y;};window.addEventListener("scroll",h,{passive:true});return()=>window.removeEventListener("scroll",h);},[]);
  /* avg focus per day this year (from the later of 1 Jan or your start date, up to today) */
  const yr=nowIST().getFullYear();const yStart=`${yr}-01-01`>APP_START?`${yr}-01-01`:APP_START;
  let restInYear=0;if(restSet)restSet.forEach(d=>{if(d>=yStart&&d<=todayStr())restInYear++;});
  const yDays=Math.max(1,daysBetween(yStart,todayStr())+1-restInYear);
  const yMins=sessions.filter(s=>s.date.startsWith(String(yr))&&s.date>=yStart).reduce((a,s)=>a+s.duration,0);
  const avgDay=yMins/yDays;
  const avgCol=avgDay>=GOAL_MINS?GREEN:avgDay>=GOAL_MINS*0.8?AMBER:RED;
  const pillCol={green:[GREEN,"#fff"],amber:[AMBER,AMBER_TX],red:[RED,"#fff"],none:[T.bg3,T.tx3]}[streakState||"none"];
  const barStyle={position:"fixed",top:0,left:0,right:0,zIndex:1000,background:T.nav,borderBottom:`1px solid ${T.bd}`,transform:visible?"translateY(0)":"translateY(-100%)",transition:"transform 0.35s ease",padding:mob?"8px 10px":"10px 16px",display:"flex",alignItems:"center",justifyContent:"space-between",fontFamily:F,boxShadow:visible?T.navSh:"none"};
  if(locked){
    return(
      <div style={barStyle}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <span style={{fontSize:mob?14:16}}>🔒</span>
          <span style={{fontSize:mob?12:14,fontWeight:800,color:T.tx,letterSpacing:"-0.01em"}}>Focus Maxing</span>
        </div>
        <span style={{fontSize:mob?9:10,fontWeight:800,letterSpacing:"0.12em",textTransform:"uppercase",color:RED}}>Habits locked</span>
      </div>
    );
  }
  return(
    <div style={barStyle}>
      <div style={{display:"flex",alignItems:"center",gap:mob?6:10}}>
        <button onClick={onMenuClick} aria-label="Menu" style={{border:"none",background:"none",cursor:"pointer",padding:4,display:"flex",alignItems:"center",justifyContent:"center"}}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={T.tx} strokeWidth="2.5" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
        </button>
        <span style={{fontSize:mob?11:13,fontWeight:700,display:"flex",alignItems:"center",gap:4,color:T.tx}}><span>⚡</span><span style={{color:avgCol}}>{avgDay<60?`${Math.round(avgDay)}m`:`${r1(avgDay/60)}h`}</span></span>
      </div>
      {!mob&&(<div style={{flex:1,textAlign:"center",fontSize:13,fontWeight:700,color:T.tx2,fontStyle:"italic",padding:"0 12px"}}>"Flow State is Fragile"</div>)}
      <div style={{display:"flex",alignItems:"center",gap:5,background:pillCol[0],color:pillCol[1],padding:mob?"5px 10px":"6px 14px",borderRadius:30,fontSize:mob?12:13,fontWeight:700}}>
        <span style={{fontSize:mob?14:16}}>{streak>0?"🔥":"○"}</span>
        <span>{streak}</span>
        <span style={{fontWeight:400,fontSize:mob?8:10,opacity:0.8}}>{streak===1?"day":"days"}</span>
      </div>
    </div>
  );
}

/* Small drawer: only settings now. All trackers live on the dashboard. */
function SettingsPanel({open,onClose,onLogout,isDark,onToggleTheme,onManageHabits,onExport,canExport}){
  const T=useT();
  const row={display:"flex",alignItems:"center",gap:12,width:"100%",padding:"14px 24px",border:"none",cursor:"pointer",background:"transparent",color:T.tx,fontSize:14,fontWeight:600,fontFamily:F,textAlign:"left"};
  return(<>
    <div onClick={onClose} style={{position:"fixed",inset:0,background:T.over,zIndex:2000,opacity:open?1:0,pointerEvents:open?"auto":"none",transition:"opacity 0.3s ease"}}/>
    <div style={{position:"fixed",top:0,left:0,bottom:0,width:260,zIndex:2001,background:T.side,boxShadow:T.sideSh,transform:open?"translateX(0)":"translateX(-100%)",transition:"transform 0.3s ease",display:"flex",flexDirection:"column",fontFamily:F}}>
      <div style={{padding:"24px 20px 16px",borderBottom:`1px solid ${T.bd}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
        <span style={{fontSize:18,fontWeight:800,letterSpacing:"-0.02em",color:T.tx}}>Focus Maxing</span>
        <button onClick={onClose} aria-label="Close" style={{border:"none",background:"none",cursor:"pointer",fontSize:20,color:T.tx3,padding:0}}>✕</button>
      </div>
      <div style={{flex:1,padding:"12px 0"}}>
        <button style={row} onClick={()=>{onManageHabits();onClose();}}><span style={{fontSize:18}}>🔥</span>Manage habits</button>
        <button style={{...row,opacity:canExport?1:0.4}} disabled={!canExport} onClick={()=>{onExport();onClose();}}><span style={{fontSize:18}}>↓</span>Export Excel</button>
      </div>
      <div style={{padding:"16px 20px",borderTop:`1px solid ${T.bd}`,display:"flex",flexDirection:"column",gap:12}}>
        <ThemeToggle isDark={isDark} onToggle={onToggleTheme}/>
        <button onClick={onLogout} style={{width:"100%",padding:"10px 0",border:`1px solid ${T.bd2}`,background:"transparent",cursor:"pointer",fontSize:11,fontFamily:F,fontWeight:700,color:T.tx3,letterSpacing:"0.06em",textTransform:"uppercase",borderRadius:6}}>Logout</button>
      </div>
    </div>
  </>);
}

function AuthPage(){
  const T=useT();const[isLogin,setIsLogin]=useState(true);const[email,setEmail]=useState("");const[pw,setPw]=useState("");const[error,setError]=useState("");const[loading,setLoading]=useState(false);const[confirmSent,setConfirmSent]=useState(false);const[resetSent,setResetSent]=useState(false);
  const submit=async()=>{setError("");if(!email.trim()||!pw.trim()){setError("Email and password required");return;}if(pw.length<6){setError("Password must be at least 6 characters");return;}setLoading(true);try{if(isLogin){const{error:e}=await supabase.auth.signInWithPassword({email,password:pw});if(e)throw e;}else{const{error:e}=await supabase.auth.signUp({email,password:pw});if(e)throw e;setConfirmSent(true);setLoading(false);return;}}catch(e){setError(e.message||"Something went wrong");}setLoading(false);};
  const forgot=async()=>{setError("");if(!email.trim()){setError("Enter your email first");return;}setLoading(true);try{const{error:e}=await supabase.auth.resetPasswordForEmail(email);if(e)throw e;setResetSent(true);}catch(e){setError(e.message);}setLoading(false);};
  const msgScreen=(icon,title,msg,btnText,onClick)=>(<div style={{maxWidth:400,margin:"0 auto",padding:"120px 24px",minHeight:"100vh",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",fontFamily:F,background:T.bg}}><div style={{fontSize:48,marginBottom:16}}>{icon}</div><div style={{fontSize:18,fontWeight:700,marginBottom:8,textAlign:"center",color:T.tx}}>{title}</div><div style={{fontSize:13,color:T.tx2,textAlign:"center",lineHeight:1.6,marginBottom:24}}>{msg} <strong>{email}</strong>.</div><button onClick={onClick} style={{border:`2px solid ${T.bd3}`,background:T.btn,color:T.btnT,padding:"12px 32px",fontSize:13,fontFamily:F,fontWeight:700,cursor:"pointer"}}>{btnText}</button></div>);
  if(resetSent)return msgScreen("🔑","Reset link sent","We sent a password reset link to","Back to Login",()=>{setResetSent(false);setIsLogin(true);});
  if(confirmSent)return msgScreen("✉️","Check your email","We sent a confirmation link to","Back to Login",()=>{setConfirmSent(false);setIsLogin(true);});
  const iStyle={width:"100%",border:`2px solid ${T.bd3}`,padding:"14px 16px",fontSize:14,fontFamily:F,background:"transparent",outline:"none",fontWeight:600,boxSizing:"border-box",color:T.tx};
  return(<div style={{maxWidth:400,margin:"0 auto",padding:"80px 24px",minHeight:"100vh",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",fontFamily:F,background:T.bg}}><div style={{marginBottom:40,textAlign:"center"}}><div style={{fontSize:32,fontWeight:800,letterSpacing:"-0.02em",marginBottom:4,color:T.tx}}>Focus Maxing</div><div style={{fontSize:12,color:T.tx3,letterSpacing:"0.15em",fontWeight:600}}>Track your upskilling</div></div><div style={{width:"100%",maxWidth:320}}><div style={{display:"flex",marginBottom:32,borderBottom:`2px solid ${T.bd3}`}}>{["Login","Sign Up"].map((l,i)=>{const a=i===0?isLogin:!isLogin;return(<button key={l} onClick={()=>{setIsLogin(i===0);setError("");}} style={{flex:1,padding:"12px 0",border:"none",cursor:"pointer",background:a?T.btn:"transparent",color:a?T.btnT:T.tx,fontSize:12,fontWeight:700,letterSpacing:"0.08em",textTransform:"uppercase",fontFamily:F}}>{l}</button>);})}</div><input value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email" type="email" autoComplete="email" onKeyDown={e=>e.key==="Enter"&&submit()} style={{...iStyle,marginBottom:12}}/><input value={pw} onChange={e=>setPw(e.target.value)} placeholder="Password" type="password" autoComplete={isLogin?"current-password":"new-password"} onKeyDown={e=>e.key==="Enter"&&submit()} style={{...iStyle,marginBottom:8}}/>{isLogin&&(<div style={{textAlign:"right",marginBottom:4}}><button onClick={forgot} style={{border:"none",background:"none",cursor:"pointer",fontSize:11,fontFamily:F,fontWeight:600,color:T.tx3,textDecoration:"underline",padding:0}}>Forgot Password?</button></div>)}{error&&(<div style={{fontSize:12,color:RED,fontFamily:F,fontWeight:600,padding:"8px 0",textAlign:"center"}}>{error}</div>)}<button onClick={submit} disabled={loading} style={{width:"100%",padding:"14px 0",border:`2px solid ${T.bd3}`,background:T.btn,color:T.btnT,fontSize:13,fontFamily:F,fontWeight:700,cursor:loading?"default":"pointer",marginTop:16,opacity:loading?0.5:1}}>{loading?"...":isLogin?"Login":"Create Account"}</button></div><div style={{marginTop:60,fontSize:12,color:T.tx4,fontFamily:F,textAlign:"center"}}>Vibe coded by Nithin Chowdary ❤️</div></div>);
}

async function exportToExcel(sessions,reflections){const XLSX=await import("xlsx");const dm={};sessions.forEach(s=>{dm[s.date]=(dm[s.date]||0)+s.duration;});const dd=Object.entries(dm).sort((a,b)=>a[0].localeCompare(b[0])).map(([date,mins])=>({Date:date,Day:new Date(date+"T12:00:00").toLocaleDateString("en-US",{weekday:"long"}),Hours:+(mins/60).toFixed(2),Status:mins>=GOAL_MINS?"🔥":"❌",Reflection:reflections[date]?.note||""}));const wm={};Object.entries(dm).forEach(([date,mins])=>{const d=new Date(date+"T12:00:00");const m=new Date(d);m.setDate(d.getDate()-((d.getDay()+6)%7));const s=new Date(m);s.setDate(m.getDate()+6);const l=`${m.toLocaleDateString("en-US",{month:"short",day:"numeric"})} - ${s.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})}`;wm[l]=(wm[l]||0)+mins;});const wd=Object.entries(wm).map(([w,m])=>({Week:w,Hours:+(m/60).toFixed(2)}));const mm={};Object.entries(dm).forEach(([date,mins])=>{const k=date.slice(0,7);mm[k]=(mm[k]||0)+mins;});const md=Object.entries(mm).sort((a,b)=>a[0].localeCompare(b[0])).map(([k,m])=>{const[y,mo]=k.split("-");return{Month:new Date(parseInt(y),parseInt(mo)-1).toLocaleDateString("en-US",{month:"long",year:"numeric"}),Hours:+(m/60).toFixed(2)};});const tm={};const tf={};sessions.forEach(s=>{tm[s.tag]=(tm[s.tag]||0)+s.duration;if(!tf[s.tag]||s.date<tf[s.tag])tf[s.tag]=s.date;});const td=Object.entries(tm).sort((a,b)=>b[1]-a[1]).map(([t,m])=>({Topic:t,Hours:+(m/60).toFixed(2),Started:tf[t]||""}));const rd=Object.entries(reflections||{}).filter(([,r])=>r.note).sort((a,b)=>b[0].localeCompare(a[0])).map(([date,r])=>({Date:date,Day:new Date(date+"T12:00:00").toLocaleDateString("en-US",{weekday:"long"}),Hours:r.hrsOverride!=null?+r.hrsOverride.toFixed(2):+((dm[date]||0)/60).toFixed(2),Reflection:r.note}));const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(dd),"Day-wise");XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(wd),"Week-wise");XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(md),"Month-wise");XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(td),"Topic-wise");XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rd),"Reflections");XLSX.writeFile(wb,`FocusMaxing_Export_${todayStr()}.xlsx`);}

/* ───────────────── HABITS (the unlock gate) ───────────────── */
const HABIT_ICONS=["🎯","📚","💪","🏃","🧘","💧","🥗","😴","☕","🧠","✍️","🎨","🎵","💻","🌱","⚡","🔥","🌟","📖","🏋️","🚴","🧗","🏊","🧹","📝","🎧","🌞","🙏","💰","📅"];
function HabitsPage({habits,setHabits,habitLogs,setHabitLogs,locked,rest}){
  const T=useT();const w=useWindowWidth();const mob=w<480;
  const[showAdd,setShowAdd]=useState(false);
  const[nName,setNName]=useState("");const[nIcon,setNIcon]=useState("🎯");const[nStart,setNStart]=useState(todayStr());
  const[calHabit,setCalHabit]=useState("__all__");
  const[calMonth,setCalMonth]=useState(()=>{const d=nowIST();return{y:d.getFullYear(),m:d.getMonth()};});
  const addHabit=async()=>{if(!nName.trim()||!nStart)return;const sv=await insertHabit(nName.trim(),nIcon,nStart); if(sv){setHabits(p=>[...p,sv]);setShowAdd(false);setNName("");setNIcon("🎯");setNStart(todayStr());}};
  const toggleToday=async(habitId)=>{const today=todayStr();const existing=habitLogs.find(l=>l.habit_id===habitId&&l.date===today);const result=await toggleHabitLog(habitId,today,!!existing);if(existing){setHabitLogs(p=>p.filter(l=>!(l.habit_id===habitId&&l.date===today)));}else if(result){setHabitLogs(p=>[...p,result]);}};
  const getHabitStats=(habit)=>{const logs=habitLogs.filter(l=>l.habit_id===habit.id);const logDates=new Set(logs.map(l=>l.date));const today=todayStr();const start=new Date(habit.start_date+"T12:00:00");const todayDate=new Date(today+"T12:00:00");const doneToday=logDates.has(today);let streak=0;const d=new Date(todayDate);if(doneToday){streak=1;d.setDate(d.getDate()-1);}else{d.setDate(d.getDate()-1);}while(d>=start){if(logDates.has(dateToStr(d))){streak++;d.setDate(d.getDate()-1);}else break;}let best=0,cur=0;const allDates=[...logDates].sort();for(let i=0;i<allDates.length;i++){if(i===0){cur=1;}else{const prev=new Date(allDates[i-1]+"T12:00:00");const curD=new Date(allDates[i]+"T12:00:00");if((curD-prev)===86400000)cur++;else cur=1;}if(cur>best)best=cur;}return{totalDone:logs.length,streak,best,doneToday,logDates};};
  const dateHabitMap={};habitLogs.forEach(l=>{if(!dateHabitMap[l.date])dateHabitMap[l.date]=new Set();dateHabitMap[l.date].add(l.habit_id);});
  const habitsActiveOn=(dateStr)=>habits.filter(h=>h.start_date<=dateStr);
  const getAllHabitsStats=()=>{if(habits.length===0)return{streak:0,best:0,doneToday:false,completedDates:new Set()};const completed=new Set();const allDates=[...new Set(habitLogs.map(l=>l.date))].sort();allDates.forEach(d=>{const active=habitsActiveOn(d);if(active.length===0)return;const doneIds=dateHabitMap[d]||new Set();if(active.every(h=>doneIds.has(h.id)))completed.add(d);});const today=todayStr();const doneToday=completed.has(today);let streak=0;const d=new Date(today+"T12:00:00");if(doneToday){streak=1;d.setDate(d.getDate()-1);}else{d.setDate(d.getDate()-1);}const earliestStart=habits.reduce((a,h)=>h.start_date<a?h.start_date:a,habits[0].start_date);const earliestD=new Date(earliestStart+"T12:00:00");while(d>=earliestD){if(completed.has(dateToStr(d))){streak++;d.setDate(d.getDate()-1);}else break;}let best=0,cur=0;const sortedC=[...completed].sort();for(let i=0;i<sortedC.length;i++){if(i===0)cur=1;else{const prev=new Date(sortedC[i-1]+"T12:00:00");const curD=new Date(sortedC[i]+"T12:00:00");if((curD-prev)===86400000)cur++;else cur=1;}if(cur>best)best=cur;}return{streak,best,doneToday,completedDates:completed};};
  const renderCalendar=()=>{const{y,m}=calMonth;const dim=new Date(y,m+1,0).getDate();const firstDow=(new Date(y,m,1).getDay()+6)%7;const cells=[];for(let i=0;i<firstDow;i++)cells.push(null);for(let d=1;d<=dim;d++)cells.push(d);while(cells.length%7!==0)cells.push(null);const tk=todayStr();const isAll=calHabit==="__all__";const habit=isAll?null:habits.find(h=>h.id===calHabit);const allStats=isAll?getAllHabitsStats():null;const start=isAll?(habits.length>0?habits.reduce((a,h)=>h.start_date<a?h.start_date:a,habits[0].start_date):tk):habit.start_date;const logDates=isAll?allStats.completedDates:new Set(habitLogs.filter(l=>l.habit_id===habit.id).map(l=>l.date));const cellSize=mob?28:32;return(<div><div style={{display:"grid",gridTemplateColumns:"repeat(7, 1fr)",gap:3,marginBottom:3,maxWidth:cellSize*7+18,margin:"0 auto 3px"}}>{["M","T","W","T","F","S","S"].map((d,i)=>(<div key={i} style={{textAlign:"center",fontSize:9,fontWeight:700,color:T.tx3,height:18,lineHeight:"18px"}}>{d}</div>))}</div><div style={{display:"grid",gridTemplateColumns:"repeat(7, 1fr)",gap:3,maxWidth:cellSize*7+18,margin:"0 auto"}}>{cells.map((day,i)=>{if(day===null)return<div key={`e${i}`} style={{width:cellSize,height:cellSize}}/>;const k=`${y}-${String(m+1).padStart(2,"0")}-${String(day).padStart(2,"0")}`;const done=logDates.has(k);const isFuture=k>tk;const beforeStart=k<start;const isToday=k===tk;let partial=false;if(isAll&&!done&&!isFuture&&!beforeStart){const active=habitsActiveOn(k);const doneIds=dateHabitMap[k]||new Set();const doneCount=active.filter(h=>doneIds.has(h.id)).length;if(doneCount>0&&doneCount<active.length)partial=true;}let bg=T.bg3,color=T.tx3;if(beforeStart){bg="transparent";color=T.tx4;}else if(done){bg="#2A9D8F";color="#fff";}else if(isFuture){bg=T.bg3;color=T.tx4;}else if(partial){bg="#E63946";color="#fff";}else{bg=T.rR;color="#E63946";}return(<div key={i} style={{width:cellSize,height:cellSize,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:isToday?800:600,background:bg,color,borderRadius:4,border:isToday?`2px solid ${T.bd3}`:"none",boxSizing:"border-box"}}>{day}</div>);})}</div></div>);};
  const shiftMonth=(dir)=>{setCalMonth(p=>{let nm=p.m+dir,ny=p.y;if(nm<0){nm=11;ny--;}if(nm>11){nm=0;ny++;}return{y:ny,m:nm};});};
  const monthLabel=new Date(calMonth.y,calMonth.m).toLocaleDateString("en-US",{month:"long",year:"numeric"});
  const iStyle={border:`2px solid ${T.bd3}`,padding:"10px 14px",fontSize:14,fontFamily:F,background:"transparent",outline:"none",boxSizing:"border-box",color:T.tx};
  const calStats=(()=>{if(calHabit==="__all__"){const s=getAllHabitsStats();return{fireDays:s.completedDates.size,streak:s.streak,best:s.best};}const h=habits.find(hh=>hh.id===calHabit);if(!h)return{fireDays:0,streak:0,best:0};const s=getHabitStats(h);return{fireDays:s.totalDone,streak:s.streak,best:s.best};})();

  // lock counters
  const todayK=todayStr();
  const doneIdsToday=new Set(habitLogs.filter(l=>l.date===todayK).map(l=>l.habit_id));
  const totalHabits=habits.length;
  const doneHabits=habits.filter(h=>doneIdsToday.has(h.id)).length;

  return(<div style={{fontFamily:F}}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:20,gap:10,flexWrap:"wrap"}}><div style={{fontSize:11,textTransform:"uppercase",letterSpacing:"0.15em",color:T.tx3,fontWeight:600}}>🔥 Habit Streaks</div><button onClick={()=>setShowAdd(!showAdd)} style={{padding:"10px 18px",border:`2px solid ${T.bd3}`,background:showAdd?"transparent":T.btn,color:showAdd?T.tx:T.btnT,fontSize:12,fontFamily:F,fontWeight:700,cursor:"pointer"}}>{showAdd?"✕":"+ New Habit"}</button></div>

    {rest&&(<div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:16,padding:"8px 12px",border:`1.5px solid ${rest.today?REST:T.bd2}`,borderRadius:10}}>
      <span style={{fontSize:12,fontWeight:700,color:T.tx3}}>🛌 Rest days · <b style={{color:rest.left>0?T.tx:RED}}>{rest.left}</b>/{rest.max} left this month</span>
      <button onClick={rest.onToggle} disabled={!rest.today&&rest.left<=0} style={{border:`1.5px solid ${rest.today?REST:T.bd3}`,background:rest.today?REST:"transparent",color:rest.today?"#fff":T.tx,borderRadius:20,padding:"5px 12px",fontSize:11,fontWeight:800,fontFamily:F,cursor:(!rest.today&&rest.left<=0)?"default":"pointer",opacity:(!rest.today&&rest.left<=0)?0.4:1}}>{rest.today?"Resting today ✓":"Rest today"}</button>
    </div>)}

    {locked && totalHabits>0 && (
      <div style={{background:T.rR,border:`2px solid ${T.rRB}`,borderRadius:12,padding:mob?"12px":"14px 18px",marginBottom:20,fontFamily:F}}>
        <div style={{height:6,background:T.bd2,borderRadius:3,overflow:"hidden"}}>
          <div style={{height:"100%",width:`${Math.round(doneHabits/totalHabits*100)}%`,background:"#2A9D8F",borderRadius:3,transition:"width 0.4s ease"}}/>
        </div>
        <div style={{fontSize:11,fontWeight:800,color:"#2A9D8F",marginTop:6,letterSpacing:"0.04em"}}>
          {doneHabits}/{totalHabits} done
        </div>
      </div>
    )}

    {showAdd&&(<div style={{background:T.bg2,borderRadius:10,padding:mob?16:20,marginBottom:24,border:`1px solid ${T.bd}`}}><div style={{fontSize:11,textTransform:"uppercase",letterSpacing:"0.12em",color:T.tx3,fontWeight:600,marginBottom:14}}>Create New Habit</div><div style={{display:"flex",gap:10,alignItems:"center",marginBottom:12,flexWrap:"wrap"}}><div style={{width:56,height:56,border:`2px solid ${T.bd3}`,borderRadius:8,display:"flex",alignItems:"center",justifyContent:"center",fontSize:28,flexShrink:0}}>{nIcon}</div><input value={nName} onChange={e=>setNName(e.target.value)} placeholder="Habit name" style={{...iStyle,flex:1,minWidth:180}}/></div><div style={{fontSize:10,color:T.tx3,fontWeight:600,marginBottom:6,textTransform:"uppercase",letterSpacing:"0.1em"}}>Icon</div><div style={{display:"grid",gridTemplateColumns:mob?"repeat(8, 1fr)":"repeat(15, 1fr)",gap:4,marginBottom:14}}>{HABIT_ICONS.map(ic=>(<button key={ic} onClick={()=>setNIcon(ic)} style={{aspectRatio:"1",border:`2px solid ${nIcon===ic?T.bd3:T.bd}`,background:nIcon===ic?T.bg3:"transparent",cursor:"pointer",fontSize:18,borderRadius:6,display:"flex",alignItems:"center",justifyContent:"center",padding:0}}>{ic}</button>))}</div><div style={{display:"flex",flexDirection:"column",gap:4,marginBottom:14}}><label style={{fontSize:10,color:T.tx3,fontWeight:600,textTransform:"uppercase",letterSpacing:"0.1em"}}>Start Date</label><input value={nStart} onChange={e=>setNStart(e.target.value)} type="date" style={iStyle}/></div><button onClick={addHabit} style={{padding:"10px 28px",border:`2px solid ${T.bd3}`,background:T.btn,color:T.btnT,fontSize:12,fontFamily:F,fontWeight:700,cursor:"pointer",letterSpacing:"0.06em",textTransform:"uppercase"}}>Create Habit</button></div>)}{habits.length===0&&!showAdd&&(<div style={{textAlign:"center",padding:"60px 20px",color:T.tx4,fontSize:14}}><div style={{fontSize:48,marginBottom:16}}>🔥</div><div style={{fontWeight:700,color:T.tx3,marginBottom:8}}>No habits yet</div></div>)}{habits.length>0&&(<div style={{background:T.bg2,borderRadius:10,border:`1px solid ${T.bd}`,overflow:"hidden",marginBottom:24}}>{habits.map((habit,idx)=>{const s=getHabitStats(habit);return(<div key={habit.id} style={{display:"flex",alignItems:"center",gap:mob?8:12,padding:mob?"10px 12px":"12px 16px",borderBottom:idx<habits.length-1?`1px solid ${T.bd}`:"none"}}><div style={{fontSize:22,flexShrink:0,width:28,textAlign:"center"}}>{habit.icon}</div><div style={{flex:1,minWidth:0}}><div style={{fontSize:mob?13:14,fontWeight:700,color:T.tx,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{habit.name}</div><div style={{fontSize:10,color:T.tx3,fontWeight:600,marginTop:1}}>{s.totalDone} days logged · best {s.best}</div></div><div style={{display:"flex",alignItems:"center",gap:2,flexShrink:0,minWidth:mob?38:44}}><span style={{fontSize:mob?13:15}}>{s.streak>0?"🔥":""}</span><span style={{fontSize:mob?14:16,fontWeight:800,color:s.streak>0?"#E63946":T.tx4}}>{s.streak}</span></div><button onClick={()=>toggleToday(habit.id)} style={{width:28,height:28,border:s.doneToday?"none":`2px solid ${T.bd2}`,background:s.doneToday?"#2A9D8F":"transparent",borderRadius:6,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontSize:16,fontWeight:800,flexShrink:0,padding:0}}>{s.doneToday&&"✓"}</button></div>);})}</div>)}{habits.length>0&&(<div style={{background:T.bg2,borderRadius:10,padding:mob?14:20,border:`1px solid ${T.bd}`}}><div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14,flexWrap:"wrap",gap:8}}><select value={calHabit} onChange={e=>setCalHabit(e.target.value)} style={{border:`2px solid ${T.bd3}`,padding:"6px 10px",fontSize:12,fontFamily:F,fontWeight:700,background:T.sel,color:T.tx,outline:"none",cursor:"pointer",borderRadius:4,maxWidth:mob?160:240}}><option value="__all__">All Habits</option>{habits.map(h=>(<option key={h.id} value={h.id}>{h.icon} {h.name}</option>))}</select><div style={{display:"flex",alignItems:"center",gap:10}}><button onClick={()=>shiftMonth(-1)} style={{border:"none",background:"none",fontSize:16,cursor:"pointer",color:T.tx}}>←</button><span style={{fontSize:12,fontWeight:700,color:T.tx,minWidth:120,textAlign:"center"}}>{monthLabel}</span><button onClick={()=>shiftMonth(1)} style={{border:"none",background:"none",fontSize:16,cursor:"pointer",color:T.tx}}>→</button></div></div><div style={{display:"flex",gap:16,marginBottom:14,fontSize:11,fontWeight:700,flexWrap:"wrap"}}><span style={{color:"#2A9D8F"}}>🔥 {calStats.fireDays} days</span><span style={{color:"#E63946"}}>⚡ {calStats.streak} streak</span><span style={{color:"#457B9D"}}>🏆 {calStats.best} best</span></div>{renderCalendar()}<div style={{display:"flex",gap:12,marginTop:12,fontSize:10,color:T.tx3,flexWrap:"wrap"}}><span style={{display:"flex",alignItems:"center",gap:4}}><span style={{width:10,height:10,background:"#2A9D8F",borderRadius:2,display:"inline-block"}}/> Done</span><span style={{display:"flex",alignItems:"center",gap:4}}><span style={{width:10,height:10,background:T.rR,borderRadius:2,display:"inline-block"}}/> Missed</span></div></div>)}</div>);
}

/* ───────────────── DAY SCREEN (simplest: focus · sleep · gym · note) ───────────────── */
function DayScreen({date,isRest,goalsEl,onGo,sessions,setSessions,habits,habitLogs,sleepLogs,setSleepLogs,reflections,setReflections}){
  const T=useT();const w=useWindowWidth();const mob=w<480;
  const today=todayStr();
  const shift=(n)=>{const d=new Date(date+"T12:00:00");d.setDate(d.getDate()+n);return dateToStr(d);};
  const inp={border:"none",borderBottom:`1.5px solid ${T.bd2}`,background:"transparent",color:T.tx,fontFamily:F,fontSize:15,padding:"7px 0",outline:"none",boxSizing:"border-box",minWidth:0};
  const btn={padding:"8px 18px",border:`2px solid ${T.bd3}`,background:T.btn,color:T.btnT,fontFamily:F,fontSize:12,fontWeight:700,cursor:"pointer",borderRadius:6,flexShrink:0};
  const secT={fontSize:11,textTransform:"uppercase",letterSpacing:"0.15em",color:T.tx3,fontWeight:700};
  const sec=(title,right,children)=>(
    <div style={{marginTop:26,paddingTop:16,borderTop:`1px solid ${T.bd}`}}>
      <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",gap:10,marginBottom:12}}>
        <span style={secT}>{title}</span>{right}
      </div>
      {children}
    </div>
  );

  /* focus: add hours, entries add up */
  const daySessions=sessions.filter(s=>s.date===date);
  const total=daySessions.reduce((a,s)=>a+s.duration,0);
  const met=total>=GOAL_MINS;
  const[hrs,setHrs]=useState("");
  const addSession=async()=>{const h=parseFloat(hrs);if(isNaN(h)||h<=0)return;const sv=await insertSession({tag:"Focus",duration:Math.round(h*60),date,ts:Date.now()});if(sv){setSessions(p=>[...p,sv]);setHrs("");}};
  const delSession=async(id)=>{await deleteSession(id);setSessions(p=>p.filter(s=>s.id!==id));};

  /* sleep: start + end */
  const sl=sleepLogs.find(l=>l.date===date);
  const[bed,setBed]=useState((sl?.sleep_start||"23:00").slice(0,5));
  const[wake,setWake]=useState((sl?.wake_up||"06:30").slice(0,5));
  const sleepMins=calcSleepMins(bed,wake);
  const sleepSaved=!!sl&&sl.total_mins===sleepMins;
  const saveSleep=async()=>{const sv=await upsertSleepLog(date,bed,wake,sleepMins);if(sv)setSleepLogs(p=>[sv,...p.filter(l=>l.date!==date)]);};

  /* habits are tracked outside; read-only here */
  const active=habits.filter(h=>h.start_date<=date);
  const doneSet=new Set(habitLogs.filter(l=>l.date===date).map(l=>l.habit_id));
  const doneCount=active.filter(h=>doneSet.has(h.id)).length;
  const habitsAll=active.length===0||doneCount===active.length;
  const green=isRest||(met&&habitsAll);

  /* reflection */
  const refl=reflections[date]||{};
  const[note,setNote]=useState(refl.note||"");
  const saveNote=()=>{const h=refl.hrsOverride??null;setReflections(p=>({...p,[date]:{note,hrsOverride:h}}));upsertReflection(date,note,h);};

  const title=new Date(date+"T12:00:00").toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long"});
  const arrow={border:"none",background:"none",cursor:"pointer",color:T.tx,fontSize:26,padding:"0 6px",lineHeight:1,fontFamily:F};

  return(<div style={{fontFamily:F}}>
    <div style={{display:"flex",alignItems:"center",gap:6,marginTop:20}}>
      <button style={arrow} aria-label="Previous day" onClick={()=>onGo(shift(-1))}>‹</button>
      <h1 style={{fontSize:mob?22:26,fontWeight:800,margin:0,letterSpacing:"-0.01em",color:T.tx,flex:1}}>{title}</h1>
      <button style={arrow} aria-label="Next day" onClick={()=>onGo(shift(1))}>›</button>
    </div>
    <p style={{margin:"4px 0 0 6px",fontSize:14,color:T.tx3}}>
      Habits <b style={{color:habitsAll?GREEN:T.tx}}>{doneCount}/{active.length}</b> · {isRest?<b style={{color:REST}}>rest day · streak safe</b>:green?<b style={{color:GREEN}}>streak day ✓</b>:"streak needs habits done + 3h focus"}
    </p>

    <div style={{marginTop:14}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",fontSize:12,fontWeight:800,marginBottom:5}}>
        <span style={{color:T.tx3}}>Focus</span>
        <span style={{color:met?GREEN:total>=AMBER_MINS?AMBER:total>0?RED:T.tx}}>{Math.min(100,Math.round(total/GOAL_MINS*100))}% <span style={{color:T.tx3,fontWeight:600}}>· {r1(total/60)} / {r1(GOAL_MINS/60)}h</span></span>
      </div>
      <div style={{height:6,background:T.bd2,borderRadius:3,overflow:"hidden"}}><div style={{height:"100%",width:`${Math.min(100,total/GOAL_MINS*100)}%`,background:met?GREEN:total>=AMBER_MINS?AMBER:RED,borderRadius:3,transition:"width .4s ease"}}/></div>
    </div>

    {goalsEl}

    {sec("⚡ Focus",<span style={{fontSize:14,fontWeight:800,color:met?GREEN:T.tx}}>{r1(total/60)}h</span>,<>
      {daySessions.map(s=>(<div key={s.id} style={{display:"flex",alignItems:"center",gap:10,padding:"6px 0",borderBottom:`1px solid ${T.bd}`}}>
        <span style={{flex:1,fontSize:14,fontWeight:600,color:T.tx}}>{formatHM(s.duration)}</span>
        <button onClick={()=>delSession(s.id)} aria-label="Remove" style={{border:"none",background:"none",cursor:"pointer",color:T.tx4,fontSize:14,padding:"0 4px"}}>✕</button>
      </div>))}
      <div style={{display:"flex",gap:10,alignItems:"flex-end",marginTop:12}}>
        <input value={hrs} onChange={e=>setHrs(e.target.value)} placeholder="hours, e.g. 1.5" type="number" step="0.25" inputMode="decimal" style={{...inp,flex:1}} onKeyDown={e=>e.key==="Enter"&&addSession()}/>
        <button onClick={addSession} style={btn}>+ Add</button>
      </div>
    </>)}

    {sec("🌙 Sleep",<span style={{fontSize:14,fontWeight:800,color:T.tx}}>{r1(sleepMins/60)}h</span>,
      <div style={{display:"flex",gap:14,alignItems:"flex-end",flexWrap:"wrap"}}>
        <label style={{display:"flex",flexDirection:"column",gap:4,fontSize:10,color:T.tx3,fontWeight:700}}>START<input type="time" value={bed} onChange={e=>setBed(e.target.value)} style={{...inp,fontSize:18,fontWeight:700}}/></label>
        <label style={{display:"flex",flexDirection:"column",gap:4,fontSize:10,color:T.tx3,fontWeight:700}}>END<input type="time" value={wake} onChange={e=>setWake(e.target.value)} style={{...inp,fontSize:18,fontWeight:700}}/></label>
        <button onClick={saveSleep} disabled={sleepSaved} style={{...btn,opacity:sleepSaved?0.4:1}}>{sleepSaved?"Saved ✓":"Save"}</button>
      </div>
    )}

    {sec("💭 Reflection",null,
      <textarea value={note} onChange={e=>setNote(e.target.value)} onBlur={saveNote} placeholder="How was your day?" style={{...inp,width:"100%",minHeight:80,resize:"vertical",border:`1.5px solid ${T.bd2}`,borderRadius:8,padding:10,lineHeight:1.5}}/>
    )}
  </div>);
}

/* ───────────────── DASHBOARD ───────────────── */
function Dashboard({restSet,sessions,setSessions,habits,habitLogs,sleepLogs,setSleepLogs,spending,setSpending,reflections,setReflections,goalMap,setGoalMap,periodNotes,setPeriodNotes}){
  const T=useT();const w=useWindowWidth();const mob=w<480;
  const today=todayStr();
  /* opens on the current month */
  const[nav,setNav]=useState(()=>{const n=nowIST();return{level:"weeks",y:n.getFullYear(),m:n.getMonth(),q:Math.floor(n.getMonth()/3),w:Math.floor((n.getDate()-1)/7),date:todayStr()};});
  const tapRef=useRef(null);
  const[spendOpen,setSpendOpen]=useState(false);
  const[spLbl,setSpLbl]=useState("");const[spAmt,setSpAmt]=useState("");
  const lvl=nav.level;
  const go=(level,patch)=>{setNav(n=>({...n,level,...(patch||{})}));window.scrollTo(0,0);};
  const goDate=(date)=>{const[y,mo,d]=date.split("-").map(Number);const m=mo-1;setNav({level:"day",y,m,q:Math.floor(m/3),w:Math.floor((d-1)/7),date});window.scrollTo(0,0);};

  /* lookups */
  const info=buildDayInfo(sessions,habits,habitLogs,restSet);
  /* gym comes from the habit whose name has "gym" (or "workout") in it */
  const gymHabit=habits.find(h=>/gym|workout/i.test(h.name));
  const gymSet=new Set(gymHabit?habitLogs.filter(l=>l.habit_id===gymHabit.id).map(l=>l.date):[]);
  const df=dayFrac();
  const sleepMap={};sleepLogs.forEach(l=>{sleepMap[l.date]=l.total_mins||0;});

  /* focus / gym / streak / sleep for any date range */
  const rangeInfo=([a,b])=>{
    let mins=0,days=0,expected=0,gym=0,sSum=0,sN=0,best=0,run=0;
    eachDate(a,b,(date)=>{
      if(date>=APP_START&&date<=today&&!restSet.has(date)){days++;expected+=date<today?GOAL_MINS:GOAL_MINS*df;}
      mins+=info.focus[date]||0;
      if(gymSet.has(date))gym++;
      if(sleepMap[date]>0){sSum+=sleepMap[date];sN++;}
      if(date<=today&&info.isGreen(date)){run++;if(run>best)best=run;}else run=0;
    });
    return{mins,days,expected,gym,sleep:sN?sSum/sN/60:0,streak:best};
  };
  const yR=(y)=>[isoDate(y,0,1),isoDate(y,11,31)];
  const qR=(y,q)=>[isoDate(y,q*3,1),isoDate(y,q*3+2,daysIn(y,q*3+2))];
  const mR=(y,m)=>[isoDate(y,m,1),isoDate(y,m,daysIn(y,m))];
  const weekCount=(y,m)=>Math.ceil(daysIn(y,m)/7);
  const wNums=(y,m,wk)=>[wk*7+1,Math.min(wk*7+7,daysIn(y,m))];
  const wR=(y,m,wk)=>{const[a,b]=wNums(y,m,wk);return[isoDate(y,m,a),isoDate(y,m,b)];};
  const wLabel=(y,m,wk)=>{const[a,b]=wNums(y,m,wk);return a===b?`${a}`:`${a}–${b}`;};
  const phase=([a,b])=>b<today?"past":a>today?"future":"now";
  /* how much of the period is over: 0 → 1 (half the year gone = half ring) */
  const elapsed=([a,b])=>{if(b<today)return 1;if(a>today)return 0;return(daysBetween(a,today)+dayFrac())/(daysBetween(a,b)+1);};
  /* pace colour: green on/above pace · amber 80-100% · red below · null = future */
  const paceOf=(range)=>{
    if(phase(range)==="future")return{ph:"future",c:null};
    const s=rangeInfo(range);
    if(s.expected<=0)return{ph:phase(range),c:"n"};
    const ratio=s.mins/s.expected;
    return{ph:phase(range),c:ratio>=1?"g":ratio>=0.8?"a":"r"};
  };
  const colOf=(c)=>c==="g"?GREEN:c==="a"?AMBER:c==="r"?RED:null;
  const ringEl=(frac)=>{const C=2*Math.PI*47;return(
    <svg viewBox="0 0 100 100" aria-hidden="true" style={{position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none",transform:"rotate(-90deg)"}}>
      <circle cx="50" cy="50" r="47" fill="none" stroke={T.bd} strokeWidth="3"/>
      {frac>0&&<circle cx="50" cy="50" r="47" fill="none" stroke={T.tx} strokeWidth="3" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C*(1-Math.min(1,frac))}/>}
    </svg>);};
  /* focus completion bar: hours so far vs 3h x every day in the period */
  const focusBar=(range)=>{
    const[a,b]=range;const s=rangeInfo(range);
    const start=a<APP_START?APP_START:a;
    let days=0;if(b>=start)eachDate(start,b,(d)=>{if(!restSet.has(d))days++;});
    const target=GOAL_MINS*days;
    const pct=target>0?Math.min(100,Math.round(s.mins/target*100)):0;
    const pc=colOf(paceOf(range).c);
    return(<div style={{marginTop:14}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",fontSize:12,fontWeight:800,marginBottom:5}}>
        <span style={{color:T.tx3}}>Focus</span>
        <span style={{color:pc||T.tx}}>{pct}% <span style={{color:T.tx3,fontWeight:600}}>· {r1(s.mins/60)} / {r1(target/60)}h</span></span>
      </div>
      <div style={{height:6,background:T.bd2,borderRadius:3,overflow:"hidden"}}><div style={{height:"100%",width:`${pct}%`,background:pc||T.bd2,borderRadius:3,transition:"width .4s ease"}}/></div>
    </div>);};

  /* goals (3 round bullets) + notes */
  const blank=()=>[{t:"",d:false},{t:"",d:false},{t:"",d:false}];
  const setGoal=(key,i,item,persist)=>{setGoalMap(p=>{const cur=p[key]?[...p[key]]:blank();cur[i]=item;return{...p,[key]:cur};});if(persist)upsertBulletGoal(key,i,item.t,item.d);};
  const saveGoal=(key,i)=>{const x=(goalMap[key]||[])[i];if(x)upsertBulletGoal(key,i,x.t,x.d);};
  const goalsBlock=(key)=>{const g=goalMap[key]||blank();return(
    <ul style={{listStyle:"none",margin:"18px 0 0",padding:0,display:"grid",gap:4}}>
      {g.map((x,i)=>(<li key={i} style={{display:"flex",alignItems:"center",gap:12}}>
        <button aria-label={`Mark goal ${i+1} done`} onClick={()=>setGoal(key,i,{...x,d:!x.d},true)} style={{width:18,height:18,borderRadius:"50%",flex:"none",padding:0,cursor:"pointer",border:`1.5px solid ${x.d?T.tx:T.tx3}`,background:x.d?T.tx:"transparent"}}/>
        <input value={x.t} onChange={e=>setGoal(key,i,{...x,t:e.target.value},false)} onBlur={()=>saveGoal(key,i)} placeholder={`Goal ${i+1}`} aria-label={`Goal ${i+1}`} style={{flex:1,minWidth:0,border:"none",borderBottom:"1px solid transparent",background:"none",outline:"none",fontFamily:F,fontSize:15,fontWeight:600,color:x.d?T.tx3:T.tx,textDecoration:x.d?"line-through":"none",padding:"6px 0"}}/>
      </li>))}
    </ul>);};
  const goalsDone=(key)=>{const g=goalMap[key];return!!g&&g.length===3&&g.every(x=>x.d&&x.t.trim()!=="");};
  /* small weekly line: hours per day still needed to hit the week */
  const needLine=(range)=>{
    const[a,b]=range;if(b<today)return null;
    const from=a>today?a:today;let left=0,target=0;
    eachDate(a,b,(d)=>{if(restSet.has(d))return;if(d>=APP_START)target+=GOAL_MINS;if(d>=from)left++;});
    if(left===0)return null;
    const rem=Math.max(0,target-rangeInfo(range).mins);
    if(rem<=0)return(<div style={{marginTop:6,fontSize:11,color:GREEN,fontWeight:700}}>Week target reached ✓</div>);
    const per=rem/left;const col=per<=GOAL_MINS?GREEN:per<=GOAL_MINS*1.34?AMBER:RED;
    return(<div style={{marginTop:6,fontSize:11,color:T.tx3}}>Need <b style={{color:col}}>{r1(per/60)}h/day</b> for {left} more day{left>1?"s":""}</div>);
  };
  const noteBlock=(key,label,ph)=>(
    <div style={{marginTop:28}}>
      <div style={{fontSize:11,textTransform:"uppercase",letterSpacing:"0.15em",color:T.tx3,fontWeight:700,marginBottom:8}}>{label}</div>
      <textarea value={periodNotes[key]||""} onChange={e=>setPeriodNotes(p=>({...p,[key]:e.target.value}))} onBlur={()=>upsertPeriodNote(key,periodNotes[key]||"")} placeholder={ph} style={{width:"100%",minHeight:80,resize:"vertical",border:`1.5px solid ${T.bd2}`,borderRadius:8,padding:10,background:"transparent",color:T.tx,fontFamily:F,fontSize:14,lineHeight:1.5,outline:"none",boxSizing:"border-box"}}/>
    </div>);

  /* averages: focus · gym · streak · sleep (sits above the notes) */
  const statsBlock=(range)=>{const s=rangeInfo(range);const fc=colOf(paceOf(range).c)||T.tx;
    const cells=[
      ["Focus",s.mins>0?`${r1(s.mins/60)}h`:"–",fc],
      ["Gym",s.gym>0?`${s.gym} days`:"–",T.tx],
      ["Streak",s.streak>0?`${s.streak} days`:"–",T.tx],
      ["Avg sleep",s.sleep>0?`${r1(s.sleep)}h`:"–",T.tx],
    ];
    return(<div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8,marginTop:24}}>
      {cells.map(([l,v,c])=>(<div key={l} style={{padding:"10px 8px",borderRadius:10,background:T.bg2,textAlign:"center",minWidth:0}}>
        <div style={{fontSize:11,color:T.tx3,fontWeight:700}}>{l}</div>
        <div style={{fontSize:mob?14:16,fontWeight:800,color:c,marginTop:2,whiteSpace:"nowrap"}}>{v}</div>
      </div>))}
    </div>);};

  /* single tap = it.onClick · double tap = it.onDouble (only if given) */
  const tap=(it)=>()=>{
    if(!it.onDouble){it.onClick();return;}
    if(tapRef.current){clearTimeout(tapRef.current);tapRef.current=null;it.onDouble();}
    else{tapRef.current=setTimeout(()=>{tapRef.current=null;it.onClick();},260);}
  };
  /* one-line row of bubbles. green / amber / red by pace · focus target met = green + ✓ · future = white */
  const bubbleRow=(items)=>{
    const n=items.length;
    const fs=n>=5?{l:11,n:16}:n===4?{l:12,n:20}:n===3?{l:13,n:24}:{l:15,n:46};
    const maxW=n>=5?110:n===4?150:n===3?170:220;
    return(<div style={{display:"flex",flexWrap:"nowrap",gap:8,justifyContent:"center",padding:"28px 0 4px"}}>
      {items.map(it=>{
        const s=rangeInfo(it.range);const pc=paceOf(it.range);const future=pc.ph==="future";
        const done=pc.c==="g"&&s.mins>0;
        const fill=colOf(pc.c);
        const bg=future?"transparent":fill||T.bgH;
        const fg=future?T.tx4:fill?(fill===AMBER?AMBER_TX:"#fff"):T.tx3;
        const look=future?{border:`1.5px dashed ${T.bd2}`,opacity:0.6}:{border:"none"};
        const hrs=future?"–":s.mins>0?r1(s.mins/60):s.days>0?"0":"–";
        return(<div key={it.label} style={{position:"relative",flex:"0 0 auto",width:`calc((100% - ${8*(n-1)}px)/${n})`,maxWidth:maxW,aspectRatio:"1 / 1",minWidth:0}}>
          <button className="fm-bub" onClick={tap(it)} aria-label={`${it.label}${future?" upcoming":""}${done?" target met":""}`} style={{...look,background:bg,color:fg,position:"absolute",inset:"5%",borderRadius:"50%",fontFamily:F,cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:2,padding:0,minWidth:0,boxSizing:"border-box"}}>
            {done?(<>
              <span style={{fontSize:fs.l,fontWeight:700,opacity:0.85}}>{it.label}</span>
              <span style={{fontSize:fs.n+6,fontWeight:800,lineHeight:1}}>✓</span>
              <span style={{fontSize:fs.l,fontWeight:700,opacity:0.9,minHeight:fs.l}}>{s.mins>0?`${r1(s.mins/60)}h`:""}</span>
            </>):(<>
              <span style={{fontSize:fs.l,fontWeight:700,opacity:0.85}}>{it.label}</span>
              <span style={{fontSize:fs.n,fontWeight:800,lineHeight:1.1}}>{hrs}</span>
            </>)}
          </button>
          {ringEl(elapsed(it.range))}
        </div>);})}
    </div>);};

  const title=(t)=>(<h1 style={{fontSize:28,fontWeight:800,margin:"24px 0 0",letterSpacing:"-0.01em",color:T.tx}}>{t}</h1>);
  const arrow={border:"none",background:"none",cursor:"pointer",color:T.tx,fontSize:26,padding:"0 6px",lineHeight:1,fontFamily:F};

  /* monthly spending (optional, collapsed) */
  const spendingBlock=(y,m)=>{
    const pre=`${y}-${pad(m+1)}`;
    const rows=spending.filter(e=>e.date.startsWith(pre)).sort((a,b)=>b.date.localeCompare(a.date));
    const sum=rows.reduce((a,e)=>a+Number(e.amount),0);
    const spDate=pre===today.slice(0,7)?today:isoDate(y,m,1);
    const add=async()=>{const a=parseFloat(spAmt);if(isNaN(a)||a<=0||!spLbl.trim())return;const sv=await insertSpending(spDate,a,spLbl.trim(),"need");if(sv){setSpending(p=>[sv,...p]);setSpLbl("");setSpAmt("");}};
    const del=async(id)=>{await deleteSpendingDB(id);setSpending(p=>p.filter(e=>e.id!==id));};
    const inp={border:"none",borderBottom:`1.5px solid ${T.bd2}`,background:"transparent",color:T.tx,fontFamily:F,fontSize:14,padding:"7px 0",outline:"none",minWidth:0,boxSizing:"border-box"};
    return(<div style={{marginTop:24}}>
      <button onClick={()=>setSpendOpen(o=>!o)} style={{display:"flex",width:"100%",alignItems:"center",justifyContent:"space-between",border:`1.5px solid ${T.bd2}`,background:"transparent",borderRadius:10,padding:"12px 14px",cursor:"pointer",fontFamily:F,color:T.tx}}>
        <span style={{fontSize:13,fontWeight:700}}>Spending <span style={{color:T.tx3,fontWeight:600}}>(optional)</span></span>
        <span style={{fontSize:14,fontWeight:800}}>{sum>0?`₹${Math.round(sum).toLocaleString("en-IN")} `:""}<span style={{color:T.tx3}}>{spendOpen?"▴":"▾"}</span></span>
      </button>
      {spendOpen&&(<div style={{padding:"10px 4px 0"}}>
        {rows.map(e=>(<div key={e.id} style={{display:"flex",alignItems:"center",gap:10,padding:"6px 0",borderBottom:`1px solid ${T.bd}`}}>
          <span style={{fontSize:12,color:T.tx3,width:44}}>{new Date(e.date+"T12:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"short"})}</span>
          <span style={{flex:1,fontSize:14,fontWeight:600,color:T.tx,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{e.label}</span>
          <span style={{fontSize:14,fontWeight:700,color:T.tx}}>₹{Number(e.amount).toLocaleString("en-IN",{maximumFractionDigits:0})}</span>
          <button onClick={()=>del(e.id)} aria-label="Remove" style={{border:"none",background:"none",cursor:"pointer",color:T.tx4,fontSize:14,padding:"0 4px"}}>✕</button>
        </div>))}
        <div style={{display:"flex",gap:8,alignItems:"flex-end",marginTop:12}}>
          <input value={spLbl} onChange={e=>setSpLbl(e.target.value)} placeholder="What for?" style={{...inp,flex:1}} onKeyDown={e=>e.key==="Enter"&&add()}/>
          <input value={spAmt} onChange={e=>setSpAmt(e.target.value)} placeholder="₹" type="number" inputMode="decimal" style={{...inp,width:80,textAlign:"right"}} onKeyDown={e=>e.key==="Enter"&&add()}/>
          <button onClick={add} style={{padding:"8px 16px",border:`2px solid ${T.bd3}`,background:T.btn,color:T.btnT,fontFamily:F,fontSize:12,fontWeight:700,cursor:"pointer",borderRadius:6}}>+</button>
        </div>
      </div>)}
    </div>);};

  /* breadcrumbs */
  const order=["root","quarters","months","weeks","days","day"];const idx=order.indexOf(lvl);
  const y=nav.y,m=nav.m,wk=nav.w,q=nav.q;
  const crumbs=[{l:String(y),to:()=>go("root")}];
  if(lvl==="heat")crumbs.push({l:"Year map",to:()=>{}});
  if(idx>=1)crumbs.push({l:"Quarters",to:()=>go("quarters")});
  if(idx>=2)crumbs.push({l:`Q${q+1}`,to:()=>go("months")});
  if(idx>=3)crumbs.push({l:MONTHS[m],to:()=>go("weeks")});
  if(idx>=4)crumbs.push({l:`W${wk+1}`,to:()=>go("days")});
  if(idx>=5)crumbs.push({l:new Date(nav.date+"T12:00:00").toLocaleDateString("en-GB",{weekday:"short",day:"numeric"}),to:()=>{}});

  return(<div style={{fontFamily:F,color:T.tx}}>
    <style>{`
      @keyframes fmPop{from{transform:scale(.7);opacity:0}to{transform:scale(1);opacity:1}}
      .fm-bub,.fm-day{animation:fmPop .25s ease-out;transition:transform .15s}
      .fm-bub:hover:not(:disabled){transform:scale(1.05)}
      .fm-day:hover:not(:disabled){transform:scale(1.08)}
      @media (prefers-reduced-motion:reduce){.fm-bub,.fm-day{animation:none;transition:none}}
    `}</style>

    <nav aria-label="Breadcrumb" style={{display:"flex",alignItems:"center",flexWrap:"wrap",gap:2,fontSize:13,color:T.tx3}}>
      {crumbs.map((c,i)=>(<span key={i} style={{display:"inline-flex",alignItems:"center",gap:2}}>
        {i>0&&<span style={{color:T.tx4}}>/</span>}
        {i===crumbs.length-1?<span style={{color:T.tx,fontWeight:700,padding:"2px 4px"}}>{c.l}</span>:<button onClick={c.to} style={{border:"none",background:"none",cursor:"pointer",color:T.tx3,fontFamily:F,fontSize:13,fontWeight:600,padding:"2px 4px"}}>{c.l}</button>}
      </span>))}
      <button onClick={()=>goDate(today)} style={{marginLeft:"auto",border:`1.5px solid ${T.bd2}`,background:"none",borderRadius:20,cursor:"pointer",color:T.tx,fontFamily:F,fontSize:12,fontWeight:700,padding:"4px 12px"}}>Today</button>
    </nav>

    {lvl==="root"&&(<>
      <div style={{display:"flex",alignItems:"center",gap:8,marginTop:24}}>
        <button style={arrow} aria-label="Previous year" onClick={()=>go("root",{y:y-1})}>‹</button>
        <h1 style={{fontSize:28,fontWeight:800,margin:0,color:T.tx}}>{y}</h1>
        <button style={arrow} aria-label="Next year" onClick={()=>go("root",{y:y+1})}>›</button>
      </div>
      {focusBar(yR(y))}{goalsBlock(`y${y}`)}
      {bubbleRow([{label:String(y),range:yR(y),goalKey:`y${y}`,onClick:()=>go("quarters"),onDouble:()=>go("heat")}])}
      <p style={{textAlign:"center",fontSize:11,color:T.tx3,margin:"6px 0 0"}}>Tap for quarters · double-tap for the year map</p>
      {statsBlock(yR(y))}
    </>)}

    {lvl==="heat"&&(()=>{
      let g=0,am=0,rd=0,rs=0;
      const col=(date)=>{
        if(date>today||date<APP_START)return T.bgH;
        if(restSet.has(date)){rs++;return REST;}
        const mins=info.focus[date]||0;
        if(mins>=GOAL_MINS){g++;return GREEN;}
        if(mins>=AMBER_MINS){am++;return AMBER;}
        if(date===today)return T.bgH;
        rd++;return RED;
      };
      const cells=[];
      MONTHS.forEach((mn,mi)=>{
        cells.push(<span key={`l${mi}`} style={{fontSize:10,color:T.tx3,fontWeight:700}}>{mn.slice(0,3)}</span>);
        for(let d=1;d<=31;d++){
          if(d>daysIn(y,mi)){cells.push(<span key={`${mi}-${d}`}/>);continue;}
          const date=isoDate(y,mi,d);
          cells.push(<button key={`${mi}-${d}`} onClick={()=>goDate(date)} aria-label={date} style={{aspectRatio:"1 / 1",width:"100%",padding:0,border:"none",borderRadius:2,background:col(date),outline:date===today?`2px solid ${T.tx}`:"none",outlineOffset:1,cursor:"pointer",opacity:date>today?0.5:1}}/>);
        }
      });
      const dot=(c,t)=>(<span key={t} style={{display:"inline-flex",alignItems:"center",gap:5}}><i style={{width:9,height:9,borderRadius:2,background:c,display:"inline-block"}}/>{t}</span>);
      return(<>
        {title(`${y} map`)}
        <p style={{margin:"2px 0 0",fontSize:13,color:T.tx3}}>Every day, by focus. Tap a square to open that day.</p>
        <div style={{display:"grid",gridTemplateColumns:"30px repeat(31,1fr)",gap:2,marginTop:20,alignItems:"center"}}>{cells}</div>
        <div style={{display:"flex",flexWrap:"wrap",gap:"6px 16px",marginTop:18,fontSize:12,color:T.tx3,fontWeight:700}}>
          {dot(GREEN,`${g} · 3h+`)}{dot(AMBER,`${am} · 1.5–3h`)}{dot(RED,`${rd} · under 1.5h`)}{dot(REST,`${rs} · rest`)}
        </div>
      </>);
    })()}

    {lvl==="quarters"&&(<>
      {title(String(y))}{focusBar(yR(y))}{goalsBlock(`y${y}`)}
      {bubbleRow([0,1,2,3].map(i=>({label:`Q${i+1}`,range:qR(y,i),goalKey:`q${y}-${i+1}`,onClick:()=>go("months",{q:i})})))}
      {statsBlock(yR(y))}
    </>)}

    {lvl==="months"&&(<>
      {title(`Q${q+1}`)}{focusBar(qR(y,q))}{goalsBlock(`q${y}-${q+1}`)}
      {bubbleRow([0,1,2].map(i=>{const mm=q*3+i;return{label:MONTHS[mm],range:mR(y,mm),goalKey:`m${y}-${pad(mm+1)}`,onClick:()=>go("weeks",{m:mm})};}))}
      {statsBlock(qR(y,q))}
    </>)}

    {lvl==="weeks"&&(<>
      {title(MONTHS[m])}{focusBar(mR(y,m))}{goalsBlock(`m${y}-${pad(m+1)}`)}
      {bubbleRow([...Array(weekCount(y,m)).keys()].map(i=>({label:`W${i+1}`,range:wR(y,m,i),goalKey:`w${y}-${pad(m+1)}-${i+1}`,onClick:()=>go("days",{w:i})})))}
      {statsBlock(mR(y,m))}
      {spendingBlock(y,m)}
      {noteBlock(`mn${y}-${pad(m+1)}`,"Monthly note","How did the month go?")}
    </>)}

    {lvl==="days"&&(()=>{const[a,b]=wNums(y,m,wk);const list=[];for(let d=a;d<=b;d++)list.push(d);return(<>
      {title(`${wLabel(y,m,wk)} ${MONTHS[m]}`)}{focusBar(wR(y,m,wk))}{needLine(wR(y,m,wk))}{goalsBlock(`w${y}-${pad(m+1)}-${wk+1}`)}
      <div style={{display:"flex",flexWrap:"nowrap",gap:6,justifyContent:"center",padding:"28px 0 4px"}}>
        {list.map(d=>{
          const date=isoDate(y,m,d);const future=date>today;const isNow=date===today;
          const mins=info.focus[date]||0;
          let bg=T.bgH,fg=T.tx3;
          const isRestD=restSet.has(date);const gDone=!future&&!isRestD&&date>=APP_START&&mins>=GOAL_MINS;
          if(!future&&date>=APP_START){
            if(isRestD){bg=REST;fg="#fff";}
            else if(mins>=GOAL_MINS){bg=GREEN;fg="#fff";}
            else if(mins>=AMBER_MINS){bg=AMBER;fg=AMBER_TX;}
            else if(!isNow){bg=RED;fg="#fff";}
          }
          const wd=new Date(y,m,d).toLocaleDateString("en-GB",{weekday:"short"});
          const ringFrac=future?0:isNow?dayFrac():1;
          return(<div key={d} style={{display:"flex",flexDirection:"column",alignItems:"center",gap:3,width:"calc((100% - 36px)/7)",maxWidth:64,flex:"0 0 auto"}}>
            <div style={{position:"relative",width:"100%",aspectRatio:"1 / 1"}}>
              <button className="fm-day" onClick={()=>goDate(date)} aria-label={date} style={{position:"absolute",inset:"9%",borderRadius:"50%",border:future?`1.5px dashed ${T.bd2}`:"none",opacity:future?0.5:1,background:future?"transparent":bg,color:future?T.tx4:fg,fontFamily:F,cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",lineHeight:1.1,padding:0,minWidth:0}}>
                {gDone?(<>
                  <span style={{fontSize:mob?8:9,opacity:0.85}}>{d}</span>
                  <span style={{fontSize:mob?16:20,fontWeight:800,lineHeight:1}}>✓</span>
                </>):(<>
                  <span style={{fontSize:mob?13:17,fontWeight:800}}>{d}</span>
                  <span style={{fontSize:mob?8:10,opacity:0.9,minHeight:10}}>{mins>0&&!future?`${r1(mins/60)}h`:isRestD&&!future?"rest":""}</span>
                </>)}
              </button>
              {ringEl(ringFrac)}
            </div>
            <span style={{fontSize:11,color:T.tx3}}>{wd}</span>
          </div>);})}
      </div>
      {statsBlock(wR(y,m,wk))}
      {noteBlock(`wn${y}-${pad(m+1)}-${wk+1}`,"Weekly note","How did the week go?")}
    </>);})()}

    {lvl==="day"&&(<DayScreen key={nav.date} date={nav.date} isRest={restSet.has(nav.date)} onGo={goDate} goalsEl={goalsBlock(`d${nav.date}`)}
      sessions={sessions} setSessions={setSessions} habits={habits} habitLogs={habitLogs}
      sleepLogs={sleepLogs} setSleepLogs={setSleepLogs}
      reflections={reflections} setReflections={setReflections}/>)}
  </div>);
}

/* ───────────────── APP ───────────────── */
export default function App(){
  const[isDark,setIsDark]=useState(()=>localStorage.getItem("fm_theme")==="dark");
  const T=isDark?D:L;
  const toggleTheme=()=>{setIsDark(p=>{const n=!p;localStorage.setItem("fm_theme",n?"dark":"light");return n;});};

  const[user,setUser]=useState(null);const[authLoading,setAuthLoading]=useState(true);
  const[menuOpen,setMenuOpen]=useState(false);
  const[manageHabits,setManageHabits]=useState(false);

  const[sessions,setSessions]=useState([]);
  const[habits,setHabits]=useState([]);
  const[habitLogs,setHabitLogs]=useState([]);
  const[sleepLogs,setSleepLogs]=useState([]);
  const[spending,setSpending]=useState([]);
  const[reflections,setReflections]=useState({});
  const[goalMap,setGoalMap]=useState({});
  const[periodNotes,setPeriodNotes]=useState({});
  const[dataReady,setDataReady]=useState(false);

  useEffect(()=>{
    supabase.auth.getSession().then(({data:{session}})=>{setUser(session?.user||null);setAuthLoading(false);});
    const{data:sub}=supabase.auth.onAuthStateChange((_e,session)=>{setUser(session?.user||null);});
    return()=>sub.subscription.unsubscribe();
  },[]);

  useEffect(()=>{
    if(!user)return;
    (async()=>{
      const[s,h,hl,sl,sp,rf,bg,pn]=await Promise.all([loadSessions(),loadHabits(),loadHabitLogs(),loadSleepLogs(),loadSpending(),loadReflections(),loadBulletGoals(),loadPeriodNotes()]);
      setSessions(s);setHabits(h);setHabitLogs(hl);setSleepLogs(sl);setSpending(sp);setReflections(rf);setGoalMap(bg);setPeriodNotes(pn);setDataReady(true);
    })();
  },[user]);

  /* unlock rule: every habit done today */
  const today=todayStr();
  /* rest days live in period_notes as key "rest<date>" = "1" (max 3 per month) */
  const restSet=new Set(Object.keys(periodNotes).filter(k=>k.startsWith("rest")&&periodNotes[k]==="1").map(k=>k.slice(4)));
  const restUsed=[...restSet].filter(d=>d.startsWith(today.slice(0,7))).length;
  const restLeft=Math.max(0,REST_MAX-restUsed);
  const restToday=restSet.has(today);
  const toggleRest=()=>{if(!restToday&&restLeft<=0)return;const k=`rest${today}`;const v=restToday?"":"1";setPeriodNotes(p=>({...p,[k]:v}));upsertPeriodNote(k,v);};
  const restProps={left:restLeft,max:REST_MAX,today:restToday,onToggle:toggleRest};
  const habitsOk=restToday||(habits.length>0&&habits.every(h=>habitLogs.some(l=>l.habit_id===h.id&&l.date===today)));
  const locked=!habitsOk;

  const dayInfo=buildDayInfo(sessions,habits,habitLogs,restSet);
  const streak=(()=>{
    let s=0;const d=new Date(todayStr()+"T12:00:00");
    while(true){const k=dateToStr(d);if(dayInfo.isGreen(k)){s++;d.setDate(d.getDate()-1);}else if(k===todayStr()){d.setDate(d.getDate()-1);}else break;}
    return s;
  })();

  const streakState=streak>0?(dayInfo.isGreen(todayStr())?"green":"amber"):(sessions.length>0?"red":"none");

  useEffect(()=>{if(locked){setMenuOpen(false);setManageHabits(false);}},[locked]);

  const prevLocked=useRef(locked);
  useEffect(()=>{if(dataReady&&prevLocked.current&&!locked&&habits.length>0)playBell();prevLocked.current=locked;},[locked,habits.length,dataReady]);

  const handleLogout=async()=>{await supabase.auth.signOut();setUser(null);setDataReady(false);};

  if(authLoading)return(<div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:F,background:T.bg,color:T.tx}}>Loading...</div>);
  if(!user)return(<ThemeContext.Provider value={T}><AuthPage/></ThemeContext.Provider>);

  return(
    <ThemeContext.Provider value={T}>
      <div style={{minHeight:"100vh",background:T.bg,color:T.tx,paddingTop:56,paddingBottom:40,fontFamily:F}}>
        <TopNavBar sessions={sessions} streak={streak} streakState={streakState} restSet={restSet} onMenuClick={()=>{if(!locked)setMenuOpen(true);}} locked={locked}/>
        {!locked&&(<SettingsPanel open={menuOpen} onClose={()=>setMenuOpen(false)} onLogout={handleLogout} isDark={isDark} onToggleTheme={toggleTheme} onManageHabits={()=>setManageHabits(true)} onExport={()=>exportToExcel(sessions,reflections)} canExport={sessions.length>0}/>)}
        <div style={{maxWidth:760,margin:"0 auto",padding:"20px 16px"}}>
          {locked&&(<HabitsPage habits={habits} setHabits={setHabits} habitLogs={habitLogs} setHabitLogs={setHabitLogs} locked={true} rest={restProps}/>)}
          {!locked&&manageHabits&&(<>
            <button onClick={()=>setManageHabits(false)} style={{border:"none",background:"none",cursor:"pointer",color:T.tx3,fontFamily:F,fontSize:13,fontWeight:700,padding:"0 0 14px"}}>← Back to dashboard</button>
            <HabitsPage habits={habits} setHabits={setHabits} habitLogs={habitLogs} setHabitLogs={setHabitLogs} locked={false} rest={restProps}/>
          </>)}
          {!locked&&!manageHabits&&(<Dashboard restSet={restSet}
            sessions={sessions} setSessions={setSessions} habits={habits} habitLogs={habitLogs} setHabitLogs={setHabitLogs}
            sleepLogs={sleepLogs} setSleepLogs={setSleepLogs}
            spending={spending} setSpending={setSpending} reflections={reflections} setReflections={setReflections}
            goalMap={goalMap} setGoalMap={setGoalMap} periodNotes={periodNotes} setPeriodNotes={setPeriodNotes}/>)}
        </div>
      </div>
    </ThemeContext.Provider>
  );
}