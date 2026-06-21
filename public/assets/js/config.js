/**
 * CONFIG.JS - Configuration publique (Lovable Cloud)
 */

const API_BASE = ''; // plus utilisé (les appels passent par le SDK Supabase)

const SUPABASE_CONFIG = {
  url: 'https://sjewwimnxnuvvehlafqf.supabase.co',
  publishableKey:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNqZXd3aW1ueG51dnZlaGxhZnFmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2NDA0NDQsImV4cCI6MjA5NzIxNjQ0NH0._HMx3dsEVomrHZtAB0_-tYy-tzdZbo3Kyr-ssT6CgNg',
};

// Configuration d'événement (valeurs publiques)
const EVENT_CONFIG = {
  eventName: 'FÊTE PÔLE NORD ACTE 2 · JACQUEVILLE',
  eventPrefix: 'PNACT2',
  eventPrice: 5000,
  eventCurrency: 'FCFA',
  totalTickets: 200,
};

// Configuration de paiement (valeurs publiques)
const PAYMENT_CONFIG = {
  providers: {
    wave: { name: 'Wave', country: 'CI', emoji: '🌊' },
    orange: { name: 'Orange Money', country: 'CI', emoji: '🟠' },
    mtn: { name: 'MTN MoMo', country: 'CI', emoji: '🟡' },
    moov: { name: 'Moov Money', country: 'CI', emoji: '🟢' },
  },
  amount: 5000,
  currency: 'FCFA',
};

// Configuration des données sensibles - À CHARGER depuis le backend
// NE JAMAIS hardcoder les données personnelles
// Compat : ancien code admin appelle CONFIG.loadSensitive() — on garde un no-op.
let SENSITIVE_CONFIG = { adminEmail: null, adminPhone: null, adminWhatsappDisplay: null };
async function loadSensitiveConfig() { return true; }

window.CONFIG = {
  API_BASE: API_BASE,
  SUPABASE: SUPABASE_CONFIG,
  EVENT: EVENT_CONFIG,
  PAYMENT: PAYMENT_CONFIG,
  SENSITIVE: SENSITIVE_CONFIG,
  loadSensitive: loadSensitiveConfig,
};
