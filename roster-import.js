'use strict';
(function(){
  const XLSX_URL='https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
  let xlsxPromise=null;
  function clean(value){return String(value??'').replace(/\u00a0/g,' ').replace(/\s+/g,' ').trim();}
  function key(value){return clean(value).toLocaleLowerCase('th-TH').replace(/[\s_\-./()]+/g,'');}
  const aliases={
    name:['ชื่อ','ชื่อนามสกุล','ชื่อสกุล','ยศชื่อนามสกุล','ยศชื่อสกุล','fullname','name'],
    rank:['ยศ','rank'],
    first:['ชื่อจริง','ชื่อบุคคล','firstname','first'],
    last:['นามสกุล','surname','lastname','last'],
    position:['ตำแหน่ง','หน้าที่','position','jobtitle','role'],
    department:['แผนก','ฝ่าย','กอง','ส่วน','หน่วย','สังกัด','department','division','section','unit'],
    order:['ลำดับ','ลำดับที่','no','number','order']
  };
  function fieldFor(header){
    const k=key(header);
    for(const [field,names] of Object.entries(aliases))if(names.some(x=>key(x)===k))return field;
    if(k.includes('ชื่อ')&&k.includes('นามสกุล'))return'name';
    if(k.includes('ตำแหน่ง'))return'position';
    if(/แผนก|ฝ่าย|กอง|ส่วน|สังกัด/.test(k))return'department';
    return'';
  }
  function toRows(objects){
    if(!objects.length)return[];
    const headers=[...new Set(objects.flatMap(o=>Object.keys(o)))],map={};
    for(const header of headers){const f=fieldFor(header);if(f&&!map[f])map[f]=header;}
    return objects.map((obj,index)=>{
      const get=f=>clean(map[f]?obj[map[f]]:'');
      const last=get('last'),rank=get('rank'),separateLast=!!map.last;
      let name=separateLast?'':get('name');
      if(!name){
        const first=(separateLast?get('name'):'')||get('first');
        name=clean([rank,first,last].filter(Boolean).join(' '));
      }else if(rank&&!name.startsWith(rank))name=clean(rank+' '+name);
      if(!name&&headers.length)name=clean(obj[headers[0]]);
      return {name,position:get('position'),department:get('department'),order:Number(get('order'))||index+1,sourceRow:index+2};
    }).filter(r=>r.name&&r.name.toLocaleLowerCase('th-TH')!=='ชื่อ');
  }
  function parseDelimited(text){
    text=String(text||'').replace(/^\uFEFF/,'');
    const firstLine=(text.split(/\r?\n/,1)[0]||''),delimiter=firstLine.split('\t').length>firstLine.split(',').length?'\t':',';
    const rows=[];let row=[],cell='',quoted=false;
    for(let i=0;i<text.length;i++){
      const ch=text[i],next=text[i+1];
      if(ch==='"'&&quoted&&next==='"'){cell+='"';i++;continue;}
      if(ch==='"'){quoted=!quoted;continue;}
      if(ch===delimiter&&!quoted){row.push(cell);cell='';continue;}
      if((ch==='\n'||ch==='\r')&&!quoted){
        if(ch==='\r'&&next==='\n')i++;
        row.push(cell);cell='';if(row.some(x=>clean(x)))rows.push(row);row=[];continue;
      }
      cell+=ch;
    }
    row.push(cell);if(row.some(x=>clean(x)))rows.push(row);
    if(!rows.length)return[];
    const headers=rows[0].map((x,i)=>clean(x)||('คอลัมน์ '+(i+1)));
    return toRows(rows.slice(1).map(values=>Object.fromEntries(headers.map((h,i)=>[h,values[i]??'']))));
  }
  function loadXlsx(){
    if(window.XLSX)return Promise.resolve(window.XLSX);
    if(xlsxPromise)return xlsxPromise;
    xlsxPromise=new Promise((resolve,reject)=>{
      const s=document.createElement('script');s.src=XLSX_URL;s.async=true;
      s.onload=()=>window.XLSX?resolve(window.XLSX):reject(Error('โหลดตัวอ่าน Excel ไม่สำเร็จ'));
      s.onerror=()=>reject(Error('โหลดตัวอ่าน Excel ไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ต'));
      document.head.appendChild(s);
    });
    return xlsxPromise;
  }
  async function parse(file){
    if(!file)throw Error('กรุณาเลือกไฟล์รายชื่อ');
    if(file.size>15*1024*1024)throw Error('ไฟล์รายชื่อต้องมีขนาดไม่เกิน 15 MB');
    const name=String(file.name||'').toLowerCase(),type=String(file.type||'');
    if(name.endsWith('.csv')||name.endsWith('.tsv')||type.includes('csv')||type.includes('tab-separated')){
      return {rows:parseDelimited(await file.text()),sheetName:'CSV',method:'csv'};
    }
    if(!/\.(xlsx|xls)$/i.test(name))throw Error('รองรับไฟล์ Excel (.xlsx/.xls) และ CSV เท่านั้น');
    const XLSX=await loadXlsx(),book=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false});
    const sheetName=book.SheetNames[0];if(!sheetName)throw Error('ไม่พบแผ่นงานในไฟล์ Excel');
    const objects=XLSX.utils.sheet_to_json(book.Sheets[sheetName],{defval:'',raw:false});
    return {rows:toRows(objects),sheetName,method:'xlsx'};
  }
  window.aeroRosterImporter={parse,parseDelimited,toRows,fieldFor,clean};
})();