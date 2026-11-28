// Build 218-A (ISTU): the "what happens" block of a confirmation. Every
// consequential action states, in the same order and words, what it does,
// which computer it affects, what permission it needs, whether servers stop,
// whether data is kept, how long it takes and what happens if it fails.
// Adapted from Sona's ISTU milestone 3 ("sensitive actions say what they
// do"); AnxHost keeps every confirmation, it only makes them readable.
// Side-effect free; Node smokes load the same file.
(function initializeIstuImpact(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.AnxIstuImpact = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createIstuImpactApi() {
  "use strict";

  // Fixed order and labels, so every confirmation reads the same way.
  const FIELDS = Object.freeze([
    ["what", "What happens"],
    ["computer", "Computer"],
    ["permission", "Permission"],
    ["servers", "Servers"],
    ["data", "Your data"],
    ["duration", "How long"],
    ["ifFails", "If it fails"],
  ]);
  const MAX_LENGTH = 400;

  function clean(value) {
    if (value === null || value === undefined) return "";
    const text = String(value).replace(/\s+/g, " ").trim();
    return text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH - 1)}…` : text;
  }

  // impact: { what, computer, permission, servers, data, duration, ifFails }
  // Returns [[label, value], ...] for the existing confirmation details list.
  // Unknown keys are ignored; empty values are left out rather than guessed.
  function buildImpactRows(impact) {
    if (!impact || typeof impact !== "object") return [];
    return FIELDS
      .map(([key, label]) => [label, clean(impact[key])])
      .filter(([, value]) => value);
  }

  // A computer's name for the "Computer" row: "This PC" for the local host.
  function describeComputer(name, { local = false } = {}) {
    if (local) return "This PC";
    const text = clean(name);
    return text || "The selected computer";
  }

  return Object.freeze({ FIELDS, buildImpactRows, describeComputer });
});
