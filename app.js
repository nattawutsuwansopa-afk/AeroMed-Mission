'use strict';
const $=s=>document.querySelector(s), form=$('#editor'), modal=$('#editorDialog'), search=$('#search');
const thaiDays=['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'].map(x=>'วัน'+x);
const thaiMonths=Array.from({length:12},(_,i)=>new Date(2025,i,1).toLocaleString('th-TH',{month:'long'}));
const missionCategoryLabels={unit:'ภารกิจของหน่วย',other:'อื่น ๆ'};
const missionCategoryOf=m=>m.missionCategory||'unit';
const escapeHTML=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const h=escapeHTML, showToast=msg=>alert(msg);
const canPermission=(key,level)=>key==='assignments' && level===1;
const cloud=window.aeroCloud;
let storageKey=config.storageKey;
const day=n=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(new Date(Date.now()+n*86400000));
const uid=()=>crypto.randomUUID();

function initial(){
  const personnel=config.demo?['ก','ข','ค','ง'].map((s,i)=>({id:'p'+i,name:'เจ้าหน้าที่ตัวอย่าง '+s,position:'เจ้าหน้าที่',department:config.departments[i%config.departments.length],order:i+1,unavailablePeriods:[]})):[];
  const assignments=config.demo?[0,-8].map((n,i)=>({id:'a'+i,title:'งานตัวอย่าง '+(i+1),location:'อาคารตัวอย่าง',leaderId:'p0',staffIds:['p1'],amount:0,startDate:day(n),endDate:day(n+2),missionCategory:'unit',createdByName:'ผู้ใช้ตัวอย่าง'})):[];
  return {personnel,assignments};
}
function normalizeState(value){
  const base=value&&typeof value==='object'?value:{};
  return {
    ...base,
    personnel:Array.isArray(base.personnel)?base.personnel.map((p,i)=>({...p,order:Number.isFinite(p.order)?p.order:i+1,unavailablePeriods:Array.isArray(p.unavailablePeriods)?p.unavailablePeriods:[]})):[],
    assignments:Array.isArray(base.assignments)?base.assignments.map(m=>({...m,staffIds:Array.isArray(m.staffIds)?m.staffIds:[],missionCategory:m.missionCategory||'unit'})):[],
    settings:{...(base.settings||{}),unitName:(base.settings||{}).unitName||config.unit,logoDataUrl:(base.settings||{}).logoDataUrl||''}
  };
}
let state,raw,tab='active',picked=new Set(),shown=[],statusFilter='all',historyMonth='';
try{
  raw=localStorage.getItem(storageKey);
  state=normalizeState(raw===null?initial():JSON.parse(raw));
  if(raw===null){raw=JSON.stringify(state);localStorage.setItem(storageKey,raw);}
}catch(e){alert('เปิดข้อมูลไม่ได้ กรุณาตรวจสิทธิ์จัดเก็บข้อมูลในเบราว์เซอร์');throw e;}

