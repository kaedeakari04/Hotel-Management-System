if (window.HMSApi?.enabled()) {
  window.HMSRemote.dispatch().catch((error) => {
    console.error(error);
    const message = document.getElementById("servicePayMessage");
    if (message) message.textContent = error.message || "Unable to load payment data.";
  });
} else {
/* Oakhaven Service Payment demo. Requires frontdesk-data.js and service-payment.html. */
(() => {
  'use strict';
  const FD = window.FrontDesk;
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const peso = n => '₱' + Number(n || 0).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2});
  const params = new URLSearchParams(location.search);
  const resId = params.get('res');
  const STORE = 'oakhaven_frontdesk_v2';
  let method = 'Cash', paid = false, linkActive = false, deadline = 0, ticker = null, result = null;
  let selectedReservation = null;
  let charges = [];
  const required = ['inHouse','getReservation','unpaidServices','payServices'];

  function showMessage(message) {
    let el = $('servicePayMessage');
    if (!el) {el=document.createElement('p');el.id='servicePayMessage';el.setAttribute('role','status');$('after').append(el);}
    el.textContent=message;
  }
  function setStatus(text,css) { $('status').textContent=text;$('status').className='pill '+css; }
  function stopTimer() { if(ticker)clearInterval(ticker);ticker=null; }
  function setMethod(next) {
    if(paid)return;
    method=next;linkActive=false;stopTimer();deadline=0;
    $('timer').textContent='Valid 30:00';$('simulate').hidden=true;
    $('methods').querySelectorAll('[data-method]').forEach(b=>b.classList.toggle('btn-dark',b.dataset.method===method));
    $('link').disabled=method==='Cash';$('cash').disabled=method!=='Cash';$('retry').disabled=true;
    setStatus('Pending','pending');
  }
  function renderReceipt() {
    if(!result)return;
    const now=new Date().toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'});
    $('receipt').innerHTML=`<h2>OAKHAVEN | Service Receipt</h2><p><b>Receipt:</b> ${esc(result.receipt)}</p><p><b>Guest:</b> ${esc(selectedReservation.guest)} | Room ${esc(selectedReservation.room)}</p><p><b>Date:</b> ${esc(now)}</p><div class="head"><span>Service</span><span>Amount</span></div>${charges.map(c=>`<div class="line"><span>${esc(c.label)}</span><span>${peso(c.amount)}</span></div>`).join('')}<div class="line total"><b>Total paid</b><b>${peso(result.amount)}</b></div><p>Method: ${esc(result.method)} | PAID</p>`;
  }
  function renderBill() {
    const total=charges.reduce((n,c)=>n+Number(c.amount),0);
    $('billTitle').textContent=`Room ${selectedReservation.room} | ${selectedReservation.guest}`;
    $('items').innerHTML=charges.map(c=>`<div class="line"><span>${esc(c.label)}</span><span>${peso(c.amount)}</span></div>`).join('');
    $('due').innerHTML=`<div class="line total"><b>Amount due</b><b>${peso(total)}</b></div>`;
    $('pay').hidden=false;$('unpaid').hidden=true;
    // Discount is not applied automatically because no verified hotel discount rule was supplied.
    $('scId').addEventListener('input',()=>showMessage($('scId').value.trim()?'Senior/PWD ID noted. Discount calculation is not configured for this demo.':''));
  }
  function renderGuestList() {
    $('pay').hidden=true;$('unpaid').hidden=false;
    const list=FD.inHouse().map(r=>({r,items:FD.unpaidServices(r.id)})).filter(x=>x.items.length);
    $('unpaidList').innerHTML=list.map(({r,items})=>`<p><a href="service-payment.html?res=${encodeURIComponent(r.id)}">Room ${esc(r.room)} | ${esc(r.guest)} | ${items.length} request(s) | ${peso(items.reduce((n,c)=>n+Number(c.amount),0))}</a></p>`).join('')||'<p>No unpaid service requests.</p>';
  }
  function tick() {
    const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));
    $('timer').textContent=left?`Valid ${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`:'Payment link expired. Press Retry.';
    if(!left){linkActive=false;$('simulate').hidden=true;stopTimer();setStatus('Expired','pending');}
  }
  function startLink() {
    if(paid||method==='Cash')return;
    stopTimer();linkActive=true;deadline=Date.now()+30*60*1000;
    $('simulate').hidden=false;$('retry').disabled=false;
    setStatus('Pending','pending');tick();ticker=setInterval(tick,1000);
    showMessage('Demo payment link created. Use Simulate paid (demo) to complete it.');
  }
  function completePayment() {
    if(paid)return;
    if(method!=='Cash'&&(!linkActive||Date.now()>=deadline)){showMessage('Create a valid payment link first.');return;}
    const out=FD.payServices(resId,method);
    if(!out.ok){showMessage(out.error);return;}
    paid=true;result=out;stopTimer();linkActive=false;
    setStatus('Paid','paid');$('timer').textContent='Payment received';$('simulate').hidden=true;
    $('methods').querySelectorAll('button').forEach(b=>b.disabled=true);
    for(const id of ['link','retry','cash'])$(id).disabled=true;
    $('print').disabled=false;$('reprint').disabled=false;
    $('cancel').setAttribute('aria-disabled','true');$('cancel').style.pointerEvents='none';$('cancel').tabIndex=-1;
    $('later').setAttribute('aria-disabled','true');$('later').style.pointerEvents='none';
    renderReceipt();showMessage(`Payment recorded successfully. Receipt ${out.receipt}.`);
    if($('done').showModal)$('done').showModal();
  }
  function printReceipt() {
    if(!paid)return;
    // Print the existing page. Customize with a dedicated print stylesheet if needed.
    window.print();
  }
  if(!FD||required.some(name=>typeof FD[name]!=='function')){
    $('unpaid').hidden=false;$('unpaidList').textContent='FrontDesk Services API is unavailable.';return;
  }
  selectedReservation=resId?FD.getReservation(resId):null;
  charges=selectedReservation?.status==='checked-in'?FD.unpaidServices(resId):[];
  if(!charges.length){renderGuestList();return;}
  renderBill();setMethod('Cash');
  $('methods').addEventListener('click',e=>{const b=e.target.closest('[data-method]');if(b)setMethod(b.dataset.method);});
  $('link').addEventListener('click',startLink);
  $('retry').addEventListener('click',startLink);
  $('simulate').addEventListener('click',()=>{if(method==='Card'||method==='E-Wallet')completePayment();});
  $('cash').addEventListener('click',()=>{if(method==='Cash')completePayment();});
  $('cancel').addEventListener('click',e=>{if(paid)e.preventDefault();});
  $('later').addEventListener('click',e=>{if(paid)e.preventDefault();});
  $('print').addEventListener('click',printReceipt);
  $('reprint').addEventListener('click',printReceipt);
})();
}
