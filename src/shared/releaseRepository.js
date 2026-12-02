"use strict";

// The public Releases repository, by both names (Build 219, stage 1 of
// docs/anxhost/RELEASES_REPOSITORY_RENAME_PLAN.md).
//
// Builds up to 218 and their Agents know only the legacy name, and releases
// keep being published there until the owner renames the repository
// (stage 2). Build 219 tries the new name first and falls back to the legacy
// name only when the new name answers 404 or doesn't answer at all. Any
// other answer (401, 403, 5xx, a body that fails validation) is that
// repository's answer and is never retried under the other name; integrity
// and signature checks run on the downloaded file whatever name served it.
//
// Never create a repository under the legacy name: GitHub would stop
// redirecting it, and every install older than Build 219 would stop updating.

const RELEASE_REPOSITORY_OWNER = "AnxLabs";
const PRIMARY_RELEASE_REPOSITORY = "AnxLabs/AnxHost-Control-Center-Releases";
const LEGACY_RELEASE_REPOSITORY = "AnxLabs/AnxOS-Control-Center-Releases";
const OFFICIAL_RELEASE_REPOSITORIES = Object.freeze([PRIMARY_RELEASE_REPOSITORY, LEGACY_RELEASE_REPOSITORY]);

// Errors raised before any HTTP answer arrived.
const UNREACHABLE_CODES = new Set([
  "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH", "ECONNABORTED",
  "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET", "UND_ERR_HEADERS_TIMEOUT",
]);

function statusOf(error) {
  const value = Number(error?.statusCode ?? error?.status ?? error?.response?.status);
  return Number.isInteger(value) && value > 0 ? value : null;
}

function isRepositoryFallbackError(error) {
  const status = statusOf(error);
  if (status !== null) return status === 404;
  const code = String(error?.code || error?.cause?.code || "");
  if (UNREACHABLE_CODES.has(code)) return true;
  // fetch() reports a failed connection as a TypeError without a status.
  return error?.name === "TypeError" && /fetch failed/i.test(String(error?.message || ""));
}

function normalizeRepository(value) {
  const repository = String(value || "").trim();
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) ? repository : "";
}

// An explicit override (tests, a mirror) is the only repository tried.
function releaseRepositories(override = "") {
  const single = normalizeRepository(override);
  return single ? [single] : [...OFFICIAL_RELEASE_REPOSITORIES];
}

// Runs attempt(repository) for each repository in order and returns the
// first answer, with the repository that gave it. Moves on only for a 404 or
// an unreachable repository; the last repository's error is thrown as is.
async function withRepositoryFallback(repositories, attempt, { onFallback = null } = {}) {
  const list = Array.isArray(repositories) && repositories.length ? repositories : [...OFFICIAL_RELEASE_REPOSITORIES];
  let lastError = null;
  for (let index = 0; index < list.length; index += 1) {
    const repository = list[index];
    try {
      return { repository, value: await attempt(repository) };
    } catch (error) {
      lastError = error;
      const next = list[index + 1];
      if (!next || !isRepositoryFallbackError(error)) throw error;
      onFallback?.({ from: repository, to: next, status: statusOf(error), code: error?.code || null });
    }
  }
  throw lastError;
}

function releaseDownloadBase(repository) {
  return `https://github.com/${repository}/releases/download`;
}

function isOfficialReleaseRepository(repository) {
  const value = normalizeRepository(repository).toLowerCase();
  return OFFICIAL_RELEASE_REPOSITORIES.some((entry) => entry.toLowerCase() === value);
}

module.exports = {
  LEGACY_RELEASE_REPOSITORY,
  OFFICIAL_RELEASE_REPOSITORIES,
  PRIMARY_RELEASE_REPOSITORY,
  RELEASE_REPOSITORY_OWNER,
  isOfficialReleaseRepository,
  isRepositoryFallbackError,
  normalizeRepository,
  releaseDownloadBase,
  releaseRepositories,
  withRepositoryFallback,
};
