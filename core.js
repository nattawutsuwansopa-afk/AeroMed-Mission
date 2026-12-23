// Adapted from SAR Announcement v234
    function missionDurationSuffix(start, end) {
      const day = value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value + 'T00:00:00Z') : NaN;
      const nights = (day(end) - day(start)) / 86400000;
      return Number.isInteger(nights) && nights >= 0 ? ' · จำนวน ' + (nights + 1) + ' วัน ' + nights + ' คืน' : '';
    }
    function formatThaiDate(value, short) {
      const date = new Date(value + 'T12:00:00');
      if (Number.isNaN(date.getTime())) return value;
      if (short) return date.getDate() + ' ' + ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][date.getMonth()] + ' ' + (date.getFullYear()+543);
      return thaiDays[date.getDay()] + 'ที่ ' + date.getDate() + ' ' + thaiMonths[date.getMonth()] + ' ' + (date.getFullYear()+543);
    }
    function assignmentIsVisible(item,today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(new Date())) {
      return !item.archived && item.status!=='completed' && item.status!=='cancelled' && (!item.endDate || item.endDate>=today);
    }
    function formatMoney(value) { return Number(value || 0).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2}); }
    const assignmentColors = ['#2563eb','#c2410c','#7c3aed','#047857','#be123c','#0369a1','#a16207','#be185d','#0f766e','#4f46e5','#854d0e','#475569'];
    function assignmentPeople(item) { return Array.from(new Set([item.leaderId].concat(item.staffIds || []).filter(Boolean))); }
    function personnelDateBlock(person,start,end){return (person?.unavailablePeriods || []).find(period=>period.startDate<=end && period.endDate>=start);}
    function assignmentConflict(personId,start,end,exceptId) {
      const blocked=personnelDateBlock((state.personnel || []).find(p=>p.id===personId),start,end);if(blocked)return {title:blocked.reason+' ('+formatThaiDate(blocked.startDate,true)+' – '+formatThaiDate(blocked.endDate,true)+')',dateBlock:true};
      return (state.assignments || []).find(function(item){ return !item.archived && item.status!=='cancelled' && item.id !== exceptId && item.startDate <= end && item.endDate >= start && assignmentPeople(item).includes(personId); });
    }
    function personnelName(id) { return (state.personnel || []).find(function(person){ return person.id === id; })?.name || 'ไม่พบรายชื่อ'; }
    function renderAssignmentStaff(item) {
      const ranks=new Map(orderedPersonnel().map(function(person,index){return [person.id,index];}));
      const ids=(item.staffIds || []).slice().sort(function(a,b){return (ranks.get(a) ?? Infinity)-(ranks.get(b) ?? Infinity);});
      return '<div class="mission-staff"><b>จนท.:</b>'+(ids.length?'<ol class="mission-staff-list">'+ids.map(function(id){const detail=item.participantDetails?.[id];return '<li>'+escapeHTML(personnelName(id))+(detail?.duty?'<small class="participant-duty">'+escapeHTML(detail.duty)+'</small>':'')+((detail?.startTime||detail?.endTime)?'<small class="participant-time">เวลา '+escapeHTML([detail.startTime,detail.endTime].filter(Boolean).join(' - '))+'</small>':'')+'</li>';}).join('')+'</ol>':'<span>ไม่มี</span>')+'</div>';
    }
    function orderedPersonnel() {
      return (state.personnel || []).map(function(person,index){return {person:person,rank:Number.isFinite(person.order)?person.order:index+1,index:index};}).filter(function(entry){return entry.person.active!==false;}).sort(function(a,b){return a.rank-b.rank || a.index-b.index;}).map(function(entry){return entry.person;});
    }
    function assignmentPrintDocument(items,scopeLabel,orientation=items.length===1?'portrait':'landscape',history=false){
      const safeOrientation=orientation==='portrait'?'portrait':'landscape',single=items.length===1,logo=state.settings?.logoDataUrl||'';
      const unique=new Set(items.flatMap(assignmentPeople)),amount=items.reduce((total,item)=>total+(Number(item.amount)||0),0);
      const cardItems=items.map(function(item,index){
        const color=assignmentColors.includes(item.color)?item.color:assignmentColors[0];
        return '<article class="mission" style="--mission-color:'+color+'"><h2 class="mission-heading"><span class="mission-number">'+String(index+1)+'.</span> <strong>'+escapeHTML(item.title)+'</strong> <span class="mission-place">'+escapeHTML(item.location || 'ไม่ระบุสถานที่')+'</span></h2><p class="category">'+escapeHTML(missionCategoryLabels[missionCategoryOf(item)])+'</p><p class="dates">'+escapeHTML(formatThaiDate(item.startDate,true))+' ถึง '+escapeHTML(formatThaiDate(item.endDate,true))+'</p><p class="leader"><b>หัวหน้าชุด:</b> '+escapeHTML(personnelName(item.leaderId))+(item.participantDetails?.[item.leaderId]?.duty?'<small class="participant-duty">'+escapeHTML(item.participantDetails[item.leaderId].duty)+'</small>':'')+'</p>'+renderAssignmentStaff(item)+'<div class="mission-totals"><span><b>ใช้กำลังพล:</b> '+assignmentPeople(item).length+' คน</span><span><b>จำนวนเงิน:</b> '+formatMoney(item.amount)+' บาท</span></div>'+(item.note?'<p class="notes"><b>หมายเหตุ:</b> '+escapeHTML(item.note)+'</p>':'')+'</article>';
      });
      const cards=cardItems.join('');
      function printTable(columns,layout){
        const rows=[];
        for(let index=0;index<cardItems.length;index+=columns){
          const group=items.slice(index,index+columns),long=group.some(item=>(item.staffIds || []).length>18 || String(item.note || '').length>800);
          const cells=cardItems.slice(index,index+columns).map(card=>'<td>'+card+'</td>');while(cells.length<columns)cells.push('<td class="empty-cell"></td>');
          rows.push('<tr'+(long?' class="allow-break"':'')+'>'+cells.join('')+'</tr>');
        }
        return '<table class="mission-print-table print-'+layout+'" aria-label="รายการภารกิจสำหรับพิมพ์"><colgroup>'+Array.from({length:columns},()=>'<col style="width:'+100/columns+'%">').join('')+'</colgroup><tbody>'+rows.join('')+'</tbody></table>';
      }
      const printTables=printTable(single?1:2,'portrait')+printTable(single?1:3,'landscape');
      return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${history?'ประวัติภารกิจที่เสร็จแล้ว':'รายการจัดข้าราชการไปปฏิบัติภารกิจ'}</title><style id="printPageStyle">@page{size:A4 ${safeOrientation};margin:15mm}</style><style>
      *{box-sizing:border-box}body{--page-width:297mm;--mission-columns:3;margin:0;font:10.5pt/1.5 Tahoma,Arial,sans-serif;color:#172a3e;background:#e9eef4}body[data-orientation="portrait"]{--page-width:210mm;--mission-columns:2}body[data-single="true"]{--mission-columns:1}
      .tools{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;justify-content:center;gap:10px;align-items:center;padding:12px 16px;background:#f8fafc;border-bottom:1px solid #cfdae5;box-shadow:0 2px 8px #16365312}.tools label{font-weight:700}.tools button,.tools select{min-height:42px;padding:8px 12px;border:1px solid #aabed0;border-radius:8px;background:#fff;color:#183b59;font:inherit;cursor:pointer}.tools button:first-of-type{background:#173f65;color:#fff;border-color:#173f65}.tools small{flex-basis:100%;text-align:center;color:#56687a;font-size:10pt}
      main{width:var(--page-width);max-width:calc(100% - 24px);padding:20mm;margin:18px auto;background:#fff;box-shadow:0 5px 24px #1536531c}.print-logo{display:block;width:22mm;height:22mm;object-fit:contain;margin:0 auto 3mm}h1{text-align:center;font-size:18pt;line-height:1.35;margin:0 0 5px}.subtitle{text-align:center;margin:0 0 10px;font-size:10pt;color:#526271}.summary{padding:8px 11px;border:1px solid #c1cfd8;border-radius:7px;margin:10px 0 14px;display:flex;flex-wrap:wrap;justify-content:center;text-align:center;gap:4px 18px;font-size:10pt;background:#f6f9fc}.summary b{font-variant-numeric:tabular-nums}
      .mission-print-table{display:none}.missions{display:grid;grid-template-columns:repeat(var(--mission-columns),minmax(0,1fr));gap:4mm;align-items:start}.mission{min-width:0;max-width:100%;border:1pt solid var(--mission-color);border-left-width:3pt;border-radius:8px;padding:10px 11px;break-inside:avoid;page-break-inside:avoid;overflow-wrap:anywhere}
      .mission-heading{font-size:14pt;font-weight:700;line-height:1.5;margin:0 0 3px;color:var(--mission-color)}.mission-number{font-size:9pt;font-weight:400;color:#6a7885;margin-right:3px}.mission-place{font-size:10.5pt;font-weight:700;color:#1a3045;margin-left:5px}.mission p{margin:5px 0}.mission .category{font-size:9pt;color:#5d6d7d;margin:3px 0 7px}.dates{font-size:10pt;font-weight:700;border-left:2pt solid var(--mission-color);padding:4px 7px;background:#f5f8fb}.leader{line-height:1.6}.mission-staff{margin:7px 0 0}.mission-staff-list{margin:3px 0 0;padding-left:24px}.mission-staff-list li{padding:1px 0 1px 2px;line-height:1.6;break-inside:avoid}.participant-duty,.participant-time{display:block;font-size:8.5pt;color:#66758b;font-weight:400;line-height:1.35}.mission-staff-list li::marker{color:var(--mission-color);font-weight:700}.mission-totals{display:flex;flex-wrap:wrap;gap:3px 14px;border-top:1px solid #d8e1e8;margin-top:9px;padding-top:7px;font-size:10pt}.notes{white-space:pre-wrap;font-size:10pt}.printed{margin:12px 0 0;font-size:8.5pt;color:#627181}
      @media screen and (max-width:800px){main{padding:18px}.missions{grid-template-columns:repeat(2,minmax(0,1fr))}body[data-single="true"] .missions{grid-template-columns:1fr}}@media screen and (max-width:540px){main{padding:14px}.missions{grid-template-columns:1fr}h1{font-size:16pt}}
      @media print{html,body{width:auto;min-width:0;margin:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}.tools{display:none!important}main{width:100%;max-width:100%;min-width:0;margin:0;padding:5mm;box-shadow:none}.missions{display:none!important}.mission-print-table{width:100%;max-width:100%;table-layout:fixed;border-collapse:collapse;border-spacing:0;margin:0}.mission-print-table td{min-width:0;vertical-align:top;padding:0 2mm 4mm;overflow-wrap:anywhere;word-break:normal}.mission-print-table td:first-child{padding-left:0}.mission-print-table td:last-child{padding-right:0}.mission-print-table tr{break-inside:avoid;page-break-inside:avoid}body[data-orientation="portrait"] .print-portrait,body[data-orientation="landscape"] .print-landscape{display:table}.mission{width:100%;min-width:0;max-width:100%;padding:3mm;box-shadow:none;border-radius:2mm;overflow:visible}.mission-print-table tr.allow-break,.mission-print-table tr.allow-break .mission{break-inside:auto;page-break-inside:auto}h1,.subtitle,.summary{break-after:avoid;page-break-after:avoid}.mission-heading,.category,.dates,.leader{break-after:avoid;page-break-after:avoid}.mission-staff-list{padding-left:6mm}.mission-staff-list li{padding:0 1mm 0 0;line-height:1.45;overflow-wrap:anywhere}.printed{break-inside:avoid;margin-top:3mm}}
      </style></head><body data-orientation="${safeOrientation}" data-single="${single}"><div class="tools"><label for="printOrientation">กระดาษ A4</label><select id="printOrientation" onchange="var value=this.value==='portrait'?'portrait':'landscape';document.body.dataset.orientation=value;document.getElementById('printPageStyle').textContent='@page{size:A4 '+value+';margin:15mm}'"><option value="portrait"${safeOrientation==='portrait'?' selected':''}>แนวตั้ง</option><option value="landscape"${safeOrientation==='landscape'?' selected':''}>แนวนอน</option></select><button type="button" onclick="window.print()">พิมพ์ / บันทึก PDF</button><button type="button" onclick="window.close()">ปิดหน้าพิมพ์</button><small>เลือกแนวกระดาษก่อนพิมพ์ · ขอบปลอดภัยสำหรับพิมพ์ · เลือก A4 และขนาด 100% / พอดีพื้นที่พิมพ์</small></div><main>${logo?'<img class="print-logo" src="'+escapeHTML(logo)+'" alt="โลโก้หน่วยงาน">':''}<h1>${history?'ประวัติภารกิจที่เสร็จแล้ว':'จัดข้าราชการไปปฏิบัติภารกิจ'}</h1><p class="subtitle">${escapeHTML(state.settings.unitName || 'หน่วยงาน')} · ${escapeHTML(scopeLabel)}</p><div class="summary"><span>ภารกิจ <b>${items.length}</b> รายการ</span><span>กำลังพลไม่ซ้ำ <b>${unique.size}</b> คน</span><span>รวม <b>${formatMoney(amount)}</b> บาท</span></div><section class="missions">${cards}</section>${printTables}<p class="printed">พิมพ์ข้อมูล ณ ${escapeHTML(new Intl.DateTimeFormat('th-TH',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Bangkok'}).format(new Date()))} · ${history?'เฉพาะภารกิจที่เสร็จแล้วที่เลือกไว้':'แสดงภารกิจปัจจุบันและที่กำลังจะมาถึง'}</p></main></body></html>`;
    }
    function openAssignmentPrintPreview(items,label,history=false){
      if(!canPermission('assignments',1) || !items.length)return;
      const popup=window.open('','_blank');if(!popup)return showToast('กรุณาอนุญาตหน้าต่างป๊อปอัปเพื่อเปิดหน้าพิมพ์');
      popup.opener=null;popup.document.open();popup.document.write(assignmentPrintDocument(items,label,undefined,history));popup.document.close();
      Promise.resolve(popup.document.fonts?.ready).then(()=>{if(!popup.closed){popup.focus();}});
    }
    function completedAssignments(today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(new Date())) {
      return (state.assignments || []).filter(item=>!item.archived && item.status!=='cancelled' && (item.status==='completed' || (item.endDate && item.endDate<today))).sort((a,b)=>String(b.endDate || '').localeCompare(String(a.endDate || '')));
    }
    function assignmentHistoryRows(query='',month='') {
      const q=query.trim().toLocaleLowerCase('th-TH');
      return completedAssignments().filter(item=>(!month || String(item.startDate || '').slice(0,7)<=month && String(item.endDate || item.startDate || '').slice(0,7)>=month) && (!q || [item.title,item.location,item.note,...assignmentPeople(item).map(personnelName)].join(' ').toLocaleLowerCase('th-TH').includes(q)));
    }
