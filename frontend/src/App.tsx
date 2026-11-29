import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ReactFlow, Background, Controls, MiniMap, addEdge, useEdgesState, useNodesState,
  Handle, Position, type Connection, type Edge, type Node, type NodeProps
} from "@xyflow/react";
import {
  Activity, AlertTriangle, BarChart3, Boxes, ChevronRight, CircleHelp,
  Download, FileText, Gauge, GitBranch, History, LayoutDashboard, Menu, Play,
  Plus, RefreshCw, Save, Settings, ShieldCheck, Upload, X, Zap, FileSpreadsheet,
  CheckCircle2, FileUp, Cpu, Thermometer, Vibrate, RotateCcw, LogIn, UserPlus,
  LockKeyhole, Eye, EyeOff, Users, UserRound, LogOut, Shield, ServerCog, ActivitySquare, type LucideIcon
} from "lucide-react";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api").replace(/\/$/, "");

type Service = {
  name: string; type: string; criticality: "Low"|"Medium"|"High";
  instances: number; redundancy: boolean; timeout: number; retry: number;
  health: "Healthy"|"Degraded"|"Failed"; risk: "Low"|"Medium"|"High";
};

type FVNode = Node<Service>;

const initialServices: Record<string, Service> = {
  lb: {name:"Load Balancer",type:"Load Balancer",criticality:"High",instances:2,redundancy:true,timeout:3,retry:2,health:"Healthy",risk:"Medium"},
  gateway: {name:"API Gateway",type:"API Gateway",criticality:"High",instances:2,redundancy:true,timeout:10,retry:2,health:"Healthy",risk:"Medium"},
  auth: {name:"Authentication Service",type:"Authentication Service",criticality:"High",instances:2,redundancy:true,timeout:5,retry:2,health:"Healthy",risk:"Low"},
  user: {name:"User Service",type:"Microservice",criticality:"Medium",instances:2,redundancy:true,timeout:5,retry:3,health:"Healthy",risk:"Low"},
  order: {name:"Order Service",type:"Microservice",criticality:"High",instances:2,redundancy:true,timeout:5,retry:3,health:"Healthy",risk:"Medium"},
  payment: {name:"Payment Service",type:"Microservice",criticality:"High",instances:2,redundancy:true,timeout:5,retry:3,health:"Healthy",risk:"High"},
  inventory: {name:"Inventory Service",type:"Microservice",criticality:"Medium",instances:2,redundancy:true,timeout:5,retry:3,health:"Healthy",risk:"Low"},
  notification: {name:"Notification Service",type:"Microservice",criticality:"Low",instances:1,redundancy:false,timeout:8,retry:2,health:"Healthy",risk:"Low"},
  cache: {name:"Cache",type:"Cache",criticality:"Medium",instances:2,redundancy:true,timeout:2,retry:2,health:"Healthy",risk:"Low"},
  queue: {name:"Message Queue",type:"Message Queue",criticality:"Medium",instances:2,redundancy:true,timeout:5,retry:3,health:"Healthy",risk:"Low"},
  db: {name:"Database",type:"Database",criticality:"High",instances:2,redundancy:true,timeout:10,retry:2,health:"Healthy",risk:"Medium"},
  monitor: {name:"Monitoring Service",type:"Monitoring Service",criticality:"Medium",instances:2,redundancy:true,timeout:8,retry:2,health:"Healthy",risk:"Low"}
};

const initialNodes: FVNode[] = [
  {id:"lb",position:{x:420,y:20},data:initialServices.lb,type:"service"},
  {id:"gateway",position:{x:420,y:120},data:initialServices.gateway,type:"service"},
  {id:"auth",position:{x:60,y:250},data:initialServices.auth,type:"service"},
  {id:"user",position:{x:290,y:250},data:initialServices.user,type:"service"},
  {id:"order",position:{x:540,y:250},data:initialServices.order,type:"service"},
  {id:"payment",position:{x:760,y:390},data:initialServices.payment,type:"service"},
  {id:"inventory",position:{x:300,y:420},data:initialServices.inventory,type:"service"},
  {id:"notification",position:{x:60,y:430},data:initialServices.notification,type:"service"},
  {id:"cache",position:{x:540,y:430},data:initialServices.cache,type:"service"},
  {id:"queue",position:{x:300,y:580},data:initialServices.queue,type:"service"},
  {id:"db",position:{x:540,y:620},data:initialServices.db,type:"service"},
  {id:"monitor",position:{x:800,y:600},data:initialServices.monitor,type:"service"}
];

const initialEdges: Edge[] = [
  {id:"e1",source:"lb",target:"gateway",animated:true},
  {id:"e2",source:"gateway",target:"user",animated:true},
  {id:"e3",source:"gateway",target:"order",animated:true},
  {id:"e4",source:"gateway",target:"auth",animated:true},
  {id:"e5",source:"gateway",target:"cache",animated:true},
  {id:"e6",source:"auth",target:"user",animated:true},
  {id:"e7",source:"auth",target:"order",animated:true},
  {id:"e8",source:"user",target:"db",animated:true},
  {id:"e9",source:"user",target:"cache",animated:true},
  {id:"e10",source:"order",target:"payment",animated:true},
  {id:"e11",source:"order",target:"inventory",animated:true},
  {id:"e12",source:"order",target:"notification",animated:true},
  {id:"e13",source:"order",target:"queue",animated:true},
  {id:"e14",source:"payment",target:"db",animated:true},
  {id:"e15",source:"payment",target:"queue",animated:true},
  {id:"e16",source:"inventory",target:"db",animated:true},
  {id:"e17",source:"inventory",target:"cache",animated:true},
  {id:"e18",source:"notification",target:"queue",animated:true},
  {id:"e19",source:"queue",target:"db",animated:true},
  {id:"e20",source:"monitor",target:"gateway",animated:true},
  {id:"e21",source:"monitor",target:"db",animated:true}
];

const componentTypes = ["API Gateway","Microservice","Database","Cache","Message Queue","Authentication Service","External API","Load Balancer"];

type SensorRow = {
  timestamp: string;
  temperature: number;
  vibration: number;
  current: number;
  pressure: number;
  rpm: number;
};

type FaultResult = {
  label: string;
  faultCount: number;
  severity: "Normal"|"Low"|"Medium"|"High"|"Critical";
  confidence: number;
  reason: string;
  action: string;
  datasetMode?: "sensor_analysis"|"profile_only";
  datasetSummary?: {filename?:string;rowCount:number;columnCount:number;columns:string[];numericColumns:Record<string,{numeric_count:number;min:number;mean:number;max:number}>};
};

const SAMPLE_DATASETS: Record<string, {name:string, description:string, csv:string}> = {
  normal: {
    name: "normal_operation.csv",
    description: "Healthy machine baseline",
    csv: `timestamp,temperature,vibration,current,pressure,rpm
2026-08-25 09:00,48,1.2,8.1,5.0,1480
2026-08-25 09:01,49,1.3,8.0,5.1,1490
2026-08-25 09:02,48,1.1,8.2,5.0,1485
2026-08-25 09:03,50,1.4,8.1,5.2,1492
2026-08-25 09:04,49,1.2,8.0,5.1,1488`
  },
  bearing: {
    name: "bearing_fault.csv",
    description: "High vibration pattern",
    csv: `timestamp,temperature,vibration,current,pressure,rpm
2026-08-25 09:00,56,7.8,8.8,5.0,1480
2026-08-25 09:01,58,8.4,9.0,5.0,1475
2026-08-25 09:02,59,9.1,9.2,4.9,1470
2026-08-25 09:03,61,10.2,9.4,4.8,1465
2026-08-25 09:04,62,11.0,9.6,4.8,1460`
  },
  overheating: {
    name: "overheating.csv",
    description: "Rising temperature pattern",
    csv: `timestamp,temperature,vibration,current,pressure,rpm
2026-08-25 09:00,72,2.0,9.1,5.0,1475
2026-08-25 09:01,78,2.1,9.2,5.0,1470
2026-08-25 09:02,84,2.2,9.4,4.9,1465
2026-08-25 09:03,91,2.4,9.5,4.9,1460
2026-08-25 09:04,96,2.6,9.7,4.8,1455`
  },
  electrical: {
    name: "electrical_fault.csv",
    description: "Abnormal motor current",
    csv: `timestamp,temperature,vibration,current,pressure,rpm
2026-08-25 09:00,55,2.0,16.2,5.0,1490
2026-08-25 09:01,56,2.1,17.1,5.0,1485
2026-08-25 09:02,57,2.2,18.0,4.9,1480
2026-08-25 09:03,58,2.1,19.2,4.9,1475
2026-08-25 09:04,59,2.3,20.0,4.8,1470`
  }
};

function parseCsvLine(line:string, delimiter=","): string[] {
  const cells:string[]=[]; let current=""; let quoted=false;
  for(let i=0;i<line.length;i++){
    const ch=line[i];
    if(ch==='"'){
      if(quoted && line[i+1]==='"'){ current+='"'; i++; }
      else quoted=!quoted;
    } else if(ch===delimiter && !quoted){ cells.push(current.trim()); current=""; }
    else current+=ch;
  }
  cells.push(current.trim());
  return cells;
}

function normalizeSensorHeader(value:string):string {
  const key=value.trim().toLowerCase().replace(/^\uFEFF/,'').replace(/[°]/g,'deg').replace(/[\/\-]/g,'_').replace(/\s+/g,'_').replace(/[()]/g,'_').replace(/_+/g,'_').replace(/^_|_$/g,'');
  const compact=key.replace(/_/g,'');
  if(["temp","tempc","tempdegc","temperaturec","temperaturedegc","temperaturecelsius","motortemperature","bearingtemperature","thermal","temperaturevalue","tempvalue"].includes(compact) || ["temperaturedeg","temperature","motortemp","bearingtemp"].some(p=>compact.startsWith(p))) return "temperature";
  if(["vib","vibrms","vibrationvalue","accelerationrms","bearingvibration"].includes(compact) || ["vibration","vibr","bearingvib"].some(p=>compact.startsWith(p))) return "vibration";
  if(["current","currenta","currentamp","currentamps","motorcurrent","currentvalue","amps","amperage","motoramps"].includes(compact) || ["current","motorcurrent","amperage"].some(p=>compact.startsWith(p))) return "current";
  if(["pressure","pressurebar","pressurebarg","pressurekpa"].includes(compact) || compact.startsWith("pressure")) return "pressure";
  if(["rpm","speed","motorrpm","motorspeed","motorspeedrpm","rotationalspeed","rotationalspeedrpm"].includes(compact) || compact.endsWith("rpm")) return "rpm";
  if(["time","date","datetime","timestamp","datetimestamp"].includes(compact)) return "timestamp";
  return key;
}
function parseSensorCsv(text:string): SensorRow[] {
  const clean=text.replace(/^\uFEFF/,"").trim();
  const lines=clean.split(/\r?\n/).filter(line=>line.trim().length>0);
  if(lines.length<2) throw new Error("The dataset needs a header and at least one data row.");
  const headerLine=lines[0];
  const delimiter=[",",";","\t","|"].find(d=>headerLine.includes(d)) || ",";
  const headers=parseCsvLine(headerLine,delimiter).map(normalizeSensorHeader);
  const required=["temperature","vibration","current"];
  const missing=required.filter(h=>!headers.includes(h));
  if(missing.length) throw new Error(`Missing required sensor columns: ${missing.join(", ")}. Pressure and RPM are optional; extra columns are allowed.`);
  const timestampIndex=headers.indexOf("timestamp");
  const columnIndex=(h:string)=>headers.indexOf(h);
  const missingTokens=new Set(["","na","n/a","nan","null","none","missing","--","-"]);
  const numeric=(value:string,name:string,rowNumber:number):number|null=>{
    let normalized=String(value??"").trim();
    if(missingTokens.has(normalized.toLowerCase())) return null;
    normalized=(delimiter!=="," && normalized.includes(",") && !normalized.includes(".")) ? normalized.replace(",",".") : normalized.replace(/,/g,"");
    const number=Number(normalized);
    if(!Number.isFinite(number)) return null;
    return number;
  };
  const staged=lines.slice(1).map((line,idx)=>{
    const rowNumber=idx+2; const cells=parseCsvLine(line,delimiter);
    if(cells.every(cell=>!cell.trim())) return null;
    const get=(h:string)=>{const ix=columnIndex(h); return ix<0?"":(cells[ix]??"");};
    return {timestamp:timestampIndex>=0?(cells[timestampIndex]||`row-${rowNumber}`):`row-${rowNumber}`,
      temperature:numeric(get("temperature"),"temperature",rowNumber),
      vibration:numeric(get("vibration"),"vibration",rowNumber),
      current:numeric(get("current"),"current",rowNumber),
      pressure:headers.includes("pressure")?numeric(get("pressure"),"pressure",rowNumber):0,
      rpm:headers.includes("rpm")?numeric(get("rpm"),"rpm",rowNumber):0};
  }).filter((row):row is NonNullable<typeof row>=>row!==null);
  if(!staged.length) throw new Error("The dataset needs at least one non-empty data row.");
  const median=(values:number[])=>{const sorted=[...values].sort((a,b)=>a-b);const m=Math.floor(sorted.length/2);return sorted.length%2?sorted[m]:(sorted[m-1]+sorted[m])/2;};
  for(const key of ["temperature","vibration","current","pressure","rpm"] as const){
    const present=staged.map(r=>r[key]).filter((v):v is number=>v!==null);
    if(!present.length && required.includes(key)) throw new Error(`Required sensor column '${key}' has no numeric values.`);
    const fill=present.length?median(present):0;
    for(const row of staged) if(row[key]===null) row[key]=fill;
  }
  return staged.map(row=>({timestamp:row.timestamp,temperature:row.temperature as number,vibration:row.vibration as number,current:row.current as number,pressure:row.pressure as number,rpm:row.rpm as number}));
}

