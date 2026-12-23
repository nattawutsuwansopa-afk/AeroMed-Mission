import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const source=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const nodes={},db=new Map();
const classList=()=>({add(){},remove(){},toggle(){},contains(){return false;}});
const makeNode=()=>({value:'',innerHTML:'',textContent:'',disabled:false,checked:false,hidden:false,open:false,files:[],dataset:{},style:{},classList:classList(),close(){this.open=false;},showModal(){this.open=true;},click(){},focus(){},setAttribute(){},addEventListener(){},insertAdjacentHTML(){},querySelectorAll(){return[];},querySelector(){return makeNode();},closest(){return null;},appendChild(){},remove(){}});
const windowStub={aeroCloud:null,addEventListener(){}};
const body=makeNode();
const documentStub={
  body,
  createElement:()=>makeNode(),
  querySelector:s=>nodes[s]??=makeNode(),
  querySelectorAll:()=>[],
  getElementById:id=>nodes['#'+id]??=makeNode(),
  addEventListener(){},
  visibilityState:'visible'
};
const c=vm.createContext({
  crypto,
  alert:msg=>{throw Error(msg)},
  confirm:()=>true,
  setTimeout,clearTimeout,setInterval,clearInterval,
  Blob,FormData,
  URL:{createObjectURL:()=>'',revokeObjectURL(){}},
  window:windowStub,
  navigator:{onLine:true},
  document:documentStub,
  localStorage:{getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)}
});
vm.runInContext(source('config.js'),c);
vm.runInContext('config.demo=true; config.storageKey="mission-test-v1";',c);
vm.runInContext(source('core.js'),c);
vm.runInContext(source('roster-import.js'),c);
vm.runInContext(source('app.js'),c);
const run=code=>vm.runInContext(code,c);

assert.equal(run('shown.length'),1);
assert.equal(run("assignmentHistoryRows('งานตัวอย่าง').length"),1);
assert.equal(run("assignmentConflict('p1',day(2),day(3)).id"),'a0');
assert.equal(run("assignmentConflict('p1',day(0),day(1),'a0')"),undefined);
assert.equal(run("missionDurationSuffix('2026-11-24','2026-11-28')"),' · จำนวน 5 วัน 4 คืน');
assert.equal(run("assignmentStatus(state.assignments[0]).key"),'active');
run("switchTab('history')");
nodes['#all'].onclick();
assert.equal(run('picked.size'),1);
const doc=run("assignmentPrintDocument(shown,'ทดสอบ','portrait',true)");
assert(doc.includes('งานตัวอย่าง 2') && !doc.includes('งานตัวอย่าง 1') && doc.includes('เจ้าหน้าที่ตัวอย่าง ข'));
run("save('personnel',{id:'extra',name:'ทดสอบ',position:'เจ้าหน้าที่',department:'อื่น ๆ',order:5,unavailablePeriods:[{startDate:day(4),endDate:day(5),reason:'อบรม'}]})");
assert.equal(JSON.parse([...db.values()][0]).personnel.length,5);
assert.equal(run("assignmentConflict('extra',day(4),day(4)).dateBlock"),true);
run("switchTab('people')");
assert(nodes['#list'].innerHTML.includes('ทดสอบ'));
run("config.demo=false");
assert.equal(run("initial().personnel.length"),0);
const merged=run("mergeStates({personnel:[{id:'p',name:'เก่า',updatedAt:'2026-01-01T00:00:00Z'}],assignments:[]},{personnel:[{id:'p',name:'ใหม่',updatedAt:'2026-01-02T00:00:00Z'}],assignments:[]}).personnel[0].name");
assert.equal(merged,'ใหม่');
console.log('PASS: dates, conflicts, unavailable periods, history, selection, printing, storage, departments, blank start, sync merge');

assert(source('index.html').includes('capture="environment"'));
assert(source('document-import.js').includes('extractImage'));
assert(source('supabase-schema.sql').includes("'image/jpeg'"));
console.log('PASS: image/camera import wiring');


const rosterCsv="ยศ,ชื่อ,นามสกุล,ตำแหน่ง,แผนก\nร.อ.,สมชาย,ใจดี,นักบิน,ปฏิบัติการ\n,สมหญิง,สุขดี,พยาบาล,เวชศาสตร์การบิน";
const rosterRows=run("window.aeroRosterImporter.parseDelimited("+JSON.stringify(rosterCsv)+")");
assert.equal(rosterRows.length,2);
assert.equal(rosterRows[0].name,'ร.อ. สมชาย ใจดี');
assert.equal(rosterRows[1].department,'เวชศาสตร์การบิน');
assert(source('index.html').includes('rosterImportDialog'));
assert(source('index.html').includes('settingsDialog'));
assert(source('supabase-schema.sql').includes('update_workspace_name'));
assert(source('sw.js').includes("'./roster-import.js'"));
console.log('PASS: bulk roster import, organization settings and PWA wiring');
