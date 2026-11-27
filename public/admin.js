const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const api=async(url,opts={})=>{
  const {headers:optHeaders,...rest}=opts;
  const r=await fetch(url,{
    cache:'no-store',
    ...rest,
    headers:{'Content-Type':'application/json',...(optHeaders||{})}
  });
  if(r.status===401){location.href='/login.html';throw new Error('Unauthorized')}
  if(r.status===403){location.href='/dashboard.html';throw new Error('Forbidden')}

  const text=await r.text();
  let d={};
  if(text){
    try{d=JSON.parse(text)}
    catch{
      const preview=text.trim().slice(0,300)||r.statusText||'non-JSON response';
      if(!r.ok)throw new Error(`Server error ${r.status}: ${preview}`);
      throw new Error(`Server returned invalid JSON: ${preview}`);
    }
  }
  if(!r.ok)throw new Error(d.error||d.message||`Request failed (${r.status})`);
  return d;
};
let CFG=null,USERS=[],ME=null,META=null;
function msg(id,text,ok=true){const el=$(id);el.className=ok?'success':'error';el.textContent=text;setTimeout(()=>el.className='',4500)}

$$('.admin-tab').forEach(b=>b.onclick=()=>{$$('.admin-tab').forEach(x=>x.classList.remove('active'));$$('.admin-panel').forEach(x=>x.classList.remove('active'));b.classList.add('active');$('#tab-'+b.dataset.tab).classList.add('active')});
$('#logoutBtn').onclick=async()=>{await fetch('/api/auth/logout',{method:'POST'});location.href='/login.html'};