function validateAndNormalizeArchitecture(input:unknown): {nodes:FVNode[];edges:Edge[]} {
  if(!input || typeof input!=="object") throw new Error("Architecture JSON must be an object.");
  const raw=input as any;
  const rawNodes=Array.isArray(raw.nodes) ? raw.nodes : Array.isArray(raw.services) ? raw.services : Array.isArray(raw.components) ? raw.components : null;
  const rawEdges=Array.isArray(raw.edges) ? raw.edges : Array.isArray(raw.dependencies) ? raw.dependencies : null;
  if(!rawNodes || !rawEdges) throw new Error("Architecture JSON must contain nodes and edges (or services and dependencies).");
  if(rawNodes.length===0) throw new Error("Architecture must contain at least one component.");
  const ids=new Set<string>();
  const nodes:FVNode[]=rawNodes.map((n:any,index:number)=>{
    const id=String(n?.id ?? n?.key ?? `component-${index+1}`).trim();
    if(!id) throw new Error(`Component ${index+1} has no valid id.`);
    if(ids.has(id)) throw new Error(`Duplicate component id: ${id}.`);
    ids.add(id);
    const d=n?.data && typeof n.data==="object" ? n.data : n;
    const type=String(d?.type ?? d?.kind ?? "Microservice");
    const health=(d?.health==="Failed"||d?.health==="Degraded") ? d.health : "Healthy";
    const risk=(d?.risk==="High"||d?.risk==="Medium") ? d.risk : "Low";
    const criticality=(d?.criticality==="High"||d?.criticality==="Medium") ? d.criticality : "Low";
    const position=n?.position && Number.isFinite(Number(n.position.x)) && Number.isFinite(Number(n.position.y))
      ? {x:Number(n.position.x),y:Number(n.position.y)} : {x:120+(index%3)*240,y:80+Math.floor(index/3)*150};
    return {id,position,data:{
      name:String(d?.name ?? d?.label ?? id), type, criticality,
      instances:Number.isFinite(Number(d?.instances)) ? Number(d.instances) : 1,
      redundancy:Boolean(d?.redundancy), timeout:Number.isFinite(Number(d?.timeout)) ? Number(d.timeout) : 5,
      retry:Number.isFinite(Number(d?.retry)) ? Number(d.retry) : 2, health, risk
    },type:"service"};
  });
  const edges:Edge[]=rawEdges.map((e:any,index:number)=>{
    const source=String(e?.source ?? e?.from ?? "").trim(); const target=String(e?.target ?? e?.to ?? "").trim();
    if(!source || !target) throw new Error(`Dependency ${index+1} must have source and target.`);
    if(!ids.has(source) || !ids.has(target)) throw new Error(`Dependency ${index+1} references an unknown component (${source} → ${target}).`);
    return {id:String(e?.id ?? `edge-${index+1}`),source,target,animated:Boolean(e?.animated)};
  });
  return {nodes,edges};
}

function analyzeSensorData(rows:SensorRow[]): FaultResult {
  const avg=(key:keyof Omit<SensorRow,"timestamp">)=>rows.reduce((a,r)=>a+Number(r[key]),0)/rows.length;
  const max=(key:keyof Omit<SensorRow,"timestamp">)=>Math.max(...rows.map(r=>Number(r[key])));
  const t=avg("temperature"), v=avg("vibration"), c=avg("current");

  // Count the actual rows that violate a condition threshold. This is deliberately
  // calculated from the uploaded report, so the count is 0 until a report is run.
  const thermalRows=rows.filter(r=>r.temperature>=90);
  const vibrationRows=rows.filter(r=>r.vibration>=6.5);
  const electricalRows=rows.filter(r=>r.current>=14);
  const anomalyRows=rows.filter(r=>r.temperature>=70 || r.vibration>=3.5 || r.current>=11);

  if (thermalRows.length || t>=82) {
    const faultCount=Math.max(thermalRows.length, t>=82 ? rows.length : 0);
    return {label:"Overheating / Thermal Fault",faultCount,severity:"Critical",confidence:Math.min(99,86+Math.round(Math.max(0,t-82)*1.5)),reason:`Temperature reached ${max("temperature").toFixed(1)}°C, indicating abnormal thermal stress. ${thermalRows.length} of ${rows.length} records crossed 90°C.`,action:"Stop or derate the machine, inspect cooling, lubrication and thermal load before restart."};
  }
  if (vibrationRows.length || v>=6.5) {
    const faultCount=Math.max(vibrationRows.length, v>=6.5 ? rows.length : 0);
    return {label:"Bearing / Excessive Vibration Fault",faultCount,severity:"High",confidence:Math.min(99,88+Math.round(Math.max(0,v-6.5)*2)),reason:`Average vibration is ${v.toFixed(1)} mm/s, well above the healthy baseline. ${vibrationRows.length} of ${rows.length} records crossed 6.5 mm/s.`,action:"Inspect bearings, alignment, lubrication and mounting; schedule maintenance before continued operation."};
  }
  if (electricalRows.length || c>=14) {
    const faultCount=Math.max(electricalRows.length, c>=14 ? rows.length : 0);
    return {label:"Motor / Electrical Fault",faultCount,severity:"High",confidence:Math.min(99,87+Math.round(Math.max(0,c-14)*1.2)),reason:`Average motor current is ${c.toFixed(1)} A, indicating abnormal electrical load. ${electricalRows.length} of ${rows.length} records crossed 14 A.`,action:"Check motor winding, supply voltage, insulation and mechanical load before restarting."};
  }
  if (anomalyRows.length) {
    return {label:"Early Anomaly Detected",faultCount:anomalyRows.length,severity:"Medium",confidence:84,reason:`${anomalyRows.length} of ${rows.length} records show a deviation from the healthy operating baseline.`,action:"Continue monitoring and inspect the affected subsystem during the next maintenance window."};
  }
  return {label:"Normal Operation",faultCount:0,severity:"Normal",confidence:96,reason:`Temperature ${t.toFixed(1)}°C, vibration ${v.toFixed(1)} mm/s and current ${c.toFixed(1)} A are within the demo baseline.`,action:"No immediate action. Continue routine condition monitoring."};
}

function ServiceNode({data, selected}: NodeProps<FVNode>) {
  const status = data.health === "Failed" ? "failed" : data.health === "Degraded" ? "degraded" : "healthy";
  return <div className={`service-node ${status} ${selected ? "selected" : ""}`}>
    <Handle type="target" position={Position.Top}/>
    <div className="node-icon"><Boxes size={15}/></div>
    <div className="node-copy"><strong>{data.name}</strong><span>{data.type}</span></div>
    <span className={`risk-dot ${data.risk.toLowerCase()}`}/>
    <Handle type="source" position={Position.Bottom}/>
  </div>;
}

const nodeTypes = {service: ServiceNode};

type SimulationOutcome = {
  failed: string;
  direct: string[];
  indirect: string[];
  unaffected: string[];
  depth: number;
  affectedCount: number;
  health: number;
  risk: number;
  resilience: number;
};

function calculateSimulationOutcome(nodes:FVNode[], edges:Edge[], failedId:string, severity:string, failureType="Service Down"): SimulationOutcome {
  const failedNode = nodes.find(n => n.id === failedId);
  if (!failedNode) throw new Error(`Selected component '${failedId}' is not present in the current architecture.`);

  const nameById = new Map(nodes.map(n => [n.id, n.data.name]));
  // Dependency convention: source -> target means SOURCE depends on TARGET.
  // Therefore, when TARGET fails, its dependent SOURCE is affected (reverse traversal).
  const dependants = new Map<string, string[]>();
  nodes.forEach(n => dependants.set(n.id, []));
  edges.forEach(e => {
    const source = String(e.source);
    const target = String(e.target);
    if (dependants.has(target) && dependants.has(source)) dependants.get(target)!.push(source);
  });

  const visited = new Set<string>([failedId]);
  const distance = new Map<string, number>();
  const queue: string[] = [];
  const directIds = [...new Set(dependants.get(failedId) || [])];
  directIds.forEach(id => {
    if (!visited.has(id)) { visited.add(id); distance.set(id, 1); queue.push(id); }
  });
  while (queue.length) {
    const current = queue.shift()!;
    const nextDistance = (distance.get(current) || 1) + 1;
    (dependants.get(current) || []).forEach(dependentId => {
      if (!visited.has(dependentId)) {
        visited.add(dependentId);
        distance.set(dependentId, nextDistance);
        queue.push(dependentId);
      }
    });
  }

  const direct = new Set(directIds);
  const indirectIds = [...visited].filter(id => id !== failedId && !direct.has(id));
  const unaffectedIds = nodes.map(n => n.id).filter(id => !visited.has(id));
  const depth = Math.max(0, ...distance.values());
  const severityWeight = severity === 'High' ? 1 : severity === 'Medium' ? 0.7 : 0.45;
  const failureWeight = failureType === 'Service Down' ? 1 : failureType === 'Database Failure' ? 1.1 : failureType === 'Network Failure' ? 0.95 : failureType === 'Timeout' ? 0.75 : 0.9;
  const propagationFactor = Math.min(1, (visited.size - 1) / Math.max(1, nodes.length - 1));
  const criticality = failedNode.data.criticality === 'High' ? 1 : 0.6;
  const redundancy = failedNode.data.redundancy ? 0.88 : 1.08;
  const risk = Math.round(Math.min(97, 30 + propagationFactor * 50 * severityWeight * failureWeight * redundancy + criticality * 15));
  const resilience = Math.round(Math.max(20, 100 - risk * 0.48));
  const health = Math.round(Math.max(20, 100 - risk * 0.36));
  return {
    failed: failedNode.data.name,
    direct: directIds.map(id => nameById.get(id) || id),
    indirect: indirectIds.map(id => nameById.get(id) || id),
    unaffected: unaffectedIds.map(id => nameById.get(id) || id),
    depth, affectedCount: visited.size - 1, health, risk, resilience
  };
}

