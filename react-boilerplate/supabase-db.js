/**
 * SUPABASE DATABASE - Backend Lovable Cloud pour Pôle Nord Acte 2
 * Conserve la même API publique que FirebaseDB pour ne pas casser admin.js / client.js
 */
(function () {
  const SB_URL = 'https://sjewwimnxnuvvehlafqf.supabase.co';
  const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNqZXd3aW1ueG51dnZlaGxhZnFmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2NDA0NDQsImV4cCI6MjA5NzIxNjQ0NH0._HMx3dsEVomrHZtAB0_-tYy-tzdZbo3Kyr-ssT6CgNg';

  if (typeof window.supabase === 'undefined' || !window.supabase.createClient) {
    console.error('❌ Supabase SDK non chargé (UMD).');
    return;
  }

  const client = window.supabase.createClient(SB_URL, SB_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storage: window.localStorage },
  });
  window.LovableCloud = client;

  // Adapte la ligne Postgres au format attendu par admin.js
  function toLegacy(row) {
    if (!row) return null;
    return {
      id: row.code,
      code: row.code,
      status: row.status,
      provider: row.provider || null,
      phone: row.phone || null,
      qrCode: row.qr_code || null,
      qrSignature: row.qr_signature || null,
      issuedAt: row.issued_at || null,
      scannedAt: row.scanned_at || null,
      requestedAt: row.requested_at || null,
      validatedAt: row.validated_at || null,
      rejectedAt: row.rejected_at || null,
      rejectionReason: row.rejection_reason || null,
      transactionRef: row.transaction_ref || null,
      depositProofPath: row.deposit_proof_url || null,
      createdAt: row.created_at || null,
      updatedAt: row.updated_at || null,
      clientToken: row.client_token || null,
    };
  }

  function toDbUpdates(updates) {
    const out = {};
    if ('status' in updates) out.status = updates.status;
    if ('provider' in updates) out.provider = updates.provider;
    if ('phone' in updates) out.phone = updates.phone;
    if ('qrCode' in updates) out.qr_code = updates.qrCode;
    if ('qrSignature' in updates) out.qr_signature = updates.qrSignature;
    if ('issuedAt' in updates) out.issued_at = updates.issuedAt;
    if ('scannedAt' in updates) out.scanned_at = updates.scannedAt;
    return out;
  }

  class CloudDB {
    constructor() {
      this.isInitialized = false;
      this.channel = null;
    }

    async init() {
      // Vérifie qu'on est bien connecté en tant qu'admin
      const { data: { user } } = await client.auth.getUser();
      if (!user) {
        console.warn('⚠️ Utilisateur non authentifié — la DB restera inaccessible.');
        return false;
      }
      this.isInitialized = true;
      return true;
    }

    async validateTicket(code) {
      const { data, error } = await client.rpc('validate_ticket', { _code: code });
      if (error) throw error;
      return toLegacy(data);
    }
    async rejectTicket(code, reason) {
      const { data, error } = await client.rpc('reject_ticket', { _code: code, _reason: reason || '' });
      if (error) throw error;
      return toLegacy(data);
    }
    async getProofSignedUrl(path) {
      if (!path) return null;
      const { data, error } = await client.storage.from('deposit-proofs').createSignedUrl(path, 3600);
      if (error) { console.error('signed url', error); return null; }
      return data.signedUrl;
    }

    async createTicket(ticketData) {
      // L'émission est gérée côté serveur pour les clients (RPC issue_ticket).
      // Cet endpoint sert au seed admin si jamais le seed SQL n'a pas tourné.
      const { data, error } = await client
        .from('tickets')
        .upsert({
          code: ticketData.code,
          status: ticketData.status || 'pending',
        }, { onConflict: 'code' })
        .select()
        .single();
      if (error) { console.error('❌ createTicket', error); return null; }
      return toLegacy(data);
    }

    async updateTicket(code, updates) {
      const { error } = await client
        .from('tickets')
        .update(toDbUpdates(updates))
        .eq('code', code);
      if (error) { console.error('❌ updateTicket', error); return false; }
      return true;
    }

    async getAllTickets() {
      const { data, error } = await client
        .from('tickets')
        .select('*')
        .order('code', { ascending: true });
      if (error) { console.error('❌ getAllTickets', error); return []; }
      return (data || []).map(toLegacy);
    }

    onTicketsChange(callback) {
      // Push initial + abonnement realtime
      this.getAllTickets().then(callback);
      if (this.channel) client.removeChannel(this.channel);
      this.channel = client
        .channel('tickets-changes')
        .on('postgres_changes',
          { event: '*', schema: 'public', table: 'tickets' },
          async () => { callback(await this.getAllTickets()); })
        .on('postgres_changes',
          { event: '*', schema: 'public', table: 'activity_logs' },
          () => { if (typeof window.refreshActivity === 'function') window.refreshActivity(); })
        .subscribe();
      return () => {
        if (this.channel) client.removeChannel(this.channel);
        this.channel = null;
      };
    }

    async logActivity(type, message) {
      const { data: { user } } = await client.auth.getUser();
      const { error } = await client.from('activity_logs').insert({
        type, message, user_email: user?.email || null,
      });
      if (error) { console.error('❌ logActivity', error); return false; }
      return true;
    }

    async getActivity(limit = 50) {
      const { data, error } = await client
        .from('activity_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) { console.error('❌ getActivity', error); return []; }
      return data || [];
    }

    async getStats() {
      const tickets = await this.getAllTickets();
      return {
        total: tickets.length,
        pending: tickets.filter(t => t.status === 'pending').length,
        pendingValidation: tickets.filter(t => t.status === 'pending_validation').length,
        issued: tickets.filter(t => t.status === 'issued').length,
        scanned: tickets.filter(t => t.status === 'scanned').length,
        revenue: tickets.filter(t => t.status === 'issued' || t.status === 'scanned').length * 5000,
      };
    }

    cleanup() {
      if (this.channel) { client.removeChannel(this.channel); this.channel = null; }
    }
  }

  window.FirebaseDB = new CloudDB(); // alias pour compatibilité admin.js
  window.CloudDB = window.FirebaseDB;
})();