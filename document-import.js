'use strict';
(function(){
  const PDFJS_VERSION='6.5.438';
  const PDFJS_URL='https://cdn.jsdelivr.net/npm/pdfjs-dist@'+PDFJS_VERSION+'/build/pdf.mjs';
  const PDFJS_WORKER='https://cdn.jsdelivr.net/npm/pdfjs-dist@'+PDFJS_VERSION+'/build/pdf.worker.mjs';
  const TESSERACT_URL='https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
  let pdfLibPromise=null,tesseractPromise=null;
  const thaiDigits={'๐':'0','๑':'1','๒':'2','๓':'3','๔':'4','๕':'5','๖':'6','๗':'7','๘':'8','๙':'9'};
  const monthMap={
    'มกราคม':1,'ม.ค.':1,'มค':1,'ม.ค':1,'กุมภาพันธ์':2,'ก.พ.':2,'กพ':2,'ก.พ':2,'มีนาคม':3,'มี.ค.':3,'มีค':3,'มี.ค':3,
    'เมษายน':4,'เม.ย.':4,'เมย':4,'เม.ย':4,'พฤษภาคม':5,'พ.ค.':5,'พค':5,'พ.ค':5,'มิถุนายน':6,'มิ.ย.':6,'มิย':6,'มิ.ย':6,
    'กรกฎาคม':7,'ก.ค.':7,'กค':7,'ก.ค':7,'สิงหาคม':8,'ส.ค.':8,'สค':8,'ส.ค':8,'กันยายน':9,'ก.ย.':9,'กย':9,'ก.ย':9,
    'ตุลาคม':10,'ต.ค.':10,'ตค':10,'ต.ค':10,'พฤศจิกายน':11,'พ.ย.':11,'พย':11,'พ.ย':11,'ธันวาคม':12,'ธ.ค.':12,'ธค':12,'ธ.ค':12
  };
  const monthPattern=Object.keys(monthMap).sort((a,b)=>b.length-a.length).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
  const rankPrefixes=['พล.อ.','พล.ท.','พล.ต.','น.อ.','น.ท.','น.ต.','ร.อ.','ร.ท.','ร.ต.','พ.อ.อ.','พ.อ.ท.','พ.อ.ต.','จ.อ.','จ.ท.','จ.ต.','พ.อ.','พ.ท.','พ.ต.','ส.อ.','ส.ท.','ส.ต.','นพ.','พญ.','นาย','นางสาว','นาง'];
  const rankPattern=rankPrefixes.map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
  function toArabic(value){return String(value||'').replace(/[๐-๙]/g,d=>thaiDigits[d]||d);}
  function normalizeSpaces(value){return toArabic(value).replace(/\u00a0/g,' ').replace(/[\t\r]+/g,' ').replace(/ {2,}/g,' ').trim();}
  function normalizeName(value){return normalizeSpaces(value).toLocaleLowerCase('th-TH').replace(/[.,()\[\]{}:;"']/g,'').replace(new RegExp('^(?:'+rankPattern+')\\s*','i'),'').replace(/\s+/g,'');}
  function isoDate(day,month,year){
    let y=Number(year),m=Number(month),d=Number(day);if(!d||!m||!y||m>12||d>31)return'';
    if(y<100)y+=2500;if(y>2400)y-=543;if(y<1900||y>2200)return'';
    return String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
  }
  function datesInText(text){
    const source=toArabic(text),out=[];let match;
    const sharedMonthRange=new RegExp('(\\d{1,2})\\s*(?:-|–|—|ถึง)\\s*(\\d{1,2})\\s*('+monthPattern+')\\s*(?:พ\\.?ศ\\.?\\s*)?(\\d{2,4})','g');
    while((match=sharedMonthRange.exec(source))){const first=isoDate(match[1],monthMap[match[3]],match[4]),second=isoDate(match[2],monthMap[match[3]],match[4]);if(first)out.push({value:first,index:match.index,raw:match[0]});if(second)out.push({value:second,index:match.index+.1,raw:match[0]});}
    const numericRange=/(\d{1,2})\s*(?:-|–|—|ถึง)\s*(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/g;
    while((match=numericRange.exec(source))){const first=isoDate(match[1],match[3],match[4]),second=isoDate(match[2],match[3],match[4]);if(first)out.push({value:first,index:match.index,raw:match[0]});if(second)out.push({value:second,index:match.index+.1,raw:match[0]});}
    const numeric=/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/g;
    while((match=numeric.exec(source))){const value=isoDate(match[1],match[2],match[3]);if(value)out.push({value,index:match.index,raw:match[0]});}
    const textual=new RegExp('(\\d{1,2})\\s*('+monthPattern+')\\s*(?:พ\\.?ศ\\.?\\s*)?(\\d{2,4})','g');
    while((match=textual.exec(source))){const value=isoDate(match[1],monthMap[match[2]],match[3]);if(value)out.push({value,index:match.index,raw:match[0]});}
    return out.sort((a,b)=>a.index-b.index).filter((x,i,a)=>i===0||x.value!==a[i-1].value||Math.abs(x.index-a[i-1].index)>.2);
  }
  function timesInText(text){
    const source=toArabic(text),out=[];let match;const re=/(?:เวลา\s*)?(\d{1,2})[.:](\d{2})\s*(?:น\.)?/g;
    while((match=re.exec(source))){const h=Number(match[1]),m=Number(match[2]);if(h<24&&m<60)out.push({value:String(h).padStart(2,'0')+':'+String(m).padStart(2,'0'),index:match.index});}
    return out;
  }
  function lineLocation(line){
    let m=line.match(/(?:สถานที่|(?:^|\s)ณ)\s*[:：]?\s*([^,;]+)$/);if(m)return normalizeSpaces(m[1]);
    if(/^\s*(?:คำสั่ง|เรื่อง|ที่(?:\s|[:：]))/.test(line))return'';
    if(/(?:โรงพยาบาล|กองบิน|สนามบิน|ศูนย์|สถาบัน|จังหวัด|จ\.)/.test(line))return normalizeSpaces(line.replace(/^\s*[-–•\d.)]+\s*/,''));
    return'';
  }
  function titleFromLines(lines){
    for(const line of lines){const m=line.match(/^\s*เรื่อง\s*[:：]?\s*(.+)$/);if(m&&m[1].trim().length>3)return normalizeSpaces(m[1]);}
    for(const line of lines)if(/ปฏิบัติ(?:ราชการ|ภารกิจ)|เดินทางไปราชการ|สนับสนุน|ตรวจเยี่ยม|อบรม|ประชุม/.test(line)&&line.length<180)return normalizeSpaces(line.replace(/^\s*[-–•\d.)]+\s*/,''));
    return 'ภารกิจจากเอกสาร';
  }
  function candidateNameFromLine(line){
    const re=new RegExp('(?:^|\\s)('+rankPattern+')\\s*([ก-๙A-Za-z][ก-๙A-Za-z.\\- ]{2,70})','i'),m=line.match(re);if(!m)return'';
    const rest=(m[1]+' '+m[2]).split(/(?:\s{2,}|หัวหน้าชุด|หัวหน้าคณะ|หัวหน้าทีม|เจ้าหน้าที่|ผู้รับผิดชอบ|ผู้ประสานงาน|แพทย์|พยาบาล|ตำแหน่ง|หน้าที่|ให้|เป็น|ปฏิบัติ|เดินทาง|วันที่|เวลา|ณ|,|;)/)[0];
    return normalizeSpaces(rest).replace(/[.)\-–]+$/,'').trim();
  }
  function roleFromLine(line){return /หัวหน้าชุด|หัวหน้าคณะ|หัวหน้าทีม|ผู้รับผิดชอบหลัก/.test(line)?'leader':'staff';}
  function findExisting(name,personnel){
    const target=normalizeName(name);if(!target)return null;
    let best=null;
    for(const person of personnel||[]){const n=normalizeName(person.name);if(!n)continue;if(n===target)return person;if(n.includes(target)||target.includes(n))best=best||person;}
    return best;
  }
  function parseMissionDocument(text,personnel=[]){
    const clean=toArabic(text).replace(/\r/g,'');
    const lines=clean.split('\n').map(normalizeSpaces).filter(Boolean);
    const allDates=datesInText(clean),allTimes=timesInText(clean);
    const uniqueDates=[...new Set(allDates.map(x=>x.value))],uniqueTimes=[...new Set(allTimes.map(x=>x.value))];
    const defaults={title:titleFromLines(lines),location:'',startDate:uniqueDates[0]||'',endDate:uniqueDates[1]||uniqueDates[0]||'',startTime:uniqueTimes[0]||'',endTime:uniqueTimes[1]||''};
    for(const line of lines){const loc=lineLocation(line);if(loc&&loc.length<160){defaults.location=loc;break;}}
    const found=new Map();
    const add=(name,line,person=null)=>{
      const key=person?.id||normalizeName(name);if(!key||found.has(key))return;
      const localDates=datesInText(line).map(x=>x.value),localTimes=timesInText(line).map(x=>x.value),loc=lineLocation(line);
      found.set(key,{personId:person?.id||'',name:person?.name||normalizeSpaces(name),role:roleFromLine(line),duty:normalizeSpaces(line).slice(0,260),title:defaults.title,location:loc||defaults.location,startDate:localDates[0]||defaults.startDate,endDate:localDates[1]||localDates[0]||defaults.endDate,startTime:localTimes[0]||defaults.startTime,endTime:localTimes[1]||defaults.endTime});
    };
    for(const line of lines){
      for(const person of personnel||[]){const raw=normalizeSpaces(person.name),needle=normalizeName(raw),hay=normalizeName(line);if(needle&&needle.length>=4&&hay.includes(needle))add(raw,line,person);}
      const candidate=candidateNameFromLine(line);if(candidate){const existing=findExisting(candidate,personnel);add(candidate,line,existing);}
    }
    if(!found.size)found.set('blank',{personId:'',name:'',role:'staff',duty:'',...defaults});
    return {defaults,rows:[...found.values()],text:clean,pageCount:0,method:'text'};
  }
  async function loadPdfJs(){
    if(!pdfLibPromise)pdfLibPromise=import(PDFJS_URL).then(lib=>{lib.GlobalWorkerOptions.workerSrc=PDFJS_WORKER;return lib;});
    return pdfLibPromise;
  }
  function loadTesseract(){
    if(window.Tesseract)return Promise.resolve(window.Tesseract);
    if(tesseractPromise)return tesseractPromise;
    tesseractPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=TESSERACT_URL;s.async=true;s.onload=()=>resolve(window.Tesseract);s.onerror=()=>reject(Error('โหลดระบบ OCR ไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ต'));document.head.appendChild(s);});
    return tesseractPromise;
  }
  function pageText(content){let out='';for(const item of content.items||[]){out+=String(item.str||'');out+=item.hasEOL?'\n':' ';}return out.replace(/ +\n/g,'\n').replace(/ {2,}/g,' ');}
  async function ocrPage(pdf,pageNo,onProgress){
    const Tesseract=await loadTesseract(),page=await pdf.getPage(pageNo),viewport=page.getViewport({scale:1.75}),canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    await page.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport}).promise;
    const worker=await Tesseract.createWorker(['tha','eng'],1,{logger:m=>{if(m.status==='recognizing text')onProgress?.({stage:'ocr',page:pageNo,progress:Number(m.progress)||0});}});
    try{const result=await worker.recognize(canvas);return result?.data?.text||'';}finally{await worker.terminate();}
  }
  async function extractPdf(file,{mode='auto',onProgress}={}){
    if(!file||file.type!=='application/pdf'&&!/\.pdf$/i.test(file.name||''))throw Error('กรุณาเลือกไฟล์ PDF');
    const pdfjs=await loadPdfJs(),bytes=new Uint8Array(await file.arrayBuffer());onProgress?.({stage:'loading',progress:.05});
    const pdf=await pdfjs.getDocument({data:bytes}).promise,pages=[],low=[];
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i),content=await page.getTextContent(),text=pageText(content);pages.push(text);if(text.replace(/\s/g,'').length<45)low.push(i);onProgress?.({stage:'text',page:i,total:pdf.numPages,progress:i/pdf.numPages});
    }
    let method='text';
    if(mode==='ocr'||(mode==='auto'&&low.length&&pages.join('').replace(/\s/g,'').length<Math.max(120,pdf.numPages*90))){
      method='ocr';const targets=mode==='ocr'?Array.from({length:Math.min(pdf.numPages,12)},(_,i)=>i+1):low.slice(0,12);
      for(let index=0;index<targets.length;index++){const pageNo=targets[index];onProgress?.({stage:'ocr-start',page:pageNo,total:targets.length,progress:index/targets.length});pages[pageNo-1]=await ocrPage(pdf,pageNo,onProgress);}
    }
    const text=pages.join('\n\n');onProgress?.({stage:'done',progress:1});return {text,pageCount:pdf.numPages,method,limitedOcr:(mode==='ocr'?pdf.numPages:low.length)>12};
  }

  async function imageToCanvas(file){
    let source=null,width=0,height=0,cleanup=()=>{};
    if(typeof createImageBitmap==='function'){
      source=await createImageBitmap(file,{imageOrientation:'from-image'});width=source.width;height=source.height;cleanup=()=>source.close?.();
    }else{
      const url=URL.createObjectURL(file),img=document.createElement('img');cleanup=()=>URL.revokeObjectURL(url);img.src=url;await img.decode();source=img;width=img.naturalWidth||img.width;height=img.naturalHeight||img.height;
    }
    const maxSide=2600,scale=Math.min(1,maxSide/Math.max(width,height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
    const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0,canvas.width,canvas.height);cleanup();return canvas;
  }
  async function extractImage(file,{onProgress}={}){
    const ok=file&&(String(file.type||'').startsWith('image/')||/\.(?:jpe?g|png|webp)$/i.test(file.name||''));if(!ok)throw Error('กรุณาเลือกไฟล์รูปภาพ JPG, PNG หรือ WebP');
    onProgress?.({stage:'image-load',progress:.08});const canvas=await imageToCanvas(file),Tesseract=await loadTesseract();onProgress?.({stage:'ocr-start',page:1,total:1,progress:.12});
    const worker=await Tesseract.createWorker(['tha','eng'],1,{logger:m=>{if(m.status==='recognizing text')onProgress?.({stage:'image-ocr',page:1,total:1,progress:Number(m.progress)||0});}});
    try{const result=await worker.recognize(canvas),text=result?.data?.text||'';onProgress?.({stage:'done',progress:1});return {text,pageCount:1,method:'ocr',kind:'image',limitedOcr:false};}finally{await worker.terminate();}
  }
  window.aeroPdfImporter={extractPdf,extractImage,parseMissionDocument,datesInText,timesInText,normalizeName};
})();