function buildArchitectureIssues(nodes:FVNode[], edges:Edge[]) {
  const incoming=new Map<string,number>(), outgoing=new Map<string,number>();
  nodes.forEach(n=>{incoming.set(n.id,0);outgoing.set(n.id,0);});
  edges.forEach(e=>{const source=String(e.source),target=String(e.target);outgoing.set(source,(outgoing.get(source)||0)+1);incoming.set(target,(incoming.get(target)||0)+1);});
  return nodes.map(n=>{
    const d=n.data; let severity='LOW', issue='Healthy architecture condition', impact='No immediate architectural concern identified', recommendation='Continue monitoring and routine assessment';
    if(!d.redundancy || d.instances<2){severity=d.criticality==='High'?'HIGH':'LOW';issue='Limited Redundancy';impact=`${d.name} has limited failover capacity`;recommendation='Add a redundant instance or failover path';}
    if((incoming.get(n.id)||0)>=3){severity='MEDIUM';issue='High Dependency Concentration';impact='Multiple components depend on this service';recommendation='Add isolation, replicas or alternate dependency paths';}
    if(d.criticality==='High' && !d.redundancy){severity='HIGH';issue='Critical Single Point of Failure';impact='Failure could affect critical application functions';recommendation='Introduce replication and fault isolation';}
    if((outgoing.get(n.id)||0)>=4){severity='MEDIUM';issue='High Outbound Dependency Fan-out';impact='A failure here can propagate to several components';recommendation='Use isolation boundaries, timeouts and graceful degradation';}
    return [severity,d.name,issue,impact,recommendation,'Open'];
  });
}



function App() {
  const [session,setSession]=useState<AuthSession|null>(()=>{
    try { return JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) || "null"); } catch { return null; }
  });
  const [checking,setChecking]=useState(true);
  const login=(next:AuthSession)=>{ localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next)); setSession(next); };
  const logout=async()=>{
    const current=session;
    try {
      if(current?.token) await fetch(`${API_BASE}/auth/signout`,{method:"POST",headers:{Authorization:`Bearer ${current.token}`} });
    } catch { /* local logout still proceeds */ }
    localStorage.removeItem(SESSION_STORAGE_KEY); setSession(null);
  };
  useEffect(()=>{
    const current=session;
    if(!current?.token){ setChecking(false); return; }
    fetch(`${API_BASE}/auth/me`,{headers:{Authorization:`Bearer ${current.token}`}})
      .then(r=>{ if(!r.ok) throw new Error("expired"); })
      .catch(()=>{localStorage.removeItem(SESSION_STORAGE_KEY);setSession(null);})
      .finally(()=>setChecking(false));
  },[]);
  if(checking) return <div className="app-loading"><Activity size={22}/><span>Connecting to FaultVision services…</span></div>;
  return session ? <AppShell session={session} onLogout={logout}/> : <AuthPage onLogin={login}/>;
}

