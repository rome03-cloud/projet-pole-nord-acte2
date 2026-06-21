/**
 * CLIENT.JS — Flux validation manuelle par l'admin
 */
var selectedPay=null, selectedName='', proofFile=null, currentTicketCode=null, waitChannel=null;
var pollIntervalId=null, isSubmitting=false, lastUploadedPath=null;

function showScreen(id){
  document.querySelectorAll('.screen').forEach(function(s){s.classList.remove('active');});
  document.getElementById(id).classList.add('active');
  window.scrollTo(0,0);
}

function copyAdminPhone(){
  navigator.clipboard.writeText('0779098808').then(function(){
    var btn=document.querySelector('.btn-copy');
    var old=btn.textContent; btn.textContent='✅ Copié !';
    setTimeout(function(){btn.textContent=old;},1500);
  }).catch(function(){alert('Numéro : 0779098808');});
}

function selectPay(id,name){
  selectedPay=id; selectedName=name;
  document.querySelectorAll('.pay-option').forEach(function(el){el.classList.remove('selected');});
  document.getElementById('opt-'+id).classList.add('selected');
  checkReady();
}

function checkReady(){
  var phone=(document.getElementById('phone-input').value||'').replace(/\D/g,'');
  var ok = selectedPay && phone.length>=10 && proofFile;
  document.getElementById('btn-pay').disabled = !ok;
}

