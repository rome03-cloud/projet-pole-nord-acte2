/**
 * ADMIN AUTH - Lovable Cloud (Supabase)
 * Conserve les mêmes ID DOM que la version Firebase pour ne rien casser visuellement.
 */
(function () {
  const sb = window.LovableCloud;
  if (!sb) { console.error('❌ Backend non initialisé'); return; }

  const $login = document.getElementById('admin-login-input');
  const $pwd = document.getElementById('admin-password-input');
  const $btn = document.getElementById('admin-login-btn');
  const $err = document.getElementById('admin-login-error');
  const $signOut = document.getElementById('sign-out-btn');
  const $loginScreen = document.getElementById('login-screen');
  const $main = document.getElementById('main-layout');

  const ADMIN_DOMAIN = 'polenord.local';
  // Translate phone or email-shaped input into a valid email Supabase accepts.
  function normalizeLogin(raw) {
    var v = (raw||'').trim();
    if (!v) return '';
    if (v.indexOf('@') !== -1) return v.toLowerCase();
    var digits = v.replace(/\D/g,'');
    return digits + '@' + ADMIN_DOMAIN;
  }

  function showError(msg) {
    if (!$err) return;
    $err.textContent = msg || 'Identifiants invalides. Vérifiez et réessayez.';
    $err.classList.add('show');
  }
  function clearError() { if ($err) $err.classList.remove('show'); }

  async function showAdmin() {
    window.IS_ADMIN_AUTHENTICATED = true;
    $loginScreen.classList.remove('active');
    $main.classList.remove('hidden');
    if ($signOut) $signOut.style.display = 'inline-flex';
    if (window.FirebaseDB) {
      const ok = await window.FirebaseDB.init();
      if (ok && typeof window.initAdminDashboard === 'function') {
        window.initAdminDashboard();
      }
    }
  }
  function showLogin() {
    window.IS_ADMIN_AUTHENTICATED = false;
    $loginScreen.classList.add('active');
    $main.classList.add('hidden');
    if ($signOut) $signOut.style.display = 'none';
    clearError();
  }

  async function ensureAdminRole() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return false;
    const { data: roles } = await sb.from('user_roles').select('role').eq('user_id', user.id);
    return !!(roles && roles.some(r => r.role === 'admin'));
  }

  async function login() {
    clearError();
    $btn.disabled = true;
    try {
      const email = normalizeLogin($login.value);
      const password = $pwd.value || '';
      if (!email || !password) { showError('Numéro et mot de passe requis.'); return; }
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      const ok = await ensureAdminRole();
      if (!ok) { await sb.auth.signOut(); showError("Ce compte n'a pas les droits administrateur."); return; }
      await showAdmin();
    } catch (e) {
      console.error(e);
      showError('Identifiants invalides. Vérifie ton numéro et ton mot de passe.');
    } finally { $btn.disabled = false; }
  }

  $btn?.addEventListener('click', login);
  $signOut?.addEventListener('click', async () => { await sb.auth.signOut(); });

  sb.auth.onAuthStateChange(async (event, session) => {
    if (session?.user) {
      const ok = await ensureAdminRole();
      if (ok) showAdmin(); else { showError("Ce compte n'a pas les droits administrateur."); await sb.auth.signOut(); }
    } else {
      showLogin();
    }
  });

  // État initial
  sb.auth.getSession().then(async ({ data }) => {
    if (data.session?.user) {
      const ok = await ensureAdminRole();
      if (ok) showAdmin(); else { await sb.auth.signOut(); showLogin(); }
    } else {
      showLogin();
    }
  });
})();