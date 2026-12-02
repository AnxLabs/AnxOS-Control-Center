// Which public-access service belongs to which provider (Build 219-B).
//
// Before Build 219 the Sharing page showed the first service of the snapshot
// (always Playit's) whatever provider was selected, so a Playit address
// appeared under "AnxHost Relay". A service is shown for a provider only when
// its providerId says so, and the Playit-only fallbacks (the last Playit
// snapshot, the configured Playit address) apply only to Playit.
//
// Side-effect free; app.js and Node smokes load the same file.
(function initializePublicAccessAttribution(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.AnxPublicAccessAttribution = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createPublicAccessAttributionApi() {
  "use strict";

  function serviceProviderId(service) {
    if (!service || typeof service !== "object") return null;
    return String(service.providerId || service.provider || "").trim() || null;
  }

  function serviceBelongsToProvider(service, providerId) {
    return Boolean(providerId) && serviceProviderId(service) === providerId;
  }

  // The provider's own services; with no provider selected, every service.
  function servicesForProvider(services, providerId) {
    const list = Array.isArray(services) ? services.filter((service) => service && typeof service === "object") : [];
    return providerId ? list.filter((service) => serviceBelongsToProvider(service, providerId)) : list;
  }

  // The selected service when it belongs to the provider, else that
  // provider's first service, else null. Never another provider's service.
  function selectProviderService(services, providerId, selectedServiceId = null) {
    const own = servicesForProvider(services, providerId);
    return own.find((service) => selectedServiceId && service.id === selectedServiceId) || own[0] || null;
  }

  // Only Playit may fall back to the last Playit snapshot or the configured
  // Playit address when its service record has no address.
  function allowsPlayitFallback(providerId) {
    return providerId === "playit";
  }

  // The address to show for a provider and its service; never borrowed from
  // another provider.
  function providerPublicAddress(provider, service, { playitFallback = "" } = {}) {
    const providerId = provider?.id || provider?.providerId || null;
    const own = service && (!providerId || serviceBelongsToProvider(service, providerId)) ? service : null;
    const address = own?.publicAddress || own?.privateAddress || provider?.publicAddress || provider?.DNSName || provider?.tailnetAddress || "";
    if (address) return address;
    return allowsPlayitFallback(providerId) ? String(playitFallback || "") : "";
  }

  return Object.freeze({
    serviceProviderId,
    serviceBelongsToProvider,
    servicesForProvider,
    selectProviderService,
    allowsPlayitFallback,
    providerPublicAddress,
  });
});