function handleProof(input){
  var f = input.files && input.files[0];
  if (!f) return;
  if (!/^image\//.test(f.type||'')){ alert('Format non supporté. Choisis une image (JPG, PNG).'); input.value=''; return; }
  if (f.size > 5*1024*1024){ alert('Image trop lourde (max 5 Mo).'); input.value=''; return; }
  if (f.size < 2*1024){ alert('Image trop petite ou corrompue.'); input.value=''; return; }
  proofFile = f;
  var reader = new FileReader();
  reader.onload = function(e){
    var img = document.getElementById('upload-preview');
    img.src = e.target.result; img.style.display='block';
    document.getElementById('upload-empty').style.display='none';
  };
  reader.readAsDataURL(f);
  checkReady();
}

document.addEventListener('DOMContentLoaded', function(){
  var pi = document.getElementById('phone-input');
  if (pi) pi.addEventListener('input', function(){
    var raw=this.value.replace(/\D/g,'');
    this.value=raw.match(/.{1,2}/g)?raw.match(/.{1,2}/g).join(' '):'';
    checkReady();
  });

  // Try to restore saved ticket
  var savedCode = localStorage.getItem('pn_ticket_code');
  var savedToken = localStorage.getItem('pn_ticket_token');
  if (savedCode && savedToken) {
    checkSavedTicket(savedCode, savedToken);
  }
});

async function submitPayment(){
  if (isSubmitting) return;
  isSubmitting = true;
  var btn = document.getElementById('btn-pay'); if (btn) btn.disabled = true;
  showScreen('screen-processing');
  document.getElementById('proc-title').textContent='Envoi de ta demande…';
  document.getElementById('proc-sub').textContent='Téléversement de la capture';
  try{
    var sb = window.LovableCloud;
    if (!sb) throw new Error('Backend indisponible');

    // 1) Upload proof to private bucket
    var ext = (proofFile.name.split('.').pop()||'jpg').toLowerCase();
    var path = 'proofs/' + Date.now() + '-' + Math.random().toString(36).slice(2,8) + '.' + ext;
    var up = await sb.storage.from('deposit-proofs').upload(path, proofFile, {contentType: proofFile.type, upsert:false});
    if (up.error) throw new Error('Upload échoué : '+up.error.message);
    lastUploadedPath = path;

    // 2) Request ticket
    var phoneDigits = (document.getElementById('phone-input').value||'').replace(/\D/g,'');
    var txref = 'NA';
    document.getElementById('proc-sub').textContent='Enregistrement de ta demande';
    var amount = (window.CONFIG && window.CONFIG.PAYMENT && window.CONFIG.PAYMENT.amount) || 5000;
    var rpc = await sb.rpc('request_ticket', {
      _provider: selectedPay, _phone: phoneDigits, _amount: amount,
      _transaction_ref: txref, _deposit_proof_url: path,
    });
    if (rpc.error){
      // Cleanup orphan upload to avoid bucket bloat
      try { await sb.storage.from('deposit-proofs').remove([path]); } catch(_){}
      lastUploadedPath = null;
      var msg = rpc.error.message || 'Erreur serveur';
      if (/rate_limit/i.test(msg)) msg = 'Trop de demandes pour ce numéro. Réessaie dans 10 minutes.';
      else if (/sold out/i.test(msg)) msg = 'Désolé, tous les billets sont vendus.';
      throw new Error(msg);
    }
    var row = rpc.data;
    currentTicketCode = row.code;

    // Save to localStorage for restore functionality
    localStorage.setItem('pn_ticket_code', row.code);
    localStorage.setItem('pn_ticket_token', row.client_token);

    // 3) Show waiting screen + subscribe to status changes
    document.getElementById('wait-code').textContent = row.code;
    document.getElementById('wait-ref').textContent = phoneDigits;
    showScreen('screen-waiting');
    subscribeToTicket(row.code);

    // Failsafe : poll every 5s in case realtime fails (single interval, cleared on terminal state)
    if (pollIntervalId) clearInterval(pollIntervalId);
    pollIntervalId = setInterval(function(){ pollTicket(row.code); }, 5000);

  }catch(e){
    console.error(e);
    document.getElementById('proc-title').textContent='Erreur';
    document.getElementById('proc-sub').textContent = e.message || 'Une erreur est survenue';
    setTimeout(function(){ showScreen('screen-form'); }, 3500);
  } finally {
    isSubmitting = false;
    if (btn) checkReady();
  }
}

function subscribeToTicket(code){
  // Anonymous clients cannot subscribe to tickets (RLS-restricted to admins).
  // Status updates are delivered exclusively via the polling loop below.
}

async function pollTicket(code){
  var sb = window.LovableCloud;
  var token = localStorage.getItem('pn_ticket_token');
  var { data, error } = await sb.rpc('get_ticket_public', { _code: code, _client_token: token });
  if (error) { console.warn('pollTicket', error); return; }
  var row = Array.isArray(data) ? data[0] : data;
  if (row) handleTicketUpdate(row);
}

async function checkSavedTicket(code, token) {
  try {
    var sb = window.LovableCloud;
    if (!sb) {
      setTimeout(function() { checkSavedTicket(code, token); }, 500);
      return;
    }
    var { data, error } = await sb.rpc('get_ticket_public', { _code: code, _client_token: token });
    if (error) return;
    var row = Array.isArray(data) ? data[0] : data;
    if (row) {
      if (row.status === 'pending_validation') {
        currentTicketCode = code;
        document.getElementById('wait-code').textContent = code;
        document.getElementById('wait-ref').textContent = '(Restauré)';
        showScreen('screen-waiting');
        if (pollIntervalId) clearInterval(pollIntervalId);
        pollIntervalId = setInterval(function(){ pollTicket(code); }, 5000);
      } else if (row.status === 'issued' || row.status === 'scanned') {
        currentTicketCode = code;
        document.getElementById('tkt-num').textContent = row.code;
        document.getElementById('tkt-pay').textContent = 'Confirmé';
        document.getElementById('tkt-phone').textContent = 'Billet restauré';
        document.getElementById('tkt-date').textContent = new Date(row.issued_at||Date.now())
          .toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
        var qr=document.getElementById('ticket-qr-display'); qr.innerHTML='';
        QRGen.draw(qr, row.qr_code || row.code, 160);
        showScreen('screen-ticket');
      } else if (row.status === 'pending') {
        localStorage.removeItem('pn_ticket_code');
        localStorage.removeItem('pn_ticket_token');
      }
    }
  } catch(e) {
    console.error('Failed to restore ticket state', e);
  }
}

function handleTicketUpdate(row){
  if (!row) return;
  if (row.status === 'issued') {
    if (pollIntervalId){ clearInterval(pollIntervalId); pollIntervalId=null; }
    var phoneLocal = (document.getElementById('phone-input')?.value || '').replace(/\D/g,'');
    document.getElementById('tkt-num').textContent = row.code;
    document.getElementById('tkt-pay').textContent = selectedName || '';
    document.getElementById('tkt-phone').textContent = '+225 ' + phoneLocal;
    document.getElementById('tkt-date').textContent = new Date(row.issued_at||Date.now())
      .toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
    var qr=document.getElementById('ticket-qr-display'); qr.innerHTML='';
    QRGen.draw(qr, row.qr_code || row.code, 160);
    showScreen('screen-ticket');
    if (waitChannel){ window.LovableCloud.removeChannel(waitChannel); waitChannel=null; }
  } else if (row.status === 'pending') {
    // Rejected or auto-expired -> back to pool
    if (pollIntervalId){ clearInterval(pollIntervalId); pollIntervalId=null; }
    var reason = row.rejection_reason || '';
    var isExpired = /Expir/i.test(reason);
    document.getElementById('wait-status').textContent = isExpired
      ? '⏱ Demande expirée (>30 min sans validation)'
      : '❌ Paiement rejeté par l\'admin';
    document.getElementById('wait-status').style.color = 'var(--red)';
    if (reason) {
      document.getElementById('wait-ref').textContent = 'Motif: ' + reason;
    }
    localStorage.removeItem('pn_ticket_code');
    localStorage.removeItem('pn_ticket_token');
  }
}