function commit(next,{syncCloud=true,skipConflict=false}={}){
  try{
    if(!skipConflict&&localStorage.getItem(storageKey)!==raw){alert('ข้อมูลเปลี่ยนจากหน้าต่างอื่น กรุณาโหลดหน้าใหม่ก่อนบันทึก');return false;}
    const normalized=normalizeState(next),json=JSON.stringify(normalized);localStorage.setItem(storageKey,json);raw=json;state=normalized;applyBranding();
    const status=$('#storageStatus');if(status)status.textContent='บันทึกในอุปกรณ์ล่าสุด '+new Intl.DateTimeFormat('th-TH',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Bangkok'}).format(new Date());
    if(syncCloud&&cloud?.enabled&&cloud.user&&cloud.workspace)cloud.queuePush(state);
    return true;
  }catch(e){alert('บันทึกไม่ได้ โปรดตรวจพื้นที่จัดเก็บข้อมูลของเบราว์เซอร์');return false;}
}
function switchStorage(workspaceId){
  const nextKey=workspaceId?config.storageKey+':workspace:'+workspaceId:config.storageKey;
  if(nextKey===storageKey)return;
  storageKey=nextKey;
  const cached=localStorage.getItem(storageKey);
  if(cached!==null){raw=cached;state=normalizeState(JSON.parse(cached));}
  else{raw=JSON.stringify(state);localStorage.setItem(storageKey,raw);}
  picked.clear();search.value='';applyBranding();render();
}
function stateEmpty(value){const v=normalizeState(value);return !v.personnel.length&&!v.assignments.length;}
function mergeRows(first=[],second=[]){
  const map=new Map(first.map(row=>[row.id,row]));
  for(const row of second){
    const old=map.get(row.id);if(!old){map.set(row.id,row);continue;}
    const a=Date.parse(old.updatedAt||old.createdAt||0)||0,b=Date.parse(row.updatedAt||row.createdAt||0)||0;
    if(b>=a)map.set(row.id,row);
  }
  return [...map.values()];
}
function mergeStates(remote,local){
  const r=normalizeState(remote),l=normalizeState(local);
  return normalizeState({...r,...l,settings:{...r.settings,...l.settings},personnel:mergeRows(r.personnel,l.personnel),assignments:mergeRows(r.assignments,l.assignments)});
}
function save(key,row){
  const next={...state,[key]:state[key].filter(x=>x.id!==row.id).concat(row)};
  if(!commit(next))return false;
  modal.close();search.value='';picked.clear();render();return true;
}
function today(){return day(0);}
function orderedAllPersonnel(){
  return (state.personnel||[]).map((person,index)=>({person,rank:Number.isFinite(person.order)?person.order:index+1,index})).sort((a,b)=>a.rank-b.rank||a.index-b.index).map(x=>x.person);
}
function assignmentStatus(item,date=today()){
  if(item.endDate===date && item.startDate<=date)return {key:'today',label:'สิ้นสุดวันนี้'};
  if(item.startDate<=date && item.endDate>=date)return {key:'active',label:'กำลังปฏิบัติ'};
  if(item.startDate>date)return {key:'upcoming',label:'ล่วงหน้า'};
  return {key:'history',label:'เสร็จแล้ว'};
}
function summaryData(){
  const date=today(),people=orderedPersonnel(),visible=(state.assignments||[]).filter(m=>assignmentIsVisible(m,date));
  const current=visible.filter(m=>m.startDate<=date&&m.endDate>=date),busyToday=new Set(current.flatMap(assignmentPeople));
  const unavailableToday=new Set(people.filter(p=>personnelDateBlock(p,date,date)).map(p=>p.id));
  const freeToday=people.filter(p=>!busyToday.has(p.id)&&!unavailableToday.has(p.id));
  const amount=visible.reduce((sum,m)=>sum+(Number(m.amount)||0),0);
  return {people,visible,current,busyToday,freeToday,amount};
}
function renderSummary(){
  const box=$('#summary');if(!box)return;
  const data=summaryData();
  const items=[
    ['people','ข้าราชการทั้งหมด',data.people.length+' คน','รายชื่อที่พร้อมจัดชุดภารกิจ','◎'],
    ['calendar','ภารกิจปัจจุบัน / ล่วงหน้า',data.visible.length+' ภารกิจ','วงเงินรวม '+formatMoney(data.amount)+' บาท','▣'],
    ['mission','กำลังปฏิบัติภารกิจวันนี้',data.busyToday.size+' คน','จาก '+data.current.length+' ภารกิจ','▰'],
    ['ready','พร้อมใช้งานวันนี้',data.freeToday.length+' คน','ไม่ติดภารกิจ และไม่มีช่วงไม่พร้อม','✓']
  ];
  box.innerHTML=items.map(x=>'<article class="summary-card summary-'+x[0]+'"><div class="summary-icon" aria-hidden="true">'+h(x[4])+'</div><div class="summary-copy"><span>'+h(x[1])+'</span><b>'+h(x[2])+'</b><small>'+h(x[3])+'</small></div></article>').join('');
}
function renderLastActivity(){
  const rows=[...(state.assignments||[]),...(state.personnel||[])];
  const latest=rows.map(x=>({item:x,time:Date.parse(x.updatedAt||x.createdAt||0)||0})).sort((a,b)=>b.time-a.time)[0];
  const text=$('#lastActivityText'),time=$('#lastActivityTime');if(!text||!time)return;
  if(!latest?.time){text.textContent='ยังไม่มีการแก้ไขข้อมูล';time.textContent='—';return;}
  const isMission=Object.prototype.hasOwnProperty.call(latest.item,'startDate');
  text.textContent=isMission?'อัปเดตภารกิจ: '+(latest.item.title||'ไม่ระบุชื่อ'):'อัปเดตรายชื่อ: '+(latest.item.name||'ไม่ระบุชื่อ');
  time.textContent=new Intl.DateTimeFormat('th-TH',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Bangkok'}).format(new Date(latest.time));
}
function emptyMarkup(title,detail){return '<div class="empty-state"><b>'+h(title)+'</b><span>'+h(detail)+'</span></div>';}
function render(){
  renderSummary();renderLastActivity();
  document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(tab===b.dataset.tab)));
  const q=search.value.trim().toLocaleLowerCase('th-TH'),tools=$('#tools'),list=$('#list');
  if(tab==='people'){
    list.className='content-grid people-grid';
    tools.innerHTML='<button type="button" id="bulkRosterBtn">นำเข้ารายชื่อ</button><button class="primary" type="button" onclick="editPerson()">+ เพิ่มรายชื่อ</button>';
    const bulkRosterBtn=$('#bulkRosterBtn');if(bulkRosterBtn)bulkRosterBtn.onclick=openRosterImporter;
    const people=orderedAllPersonnel().filter(p=>p.active!==false&&[p.name,p.position,p.department].join(' ').toLocaleLowerCase('th-TH').includes(q));
    $('#count').textContent=people.length+' คน';
    const departments=[...new Set(people.map(p=>p.department||'ไม่ระบุแผนก'))];
    list.innerHTML=departments.map(d=>{const group=people.filter(p=>(p.department||'ไม่ระบุแผนก')===d);return '<article class="people-group"><h3><span>'+h(d)+'</span><span>'+group.length+' คน</span></h3><ul class="people-list">'+group.map(p=>'<li><button class="person-button" type="button" data-person="'+h(p.id)+'"><span><span class="person-name">'+h(p.name)+'</span><span class="person-sub">'+h(p.position||'ไม่ระบุตำแหน่ง')+'</span>'+((p.unavailablePeriods||[]).map(x=>'<span class="period-chip">ไม่พร้อม '+h(formatThaiDate(x.startDate,true))+' – '+h(formatThaiDate(x.endDate,true))+'</span>').join(''))+'</span><span class="person-chevron">›</span></button></li>').join('')+'</ul></article>';}).join('')||emptyMarkup('ยังไม่มีรายชื่อข้าราชการ','กด “เพิ่มรายชื่อ” เพื่อเริ่มจัดทำบัญชีกำลังพล');
    return;
  }

  if(tab==='history'){
    shown=assignmentHistoryRows(q,historyMonth);
    tools.innerHTML='<label class="history-month">เดือน <input id="historyMonth" type="month" value="'+h(historyMonth)+'"></label><button id="all" type="button">เลือกทั้งหมด</button><button id="none" type="button">ยกเลิกเลือก</button><button class="primary" id="print" type="button">พิมพ์ที่เลือก</button>';
    const month=$('#historyMonth');if(month)month.onchange=()=>{historyMonth=month.value;picked.clear();render();};
  }else{
    shown=(state.assignments||[]).filter(m=>assignmentIsVisible(m)&&[m.title,m.location,m.note,...assignmentPeople(m).map(personnelName)].join(' ').toLocaleLowerCase('th-TH').includes(q)).filter(m=>statusFilter==='all'||assignmentStatus(m).key===statusFilter).sort((a,b)=>String(a.startDate).localeCompare(String(b.startDate)));
    tools.innerHTML='<select id="statusFilter" aria-label="กรองสถานะ"><option value="all">ทุกสถานะ</option><option value="active">กำลังปฏิบัติ</option><option value="today">สิ้นสุดวันนี้</option><option value="upcoming">ล่วงหน้า</option></select><button id="all" type="button">เลือกทั้งหมด</button><button id="none" type="button">ยกเลิกเลือก</button><button class="primary" id="print" type="button">พิมพ์ที่เลือก</button>';
    const filter=$('#statusFilter');if(filter){filter.value=statusFilter;filter.onchange=()=>{statusFilter=filter.value;picked.clear();render();};}
  }
  list.className='content-grid mission-table';
  $('#count').textContent=shown.length+' ภารกิจ';
  const missionHead='<div class="mission-table-head" aria-hidden="true"><span></span><span>ภารกิจ</span><span>สถานที่</span><span>วันที่</span><span>ผู้รับผิดชอบ</span><span>สถานะ</span><span>การดำเนินการ</span></div>';
  const missionRows=shown.map(m=>missionCard(m,tab==='history')).join('');
  list.innerHTML=shown.length?missionHead+missionRows:emptyMarkup(tab==='history'?'ยังไม่มีประวัติที่ตรงกับเงื่อนไข':'ยังไม่มีภารกิจที่ตรงกับเงื่อนไข',tab==='history'?'ลองเปลี่ยนเดือนหรือคำค้นหา':'กด “จัดชุดภารกิจ” เพื่อสร้างรายการใหม่');
  const all=$('#all'),none=$('#none'),print=$('#print');
  if(all)all.onclick=()=>{picked=new Set(shown.map(m=>m.id));sync();};
  if(none)none.onclick=()=>{picked.clear();sync();};
  if(print)print.onclick=()=>openAssignmentPrintPreview(shown.filter(m=>picked.has(m.id)),'รายการที่เลือก',tab==='history');
  sync();
}
function missionCard(m,history){
  const status=history?{key:'history',label:'เสร็จแล้ว'}:assignmentStatus(m);
  const peopleCount=assignmentPeople(m).length,doc=m.sourceDocument,docLabel=documentKindLabel(doc),leader=personnelName(m.leaderId);
  const staff=renderAssignmentStaff(m);
  return '<article class="mission-card mission-row">'+
    '<div class="mission-cell mission-check"><input type="checkbox" data-pick="'+h(m.id)+'" aria-label="เลือก '+h(m.title||'ภารกิจ')+'"></div>'+
    '<div class="mission-cell mission-title-cell"><span class="mission-symbol" aria-hidden="true">✚</span><div><h3>'+h(m.title||'ไม่ระบุชื่อภารกิจ')+'</h3><small>'+h(missionCategoryLabels[missionCategoryOf(m)])+' · '+peopleCount+' คน · '+formatMoney(m.amount)+' บาท</small></div></div>'+
    '<div class="mission-cell mission-location"><span class="cell-icon" aria-hidden="true">⌖</span><span>'+h(m.location||'ไม่ระบุสถานที่')+'</span></div>'+
    '<div class="mission-cell mission-date"><span class="cell-icon" aria-hidden="true">▣</span><span>'+h(formatThaiDate(m.startDate,true))+' – '+h(formatThaiDate(m.endDate,true))+'</span></div>'+
    '<div class="mission-cell mission-leader"><span class="cell-icon" aria-hidden="true">◎</span><span>'+h(leader)+'</span></div>'+
    '<div class="mission-cell mission-status"><span class="status-badge status-'+h(status.key)+'">'+h(status.label)+'</span></div>'+
    '<div class="mission-cell mission-actions"><button type="button" data-edit="'+h(m.id)+'" title="แก้ไขภารกิจ" aria-label="แก้ไขภารกิจ">✎</button>'+(doc?'<button type="button" data-doc="'+h(m.id)+'" title="เปิดเอกสาร" aria-label="เปิดเอกสาร">▤</button>':'')+'</div>'+
    '<details class="mission-row-detail"><summary>รายละเอียดเพิ่มเติม</summary><div class="mission-detail-grid"><div><b>หัวหน้าชุด</b><span>'+h(leader)+'</span>'+(m.participantDetails?.[m.leaderId]?.duty?'<small>'+h(m.participantDetails[m.leaderId].duty)+'</small>':'')+'</div><div><b>กำลังพลร่วมภารกิจ</b>'+staff+'</div>'+(m.note?'<div><b>หมายเหตุ</b><span>'+h(m.note)+'</span></div>':'')+(doc?'<div><b>เอกสารแนบ</b><span class="document-chip">'+h(docLabel)+' · '+h(doc.fileName||'เอกสารคำสั่ง')+(doc.pendingUpload?' · รอซิงค์':'')+'</span></div>':'')+'<div><b>ผู้บันทึก</b><span>'+h(m.createdByName||'-')+(m.updatedByName?' · แก้ไขโดย '+h(m.updatedByName):'')+'</span></div></div></details>'+
    '</article>';
}
function sync(){
  document.querySelectorAll('[data-pick]').forEach(b=>b.checked=picked.has(b.dataset.pick));
  const print=$('#print');if(print){print.disabled=!picked.size;print.textContent='พิมพ์ที่เลือก ('+picked.size+')';}
}
function switchTab(t){tab=t;search.value='';picked.clear();render();}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
search.oninput=()=>{picked.clear();render();};
$('#list').onchange=e=>{const id=e.target.dataset.pick;if(id){if(e.target.checked)picked.add(id);else picked.delete(id);sync();}};
$('#list').onclick=e=>{const target=e.target.closest('[data-person],[data-edit],[data-doc]');if(!target)return;const d=target.dataset;if(d.person)editPerson(d.person);if(d.edit)editTask(d.edit);if(d.doc)openMissionDocument(d.doc);};

