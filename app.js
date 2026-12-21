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
    settings:{...(base.settings||{}),unitName:(base.settings||{}).unitName||config.unit}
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
    const normalized=normalizeState(next),json=JSON.stringify(normalized);localStorage.setItem(storageKey,json);raw=json;state=normalized;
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
  picked.clear();search.value='';render();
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
  box.innerHTML=[
    ['ข้าราชการในบัญชี',data.people.length+' คน','รายชื่อที่พร้อมนำไปจัดภารกิจ'],
    ['ภารกิจปัจจุบัน / ล่วงหน้า',data.visible.length+' ภารกิจ','วงเงินรวม '+formatMoney(data.amount)+' บาท'],
    ['กำลังปฏิบัติวันนี้',data.current.length+' ภารกิจ',data.busyToday.size+' คนอยู่ในภารกิจวันนี้'],
    ['ว่างวันนี้',data.freeToday.length+' คน','ไม่ติดภารกิจและไม่มีช่วงไม่พร้อม']
  ].map(x=>'<article class="summary-card"><span>'+h(x[0])+'</span><b>'+h(x[1])+'</b><small>'+h(x[2])+'</small></article>').join('');
}
function emptyMarkup(title,detail){return '<div class="empty-state"><b>'+h(title)+'</b><span>'+h(detail)+'</span></div>';}
function render(){
  renderSummary();
  document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(tab===b.dataset.tab)));
  const q=search.value.trim().toLocaleLowerCase('th-TH'),tools=$('#tools'),list=$('#list');
  if(tab==='people'){
    tools.innerHTML='<button class="primary" type="button" onclick="editPerson()">+ เพิ่มรายชื่อ</button>';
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
  $('#count').textContent=shown.length+' ภารกิจ';
  list.innerHTML=shown.map(m=>missionCard(m,tab==='history')).join('')||emptyMarkup(tab==='history'?'ยังไม่มีประวัติที่ตรงกับเงื่อนไข':'ยังไม่มีภารกิจที่ตรงกับเงื่อนไข',tab==='history'?'ลองเปลี่ยนเดือนหรือคำค้นหา':'กด “จัดชุดภารกิจ” เพื่อสร้างรายการใหม่');
  const all=$('#all'),none=$('#none'),print=$('#print');
  if(all)all.onclick=()=>{picked=new Set(shown.map(m=>m.id));sync();};
  if(none)none.onclick=()=>{picked.clear();sync();};
  if(print)print.onclick=()=>openAssignmentPrintPreview(shown.filter(m=>picked.has(m.id)),'รายการที่เลือก',tab==='history');
  sync();
}
function missionCard(m,history){
  const status=history?{key:'history',label:'เสร็จแล้ว'}:assignmentStatus(m);
  const peopleCount=assignmentPeople(m).length;
  return '<article class="mission-card"><div class="card-title-row"><h3><label><input type="checkbox" data-pick="'+h(m.id)+'"> <span>'+h(m.title||'ไม่ระบุชื่อภารกิจ')+'</span></label></h3><span class="status-badge status-'+h(status.key)+'">'+h(status.label)+'</span></div><p class="location">'+h(m.location||'ไม่ระบุสถานที่')+'</p><div class="date-strip">'+h(formatThaiDate(m.startDate,true))+' – '+h(formatThaiDate(m.endDate,true))+h(missionDurationSuffix(m.startDate,m.endDate))+'</div><p class="leader">หัวหน้าชุด: '+h(personnelName(m.leaderId))+'</p>'+renderAssignmentStaff(m)+(m.note?'<p class="card-note">'+h(m.note)+'</p>':'')+'<div class="card-meta"><span>กำลังพล '+peopleCount+' คน · '+formatMoney(m.amount)+' บาท</span><span>'+h(missionCategoryLabels[missionCategoryOf(m)])+'</span></div><div class="card-meta"><span>ผู้บันทึก: '+h(m.createdByName||'-')+(m.updatedByName?' · แก้ไขโดย '+h(m.updatedByName):'')+'</span></div><div class="card-actions"><button type="button" data-edit="'+h(m.id)+'">แก้ไข</button></div></article>';
}
function sync(){
  document.querySelectorAll('[data-pick]').forEach(b=>b.checked=picked.has(b.dataset.pick));
  const print=$('#print');if(print){print.disabled=!picked.size;print.textContent='พิมพ์ที่เลือก ('+picked.size+')';}
}
function switchTab(t){tab=t;search.value='';picked.clear();render();}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
search.oninput=()=>{picked.clear();render();};
$('#list').onchange=e=>{const id=e.target.dataset.pick;if(id){if(e.target.checked)picked.add(id);else picked.delete(id);sync();}};
$('#list').onclick=e=>{const target=e.target.closest('[data-person],[data-edit]');if(!target)return;const d=target.dataset;if(d.person)editPerson(d.person);if(d.edit)editTask(d.edit);};

