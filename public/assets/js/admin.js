/**
 * ADMIN.JS - Dashboard Administration - Sécurisé avec Firestore
 */

var TOTAL=200,EVENT='FÊTE PÔLE NORD ACTE 2 · JACQUEVILLE',PREFIX='PNACT2',PRICE=5000;
var cp=1,PER_PAGE=25,modalId=null;

var IS_ADMIN_AUTHENTICATED = false;
var state = { tickets: [], activity: [] };
var notifSound = null;
var lastPendingCount = 0;

function requireAuth(functionName) {
  if (!IS_ADMIN_AUTHENTICATED) {
    console.warn('🚫 Tentative d\'accès non autorisé à:', functionName);
    alert('⚠️ Vous devez être authentifié pour effectuer cette action.');
    return false;
  }
  return true;
}

function pad(n,l){return String(n).padStart(l||4,'0');}

/** Extrait PNACT2-XXXX depuis un QR scanné (code ou code|signature) */
function parseTicketCode(input) {
  if (!input) return '';
  return input.split('|')[0].trim().toUpperCase();
}

/** Contenu QR : signature si disponible, sinon code seul */
function buildQRContent(t) {
  if (t.qrCode) return t.qrCode;
  return t.code;
}

/** Numéro séquentiel depuis le code billet */
function ticketNum(t) {
  var m = (t.code || '').match(/(\d+)$/);
  return m ? m[1] : '?';
}

function initState(){
  var t=[];
  for(var i=1;i<=TOTAL;i++) {
    t.push({
      id: PREFIX+'-'+pad(i),
      code: PREFIX+'-'+pad(i),
      status:'pending',
      issuedAt:null,
      scannedAt:null,
      provider:null,
      phone:null
    });
  }
  return { tickets:t, activity:[] };
}

async function loadFromFirestore(){
  if (!window.FirebaseDB || !window.FirebaseDB.isInitialized) {
    console.warn('⚠️ Backend non initialisé');
    return initState();
  }

  try {
    var tickets = await window.FirebaseDB.getAllTickets();

    if (tickets.length === 0) {
      console.error('❌ Aucun billet en base — exécute la migration SQL (seed 200 tickets).');
      alert('Base vide : lance la migration Supabase pour créer les 200 billets.');
      return initState();
    }

    state.tickets = tickets;
    return state;
  } catch (error) {
    console.error('❌ Erreur loadFromFirestore:', error);
    return initState();
  }
}

function showTab(tab,btn){
  document.querySelectorAll('.tab').forEach(function(t){t.classList.remove('active');});
  document.querySelectorAll('.page').forEach(function(p){p.classList.remove('active');});
  btn.classList.add('active');
  document.getElementById('page-'+tab).classList.add('active');
  if(tab==='dashboard')updateDash();
  if(tab==='validations')renderValidations();
  if(tab==='tickets')renderTable();
  if(tab==='qrcodes')renderQR();
  if(tab==='scanner'){
    var si=document.getElementById('scan-code-input'); if(si) si.focus();
  } else {
    // Stop camera when leaving scanner tab
    try { stopCameraScan(); } catch(e){}
  }
}

function getStats(){
  var issued=0,scanned=0,pendingVal=0;
  state.tickets.forEach(function(t){
    if(t.status==='issued'||t.status==='scanned')issued++;
    if(t.status==='scanned')scanned++;
    if(t.status==='pending_validation')pendingVal++;
  });
  return { issued:issued, scanned:scanned, remain:TOTAL-issued-pendingVal, money:issued*PRICE, pendingVal:pendingVal };
}