function field(label,key,value='',type='text',attrs='required'){
  return '<label>'+h(label)+'<input name="'+h(key)+'" type="'+h(type)+'" value="'+h(value)+'" '+attrs+'></label>';
}
function options(items,selected){return items.map(([id,name])=>'<option value="'+h(id)+'"'+(id===selected?' selected':'')+'>'+h(name)+'</option>').join('');}
function openForm(title,body,submit){
  form.innerHTML='<h2>'+h(title)+'</h2>'+body+'<p id="error" role="alert"></p><div class="buttons"><button type="button" id="close">ยกเลิก</button><button class="primary" type="submit">บันทึก</button></div>';
  $('#close').onclick=()=>modal.close();
  form.onsubmit=async e=>{e.preventDefault();for(const el of form.querySelectorAll('input[required],select[required],textarea[required]'))if(!String(el.value).trim()){el.focus();return fail('กรุณากรอกข้อมูลให้ครบ');}try{const data=new FormData(form);await submit(Object.fromEntries(data),data);}catch(error){fail(error?.message||'บันทึกข้อมูลไม่สำเร็จ');}};
  modal.showModal();
}
function fail(msg){const box=$('#error');if(box)box.textContent=msg;}
function periodRow(period={}){return '<div class="period-row"><label>วันที่เริ่ม<input type="date" data-period-start value="'+h(period.startDate||'')+'" required></label><label>วันที่สิ้นสุด<input type="date" data-period-end value="'+h(period.endDate||'')+'" required></label><label class="reason">เหตุผล<input type="text" data-period-reason value="'+h(period.reason||'')+'" placeholder="เช่น ลา / อบรม / เวร" required></label><button type="button" class="danger remove-period" data-remove-period aria-label="ลบช่วงไม่พร้อม">ลบ</button></div>';}
function editPerson(id){
  if(cloud?.enabled&&cloud.user&&cloud.workspace&&cloud.role==='viewer')return showToast('บัญชีนี้มีสิทธิ์ดูข้อมูลเท่านั้น');
  const p=state.personnel.find(x=>x.id===id)||{};
  const depts=[...new Set([...config.departments,p.department].filter(Boolean))];
  openForm(id?'แก้ไขรายชื่อ':'เพิ่มรายชื่อ',field('ยศ ชื่อ นามสกุล','name',p.name)+field('ตำแหน่ง','position',p.position)+
    '<label>แผนก<select required name="department">'+options(depts.map(d=>[d,d]),p.department||depts[0])+'</select></label><section class="form-section"><h3>ช่วงไม่พร้อมปฏิบัติภารกิจ</h3><p class="form-help">ระบบจะเตือนและไม่ให้จัดบุคคลนี้ในวันที่ทับซ้อนกับช่วงที่บันทึกไว้</p><div id="periods" class="periods">'+(p.unavailablePeriods||[]).map(periodRow).join('')+'</div><button type="button" id="addPeriod">+ เพิ่มช่วงไม่พร้อม</button></section>',
    v=>{
      const periods=[...form.querySelectorAll('.period-row')].map(row=>({startDate:row.querySelector('[data-period-start]').value,endDate:row.querySelector('[data-period-end]').value,reason:row.querySelector('[data-period-reason]').value.trim()}));
      for(const period of periods)if(period.startDate>period.endDate)return fail('ช่วงไม่พร้อม: วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม');
      periods.sort((a,b)=>a.startDate.localeCompare(b.startDate));
      save('personnel',{...p,...v,name:v.name.trim(),position:v.position.trim(),id:id||uid(),order:p.order??(id?state.personnel.indexOf(p)+1:state.personnel.length+1),unavailablePeriods:periods,createdAt:p.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()});
    });
  const periods=$('#periods');
  $('#addPeriod').onclick=()=>{periods.insertAdjacentHTML('beforeend',periodRow());periods.lastElementChild?.querySelector('[data-period-start]')?.focus();};
  periods.onclick=e=>{const button=e.target.closest('[data-remove-period]');if(button)button.closest('.period-row')?.remove();};
}

let rosterImportState={file:null,rows:[]};
function rosterImportMessage(text,success=false){const el=$('#rosterImportMessage');if(el){el.textContent=text||'';el.classList.toggle('success',success);}}
function rosterNorm(name){return window.aeroPdfImporter?.normalizeName?window.aeroPdfImporter.normalizeName(name):String(name||'').toLocaleLowerCase('th-TH').replace(/[\s.,()\-]/g,'');}
function rosterExisting(name){const n=rosterNorm(name);return (state.personnel||[]).find(p=>rosterNorm(p.name)===n);}
function rosterRowMarkup(row={}){
  const existing=rosterExisting(row.name),checked=!existing||$('#rosterDuplicateMode')?.value==='update';
  return '<tr data-roster-row><td><input type="checkbox" data-roster="include"'+(checked?' checked':'')+'></td><td><input data-roster="name" value="'+h(row.name||'')+'" placeholder="ยศ ชื่อ นามสกุล"></td><td><input data-roster="position" value="'+h(row.position||'')+'" placeholder="ตำแหน่ง"></td><td><input data-roster="department" value="'+h(row.department||'')+'" placeholder="แผนก / ฝ่าย / กอง"></td><td class="roster-status">'+(existing?'<span class="status-badge status-today">มีในระบบแล้ว</span>':'<span class="status-badge status-active">รายชื่อใหม่</span>')+'</td><td><button type="button" class="remove-pdf-row" data-remove-roster>ลบ</button></td></tr>';
}
function openRosterImporter(){
  if(cloud?.enabled&&cloud.user&&cloud.workspace&&cloud.role==='viewer')return showToast('บัญชีนี้มีสิทธิ์ดูข้อมูลเท่านั้น');
  rosterImportState={file:null,rows:[]};if($('#rosterImportFile'))$('#rosterImportFile').value='';if($('#rosterFileName'))$('#rosterFileName').textContent='รองรับ .xlsx, .xls, .csv และ .tsv';if($('#rosterImportResult'))$('#rosterImportResult').hidden=true;rosterImportMessage('');$('#rosterImportDialog')?.showModal();
}
function readRosterPreviewRows(){
  return [...document.querySelectorAll('#rosterRows [data-roster-row]')].filter(row=>row.querySelector('[data-roster="include"]')?.checked).map(row=>{
    const get=n=>row.querySelector('[data-roster="'+n+'"]')?.value?.trim?.()||'';
    return {name:get('name'),position:get('position'),department:get('department')};
  }).filter(r=>r.name);
}
function refreshRosterStatuses(){
  document.querySelectorAll('#rosterRows [data-roster-row]').forEach(row=>{
    const name=row.querySelector('[data-roster="name"]')?.value||'',existing=rosterExisting(name),cell=row.querySelector('.roster-status');
    if(cell)cell.innerHTML=existing?'<span class="status-badge status-today">มีในระบบแล้ว</span>':'<span class="status-badge status-active">รายชื่อใหม่</span>';
  });
}
async function saveRosterImport(){
  const rows=readRosterPreviewRows();if(!rows.length)return rosterImportMessage('ยังไม่มีรายชื่อที่เลือกบันทึก');
  const mode=$('#rosterDuplicateMode')?.value||'skip',now=new Date().toISOString(),people=[...state.personnel];let added=0,updated=0,skipped=0;
  const byName=new Map(people.map(p=>[rosterNorm(p.name),p]));
  for(const row of rows){
    const norm=rosterNorm(row.name);if(!norm)continue;const existing=byName.get(norm);
    if(existing){
      if(mode!=='update'){skipped++;continue;}
      const next={...existing,position:row.position||existing.position||'',department:row.department||existing.department||'ไม่ระบุแผนก',updatedAt:now};
      const i=people.findIndex(p=>p.id===existing.id);if(i>=0)people[i]=next;byName.set(norm,next);updated++;continue;
    }
    const person={id:uid(),name:row.name.trim(),position:row.position||'',department:row.department||'ไม่ระบุแผนก',order:people.length+1,unavailablePeriods:[],createdAt:now,updatedAt:now};
    people.push(person);byName.set(norm,person);added++;
  }
  if(!added&&!updated)return rosterImportMessage('ไม่มีข้อมูลใหม่ให้บันทึก'+(skipped?' · ข้ามชื่อซ้ำ '+skipped+' คน':''));
  if(!commit({...state,personnel:people}))return rosterImportMessage('บันทึกรายชื่อไม่สำเร็จ');
  tab='people';search.value='';picked.clear();render();$('#rosterImportDialog')?.close();showToast('นำเข้ารายชื่อสำเร็จ · เพิ่ม '+added+' คน'+(updated?' · อัปเดต '+updated+' คน':'')+(skipped?' · ข้าม '+skipped+' คน':''));
}

