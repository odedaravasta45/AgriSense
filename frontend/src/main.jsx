import React, {useEffect, useMemo, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {motion, AnimatePresence} from 'framer-motion';
import {Upload, FileText, Leaf, Sparkles, CheckCircle2, AlertTriangle, ArrowRight, ShieldCheck, FlaskConical, Bug, CalendarDays, Clock3, Sprout, RefreshCw, X, ChevronDown} from 'lucide-react';
import './styles.css';

const API = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';
const FIELDS=[
  ['N','Nitrogen','kg/ha'],['P','Phosphorus','kg/ha'],['K','Potassium','kg/ha'],
  ['temperature','Temperature','°C'],['humidity','Humidity','%'],['ph','Soil pH','pH'],['rainfall','Rainfall','mm']
];

const emptyValues={N:null,P:null,K:null,temperature:null,humidity:null,ph:null,rainfall:null};

function App(){
  const [loading,setLoading]=useState(true), [file,setFile]=useState(null), [drag,setDrag]=useState(false);
  const [values,setValues]=useState(emptyValues), [source,setSource]=useState({}), [message,setMessage]=useState('');
  const [missing,setMissing]=useState([]), [prediction,setPrediction]=useState(null), [busy,setBusy]=useState(false), [error,setError]=useState('');

  useEffect(()=>{const t=setTimeout(()=>setLoading(false),1900);return()=>clearTimeout(t)},[]);

  const detected=useMemo(()=>FIELDS.filter(([k])=>values[k]!==null && values[k]!==undefined).length,[values]);
  const ready=FIELDS.every(([k])=>values[k]!==null && values[k]!==undefined && values[k]!=='' && Number.isFinite(Number(values[k])));

  async function analyze(f){
    if(!f)return;
    setFile(f);setPrediction(null);setError('');setBusy(true);setMessage('Reading your soil report…');
    const fd=new FormData();fd.append('file',f);
    try{
      const r=await fetch(`${API}/api/analyze-report`,{method:'POST',body:fd});
      const data=await r.json(); if(!r.ok) throw new Error(data.detail||'Could not analyze report');
      setValues({...emptyValues,...data.values});setSource(data.sources||{});setMissing(data.missing||[]);
      setMessage(data.text_found?'Report analyzed successfully.':'No selectable text found. Enter the missing values below.');
    }catch(e){setError(e.message);setMessage('');}
    finally{setBusy(false)}
  }
  function onDrop(e){e.preventDefault();setDrag(false);const f=e.dataTransfer.files?.[0];if(f)analyze(f)}
  async function predict(){
    setError('');setBusy(true);
    try{
      const r=await fetch(`${API}/api/predict`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});
      const data=await r.json();if(!r.ok)throw new Error(data.detail||'Prediction failed');setPrediction(data);
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  function reset(){setFile(null);setValues(emptyValues);setSource({});setMissing([]);setPrediction(null);setMessage('');setError('')}

  return <>
    <AnimatePresence>{loading&&<motion.div className="splash" initial={{opacity:1}} exit={{opacity:0}} transition={{duration:.7}}><motion.div className="splash-card" initial={{y:18,scale:.96,opacity:0}} animate={{y:0,scale:1,opacity:1}} transition={{duration:.7}}><div className="logo-orb"><Leaf size={38}/></div><div className="kicker">SMART AGRICULTURE</div><h1>AgriSense</h1><p>Turn your soil report into a crop plan.</p><div className="loader"><span/></div></motion.div></motion.div>}</AnimatePresence>

    <header className="topbar"><div className="brand"><div className="brand-icon"><Leaf size={19}/></div><div><b>AgriSense</b><span>Soil Intelligence</span></div></div><div className="top-status"><span className="status-dot"/> ML Crop Advisor <span className="sep">•</span> Report-first workflow</div></header>

    <main className="page">
      <motion.section className="hero" initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} transition={{duration:.65}}>
        <div className="hero-copy"><div className="kicker green">AI-ASSISTED CROP INTELLIGENCE</div><h2>From <span>soil report</span> to a complete crop plan.</h2><p>Upload a laboratory or soil report. AgriSense extracts the values your model needs and asks you only for information that is missing.</p><div className="hero-pills"><span><FileText size={14}/> PDF extraction</span><span><Sparkles size={14}/> ML prediction</span><span><ShieldCheck size={14}/> Crop-care guidance</span></div></div><div className="hero-visual"><div className="orbit orbit1"/><div className="orbit orbit2"/><div className="plant"><Sprout size={66}/></div><div className="floating-chip chip1">N • P • K</div><div className="floating-chip chip2">pH • Rain</div></div>
      </motion.section>

      <div className="stepper"><Step n="01" label="Upload report" active/><i/><Step n="02" label="Verify values" active={detected>0}/><i/><Step n="03" label="Predict crop" active={ready}/><i/><Step n="04" label="Crop plan" active={!!prediction}/></div>

      <section className="section-block"><SectionTitle icon={<FileText size={18}/>} title="Upload your soil report" subtitle="PDF • laboratory or farm soil report"/>
        <div className={`upload ${drag?'dragging':''}`} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={onDrop}>
          <div className="upload-icon"><Upload size={23}/></div><div><h3>{file?file.name:'Drop your report here'}</h3><p>{file?`${(file.size/1024/1024).toFixed(2)} MB • ready for analysis`:'Drag & drop a PDF, or choose a file from your computer'}</p></div>
          <label className="browse">{busy?'Analyzing…':'Browse files'}<input type="file" accept="application/pdf,.pdf" onChange={e=>e.target.files?.[0]&&analyze(e.target.files[0])}/></label>
        </div>
        {message&&<div className="notice success"><CheckCircle2 size={17}/><span>{message}<small>{detected}/7 model values detected</small></span></div>}
        {error&&<div className="notice error"><AlertTriangle size={17}/><span>{error}</span><button onClick={()=>setError('')}><X size={15}/></button></div>}
      </section>

      <section className="section-block"><SectionTitle icon={<FlaskConical size={18}/>} title="Verify extracted values" subtitle="Detected values are pre-filled. Complete only the missing fields."/>
        <div className="values-grid">{FIELDS.map(([key,label,unit])=><ValueCard key={key} field={key} label={label} unit={unit} value={values[key]} source={source[key]} setValue={v=>setValues(s=>({...s,[key]:v}))}/>)}</div>
        {missing.length>0&&<div className="missing"><AlertTriangle size={17}/><div><b>Information still needed</b><span>{missing.map(x=>x.label).join(' • ')}</span></div></div>}
        <div className="action-row"><button className="ghost" onClick={reset}><RefreshCw size={16}/> Reset</button><button className="primary" disabled={!ready||busy} onClick={predict}>{busy?<><RefreshCw className="spin" size={17}/> Processing…</>:<>Generate crop recommendation <ArrowRight size={17}/></>}</button></div>
      </section>

      <AnimatePresence>{prediction&&<motion.section className="results" initial={{opacity:0,y:24}} animate={{opacity:1,y:0}} transition={{duration:.65}}>
        <div className="result-head"><div><div className="kicker green">YOUR CROP INTELLIGENCE REPORT</div><h2>Recommended crop</h2><p>Prediction generated from the seven model inputs.</p></div><div className="confidence">MODEL OUTPUT <b>{prediction.crop}</b></div></div>
        <div className="crop-banner"><div className="crop-symbol"><Leaf size={34}/></div><div><span>BEST MATCH</span><h1>{prediction.crop}</h1><p>{prediction.summary}</p></div></div>
        <div className="overview-grid"><Info icon={<Clock3/>} title="Crop duration" text={prediction.info.duration}/><Info icon={<CalendarDays/>} title="Growing season" text={prediction.info.season}/><Info icon={<Sprout/>} title="Harvest timing" text={prediction.info.harvest}/></div>
        <div className="detail-grid"><Detail title="Crop lifecycle" icon={<Sprout/>} items={prediction.info.lifecycle}/><Detail title="Disease watchlist" icon={<Bug/>} items={prediction.info.diseases}/><Detail title="Fertilizer options" icon={<FlaskConical/>} items={prediction.info.fertilizers}/><Detail title="Pest & disease management" icon={<ShieldCheck/>} items={prediction.info.pesticides}/></div>
        <div className="safety"><ShieldCheck size={19}/><div><b>Use responsibly</b><p>Pesticide recommendations are guidance categories, not a prescription. Confirm the disease, use only products registered for the crop in your location, follow the label, PPE and pre-harvest interval, and consult a qualified local agriculture professional before application.</p></div></div>
        <div className="input-summary"><div className="subhead"><b>Model input summary</b><span>Values sent to Random Forest</span></div><div className="metric-grid">{FIELDS.map(([k,l,u])=><div className="metric" key={k}><span>{l}</span><b>{values[k]}</b><small>{u}</small></div>)}</div></div>
      </motion.section>}</AnimatePresence>

      <footer>AgriSense • Soil report intelligence • Crop recommendation • Crop lifecycle & care guidance</footer>
    </main>
  </>
}

function Step({n,label,active}){return <div className={active?'step active':'step'}><span>{n}</span><b>{label}</b></div>}
function SectionTitle({icon,title,subtitle}){return <div className="section-title"><div className="section-icon">{icon}</div><div><h3>{title}</h3><p>{subtitle}</p></div></div>}
function ValueCard({field,label,unit,value,source,setValue}){return <div className="value-card"><div className="value-label"><span>{label}</span><small>{unit}</small></div><div className="input-wrap"><input type="number" step="any" value={value??''} placeholder="Waiting for report…" onChange={e=>setValue(e.target.value===''?null:Number(e.target.value))}/>{value!==null&&<CheckCircle2 size={16}/>}</div><div className={value!==null?'source detected':'source'}>{value!==null?(source||'Detected / verified'):'Missing — enter manually'}</div></div>}
function Info({icon,title,text}){return <div className="info"><div className="mini-icon">{icon}</div><div><b>{title}</b><p>{text}</p></div></div>}
function Detail({title,icon,items}){return <div className="detail"><div className="detail-title"><div className="mini-icon">{icon}</div><h3>{title}</h3></div><ul>{items.map((x,i)=><li key={i}>{x}</li>)}</ul></div>}

createRoot(document.getElementById('root')).render(<App/>);