function updateDash(){
  var s=getStats();
  document.getElementById('st-issued').textContent=s.issued;
  document.getElementById('st-remain').textContent=s.remain;
  document.getElementById('st-scanned').textContent=s.scanned;
  document.getElementById('st-money').textContent=s.money.toLocaleString('fr-FR');
  var ip=Math.round((s.issued/TOTAL)*100),rp=Math.round((s.remain/TOTAL)*100),sp=s.issued?Math.round((s.scanned/s.issued)*100):0;
  ['i','r','s'].forEach(function(k,idx){var v=[ip,rp,sp][idx];document.getElementById('pb-'+k).style.width=v+'%';document.getElementById('pv-'+k).textContent=v+'%';});
  document.getElementById('nav-issued').textContent=s.issued+' émis';
  document.getElementById('nav-scanned').textContent=s.scanned+' scannés';
  document.getElementById('nav-remain').textContent=s.remain+' restants';
  var pp=document.getElementById('nav-pending-count');
  if (pp){
    if (s.pendingVal>0){ pp.textContent=s.pendingVal; pp.style.display='inline-block'; }
    else { pp.style.display='none'; }
  }
  // Notification sonore si nouvelle demande
  if (s.pendingVal > lastPendingCount && lastPendingCount >= 0) playNotif();
  lastPendingCount = s.pendingVal;

  var list=document.getElementById('activity-list');
  if(!state.activity.length){list.innerHTML='<div class="no-act">Aucune activité pour l\'instant</div>';return;}
  list.innerHTML=state.activity.slice(0,80).map(function(a){
    var cls = a.type==='validate'||a.type==='issued'?'dot-i'
            : a.type==='scanned'?'dot-s'
            : a.type==='request'?'dot-r'
            : 'dot-r';
    return '<div class="activity-item"><div class="adot '+cls+'"></div><div class="atext">'+escapeHtml(a.msg||a.message||'')+'</div><div class="atime">'+(a.time||'')+'</div></div>';
  }).join('');
}