function AppShell({session,onLogout}:{session:AuthSession,onLogout:()=>void}) {
  const [page,setPage] = useState("Dashboard");
  const [nodes,setNodes,onNodesChange] = useNodesState<FVNode>(initialNodes);
  const [edges,setEdges,onEdgesChange] = useEdgesState(initialEdges);
  const [selected,setSelected] = useState<string>("payment");
  const [analysis,setAnalysis] = useState(false);
  const [sim,setSim] = useState({service:"payment",failure:"Service Down",severity:"High"});
  const [simulation,setSimulation] = useState(false);
  const [simOutcome,setSimOutcome] = useState<SimulationOutcome|null>(null);
  const [autoResults,setAutoResults] = useState<{service:string;outcome:SimulationOutcome}[]>([]);
  const [autoRunning,setAutoRunning] = useState(false);
  const [autoBest,setAutoBest] = useState<{service:string;outcome:SimulationOutcome}|null>(null);
  const [importOpen,setImportOpen] = useState(false);
  const [importError,setImportError] = useState("");
  const [history,setHistory] = useState<any[]>([]);
  const [sensorRows,setSensorRows]=useState<SensorRow[]>([]);
  const [datasetName,setDatasetName]=useState("");
  const [datasetError,setDatasetError]=useState("");
  const [faultResult,setFaultResult]=useState<FaultResult|null>(null);
  const [faultCount,setFaultCount]=useState(0);
  const [dataAnalyzing,setDataAnalyzing]=useState(false);
  const [backendError,setBackendError]=useState("");
  const [analysisReportOpen,setAnalysisReportOpen]=useState(false);
  const [llmExplanation,setLlmExplanation]=useState<{answer:string;provider?:string;model?:string}|null>(null);
  const [llmLoading,setLlmLoading]=useState(false);
  const [llmError,setLlmError]=useState("");

  const requestLLMExplanation = async (result:FaultResult, rows:SensorRow[], sourceName:string) => {
    if (!session?.token) { setLlmError("Please sign in again to request the AI explanation."); return; }
    setLlmLoading(true); setLlmError(""); setLlmExplanation(null);
    const summarize=(key:keyof SensorRow)=>{const values=rows.map(r=>Number(r[key])).filter(Number.isFinite);return values.length?{min:Math.min(...values),mean:values.reduce((x,y)=>x+y,0)/values.length,max:Math.max(...values)}:null;};
    try {
      const response=await fetch(`${API_BASE}/llm/explain`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.token}`},body:JSON.stringify({detected_issue:result.label,severity:result.severity,confidence:result.confidence,reason:result.reason,action:result.action,sensor_readings:{source_file:sourceName,record_count:rows.length,temperature_c:summarize("temperature"),vibration_mm_s:summarize("vibration"),current_a:summarize("current"),pressure:summarize("pressure"),rpm:summarize("rpm")},ml_results:{method:"configured sensor threshold baseline",fault_count:result.faultCount},user_question:"Provide an evidence-grounded breakdown, possible root causes, operational impact, confidence limitations, and prioritized recommended actions. Distinguish observed evidence from hypotheses; do not invent readings."})});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(payload.detail||`LLM explanation failed (${response.status}).`);
      setLlmExplanation(payload);
    } catch(err) { setLlmError(err instanceof Error?err.message:"LLM explanation is unavailable."); }
    finally { setLlmLoading(false); }
  };

  const runDataAnalysis = async (rowsToAnalyze:SensorRow[] = sensorRows, sourceFile:File|null = null) => {
    if (!rowsToAnalyze.length && !sourceFile) { setDatasetError("Upload a dataset or choose a sample dataset first."); return; }
    setDataAnalyzing(true); setFaultResult(null); setFaultCount(0); setBackendError("");
    try {
      let response: Response;
      if (sourceFile) {
        const formData = new FormData();
        formData.append("file", sourceFile);
        response = await fetch(`${API_BASE}/analyze-csv`, {method:"POST",body:formData});
      } else {
        response = await fetch(`${API_BASE}/analyze`, {
          method: "POST",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify({rows: rowsToAnalyze}),
        });
      }
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.detail || `Backend analysis failed (${response.status}).`);
      const result = payload as FaultResult & {rows?: SensorRow[]; rowCount?: number; sourceFile?: string};
      if (Array.isArray(result.rows) && result.rows.length) setSensorRows(result.rows);
      setFaultResult(result);
      setFaultCount(result.faultCount);
      setAnalysisReportOpen(true);
      const analyzedRows = Array.isArray(result.rows) && result.rows.length ? result.rows : rowsToAnalyze;
      if (result.datasetMode !== "profile_only") void requestLLMExplanation(result, analyzedRows, result.sourceFile || sourceFile?.name || datasetName || "sensor dataset");
      else { setLlmExplanation(null); setLlmError(""); setLlmLoading(false); }
    } catch (e) {
      // Do not silently show a different local result: the backend is the source of truth.
      setBackendError(e instanceof Error ? e.message : "Backend analysis failed.");
    } finally {
      setDataAnalyzing(false);
    }
  };
  const loadDatasetText = (text:string,name:string,sourceFile:File|null=null) => {
    try {
      const rows=parseSensorCsv(text);
      setSensorRows(rows); setDatasetName(name); setDatasetError(""); setFaultResult(null); setFaultCount(0); setBackendError("");
      void runDataAnalysis(rows,sourceFile);
    } catch(e) { setSensorRows([]); setDatasetName(""); setFaultResult(null); setFaultCount(0); setBackendError(""); setDatasetError(e instanceof Error ? e.message : "Could not read the dataset."); }
  };
  const loadSample = (key:string) => loadDatasetText(SAMPLE_DATASETS[key].csv,SAMPLE_DATASETS[key].name,null);
  const handleDatasetFile = (file:File) => {
    const ext = file.name.toLowerCase().split(".").pop() || "";
    const supported = ["csv","txt","tsv","json","xlsx"];
    if (!supported.includes(ext)) {
      setDatasetError("Supported formats: CSV, TXT, TSV, JSON, XLSX. PDF/image charts are not tabular sensor data; convert them to a table first for reliable analysis.");
      return;
    }
    setDatasetName(file.name); setDatasetError(""); setBackendError(""); setFaultResult(null); setFaultCount(0);
    if (ext === "csv" || ext === "txt" || ext === "tsv") {
      // Use the backend's canonical parser for CSV-like uploads; avoid a stricter duplicate parser in the browser.
      void runDataAnalysis([], file);
      return;
    }
    // JSON and XLSX are parsed by the backend so Excel formulas/cells and JSON records
    // follow the same normalization and missing-value rules as CSV uploads.
    setSensorRows([]);
    void runDataAnalysis([], file);
  };
  const downloadSample = (key:string) => {
    const sample=SAMPLE_DATASETS[key];
    const blob=new Blob([sample.csv],{type:"text/csv"});
    const url=URL.createObjectURL(blob); const a=document.createElement("a");
    a.href=url; a.download=sample.name; a.click(); URL.revokeObjectURL(url);
  };
  const clearDataset = () => {setSensorRows([]);setDatasetName("");setDatasetError("");setFaultResult(null);setFaultCount(0);setBackendError("");setAnalysisReportOpen(false);setLlmExplanation(null);setLlmError("");};

  const selectedNode = nodes.find(n=>n.id===selected);

  const styledNodes = nodes.map(n => {
    if (!simulation || !simOutcome) return n;
    let health: Service["health"] = "Healthy";
    if (n.id === sim.service) health = "Failed";
    else if (simOutcome.direct.includes(n.data.name) || simOutcome.indirect.includes(n.data.name)) health = "Degraded";
    return {...n,data:{...n.data,health}};
  });

  const styledEdges = edges.map(e => {
    if (!simulation || !simOutcome) return e;
    const sourceName=nodes.find(n=>n.id===e.source)?.data.name || "";
    const targetName=nodes.find(n=>n.id===e.target)?.data.name || "";
    const direct=sourceName===simOutcome.failed || targetName===simOutcome.failed;
    const affected=simOutcome.direct.includes(sourceName)||simOutcome.direct.includes(targetName)||simOutcome.indirect.includes(sourceName)||simOutcome.indirect.includes(targetName);
    return {...e,style:direct?{strokeWidth:3,stroke:"var(--danger)"}:affected?{strokeWidth:2,stroke:"var(--warning)"}:undefined,animated:direct};
  });

  const onConnect = useCallback((params: Connection) => setEdges(es => addEdge({...params,animated:true},es)),[setEdges]);

  const updateService = (key: keyof Service, value: string|number|boolean) => {
    setNodes(ns => ns.map(n => n.id===selected ? {...n,data:{...n.data,[key]:value}} : n));
  };

  const addComponent = (type:string) => {
    const id = `${type.toLowerCase().replaceAll(" ","-")}-${Date.now()}`;
    const data: Service = {name:type,type,criticality:"Medium",instances:1,redundancy:false,timeout:5,retry:2,health:"Healthy",risk:"Low"};
    setNodes(ns => [...ns,{id,position:{x:260+(ns.length%3)*230,y:120+Math.floor(ns.length/3)*150},data,type:"service"}]);
    setSelected(id);
    setPage("Architecture");
  };

  const runAnalysis = () => { setAnalysis(false); setTimeout(()=>setAnalysis(true),700); setPage("Analysis"); };
  const runSimulation = () => {
    const selectedNode = nodes.find(n => n.id === sim.service);
    if (!selectedNode) {
      const fallback = nodes[0];
      if (!fallback) return false;
      setSim(current => ({ ...current, service: fallback.id }));
      return false;
    }
    const outcome = calculateSimulationOutcome(nodes, edges, selectedNode.id, sim.severity, sim.failure);
    setSimOutcome(outcome); setSimulation(true); setAutoResults([]); setAutoBest(null);
    setHistory(h => [{date:new Date().toLocaleString("en-IN",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}),service:outcome.failed,failure:sim.failure,severity:sim.severity,affected:outcome.affectedCount,risk:outcome.risk,resilience:outcome.resilience},...h]);
    return true;
  };

  const runAllSimulations = () => {
    if (!nodes.length) return;
    setAutoRunning(true);
    const failureType = sim.failure;
    const severity = sim.severity;
    // Evaluate every node independently, but keep the manual scenario state separate.
    const results = nodes.map(n => ({
      service: n.data.name,
      outcome: calculateSimulationOutcome(nodes, edges, n.id, severity, failureType)
    }));
    window.setTimeout(() => {
      const ranked = [...results].sort((a, b) => b.outcome.risk - a.outcome.risk);
      setAutoResults(results);
      setAutoBest(ranked[0] || null);
      setAutoRunning(false);
      // Do not replace the manually selected service or its outcome with the top-ranked result.
      const stamp = new Date().toLocaleString("en-IN", {day:"2-digit", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit"});
      setHistory(h => results.slice().reverse().map(r => ({
        date: stamp, service: r.service, failure: failureType, severity,
        affected: r.outcome.affectedCount, risk: r.outcome.risk, resilience: r.outcome.resilience
      })).concat(h));
    }, 700);
  };

  const exportArchitecture = () => {
    const blob = new Blob([JSON.stringify({nodes,edges},null,2)],{type:"application/json"});
    const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="faultvision-architecture.json"; a.click(); URL.revokeObjectURL(a.href);
  };

  const importArchitecture = (text:string) => {
    try {
      const parsed=JSON.parse(text);
      const normalized=validateAndNormalizeArchitecture(parsed);
      setNodes(normalized.nodes); setEdges(normalized.edges); setSelected(normalized.nodes[0]?.id || ""); setSim(current => ({...current, service: normalized.nodes[0]?.id || ""})); setSimulation(false); setSimOutcome(null); setAutoResults([]); setAutoBest(null);
      setImportError(""); setImportOpen(false); setPage("Architecture");
    } catch(e) { setImportError(e instanceof Error ? e.message : "Invalid architecture JSON."); }
  };
  const handleArchitectureFile = (file:File) => {
    if(!file.name.toLowerCase().endsWith(".json")){setImportError("Please select a .json architecture file.");return;}
    const reader=new FileReader();
    reader.onload=()=>importArchitecture(String(reader.result||""));
    reader.onerror=()=>setImportError("The architecture file could not be read. Please try again.");
    reader.readAsText(file);
  };


  const nav: Array<[string, LucideIcon]> = [
    ["Dashboard",LayoutDashboard],["Data Input",FileSpreadsheet],["Architecture",GitBranch],["Analysis",BarChart3],["Simulation",Zap],
    ["Issues & Risks",AlertTriangle],["Resilience",ShieldCheck],["History",History],["Reports",FileText],["Settings",Settings],
    ...(session.role === "admin" ? [["Admin Portal",Shield] as [string, LucideIcon]] : [])
  ];

  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Activity size={20}/></div><div><b>FaultVision</b><span>AI Architecture Assurance</span></div></div>
      <nav>{nav.map(([name,Icon])=><button key={name} className={page===name?"nav active":"nav"} onClick={()=>setPage(name)}><Icon size={17}/><span>{name}</span>{name==="Analysis" && faultCount>0 && <span className="nav-badge">{faultCount}</span>}</button>)}</nav>

    </aside>

    <main className="main">
      <header className="topbar">
        <div className="mobile-title"><Menu size={18}/><b>FaultVision AI</b></div>
        <div className="crumb"><span>Architecture</span><ChevronRight size={14}/><b>{page}</b></div>
        <div className="top-actions"><span className="arch-status"><i/> Ready for Assessment</span><span className="role-chip"><UserRound size={13}/> {session.role === "admin" ? "Administrator" : "Engineer"}</span><button title="Save"><Save size={17}/></button><button onClick={()=>setImportOpen(true)} title="Import architecture JSON"><Upload size={17}/></button><button onClick={exportArchitecture} title="Export"><Download size={17}/></button><div className="avatar" title={session.email}>{session.email.slice(0,1).toUpperCase()}</div><button className="logout-top" onClick={onLogout} title="Sign out"><LogOut size={16}/></button></div>
      </header>

      {page==="Dashboard" && <Dashboard go={setPage} runAnalysis={runAnalysis} faultCount={faultCount} faultResult={faultResult} datasetName={datasetName}/>}
      {page==="Data Input" && <DataInputPage rows={sensorRows} name={datasetName} error={datasetError} backendError={backendError} result={faultResult} analyzing={dataAnalyzing} onFile={handleDatasetFile} onSample={loadSample} onDownload={downloadSample} onAnalyze={runDataAnalysis} onClear={clearDataset} reportOpen={analysisReportOpen} setReportOpen={setAnalysisReportOpen} llmExplanation={llmExplanation} llmLoading={llmLoading} llmError={llmError} requestExplanation={()=>faultResult&&requestLLMExplanation(faultResult,sensorRows,datasetName)}/>}
      {page==="Architecture" && <ArchitecturePage nodes={nodes} edges={edges} styledNodes={styledNodes} styledEdges={styledEdges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} selected={selected} setSelected={setSelected} selectedNode={selectedNode} updateService={updateService} addComponent={addComponent} clear={()=>{setNodes([]);setEdges([])}} reset={()=>{setNodes(initialNodes);setEdges(initialEdges)}} exportArchitecture={exportArchitecture} runAnalysis={runAnalysis} setImportOpen={setImportOpen}/>}
      {page==="Analysis" && <AnalysisPage analysis={analysis} runAnalysis={runAnalysis} go={setPage} nodes={nodes} edges={edges} faultCount={faultCount} datasetName={datasetName}/>}
      {page==="Simulation" && <SimulationPage sim={sim} setSim={setSim} simulation={simulation} setSimulation={setSimulation} simOutcome={simOutcome} setSimOutcome={setSimOutcome} autoResults={autoResults} autoRunning={autoRunning} autoBest={autoBest} runSimulation={runSimulation} runAllSimulations={runAllSimulations} nodes={styledNodes} edges={styledEdges} allNodes={nodes} setPage={setPage}/>}
      {page==="Issues & Risks" && <IssuesPage go={setPage} nodes={nodes} edges={edges}/>}
      {page==="Resilience" && <ResiliencePage/>}
      {page==="History" && <HistoryPage history={history}/>}
      {page==="Reports" && <ReportPage exportArchitecture={exportArchitecture} sim={sim} simOutcome={simOutcome} autoResults={autoResults} autoBest={autoBest} nodes={nodes} edges={edges}/>}
      {page==="Settings" && <SettingsPage/>}
      {page==="Admin Portal" && session.role === "admin" && <AdminPortal session={session}/>}
    </main>

    {importOpen && <div className="modal-backdrop"><div className="modal"><div className="modal-head"><div><h2>Import & Validate Architecture</h2><p>Upload a JSON file or paste JSON. FaultVision validates the structure before loading it into the workspace.</p></div><button onClick={()=>{setImportOpen(false);setImportError("")}}><X size={18}/></button></div><div className="import-schema"><CheckCircle2 size={15}/><span>Accepted: <b>nodes + edges</b>, <b>services + dependencies</b>, or <b>components + dependencies</b>. Extra component properties are allowed.</span></div><label className="json-file-picker"><FileUp size={15}/><span><b>Choose architecture JSON</b><small>Any .json file matching the supported structure</small></span><input type="file" accept=".json,application/json" hidden onChange={e=>{const f=e.target.files?.[0];if(f)handleArchitectureFile(f);e.currentTarget.value=""}}/></label><textarea id="json-import" placeholder='{"nodes":[{"id":"api","data":{"name":"API Gateway","type":"API Gateway"}}],"edges":[]}'/>{importError&&<div className="auth-error import-error"><AlertTriangle size={15}/>{importError}</div>}<button className="primary full" onClick={()=>importArchitecture((document.getElementById("json-import") as HTMLTextAreaElement).value)}>Validate & Import Architecture</button></div></div>}
  </div>
}


type AuthSession = {email:string; role:"user"|"admin"; token?:string};
const SESSION_STORAGE_KEY = "faultvision_session";

function AuthBrand() {
  return <div className="auth-brand"><div className="brand-mark"><Activity size={22}/></div><div><b>FaultVision</b><span>AI Architecture Assurance</span></div></div>;
}

function AuthPage({onLogin}:{onLogin:(session:AuthSession)=>void}) {
  const [mode,setMode]=useState<"login"|"signup"|"adminSignup"|"admin">("login");
  const [showPassword,setShowPassword]=useState(false);
  const [name,setName]=useState(""); const [email,setEmail]=useState("");
  const [password,setPassword]=useState(""); const [confirm,setConfirm]=useState("");
  // Email OTP state used by the signup and administrator-signup flows.
  const [otpSent,setOtpSent]=useState(false);
  const [emailVerified,setEmailVerified]=useState(false);
  const [otp,setOtp]=useState("");
  const [error,setError]=useState(""); const [notice,setNotice]=useState(""); const [busy,setBusy]=useState(false);
  const resetMessage=()=>{setError("");setNotice("");};

  const signupPurpose=mode==="adminSignup"?"admin":"user";
  const sendOtp=async()=>{
    resetMessage(); const clean=email.trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)){setError("Enter a valid email address first.");return;}
    setBusy(true);
    try{const r=await fetch(`${API_BASE}/auth/send-otp`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:clean,purpose:signupPurpose})});const p=await r.json().catch(()=>({}));if(!r.ok)throw new Error(p.detail||"Could not send email OTP.");setOtpSent(true);setEmailVerified(false);setNotice("OTP sent. Check your inbox and spam folder.");}
    catch(err){setError(err instanceof Error?err.message:"Could not send email OTP.");}finally{setBusy(false);}
  };
  const verifyOtp=async()=>{
    resetMessage();const clean=email.trim().toLowerCase();
    if(!/^\d{6}$/.test(otp)){setError("Enter the 6-digit OTP from your email.");return;}
    setBusy(true);
    try{const r=await fetch(`${API_BASE}/auth/verify-otp`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:clean,purpose:signupPurpose,otp})});const p=await r.json().catch(()=>({}));if(!r.ok)throw new Error(p.detail||"Email verification failed.");setEmailVerified(true);setNotice("Email verified. You can create the account now.");}
    catch(err){setError(err instanceof Error?err.message:"Email verification failed.");}finally{setBusy(false);}
  };

  const submit=async(e:React.FormEvent)=>{
    e.preventDefault(); resetMessage();
    const clean=email.trim().toLowerCase();
    if(!clean || !password){setError("Please enter your email and password.");return;}
    setBusy(true);
    try {
      if(mode === "adminSignup") {
        if(!emailVerified){setError("Verify your email with OTP before creating the administrator account.");return;}
        if(!name.trim()){setError("Please enter your full name.");return;}
        if(password.length<8){setError("Password must be at least 8 characters.");return;}
        if(password!==confirm){setError("Passwords do not match.");return;}
        const response=await fetch(`${API_BASE}/auth/admin/signup`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:name.trim(),email:clean,password})});
        const payload=await response.json().catch(()=>({}));
        if(!response.ok) throw new Error(payload?.detail||"Administrator signup failed.");
        setNotice("Administrator account created in MongoDB. You can now sign in."); setMode("admin"); setPassword(""); setConfirm(""); return;
      }
      if(mode === "admin") {
        const response=await fetch(`${API_BASE}/auth/admin/signin`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:clean,password})});
        const payload=await response.json().catch(()=>({}));
        if(!response.ok) throw new Error(payload?.detail||"Administrator sign-in failed.");
        onLogin({email:payload.admin.email,role:"admin",token:payload.access_token}); return;
      }
      if(mode === "signup") {
        if(!name.trim()){setError("Please enter your full name.");return;}
        if(password.length<8){setError("Password must be at least 8 characters.");return;}
        if(password!==confirm){setError("Passwords do not match.");return;}
        const response=await fetch(`${API_BASE}/auth/signup`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:name.trim(),email:clean,password})});
        const payload=await response.json().catch(()=>({}));
        if(!response.ok) throw new Error(payload?.detail||"Account creation failed.");
        setNotice("Account created securely. You can now sign in."); setMode("login"); setPassword(""); setConfirm(""); return;
      }
      const response=await fetch(`${API_BASE}/auth/signin`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:clean,password})});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(payload?.detail||"Sign-in failed.");
      onLogin({email:payload.user.email,role:"user",token:payload.access_token});
    } catch(err) {
      setError(err instanceof Error?err.message:"Authentication failed. Check that the FastAPI backend is running.");
    } finally { setBusy(false); }
  };

  const title=mode==="signup"?"Create your account":mode==="adminSignup"?"Create administrator account":mode==="admin"?"Administrator sign in":"Welcome back";
  const subtitle=mode==="signup"?"Set up a secure project workspace for your FaultVision assessments.":mode==="adminSignup"?"Create the first administrator account securely in MongoDB Atlas.":mode==="admin"?"Sign in using an administrator account stored securely in MongoDB Atlas.":"Sign in to continue to your FaultVision workspace.";
  return <div className="auth-shell"><div className="auth-side"><AuthBrand/><div className="auth-hero"><div className="eyebrow">FAULTVISION AI</div><h1>Predict faults.<br/>Understand impact.<br/>Build resilient systems.</h1><p>Analyze machine condition data, model service dependencies and simulate failure propagation from one professional workspace.</p><div className="auth-points"><span><CheckCircle2 size={15}/> Condition-data fault detection</span><span><CheckCircle2 size={15}/> Dependency & failure simulation</span><span><CheckCircle2 size={15}/> Risk and resilience assessment</span></div></div><div className="auth-side-foot">Professional assessment workspace</div></div><div className="auth-panel"><div className="auth-card"><div className="auth-mobile-brand"><AuthBrand/></div><div className="auth-card-head"><div className="auth-icon"><LockKeyhole size={20}/></div><div><h2>{title}</h2><p>{subtitle}</p></div></div>{error&&<div className="auth-error"><AlertTriangle size={15}/>{error}</div>}{notice&&<div className="auth-notice"><CheckCircle2 size={15}/>{notice}</div>}<form onSubmit={submit}>
    {(mode==="signup"||mode==="adminSignup")&&<label className="auth-field"><span>Full name</span><input value={name} onChange={e=>setName(e.target.value)} placeholder="Enter your full name" autoComplete="name"/></label>}
    <label className="auth-field"><span>{mode==="admin"?"Administrator email":"Email address"}</span><input type="email" value={email} onChange={e=>{setEmail(e.target.value);setOtpSent(false);setEmailVerified(false);setOtp("");}} placeholder={mode==="admin"?"admin@example.com":"you@example.com"} autoComplete="email"/></label>
    {mode==="adminSignup"&&<div className="auth-field"><span>Email verification</span>{!otpSent?<button type="button" className="secondary auth-submit" onClick={sendOtp} disabled={busy}>Send OTP to email</button>:<><div className="password-wrap"><input inputMode="numeric" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="6-digit email OTP" disabled={emailVerified}/><button type="button" onClick={verifyOtp} disabled={busy||emailVerified}>{emailVerified?"Verified":"Verify OTP"}</button></div><span className={emailVerified?"otp-verified":"otp-hint"}>{emailVerified?"Email verified successfully.":"Code expires in 10 minutes."}</span></>}</div>}
    <label className="auth-field"><span>Password</span><div className="password-wrap"><input type={showPassword?"text":"password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" autoComplete={(mode==="signup"||mode==="adminSignup")?"new-password":"current-password"}/><button type="button" onClick={()=>setShowPassword(v=>!v)} aria-label="Toggle password visibility">{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button></div></label>
    {(mode==="signup"||mode==="adminSignup")&&<label className="auth-field"><span>Confirm password</span><input type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="Re-enter your password" autoComplete="new-password"/></label>}
    <button className="primary auth-submit" type="submit" disabled={busy}>{mode==="signup"?<><UserPlus size={16}/> Create account</>:mode==="adminSignup"?<><Shield size={16}/> {busy?"Creating…":"Create administrator"}</>:mode==="admin"?<><Shield size={16}/> {busy?"Signing in…":"Sign in as administrator"}</>:<><LogIn size={16}/> Sign in</>}</button>
  </form>
  {mode==="login"&&<div className="auth-links"><button onClick={()=>{setMode("signup");resetMessage();}}>New to FaultVision? <b>Create an account</b></button><button onClick={()=>{setMode("admin");resetMessage();}}>Administrator portal</button><button onClick={()=>{setMode("adminSignup");resetMessage();}}>Create administrator account</button></div>}
  {mode!="login"&&<div className="auth-links"><button onClick={()=>{setMode("login");resetMessage();}}>← Back to user sign in</button></div>}
  {mode==="admin"&&<div className="admin-demo-note"><Shield size={15}/><div><b>Administrator account</b><span>Create the first admin from the administrator signup API, then sign in here.</span><code>MongoDB-backed authentication</code></div></div>}
  <div className="auth-security"><ShieldCheck size={14}/><span>Administrator passwords are hashed server-side and sessions are stored in MongoDB.</span></div>
  </div></div></div>;
}

function AdminPortal({session}:{session:AuthSession}) {
  const [active,setActive]=useState("Overview"); const [users,setUsers]=useState<any[]>([]); const [analyses,setAnalyses]=useState<any[]>([]); const [message,setMessage]=useState("");
  const [thresholds,setThresholds]=useState<any>(null); const [loading,setLoading]=useState(true);
  const headers={Authorization:`Bearer ${session.token || ""}`};
  const load=async()=>{
    setLoading(true); setMessage("");
    try{
      const [u,a,s]=await Promise.all([fetch(`${API_BASE}/admin/users`,{headers}),fetch(`${API_BASE}/admin/analyses`,{headers}),fetch(`${API_BASE}/admin/settings`,{headers})]);
      const payloads=await Promise.all([u.json(),a.json(),s.json()]);
      if(!u.ok) throw new Error(payloads[0]?.detail||"Could not load administrators.");
      if(!a.ok) throw new Error(payloads[1]?.detail||"Could not load analysis history.");
      if(!s.ok) throw new Error(payloads[2]?.detail||"Could not load settings.");
      setUsers(payloads[0].users||[]); setAnalyses(payloads[1].records||[]); setThresholds(payloads[2].thresholds);
    }catch(err){setMessage(err instanceof Error?err.message:"Admin data could not be loaded.");}
    finally{setLoading(false);}
  };
  useEffect(()=>{load();},[]);
  const updateThreshold=async()=>{
    if(!thresholds)return;
    try{
      const body={temperature_warning:Number(thresholds.temperature.warning),temperature_critical:Number(thresholds.temperature.critical),vibration_warning:Number(thresholds.vibration.warning),vibration_critical:Number(thresholds.vibration.critical),current_warning:Number(thresholds.current.warning),current_critical:Number(thresholds.current.critical)};
      const r=await fetch(`${API_BASE}/admin/settings`,{method:"PUT",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(body)}); const p=await r.json();
      if(!r.ok) throw new Error(p?.detail||"Settings update failed."); setThresholds(p.thresholds); setMessage("Fault-detection thresholds updated successfully.");
    }catch(err){setMessage(err instanceof Error?err.message:"Settings update failed.");}
  };
  return <section className="page admin-page"><PageHeader eyebrow="ADMINISTRATION" title="FaultVision Admin Portal" desc="Manage authenticated administrators, review analysis history and maintain fault-detection settings."><span className="admin-secure"><ShieldCheck size={15}/> Secure administrator access</span></PageHeader>
    <div className="admin-tabs">{["Overview","Users","Analysis History","Thresholds"].map(t=><button key={t} className={active===t?"active":""} onClick={()=>setActive(t)}>{t}</button>)}</div>
    {message&&<div className="auth-notice" style={{marginBottom:16}}><CheckCircle2 size={15}/>{message}</div>}
    {loading?<div className="panel admin-panel"><Activity size={18}/> Loading admin data…</div>:active==="Overview"&&<><div className="admin-stat-grid"><div className="panel admin-stat"><Users/><span>Registered accounts</span><b>{users.length}</b></div><div className="panel admin-stat"><ServerCog/><span>System status</span><b>Operational</b></div><div className="panel admin-stat"><ActivitySquare/><span>Saved analyses</span><b>{analyses.length}</b></div><div className="panel admin-stat"><Shield/><span>Access role</span><b>Admin</b></div></div><div className="admin-grid"><div className="panel admin-panel"><div className="panel-title"><span>Backend capabilities</span><span className="pill good">Active</span></div>{[["Administrator authentication","MongoDB-backed password hashing and expiring sessions."],["Condition-data analysis","CSV validation, rule-based fault detection and report persistence."],["Error diagnostics","Clear validation errors identify the failing row/column and corrective action."],["MongoDB persistence","Datasets and analysis reports are stored in Atlas."]].map(x=><div className="admin-row" key={x[0]}><div><b>{x[0]}</b><span>{x[1]}</span></div><span className="status-enabled">Enabled</span></div>)}</div></div></>}
    {active==="Users"&&<div className="panel admin-panel"><div className="panel-title"><span>Registered accounts</span><span className="muted">{users.length} registered</span></div>{users.length===0?<div className="empty-admin"><Users size={22}/><b>No registered accounts yet</b><span>Create a user or administrator account from the sign-in screen.</span></div>:<div className="user-table">{users.map(u=><div className="user-row" key={u.email}><div className="user-avatar"><Shield size={15}/></div><div><b>{u.name}</b><span>{u.email}</span></div><span className={`pill ${u.role==="admin"?"good":"low"}`}>{u.role==="admin"?"Admin":"User"}</span></div>)}</div>}</div>}
    {active==="Analysis History"&&<div className="panel admin-panel"><div className="panel-title"><span>Recent analysis reports</span><span className="muted">{analyses.length} loaded</span></div>{analyses.length===0?<div className="empty-admin"><FileText size={22}/><b>No reports yet</b><span>Run a sensor dataset analysis to create the first report.</span></div>:<div className="user-table">{analyses.map(a=><div className="user-row" key={a.id}><div className="user-avatar"><FileSpreadsheet size={15}/></div><div><b>{a.filename}</b><span>{a.result?.label} · {a.result?.severity} · {a.result?.confidence}%</span></div><span className="pill good">{a.rowCount} rows</span></div>)}</div>}</div>}
    {active==="Thresholds"&&thresholds&&<div className="panel admin-panel"><div className="panel-title"><span>Fault detection thresholds</span><span className="muted">Server-side configuration</span></div><div className="admin-grid">{(["temperature","vibration","current"] as const).map(k=><div className="panel setting" key={k}><div><b>{k[0].toUpperCase()+k.slice(1)}</b><span>Warning / Critical</span></div><div style={{display:"flex",gap:8}}><input type="number" value={thresholds[k].warning} onChange={e=>setThresholds({...thresholds,[k]:{...thresholds[k],warning:e.target.value}})}/><input type="number" value={thresholds[k].critical} onChange={e=>setThresholds({...thresholds,[k]:{...thresholds[k],critical:e.target.value}})}/></div></div>)}</div><button className="primary" onClick={updateThreshold}><Save size={15}/> Save threshold changes</button></div>}
  </section>;
}

function DataInputPage({rows,name,error,backendError,result,analyzing,onFile,onSample,onDownload,onAnalyze,onClear,reportOpen,setReportOpen,llmExplanation,llmLoading,llmError,requestExplanation}:{
  rows:SensorRow[]; name:string; error:string; backendError:string; result:FaultResult|null; analyzing:boolean;
  onFile:(f:File)=>void; onSample:(k:string)=>void; onDownload:(k:string)=>void;
  onAnalyze:()=>void; onClear:()=>void; reportOpen:boolean; setReportOpen:(open:boolean)=>void;
  llmExplanation:{answer:string;provider?:string;model?:string}|null; llmLoading:boolean; llmError:string; requestExplanation:()=>void;
}) {
  const [dragging,setDragging]=useState(false);
  const avg=(key:keyof Omit<SensorRow,"timestamp">)=>
    rows.length ? rows.reduce((a,r)=>a+Number(r[key]),0)/rows.length : 0;
  // Profile-only uploads are processed by the backend, so `rows` may stay empty
  // even when the file contains many records. Prefer the backend count, but guard
  // against an inconsistent zero count when numeric column counts prove rows exist.
  const numericProfileCounts = Object.values(result?.datasetSummary?.numericColumns ?? {})
    .map(column => Number(column.numeric_count) || 0);
  const displayedRecordCount = result?.datasetMode === "profile_only"
    ? Math.max(Number(result.datasetSummary?.rowCount) || 0, rows.length, ...numericProfileCounts)
    : rows.length;

  return (
    <section className="page data-page">
      <PageHeader
        eyebrow="CONDITION DATA"
        title="Fault Detection Input"
        desc="Upload supported machine-sensor tables. FaultVision normalizes common column names, fills missing/invalid sensor cells when enough numeric data exists, and sends the data to the backend for threshold-based fault analysis."
      >
        <div className="toolbar">
          <button onClick={onClear}><RotateCcw size={15}/> New Dataset</button>
          <button className="primary" onClick={onAnalyze} disabled={!rows.length || analyzing}>
            {analyzing ? <Activity size={15}/> : <Play size={15}/>}
            {analyzing ? "Analyzing…" : result ? "Re-run Analysis" : "Run Fault Analysis"}
          </button>
        </div>
      </PageHeader>

      <div className="data-layout">
        <div>
          <div
            className={`dropzone ${dragging ? "dragging" : ""}`}
            onDragOver={(e)=>{e.preventDefault();setDragging(true)}}
            onDragLeave={()=>setDragging(false)}
            onDrop={(e)=>{e.preventDefault();setDragging(false);const f=e.dataTransfer.files[0];if(f)onFile(f)}}
            onClick={()=>document.getElementById("sensor-upload")?.click()}
          >
            <input
              id="sensor-upload"
              type="file"
              accept=".csv,.txt,.tsv,.json,.xlsx,text/csv,text/plain,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              hidden
              onChange={(e)=>{const f=e.target.files?.[0];if(f)onFile(f);e.currentTarget.value=""}}
            />
            <div className="drop-icon"><FileUp size={25}/></div>
            <h3>Drag & Drop your sensor dataset here</h3>
            <p>or click to browse from your computer</p>
            <span>Supported: CSV, TXT, TSV, JSON, XLSX · Required sensor signals: temperature, vibration, current (common aliases accepted) · Pressure/RPM optional</span>
          </div>

          {error && (
            <div className="error-box">
              <AlertTriangle size={17}/><span>{error}</span>
            </div>
          )}
          {backendError && (
            <div className="error-box">
              <ServerCog size={17}/><span>Backend: {backendError}. Start the FastAPI server in the <b>backend</b> folder.</span>
            </div>
          )}

          {name && (
            <div className="dataset-loaded">
              <CheckCircle2 size={18}/>
              <div><b>{name}</b><span>{rows.length} sensor records loaded and validated</span></div>
              <button onClick={onClear}>Remove</button>
            </div>
          )}

          <div className="sample-panel panel">
            <div className="panel-title">
              <span>Sample datasets for your demo</span>
              <span className="muted">Backend connected analysis</span>
            </div>
            <div className="sample-grid">
              {Object.entries(SAMPLE_DATASETS).map(([key,sample]) => (
                <div className="sample-card" key={key}>
                  <div className="sample-card-top">
                    <div className="sample-icon"><FileSpreadsheet size={16}/></div>
                    <span className={`pill ${
                      key==="normal" ? "good" :
                      key==="bearing" || key==="electrical" ? "high" : "medium"
                    }`}>
                      {key==="normal" ? "Healthy" :
                       key==="bearing" ? "High vibration" :
                       key==="overheating" ? "Thermal" : "Electrical"}
                    </span>
                  </div>
                  <b>{sample.name}</b>
                  <p>{sample.description}</p>
                  <div className="sample-actions">
                    <button onClick={()=>onSample(key)}>Use sample</button>
                    <button onClick={()=>onDownload(key)} title="Download CSV"><Download size={14}/></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="data-side">
          <div className="panel guide-panel">
            <div className="panel-label">DEMO WORKFLOW</div>
            <div className="step"><span>1</span><div><b>Upload</b><p>Drop CSV, TXT, TSV, JSON or XLSX sensor data into the upload area.</p></div></div>
            <div className="step"><span>2</span><div><b>Validate</b><p>FaultVision checks required fields, numeric values and compatible aliases. Extra columns are allowed.</p></div></div>
            <div className="step"><span>3</span><div><b>Analyze automatically</b><p>Validation immediately sends the dataset to the backend for fault detection.</p></div></div>
            <div className="step"><span>4</span><div><b>Explain</b><p>Review fault, confidence, severity and action.</p></div></div>
          </div>

          {rows.length > 0 && (
            <div className="panel sensor-summary">
              <div className="panel-title">
                <span>Dataset summary</span><span className="pill good">Validated</span>
              </div>
              <div className="summary-grid">
                <div><Thermometer size={15}/><span>Avg Temp</span><b>{avg("temperature").toFixed(1)}°C</b></div>
                <div><Vibrate size={15}/><span>Avg Vibration</span><b>{avg("vibration").toFixed(1)} mm/s</b></div>
                <div><Cpu size={15}/><span>Avg Current</span><b>{avg("current").toFixed(1)} A</b></div>
                <div><Activity size={15}/><span>Records</span><b>{rows.length}</b></div>
              </div>
            </div>
          )}
        </div>
      </div>

      {reportOpen && result && <div className="modal-backdrop report-backdrop" onClick={()=>setReportOpen(false)}><div className="modal assessment-modal" role="dialog" aria-modal="true" aria-labelledby="assessment-title" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><h2 id="assessment-title">FaultVision AI — Dataset Assessment</h2><p>{name || "Sensor dataset"} · {displayedRecordCount.toLocaleString()} records profiled/analyzed</p></div><button aria-label="Close report" onClick={()=>setReportOpen(false)}><X size={18}/></button></div><div className="assessment-report"><div className="assessment-summary"><span className={`pill ${result.severity.toLowerCase()}`}>{result.datasetMode==="profile_only"?"Profile only":`${result.severity} severity`}</span><h3>{result.label}</h3><p>{result.reason}</p><div className="assessment-metrics"><div><span>{result.datasetMode==="profile_only"?"Rows profiled":"Fault count"}</span><b>{result.datasetMode==="profile_only"?displayedRecordCount:result.faultCount}</b></div><div><span>{result.datasetMode==="profile_only"?"Diagnosis status":"Threshold confidence"}</span><b>{result.datasetMode==="profile_only"?"Not run":`${result.confidence}%`}</b></div><div><span>Columns</span><b>{result.datasetSummary?.columnCount ?? (rows.length?6:"—")}</b></div></div></div>{result.datasetMode==="profile_only"?<section><h3>Generic dataset profile — no fault diagnosis</h3><p>File accepted and profiled without inventing sensor values. Recognized columns: {result.datasetSummary?.columns.join(", ")||"none"}.</p>{result.datasetSummary&&Object.keys(result.datasetSummary.numericColumns).length>0&&<div className="assessment-table"><table><thead><tr><th>Numeric column</th><th>Values</th><th>Min</th><th>Mean</th><th>Max</th></tr></thead><tbody>{Object.entries(result.datasetSummary.numericColumns).map(([key,v])=><tr key={key}><td>{key}</td><td>{v.numeric_count}</td><td>{v.min}</td><td>{v.mean}</td><td>{v.max}</td></tr>)}</tbody></table></div>}<p>{result.action}</p></section>:<><section><h3>Recommended action</h3><p>{result.action}</p></section><section><div className="assessment-section-head"><h3>LLM root-cause explanation, impact & actions</h3><button className="secondary" onClick={requestExplanation} disabled={llmLoading}>{llmLoading?"Generating…":"Generate / Retry AI explanation"}</button></div>{llmLoading&&<p>AI is reviewing the uploaded dataset's actual analysis summary…</p>}{llmError&&<div className="error-box"><AlertTriangle size={15}/><span>{llmError}</span></div>}{llmExplanation?<><p className="llm-provider">Provider: {llmExplanation.provider||"LLM"} · Model: {llmExplanation.model||"configured model"}</p><div className="llm-answer">{llmExplanation.answer}</div></>:!llmLoading&&!llmError&&<p>AI explanation has not been generated yet.</p>}</section><p className="assessment-disclaimer">The confidence shown is a threshold-based heuristic, not a calibrated probability of machine failure. Root causes are hypotheses and should be verified against machine specifications.</p></>}</div><div className="assessment-footer"><button className="secondary" onClick={()=>setReportOpen(false)}>Close report</button></div></div></div>}

      {result && (
        <div className="fault-result panel">
          <div className="result-head">
            <div>
              <div className="panel-label">ANALYSIS RESULT</div>
              <h2>{result.label}</h2>
            </div>
            <div className={`result-severity ${result.severity.toLowerCase()}`}>{result.severity}</div>
          </div>

          <div className="result-grid">
            <div><span>Fault / Error Records</span><b>{result.faultCount} of {rows.length}</b></div>
            <div className="confidence">
              <span>Confidence</span>
              <strong>{result.confidence}%</strong>
              <div className="meter"><i style={{width:`${result.confidence}%`}}/></div>
            </div>
            <div>
              <span>Why it was detected</span>
              <b>{result.reason}</b>
            </div>
            <div>
              <span>Recommended action</span>
              <b>{result.action}</b>
            </div>
          </div>

          <div className="prototype-note">
            <CheckCircle2 size={16}/>
            <span>Analysis runs automatically after a valid dataset is loaded. You can re-run it any time after changing the dataset.</span>
          </div>
        </div>
      )}
    </section>
  );
}

function PageHeader({eyebrow,title,desc,children}:{eyebrow:string,title:string,desc:string,children?:React.ReactNode}) {
 return <div className="page-header"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{desc}</p></div><div>{children}</div></div>
}

function Dashboard({go,runAnalysis,faultCount,faultResult,datasetName}:{go:(p:string)=>void,runAnalysis:()=>void,faultCount:number,faultResult:FaultResult|null,datasetName:string}) {
  const hasResult=Boolean(faultResult);
  const severity=faultResult?.severity || "—";
  const score=hasResult ? Math.max(20,Math.min(99,100-(faultResult!.severity==="Critical"?15:faultResult!.severity==="High"?30:faultResult!.severity==="Medium"?48:70))) : 0;
  const cards=hasResult ? [["Detection Confidence",String(faultResult!.confidence),"Backend analysis confidence",Gauge],["Fault Severity",severity,"Latest analyzed dataset",AlertTriangle],["Fault Count",String(faultResult!.faultCount),"Affected records",ActivitySquare]] as const : [];
  return <section className="page"><PageHeader eyebrow="OVERVIEW" title="Condition & Architecture Dashboard" desc="Live results appear only after a dataset or architecture assessment has been executed."><button className="primary" onClick={()=>go("Data Input")}><FileSpreadsheet size={16}/> Run a Dataset Assessment</button></PageHeader>
    {!hasResult ? <div className="panel dashboard-empty"><div className="dashboard-empty-icon"><Activity size={24}/></div><div><h2>No assessment results yet</h2><p>Sign-in does not create demo results. Upload a supported sensor dataset or choose a sample dataset, then run the backend analysis to populate this dashboard.</p><button className="primary" onClick={()=>go("Data Input")}><Upload size={15}/> Open Data Input</button></div></div> : <>
      <div className="score-grid">{cards.map(([t,v,s,I])=><div className="score-card" key={t}><div className="score-top"><span>{t}</span><I size={17}/></div><strong>{v}{t==="Detection Confidence"&&<small>%</small>}</strong><span className="muted">{s}</span><div className="meter"><i style={{width:`${typeof v==="string"&&/^\d+$/.test(v)?v:score}%`}}/></div></div>)}</div>
      <div className="stat-grid"><div className="stat"><span>Dataset</span><b>{datasetName||"—"}</b></div><div className="stat"><span>Sensor records</span><b>{faultResult?"Analyzed":"—"}</b></div><div className="stat"><span>Faults</span><b>{faultCount}</b></div><div className="stat"><span>Severity</span><b>{severity}</b></div></div>
      <div className="dashboard-grid"><div className="panel" style={{padding:18}}><div className="panel-title"><span>Latest Backend Finding</span><span className={`pill ${severity.toLowerCase()}`}>{severity}</span></div><h3>{faultResult!.label}</h3><p className="dashboard-copy">{faultResult!.reason}</p><div className="dashboard-action"><b>Recommended action</b><span>{faultResult!.action}</span></div></div><div className="panel" style={{padding:18}}><div className="panel-title"><span>Assessment Status</span><span className="pill good">Completed</span></div><div className="risk-row"><b>Confidence</b><span>{faultResult!.confidence}%</span></div><div className="risk-row"><b>Dataset</b><span>{datasetName}</span></div><div className="risk-row"><b>Persistence</b><span>MongoDB Atlas</span></div><button className="link-btn" onClick={()=>go("Data Input")}>Open analysis workspace <ChevronRight size={15}/></button></div></div>
    </>}
  </section>
}

function ArchitecturePage(p:any) {
 return <section className="page architecture-page"><PageHeader eyebrow="MODEL" title="Architecture Workspace" desc="Build and inspect your application dependency graph before deployment."><div className="toolbar"><button onClick={()=>p.addComponent("Microservice")}><Plus size={15}/> Add Component</button><button onClick={()=>p.reset()}><RefreshCw size={15}/> Auto Layout</button><button onClick={()=>p.setImportOpen?.(true)}><Upload size={15}/> Import JSON</button><button onClick={p.exportArchitecture}><Download size={15}/> Export</button><button className="primary" onClick={p.runAnalysis}><Play size={15}/> Run Pre-Deployment Analysis</button></div></PageHeader>
 <div className="workspace">
  <div className="component-panel"><div className="panel-label">COMPONENTS</div><p className="hint">Drag a component onto the canvas.</p>{componentTypes.map(t=><button draggable onDragStart={(e)=>e.dataTransfer.setData("component",t)} onClick={()=>p.addComponent(t)} className="component-btn" key={t}><span className="component-icon"><Boxes size={15}/></span>{t}<Plus size={14}/></button>)}<div className="workspace-note"><CircleHelp size={15}/><span>Connect dependencies by dragging from a node handle to another node.</span></div></div>
  <div className="canvas"><ReactFlow nodes={p.styledNodes} edges={p.styledEdges} onNodesChange={p.onNodesChange} onEdgesChange={p.onEdgesChange} onConnect={p.onConnect} nodeTypes={nodeTypes} fitView onNodeClick={(_:any,n:any)=>p.setSelected(n.id)} onDrop={(e)=>{e.preventDefault();const type=e.dataTransfer.getData("component");if(type)p.addComponent(type)}} onDragOver={(e)=>e.preventDefault()}><Background gap={18}/><Controls/><MiniMap/></ReactFlow><div className="canvas-legend"><span><i className="dot green"/>Healthy</span><span><i className="dot orange"/>Affected</span><span><i className="dot red"/>Failed</span></div></div>
  <div className="details-panel">{p.selectedNode?<><div className="details-head"><div><div className="panel-label">SERVICE DETAILS</div><h3>{p.selectedNode.data.name}</h3></div><span className={`pill ${p.selectedNode.data.risk.toLowerCase()}`}>{p.selectedNode.data.risk} risk</span></div>
  {(["name","type","criticality","instances","redundancy","timeout","retry"] as (keyof Service)[]).map(k=><label className="field" key={k}><span>{String(k).replace(/([A-Z])/g," $1")}</span>{k==="criticality"?<select value={p.selectedNode.data[k] as string} onChange={e=>p.updateService(k,e.target.value)}><option>Low</option><option>Medium</option><option>High</option></select>:k==="redundancy"?<select value={String(p.selectedNode.data[k])} onChange={e=>p.updateService(k,e.target.value==="true")}><option value="true">Enabled</option><option value="false">Disabled</option></select>:k==="type"?<input value={p.selectedNode.data[k] as string} onChange={e=>p.updateService(k,e.target.value)}/>:<input type={typeof p.selectedNode.data[k]==="number"?"number":"text"} value={p.selectedNode.data[k] as any} onChange={e=>p.updateService(k,typeof p.selectedNode.data[k]==="number"?Number(e.target.value):e.target.value)}/>}</label>)}
  <div className="detail-health"><span>Health</span><b className="healthy-text">{p.selectedNode.data.health}</b></div><div className="detail-actions"><button onClick={()=>p.setNodes(p.nodes.filter((n:any)=>n.id!==p.selected))}>Delete</button><button onClick={()=>p.addComponent(p.selectedNode.data.type)}>Duplicate</button></div>
  </>:<div className="empty-details"><Boxes size={25}/><h3>Select a service</h3><p>Click a node to inspect and edit its architecture properties.</p></div>}</div>
 </div>
 </section>
}

function AnalysisPage({analysis,runAnalysis,go,nodes,edges,faultCount,datasetName}:{analysis:boolean,runAnalysis:()=>void,go:(p:string)=>void,nodes:FVNode[],edges:Edge[],faultCount:number,datasetName:string}) {
 const issues=buildArchitectureIssues(nodes,edges);
 return <section className="page"><PageHeader eyebrow="ASSESSMENT" title="Pre-Deployment Analysis" desc="Identify risks across every component and dependency in the current architecture."><button className="primary" onClick={runAnalysis}><Play size={16}/> Run Analysis</button></PageHeader>
 {!analysis?<div className="analysis-progress panel"><div className="spinner"><Activity size={23}/></div><h2>Ready to analyse</h2><p>Review redundancy, criticality, dependency concentration and failure exposure across the complete architecture.</p><button className="primary" onClick={runAnalysis}>Start Analysis</button></div>:
 <><div className="complete-banner"><div><ShieldCheck size={23}/><div><b>Analysis Complete</b><span>Assessment generated across all {nodes.length} components and {edges.length} dependencies.</span></div></div><button className="link-btn" onClick={()=>go("Issues & Risks")}>View all issues <ChevronRight size={15}/></button></div>
 <div className="analysis-stats"><div><span>Services</span><b>{nodes.length}</b></div><div><span>Dependencies</span><b>{edges.length}</b></div><div><span>Report Faults</span><b>{faultCount}</b></div><div><span>Critical Services</span><b>{nodes.filter(n=>n.data.criticality==="High").length}</b></div></div>{datasetName&&<div className="complete-banner"><div><FileSpreadsheet size={21}/><div><b>{datasetName}</b><span>{faultCount} fault / error record{faultCount===1?"":"s"} detected in the latest analyzed report.</span></div></div><button className="link-btn" onClick={()=>go("Data Input")}>Open report <ChevronRight size={15}/></button></div>}<IssuesList go={go} issues={issues}/></>}
 </section>
}

function IssuesList({go,issues}:{go:(p:string)=>void,issues:string[][]}) {
 return <div className="panel issues-panel"><div className="panel-title"><span>Detected Issues & Conditions</span><span className="muted">{issues.length} components reviewed</span></div>{issues.map(i=><button className="issue-row" key={i[1]} onClick={()=>go("Issues & Risks")}><span className={`severity ${i[0].toLowerCase()}`}>{i[0]}</span><div><b>{i[1]}</b><strong>{i[2]}</strong><p>{i[3]}</p></div><ChevronRight size={18}/></button>)}</div>
}

function IssuesPage({go,nodes,edges}:{go:(p:string)=>void,nodes:FVNode[],edges:Edge[]}) {
 const [filter,setFilter]=useState("All"); const rows=buildArchitectureIssues(nodes,edges); const shown=rows.filter(r=>filter==="All"||r[0]===filter.toUpperCase());
 return <section className="page"><PageHeader eyebrow="RISK REGISTER" title="Issues & Risks" desc="Review findings across the complete architecture rather than a single payment scenario."/><div className="filter-bar">{["All","Critical","High","Medium","Low"].map(x=><button className={filter===x?"selected":""} onClick={()=>setFilter(x)} key={x}>{x}</button>)}</div><div className="table-wrap panel"><table><thead><tr><th>Severity</th><th>Service</th><th>Issue</th><th>Potential Impact</th><th>Recommendation</th><th>Status</th></tr></thead><tbody>{shown.map(r=><tr key={r[1]}><td><span className={`severity ${r[0].toLowerCase()}`}>{r[0]}</span></td><td><b>{r[1]}</b></td><td>{r[2]}</td><td>{r[3]}</td><td>{r[4]}</td><td><button className="status-open" onClick={()=>go("Simulation")}>{r[5]}</button></td></tr>)}</tbody></table></div></section>
}

function SimulationPage({sim,setSim,simulation,setSimulation,simOutcome,setSimOutcome,autoResults,autoRunning,autoBest,runSimulation,runAllSimulations,nodes,edges,allNodes,setPage}:{sim:any,setSim:any,simulation:boolean,setSimulation:(value:boolean)=>void,simOutcome:SimulationOutcome|null,setSimOutcome:(value:SimulationOutcome|null)=>void,autoResults:{service:string;outcome:SimulationOutcome}[],autoRunning:boolean,autoBest:{service:string;outcome:SimulationOutcome}|null,runSimulation:()=>void,runAllSimulations:()=>void,nodes:FVNode[],edges:Edge[],allNodes:FVNode[],setPage:(p:string)=>void}) {
 const failedName=simOutcome?.failed || allNodes.find(n=>n.id===sim.service)?.data.name || "Selected Service";
 const [simulationReportOpen,setSimulationReportOpen]=useState(false);
 return <section className="page simulation-page"><PageHeader eyebrow="WHAT-IF ENGINE" title="Failure Simulation" desc="Run a manual what-if scenario or automatically evaluate failure propagation for every architecture component."><button className="secondary" onClick={runAllSimulations} disabled={autoRunning}>{autoRunning?<><RefreshCw size={16}/> Evaluating all components...</>:<><Zap size={16}/> Auto-Simulate All Components</>}</button></PageHeader><div className="simulation-grid"><div className="panel sim-controls"><div className="panel-label">MANUAL SCENARIO</div><label className="field"><span>Service</span><select value={sim.service} onChange={e=>{setSim({...sim,service:e.target.value});setSimulation(false);setSimOutcome(null);}}>{allNodes.map(n=><option value={n.id} key={n.id}>{n.data.name}</option>)}</select></label><label className="field"><span>Failure Type</span><select value={sim.failure} onChange={e=>setSim({...sim,failure:e.target.value})}><option>Service Down</option><option>Timeout</option><option>Network Failure</option><option>Database Failure</option><option>Dependency Failure</option></select></label><label className="field"><span>Severity</span><select value={sim.severity} onChange={e=>setSim({...sim,severity:e.target.value})}><option>Low</option><option>Medium</option><option>High</option></select></label><button className="primary full" onClick={()=>{if(runSimulation())setSimulationReportOpen(true);}}><Play size={16}/> Run Selected Scenario</button>{simulation&&simOutcome&&<div className="propagation"><div className="panel-label">PROPAGATION PATH</div><div className="path-wrap"><b>{failedName}</b>{simOutcome.direct.map(x=><span key={x}><ChevronRight size={15}/><b>{x}</b></span>)}{simOutcome.indirect.map(x=><span key={x}><ChevronRight size={15}/><b>{x}</b></span>)}</div><p>{simOutcome.affectedCount ? `The simulated failure reaches ${simOutcome.affectedCount} other component${simOutcome.affectedCount===1?"":"s"} through the dependency graph.` : "No downstream component is reachable from this failure point."}</p></div>}</div>
 <div className="panel sim-canvas"><div className="panel-title"><span>{simulation?"After Simulation":"Architecture Baseline"}</span>{simulation&&<div className="legend"><span><i className="dot red"/>Failed</span><span><i className="dot orange"/>Affected</span><span><i className="dot yellow"/>Indirect</span><span><i className="dot green"/>Unaffected</span></div>}</div><div className="simulation-flow"><ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{padding:0.22,maxZoom:1.15}} minZoom={0.15} maxZoom={1.5}><Background gap={18}/><Controls/><MiniMap/></ReactFlow></div></div></div>
 {simulation&&simOutcome&&<div className="outcome-grid"><div className="panel"><div className="panel-title"><span>Simulation Outcome</span><span className={`pill ${sim.severity.toLowerCase()}`}>{sim.severity} impact</span></div><div className="outcome"><div><span>Failed Component</span><b>{simOutcome.failed}</b></div><div><span>Failure Type</span><b>{sim.failure}</b></div><div><span>Severity</span><b>{sim.severity}</b></div><div><span>Directly Affected</span><b>{simOutcome.direct.length?simOutcome.direct.join(" · "):"None"}</b></div><div><span>Indirectly Affected</span><b>{simOutcome.indirect.length?simOutcome.indirect.join(" · "):"None"}</b></div><div><span>Unaffected</span><b>{simOutcome.unaffected.length?simOutcome.unaffected.join(" · "):"None"}</b></div><div><span>Propagation Depth</span><b>{simOutcome.depth}</b></div><div><span>Total Components Affected</span><b>{simOutcome.affectedCount}</b></div></div></div><div className="panel score-stack"><div className="panel-title"><span>Assessment Impact</span><button className="link-btn" onClick={()=>setPage("Resilience")}>View factors</button></div><div className="impact-score"><Gauge/><span>Health</span><b>{simOutcome.health}/100</b></div><div className="impact-score"><AlertTriangle/><span>Risk</span><b>{simOutcome.risk}/100</b></div><div className="impact-score"><ShieldCheck/><span>Resilience</span><b>{simOutcome.resilience}/100</b></div></div></div>}
 {autoResults.length>0&&<div className="panel auto-sim-results"><div className="panel-title"><span>Automatic Full-Architecture Simulation</span><span className="pill good">{autoResults.length} components evaluated</span></div><div className="table-wrap"><table><thead><tr><th>Failed Component</th><th>Direct</th><th>Indirect</th><th>Total Affected</th><th>Risk</th><th>Resilience</th></tr></thead><tbody>{autoResults.map(r=><tr key={r.service}><td><b>{r.service}</b></td><td>{r.outcome.direct.length}</td><td>{r.outcome.indirect.length}</td><td>{r.outcome.affectedCount}</td><td>{r.outcome.risk}/100</td><td>{r.outcome.resilience}/100</td></tr>)}</tbody></table></div></div>}{autoBest&&<div className="panel auto-best"><div><span className="panel-label">HIGHEST-IMPACT SCENARIO</span><b>{autoBest.service}</b><p>This component produced the highest simulated risk for the selected failure type and severity.</p></div><div className="auto-best-score"><span>Risk</span><b>{autoBest.outcome.risk}/100</b></div></div>}
 {simulationReportOpen&&simulation&&simOutcome&&<div className="modal-backdrop report-backdrop" onClick={()=>setSimulationReportOpen(false)}><div className="modal assessment-modal" role="dialog" aria-modal="true" aria-labelledby="simulation-report-title" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><h2 id="simulation-report-title">Failure Simulation Report</h2><p>{simOutcome.failed} · {sim.failure} · {sim.severity} severity</p></div><button aria-label="Close simulation report" onClick={()=>setSimulationReportOpen(false)}><X size={18}/></button></div><div className="assessment-report"><div className="assessment-summary"><span className={`pill ${sim.severity.toLowerCase()}`}>{sim.severity} impact</span><h3>{simOutcome.failed}</h3><p>The simulated {sim.failure.toLowerCase()} reaches {simOutcome.affectedCount} downstream component(s), across propagation depth {simOutcome.depth}.</p><div className="assessment-metrics"><div><span>Health score</span><b>{simOutcome.health}/100</b></div><div><span>Risk score</span><b>{simOutcome.risk}/100</b></div><div><span>Resilience score</span><b>{simOutcome.resilience}/100</b></div></div></div><section><h3>Failure breakdown</h3><p><b>Failed:</b> {simOutcome.failed}</p><p><b>Directly affected ({simOutcome.direct.length}):</b> {simOutcome.direct.join(", ")||"None"}</p><p><b>Indirectly affected ({simOutcome.indirect.length}):</b> {simOutcome.indirect.join(", ")||"None"}</p><p><b>Unaffected ({simOutcome.unaffected.length}):</b> {simOutcome.unaffected.join(", ")||"None"}</p></section><section><h3>Potential impact</h3><p>Impact is estimated from the current dependency graph, configured component criticality, redundancy and selected severity. This is a what-if simulation, not live production telemetry.</p></section><section><h3>Recommended actions</h3><p>Verify health checks and alerting; test failover for {simOutcome.failed}; inspect direct dependants; confirm timeout, retry and circuit-breaker behaviour; and run a recovery test before returning the component to service.</p></section><p className="assessment-disclaimer">Simulation scores are rule-based architecture estimates, not calibrated probabilities. Confidence cannot be inferred from this graph alone.</p></div><div className="assessment-footer"><button className="secondary" onClick={()=>setSimulationReportOpen(false)}>Close report</button></div></div></div>}

 {simulationReportOpen&&simulation&&simOutcome&&<div className="modal-backdrop report-backdrop" onClick={()=>setSimulationReportOpen(false)}><div className="modal assessment-modal" role="dialog" aria-modal="true" aria-labelledby="simulation-report-title" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><h2 id="simulation-report-title">Failure Simulation Report</h2><p>{simOutcome.failed} · {sim.failure} · {sim.severity} severity</p></div><button aria-label="Close simulation report" onClick={()=>setSimulationReportOpen(false)}><X size={18}/></button></div><div className="assessment-report"><div className="assessment-summary"><span className={`pill ${sim.severity.toLowerCase()}`}>{sim.severity} impact</span><h3>{simOutcome.failed}</h3><p>The simulated {sim.failure.toLowerCase()} reaches {simOutcome.affectedCount} downstream component(s), across propagation depth {simOutcome.depth}.</p><div className="assessment-metrics"><div><span>Health score</span><b>{simOutcome.health}/100</b></div><div><span>Risk score</span><b>{simOutcome.risk}/100</b></div><div><span>Resilience score</span><b>{simOutcome.resilience}/100</b></div></div></div><section><h3>Failure breakdown</h3><p><b>Failed:</b> {simOutcome.failed}</p><p><b>Directly affected ({simOutcome.direct.length}):</b> {simOutcome.direct.join(", ")||"None"}</p><p><b>Indirectly affected ({simOutcome.indirect.length}):</b> {simOutcome.indirect.join(", ")||"None"}</p><p><b>Unaffected ({simOutcome.unaffected.length}):</b> {simOutcome.unaffected.join(", ")||"None"}</p></section><section><h3>Potential impact</h3><p>Impact is estimated from the current dependency graph, configured component criticality, redundancy and selected severity. This is a what-if simulation, not live production telemetry.</p></section><section><h3>Recommended actions</h3><p>Verify health checks and alerting; test failover for {simOutcome.failed}; inspect direct dependants; confirm timeout, retry and circuit-breaker behaviour; and run a recovery test before returning the component to service.</p></section><p className="assessment-disclaimer">Simulation scores are rule-based architecture estimates, not calibrated probabilities. Confidence cannot be inferred from this graph alone.</p></div><div className="assessment-footer"><button className="secondary" onClick={()=>setSimulationReportOpen(false)}>Close report</button></div></div></div>}

 </section>
}

function ResiliencePage() {
 return <section className="page"><PageHeader eyebrow="RESILIENCE" title="Health, Risk & Resilience" desc="Understand what contributes to the current assessment scores."/><div className="score-grid"><div className="score-card"><div className="score-top"><span>Health</span><Gauge/></div><strong>78<small>/100</small></strong><span className="muted">Healthy baseline with failure exposure</span></div><div className="score-card"><div className="score-top"><span>Risk</span><AlertTriangle/></div><strong>64<small>/100</small></strong><span className="muted">Moderate-to-high review priority</span></div><div className="score-card"><div className="score-top"><span>Resilience</span><ShieldCheck/></div><strong>71<small>/100</small></strong><span className="muted">Moderate resilience</span></div></div><div className="factor-grid">{[["Dependency Resilience","Medium","Several paths converge on critical services."],["Fault Isolation","Medium","Failure can propagate across dependent layers."],["Redundancy","Good","Most critical services use multiple instances."],["Critical Service Protection","Medium","Payment remains a high-impact dependency."],["Failure Propagation","Medium","Observed propagation depth is 2 in the demo scenario."]].map(f=><div className="panel factor" key={f[0]}><div><b>{f[0]}</b><span className={`pill ${f[1].toLowerCase()}`}>{f[1]}</span></div><p>{f[2]}</p></div>)}</div></section>
}

function HistoryPage({history}:{history:any[]}) {
 return <section className="page"><PageHeader eyebrow="AUDIT TRAIL" title="Simulation History" desc="Review previous what-if scenarios and their assessment outcomes."/><div className="table-wrap panel"><table><thead><tr><th>Date</th><th>Service</th><th>Failure</th><th>Severity</th><th>Affected</th><th>Risk</th><th>Resilience</th></tr></thead><tbody>{history.map((r,i)=><tr key={i}><td>{r.date}</td><td><b>{r.service}</b></td><td>{r.failure}</td><td><span className={`severity ${r.severity.toLowerCase()}`}>{r.severity}</span></td><td>{r.affected}</td><td>{r.risk}/100</td><td>{r.resilience}/100</td></tr>)}</tbody></table></div></section>
}

function ReportPage({exportArchitecture,sim,simOutcome,autoResults,autoBest,nodes,edges}:{exportArchitecture:()=>void,sim:any,simOutcome:SimulationOutcome|null,autoResults:{service:string;outcome:SimulationOutcome}[],autoBest:{service:string;outcome:SimulationOutcome}|null,nodes:FVNode[],edges:Edge[]}) {
 const failed=simOutcome?.failed || "No scenario executed";
 return <section className="page"><PageHeader eyebrow="REPORTING" title="Pre-Deployment Assessment Report" desc="A presentation-ready summary that updates from the latest architecture and simulation results."><button className="primary" onClick={exportArchitecture}><Download size={16}/> Export Architecture</button></PageHeader><div className="report"><div className="report-cover"><div className="brand-mark large"><Activity size={27}/></div><div className="eyebrow">FAULTVISION AI</div><h2>PRE-DEPLOYMENT<br/>ARCHITECTURE ASSESSMENT</h2><p>Architecture risk, failure and resilience assessment</p><span>{new Date().toLocaleDateString("en-IN",{day:"2-digit",month:"long",year:"numeric"})} · Live Prototype Report</span></div><div className="report-body"><h3>1. Executive Assessment</h3><p>FaultVision evaluates architecture dependencies and the selected what-if scenario. This report is generated from the current simulation instead of a fixed payment-service result.</p><div className="report-metrics"><div><span>Health</span><b>{simOutcome?.health ?? "—"}</b></div><div><span>Risk</span><b>{simOutcome?.risk ?? "—"}</b></div><div><span>Resilience</span><b>{simOutcome?.resilience ?? "—"}</b></div></div><h3>2. Architecture Scope</h3><ul><li><b>Components reviewed:</b> {autoResults.length || initialNodes.length}</li><li><b>Dependency relationships:</b> {edges.length}</li><li><b>Critical components:</b> {nodes.filter(n=>n.data.criticality==="High").length}</li><li><b>Simulation mode:</b> Manual scenario or automatic all-component evaluation.</li></ul><h3>3. Latest Failure Scenario</h3><p><b>{failed}</b> / {sim.failure} / {sim.severity} severity. {simOutcome ? `${simOutcome.affectedCount} downstream component${simOutcome.affectedCount===1?"":"s"} are affected, with a propagation depth of ${simOutcome.depth}.` : "Run a simulation to populate this section."}</p>{autoBest&&<><h3>4. Automatic Full-Architecture Sweep</h3><p>The system evaluated <b>{autoResults.length}</b> components automatically. The highest-impact scenario was <b>{autoBest.service}</b> with a risk score of <b>{autoBest.outcome.risk}/100</b>, affecting <b>{autoBest.outcome.affectedCount}</b> downstream components.</p></>}<h3>5. Risk & Mitigation Considerations</h3><p>The assessment considers dependency concentration, redundancy, criticality and failure propagation. Mitigations may include replication, circuit breakers, timeout controls, isolation boundaries and graceful degradation.</p><h3>6. Deployment Readiness</h3><div className="report-readiness"><AlertTriangle size={20}/><div><b>{simOutcome ? "REVIEW REQUIRED" : "READY FOR SCENARIO"}</b><span>{simOutcome ? "Review the latest simulation impact and architectural risks before deployment." : "Execute a simulation to populate the report with current evidence."}</span></div></div></div></div></section>
}

function SettingsPage() {
 return <section className="page"><PageHeader eyebrow="CONFIGURATION" title="Settings" desc="Prototype configuration and assessment behaviour."/><div className="settings-grid"><div className="panel setting"><div><b>Assessment Mode</b><span>Backend-connected assessment</span></div><select><option>Prototype / Demo</option></select></div><div className="panel setting"><div><b>Deployment Actions</b><span>Automatic deployment is disabled by design.</span></div><span className="pill low">Disabled</span></div></div></section>
}

export default App;