function documentKindLabel(doc){const type=String(doc?.mimeType||'');return type.startsWith('image/')?'IMAGE':'PDF';}
function documentAttachmentMarkup(doc){
  return '<section class="form-section attachment-section"><h3>เอกสารคำสั่ง / รูปภาพประกอบ</h3><p>แนบ PDF หรือรูปภาพจากเครื่อง/กล้องโทรศัพท์ เพื่อเปิดดูย้อนหลังและซิงค์ไปยังอุปกรณ์อื่น</p>'+
    (doc?'<div class="attachment-existing"><span class="document-chip">'+h(documentKindLabel(doc))+' · '+h(doc.fileName||'เอกสารแนบ')+(doc.pendingUpload?' · รอซิงค์':'')+'</span><button type="button" id="openExistingPdf">เปิดเอกสารเดิม</button></div>':'')+
    '<div class="attachment-inputs"><label>เลือก PDF หรือรูปภาพ<input name="missionPdf" type="file" accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"></label><label>ถ่ายรูปเอกสารจากมือถือ<input name="missionCamera" type="file" accept="image/*" capture="environment"></label></div></section>';
}
async function fileSha256(file){
  if(!file?.arrayBuffer||!crypto?.subtle)return'';const bytes=await file.arrayBuffer(),hash=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function safePdfName(name){return String(name||'document').replace(/[^a-zA-Z0-9ก-๙._-]+/g,'-').replace(/-+/g,'-').slice(-110)||'document.pdf';}
async function prepareDocumentAttachment(file,existing=null){
  if(!file||!file.size)return existing||null;
  const type=String(file.type||''),name=file.name||'document',isPdf=type==='application/pdf'||/\.pdf$/i.test(name),isImage=type.startsWith('image/')||/\.(?:jpe?g|png|webp)$/i.test(name);if(!isPdf&&!isImage)throw Error('รองรับไฟล์ PDF, JPG, PNG และ WebP');
  if(file.size>25*1024*1024)throw Error('เอกสารต้องมีขนาดไม่เกิน 25 MB');
  const id=existing?.id||uid(),hash=await fileSha256(file);let localSaved=false;
  if(window.aeroDocuments){try{await window.aeroDocuments.put(id,file,{hash});localSaved=true;}catch(error){if(!(cloud?.enabled&&cloud.user&&cloud.workspace&&navigator.onLine))throw error;}}
  else if(!(cloud?.enabled&&cloud.user&&cloud.workspace&&navigator.onLine))throw Error('อุปกรณ์นี้ไม่รองรับการจัดเก็บเอกสารแบบ Local');
  let storagePath=cloud?.workspace?.id?(cloud.workspace.id+'/'+id+'/'+safePdfName(name)):(existing?.storagePath||''),pendingUpload=!!storagePath;
  if(storagePath&&cloud?.enabled&&cloud.user&&navigator.onLine){try{await cloud.uploadDocument(file,storagePath);pendingUpload=false;}catch{pendingUpload=true;}}
  return {id,fileName:name,mimeType:file.type||'application/pdf',size:file.size,hash,storagePath,pendingUpload,localSaved,updatedAt:new Date().toISOString()};
}
async function openMissionDocument(missionId){
  const mission=(state.assignments||[]).find(x=>x.id===missionId),doc=mission?.sourceDocument;if(!doc)return;
  const popup=typeof window.open==='function'?window.open('about:blank','_blank'):null;
  try{
    const local=await window.aeroDocuments?.get(doc.id).catch(()=>null);
    if(local?.blob){const url=URL.createObjectURL(local.blob);if(popup)popup.location.href=url;else window.open?.(url,'_blank');setTimeout(()=>URL.revokeObjectURL(url),60000);return;}
    if(doc.storagePath&&cloud?.enabled&&cloud.user&&navigator.onLine){const url=await cloud.getDocumentUrl(doc.storagePath);if(popup)popup.location.href=url;else window.open?.(url,'_blank');return;}
    if(popup)popup.close();showToast(doc.pendingUpload?'เอกสารยังรอซิงค์จากอุปกรณ์ที่แนบไฟล์':'ไม่พบไฟล์เอกสารในอุปกรณ์นี้');
  }catch(error){if(popup)popup.close();showToast(error.message||'เปิดเอกสารไม่ได้');}
}
async function syncPendingDocuments(){
  if(!(cloud?.enabled&&cloud.user&&cloud.workspace&&navigator.onLine&&window.aeroDocuments))return false;
  const docs=new Map();for(const item of state.assignments||[]){const doc=item.sourceDocument;if(doc?.id&&(!doc.storagePath||doc.pendingUpload))docs.set(doc.id,doc);}
  if(!docs.size)return false;
  const updated=new Map();
  for(const [id,doc] of docs){
    const local=await window.aeroDocuments.get(id).catch(()=>null);if(!local?.blob)continue;
    const path=doc.storagePath||cloud.workspace.id+'/'+id+'/'+safePdfName(doc.fileName||local.name);try{await cloud.uploadDocument(local.blob,path);updated.set(id,{...doc,storagePath:path,pendingUpload:false,updatedAt:new Date().toISOString()});}catch{}
  }
  if(!updated.size)return false;
  const next={...state,assignments:state.assignments.map(item=>item.sourceDocument?.id&&updated.has(item.sourceDocument.id)?{...item,sourceDocument:updated.get(item.sourceDocument.id),updatedAt:new Date().toISOString()}:item)};
  commit(next);render();return true;
}
function editTask(id){
  if(cloud?.enabled&&cloud.user&&cloud.workspace&&cloud.role==='viewer')return showToast('บัญชีนี้มีสิทธิ์ดูข้อมูลเท่านั้น');
  const people=orderedPersonnel();
  if(!people.length){switchTab('people');return editPerson();}
  const m=state.assignments.find(x=>x.id===id)||{startDate:day(0),endDate:day(0),staffIds:[],amount:0,missionCategory:'unit'};
  const departments=[...new Set(people.map(p=>p.department||'ไม่ระบุแผนก'))];
  const staffMarkup=departments.map(dept=>'<div><p><b>'+h(dept)+'</b></p>'+people.filter(p=>(p.department||'ไม่ระบุแผนก')===dept).map(p=>'<label class="staff-option"><input type="checkbox" name="staffIds" value="'+h(p.id)+'"'+((m.staffIds||[]).includes(p.id)?' checked':'')+'> <span>'+h(p.name)+'</span><small>'+h(p.position||'')+'</small></label>').join('')+'</div>').join('');
  openForm(id?'แก้ไขภารกิจ':'จัดชุดภารกิจ',
    field('ชื่อผู้ดำเนินการ / ผู้บันทึก','actor',cloud?.user?.user_metadata?.full_name||'')+field('ชื่อภารกิจ','title',m.title)+field('สถานที่','location',m.location)+
    field('วันที่เริ่ม','startDate',m.startDate,'date')+field('ถึงวันที่','endDate',m.endDate,'date')+
    '<label>ประเภทภารกิจ<select name="missionCategory"><option value="unit"'+(missionCategoryOf(m)==='unit'?' selected':'')+'>ภารกิจของหน่วย</option><option value="other"'+(missionCategoryOf(m)==='other'?' selected':'')+'>อื่น ๆ</option></select></label>'+
    '<label>หัวหน้าชุด<select name="leaderId" required><option value="">เลือกหัวหน้าชุด</option>'+options(people.map(p=>[p.id,p.name]),m.leaderId)+'</select></label>'+
    '<fieldset><legend>เจ้าหน้าที่</legend>'+staffMarkup+'</fieldset>'+field('จำนวนเงิน (บาท)','amount',m.amount,'number','min="0" max="999999999.99" step="0.01" required')+
    '<label>หมายเหตุ<textarea name="note">'+h(m.note)+'</textarea></label>'+documentAttachmentMarkup(m.sourceDocument),
    async (v,data)=>{
      if(v.startDate>v.endDate)return fail('วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม');
      const actor=v.actor.trim();delete v.actor;delete v.missionPdf;delete v.missionCamera;
      const camera=data.get('missionCamera'),pickedFile=data.get('missionPdf'),file=camera?.size?camera:pickedFile;let sourceDocument=m.sourceDocument||null;if(file?.size)sourceDocument=await prepareDocumentAttachment(file,m.sourceDocument);
      const now=new Date().toISOString();
      const task={...m,...v,title:v.title.trim(),location:v.location.trim(),note:v.note.trim(),id:id||uid(),amount:Number(v.amount),staffIds:data.getAll('staffIds').filter(x=>x!==v.leaderId),sourceDocument,createdByName:m.createdByName||actor,createdAt:m.createdAt||now,updatedAt:now};
      if(id)task.updatedByName=actor;
      for(const person of assignmentPeople(task)){
        const conflict=assignmentConflict(person,v.startDate,v.endDate,id);
        if(conflict)return fail(personnelName(person)+' มีวันทับซ้อนกับ '+conflict.title);
      }
      tab=assignmentIsVisible(task)?'active':'history';if(save('assignments',task)&&sourceDocument?.pendingUpload)setTimeout(()=>syncPendingDocuments(),50);
    });
  const leader=form.elements.leaderId;
  leader.onchange=()=>form.querySelectorAll('[name=staffIds]').forEach(box=>{box.disabled=box.value===leader.value;if(box.disabled)box.checked=false;});
  leader.onchange();if($('#openExistingPdf'))$('#openExistingPdf').onclick=()=>openMissionDocument(m.id);
}

let pdfImportState={file:null,extraction:null,parsed:null};
function pdfImportMessage(text,success=false){const el=$('#pdfImportMessage');if(el){el.textContent=text||'';el.classList.toggle('success',success);}}
function openPdfImporter(){
  if(cloud?.enabled&&cloud.user&&cloud.workspace&&cloud.role==='viewer')return showToast('บัญชีนี้มีสิทธิ์ดูข้อมูลเท่านั้น');
  pdfImportState={file:null,extraction:null,parsed:null};if($('#pdfImportFile'))$('#pdfImportFile').value='';if($('#cameraImportFile'))$('#cameraImportFile').value='';if($('#pdfFileName'))$('#pdfFileName').textContent='รองรับ PDF, JPG, PNG และ WebP';if($('#pdfImportResult'))$('#pdfImportResult').hidden=true;if($('#pdfProgress'))$('#pdfProgress').hidden=true;pdfImportMessage('');$('#pdfImportDialog')?.showModal();
}
function pdfPersonOptions(row){
  const people=orderedAllPersonnel().filter(p=>p.active!==false),selected=row.personId||'',newSelected=!selected&&row.name;
  return '<option value="">เลือกจากรายชื่อ</option>'+people.map(p=>'<option value="'+h(p.id)+'"'+(p.id===selected?' selected':'')+'>'+h(p.name)+'</option>').join('')+(row.name?'<option value="__new__"'+(newSelected?' selected':'')+'>สร้างรายชื่อใหม่จากเอกสาร</option>':'');
}
function pdfRowMarkup(row={}){
  const selected=row.personId||(!row.name?'':'__new__');
  return '<tr data-import-row><td><input type="checkbox" data-field="include" checked aria-label="ใช้แถวนี้"></td><td class="row-person"><select data-field="personId">'+pdfPersonOptions(row)+'</select><input data-field="newName" value="'+h(row.name||'')+'" placeholder="ชื่อที่อ่านจากเอกสาร"'+(selected==='__new__'?'':' hidden')+'><span class="pdf-new-name">'+(row.personId?'จับคู่กับรายชื่อเดิมแล้ว':row.name?'จะสร้างรายชื่อใหม่เมื่อบันทึก':'เลือกบุคคลจากระบบ')+'</span></td><td><select data-field="role"><option value="staff"'+(row.role!=='leader'?' selected':'')+'>เจ้าหน้าที่</option><option value="leader"'+(row.role==='leader'?' selected':'')+'>หัวหน้าชุด</option></select></td><td class="row-duty"><input data-field="duty" value="'+h(row.duty||'')+'" placeholder="หน้าที่ / รายละเอียด"></td><td class="row-title"><input data-field="title" value="'+h(row.title||'')+'"></td><td class="row-place"><input data-field="location" value="'+h(row.location||'')+'"></td><td class="row-date"><input data-field="startDate" type="date" value="'+h(row.startDate||'')+'"></td><td class="row-date"><input data-field="endDate" type="date" value="'+h(row.endDate||'')+'"></td><td class="row-time"><div class="time-pair"><input data-field="startTime" type="time" value="'+h(row.startTime||'')+'"><input data-field="endTime" type="time" value="'+h(row.endTime||'')+'"></div></td><td><button type="button" class="remove-pdf-row" data-remove-pdf-row>ลบ</button></td></tr>';
}
function renderPdfPreview(parsed,extraction){
  $('#pdfDefaultTitle').value=parsed.defaults.title||'';$('#pdfDefaultLocation').value=parsed.defaults.location||'';$('#pdfDefaultStart').value=parsed.defaults.startDate||'';$('#pdfDefaultEnd').value=parsed.defaults.endDate||'';
  $('#pdfRows').innerHTML=parsed.rows.map(pdfRowMarkup).join('');$('#pdfRawText').value=extraction.text||'';$('#pdfScanSummary').textContent=extraction.kind==='image'?'อ่านรูปภาพด้วย OCR ไทย + อังกฤษ':'อ่าน '+extraction.pageCount+' หน้า · '+(extraction.method==='ocr'?'ใช้ OCR สำหรับเอกสารสแกน':'อ่านข้อความใน PDF')+(extraction.limitedOcr?' · OCR จำกัด 12 หน้าแรก':'');$('#pdfImportResult').hidden=false;
}
function setPdfProgress(info={}){
  const box=$('#pdfProgress'),bar=$('#pdfProgressBar'),text=$('#pdfProgressText');if(!box)return;box.hidden=false;
  let progress=Math.max(0,Math.min(1,Number(info.progress)||0)),label='กำลังเตรียมเอกสาร...';
  if(info.stage==='text')label='กำลังอ่านข้อความ หน้า '+info.page+' / '+info.total;
  if(info.stage==='image-load')label='กำลังเตรียมรูปภาพจากกล้อง...';
  if(info.stage==='ocr-start')label='เอกสารเป็นภาพ กำลังเริ่ม OCR'+(info.page?' หน้า '+info.page:'');
  if(info.stage==='ocr'||info.stage==='image-ocr')label='กำลัง OCR'+(info.page?' หน้า '+info.page:'')+' · '+Math.round(progress*100)+'%';
  if(info.stage==='done')label='อ่านเอกสารเสร็จแล้ว';if(bar)bar.style.width=Math.round(progress*100)+'%';if(text)text.textContent=label;
}
function defaultPdfRow(){return {name:'',personId:'',role:'staff',duty:'',title:$('#pdfDefaultTitle')?.value||'',location:$('#pdfDefaultLocation')?.value||'',startDate:$('#pdfDefaultStart')?.value||'',endDate:$('#pdfDefaultEnd')?.value||'',startTime:'',endTime:''};}
function readPdfRows(){return [...document.querySelectorAll('#pdfRows [data-import-row]')].filter(row=>row.querySelector('[data-field="include"]')?.checked).map(row=>{const get=n=>row.querySelector('[data-field="'+n+'"]')?.value?.trim?.()||'';return {personId:get('personId'),name:get('newName'),role:get('role')||'staff',duty:get('duty'),title:get('title')||$('#pdfDefaultTitle')?.value.trim()||'',location:get('location')||$('#pdfDefaultLocation')?.value.trim()||'',startDate:get('startDate')||$('#pdfDefaultStart')?.value||'',endDate:get('endDate')||$('#pdfDefaultEnd')?.value||'',startTime:get('startTime'),endTime:get('endTime')};});}
function importedConflict(tasks){
  for(const task of tasks){for(const personId of assignmentPeople(task)){const conflict=assignmentConflict(personId,task.startDate,task.endDate);if(conflict)return personnelName(personId)+' มีวันทับซ้อนกับ '+conflict.title;}}
  for(let i=0;i<tasks.length;i++)for(let j=i+1;j<tasks.length;j++)if(tasks[i].startDate<=tasks[j].endDate&&tasks[i].endDate>=tasks[j].startDate){const a=new Set(assignmentPeople(tasks[i]));for(const id of assignmentPeople(tasks[j]))if(a.has(id))return personnelName(id)+' ถูกจัดซ้ำในหลายภารกิจจากเอกสารเดียวกัน';}
  return'';
}
async function savePdfImport(){
  if(!pdfImportState.file)return pdfImportMessage('กรุณาเลือกหรือถ่ายภาพเอกสาร แล้วอ่านข้อมูลก่อน');
  const rows=readPdfRows();if(!rows.length)return pdfImportMessage('ไม่มีแถวข้อมูลที่เลือกบันทึก');
  if(rows.some(r=>!r.startDate||!r.endDate))return pdfImportMessage('กรุณาตรวจวันที่เริ่มและวันที่สิ้นสุดให้ครบ');
  if(rows.some(r=>r.startDate>r.endDate))return pdfImportMessage('พบวันที่สิ้นสุดก่อนวันที่เริ่ม กรุณาตรวจข้อมูล');
  pdfImportMessage('กำลังจัดเก็บเอกสารและสร้างภารกิจ...');
  const hash=await fileSha256(pdfImportState.file);if(hash&&(state.assignments||[]).some(x=>x.sourceDocument?.hash===hash))return pdfImportMessage('เอกสารนี้เคยถูกนำเข้าแล้ว');
  const sourceDocument=await prepareDocumentAttachment(pdfImportState.file),personnel=[...state.personnel],byNorm=new Map(personnel.map(p=>[window.aeroPdfImporter.normalizeName(p.name),p]));
  for(const row of rows){
    if(row.personId&&row.personId!=='__new__')continue;const name=row.name.trim();if(!name)return pdfImportMessage('มีแถวที่ยังไม่ได้ระบุบุคคล');const norm=window.aeroPdfImporter.normalizeName(name);let person=byNorm.get(norm);if(!person){person={id:uid(),name,position:'นำเข้าจากเอกสาร',department:'ไม่ระบุแผนก',order:personnel.length+1,unavailablePeriods:[],createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};personnel.push(person);byNorm.set(norm,person);}row.personId=person.id;
  }
  const groups=new Map();for(const row of rows){const key=[row.title,row.location,row.startDate,row.endDate,row.startTime,row.endTime].join('|');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}
  const actor=cloud?.user?.user_metadata?.full_name||cloud?.user?.email||'นำเข้าจากเอกสาร',now=new Date().toISOString(),tasks=[];
  for(const group of groups.values()){
    const first=group[0],leaderRow=group.find(r=>r.role==='leader')||group[0],ids=[...new Set(group.map(r=>r.personId))],leaderId=leaderRow.personId,details={};
    for(const r of group)details[r.personId]={role:r.role,duty:r.duty,startTime:r.startTime,endTime:r.endTime};
    tasks.push({id:uid(),title:first.title||'ภารกิจจากเอกสาร',location:first.location||'',startDate:first.startDate,endDate:first.endDate,leaderId,staffIds:ids.filter(x=>x!==leaderId),participantDetails:details,missionCategory:'unit',amount:0,note:'นำเข้าจากเอกสาร '+sourceDocument.fileName+(first.startTime||first.endTime?' · เวลา '+[first.startTime,first.endTime].filter(Boolean).join(' - '):''),sourceDocument,createdByName:actor,createdAt:now,updatedAt:now});
  }
  const conflict=importedConflict(tasks);if(conflict)return pdfImportMessage(conflict);
  if(!commit({...state,personnel,assignments:[...state.assignments,...tasks]}))return pdfImportMessage('บันทึกข้อมูลไม่ได้');
  tab='active';picked.clear();search.value='';render();$('#pdfImportDialog')?.close();showToast('นำเข้าสำเร็จ '+tasks.length+' ภารกิจ · '+rows.length+' รายการบุคคล');if(sourceDocument.pendingUpload)setTimeout(()=>syncPendingDocuments(),50);
}

function downloadBackup(){
  const payload={...state,exportedAt:new Date().toISOString(),exportedBy:'aeromed-mission'};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='mission-backup-'+today()+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),0);
}
async function restoreBackup(file){
  if(!file)return;
  try{
    const parsed=JSON.parse(await file.text());
    if(!parsed||typeof parsed!=='object'||!Array.isArray(parsed.personnel)||!Array.isArray(parsed.assignments))throw Error();
    const imported=normalizeState({personnel:parsed.personnel,assignments:parsed.assignments,settings:parsed.settings});
    if(typeof confirm==='function'&&!confirm('นำเข้าข้อมูลสำรองและแทนที่ข้อมูลในเครื่องนี้หรือไม่?'))return;
    if(!commit(imported))return;
    picked.clear();search.value='';tab='active';render();alert('นำเข้าข้อมูลสำเร็จ');
  }catch(e){alert('ไฟล์สำรองไม่ถูกต้องหรืออ่านไม่ได้');}
  finally{$('#restoreFile').value='';}
}
const backupBtn=$('#backupBtn'),restoreBtn=$('#restoreBtn'),restoreFile=$('#restoreFile');
const dataDialog=$('#dataDialog');
if(backupBtn)backupBtn.onclick=downloadBackup;
if(restoreBtn)restoreBtn.onclick=()=>restoreFile.click();
if(restoreFile)restoreFile.onchange=()=>restoreBackup(restoreFile.files?.[0]);
if($('#sideBackupBtn'))$('#sideBackupBtn').onclick=()=>dataDialog?.showModal();
if($('#dialogBackupBtn'))$('#dialogBackupBtn').onclick=downloadBackup;
if($('#dialogRestoreBtn'))$('#dialogRestoreBtn').onclick=()=>{dataDialog?.close();restoreFile?.click();};
document.querySelectorAll('[data-close-dialog]').forEach(button=>button.onclick=()=>document.getElementById(button.dataset.closeDialog)?.close());