function escapeHtml(s){return String(s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}

function playNotif(){
  try {
    var ctx = new (window.AudioContext||window.webkitAudioContext)();
    var o = ctx.createOscillator(); var g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = 880; g.gain.value = 0.1;
    o.start(); setTimeout(function(){o.frequency.value=1320;},120);
    setTimeout(function(){o.stop(); ctx.close();}, 280);
  } catch(e){}
}

/* ===== VALIDATIONS PAGE ===== */
async function renderValidations(){
  var pendings = state.tickets.filter(function(t){return t.status==='pending_validation';})
    .sort(function(a,b){return (a.requestedAt||'').localeCompare(b.requestedAt||'');});
  var wrap = document.getElementById('validations-list');
  if (!pendings.length){ wrap.innerHTML = '<div class="no-act">Aucune demande pour l\'instant</div>'; return; }

  // Build cards with placeholder image, then fill signed URLs
  wrap.innerHTML = pendings.map(function(t){
    var when = t.requestedAt ? fmtDate(t.requestedAt) : '—';
    return '<div class="val-card" data-code="'+t.code+'">'+
      '<div class="proof-placeholder" id="proof-'+t.code+'">Chargement…</div>'+
      '<div class="val-info">'+
        '<div class="val-code">'+t.code+'</div>'+
        '<div class="val-meta">📱 <strong>'+(t.provider||'').toUpperCase()+'</strong> · '+escapeHtml(t.phone||'')+'</div>'+
        '<div class="val-meta">🔖 Réf : <strong>'+escapeHtml(t.transactionRef||'NA')+'</strong></div>'+
        '<div class="val-meta">🕐 Demandé le '+when+'</div>'+
      '</div>'+
      '<div class="val-actions">'+
        '<button class="btn btn-success" onclick="adminValidate(\''+t.code+'\')">✅ Valider</button>'+
        '<button class="btn btn-red" onclick="adminReject(\''+t.code+'\')">❌ Rejeter</button>'+
      '</div>'+
    '</div>';
  }).join('');

  // Async load signed URLs for proofs
  pendings.forEach(async function(t){
    if (!t.depositProofPath) return;
    var url = await window.FirebaseDB.getProofSignedUrl(t.depositProofPath);
    var el = document.getElementById('proof-'+t.code);
    if (el && url){
      el.outerHTML = '<img class="proof-img" src="'+url+'" alt="proof" onclick="window.open(\''+url+'\',\'_blank\')">';
    } else if (el){
      el.textContent = 'Pas d\'image';
    }
  });
}

async function adminValidate(code){
  if (!requireAuth('adminValidate')) return;
  if (!confirm('Valider le paiement et émettre le billet '+code+' ?')) return;
  try {
    await window.FirebaseDB.validateTicket(code);
    // realtime mettra à jour, mais on force le refresh local
    state.tickets = await window.FirebaseDB.getAllTickets();
    renderValidations(); updateDash(); renderTable();
  } catch(e){ alert('Erreur : '+e.message); }
}

async function adminReject(code){
  if (!requireAuth('adminReject')) return;
  var reason = prompt('Motif du rejet (ex: dépôt non reçu, montant incorrect…) :', '');
  if (reason === null) return;
  try {
    await window.FirebaseDB.rejectTicket(code, reason);
    state.tickets = await window.FirebaseDB.getAllTickets();
    renderValidations(); updateDash(); renderTable();
  } catch(e){ alert('Erreur : '+e.message); }
}

window.adminValidate = adminValidate;
window.adminReject = adminReject;

function log(type,msg){
  var now=new Date(),time=now.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  state.activity.push({type:type,msg:msg,time:time});
  if(state.activity.length>300)state.activity.shift();
}

function getFiltered(){
  var q=(document.getElementById('search-input')||{}).value||'',f=(document.getElementById('filter-status')||{}).value||'all';
  q=q.toLowerCase();
  return state.tickets.filter(function(t){
    return(t.code.toLowerCase().includes(q)||t.status.includes(q)||String(t.id).includes(q))&&(f==='all'||t.status===f);
  });
}

function fmtDate(iso){
  var d=new Date(iso);
  return d.toLocaleDateString('fr-FR')+' '+d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
}

function ticketIdAttr(t) {
  return JSON.stringify(t.code || t.id);
}

function renderTable(){
  var fil=getFiltered(),tp=Math.ceil(fil.length/PER_PAGE)||1;
  if(cp>tp)cp=tp;
  var sl=fil.slice((cp-1)*PER_PAGE,cp*PER_PAGE);
  document.getElementById('pg-info').textContent=fil.length+' billet(s) · Page '+cp+'/'+tp;
  document.getElementById('table-body').innerHTML=sl.map(function(t){
    var pill = t.status==='pending' ? '<span class="pill pill-p"><span class="pdot"></span>En attente</span>'
             : t.status==='pending_validation' ? '<span class="pill pill-p"><span class="pdot"></span>⏳ À valider</span>'
             : t.status==='issued' ? '<span class="pill pill-i"><span class="pdot"></span>Émis</span>'
             : '<span class="pill pill-s"><span class="pdot"></span>Scanné</span>';
    var tid=ticketIdAttr(t);
    var a=[];
    if(t.status==='pending_validation') a.push('<button class="ab ab-i" onclick="adminValidate(\''+t.code+'\')">Valider</button>');
    if(t.status==='issued')a.push('<button class="ab ab-s" onclick="scanTicket('+tid+')">Scanner</button>');
    if(t.status!=='pending')a.push('<button class="ab ab-r" onclick="resetTicket('+tid+')">Reset</button>');
    a.push('<button class="ab ab-v" onclick="openModal('+tid+')">Voir QR</button>');
    return'<tr><td><strong>'+t.code+'</strong></td><td>'+pill+'</td><td>'+(t.issuedAt?fmtDate(t.issuedAt):'<span style="color:var(--muted)">—</span>')+'</td><td>'+(t.scannedAt?fmtDate(t.scannedAt):'<span style="color:var(--muted)">—</span>')+'</td><td style="display:flex;gap:3px;flex-wrap:wrap">'+a.join('')+'</td></tr>';
  }).join('');
  var pag=document.getElementById('pagination');pag.innerHTML='';if(tp<=1)return;
  for(var p=1;p<=tp;p++){if(tp>10&&Math.abs(p-cp)>2&&p!==1&&p!==tp){if(p===2||p===tp-1)pag.innerHTML+='<span style="color:var(--muted);padding:0 3px">…</span>';continue;}pag.innerHTML+='<button class="pg-btn'+(p===cp?' active':'')+'" onclick="goPage('+p+')">'+p+'</button>';}
}

function goPage(p){cp=p;renderTable();}

function findTicket(id) {
  return state.tickets.find(function(x){ return x.code === id || x.id === id; });
}

async function refreshTickets(){
  state.tickets = await window.FirebaseDB.getAllTickets();
}

function issueTicket(id){
  if (!requireAuth('issueTicket')) return;
  var t=findTicket(id);
  if(!t||t.status!=='pending')return;
  window.LovableCloud.rpc('admin_issue_ticket', { _code: t.code }).then(async function(res){
    if (res.error){ alert('Erreur: '+res.error.message); return; }
    await refreshTickets();
    log('issued','Billet '+t.code+' émis');
    updateDash(); renderTable();
  });
}

async function scanTicket(id){
  if (!requireAuth('scanTicket')) return;
  var t=findTicket(id);
  if(!t||t.status!=='issued')return;
  if(!t.qrCode){ alert('QR introuvable pour ce billet — impossible de valider.'); return; }
  var sb = window.LovableCloud;
  if(!sb){ alert('Backend indisponible.'); return; }
  try {
    var res = await sb.rpc('scan_ticket', { _qr_input: t.qrCode });
    if (res.error) throw res.error;
    // Recharge depuis la base : le statut local ne change qu'après confirmation serveur
    state.tickets = await window.FirebaseDB.getAllTickets();
    log('scanned','✓ Billet '+t.code+' scanné à l\'entrée');
    updateDash();
    renderTable();
  } catch(e){
    alert('Scan refusé : ' + ((e && e.message) || e));
  }
}

function resetTicket(id){
  if (!requireAuth('resetTicket')) return;
  var t=findTicket(id);
  if(!t||!confirm('Réinitialiser '+t.code+' ?'))return;
  window.LovableCloud.rpc('admin_reset_ticket', { _code: t.code }).then(async function(res){
    if (res.error){ alert('Erreur: '+res.error.message); return; }
    await refreshTickets();
    log('reset','Billet '+t.code+' réinitialisé');
    updateDash(); renderTable();
  });
}

function issueNext(){
  if (!requireAuth('issueNext')) return;
  var n=state.tickets.find(function(t){return t.status==='pending';});
  if(!n)return alert('Tous les billets ont été émis !');
  issueTicket(n.code);
  cp=Math.ceil(state.tickets.filter(function(t){return t.status!=='pending';}).length/PER_PAGE);
  renderTable();
}

function issueAll(){
  if (!requireAuth('issueAll')) return;
  var p=state.tickets.filter(function(t){return t.status==='pending';});
  if(!p.length)return alert('Tous les billets sont déjà émis.');
  if(!confirm('Émettre les '+p.length+' billets restants ?'))return;
  window.LovableCloud.rpc('admin_issue_all').then(async function(res){
    if (res.error){ alert('Erreur: '+res.error.message); return; }
    await refreshTickets();
    log('issued',(res.data||p.length)+' billets émis en masse');
    updateDash(); renderTable();
  });
}

function resetAll(){
  if (!requireAuth('resetAll')) return;
  if(!confirm('⚠️ Réinitialiser TOUS les 200 billets ?'))return;
  window.LovableCloud.rpc('admin_reset_all').then(async function(res){
    if (res.error){ alert('Erreur: '+res.error.message); return; }
    await refreshTickets();
    state.activity=[];
    updateDash(); renderTable();
  });
}

document.addEventListener('keydown',function(e){
  if(document.getElementById('page-scanner').classList.contains('active')&&e.key==='Enter')doScan();
});

function showScanResult(cls, icon, title, sub){
  var result=document.getElementById('scan-result');
  result.style.display='block';
  result.className='scan-result '+cls;
  document.getElementById('scan-icon').textContent=icon;
  document.getElementById('scan-title').textContent=title;
  document.getElementById('scan-sub').textContent=sub;
}

/**
 * Vérifie le QR côté serveur (signature HMAC obligatoire) puis marque scanné.
 * Accepte le format complet "CODE|SIGNATURE" — la saisie manuelle du code seul est rejetée.
 */
async function serverScan(rawQr){
  if (!requireAuth('serverScan')) return { ok:false };
  var sb = window.LovableCloud;
  if (!sb) { showScanResult('scan-err','❌','BACKEND INDISPONIBLE','Reconnecte-toi.'); return { ok:false }; }
  var raw = (rawQr||'').trim();
  var code = parseTicketCode(raw);
  
  if (!raw.includes('|')) {
    var localTicket = findTicket(code);
    if (localTicket && localTicket.qrCode) {
      raw = localTicket.qrCode;
    } else {
      showScanResult('scan-err','✋','SIGNATURE MANQUANTE','Scanne le QR complet du billet — la saisie du seul code ne valide pas l\'entrée.');
      beep(220);
      return { ok:false, code:code };
    }
  }
  try {
    var res = await sb.rpc('scan_ticket', { _qr_input: raw });
    if (res.error) throw res.error;
    showScanResult('scan-ok','✅','ENTRÉE VALIDÉE !', code+' — Bienvenue à la fête ! 🌴');
    beep(880);
    // Recharge depuis la base, n'affiche le succès qu'après confirmation serveur
    state.tickets = await window.FirebaseDB.getAllTickets();
    updateDash(); renderTable();
    return { ok:true, code:code };
  } catch(e) {
    var msg = (e && e.message) || String(e);
    if (/already scanned/i.test(msg)) {
      showScanResult('scan-err','🚫','DÉJÀ UTILISÉ', code+' — '+msg);
    } else if (/invalid signature/i.test(msg)) {
      showScanResult('scan-err','⛔','QR FALSIFIÉ', code+' — signature invalide. Billet refusé.');
    } else if (/not issued/i.test(msg)) {
      showScanResult('scan-err','⚠️','NON PAYÉ', code+' — billet non émis.');
    } else if (/ticket not found/i.test(msg)) {
      showScanResult('scan-err','❌','BILLET INVALIDE', 'Code inconnu : '+code);
    } else if (/forbidden/i.test(msg)) {
      showScanResult('scan-err','🔒','NON AUTORISÉ','Tu n\'es plus authentifié comme admin.');
    } else {
      showScanResult('scan-err','❌','ERREUR', msg);
    }
    beep(220);
    return { ok:false, code:code, error:msg };
  }
}

async function doScan(){
  var inp=document.getElementById('scan-code-input');
  var raw=(inp?inp.value:'').trim();
  if(!raw){ var r=document.getElementById('scan-result'); if(r) r.style.display='none'; return; }
  var res = await serverScan(raw);
  if (res && res.ok && inp) inp.value='';
}

/* ========= CAMERA SCANNER ========= */
var html5QrScanner = null;
var camDeviceIds = [];
var camIndex = 0;
var lastScanAt = 0;
var lastScanCode = '';

function setScanMode(mode){
  var cam=document.getElementById('scan-camera-block');
  var man=document.getElementById('scan-manual-block');
  var cb=document.getElementById('scan-mode-camera-btn');
  var mb=document.getElementById('scan-mode-manual-btn');
  if (mode==='camera'){
    cam.style.display=''; man.style.display='none';
    cb.classList.remove('btn-ghost'); cb.classList.add('btn-primary');
    mb.classList.remove('btn-primary'); mb.classList.add('btn-ghost');
  } else {
    cam.style.display='none'; man.style.display='';
    mb.classList.remove('btn-ghost'); mb.classList.add('btn-primary');
    cb.classList.remove('btn-primary'); cb.classList.add('btn-ghost');
    try { stopCameraScan(); } catch(e){}
    var si=document.getElementById('scan-code-input'); if(si) si.focus();
  }
}
window.setScanMode = setScanMode;

async function startCameraScan(){
  if (typeof Html5Qrcode === 'undefined'){ alert('Librairie scanner indisponible. Vérifie ta connexion.'); return; }
  try {
    html5QrScanner = new Html5Qrcode('qr-reader');
    var config = { fps: 10, qrbox: { width: 240, height: 240 } };
    
    // Tentative de démarrage directement avec la caméra arrière (optimisé pour téléphones)
    await html5QrScanner.start(
      { facingMode: "environment" },
      config,
      onCamScanSuccess,
      function(){ /* ignore per-frame errors */ }
    );
    document.getElementById('cam-start-btn').style.display='none';
    document.getElementById('cam-stop-btn').style.display='';
    document.getElementById('cam-switch-btn').style.display='none';
  } catch(e){
    // Fallback : liste les caméras si la détection automatique échoue (ex: PC portable sans caméra arrière)
    try {
      var devices = await Html5Qrcode.getCameras();
      if (!devices || !devices.length){ alert('Aucune caméra détectée.'); return; }
      camDeviceIds = devices.map(function(d){return d.id;});
      var back = devices.findIndex(function(d){ return /back|rear|environ/i.test(d.label||''); });
      camIndex = back>=0 ? back : 0;
      
      await html5QrScanner.start(
        { deviceId: { exact: camDeviceIds[camIndex] } },
        config,
        onCamScanSuccess,
        function(){ /* ignore per-frame errors */ }
      );
      document.getElementById('cam-start-btn').style.display='none';
      document.getElementById('cam-stop-btn').style.display='';
      if (camDeviceIds.length>1) document.getElementById('cam-switch-btn').style.display='';
    } catch(err2) {
      alert('Impossible d\'accéder à la caméra : ' + (err2.message || err2));
    }
  }
}
window.startCameraScan = startCameraScan;

async function stopCameraScan(){
  if (html5QrScanner){
    try { await html5QrScanner.stop(); } catch(e){}
    try { await html5QrScanner.clear(); } catch(e){}
    html5QrScanner = null;
  }
  var sb=document.getElementById('cam-start-btn'); if(sb) sb.style.display='';
  var stb=document.getElementById('cam-stop-btn'); if(stb) stb.style.display='none';
}
window.stopCameraScan = stopCameraScan;

async function switchCamera(){
  if (camDeviceIds.length<2) return;
  camIndex = (camIndex+1) % camDeviceIds.length;
  await stopCameraScan();
  await startCameraScan();
}
window.switchCamera = switchCamera;

async function onCamScanSuccess(decoded){
  var code = parseTicketCode(decoded);
  var now = Date.now();
  // Debounce : ignore le même QR pendant 3s
  if (code === lastScanCode && (now - lastScanAt) < 3000) return;
  lastScanCode = code; lastScanAt = now;

  // Vérif facultative du numéro attendu (si renseigné)
  var expectedInput = document.getElementById('cam-expected-code');
  var expected = expectedInput ? parseTicketCode(expectedInput.value||'') : '';
  if (expected && expected !== code){
    showScanResult('scan-err','⛔','NE CORRESPOND PAS','QR = '+code+' · Attendu = '+expected);
    beep(220);
    return;
  }

  // Validation serveur (signature HMAC obligatoire)
  var res = await serverScan(decoded);
  if (res && res.ok && expectedInput) expectedInput.value='';
}

function beep(freq){
  try {
    var ctx = new (window.AudioContext||window.webkitAudioContext)();
    var o = ctx.createOscillator(); var g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = freq; g.gain.value = 0.08;
    o.start(); setTimeout(function(){o.stop(); ctx.close();}, 150);
  } catch(e){}
}

function openModal(id){
  var t=findTicket(id);if(!t)return;
  modalId=t.code;
  document.getElementById('modal-title').textContent='BILLET '+t.code;
  document.getElementById('modal-sub').textContent=EVENT+' · 5 000 FCFA';
  document.getElementById('modal-status').textContent=t.status==='pending'?'En attente':t.status==='issued'?'✅ Émis':'📱 Scanné';
  document.getElementById('modal-issued').textContent=t.issuedAt?fmtDate(t.issuedAt):'—';
  document.getElementById('modal-scanned').textContent=t.scannedAt?fmtDate(t.scannedAt):'—';
  var c=document.getElementById('modal-qr-c');c.innerHTML='';
  QRGen.draw(c, buildQRContent(t), 160);
  document.getElementById('m-issue').style.display=t.status==='pending'?'':'none';
  document.getElementById('m-scan').style.display=t.status==='issued'?'':'none';
  document.getElementById('modal').classList.add('open');
}

function closeModal(){document.getElementById('modal').classList.remove('open');modalId=null;}
function mIssue(){if(modalId){issueTicket(modalId);closeModal();}}
function mScan(){if(modalId){scanTicket(modalId);closeModal();}}

function renderQR(){
  var filter=(document.getElementById('qr-filter')||{}).value||'issued';
  var list=state.tickets;
  if(filter==='issued')list=state.tickets.filter(function(t){return t.status==='issued';});
  else if(filter==='pending')list=state.tickets.filter(function(t){return t.status==='pending';});
  else if(filter==='scanned')list=state.tickets.filter(function(t){return t.status==='scanned';});
  document.getElementById('qr-count').textContent=list.length+' billet(s)';
  var grid=document.getElementById('qr-grid'),loader=document.getElementById('qr-loader');
  grid.innerHTML='';
  if(!list.length){loader.textContent='Aucun billet dans cette catégorie.';loader.style.display='block';return;}
  loader.textContent='⏳ Génération…';loader.style.display='block';
  var boxes=[];
  list.forEach(function(t){
    var card=document.createElement('div');
    card.className='qr-card'+(t.status==='issued'?' ic':t.status==='scanned'?' sc':'');
    var qbox=document.createElement('div');qbox.className='qr-box';
    var sc=t.status==='scanned'?'var(--ocean-light)':t.status==='issued'?'var(--sand-light)':'var(--muted)';
    var sl=t.status==='issued'?'✅ Émis':t.status==='scanned'?'📱 Scanné':'⏳ En attente';
    card.innerHTML='<div class="qr-num">#'+pad(parseInt(ticketNum(t),10))+'</div>';
    card.appendChild(qbox);
    var after=document.createElement('div');
    after.innerHTML='<div class="qr-lbl">'+t.code+'</div><div class="qr-ev">Pôle Nord Acte 2 · Jacqueville<br>5 000 FCFA · Transport A/R + Plage</div><div class="qr-st" style="color:'+sc+'">'+sl+'</div>';
    after.childNodes.forEach(function(n){card.appendChild(n.cloneNode(true));});
    grid.appendChild(card);boxes.push({el:qbox,text:buildQRContent(t)});
  });
  var idx=0;
  function batch(){var end=Math.min(idx+12,boxes.length);for(;idx<end;idx++){boxes[idx].el.innerHTML='';QRGen.draw(boxes[idx].el,boxes[idx].text,120);}if(idx<boxes.length){loader.textContent='⏳ '+idx+'/'+boxes.length;setTimeout(batch,0);}else loader.style.display='none';}
  setTimeout(batch,0);
}

async function initAdminDashboard() {
  if (!IS_ADMIN_AUTHENTICATED) {
    console.warn('🚫 Tentative d\'initialisation sans authentification');
    return;
  }
  await loadFromFirestore();
  // Realtime : abonnement aux changements
  window.FirebaseDB.onTicketsChange(function(tickets){
    state.tickets = tickets;
    updateDash();
    if (document.getElementById('page-validations').classList.contains('active')) renderValidations();
    if (document.getElementById('page-tickets').classList.contains('active')) renderTable();
  });
  // Activité réelle depuis activity_logs
  window.refreshActivity = async function(){
    var rows = await window.FirebaseDB.getActivity(80);
    state.activity = rows.map(function(r){
      var d = new Date(r.created_at);
      return {
        type: r.type,
        msg: r.message,
        time: d.toLocaleDateString('fr-FR') + ' ' + d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',second:'2-digit'}),
      };
    });
    if (document.getElementById('page-dashboard').classList.contains('active')) updateDash();
  };
  await window.refreshActivity();
  updateDash();
  renderTable();
}