// V68 Channel Master: main channel (dicocokkan ke kolom TELEMED) dan
// sub channel (dicocokkan ke customer_code, tampil sebagai baris expand
// di bawah channel induknya).
let CH_CUSTOMERS=[];
async function loadChannelCustomers(){
  try{CH_CUSTOMERS=(await api('/api/admin/channel-customers')).customers||[]}catch{CH_CUSTOMERS=[]}
  const dl=$('#chCustomerList');
  if(dl)dl.innerHTML=CH_CUSTOMERS.map(c=>`<option value="${esc(c.code)}">${esc(c.code)} – ${esc(c.name)}${c.channel?` (Telemed: ${esc(c.channel)})`:''}</option>`).join('');
  const dt=$('#chTelemedList');
  if(dt)dt.innerHTML=[...new Set(CH_CUSTOMERS.map(c=>c.channel).filter(Boolean))].sort().map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
  $$('#channelTable tbody tr').forEach(updateChannelRowState);
}
function channelRow(c={name:'',rawName:'',sort:99,active:true,telemed:false,parent:'',matchBy:'telemed'}){
  const isSub=!!c.parent;
  return `<tr class="${isSub?'ch-sub-row':''}">
    <td><input class="ch-name" value="${esc(c.name)}" placeholder="mis. SHOPEE FARMA"></td>
    <td><select class="ch-parent" data-value="${esc(c.parent||'')}"></select></td>
    <td class="center"><span class="ch-matchby badge"></span><select class="ch-matchsel"><option value="telemed" ${c.matchBy!=='customer_code'?'selected':''}>Telemed</option><option value="customer_code" ${c.matchBy==='customer_code'?'selected':''}>Customer Code</option></select></td>
    <td><input class="ch-raw" value="${esc(c.rawName||(isSub?'':c.name))}"></td>
    <td class="ch-status"></td>
    <td><input class="ch-sort" type="number" value="${Number(c.sort||99)}"></td>
    <td class="center"><input class="ch-active" type="checkbox" ${c.active?'checked':''}></td>
    <td class="center"><input class="ch-telemed" type="checkbox" ${c.telemed?'checked':''}></td>
    <td class="action-cell"><button class="btn red remove-row">Remove</button></td>
  </tr>`;
}
function mainChannelNames(){
  return $$('#channelTable tbody tr')
    .filter(r=>!$('.ch-parent',r).value && !$('.ch-parent',r).dataset.value)
    .map(r=>$('.ch-name',r).value.trim().toUpperCase())
    .filter(Boolean);
}
function refreshParentOptions(){
  const mains=[...new Set(mainChannelNames())];
  $$('#channelTable tbody tr').forEach(r=>{
    const sel=$('.ch-parent',r);
    const cur=(sel.dataset.value!==undefined&&sel.dataset.value!=='')?sel.dataset.value:sel.value;
    const own=$('.ch-name',r).value.trim().toUpperCase();
    const opts=mains.filter(n=>n!==own);
    if(cur&&!opts.includes(cur))opts.push(cur);
    sel.innerHTML=`<option value="">— (channel utama)</option>`+opts.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('');
    sel.value=cur||'';
    delete sel.dataset.value;
  });
}
function updateChannelRowState(r){
  const parent=$('.ch-parent',r).value;
  const isSub=!!parent;
  r.classList.toggle('ch-sub-row',isSub);
  const mb=$('.ch-matchby',r), ms=$('.ch-matchsel',r);
  // Channel utama selalu Telemed; sub channel boleh pilih Telemed atau Customer Code.
  mb.textContent='Telemed';mb.className='ch-matchby badge open';
  mb.style.display=isSub?'none':'';ms.style.display=isSub?'':'none';
  const byCode=isSub&&ms.value==='customer_code';
  const raw=$('.ch-raw',r);
  raw.placeholder=!isSub?'sama persis dgn kolom TELEMED':byCode?'kode customer, mis. SHOPEEFARMA':'nilai TELEMED, mis. SHOPEE FARMA';
  if(!isSub)raw.removeAttribute('list');else raw.setAttribute('list',byCode?'chCustomerList':'chTelemedList');
  // Online ikut induk
  const tel=$('.ch-telemed',r);
  if(isSub){
    const pr=$$('#channelTable tbody tr').find(x=>!$('.ch-parent',x).value&&$('.ch-name',x).value.trim().toUpperCase()===parent);
    tel.checked=pr?$('.ch-telemed',pr).checked:false;
    tel.disabled=true;tel.title='Online mengikuti channel induk';
  }else{tel.disabled=false;tel.title=''}
  // Status data
  const st=$('.ch-status',r);
  if(!isSub){st.innerHTML='<span class="ch-hint">–</span>';return}
  const codes=raw.value.split(',').map(x=>x.trim().toUpperCase()).filter(Boolean);
  if(!codes.length){st.innerHTML='<span class="badge closed">Wajib diisi</span>';return}
  if(!byCode){
    const known=new Set(CH_CUSTOMERS.map(c=>c.channel));
    st.innerHTML=codes.map(v=>known.has(v)
      ?`<span class="badge open">✔ ${esc(v)} ada di data</span>`
      :`<span class="badge closed" title="Nilai ini belum ditemukan di data tersimpan. Cek ejaan, atau sync ulang data setelah Metabase direvisi.">⚠ ${esc(v)} belum ada di data</span>`).join(' ');
    return;
  }
  st.innerHTML=codes.map(code=>{
    const c=CH_CUSTOMERS.find(x=>x.code===code);
    if(!c)return `<span class="badge closed" title="Kode ini belum ditemukan di data yang tersimpan. Cek ejaan, atau sync ulang data setelah Metabase direvisi.">⚠ ${esc(code)} belum ada di data</span>`;
    const warn=c.channel&&c.channel!==parent;
    return `<span class="badge ${warn?'closed':'open'}" title="Telemed di data: ${esc(c.channel||'-')}">${warn?'⚠':'✔'} ${esc(c.name)}${warn?` (Telemed ${esc(c.channel)}, bukan ${esc(parent)} — pilih "Telemed" dan isi ${esc(c.channel)})`:''}</span>`;
  }).join(' ');
}
function sortChannelsForView(list){
  const mains=list.filter(c=>!c.parent).sort((a,b)=>(a.sort||999)-(b.sort||999));
  const out=[];
  for(const m of mains){out.push(m);out.push(...list.filter(c=>c.parent===m.name).sort((a,b)=>(a.sort||999)-(b.sort||999)))}
  out.push(...list.filter(c=>c.parent&&!mains.some(m=>m.name===c.parent)));
  return out;
}
function bindChannelRows(){
  bindRemove();
  $$('#channelTable tbody tr').forEach(r=>{
    if(r.dataset.bound)return;r.dataset.bound='1';
    $('.ch-name',r).addEventListener('change',()=>{refreshParentOptions();$$('#channelTable tbody tr').forEach(updateChannelRowState)});
    $('.ch-parent',r).addEventListener('change',()=>{refreshParentOptions();$$('#channelTable tbody tr').forEach(updateChannelRowState)});
    $('.ch-raw',r).addEventListener('input',()=>updateChannelRowState(r));
    $('.ch-matchsel',r).addEventListener('change',()=>updateChannelRowState(r));
    $('.ch-telemed',r).addEventListener('change',()=>$$('#channelTable tbody tr').forEach(updateChannelRowState));
  });
  refreshParentOptions();
  $$('#channelTable tbody tr').forEach(updateChannelRowState);
}
function renderChannels(){$('#channelTable tbody').innerHTML=sortChannelsForView(CFG.channels||[]).map(channelRow).join('');bindChannelRows();loadChannelCustomers()}
function collectChannels(){return $$('#channelTable tbody tr').map(r=>{const parent=$('.ch-parent',r).value;return {name:$('.ch-name',r).value,parent,matchBy:parent?$('.ch-matchsel',r).value:'telemed',rawName:$('.ch-raw',r).value,sort:Number($('.ch-sort',r).value||99),active:$('.ch-active',r).checked,telemed:$('.ch-telemed',r).checked}})}
$('#addChannel').onclick=()=>{$('#channelTable tbody').insertAdjacentHTML('beforeend',channelRow());bindChannelRows()};
$('#addSubChannel').onclick=()=>{const first=mainChannelNames()[0]||'';$('#channelTable tbody').insertAdjacentHTML('beforeend',channelRow({name:'',rawName:'',sort:1,active:true,telemed:false,parent:first,matchBy:'telemed'}));bindChannelRows()};
$('#saveChannels').onclick=async()=>{try{CFG.channels=collectChannels();await saveConfig();renderChannels();renderTarget();msg('#channelMsg','Channel master saved.')}catch(e){msg('#channelMsg',e.message,false)}};