const pdfDialog=$('#pdfImportDialog'),pdfFile=$('#pdfImportFile'),cameraFile=$('#cameraImportFile');
if($('#pdfImportBtn'))$('#pdfImportBtn').onclick=openPdfImporter;
if($('#sidePdfImportBtn'))$('#sidePdfImportBtn').onclick=()=>{document.body.classList.remove('menu-open');openPdfImporter();};
function selectImportFile(file,sourceInput){
  pdfImportState={file:file||null,extraction:null,parsed:null};
  if(sourceInput!==pdfFile&&pdfFile)pdfFile.value='';if(sourceInput!==cameraFile&&cameraFile)cameraFile.value='';
  if($('#pdfFileName'))$('#pdfFileName').textContent=file?(file.name+' · '+(file.size/1024/1024).toFixed(2)+' MB'+(sourceInput===cameraFile?' · ถ่ายจากกล้อง':'')):'รองรับ PDF, JPG, PNG และ WebP';
  if($('#pdfImportResult'))$('#pdfImportResult').hidden=true;pdfImportMessage('');
}
if(pdfFile)pdfFile.onchange=()=>selectImportFile(pdfFile.files?.[0],pdfFile);
if(cameraFile)cameraFile.onchange=()=>selectImportFile(cameraFile.files?.[0],cameraFile);
if($('#scanPdfBtn'))$('#scanPdfBtn').onclick=async()=>{
  const file=pdfImportState.file;if(!file)return pdfImportMessage('กรุณาเลือก PDF/รูปภาพ หรือถ่ายภาพเอกสารก่อน');if(file.size>25*1024*1024)return pdfImportMessage('เอกสารต้องมีขนาดไม่เกิน 25 MB');
  const button=$('#scanPdfBtn');button.disabled=true;pdfImportMessage('');$('#pdfImportResult').hidden=true;
  try{const isPdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name||''),extraction=isPdf?await window.aeroPdfImporter.extractPdf(file,{mode:$('#pdfScanMode')?.value||'auto',onProgress:setPdfProgress}):await window.aeroPdfImporter.extractImage(file,{onProgress:setPdfProgress});const parsed=window.aeroPdfImporter.parseMissionDocument(extraction.text,state.personnel);pdfImportState={file,extraction,parsed};renderPdfPreview(parsed,extraction);pdfImportMessage(parsed.rows.length+' แถวพร้อมตรวจทาน',true);}catch(error){pdfImportMessage(error.message||'อ่านเอกสารไม่สำเร็จ');}finally{button.disabled=false;}
};
if($('#addPdfRowBtn'))$('#addPdfRowBtn').onclick=()=>{$('#pdfRows').insertAdjacentHTML('beforeend',pdfRowMarkup(defaultPdfRow()));};
if($('#pdfRows')){
  $('#pdfRows').onclick=e=>{const btn=e.target.closest('[data-remove-pdf-row]');if(btn)btn.closest('[data-import-row]')?.remove();};
  $('#pdfRows').onchange=e=>{if(e.target.matches('[data-field="personId"]')){const row=e.target.closest('[data-import-row]'),input=row?.querySelector('[data-field="newName"]'),hint=row?.querySelector('.pdf-new-name'),isNew=e.target.value==='__new__';if(input)input.hidden=!isNew;if(hint)hint.textContent=isNew?'จะสร้างรายชื่อใหม่เมื่อบันทึก':e.target.value?'ใช้รายชื่อเดิมในระบบ':'เลือกบุคคลจากระบบ';}};
}
if($('#savePdfImportBtn'))$('#savePdfImportBtn').onclick=()=>savePdfImport().catch(error=>pdfImportMessage(error.message||'นำเข้าข้อมูลไม่สำเร็จ'));
for(const [source,target] of [['#pdfDefaultTitle','title'],['#pdfDefaultLocation','location'],['#pdfDefaultStart','startDate'],['#pdfDefaultEnd','endDate']]){const input=$(source);if(input)input.onchange=()=>document.querySelectorAll('#pdfRows [data-field="'+target+'"]').forEach(el=>{if(!el.value)el.value=input.value;});}

