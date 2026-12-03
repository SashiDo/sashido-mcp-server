import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { collect } from "../src/tools/code/fromPath.js";

describe("the files a path on disk stands for", () => {
  const root = mkdtempSync(join(tmpdir(), "from-path-"));
  mkdirSync(join(root, "dist", "assets"), { recursive: true });
  mkdirSync(join(root, "dist", "node_modules", "x"), { recursive: true });
  mkdirSync(join(root, "dist", ".git"), { recursive: true });
  writeFileSync(join(root, "dist", "index.html"), "<h1>Hi</h1>");
  writeFileSync(join(root, "dist", "assets", "app.js"), "console.info(1)");
  writeFileSync(join(root, "dist", "assets", "logo.png"), Buffer.from([0, 1, 2]));
  writeFileSync(join(root, "dist", ".env"), "KEY=1");
  writeFileSync(join(root, "dist", "node_modules", "x", "index.js"), "");
  writeFileSync(join(root, "dist", ".git", "HEAD"), "");

  it("puts a folder's content under the place given, without hidden files, node_modules and .git", () => {
    const files = collect(join(root, "dist"), "public");
    expect(files.map((f) => f.to)).toEqual(["public/assets/app.js", "public/assets/logo.png", "public/index.html"]);
    expect(collect(join(root, "dist"), "public/")[2]!.to).toBe("public/index.html");
  });

  it("names a single file, or keeps its name in a folder", () => {
    const page = join(root, "dist", "index.html");
    expect(collect(page, "public/home.html")).toEqual([{ from: page, to: "public/home.html" }]);
    expect(collect(page, "public/")).toEqual([{ from: page, to: "public/index.html" }]);
  });
});