function storeRow(s={name:'',rawName:'',pt:'EFM',storeStatus:'Existing Store',active:true}){return `<tr><td><input class="st-name" value="${esc(s.name)}"></td><td><input class="st-raw" value="${esc(s.rawName)}"></td><td><select class="st-pt"><option ${s.pt==='EFM'?'selected':''}>EFM</option><option ${s.pt==='EFIT'?'selected':''}>EFIT</option><option ${s.pt==='ESB'?'selected':''}>ESB</option></select></td><td><select class="st-status"><option value="Existing Store" ${s.storeStatus!=='New Store'?'selected':''}>Existing Store</option><option value="New Store" ${s.storeStatus==='New Store'?'selected':''}>New Store</option></select></td><td class="center"><input class="st-active" type="checkbox" ${s.active?'checked':''}></td><td class="action-cell"><button class="btn red remove-row">Remove</button></td></tr>`}
function renderStores(){$('#storeTable tbody').innerHTML=CFG.stores.map(storeRow).join('');bindRemove()}
function collectStores(){return $$('#storeTable tbody tr').map(r=>({name:$('.st-name',r).value,rawName:$('.st-raw',r).value,pt:$('.st-pt',r).value,storeStatus:$('.st-status',r).value,active:$('.st-active',r).checked}))}
$('#addStore').onclick=()=>{$('#storeTable tbody').insertAdjacentHTML('beforeend',storeRow());bindRemove()};
$('#saveStores').onclick=async()=>{try{CFG.stores=collectStores();await saveConfig();msg('#storeMsg','Store / PT master saved.')}catch(e){msg('#storeMsg',e.message,false)}};
function bindRemove(){$$('.remove-row').forEach(b=>b.onclick=()=>b.closest('tr').remove())}
async function saveConfig(){const d=await api('/api/admin/config',{method:'PUT',body:JSON.stringify(CFG)});CFG=d.config;return d}

function renderTarget(){const month=$('#targetConfigMonth').value;const t=CFG.targets[month]||{};$('#targetTable tbody').innerHTML=CFG.channels.filter(c=>c.active&&!c.parent).sort((a,b)=>a.sort-b.sort).map(c=>`<tr><td>${esc(c.name)}</td><td><input class="target-value" data-channel="${esc(c.name)}" type="number" value="${Number(t[c.name]||0)}"></td></tr>`).join('')}
$('#loadTarget').onclick=renderTarget;
$('#saveTarget').onclick=async()=>{try{const month=$('#targetConfigMonth').value;if(!month)throw new Error('Choose target month');CFG.targets[month]=CFG.targets[month]||{};$$('.target-value').forEach(x=>CFG.targets[month][x.dataset.channel]=Number(x.value||0));await saveConfig();msg('#targetMsg','Target Online saved for '+month)}catch(e){msg('#targetMsg',e.message,false)}};


function mappedCategoriesAdmin(){
  const raw=[...new Set([
    ...(META?.rawCategories||[]),
    ...Object.keys(CFG.categoryMap||{})
  ].map(x=>String(x).trim().toUpperCase()).filter(Boolean))];
  return [...new Set(raw.map(x=>String(CFG.categoryMap?.[x]||x).trim().toUpperCase()).filter(Boolean))]
    .sort((a,b)=>{
      const sa=Number(CFG.categorySort?.[a]??META?.categorySort?.[a]??9999);
      const sb=Number(CFG.categorySort?.[b]??META?.categorySort?.[b]??9999);
      return sa-sb || a.localeCompare(b);
    });
}

function renderCategoryTarget(){
  const month=$('#categoryTargetConfigMonth').value;
  const t=CFG.categoryTargets?.[month]||{};
  $('#categoryTargetTable tbody').innerHTML=mappedCategoriesAdmin().map(c=>`<tr><td>${esc(c)}</td><td><input class="category-target-value" data-category="${esc(c)}" type="number" value="${Number(t[c]||0)}"></td></tr>`).join('');
}
$('#loadCategoryTarget').onclick=renderCategoryTarget;
$('#saveCategoryTarget').onclick=async()=>{
  try{
    const month=$('#categoryTargetConfigMonth').value;
    if(!month)throw new Error('Choose target month');
    CFG.categoryTargets=CFG.categoryTargets||{};
    CFG.categoryTargets[month]={};
    $$('.category-target-value').forEach(x=>CFG.categoryTargets[month][x.dataset.category]=Number(x.value||0));
    await saveConfig();
    msg('#categoryTargetMsg','Target Category saved for '+month);
  }catch(e){msg('#categoryTargetMsg',e.message,false)}
};