const rosterFile=$('#rosterImportFile');
if($('#sideRosterImportBtn'))$('#sideRosterImportBtn').onclick=()=>{document.body.classList.remove('menu-open');openRosterImporter();};
if(rosterFile)rosterFile.onchange=()=>{const file=rosterFile.files?.[0];rosterImportState={file:file||null,rows:[]};if($('#rosterFileName'))$('#rosterFileName').textContent=file?file.name:'รองรับ .xlsx, .xls, .csv และ .tsv';if($('#rosterImportResult'))$('#rosterImportResult').hidden=true;rosterImportMessage('');};
if($('#readRosterBtn'))$('#readRosterBtn').onclick=async()=>{
  const file=rosterImportState.file;if(!file)return rosterImportMessage('กรุณาเลือกไฟล์รายชื่อก่อน');
  const button=$('#readRosterBtn');button.disabled=true;rosterImportMessage('กำลังอ่านไฟล์...');
  try{
    const parsed=await window.aeroRosterImporter.parse(file);rosterImportState={file,rows:parsed.rows||[]};
    if(!rosterImportState.rows.length)return rosterImportMessage('ไม่พบรายชื่อในไฟล์ กรุณาตรวจหัวตารางและข้อมูล');
    $('#rosterRows').innerHTML=rosterImportState.rows.map(rosterRowMarkup).join('');$('#rosterImportResult').hidden=false;
    const duplicate=rosterImportState.rows.filter(r=>rosterExisting(r.name)).length;$('#rosterSummary').textContent=(parsed.sheetName?parsed.sheetName+' · ':'')+rosterImportState.rows.length+' แถว · พบชื่อซ้ำ '+duplicate+' คน';rosterImportMessage('พร้อมตรวจทานก่อนบันทึก',true);
  }catch(error){rosterImportMessage(error.message||'อ่านไฟล์รายชื่อไม่สำเร็จ');}finally{button.disabled=false;}
};
if($('#rosterRows')){
  $('#rosterRows').onclick=e=>{const btn=e.target.closest('[data-remove-roster]');if(btn)btn.closest('[data-roster-row]')?.remove();};
  $('#rosterRows').oninput=e=>{if(e.target.matches('[data-roster="name"]'))refreshRosterStatuses();};
}
if($('#addRosterRowBtn'))$('#addRosterRowBtn').onclick=()=>{$('#rosterRows').insertAdjacentHTML('beforeend',rosterRowMarkup({}));};
if($('#saveRosterImportBtn'))$('#saveRosterImportBtn').onclick=()=>saveRosterImport().catch(error=>rosterImportMessage(error.message||'นำเข้ารายชื่อไม่สำเร็จ'));
if($('#rosterDuplicateMode'))$('#rosterDuplicateMode').onchange=()=>{const update=$('#rosterDuplicateMode').value==='update';document.querySelectorAll('#rosterRows [data-roster-row]').forEach(row=>{const name=row.querySelector('[data-roster="name"]')?.value||'';if(rosterExisting(name)){const box=row.querySelector('[data-roster="include"]');if(box)box.checked=update;}});};

