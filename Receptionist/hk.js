/* Oakhaven Housekeeping, Repairs, Incident Reports and Lost & Found */
(() => {
  'use strict';
  const FD = window.FrontDesk;
  const $ = id => document.getElementById(id);
  const page = document.body.dataset.page;
  const KEY = 'oakhaven_housekeeping_v1';
  const STAFF = ['Joy','Ken','Joel','Mia'];
  const URG = ['Emergency','High','Normal','Low'];
  const CATS = ['Wallet / bag','Phone / electronics','Clothing','Jewelry','Documents / ID','Other'];
  const STORE = ['Front desk safe','Housekeeping office','Lost & found shelf','Admin office'];
  const RTYPES = ['Plumbing','Electrical','Aircon','Furniture','TV / Appliance','Other'];
  const AREAS = ['Lobby','Reception','Hallway','Elevator','Stairwell','Restaurant','Pool area','Gym','Function room','Parking area','Garden','Restrooms','Other'];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const iso = () => new Date().toISOString();
  const ago = h => new Date(Date.now()-h*3600000).toISOString();
  const pad = (n,w=2) => String(n).padStart(w,'0');
  const clock = (d=new Date()) => d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
  const when = s => { const d=new Date(s); return (d.toDateString()===new Date().toDateString()?'':d.toLocaleDateString('en-US',{month:'short',day:'numeric'})+', ')+clock(d); };
  const SP = {Pending:'pending','In Progress':'progress',Cleaned:'done',Ready:'available',Reported:'pending',Resolved:'done',Completed:'done',Registered:'progress',Claimed:'done',Closed:'muted'};
  const pill = (cls,text) => `<span class="pill ${esc(cls||'muted')}">${esc(text)}</span>`;
  const statusPill = s => pill(({available:'available',reserved:'reserved',occupied:'occupied',cleaning:'pending','out-of-service':'out'})[s]||'muted',({available:'Available',reserved:'Reserved',occupied:'Occupied',cleaning:'Cleaning','out-of-service':'Out of Service'})[s]||s);
  function toast(text) { document.querySelector('.toast')?.remove(); const t=document.createElement('div'); t.className='toast'; t.setAttribute('role','status'); t.textContent=text; document.body.append(t); setTimeout(()=>t.remove(),4200); }
  const seed = () => ({
    n:{INC:6,LF:45,REP:3}, draft:{},
    incidents:[
      {id:'INC-06',loc:'Lobby',room:null,type:'Injury',urgency:'High',status:'Resolved',details:'Guest slipped near the entrance',oos:false,at:ago(28),by:'Ana R.'},
      {id:'INC-05',loc:'Room 402',room:402,type:'Guest complaint',urgency:'Normal',status:'Resolved',details:'Noise complaint from next room',oos:false,at:ago(27),by:'Ana R.'},
      {id:'INC-04',loc:'Pool area',room:null,type:'Damage',urgency:'Low',status:'Resolved',details:'Broken tile at the pool edge',oos:false,at:ago(70),by:'Ana R.'},
      {id:'INC-03',loc:'Room 305',room:305,type:'Hazard',urgency:'High',status:'Resolved',details:'Smoke smell in the room',oos:false,at:ago(96),by:'Ana R.'},
      {id:'INC-02',loc:'Room 203',room:203,type:'Damage',urgency:'High',status:'In Progress',details:'Broken glass near the window',oos:false,at:ago(3),by:'Ana R.'}
    ],
    found:[
      {id:'LF-0045',desc:'Black wallet',cat:'Wallet / bag',where:'Room 104',date:FD.addDays(FD.today(),-1),time:'2:15 PM',by:'Joy',storage:'Front desk safe',status:'Registered',photo:null,inq:[]},
      {id:'LF-0044',desc:'Phone charger',cat:'Phone / electronics',where:'Room 305',date:FD.addDays(FD.today(),-2),time:'10:40 AM',by:'Ken',storage:'Housekeeping office',status:'Claimed',photo:null,inq:[{name:'R. Cruz',contact:'0917 000 1111',at:ago(30)}]},
      {id:'LF-0043',desc:'Blue umbrella',cat:'Other',where:'Lobby',date:FD.addDays(FD.today(),-2),time:'6:05 PM',by:'Mia',storage:'Lost & found shelf',status:'Registered',photo:null,inq:[]},
      {id:'LF-0042',desc:'Reading glasses',cat:'Other',where:'Room 202',date:FD.addDays(FD.today(),-3),time:'9:20 AM',by:'Joy',storage:'Front desk safe',status:'Registered',photo:null,inq:[]},
      {id:'LF-0040',desc:'Passport holder',cat:'Documents / ID',where:'Room 104',date:FD.addDays(FD.today(),-5),time:'11:00 AM',by:'Joel',storage:'Admin office',status:'Closed',photo:null,inq:[]}
    ],
    repairs:[
      {id:'REP-03',loc:'Room 203',room:203,type:'Plumbing',urgency:'High',status:'In Progress',details:'Bathroom sink is leaking',at:ago(5),by:'Ana R.',staff:'Ken',log:[]},
      {id:'REP-02',loc:'Room 104',room:104,type:'Aircon',urgency:'Normal',status:'Pending',details:'Aircon is not cold',at:ago(20),by:'Ana R.',staff:'',log:[]},
      {id:'REP-01',loc:'Lobby',room:null,type:'Furniture',urgency:'Low',status:'Completed',details:'Loose leg on the waiting sofa',at:ago(50),by:'Ana R.',staff:'Joel',log:[]}
    ]
  });
  let mem;
  function get() {
    if(mem) return mem;
    try { const s=JSON.parse(localStorage.getItem(KEY)); if(s && Array.isArray(s.incidents) && Array.isArray(s.found) && s.n) {
      s.draft ||= {}; if(!Array.isArray(s.repairs)) s.repairs=seed().repairs; s.n.REP ||= Math.max(3,...s.repairs.map(r=>Number(r.id.split('-')[1])||0));
      return mem=s;
    }} catch(e) { console.warn('Housekeeping storage unavailable',e); }
    return mem=seed();
  }
  function put() { try { localStorage.setItem(KEY,JSON.stringify(get())); return true; } catch(e) { toast('Could not save. Browser storage may be full.'); return false; } }
  /* Put a saved snapshot back into the live state object (keeps existing references valid). */
  function restoreState(snap) { const S=get(); for(const k of Object.keys(S))delete S[k]; Object.assign(S,JSON.parse(snap)); }
  /* Run fn (which changes the state) and save it. If saving fails, undo the change and return false. */
  function commit(fn) { const snap=JSON.stringify(get()); fn(); if(put())return true; restoreState(snap); return false; }
  const SAVE_FAIL='Could not save. Browser storage may be full: remove the photo(s) or free up space, then try again.';
  const rooms = () => FD.rooms();
  const roomInfo = no => rooms().find(r=>r.no===Number(no));
  function release(no,id) { const r=roomInfo(no); if(r?.status==='out-of-service' && !get().incidents.some(x=>x.id!==id && x.room===no && x.oos && x.status!=='Resolved')) FD.setRoomStatus(no,'available'); }
  function badge() { const a=document.querySelector('.oak-nav a[href="incidents.html"]'); if(!a)return; const n=get().incidents.filter(x=>x.status!=='Resolved').length; let c=a.querySelector('.count'); if(!n){c?.remove();return;} if(!c){c=document.createElement('span');c.className='count';a.append(c);}c.textContent=n; }
  const opts = (name,arr,cur) => `<div class="opts">${arr.map(x=>`<label class="opt"><input type="radio" name="${name}" value="${esc(x)}" ${x===cur?'checked':''}><span>${esc(x)}</span></label>`).join('')}</div>`;
  const select = (name,arr,value='',placeholder='Select') => `<select id="${name}" name="${name}">${placeholder?`<option value="">${esc(placeholder)}</option>`:''}${arr.map(x=>`<option value="${esc(x)}" ${String(x)===String(value)?'selected':''}>${esc(x)}</option>`).join('')}</select>`;
  const roomSelect = (value='') => `<select id="room" name="room"><option value="">Select room</option>${rooms().map(r=>`<option value="${r.no}" ${String(r.no)===String(value)?'selected':''}>Room ${r.no} (${esc(r.type)})</option>`).join('')}</select>`;
  const field = (label,html) => `<div class="field"><span class="lab">${esc(label)}</span>${html}</div>`;
  const locationFields = (where='Room',room='',area='') => `${field('Location',opts('where',['Room','Hotel area'],where))}<div class="grid2"><div class="field" id="roomF"><label for="room">Room</label>${roomSelect(room)}</div><div class="field" id="areaF"><label for="area">Hotel area</label><input id="area" name="area" maxlength="60" value="${esc(area)}" placeholder="e.g. Lobby"></div></div>`;
  function bindLocation(f) { const sync=()=>{ const room=f.elements.where.value==='Room'; $('roomF').hidden=!room; $('areaF').hidden=room; f.elements.room.required=room; f.elements.area.required=!room; }; f.addEventListener('change',sync);sync();return sync; }
  const formData = f => Object.fromEntries(new FormData(f));
  /* ================= VALIDATION ================= */
  const ITYPES=['Hazard','Damage','Injury','Fire / emergency','Guest complaint','Other'];
  const MAX_PHOTOS=5, MAX_MB=5;
  const V={
    text:/[\p{L}\p{N}]/u,
    name:/^\p{L}[\p{L}\s.'-]*$/u,
    place:/^[\p{L}\p{N}][\p{L}\p{N}\s.,'&/()-]*$/u,
    clean:s=>String(s??'').replace(/\s+/g,' ').trim(),
    digits:s=>String(s??'').replace(/\D/g,''),
    phone(s){return /^09\d{9}$/.test(V.clean(s));}
  };
  const locationOf = d => d.where==='Room'?'Room '+d.room:V.clean(d.area);
  function photoError(file){
    if(!['image/jpeg','image/png'].includes(file.type)) return `${file.name||'That file'} is not a JPG or PNG image.`;
    if(!file.size) return `${file.name||'That file'} is empty.`;
    if(file.size>MAX_MB*1024*1024) return `${file.name||'That photo'} is larger than ${MAX_MB} MB.`;
    return null;
  }
  /* Inline field errors: showErrors(form, [[fieldName, message], ...]) returns true when there are none. */
  function showErrors(f,errs){
    f.querySelectorAll('.err').forEach(e=>e.remove());
    f.querySelectorAll('[aria-invalid]').forEach(e=>e.removeAttribute('aria-invalid'));
    if(!f._live){f._live=1;const clear=e=>{const n=e.target.name;if(!n)return;e.target.removeAttribute('aria-invalid');document.getElementById('err-'+n)?.remove();};f.addEventListener('input',clear);f.addEventListener('change',clear);}
    let first=null;
    errs.forEach(([name,msg])=>{
      let el=f.elements.namedItem(name);if(el instanceof RadioNodeList)el=el[0];if(!el)return;
      const p=document.createElement('p');p.className='err';p.id='err-'+name;p.setAttribute('role','alert');p.textContent=msg;
      (el.closest('.field')||el.parentElement).append(p);
      el.setAttribute('aria-invalid','true');el.setAttribute('aria-describedby',p.id);first||=el;
    });
    const m=$('msg');if(m)m.textContent=errs.length?`Please fix ${errs.length} problem${errs.length>1?'s':''} before continuing.`:'';
    first?.focus();
    return !errs.length;
  }
  const chk={
    oneOf:(d,name,arr,label)=>arr.includes(d[name])?null:[name,`Choose a valid ${label}.`],
    location(d){
      if(d.where==='Room'){
        if(!d.room)return['room','Select a room.'];
        if(!roomInfo(d.room))return['room','That room does not exist.'];
        return null;
      }
      if(d.where!=='Hotel area')return['where','Choose Room or Hotel area.'];
      const a=V.clean(d.area);
      if(!a)return['area','Enter the hotel area.'];
      if(a.length<2)return['area','Hotel area must be at least 2 characters.'];
      if(a.length>60)return['area','Hotel area must be 60 characters or fewer.'];
      if(!V.place.test(a))return['area','Use letters and numbers only (e.g. Lobby).'];
      return null;
    },
    details(d,min=10){
      const t=V.clean(d.details);
      if(!t)return['details','Details are required.'];
      if(t.length<min)return['details',`Add more detail (at least ${min} characters).`];
      if(d.details.length>400)return['details','Details must be 400 characters or fewer.'];
      if(!V.text.test(t))return['details','Details must include words, not only symbols.'];
      return null;
    },
    optionalName(d,field,label){
      const n=V.clean(d[field]);if(!n)return null;
      if(n.length<2||n.length>60||!V.name.test(n))return[field,`${label} must be 2-60 letters (spaces, . ' - allowed).`];
      return null;
    }
  };
  const sameLoc=(x,d)=>String(x.loc||'').toLowerCase()===locationOf(d).toLowerCase();
  function checkIncident(d,S){
    const E=[],push=x=>x&&E.push(x);
    push(chk.oneOf(d,'type',ITYPES,'incident type'));
    push(chk.location(d));
    push(chk.optionalName(d,'guest','Guest name'));
    push(chk.oneOf(d,'urgency',URG,'urgency'));
    push(chk.details(d));
    if(d.type==='Fire / emergency'&&!['High','Emergency'].includes(d.urgency))E.push(['urgency','Fire / emergency reports must be High or Emergency urgency.']);
    if(d.type==='Injury'&&d.urgency==='Low')E.push(['urgency','Injury reports cannot be Low urgency.']);
    if(!E.length&&d.type!=='Fire / emergency'){
      const dup=S.incidents.find(x=>x.status!=='Resolved'&&x.type===d.type&&sameLoc(x,d));
      if(dup)E.push(['type',`An open ${d.type} report already exists for ${dup.loc} (${dup.id}). Add an update to it instead.`]);
    }
    return E;
  }
  function checkRepair(d,S){
    const E=[],push=x=>x&&E.push(x);
    push(chk.oneOf(d,'type',RTYPES,'issue type'));
    push(chk.location(d));
    push(chk.oneOf(d,'urgency',URG,'urgency'));
    if(d.staff&&!STAFF.includes(d.staff))E.push(['staff','Choose a staff member from the list.']);
    push(chk.details(d));
    if(!E.length){
      const dup=S.repairs.find(x=>x.status!=='Completed'&&x.type===d.type&&sameLoc(x,d));
      if(dup)E.push(['type',`An open ${d.type} repair already exists for ${dup.loc} (${dup.id}).`]);
    }
    return E;
  }
  function header(title,action='',href='#new') {return `<div class="top"><h1>${esc(title)}</h1>${action?`<a class="btn btn-dark" href="${href}">+ ${esc(action)}</a>`:''}</div>`;}
  function stats(rows,clickable=false) { return `<div class="sums">${rows.map(([label,n])=>`<${clickable?'button type="button"':'div'} class="sum" ${clickable?`data-filter="${esc(label)}"`:''}><span>${esc(label)}</span><b>${n}</b>${clickable?'<em>View ›</em>':''}</${clickable?'button':'div'}>`).join('')}</div>`; }
  const table = (heads,rows,empty='No records.') => `<div class="scroll"><table><thead><tr>${heads.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.join('')||`<tr><td colspan="${heads.length}">${esc(empty)}</td></tr>`}</tbody></table></div>`;
  const urgency = i => pill('u-'+i.urgency,i.urgency);
  const recordStatus = i => pill(SP[i.status]||'muted',i.status);
  const thumbBox = (i,sm=false) => `<div class="photo${sm?' sm':''}" ${i.photo?`style="background-image:url('${i.photo}')"`:''}>${i.photo?'':'No photo'}</div>`;
  const ui={filter:'All',query:'',category:'all',page:1,selected:null};
  const CONFIG={
    incidents:{title:'Incident Reports',action:'Report incident',heads:['ID','Location','Type','Urgency','Status','Time','Room status','Action'],statuses:['All','Reported','In Progress','Resolved','Out of service'],list:()=>get().incidents,search:i=>`${i.id} ${i.loc} ${i.type}`,row:i=>`<td>${esc(i.id)}</td><td>${esc(i.loc)}</td><td>${esc(i.type)}</td><td>${urgency(i)}</td><td>${recordStatus(i)}</td><td>${esc(when(i.at))}</td><td>${i.room?statusPill(roomInfo(i.room)?.status||'available'):'-'}</td>`,filter:(i,f)=>f==='Out of service'?i.oos&&i.status!=='Resolved':i.status===f},
    found:{title:'Lost & Found',action:'Register found item',heads:['Photo','ID','Description','Found where','Date','Status','Action'],statuses:['All','Registered','Claimed','Closed'],list:()=>get().found,search:i=>`${i.id} ${i.desc} ${i.where} ${i.date}`,row:i=>`<td>${thumbBox(i,true)}</td><td>${esc(i.id)}</td><td>${esc(i.desc)}</td><td>${esc(i.where)}</td><td>${esc(FD.fmt(i.date))}</td><td>${recordStatus(i)}</td>`,filter:(i,f)=>i.status===f},
    repairs:{title:'Repair Requests',action:'New repair request',heads:['ID','Location','Issue','Urgency','Status','Time','Action'],statuses:['All','Pending','In Progress','Completed'],list:()=>get().repairs,search:i=>`${i.id} ${i.loc} ${i.type}`,row:i=>`<td>${esc(i.id)}</td><td>${esc(i.loc)}</td><td>${esc(i.type)}</td><td>${urgency(i)}</td><td>${recordStatus(i)}</td><td>${esc(when(i.at))}</td>`,filter:(i,f)=>i.status===f}
  };
  function listView(kind) {
    const c=CONFIG[kind];
    $('view').innerHTML=header(c.title,c.action)+`<div id="summary"></div><section class="panel"><div class="tools"><input id="q" type="search" maxlength="60" placeholder="Search ${esc(c.title)}" aria-label="Search" value="${esc(ui.query)}"><div id="chips"></div><select id="x"><option value="all">${kind==='found'?'Category':'Urgency'}: All</option>${(kind==='found'?CATS:URG).map(x=>`<option ${x===ui.category?'selected':''}>${esc(x)}</option>`).join('')}</select></div><h2>${kind==='found'?'Found items':kind==='incidents'?'Reports':'Requests'}</h2><div id="records"></div><div id="pager"></div></section><div id="detail"></div>`;
    const paint=()=>{
      const all=c.list().slice().sort((a,b)=>String(b.at||b.id).localeCompare(String(a.at||a.id)));
      $('summary').innerHTML=stats(c.statuses.filter(x=>x!=='All').map(x=>[x,all.filter(i=>c.filter(i,x)).length]).concat(kind==='incidents'?[]:[['All',all.length]]),true);
      $('chips').innerHTML=c.statuses.map(x=>`<button type="button" class="chip ${ui.filter===x?'on':''}" data-filter="${esc(x)}">${esc(x)}</button>`).join('');
      const filtered=all.filter(i=>(ui.filter==='All'||c.filter(i,ui.filter))&&(ui.category==='all'||(kind==='found'?i.cat:i.urgency)===ui.category)&&c.search(i).toLowerCase().includes(ui.query.toLowerCase()));
      const pages=Math.max(1,Math.ceil(filtered.length/8));ui.page=Math.min(ui.page,pages);
      const subset=filtered.slice((ui.page-1)*8,ui.page*8);
      $('records').innerHTML=table(c.heads,subset.map(i=>`<tr data-key="${esc(i.id)}">${c.row(i)}<td><button type="button" class="btn sm" data-view="${esc(i.id)}">View</button></td></tr>`),'Nothing matches.');
      $('pager').innerHTML=`<div class="pager"><span>Showing ${filtered.length?(ui.page-1)*8+1:0}-${Math.min(filtered.length,ui.page*8)} of ${filtered.length}</span><span>${Array.from({length:pages},(_,n)=>`<button type="button" data-pg="${n+1}" class="${n+1===ui.page?'on':''}">${n+1}</button>`).join('')}</span></div>`;
      $('detail').innerHTML=ui.selected?detailView(kind,ui.selected):'';
    };
    $('view').onclick=e=>{
      const filter=e.target.closest('[data-filter]');if(filter){ui.filter=filter.dataset.filter;ui.page=1;paint();return;}
      const pg=e.target.closest('[data-pg]');if(pg){ui.page=+pg.dataset.pg;paint();return;}
      const view=e.target.closest('[data-view],tr[data-key]');if(view){ui.selected=view.dataset.view||view.dataset.key;paint();$('detail').scrollIntoView({behavior:'smooth',block:'nearest'});return;}
      const action=e.target.closest('[data-act]');if(action){if(act(kind,action.dataset.act,ui.selected)!==false){paint();badge();}return;}
    };
    $('view').oninput=e=>{if(e.target.id==='q'){ui.query=e.target.value;ui.page=1;paint();}if(e.target.id==='gc')e.target.value=e.target.value.replace(/\D/g,'').slice(0,11);};
    $('view').onchange=e=>{if(e.target.id==='x'){ui.category=e.target.value;ui.page=1;paint();}};
    paint();
  }
  function detailView(kind,id) {
    const i=CONFIG[kind].list().find(x=>x.id===id);if(!i)return '';
    const log=(i.log||[]).slice().reverse().map(([t,s])=>`<li>${esc(when(t))}: ${esc(s)}</li>`).join('');
    const images=(i.images||[]).length?`<div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">${i.images.map(src=>`<div class="photo sm" style="background-image:url('${src}')"></div>`).join('')}</div>`:'';
    if(kind==='found') return `<section class="panel det"><div class="dethead"><div><h2>${esc(i.id)}: ${esc(i.desc)}</h2><p>${esc(i.cat)} | Stored: ${esc(i.storage)}</p></div>${recordStatus(i)}</div><div class="detgrid"><div style="display:flex;gap:18px;flex-wrap:wrap">${thumbBox(i)}<dl><dt>Found</dt><dd>${esc(i.where)}</dd><dt>Date found</dt><dd>${esc(FD.fmt(i.date))}, ${esc(i.time)}</dd><dt>Found by</dt><dd>${esc(i.by)}</dd><dt>Status</dt><dd>${esc(i.status)}</dd></dl></div><div><h4>Guest inquiries</h4>${(i.inq||[]).map(q=>`<p>${esc(q.name)} | ${esc(q.contact)} | ${esc(when(q.at))}</p>`).join('')||'<p>No inquiries.</p>'}<div class="field"><label for="gn">Guest name</label><input id="gn" maxlength="60"></div><div class="field"><label for="gc">Contact number</label><input id="gc" inputmode="numeric" autocomplete="tel" placeholder="09XXXXXXXXX"></div><p class="msg-line" id="gm" role="alert"></p><div class="btnrow"><button type="button" class="btn btn-dark" data-act="inq">Log guest inquiry</button><a class="btn" href="#edit/${encodeURIComponent(i.id)}">Edit details</a><button type="button" class="btn" data-act="tag">Print tag</button>${i.status==='Registered'&&(i.inq||[]).length?'<button type="button" class="btn" data-act="claim">Mark claimed</button>':''}${i.status==='Claimed'?'<button type="button" class="btn" data-act="close">Close record</button>':''}</div></div></div></section>`;
    return `<section class="panel det"><div class="dethead"><div><h2>${esc(i.id)}: ${esc(i.loc)}</h2><p>${esc(i.type)} | ${esc(when(i.at))}</p></div><div>${urgency(i)} ${recordStatus(i)}</div></div><p>${esc(i.details)}</p>${images}${log?`<h4>Updates</h4><ul class="hist">${log}</ul>`:''}<div class="btnrow"><button type="button" class="btn" data-act="upd">Add update</button>${i.status!==(kind==='repairs'?'Completed':'Resolved')?`<button type="button" class="btn" data-act="adv">${kind==='repairs'?(i.status==='Pending'?'Start repair':'Mark completed'):'Advance status'}</button>`:''}</div></section>`;
  }
  function act(kind,action,id) {
    const i=CONFIG[kind].list().find(x=>x.id===id);if(!i)return false;
    const snap=JSON.stringify(get());let rel=null;
    if(action==='tag'){printTag(i);return false;}
    const terminal=kind==='repairs'?'Completed':kind==='incidents'?'Resolved':null;
    if((action==='upd'||action==='adv')&&i.status===terminal){toast(`${i.id} is already ${i.status.toLowerCase()}.`);return false;}
    if(action==='inq'){
      const gn=$('gn'),gc=$('gc'),gm=$('gm'),name=V.clean(gn.value),contact=V.clean(gc.value);
      [gn,gc].forEach(x=>x.removeAttribute('aria-invalid'));
      const bad=(el,msg)=>{el.setAttribute('aria-invalid','true');gm.textContent=msg;el.focus();return false;};
      if(i.status!=='Registered')return bad(gn,'Inquiries can only be logged while the item is awaiting claim.');
      if(!name)return bad(gn,'Enter the guest name.');
      if(name.length<2||name.length>60||!V.name.test(name))return bad(gn,"Guest name must be 2-60 letters (spaces, . ' - allowed).");
      if(!contact)return bad(gc,'Enter a contact number.');
      if(!V.phone(contact))return bad(gc,'Contact number must be exactly 11 digits and start with 09 (e.g. 09171234567).');
      if((i.inq||[]).some(q=>q.name.toLowerCase()===name.toLowerCase()&&V.digits(q.contact)===V.digits(contact)))return bad(gn,'This guest inquiry is already logged.');
      gm.textContent='';(i.inq||=[]).push({name,contact,at:iso()});toast('Guest inquiry logged.');
    }
    if(action==='claim'){
      if(i.status!=='Registered'||!(i.inq||[]).length){toast('Log a guest inquiry before marking this item as claimed.');return false;}
      if(!confirm(`Confirm the claimant's identity was verified for ${i.id}?`))return false;
      i.status='Claimed';
    }
    if(action==='close'){
      if(i.status!=='Claimed'){toast('Only claimed items can be closed.');return false;}
      i.status='Closed';
    }
    if(action==='upd'){
      const m=V.clean(prompt('Add an update:'));
      if(!m)return false;
      if(m.length<3||m.length>200||!V.text.test(m)){toast('An update must be 3-200 characters and include words.');return false;}
      (i.log||=[]).push([iso(),m]);
    }
    if(action==='adv') {i.status=kind==='repairs'?(i.status==='Pending'?'In Progress':'Completed'):(i.status==='Reported'?'In Progress':'Resolved');(i.log||=[]).push([iso(),i.status]);if(kind==='incidents'&&i.status==='Resolved'&&i.oos)rel=[i.room,i.id];}
    if(!put()){restoreState(snap);return false;}
    if(rel)release(...rel);
    return true;
  }
  function printTag(i) {
    // Print from a hidden same-origin iframe, without opening another window.
    const frame = document.createElement('iframe');
    frame.setAttribute('title', 'Lost and Found print tag');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none';
    document.body.appendChild(frame);
    const w = frame.contentWindow;

    // about:blank does not reliably resolve relative image paths.
    const logo = new URL('logo.png', window.location.href).href;
    const printed = new Date().toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
    const rows = [
      ['Reference No.', i.id],
      ['Item Description', i.desc],
      ['Category', i.cat],
      ['Found Location', i.where],
      ['Date Found', FD.fmt(i.date)],
      ['Time Found', i.time],
      ['Found By', i.by],
      ['Storage Location', i.storage],
      ['Record Status', i.status],
      ['Guest Inquiries', String((i.inq || []).length)]
    ];

    w.document.open();
    w.document.write(`<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><title>Oakhaven | ${esc(i.id)}</title>
<style>
  @page { size: A4 portrait; margin: 13mm; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #fff; color: #301c12; font: 12px Arial, sans-serif; }
  .sheet { max-width: 740px; margin: 12px auto; padding: 26px 30px; border: 1px solid #c9b7a6; background: #fff; }
  .top { display: flex; justify-content: space-between; align-items: center; gap: 18px; border-bottom: 2px solid #4b3020; padding-bottom: 18px; }
  .identity { display: flex; align-items: center; gap: 15px; min-width: 0; }
  .logo { width: 82px; height: 82px; object-fit: contain; flex: none; }
  .hotel { font: bold 22px Georgia, serif; margin: 0 0 5px; }
  .tagline { font: italic 12px Georgia, serif; color: #815d49; }
  .document-title { text-align: right; }
  .document-title h1 { font: bold 21px Georgia, serif; letter-spacing: .06em; margin: 0 0 8px; }
  .document-title strong { font-size: 15px; }
  .document-title p { margin: 6px 0 0; color: #755b4c; }
  .section { margin-top: 18px; }
  .section h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .12em; color: #9a6c53; margin: 0 0 10px; }
  .info { border: 1px solid #c9b7a6; border-radius: 6px; background: #f9f5f0; padding: 14px 18px; }
  .row { display: flex; justify-content: space-between; gap: 24px; padding: 9px 0; border-bottom: 1px solid #e4d9ce; }
  .row:last-child { border-bottom: 0; }
  .row span { color: #89614c; }
  .row b { max-width: 60%; text-align: right; overflow-wrap: anywhere; }
  .status { color: #24580e; }
  .footer { margin-top: 22px; border-top: 1px solid #c9b7a6; padding-top: 14px; font-size: 11px; color: #765d4b; line-height: 1.6; }
  .signatures { display: flex; gap: 35px; margin-top: 55px; }
  .signatures div { flex: 1; border-top: 1px solid #4b3020; padding-top: 7px; text-align: center; }
  @media print { body { print-color-adjust: exact; -webkit-print-color-adjust: exact; } .sheet { margin: 0 auto; border: 0; padding: 12px; } }
</style></head><body><main class="sheet">
  <header class="top">
    <div class="identity"><img class="logo" src="${esc(logo)}" alt="Oakhaven logo">
      <div><div class="hotel">Oakhaven Hotel &amp; Suites</div><div class="tagline">Where timeless comfort takes root</div></div>
    </div>
    <div class="document-title"><h1>LOST &amp; FOUND TAG</h1><strong>${esc(i.id)}</strong><p>Printed: ${esc(printed)}</p></div>
  </header>
  <section class="section"><h2>Item Information</h2><div class="info">
    ${rows.map(([label,value]) => `<div class="row"><span>${esc(label)}</span><b class="${label === 'Record Status' ? 'status' : ''}">${esc(value)}</b></div>`).join('')}
  </div></section>
  <div class="footer">This tag identifies a Lost &amp; Found item registered with Oakhaven Hotel &amp; Suites. Verify the reference number and claimant identity before releasing the item.</div>
  <div class="signatures"><div>Received / Recorded by</div><div>Released / Verified by</div></div>
</main></body></html>`);
    w.document.close();
    let cleaned = false;
    const cleanup = () => { if (!cleaned) { cleaned = true; frame.remove(); } };
    const print = () => {
      w.addEventListener('afterprint', cleanup, { once: true });
      w.focus();
      w.print();
      setTimeout(cleanup, 60000);
    };
    const image = w.document.querySelector('.logo');
    const ready = image && !image.complete ? new Promise(resolve => { image.onload = resolve; image.onerror = resolve; }) : Promise.resolve();
    ready.then(() => setTimeout(print, 150));
  }

  /* Live camera dialog. Needs HTTPS or localhost.
     If it is unavailable or blocked, `fallback` runs (opens the device camera input). */
  async function openCamera(onCapture, fallback) {
    let stream;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Live camera needs HTTPS or localhost.');
      }
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });

      const dialog = document.createElement('dialog');
      dialog.style.cssText = 'border:none;border-radius:12px;padding:20px;width:min(90vw,550px);background:#fff';
      dialog.innerHTML = `
        <h2>Take Photo</h2>
        <video id="cameraPreview" autoplay playsinline muted style="width:100%;border-radius:8px;background:#000"></video>
        <div class="btnrow">
          <button type="button" class="btn btn-dark" id="capturePhoto">Capture Photo</button>
          <button type="button" class="btn" id="closeCamera">Cancel</button>
        </div>`;
      document.body.appendChild(dialog);

      const video = dialog.querySelector('#cameraPreview');
      video.srcObject = stream;

      const close = () => {
        stream.getTracks().forEach(t => t.stop());
        if (dialog.open) dialog.close();
        dialog.remove();
      };

      dialog.querySelector('#closeCamera').onclick = close;
      dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });

      dialog.querySelector('#capturePhoto').onclick = async () => {
        if (!video.videoWidth || !video.videoHeight) { toast('Camera is still loading.'); return; }
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        const photo = canvas.toDataURL('image/jpeg', 0.7);
        close();
        await onCapture(photo);
      };

      dialog.showModal();
      await video.play();
    } catch (error) {
      if (stream) stream.getTracks().forEach(t => t.stop());
      if (typeof fallback === 'function') {
        toast('Live camera unavailable. Opening your device camera instead.');
        fallback();
      } else {
        toast('Unable to open camera: ' + error.message);
      }
    }
  }

  function imageThumb(file) {return new Promise(resolve=>{const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{const scale=Math.min(1,240/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);resolve(c.toDataURL('image/jpeg',0.7));};img.onerror=()=>{URL.revokeObjectURL(url);resolve(null);};img.src=url;});}
  function foundForm(arg,mode) {
    const S=get(),edit=mode==='edit'?S.found.find(i=>i.id===decodeURIComponent(arg||'')):null;
    if(mode==='edit'&&(!edit||edit.status==='Closed')){
      $('view').innerHTML=header('Edit Found Item')+`<section class="panel"><h2>${edit?'Record is closed':'Record not found'}</h2><p>${edit?esc(edit.id)+' is closed and can no longer be edited.':'That item no longer exists.'}</p><a class="btn" href="#">Back to list</a></section>`;
      return;
    }
    const id=edit?.id||'LF-'+pad(S.n.LF+1,4);let photo=edit?.photo||null;
    const roomMatch=/^Room (\d+)$/.exec(edit?.where||'');const where=edit?(roomMatch?'Room':'Hotel area'):'Room';
    $('view').innerHTML=header(edit?'Edit Found Item':'Register Found Item')+`<form id="f" class="two-col"><section class="panel"><h2>Item details</h2>${field('Photo',`<div id="ph"></div><div class="btnrow"><button type="button" class="btn" id="upB">Upload photo</button><button type="button" class="btn" id="camB">Take photo</button></div><input id="up" type="file" accept="image/jpeg,image/png" hidden><input id="cam" type="file" accept="image/*" capture="environment" hidden>`)}<div class="field"><label for="desc">Item description</label><input id="desc" name="desc" maxlength="80" required value="${esc(edit?.desc||'')}"></div>${field('Category',opts('cat',CATS,edit?.cat||CATS[0]))}${locationFields(where,roomMatch?.[1]||'',where==='Hotel area'?edit.where:'')}<div class="grid2"><div class="field"><label for="date">Date found</label><input id="date" name="date" type="date" max="${FD.today()}" value="${edit?.date||FD.today()}" required></div><div class="field"><label for="time">Time found</label><input id="time" name="time" type="time" required></div></div><div class="grid2"><div class="field"><label for="by">Found by</label>${select('by',STAFF,edit?.by||STAFF[0],'')}</div><div class="field"><label for="storage">Storage location</label>${select('storage',STORE,edit?.storage||STORE[0],'')}</div></div></section><section class="panel"><h2>Record preview</h2><div id="sum"></div><p id="msg" class="msg-line" role="alert"></p><div class="stack"><button type="submit" class="btn btn-dark" data-go="save">Save item</button>${edit?'':'<button type="submit" class="btn" data-go="more">Save and add another</button>'}<a class="btn" href="#">Cancel</a></div></section></form>`;
    const f=$('f');if(edit){const m=/^(\d+):(\d+) (AM|PM)$/.exec(edit.time);if(m)f.elements.time.value=pad((+m[1]%12)+(m[3]==='PM'?12:0))+':'+m[2];}else f.elements.time.value=pad(new Date().getHours())+':'+pad(new Date().getMinutes());
    const syncLoc=bindLocation(f);const paint=()=>{const d=formData(f);$('ph').innerHTML=thumbBox({photo});$('sum').innerHTML=`<dl><dt>ID</dt><dd>${esc(id)}</dd><dt>Item</dt><dd>${esc(d.desc||'-')}</dd><dt>Category</dt><dd>${esc(d.cat)}</dd><dt>Found</dt><dd>${esc(d.where==='Room'?'Room '+(d.room||'-'):d.area||'-')}</dd><dt>Date</dt><dd>${esc(d.date||'-')}</dd><dt>Status</dt><dd>${esc(edit?.status||'Registered')}</dd></dl>`;};f.addEventListener('input',paint);f.addEventListener('change',paint);

    $('upB').onclick = () => $('up').click();
    $('camB').onclick = () => openCamera(p => {
      photo = p;
      paint();
      $('msg').textContent = 'Photo captured successfully.';
    }, () => $('cam').click());

    const pick=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;const pe=photoError(file);if(pe){$('msg').textContent=pe;return;}const t=await imageThumb(file);if(!t){$('msg').textContent='Could not read that photo. Try another one.';return;}photo=t;$('msg').textContent='';paint();};$('up').onchange=$('cam').onchange=pick;
    let more=false;f.addEventListener('click',e=>{if(e.target.dataset.go)more=e.target.dataset.go==='more';});
    const check=d=>{
      const E=[],desc=V.clean(d.desc),now=pad(new Date().getHours())+':'+pad(new Date().getMinutes());
      if(!desc)E.push(['desc','Item description is required.']);
      else if(desc.length<3)E.push(['desc','Description must be at least 3 characters.']);
      else if(desc.length>80)E.push(['desc','Description must be 80 characters or fewer.']);
      else if(!V.text.test(desc))E.push(['desc','Description must include letters or numbers.']);
      if(!CATS.includes(d.cat))E.push(['cat','Choose a category.']);
      const loc=chk.location(d);if(loc)E.push(loc);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d.date||'')||isNaN(new Date(d.date+'T00:00')))E.push(['date','Enter a valid date found.']);
      else if(d.date>FD.today())E.push(['date','Date found cannot be in the future.']);
      else if(d.date<FD.addDays(FD.today(),-365))E.push(['date','Date found cannot be more than 1 year ago.']);
      if(!d.time)E.push(['time','Time found is required.']);
      else if(d.date===FD.today()&&d.time>now)E.push(['time','Time found cannot be in the future.']);
      if(!STAFF.includes(d.by))E.push(['by','Choose who found the item.']);
      if(!STORE.includes(d.storage))E.push(['storage','Choose a storage location.']);
      if(desc&&!loc){
        const w=locationOf(d).toLowerCase(),dup=S.found.find(x=>x.id!==id&&x.status!=='Closed'&&x.desc.toLowerCase()===desc.toLowerCase()&&x.where.toLowerCase()===w&&x.date===d.date);
        if(dup)E.push(['desc',`This looks like a duplicate of ${dup.id} (same item, place and date).`]);
      }
      return E;
    };
    f.noValidate=true;
    f.onsubmit=e=>{e.preventDefault();const d=formData(f);if(!showErrors(f,check(d)))return;const tm=new Date('2000-01-01T'+d.time);const rec={desc:V.clean(d.desc),cat:d.cat,where:locationOf(d),date:d.date,time:clock(tm),by:d.by,storage:d.storage,photo};if(!commit(()=>{if(edit)Object.assign(S.found.find(x=>x.id===id),rec);else{S.n.LF++;S.found.push({id,...rec,status:'Registered',inq:[]});}})){$('msg').textContent=SAVE_FAIL;return;}toast(`${id} ${edit?'updated':'saved'}.`);ui.selected=id;if(more){location.hash='#';location.hash='#new';route();}else{location.hash='';route();}};
    $('view').onclick=$('view').oninput=$('view').onchange=null;syncLoc();paint();
  }
  function incidentForm() {
    const S = get();
    const images = [];
    $('view').innerHTML=header('Report Incident')+`<form id="f" class="two-col"><section class="panel"><h2>Incident details</h2>${field('Type',opts('type',['Hazard','Damage','Injury','Fire / emergency','Guest complaint','Other'],'Hazard'))}${locationFields()}<div class="field"><label for="guest">Guest (optional)</label><input id="guest" name="guest" maxlength="60"></div>${field('Urgency',opts('urgency',URG,'Normal'))}<div class="field"><label for="details">Details</label><textarea id="details" name="details" maxlength="400" required placeholder="What happened?"></textarea></div>${field('Photos (optional)',`<div class="btnrow"><button type="button" class="btn" id="upB">Upload photo</button><button type="button" class="btn" id="camB">Take photo</button><span id="pc">0 added</span></div><input id="up" type="file" accept="image/jpeg,image/png" multiple hidden><input id="cam" type="file" accept="image/*" capture="environment" hidden>`)}</section><section class="panel"><h2>Report summary</h2><div id="sum"></div><p id="msg" class="msg-line" role="alert"></p><div class="stack"><button class="btn btn-dark" type="submit" id="sub">Submit report</button><button class="btn" type="button" id="draft">Save draft</button><a class="btn" href="#">Cancel</a></div></section></form><dialog id="dlg"><h2>Submit this incident?</h2><p id="dp"></p><div class="btnrow"><button type="button" class="btn" id="no">No, go back</button><button type="button" class="btn btn-dark" id="yes">Yes, submit report</button></div></dialog>`;
    const f=$('f');if(S.draft.incident){for(const [k,v] of Object.entries(S.draft.incident)){const el=f.elements.namedItem(k);if(el){if(el instanceof RadioNodeList)el.value=v;else el.value=v;}}toast('Draft restored.');}
    const impact=d=>{if(d.where!=='Room'||!d.room||!['High','Emergency'].includes(d.urgency))return null;const r=roomInfo(d.room);if(!r)return null;if(r.status==='occupied')return{oos:false,warn:`Room ${r.no} is occupied, so it cannot be set Out of Service. Transfer the guest first.`};if(r.status==='out-of-service')return{oos:false,warn:`Room ${r.no} is already Out of Service.`};if(r.status==='reserved')return{oos:true,warn:`Room ${r.no} is reserved. Setting it Out of Service may affect an incoming guest.`};return{oos:true,warn:`Room ${r.no} will be set Out of Service.`};};
    const sync=bindLocation(f),summary=()=>{const d=formData(f),im=impact(d),oos=!!im?.oos;$('sub').textContent=oos?'Submit and set Out of Service':'Submit report';$('sum').innerHTML=`<dl><dt>Location</dt><dd>${esc(locationOf(d))}</dd><dt>Type</dt><dd>${esc(d.type)}</dd><dt>Urgency</dt><dd>${esc(d.urgency)}</dd><dt>Reported by</dt><dd>Ana R.</dd><dt>Photos</dt><dd>${images.length} added</dd></dl>${im?`<div class="oosbar">${esc(im.warn)}</div>`:''}`;};f.addEventListener('input',summary);f.addEventListener('change',summary);

    const countPhotos = () => { $('pc').textContent = images.length + ' added'; summary(); };
    $('upB').onclick = () => $('up').click();
    $('camB').onclick = () => openCamera(p => {
      if(images.length>=MAX_PHOTOS){$('msg').textContent=`You can add up to ${MAX_PHOTOS} photos.`;return;}
      images.push(p);
      countPhotos();
      $('msg').textContent = 'Photo captured successfully.';
    }, () => $('cam').click());
    $('up').onchange = $('cam').onchange = async e => {
      const files = [...e.target.files];
      e.target.value = '';
      const problems = [];
      for (const file of files) {
        if (images.length >= MAX_PHOTOS) { problems.push(`You can add up to ${MAX_PHOTOS} photos.`); break; }
        const pe = photoError(file);
        if (pe) { problems.push(pe); continue; }
        const t = await imageThumb(file);
        if (t) images.push(t); else problems.push(`Could not read ${file.name}.`);
      }
      countPhotos();
      $('msg').textContent = problems.join(' ');
    };

    $('draft').onclick=()=>{const d=formData(f);if(!V.clean(d.details)&&!(d.where==='Room'?d.room:V.clean(d.area))){$('msg').textContent='Add a location or some details before saving a draft.';return;}$('msg').textContent='';if(commit(()=>{S.draft.incident=d;}))toast('Draft saved.');else $('msg').textContent=SAVE_FAIL;};
    f.noValidate=true;f.onsubmit=e=>{e.preventDefault();const d=formData(f);if(!showErrors(f,checkIncident(d,S)))return;$('dp').textContent=`${d.type} | ${locationOf(d)} (${d.urgency})`+(impact(d)?' - '+impact(d).warn:'');$('dlg').showModal();};$('no').onclick=()=>$('dlg').close();
    $('yes').onclick=()=>{const d=formData(f),no=d.where==='Room'?Number(d.room):null;let oos=Boolean(no&&['High','Emergency'].includes(d.urgency));if(oos){const r=roomInfo(no);if(!r||['occupied','out-of-service'].includes(r.status)){oos=false;toast(r?.status==='out-of-service'?'Room is already Out of Service.':'Occupied room cannot be set Out of Service. Transfer guest first.');}}const id='INC-'+pad(S.n.INC+1),rec={id,loc:locationOf(d),room:no,type:d.type,urgency:d.urgency,status:'Reported',details:d.details.trim()+(d.guest.trim()?` (Guest: ${d.guest.trim()})`:''),oos,at:iso(),by:'Ana R.',photos:images.length,images,log:[]};if(!commit(()=>{S.n.INC++;S.incidents.push(rec);delete S.draft.incident;})){$('dlg').close();$('msg').textContent=SAVE_FAIL;return;}if(oos)FD.setRoomStatus(no,'out-of-service');$('dlg').close();toast(`${id} reported.`);ui.selected=id;location.hash='';route();};
    $('view').onclick=$('view').oninput=$('view').onchange=null;sync();summary();
  }
  function repairForm() {
    const S=get();$('view').innerHTML=header('New Repair Request')+`<form id="f"><section class="panel"><h2>Repair details</h2>${field('Issue type',opts('type',RTYPES,'Plumbing'))}${locationFields()}<div class="field"><label for="staff">Assign to (optional)</label>${select('staff',STAFF,'','Not assigned')}</div>${field('Urgency',opts('urgency',URG,'Normal'))}<div class="field"><label for="details">Details</label><textarea id="details" name="details" maxlength="400" required></textarea></div><p id="msg" class="msg-line"></p><div class="stack"><button class="btn btn-dark" type="submit">Submit request</button><a class="btn" href="#">Cancel</a></div></section></form>`;
    const f=$('f');bindLocation(f);f.noValidate=true;f.onsubmit=e=>{e.preventDefault();const d=formData(f);if(!showErrors(f,checkRepair(d,S)))return;const room=d.where==='Room'?Number(d.room):null,id='REP-'+pad(S.n.REP+1),rec={id,loc:locationOf(d),room,type:d.type,urgency:d.urgency,status:'Pending',details:d.details.trim(),at:iso(),by:'Ana R.',staff:d.staff||'',log:[]};if(!commit(()=>{S.n.REP++;S.repairs.push(rec);})){$('msg').textContent=SAVE_FAIL;return;}toast(`${id} submitted.`);ui.selected=id;location.hash='';route();};
  }
  function housekeepingView() {
    const all=rooms().slice().sort((a,b)=>a.no-b.no);
    $('view').innerHTML=header('Housekeeping | Room Cleaning')+stats([['Needs cleaning',all.filter(r=>r.status==='cleaning').length],['Ready rooms',all.filter(r=>r.status==='available').length],['Occupied',all.filter(r=>r.status==='occupied').length]])+`<section class="panel"><h2>Room status</h2>${table(['Room','Floor','Room type','Status','Action'],all.map(r=>`<tr><td>${r.no}</td><td>${r.floor}</td><td>${esc(r.type)}</td><td>${statusPill(r.status)}</td><td>${r.status==='cleaning'?`<button class="btn sm" data-ready="${r.no}">Mark ready</button>`:r.status==='available'?`<button class="btn sm" data-clean="${r.no}">Mark cleaning</button>`:'-'}</td></tr>`))}</section>`;
    $('view').onclick=e=>{
      const b=e.target.closest('[data-ready],[data-clean]');if(!b)return;
      const no=Number(b.dataset.ready||b.dataset.clean),r=roomInfo(no);
      if(!r){toast(`Room ${no} was not found.`);return;}
      const label=({available:'Available',reserved:'Reserved',occupied:'Occupied',cleaning:'Cleaning','out-of-service':'Out of Service'})[r.status]||r.status;
      if(b.dataset.ready){
        if(r.status!=='cleaning'){toast(`Room ${no} is ${label}. Only rooms that need cleaning can be marked ready.`);housekeepingView();return;}
        const rep=get().repairs.find(x=>x.room===no&&x.status!=='Completed'&&['Emergency','High'].includes(x.urgency));
        if(rep){toast(`Room ${no} has an open ${rep.urgency.toLowerCase()}-urgency repair (${rep.id}). Complete it before marking the room ready.`);return;}
        const inc=get().incidents.find(x=>x.room===no&&x.oos&&x.status!=='Resolved');
        if(inc){toast(`Room ${no} has an unresolved incident (${inc.id}). Resolve it first.`);return;}
        FD.setRoomStatus(no,'available');
      } else {
        if(r.status!=='available'){toast(`Room ${no} is ${label}. Only available rooms can be marked for cleaning.`);housekeepingView();return;}
        FD.setRoomStatus(no,'cleaning');
      }
      toast(`Room ${no} updated.`);housekeepingView();
    };
  }
  function housekeepingDashboard() {
    const all=rooms(),n=s=>all.filter(r=>r.status===s).length,open=get().repairs.filter(r=>r.status!=='Completed'),dirty=all.filter(r=>r.status==='cleaning');
    $('view').innerHTML=`<h1>Housekeeping Dashboard</h1><div class="row four">${[['Needs cleaning',n('cleaning'),`of ${all.length}`],['Ready rooms',n('available'),`of ${all.length}`],['Occupied',n('occupied'),`${all.length?Math.round(n('occupied')/all.length*100):0}%`],['Out of service',n('out-of-service'),`${open.length} open repairs`]].map(([a,b,c])=>`<div class="stat">${a}<b>${b}</b>${c}</div>`).join('')}</div><div class="row two"><a class="action" href="housekeeping.html"><b>Cleaning Status</b>Update room cleaning</a><a class="action" href="repairs.html"><b>Repair Requests</b>Report and track repairs</a></div><div class="row two"><section class="panel"><h2>Rooms to clean</h2>${table(['Room','Floor','Room type','Status'],dirty.map(r=>`<tr><td>${r.no}</td><td>${r.floor}</td><td>${esc(r.type)}</td><td>${statusPill(r.status)}</td></tr>`),'No rooms waiting for cleaning.')}</section><section class="panel"><h2>Open repair requests</h2>${table(['ID','Location','Issue','Urgency','Status'],open.slice().sort((a,b)=>b.at.localeCompare(a.at)).slice(0,5).map(i=>`<tr><td>${esc(i.id)}</td><td>${esc(i.loc)}</td><td>${esc(i.type)}</td><td>${urgency(i)}</td><td>${recordStatus(i)}</td></tr>`),'No open repair requests.')}</section></div><section class="panel"><h2>Room status board</h2><div class="board">${all.map(r=>`<span class="${esc(({available:'available',reserved:'reserved',occupied:'occupied',cleaning:'pending','out-of-service':'out'})[r.status]||'')}">${r.no}</span>`).join('')}</div></section>`;$('view').onclick=null;
  }
  function lostFoundDashboard() {
    const S=get(),open=S.incidents.filter(i=>i.status!=='Resolved'),registered=S.found.filter(i=>i.status==='Registered'),claimed=S.found.filter(i=>i.status==='Claimed'),closed=S.found.filter(i=>i.status==='Closed');
    const incidents=S.incidents.slice().sort((a,b)=>b.at.localeCompare(a.at)).slice(0,5),found=S.found.slice().sort((a,b)=>b.id.localeCompare(a.id)).slice(0,5);
    $('view').innerHTML=`<h1>Lost &amp; Found Dashboard</h1><div class="row four">${[['Open incidents',open.length,'Requires attention'],['Registered items',registered.length,'Awaiting claim'],['Claimed items',claimed.length,'Successfully claimed'],['Closed records',closed.length,'Completed records']].map(([a,b,c])=>`<div class="stat">${a}<b>${b}</b>${c}</div>`).join('')}</div><div class="row two"><a class="action" href="incidents.html"><b>Incident Reports</b>Report and monitor hotel incidents</a><a class="action" href="lost-found.html"><b>Lost &amp; Found</b>Register and track found items</a></div><div class="row two"><section class="panel"><h2>Recent Incident Reports</h2>${table(['ID','Location','Urgency','Status'],incidents.map(i=>`<tr><td>${esc(i.id)}</td><td>${esc(i.loc)}</td><td>${urgency(i)}</td><td>${recordStatus(i)}</td></tr>`),'No incident reports.')}</section><section class="panel"><h2>Recent Lost &amp; Found Items</h2>${table(['ID','Item','Found Where','Status'],found.map(i=>`<tr><td>${esc(i.id)}</td><td>${esc(i.desc)}</td><td>${esc(i.where)}</td><td>${recordStatus(i)}</td></tr>`),'No found items recorded.')}</section></div>`;$('view').onclick=null;
  }
  function route() {
    const [view,arg]=location.hash.slice(1).split('/');
    if(page==='housekeeping')housekeepingView();
    else if(page==='hkdash')housekeepingDashboard();
    else if(page==='lfdash')lostFoundDashboard();
    else if((view==='new'||view==='edit')&&['incidents','found','repairs'].includes(page)) {
      if(page==='incidents')incidentForm();else if(page==='found')foundForm(arg,view);else repairForm();
    }
    else if(CONFIG[page])listView(page);
    else $('view').innerHTML='<section class="panel"><h2>Page not found</h2></section>';
    badge();window.scrollTo(0,0);
  }
  if(!FD||typeof FD.rooms!=='function'||typeof FD.setRoomStatus!=='function'||typeof FD.today!=='function'||typeof FD.addDays!=='function') {
    $('view').innerHTML='<section class="panel"><h2>Setup needed</h2><p>FrontDesk room and date functions are missing from frontdesk-data.js.</p></section>';return;
  }
  get();put();window.addEventListener('hashchange',route);route();
})();