function categoryMapRow(raw='',mapped='',sort=99){
  return `<tr><td><input class="cat-raw" value="${esc(raw)}"></td><td><input class="cat-map" value="${esc(mapped||raw)}"></td><td><input class="cat-sort" type="number" min="1" step="1" value="${Number(sort||99)}"></td><td class="action-cell"><button class="btn red remove-row">Remove</button></td></tr>`;
}
function renderCategoryMap(){
  const raw=[...new Set([
    ...(META?.rawCategories||[]),
    ...Object.keys(CFG.categoryMap||{})
  ].map(x=>String(x).trim().toUpperCase()).filter(Boolean))].sort((a,b)=>{
    const ma=String(CFG.categoryMap?.[a]||a).trim().toUpperCase();
    const mb=String(CFG.categoryMap?.[b]||b).trim().toUpperCase();
    const sa=Number(CFG.categorySort?.[ma]??META?.categorySort?.[ma]??9999);
    const sb=Number(CFG.categorySort?.[mb]??META?.categorySort?.[mb]??9999);
    return sa-sb || ma.localeCompare(mb) || a.localeCompare(b);
  });
  $('#categoryMapTable tbody').innerHTML=raw.map(r=>{
    const mapped=String(CFG.categoryMap?.[r]||r).trim().toUpperCase();
    const sort=Number(CFG.categorySort?.[mapped]??META?.categorySort?.[mapped]??99);
    return categoryMapRow(r,mapped,sort);
  }).join('');
  bindRemove();
}
function collectCategoryMap(){
  const map={},sort={};
  $$('#categoryMapTable tbody tr').forEach(r=>{
    const raw=$('.cat-raw',r).value.trim().toUpperCase();
    const mapped=$('.cat-map',r).value.trim().toUpperCase();
    const order=Number($('.cat-sort',r).value||99);
    if(raw&&mapped){
      map[raw]=mapped;
      if(sort[mapped]===undefined || order<sort[mapped])sort[mapped]=order;
    }
  });
  return {map,sort};
}
$('#addCategoryMap').onclick=()=>{$('#categoryMapTable tbody').insertAdjacentHTML('beforeend',categoryMapRow('','',99));bindRemove()};
$('#saveCategoryMap').onclick=async()=>{
  try{
    const collected=collectCategoryMap();
    CFG.categoryMap=collected.map;
    CFG.categorySort=collected.sort;
    await saveConfig();
    META=await api('/api/meta');
    renderCategoryMap();
    renderCategoryTarget();
    msg('#categoryMapMsg','Mapping Category saved. Semua filter Category mengikuti mapping terbaru.');
  }catch(e){msg('#categoryMapMsg',e.message,false)}
};