if($('#sideSettingsBtn'))$('#sideSettingsBtn').onclick=()=>{document.body.classList.remove('menu-open');openSettings();};
if($('#menuSettingsBtn'))$('#menuSettingsBtn').onclick=openSettings;
let pendingSettingsLogo=null;
if($('#settingsLogoFile'))$('#settingsLogoFile').onchange=async()=>{try{pendingSettingsLogo=await imageToLogoDataUrl($('#settingsLogoFile').files?.[0]);updateSettingsLogoPreview(pendingSettingsLogo);settingsMessage('เตรียมโลโก้เรียบร้อย',true);}catch(error){pendingSettingsLogo=null;settingsMessage(error.message);}};
if($('#removeLogoBtn'))$('#removeLogoBtn').onclick=()=>{pendingSettingsLogo='';if($('#settingsLogoFile'))$('#settingsLogoFile').value='';updateSettingsLogoPreview('');settingsMessage('โลโก้จะถูกลบเมื่อกดบันทึก');};
if($('#settingsUnitName'))$('#settingsUnitName').oninput=()=>{if(!($('#settingsLogoPreview')?.hidden===false))updateSettingsLogoPreview(pendingSettingsLogo??(state.settings.logoDataUrl||''));};
if($('#settingsForm'))$('#settingsForm').onsubmit=async e=>{
  e.preventDefault();const name=$('#settingsUnitName')?.value.trim();if(!name)return settingsMessage('กรุณาระบุชื่อหน่วยงาน');
  if(cloud?.enabled&&cloud.user&&cloud.workspace&&cloud.role!=='admin')return settingsMessage('ต้องใช้สิทธิ์ผู้ดูแลระบบ');
  const logo=pendingSettingsLogo===null?(state.settings.logoDataUrl||''):pendingSettingsLogo;settingsMessage('กำลังบันทึก...');
  try{
    if(cloud?.enabled&&cloud.user&&cloud.workspace){if(!navigator.onLine)return settingsMessage('การเปลี่ยนชื่อหน่วยงานบน Cloud ต้องเชื่อมต่ออินเทอร์เน็ต');await cloud.renameWorkspace(name);}
    const next={...state,settings:{...state.settings,unitName:name,logoDataUrl:logo,logoProcessedVersion:logo?1:0}};if(!commit(next))return settingsMessage('บันทึกการตั้งค่าไม่สำเร็จ');
    pendingSettingsLogo=null;applyBranding();updateAccount();$('#settingsDialog')?.close();showToast('บันทึกชื่อและโลโก้หน่วยงานแล้ว');
  }catch(error){settingsMessage(error.message||'บันทึกการตั้งค่าไม่สำเร็จ');}
};


