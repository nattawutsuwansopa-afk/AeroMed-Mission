'use strict';
(function(){
  const cfg=window.AEROMED_CLOUD||{};
  const validUrl=/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(String(cfg.url||''));
  const enabled=cfg.enabled===true&&validUrl&&cfg.anonKey&&cfg.anonKey!=='YOUR_SUPABASE_ANON_KEY';
  const base=String(cfg.url||'').replace(/\/$/,'');
  const SESSION_KEY='aeromed-cloud-session-v1';
  const WORKSPACE_KEY='aeromed-cloud-workspace-v1';
  const DEVICE_KEY='aeromed-device-id-v1';
  let hooks={};
  let session=readJson(SESSION_KEY);
  let workspaceRecord=readJson(WORKSPACE_KEY);
  let user=session?.user||null;
  let workspace=workspaceRecord?.workspace||null;
  let role=workspaceRecord?.role||null;
  let version=workspace?Number(localStorage.getItem(versionKey(workspace.id))||0):0;
  let timer=null,pushTimer=null,pendingPayload=null,busy=false;
  const deviceId=localStorage.getItem(DEVICE_KEY)||crypto.randomUUID();
  localStorage.setItem(DEVICE_KEY,deviceId);

  function readJson(key){try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}}
  function versionKey(id){return 'aeromed-cloud-version:'+id;}
  function saveSession(next){session=next;user=next?.user||null;if(next)localStorage.setItem(SESSION_KEY,JSON.stringify(next));else localStorage.removeItem(SESSION_KEY);}
  function saveWorkspace(nextWorkspace,nextRole){workspace=nextWorkspace||null;role=nextRole||null;if(workspace){workspaceRecord={workspace,role};localStorage.setItem(WORKSPACE_KEY,JSON.stringify(workspaceRecord));version=Number(localStorage.getItem(versionKey(workspace.id))||0);}else{workspaceRecord=null;localStorage.removeItem(WORKSPACE_KEY);version=0;}}
  function saveVersion(next){version=Number(next)||0;if(workspace)localStorage.setItem(versionKey(workspace.id),String(version));}
  function emitStatus(state,label,detail){hooks.onStatus?.({state,label,detail});}
  function emitAuth(){hooks.onAuth?.({user,workspace,role,enabled});}
  function authHeaders(token=session?.access_token){return {'apikey':cfg.anonKey,'Authorization':'Bearer '+(token||cfg.anonKey),'Content-Type':'application/json','Accept':'application/json'};}
  async function request(path,{method='GET',body,headers={},auth=true}={}){
    if(!enabled)throw Error('Cloud ยังไม่ได้ตั้งค่า');
    if(auth)await ensureFreshSession();
    const response=await fetch(base+path,{method,headers:{...(auth?authHeaders():{'apikey':cfg.anonKey,'Authorization':'Bearer '+cfg.anonKey,'Content-Type':'application/json','Accept':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
    const text=await response.text();let data=null;
    if(text){try{data=JSON.parse(text);}catch{data=text;}}
    if(!response.ok){const message=data?.msg||data?.message||data?.error_description||data?.error||('Cloud error '+response.status);const err=Error(message);err.status=response.status;err.data=data;throw err;}
    return data;
  }
  function normalizeSession(data){
    if(!data?.access_token)return null;
    return {...data,expires_at:Number(data.expires_at)||Math.floor(Date.now()/1000)+Number(data.expires_in||3600)};
  }
  async function ensureFreshSession(){
    if(!session?.access_token)throw Error('กรุณาเข้าสู่ระบบ');
    const exp=Number(session.expires_at||0);
    if(exp>Date.now()/1000+90)return session;
    if(!navigator.onLine)return session;
    try{
      const data=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token},auth:false});
      const next=normalizeSession(data);if(!next)throw Error('ต่ออายุการเข้าสู่ระบบไม่สำเร็จ');saveSession(next);emitAuth();return next;
    }catch(error){saveSession(null);saveWorkspace(null,null);emitAuth();throw error;}
  }
  async function memberships(){
    if(!user)return[];
    const select=encodeURIComponent('workspace_id,role,status,workspaces(id,name,join_code)');
    const data=await request('/rest/v1/workspace_members?select='+select+'&user_id=eq.'+encodeURIComponent(user.id)+'&status=eq.approved');
    return (Array.isArray(data)?data:[]).map(row=>({workspace:row.workspaces,role:row.role})).filter(x=>x.workspace);
  }
  async function hydrateWorkspace(){
    if(workspace){hooks.onWorkspace?.({workspace,role,cached:true});}
    if(!navigator.onLine){if(!workspace)hooks.onNeedsWorkspace?.();emitStatus('offline','ออฟไลน์','ใช้ข้อมูลที่บันทึกไว้ในอุปกรณ์');return;}
    const items=await memberships();
    if(!items.length){saveWorkspace(null,null);hooks.onWorkspace?.({workspace:null,role:null});hooks.onNeedsWorkspace?.();return;}
    const selected=items.find(x=>x.workspace.id===workspace?.id)||items[0];
    saveWorkspace(selected.workspace,selected.role);hooks.onWorkspace?.({workspace,role,cached:false});emitAuth();await pull(true);
  }
  async function boot(){
    if(!enabled){emitStatus('local','พร้อมใช้งานแบบ Local','ตั้งค่า cloud-config.js เพื่อเปิดการซิงค์');hooks.onConfig?.({enabled:false});emitAuth();return;}
    hooks.onConfig?.({enabled:true});
    if(!session?.access_token){emitStatus(navigator.onLine?'local':'offline','ยังไม่ได้เข้าสู่ระบบ',navigator.onLine?'เข้าสู่ระบบเพื่อเปิดการซิงค์':'ออฟไลน์ · ใช้ข้อมูลในเครื่อง');emitAuth();return;}
    user=session.user||user;emitAuth();
    try{if(navigator.onLine)await ensureFreshSession();await hydrateWorkspace();}
    catch(error){emitStatus(navigator.onLine?'error':'offline',navigator.onLine?'เชื่อม Cloud ไม่สำเร็จ':'ออฟไลน์',error.message);if(workspace)hooks.onWorkspace?.({workspace,role,cached:true});}
    startPolling();
  }
  async function signIn(email,password){
    emitStatus('syncing','กำลังเข้าสู่ระบบ','กำลังตรวจสอบบัญชีผู้ใช้');
    const data=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password},auth:false});
    const next=normalizeSession(data);if(!next)throw Error('เข้าสู่ระบบไม่สำเร็จ');saveSession(next);user=next.user;emitAuth();await hydrateWorkspace();startPolling();return user;
  }
  async function signUp(name,email,password){
    const data=await request('/auth/v1/signup',{method:'POST',body:{email,password,data:{full_name:name}},auth:false});
    const next=normalizeSession(data);
    if(next){saveSession(next);user=next.user;emitAuth();await hydrateWorkspace();startPolling();return {user,nextStep:'workspace'};}
    return {user:data?.user||null,nextStep:'confirm_email'};
  }
  async function signOut(){
    try{if(session?.access_token&&navigator.onLine)await request('/auth/v1/logout',{method:'POST',body:{},headers:{'Content-Type':'application/json'}});}catch{}
    clearTimeout(pushTimer);pendingPayload=null;saveSession(null);saveWorkspace(null,null);user=null;emitAuth();emitStatus('local','ออกจากระบบแล้ว','ข้อมูล Cloud ถูกตัดการเชื่อมต่อจากอุปกรณ์นี้');
  }
  function storageObjectPath(path){return String(path||'').split('/').filter(Boolean).map(encodeURIComponent).join('/');}
  async function uploadDocument(file,path){
    if(!enabled||!user||!workspace)throw Error('กรุณาเข้าสู่ระบบและเชื่อมหน่วยงานก่อนอัปโหลดเอกสาร');
    if(!navigator.onLine)throw Error('ออฟไลน์ · เอกสารจะรอซิงค์เมื่อกลับมาออนไลน์');
    await ensureFreshSession();
    const response=await fetch(base+'/storage/v1/object/mission-documents/'+storageObjectPath(path),{method:'POST',headers:{'apikey':cfg.anonKey,'Authorization':'Bearer '+session.access_token,'Content-Type':file.type||'application/octet-stream','x-upsert':'true'},body:file});
    const text=await response.text();let data=null;if(text){try{data=JSON.parse(text);}catch{data=text;}}
    if(!response.ok)throw Error(data?.message||data?.error||('อัปโหลดเอกสารไม่สำเร็จ ('+response.status+')'));
    return {path:String(path),data};
  }
  async function getDocumentUrl(path,expiresIn=3600){
    if(!enabled||!user||!workspace)throw Error('กรุณาเข้าสู่ระบบเพื่อเปิดเอกสาร Cloud');
    const data=await request('/storage/v1/object/sign/mission-documents/'+storageObjectPath(path),{method:'POST',body:{expiresIn:Number(expiresIn)||3600}});
    const signed=data?.signedURL||data?.signedUrl;if(!signed)throw Error('สร้างลิงก์เอกสารไม่สำเร็จ');
    return /^https?:\/\//i.test(signed)?signed:base+'/storage/v1'+(signed.startsWith('/')?'':'/')+signed;
  }
  async function deleteDocument(path){
    if(!enabled||!user||!workspace||!navigator.onLine)return false;
    await ensureFreshSession();
    const response=await fetch(base+'/storage/v1/object/mission-documents/'+storageObjectPath(path),{method:'DELETE',headers:{'apikey':cfg.anonKey,'Authorization':'Bearer '+session.access_token}});
    return response.ok;
  }
  async function rpc(name,body){return request('/rest/v1/rpc/'+name,{method:'POST',body});}
  function rpcRow(data){return Array.isArray(data)?data[0]:data;}
  async function createWorkspace(name){
    const row=rpcRow(await rpc('create_workspace',{p_name:name}));if(!row?.workspace_id)throw Error('สร้างหน่วยงานไม่สำเร็จ');
    const ws={id:row.workspace_id,name:row.workspace_name,join_code:row.join_code};saveWorkspace(ws,row.role||'admin');hooks.onWorkspace?.({workspace:ws,role,cached:false});emitAuth();await pull(true);return ws;
  }
  async function joinWorkspace(code){
    const row=rpcRow(await rpc('join_workspace',{p_code:String(code||'').trim().toUpperCase()}));if(!row?.workspace_id)throw Error('ไม่พบรหัสหน่วยงาน');
    const ws={id:row.workspace_id,name:row.workspace_name,join_code:row.join_code};saveWorkspace(ws,row.role||'editor');hooks.onWorkspace?.({workspace:ws,role,cached:false});emitAuth();await pull(true);return ws;
  }
  async function renameWorkspace(name){
    if(!workspace)throw Error('ยังไม่ได้เชื่อมหน่วยงาน');
    if(role!=='admin')throw Error('ต้องใช้สิทธิ์ผู้ดูแลระบบ');
    const row=rpcRow(await rpc('update_workspace_name',{p_workspace_id:workspace.id,p_name:String(name||'').trim()}));if(!row?.workspace_id)throw Error('เปลี่ยนชื่อหน่วยงานไม่สำเร็จ');
    const ws={...workspace,id:row.workspace_id,name:row.workspace_name,join_code:row.join_code||workspace.join_code};saveWorkspace(ws,role);hooks.onWorkspace?.({workspace:ws,role,cached:false});emitAuth();return ws;
  }
  async function fetchRemote(){
    if(!workspace)return null;
    const data=await request('/rest/v1/workspace_state?select=payload,version,updated_at&workspace_id=eq.'+encodeURIComponent(workspace.id)+'&limit=1');
    return Array.isArray(data)?data[0]||null:null;
  }
  async function pull(force=false){
    if(!enabled||!user||!workspace)return null;
    if(!navigator.onLine){emitStatus('offline','ออฟไลน์','การเปลี่ยนแปลงจะซิงค์เมื่อกลับมาออนไลน์');return null;}
    if(busy)return null;busy=true;emitStatus('syncing','กำลังซิงค์','กำลังตรวจสอบข้อมูลล่าสุดจาก Cloud');
    try{
      const remote=await fetchRemote();
      if(remote&&(force||Number(remote.version)>version)){
        await hooks.onRemote?.(remote.payload||{},Number(remote.version)||0);saveVersion(remote.version);
      }
      emitStatus('online','ซิงค์แล้ว','ข้อมูลล่าสุดตรงกับ Cloud');return remote;
    }catch(error){emitStatus('error','ซิงค์ไม่สำเร็จ',error.message);throw error;}finally{busy=false;}
  }
  async function push(payload,retry=true){
    if(!enabled||!user||!workspace)return false;
    if(!navigator.onLine){pendingPayload=payload;emitStatus('offline','ออฟไลน์','บันทึกในเครื่องแล้ว · รอซิงค์ Cloud');return false;}
    if(busy){pendingPayload=payload;return false;}
    busy=true;emitStatus('syncing','กำลังซิงค์','กำลังส่งการเปลี่ยนแปลงขึ้น Cloud');
    try{
      await ensureFreshSession();
      const nextVersion=version+1;
      const path='/rest/v1/workspace_state?workspace_id=eq.'+encodeURIComponent(workspace.id)+'&version=eq.'+version;
      const rows=await request(path,{method:'PATCH',headers:{'Prefer':'return=representation'},body:{payload,version:nextVersion,updated_at:new Date().toISOString(),updated_by:user.id,device_id:deviceId}});
      if(!Array.isArray(rows)||!rows.length){
        if(!retry)throw Error('ข้อมูลถูกแก้ไขจากอีกอุปกรณ์ กรุณาซิงค์ใหม่');
        const remote=await fetchRemote();if(!remote)throw Error('ไม่พบข้อมูล Cloud ของหน่วยงาน');
        const merged=await hooks.onConflict?.(payload,remote.payload||{})||remote.payload||payload;saveVersion(remote.version);busy=false;return push(merged,false);
      }
      saveVersion(rows[0].version);emitStatus('online','ซิงค์แล้ว','บันทึกข้อมูลขึ้น Cloud สำเร็จ');return true;
    }catch(error){pendingPayload=payload;emitStatus('error','ซิงค์ไม่สำเร็จ',error.message);return false;}finally{busy=false;}
  }
  function queuePush(payload){pendingPayload=payload;clearTimeout(pushTimer);pushTimer=setTimeout(async()=>{const item=pendingPayload;pendingPayload=null;if(item)await push(item);},650);}
  async function forceSync(){
    if(!enabled)throw Error('Cloud ยังไม่ได้ตั้งค่า');if(!user)throw Error('กรุณาเข้าสู่ระบบ');if(!workspace)throw Error('กรุณาเชื่อมพื้นที่หน่วยงาน');
    await pull(false);const payload=hooks.getState?.();if(payload)await push(payload);return true;
  }
  function startPolling(){clearInterval(timer);if(!enabled)return;timer=setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine&&user&&workspace)pull(false).catch(()=>{});},Math.max(8000,Number(cfg.pollIntervalMs)||15000));}
  function init(nextHooks={}){
    hooks=nextHooks;
    window.addEventListener('online',async()=>{emitStatus('syncing','กลับมาออนไลน์','กำลังซิงค์การเปลี่ยนแปลง');try{await ensureFreshSession();if(workspace){await pull(false);const item=pendingPayload||hooks.getState?.();pendingPayload=null;if(item)await push(item);}}catch(error){emitStatus('error','เชื่อม Cloud ไม่สำเร็จ',error.message);}});
    window.addEventListener('offline',()=>emitStatus('offline','ออฟไลน์','ยังใช้งานข้อมูลในเครื่องได้ตามปกติ'));
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&navigator.onLine&&user&&workspace)pull(false).catch(()=>{});});
    boot();
  }
  window.aeroCloud={
    enabled,init,signIn,signUp,signOut,createWorkspace,joinWorkspace,renameWorkspace,pull,push,queuePush,forceSync,uploadDocument,getDocumentUrl,deleteDocument,
    get user(){return user;},get workspace(){return workspace;},get role(){return role;},get version(){return version;}
  };
})();
