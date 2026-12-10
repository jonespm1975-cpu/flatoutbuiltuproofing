// Isolated Supabase configuration for marketplace-test-integration.
// This file is intentionally separate from auth.js and the live site's Supabase project.
// Never put a Supabase secret/service-role key in browser code.
export const marketplaceTestConfig = Object.freeze({
  supabaseUrl: "https://fmnmnpolngtchtdtexrl.supabase.co",
  supabasePublishableKey: "sb_publishable_fMTtbrt3iLjbC-PNj6HxRg_okFhz_0a",
});