function field(label,key,value='',type='text',attrs='required'){
  return '<label>'+h(label)+'<input name="'+h(key)+'" type="'+h(type)+'" value="'+h(value)+'" '+attrs+'></label>';
}
function options(items,selected){return items.map(([id,name])=>'<option value="'+h(id)+'"'+(id===selected?' selected':'')+'>'+h(name)+'</option>').join('');}
function openForm(title,body,submit){
  form.innerHTML='<h2>'+h(title)+'</h2>'+body+'<p id="error" role="alert"></p><div class="buttons"><button type="button" id="close">ยกเลิก</button><button class="primary" type="submit">บันทึก</button></div>';
  $('#close').onclick=()=>modal.close();
  form.onsubmit=e=>{e.preventDefault();for(const el of form.querySelectorAll('input[required],select[required],textarea[required]'))if(!String(el.value).trim()){el.focus();return fail('กรุณากรอกข้อมูลให้ครบ');}submit(Object.fromEntries(new FormData(form)),new FormData(form));};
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
    '<label>หมายเหตุ<textarea name="note">'+h(m.note)+'</textarea></label>',
    (v,data)=>{
      if(v.startDate>v.endDate)return fail('วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม');
      const actor=v.actor.trim();delete v.actor;
      const now=new Date().toISOString();
      const task={...m,...v,title:v.title.trim(),location:v.location.trim(),note:v.note.trim(),id:id||uid(),amount:Number(v.amount),staffIds:data.getAll('staffIds').filter(x=>x!==v.leaderId),createdByName:m.createdByName||actor,createdAt:m.createdAt||now,updatedAt:now};
      if(id)task.updatedByName=actor;
      for(const person of assignmentPeople(task)){
        const conflict=assignmentConflict(person,v.startDate,v.endDate,id);
        if(conflict)return fail(personnelName(person)+' มีวันทับซ้อนกับ '+conflict.title);
      }
      tab=assignmentIsVisible(task)?'active':'history';save('assignments',task);
    });
  const leader=form.elements.leaderId;
  leader.onchange=()=>form.querySelectorAll('[name=staffIds]').forEach(box=>{box.disabled=box.value===leader.value;if(box.disabled)box.checked=false;});
  leader.onchange();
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
  if($('#sideUserRole'))$('#sideUserRole').textContent=w?((role==='admin'?'ผู้ดูแลระบบ':role==='editor'?'ผู้ใช้งาน':'ผู้ดู')+' · '+w.name):'ยังไม่เชื่อม Cloud';
  if($('#topWorkspace'))$('#topWorkspace').textContent=w?.name||'AeroMed Mission';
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

$('#unit').textContent=config.unit;
render();updateAccount();
if(cloud)cloud.init({
  getState:()=>state,
  onConfig:({enabled})=>{if(enabled&&!cloud.user)openAuth();},
  onStatus:setSyncStatus,
  onAuth:()=>{updateAccount();if(cloud.enabled&&!cloud.user)openAuth();else if(cloud.user)closeAuth();},
  onNeedsWorkspace:()=>{if(cloud.user)showWorkspaceSetup();},
  onWorkspace:({workspace})=>{if(workspace){switchStorage(workspace.id);state.settings.unitName=workspace.name;commit(state,{syncCloud:false,skipConflict:true});$('#unit').textContent=workspace.name;updateAccount();}else{$('#unit').textContent=config.unit;updateAccount();}},
  onRemote:async remote=>{
    const incoming=normalizeState(remote);
    if(cloud.workspace?.name)incoming.settings.unitName=cloud.workspace.name;
    if(stateEmpty(incoming)&&!stateEmpty(state)){cloud.queuePush(state);return;}
    if(JSON.stringify(incoming)!==JSON.stringify(state)){commit(incoming,{syncCloud:false,skipConflict:true});render();}
  },
  onConflict:async(local,remote)=>{const merged=mergeStates(remote,local);commit(merged,{syncCloud:false,skipConflict:true});render();return merged;}
});