function applyBranding(){
  const name=state?.settings?.unitName||cloud?.workspace?.name||config.unit,logo=state?.settings?.logoDataUrl||'';
  ['#unit','#sidebarUnitName'].forEach(sel=>{if($(sel))$(sel).textContent=name;});
  if($('#topWorkspace'))$('#topWorkspace').textContent=name||'AeroMed Mission';
  for(const [imgSel,fallbackSel] of [['#sideUnitLogo','#sideUnitLogoFallback'],['#authUnitLogo','#authUnitLogoFallback']]){
    const img=$(imgSel),fallback=$(fallbackSel);if(!img||!fallback)continue;
    if(logo){img.src=logo;img.hidden=false;fallback.hidden=true;}else{img.removeAttribute?.('src');img.hidden=true;fallback.hidden=false;fallback.textContent=initials(name);}
  }
}
function settingsMessage(text,success=false){const el=$('#settingsMessage');if(el){el.textContent=text||'';el.classList.toggle('success',success);}}
function updateSettingsLogoPreview(dataUrl){
  const img=$('#settingsLogoPreview'),fallback=$('#settingsLogoFallback');if(!img||!fallback)return;
  if(dataUrl){img.src=dataUrl;img.hidden=false;fallback.hidden=true;}else{img.removeAttribute?.('src');img.hidden=true;fallback.hidden=false;fallback.textContent=initials($('#settingsUnitName')?.value||state.settings.unitName);}
}
function openSettings(){
  pendingSettingsLogo=null;
  if(cloud?.enabled&&cloud.user&&cloud.workspace&&cloud.role!=='admin')return showToast('การตั้งค่าหน่วยงานสำหรับบัญชี Cloud ต้องใช้สิทธิ์ผู้ดูแลระบบ');
  if($('#settingsUnitName'))$('#settingsUnitName').value=state.settings.unitName||cloud?.workspace?.name||config.unit;
  if($('#settingsLogoFile'))$('#settingsLogoFile').value='';settingsMessage('');updateSettingsLogoPreview(state.settings.logoDataUrl||'');$('#settingsDialog')?.showModal();
}
async function imageToLogoDataUrl(file){
  if(!file?.size)return state.settings.logoDataUrl||'';
  if(file.size>5*1024*1024)throw Error('โลโก้ต้องมีขนาดไม่เกิน 5 MB');
  if(!/^image\/(jpeg|png|webp)$/i.test(file.type||''))throw Error('รองรับโลโก้ JPG, PNG และ WebP');
  const src=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('อ่านไฟล์โลโก้ไม่สำเร็จ'));r.readAsDataURL(file);});
  const image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('ไฟล์โลโก้ไม่ถูกต้อง'));img.src=src;});
  const sourceMax=900,sourceScale=Math.min(1,sourceMax/Math.max(image.naturalWidth||image.width,image.naturalHeight||image.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round((image.naturalWidth||image.width)*sourceScale));canvas.height=Math.max(1,Math.round((image.naturalHeight||image.height)*sourceScale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const data=ctx.getImageData(0,0,canvas.width,canvas.height),px=data.data,w=canvas.width,h=canvas.height;
  const corners=[[0,0],[w-1,0],[0,h-1],[w-1,h-1]].map(([x,y])=>{const i=(y*w+x)*4;return [px[i],px[i+1],px[i+2],px[i+3]];});
  const avg=corners.reduce((a,c)=>a.map((v,i)=>v+c[i]),[0,0,0,0]).map(v=>v/corners.length);
  const cornerSpread=Math.max(...corners.map(c=>Math.hypot(c[0]-avg[0],c[1]-avg[1],c[2]-avg[2]))),bright=(avg[0]+avg[1]+avg[2])/3;
  if(avg[3]>220&&cornerSpread<42&&bright>150){
    const seen=new Uint8Array(w*h),queue=new Int32Array(w*h),seed=(x,y)=>{const n=y*w+x;if(seen[n])return;const i=n*4,d=Math.hypot(px[i]-avg[0],px[i+1]-avg[1],px[i+2]-avg[2]);if(px[i+3]&&d<68){seen[n]=1;queue[tail++]=n;}};let head=0,tail=0;
    for(let x=0;x<w;x++){seed(x,0);seed(x,h-1)}for(let y=0;y<h;y++){seed(0,y);seed(w-1,y)}
    while(head<tail){const n=queue[head++],x=n%w,y=(n/w)|0,i=n*4;px[i+3]=0;if(x>0)seed(x-1,y);if(x+1<w)seed(x+1,y);if(y>0)seed(x,y-1);if(y+1<h)seed(x,y+1)}
    ctx.putImageData(data,0,0);
  }
  const cleaned=ctx.getImageData(0,0,w,h).data;let minX=w,minY=h,maxX=-1,maxY=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){if(cleaned[(y*w+x)*4+3]>18){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;}}
  if(maxX<minX||maxY<minY)return canvas.toDataURL('image/png');
  const contentW=maxX-minX+1,contentH=maxY-minY+1,pad=Math.max(4,Math.round(Math.max(contentW,contentH)*.035));
  minX=Math.max(0,minX-pad);minY=Math.max(0,minY-pad);maxX=Math.min(w-1,maxX+pad);maxY=Math.min(h-1,maxY+pad);
  const cropW=maxX-minX+1,cropH=maxY-minY+1,max=512,scale=Math.min(1,max/Math.max(cropW,cropH)),out=document.createElement('canvas');
  out.width=Math.max(1,Math.round(cropW*scale));out.height=Math.max(1,Math.round(cropH*scale));
  out.getContext('2d').drawImage(canvas,minX,minY,cropW,cropH,0,0,out.width,out.height);
  return out.toDataURL('image/png');
}

let logoNormalizationRunning=false;
async function normalizeExistingLogo(){
  const logo=state?.settings?.logoDataUrl||'';
  if(!logo||state?.settings?.logoProcessedVersion===1||logoNormalizationRunning)return;
  logoNormalizationRunning=true;
  try{
    const blob=await fetch(logo).then(r=>r.blob()),file=new File([blob],'unit-logo.'+(blob.type==='image/jpeg'?'jpg':blob.type==='image/webp'?'webp':'png'),{type:blob.type||'image/png'}),cleaned=await imageToLogoDataUrl(file);
    if(cleaned){const next={...state,settings:{...state.settings,logoDataUrl:cleaned,logoProcessedVersion:1}};commit(next);}
  }catch{}finally{logoNormalizationRunning=false;}
}

function setSyncStatus(info={}){
  const panel=$('#syncPanel');if(panel)panel.dataset.state=info.state||'local';
  if($('#syncLabel'))$('#syncLabel').textContent=info.label||'พร้อมใช้งาน';
  if($('#syncDetail'))$('#syncDetail').textContent=info.detail||'';
  if($('#footerStorageTitle'))$('#footerStorageTitle').textContent=info.state==='online'?'Cloud และอุปกรณ์ซิงค์ตรงกัน':'พร้อมใช้งานการจัดเก็บข้อมูล';
  if($('#footerStatus'))$('#footerStatus').textContent=info.state==='online'?'ซิงค์แล้ว':info.state==='offline'?'ออฟไลน์':'พร้อมใช้งาน';
}
function initials(name){return String(name||'AM').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()||'AM';}
function updateAccount(){
  const u=cloud?.user,w=cloud?.workspace,name=u?.user_metadata?.full_name||u?.email||'โหมด Local',role=cloud?.role||'local';
  ['#sideUserName','#topUserName','#menuUserName'].forEach(sel=>{if($(sel))$(sel).textContent=name;});
  if($('#sideUserRole'))$('#sideUserRole').textContent=w?((role==='admin'?'ผู้ดูแลระบบ':role==='editor'?'ผู้ใช้งาน':'ผู้ดู')+' · '+(state?.settings?.unitName||w.name)):'ยังไม่เชื่อม Cloud';
  if($('#topWorkspace'))$('#topWorkspace').textContent=state?.settings?.unitName||w?.name||'AeroMed Mission';
  if($('#menuUserEmail'))$('#menuUserEmail').textContent=u?(u.email+(w?.join_code?' · รหัสหน่วยงาน '+w.join_code:'')):'ข้อมูลอยู่ในเครื่องนี้';
  ['#sideAvatar','#topAvatar'].forEach(sel=>{if($(sel))$(sel).textContent=initials(name);});
  if($('#logoutBtn'))$('#logoutBtn').hidden=!u;
  if($('#openAuthBtn'))$('#openAuthBtn').hidden=!!u;
}
function authMessage(text,success=false){const el=$('#authMessage');if(el){el.textContent=text||'';el.classList.toggle('success',success);}}
function workspaceMessage(text,success=false){const el=$('#workspaceMessage');if(el){el.textContent=text||'';el.classList.toggle('success',success);}}
function openAuth(){
  const gate=$('#authGate');if(!gate)return;
  gate.hidden=false;authMessage(cloud?.enabled?'':'Cloud ยังไม่ได้ตั้งค่า: ใส่ Project URL และ Anon/Publishable Key ใน cloud-config.js');
}
function closeAuth(){if($('#authGate'))$('#authGate').hidden=true;}
function showWorkspaceSetup(){const dlg=$('#workspaceDialog');if(dlg&&!dlg.open)dlg.showModal();}
function hideWorkspaceSetup(){const dlg=$('#workspaceDialog');if(dlg?.open)dlg.close();}
function setAuthTab(which){
  document.querySelectorAll('[data-auth-tab]').forEach(b=>b.classList.toggle('active',b.dataset.authTab===which));
  if($('#loginForm'))$('#loginForm').hidden=which!=='login';if($('#registerForm'))$('#registerForm').hidden=which!=='register';authMessage('');
}
document.querySelectorAll('[data-auth-tab]').forEach(b=>b.onclick=()=>setAuthTab(b.dataset.authTab));
if($('#authClose'))$('#authClose').onclick=closeAuth;
if($('#localModeBtn'))$('#localModeBtn').onclick=closeAuth;
if($('#openAuthBtn'))$('#openAuthBtn').onclick=openAuth;
if($('#logoutBtn'))$('#logoutBtn').onclick=async()=>{await cloud?.signOut();switchStorage(null);updateAccount();openAuth();};
if($('#syncNowBtn'))$('#syncNowBtn').onclick=async()=>{try{await cloud?.forceSync();}catch(e){showToast(e.message);}};
if($('#loginForm'))$('#loginForm').onsubmit=async e=>{e.preventDefault();if(!cloud?.enabled)return authMessage('Cloud ยังไม่ได้ตั้งค่าใน cloud-config.js');const fd=new FormData(e.currentTarget);authMessage('กำลังเข้าสู่ระบบ...');try{await cloud.signIn(fd.get('email').trim(),fd.get('password'));closeAuth();authMessage('');}catch(error){authMessage(error.message);}};
if($('#registerForm'))$('#registerForm').onsubmit=async e=>{e.preventDefault();if(!cloud?.enabled)return authMessage('Cloud ยังไม่ได้ตั้งค่าใน cloud-config.js');const fd=new FormData(e.currentTarget),password=fd.get('password');if(password!==fd.get('confirmPassword'))return authMessage('รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน');authMessage('กำลังสร้างบัญชี...');try{const result=await cloud.signUp(fd.get('name').trim(),fd.get('email').trim(),password);if(result.nextStep==='confirm_email')authMessage('สมัครสำเร็จ กรุณายืนยันอีเมลแล้วกลับมาเข้าสู่ระบบ',true);else{closeAuth();showWorkspaceSetup();}}catch(error){authMessage(error.message);}};
if($('#createWorkspaceForm'))$('#createWorkspaceForm').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);workspaceMessage('กำลังสร้างพื้นที่หน่วยงาน...');try{await cloud.createWorkspace(fd.get('name').trim());workspaceMessage('สร้างสำเร็จ',true);hideWorkspaceSetup();}catch(error){workspaceMessage(error.message);}};
if($('#joinWorkspaceForm'))$('#joinWorkspaceForm').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);workspaceMessage('กำลังเชื่อมหน่วยงาน...');try{await cloud.joinWorkspace(fd.get('code'));workspaceMessage('เข้าร่วมสำเร็จ',true);hideWorkspaceSetup();}catch(error){workspaceMessage(error.message);}};

if($('#mobileMenu'))$('#mobileMenu').onclick=()=>document.body.classList.toggle('menu-open');
document.querySelectorAll('.side-nav [data-tab]').forEach(b=>b.addEventListener('click',()=>document.body.classList.remove('menu-open')));
document.addEventListener('click',e=>{if(document.body.classList.contains('menu-open')&&!e.target.closest('.sidebar')&&!e.target.closest('#mobileMenu'))document.body.classList.remove('menu-open');});

let installPrompt=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;if($('#installBtn'))$('#installBtn').hidden=false;});
if($('#installBtn'))$('#installBtn').onclick=async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$('#installBtn').hidden=true;};
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
window.addEventListener('online',()=>setTimeout(()=>syncPendingDocuments().catch(()=>{}),1200));

applyBranding();render();updateAccount();normalizeExistingLogo().catch(()=>{});
if(cloud)cloud.init({
  getState:()=>state,
  onConfig:({enabled})=>{if(enabled&&!cloud.user)openAuth();},
  onStatus:setSyncStatus,
  onAuth:()=>{updateAccount();if(cloud.enabled&&!cloud.user)openAuth();else if(cloud.user)closeAuth();},
  onNeedsWorkspace:()=>{if(cloud.user)showWorkspaceSetup();},
  onWorkspace:({workspace})=>{if(workspace){switchStorage(workspace.id);if(!state.settings.unitName||state.settings.unitName===config.unit)state.settings.unitName=workspace.name;commit(state,{syncCloud:false,skipConflict:true});applyBranding();updateAccount();normalizeExistingLogo().catch(()=>{});setTimeout(()=>syncPendingDocuments().catch(()=>{}),250);}else{applyBranding();updateAccount();}},
  onRemote:async remote=>{
    const incoming=normalizeState(remote);
    if(cloud.workspace?.name&&!incoming.settings.unitName)incoming.settings.unitName=cloud.workspace.name;
    if(stateEmpty(incoming)&&!stateEmpty(state)){cloud.queuePush(state);return;}
    if(JSON.stringify(incoming)!==JSON.stringify(state)){commit(incoming,{syncCloud:false,skipConflict:true});render();}
  },
  onConflict:async(local,remote)=>{const merged=mergeStates(remote,local);commit(merged,{syncCloud:false,skipConflict:true});render();return merged;}
});
