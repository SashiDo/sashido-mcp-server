import { DraftFile, RepositoryFile } from "../../client/code.js";
import { SashidoClient } from "../../client/sashido.js";

/**
 * A file as the next change should start from: the draft's copy when the
 * draft holds the file, otherwise the copy of the app's repository.
 */
export type FoundFile =
  | { from: "draft"; file: DraftFile }
  | { from: "repository"; file: RepositoryFile }
  /** unknown: the app's container could not say what the repository has */
  | { from: "nowhere"; unknown: boolean };

export async function findFile(client: SashidoClient, app: string, path: string): Promise<FoundFile> {
  const inDraft = await client.readCodeFile(app, path);
  if (inDraft) {
    return { from: "draft", file: inDraft };
  }
  const inRepository = await client.readRepositoryFile(app, path);
  if (!inRepository) {
    return { from: "nowhere", unknown: true };
  }
  return inRepository.found ? { from: "repository", file: inRepository } : { from: "nowhere", unknown: false };
}

const PACKAGE_NAME = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;

/** A package.json with one dependency added or changed and nothing else touched */
export function withPackage(
  current: string | null,
  change: { name: string; version: string; dev?: boolean },
): { content: string; before: string | null } {
  if (!PACKAGE_NAME.test(change.name) || change.name.length > 214) {
    throw new Error(`"${change.name}" is not a package name.`);
  }
  const version = change.version.trim();
  if (!version || version === "latest" || version === "*" || /\s/.test(version)) {
    throw new Error("Give a version or a range, e.g. 3.23.8 or ^3.23.8: \"latest\" makes every install different.");
  }
  let manifest: Record<string, unknown>;
  try {
    manifest = current === null ? { name: "app", version: "1.0.0" } : JSON.parse(current);
  } catch {
    throw new Error("The app's package.json is not valid JSON: read it with read_code_file and fix it with write_code_file first.");
  }
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    throw new Error("The app's package.json is not an object: fix it with write_code_file first.");
  }
  const section = change.dev ? "devDependencies" : "dependencies";
  const other = change.dev ? "dependencies" : "devDependencies";
  const dependencies = { ...((manifest[section] as Record<string, string>) || {}) };
  const before = dependencies[change.name] ?? null;
  dependencies[change.name] = version;
  manifest[section] = dependencies;
  // a package is in one of the two lists
  const others = manifest[other] as Record<string, string> | undefined;
  if (others && change.name in others) {
    const rest = { ...others };
    delete rest[change.name];
    manifest[other] = rest;
  }
  return { content: JSON.stringify(manifest, null, 2) + "\n", before };
}