function syncDate(v){
  if(!v)return '-';
  try{return new Date(v).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'})+' WIB'}
  catch{return v}
}
function syncDuration(ms){
  const n=Number(ms||0);
  if(!n)return '-';
  if(n<1000)return `${n} ms`;
  const s=Math.round(n/1000);
  if(s<60)return `${s} sec`;
  return `${Math.floor(s/60)}m ${s%60}s`;
}
async function loadAutoSyncStatus(){
  const s=await api('/api/admin/auto-sync/status?_='+Date.now(),{cache:'no-store'});
  $('#autoSyncConfigured').textContent=s.configured?'READY':'NOT CONFIGURED';
  $('#autoSyncConfigured').className=s.configured?'status-ok':'status-bad';
  $('#autoSyncSource').textContent=`${s.source||'Metabase'}${s.metabaseHost?' • '+s.metabaseHost:''}`;
  $('#autoSyncSchedule').textContent=s.schedule||'Manual • RUN NOW';
  $('#autoSyncDateRule').textContent=s.dateRule||'Tanggal 1 bulan berjalan → tanggal hari ini';
  $('#autoSyncResult').textContent=s.running?'RUNNING':(s.lastResult||'-');
  $('#autoSyncResult').className=s.running?'status-running':s.lastResult==='SUCCESS'?'status-ok':s.lastResult==='FAILED'?'status-bad':'';
  $('#autoSyncLastRun').textContent=syncDate(s.lastSuccessAt||s.lastAttemptAt);
  $('#autoSyncRange').textContent=s.lastStartDate&&s.lastEndDate?`${s.lastStartDate} → ${s.lastEndDate}`:'-';
  $('#autoSyncRows').textContent=s.lastRows==null?'-':Number(s.lastRows).toLocaleString('id-ID');
  $('#autoSyncDuration').textContent=syncDuration(s.lastDurationMs);
  const trig=String(s.lastTrigger||'');
  $('#autoSyncTrigger').textContent=trig.startsWith('admin:')
    ?`RUN NOW • ${trig.slice(6)}`
    :(trig==='cron-primary'?'SCHEDULER • tiap 1 jam':(trig||'-'));
  $('#runAutoSync').disabled=!s.configured||s.running;
  // V65: source info + bulk progress
  const si=s.sources||{};
  const srcTxt=x=>x?`Question ${x.questionId} • sales = ${x.salesField} • ${x.host}${x.configured?'':' • BELUM ADA CREDENTIAL'}`:'';
  if($('#syncSourceOldInfo'))$('#syncSourceOldInfo').textContent=srcTxt(si.old);
  renderSchedulerInfo(s.scheduler||{});
  const bk=s.bulk||{};
  const cancel=$('#cancelBulkSync');if(cancel)cancel.classList.toggle('hidden',!bk.running);
  if(bk.running){
    $('#autoSyncResult').textContent=`RUNNING • bulan ${Math.min(bk.done+1,bk.total)}/${bk.total}`;
    $('#autoSyncResult').className='status-running';
  }

  const err=$('#autoSyncError');
  if(s.lastError){
    err.textContent=`Last Error: ${s.lastError}`;
    err.classList.remove('hidden');
  }else{
    err.textContent='';
    err.classList.add('hidden');
  }
  return s;
}
function renderSchedulerInfo(sc){
  const cb=$('#schedulerEnabled');if(!cb)return;
  cb.checked=!!sc.enabled;cb.disabled=!!sc.forcedOff;
  const st=$('#schedulerStateText');
  st.textContent=sc.forcedOff?'OFF (dimatikan lewat Railway Variable)':sc.enabled?'ON • update otomatis aktif':'OFF • hanya RUN NOW';
  st.className=sc.enabled?'status-ok':'status-bad';
  const t=v=>v?new Date(v).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Jakarta'})+' WIB':'-';
  $('#schedulerNextRun').textContent=sc.enabled?t(sc.nextRunAt):'-';
  $('#schedulerLastRun').textContent=sc.lastAttemptAt?syncDate(sc.lastAttemptAt):'-';
  const r=$('#schedulerLastResult');
  r.textContent=sc.lastResult||'-';
  r.className=sc.lastResult==='SUCCESS'?'status-ok':sc.lastResult==='FAILED'?'status-bad':sc.lastResult==='RUNNING'?'status-running':'';
  r.title=sc.lastError||'';
}
if($('#schedulerEnabled'))$('#schedulerEnabled').onchange=async e=>{
  const enabled=e.target.checked;
  if(!enabled&&!confirm('Matikan scheduler otomatis? Update sales hanya akan jalan lewat RUN NOW.')){e.target.checked=true;return}
  try{
    const r=await api('/api/admin/auto-sync/scheduler',{method:'POST',body:JSON.stringify({enabled})});
    renderSchedulerInfo(r.scheduler);msg('#autoSyncMsg',r.message);
  }catch(err){e.target.checked=!enabled;msg('#autoSyncMsg',err.message,false)}
};
$('#refreshAutoSync').onclick=async()=>{
  try{await loadAutoSyncStatus();msg('#autoSyncMsg','Status refreshed.')}
  catch(e){msg('#autoSyncMsg',e.message,false)}
};

function syncPeriodMode(){
  return document.querySelector('input[name="autoSyncPeriodMode"]:checked')?.value||'current';
}

function dateOnlyLocal(d){
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function initAutoSyncPeriodControls(){
  const todayText=META?.uploadPolicy?.today||dateOnlyLocal(new Date());
  const today=new Date(todayText+'T00:00:00');
  const prevStart=new Date(today.getFullYear(),today.getMonth()-1,1);
  const prevEnd=new Date(today.getFullYear(),today.getMonth(),0);

  const start=$('#autoSyncStartDate');
  const end=$('#autoSyncEndDate');
  if(start && !start.value)start.value=dateOnlyLocal(prevStart);
  if(end && !end.value)end.value=dateOnlyLocal(prevEnd);

  if(start){start.min='2025-01-01';start.max=todayText}
  if(end){end.min='2025-01-01';end.max=todayText}

  // V65 bulk month selects: Jan 2025 .. current month
  const curMonth=todayText.slice(0,7),monthsList=[];
  for(let y=2025,m=1;`${y}-${String(m).padStart(2,'0')}`<=curMonth;m++){if(m>12){m=1;y++}const k=`${y}-${String(m).padStart(2,'0')}`;if(k>curMonth)break;monthsList.push(k)}
  const mLabel=k=>new Date(k+'-01T00:00:00').toLocaleDateString('id-ID',{month:'short',year:'numeric'});
  const fm=$('#autoSyncFromMonth'),tm=$('#autoSyncToMonth');
  if(fm&&!fm.options.length){fm.innerHTML=monthsList.map(k=>`<option value="${k}">${mLabel(k)}</option>`).join('');fm.value=monthsList[0]}
  if(tm&&!tm.options.length){tm.innerHTML=monthsList.map(k=>`<option value="${k}">${mLabel(k)}</option>`).join('');tm.value=curMonth}

  $$('input[name="autoSyncPeriodMode"]').forEach(r=>r.onchange=()=>{
    const mode=syncPeriodMode(),manual=mode==='manual',bulk=mode==='bulk';
    $('#autoSyncManualRange').classList.toggle('hidden',!manual);
    $('#autoSyncBulkRange').classList.toggle('hidden',!bulk);
    const rule=$('#autoSyncDateRule');
    if(rule)rule.textContent=bulk?'Beberapa bulan • Replace per bulan':manual?'Manual: 1 bulan • Replace month':'Default: bulan berjalan';
  });
}

function selectedAutoSyncSource(){
  return 'old'; // V73: Metabase New dihapus
}
function selectedAutoSyncRequest(){
  const mode=syncPeriodMode(),source=selectedAutoSyncSource();
  if(mode==='bulk'){
    const fromMonth=$('#autoSyncFromMonth').value,toMonth=$('#autoSyncToMonth').value;
    if(!fromMonth||!toMonth||fromMonth>toMonth)throw new Error('Bulan Awal harus sebelum atau sama dengan Bulan Akhir.');
    return {mode:'bulk',fromMonth,toMonth,source};
  }
  if(mode!=='manual')return {mode:'current',source};

  const startDate=$('#autoSyncStartDate').value;
  const endDate=$('#autoSyncEndDate').value;
  if(!startDate || !endDate)throw new Error('Pilih Start Date dan End Date.');

  return {mode:'manual',startDate,endDate,source};
}
if($('#cancelBulkSync'))$('#cancelBulkSync').onclick=async()=>{
  if(!confirm('Hentikan refresh beberapa bulan? Bulan yang sedang diproses tetap diselesaikan dulu.'))return;
  try{const r=await api('/api/admin/auto-sync/bulk-cancel',{method:'POST',body:'{}'});msg('#autoSyncMsg',r.message)}catch(e){msg('#autoSyncMsg',e.message,false)}
};
async function runBulkAutoSync(request){
  const b=$('#runAutoSync');
  const srcLabel='Metabase Old';
  const accepted=await api('/api/admin/auto-sync/run',{method:'POST',body:JSON.stringify(request)});
  b.textContent='SYNCING...';
  const started=Date.now();let s=null;
  while(Date.now()-started<4*60*60*1000){
    await new Promise(r=>setTimeout(r,5000));
    s=await loadAutoSyncStatus();
    const bk=s.bulk||{};
    msg('#autoSyncMsg',`${srcLabel} • Refresh ${accepted.total} bulan (${accepted.fromMonth} → ${accepted.toMonth}) • sedang: ${bk.current||'-'} • selesai ${bk.done||0}/${bk.total||accepted.total} • berhasil ${(bk.ok||[]).length} • gagal ${(bk.failed||[]).length}`);
    if(!bk.running)break;
  }
  const bk=s?.bulk||s?.lastBulk||{};
  const failed=bk.failed||[];
  const summary=`Selesai${bk.cancelled?' (dihentikan)':''}: ${(bk.ok||[]).length} bulan berhasil, ${failed.length} gagal.`;
  if(failed.length)msg('#autoSyncMsg',`${summary} Gagal: ${failed.map(f=>f.month).join(', ')}. Ulangi bulan tersebut lewat Periode Manual atau jalankan lagi rentangnya.`,false);
  else msg('#autoSyncMsg',summary);
  META=await api('/api/meta');renderRuntime();renderMonthStorage();renderUploadHistory();
}

$('#runAutoSync').onclick=async()=>{
  const b=$('#runAutoSync');

  let request;
  try{
    request=selectedAutoSyncRequest();
  }catch(e){
    return msg('#autoSyncMsg',e.message,false);
  }

  let confirmText='';
  const srcLabel='Metabase Old (sales = sub_total_inv)';
  if(request.mode==='bulk'){
    const n=(()=>{let [y,m]=request.fromMonth.split('-').map(Number),c=0;const [ty,tm]=request.toMonth.split('-').map(Number);while(y<ty||(y===ty&&m<=tm)){c++;m++;if(m>12){m=1;y++}}return c})();
    if(!confirm(`Refresh ${n} bulan (${request.fromMonth} → ${request.toMonth}) dari ${srcLabel}?\n\nPERHATIAN: data setiap bulan tersebut akan DIREPLACE seluruhnya.\nPerkiraan waktu ±${Math.ceil(n*2)} menit. Halaman ini boleh ditutup; proses tetap berjalan di server.`))return;
    try{
      b.disabled=true;b.textContent='STARTING...';
      await runBulkAutoSync(request);
    }catch(e){msg('#autoSyncMsg',e.message,false)}
    finally{b.textContent='RUN NOW';const s=await loadAutoSyncStatus().catch(()=>null);b.disabled=!s?.configured||!!s?.running}
    return;
  }
  if(request.mode==='manual'){
    const targetMonth=request.startDate.slice(0,7);
    confirmText=
      `Update Sales dari ${srcLabel}\nperiode ${request.startDate} → ${request.endDate}?\n\n`+
      `PERHATIAN: data folder ${targetMonth} yang sudah ada akan DIREPLACE seluruhnya oleh hasil update ini.`;
  }else{
    confirmText=`Jalankan Update Sales bulan berjalan dari ${srcLabel}, tanggal 1 sampai hari ini? Data bulan berjalan akan direplace dengan hasil terbaru.`;
  }

  if(!confirm(confirmText))return;

  try{
    b.disabled=true;b.textContent='STARTING...';
    msg('#autoSyncMsg','Memulai Update Sales Metabase...');

    const accepted=await api('/api/admin/auto-sync/run',{
      method:'POST',
      body:JSON.stringify(request)
    });

    b.textContent='SYNCING...';
    msg(
      '#autoSyncMsg',
      `Update Sales berjalan di background • ${accepted.startDate} → ${accepted.endDate}. `+
      `Halaman ini akan mengecek status otomatis setiap 5 detik.`
    );

    let finalStatus=null;
    const pollStarted=Date.now();
    const maxPollMs=30*60*1000;

    while(Date.now()-pollStarted<maxPollMs){
      await new Promise(resolve=>setTimeout(resolve,5000));
      const s=await loadAutoSyncStatus();
      if(!s.running){
        finalStatus=s;
        break;
      }
    }

    if(!finalStatus){
      throw new Error('Update masih berjalan lebih dari 30 menit. Gunakan Refresh Status untuk memantau proses.');
    }

    if(finalStatus.lastResult!=='SUCCESS'){
      throw new Error(finalStatus.lastError||`Update selesai dengan status ${finalStatus.lastResult||'FAILED'}`);
    }

    msg(
      '#autoSyncMsg',
      `SUCCESS • folder ${finalStatus.lastTargetMonth||accepted.targetMonth} • `+
      `${finalStatus.lastStartDate||accepted.startDate} → ${finalStatus.lastEndDate||accepted.endDate} • `+
      `${Number(finalStatus.lastRows||0).toLocaleString('id-ID')} rows • `+
      `${Number(finalStatus.lastReplacedRows||0).toLocaleString('id-ID')} previous rows replaced`
    );

    META=await api('/api/meta');
    renderRuntime();
    renderMonthStorage();
    renderUploadHistory();
  }catch(e){
    msg('#autoSyncMsg',e.message,false);
    await loadAutoSyncStatus().catch(()=>{});
  }finally{
    b.textContent='RUN NOW';
    const s=await loadAutoSyncStatus().catch(()=>null);
    b.disabled=!s?.configured||!!s?.running;
  }
};

async function loadUsers(){USERS=await api('/api/admin/users');renderUsers()}
function renderUsers(){$('#userTable tbody').innerHTML=USERS.map(u=>`<tr data-id="${u.id}"><td>${esc(u.username)}</td><td><input class="u-name" value="${esc(u.displayName||u.username)}"></td><td><select class="u-role"><option value="guest" ${u.role==='guest'?'selected':''}>Guest</option><option value="admin" ${u.role==='admin'?'selected':''}>Admin</option></select></td><td class="center"><input class="u-active" type="checkbox" ${u.active?'checked':''}></td><td><input class="u-pass" type="password" placeholder="Leave blank"></td><td class="action-cell"><button class="btn save-user">Save</button> <button class="btn red delete-user">Delete</button></td></tr>`).join('');$$('.save-user').forEach(b=>b.onclick=()=>saveUser(b.closest('tr')));$$('.delete-user').forEach(b=>b.onclick=()=>deleteUser(b.closest('tr')))}
async function saveUser(r){try{const body={displayName:$('.u-name',r).value,role:$('.u-role',r).value,active:$('.u-active',r).checked};if($('.u-pass',r).value)body.password=$('.u-pass',r).value;await api('/api/admin/users/'+r.dataset.id,{method:'PUT',body:JSON.stringify(body)});await loadUsers();msg('#userMsg','User updated.')}catch(e){msg('#userMsg',e.message,false)}}
async function deleteUser(r){if(!confirm('Delete this user?'))return;try{await api('/api/admin/users/'+r.dataset.id,{method:'DELETE'});await loadUsers();msg('#userMsg','User deleted.')}catch(e){msg('#userMsg',e.message,false)}}
$('#addUser').onclick=async()=>{try{const body={username:$('#newUsername').value,displayName:$('#newDisplayName').value,password:$('#newPassword').value,role:$('#newRole').value};await api('/api/admin/users',{method:'POST',body:JSON.stringify(body)});$('#newUsername').value=$('#newDisplayName').value=$('#newPassword').value='';await loadUsers();msg('#userMsg','User created.')}catch(e){msg('#userMsg',e.message,false)}};

function renderUploadPolicy(){
  const p=META?.uploadPolicy;if(!p)return;
  $('#uploadPolicy').innerHTML=
    `<b>Monthly Storage Policy</b> &nbsp; `+
    `Tidak ada monthly closing. Admin dapat upload / replace bulan mana pun dari <b>Jan 2025 sampai Dec 2028</b> kapan saja. `+
    `File Excel harus berisi tepat satu bulan yang sama dengan Month Folder yang dipilih.`;
}

function monthName(key){
  const [y,m]=key.split('-').map(Number);
  return new Date(Date.UTC(y,m-1,1)).toLocaleDateString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'});
}

function fallbackMonthSlots(){
  const out=[];
  for(let y=2025;y<=2028;y++){
    for(let m=1;m<=12;m++){
      out.push({
        month:`${y}-${String(m).padStart(2,'0')}`,
        status:'NO DATA',rowCount:0,minDate:null,maxDate:null,
        updatedAt:null,uploadedBy:null,sourceFile:null
      });
    }
  }
  return out;
}

function monthSlots(){
  const apiSlots=Array.isArray(META?.monthSlots)?META.monthSlots:[];
  return apiSlots.length?apiSlots:fallbackMonthSlots();
}

function initMonthSelect(){
  const slots=monthSlots();
  const p=META?.uploadPolicy||{};
  const el=$('#uploadMonth');
  el.innerHTML=slots.map(s=>`<option value="${s.month}">${monthName(s.month)} — ${Number(s.rowCount||0)>0?'DATA':'NO DATA'}</option>`).join('');
  const preferred=slots.find(s=>s.month===p.currentMonth) || slots.find(s=>s.month==='2026-09') || slots[0];
  if(preferred)el.value=preferred.month;
  const info=$('#monthSelectorInfo');
  if(info) info.textContent=`${slots.length} month folders available • Jan 2025 – Dec 2028 • any month can be replaced anytime`;
}

function renderMonthStorage(){
  const year=$('#monthYear').value;
  const slots=monthSlots().filter(s=>s.month.startsWith(year+'-'));
  $('#monthStorageTable tbody').innerHTML=slots.map(s=>{
    const effectiveStatus=s.rowCount?'DATA':'NO DATA';
    const cls=s.rowCount?'open':'empty';
    return `<tr>
      <td><b>${esc(s.month)}</b><br><span class="muted-mini">/app/data/monthly/${esc(s.month.slice(0,4))}/${esc(s.month.slice(5))}.json.gz</span></td>
      <td class="center"><span class="badge ${cls}">${esc(effectiveStatus)}</span></td>
      <td class="num">${Number(s.rowCount||0).toLocaleString()}</td>
      <td>${esc(s.minDate||'-')} → ${esc(s.maxDate||'-')}</td>
      <td>${s.updatedAt?new Date(s.updatedAt).toLocaleString('en-GB'):'-'}</td>
      <td>${esc(s.uploadedBy||'-')}</td>
      <td>${esc(s.sourceFile||'-')}</td>
      <td><button class="btn select-month" data-month="${s.month}">Select</button></td>
    </tr>`;
  }).join('');
  $$('.select-month').forEach(b=>b.onclick=()=>{
    $('#uploadMonth').value=b.dataset.month;
    $('#uploadMonth').scrollIntoView({behavior:'smooth',block:'center'});
  });
}

function renderUploadHistory(){
  const rows=META?.runtime?.uploadHistory||[];
  $('#uploadHistoryTable tbody').innerHTML=rows.length?rows.map(x=>`
    <tr>
      <td>${x.uploadedAt?new Date(x.uploadedAt).toLocaleString('en-GB'):'-'}</td>
      <td>${esc(x.uploadedBy||'-')}</td>
      <td><b>${esc(x.targetMonth||'-')}</b></td>
      <td>${esc(x.sourceFile||'-')}</td>
      <td>${esc(x.detectedStart||'-')} → ${esc(x.detectedEnd||'-')}</td>
      <td class="num">${Number(x.incomingRows||0).toLocaleString()}</td>
      <td class="num">${Number(x.replacedRows||0).toLocaleString()}</td>
      <td class="num">${Number(x.totalRows||0).toLocaleString()}</td>
    </tr>`).join(''):`<tr><td colspan="8" class="center">No upload history yet.</td></tr>`;
}

$('#monthYear').onchange=renderMonthStorage;

$('#rawFile').onchange=()=>{
  const f=$('#rawFile').files[0];
  $('#fileInfo').textContent=f?`${f.name} • ${(f.size/1024/1024).toFixed(1)} MB`:'-';
};

$('#uploadRaw').onclick=async()=>{
  const f=$('#rawFile').files[0];
  if(!f)return msg('#uploadMsg','Choose .xlsx/.xls file first.',false);
  const targetMonth=$('#uploadMonth').value;
  const ok=confirm(`Upload ${f.name} into folder ${targetMonth}? Existing data for this month will be replaced. This month can be updated again anytime.`);
  if(!ok)return;

  const fd=new FormData();
  fd.append('file',f);fd.append('targetMonth',targetMonth);
  const b=$('#uploadRaw');b.disabled=true;b.textContent='UPLOADING & PROCESSING...';
  try{
    const r=await fetch('/api/admin/upload',{method:'POST',body:fd});let d={};try{d=await r.json()}catch{}
    if(!r.ok){
      if(r.status===413)throw new Error(d.error||'File exceeds upload limit.');
      if(String(d.error||'').startsWith('MONTH_MISMATCH'))throw new Error(d.error+' Please export exactly one month from Metabase.');
      throw new Error(d.error||'Upload failed');
    }
    msg('#uploadMsg',`Success: ${d.targetMonth}. ${Number(d.incomingRows||0).toLocaleString()} rows uploaded; ${Number(d.replacedRows||0).toLocaleString()} previous rows replaced. Coverage ${d.detectedStart} → ${d.detectedEnd}.`);
    META=await api('/api/meta');renderRuntime();renderUploadPolicy();initMonthSelect();renderMonthStorage();renderUploadHistory();
  }catch(e){msg('#uploadMsg',e.message,false)}finally{b.disabled=false;b.textContent='UPLOAD / REPLACE MONTH'}
};

function renderRuntime(){
  const r=META.runtime||{},last=r.lastUpload||{};
  $('#runtimeInfo').innerHTML=
    `<b>Overall Data Coverage:</b> ${esc(r.minDate||META.minDate||'-')} → ${esc(r.maxDate||META.maxDate||'-')} &nbsp; | &nbsp; `+
    `<b>Total Rows:</b> ${(r.rowCount||0).toLocaleString()} &nbsp; | &nbsp; `+
    `<b>Last Update:</b> ${r.updatedAt?new Date(r.updatedAt).toLocaleString('en-GB'):'-'}`+
    (last.targetMonth?`<br><b>Last Folder Updated:</b> ${esc(last.targetMonth)} &nbsp; | &nbsp; <b>Source:</b> ${esc(last.sourceFile||'-')}`:'');
}

async function boot(){
  ME=await api('/api/auth/me');
  if(ME.role!=='admin')return location.href='/dashboard.html';
  $('#userChip').textContent=`${ME.displayName||ME.username} • ADMIN`;
  CFG=await api('/api/admin/config');
  META=await api('/api/meta');

  const currentMonth=META?.uploadPolicy?.currentMonth || new Date().toISOString().slice(0,7);
  const targetEl=$('#targetConfigMonth');
  if(targetEl) targetEl.value=currentMonth;
  const categoryTargetEl=$('#categoryTargetConfigMonth');
  if(categoryTargetEl) categoryTargetEl.value=currentMonth;

  CFG.categoryTargets=CFG.categoryTargets||{};
  CFG.categoryMap=CFG.categoryMap||{};
  CFG.categorySort=CFG.categorySort||META?.categorySort||{};

  renderChannels();
  renderStores();
  initMonthSelect();
  renderTarget();
  renderCategoryTarget();
  renderCategoryMap();
  renderRuntime();
  renderUploadPolicy();
  renderMonthStorage();
  renderUploadHistory();
  initAutoSyncPeriodControls();
  await loadAutoSyncStatus();
  await loadUsers();
}
boot().catch(e=>{
  console.error(e);
  const info=$('#monthSelectorInfo');
  if(info) info.textContent='Admin page initialization error: '+e.message;
});
