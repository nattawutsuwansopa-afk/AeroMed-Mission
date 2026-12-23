'use strict';
(function(){
  const DB_NAME='aeromed-mission-documents-v1', STORE='documents', VERSION=1;
  function openDb(){
    return new Promise((resolve,reject)=>{
      if(!('indexedDB' in window))return reject(Error('อุปกรณ์นี้ไม่รองรับที่เก็บเอกสารแบบ Offline'));
      const req=indexedDB.open(DB_NAME,VERSION);
      req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'id'});};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('เปิดที่เก็บเอกสารไม่ได้'));
    });
  }
  async function withStore(mode,action){
    const db=await openDb();
    try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE);let result;try{result=action(store);}catch(error){reject(error);return;}tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error||Error('จัดเก็บเอกสารไม่ได้'));tx.onabort=()=>reject(tx.error||Error('การจัดเก็บเอกสารถูกยกเลิก'));});}
    finally{db.close();}
  }
  async function put(id,file,extra={}){
    if(!id||!file)throw Error('ข้อมูลเอกสารไม่ครบ');
    await withStore('readwrite',store=>store.put({id,blob:file,name:file.name||extra.name||'document',type:file.type||extra.type||'application/octet-stream',size:Number(file.size||extra.size||0),updatedAt:new Date().toISOString(),...extra}));
    return id;
  }
  async function get(id){
    const db=await openDb();
    try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readonly'),req=tx.objectStore(STORE).get(id);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error||Error('อ่านเอกสารไม่ได้'));});}
    finally{db.close();}
  }
  async function remove(id){await withStore('readwrite',store=>store.delete(id));}
  window.aeroDocuments={put,get,remove};
})();
