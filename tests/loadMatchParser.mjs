import {
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
  mkdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

// Compile the pure parser into a disposable directory; no browser/WXT globals.
export async function loadMatchParser() {
  const directory = await mkdtemp(join(tmpdir(), "vlrext-parser-test-"));
  const destination = join(directory, "matchSheet");
  await mkdir(destination);
  const compile = async (input, output) => {
    const source = await readFile(new URL(input, import.meta.url), "utf8");
    const result = ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ES2022,
      },
    });
    await writeFile(output, result.outputText);
  };
  for (const file of await readdir(
    new URL("../utils/matchSheet/", import.meta.url),
  )) {
    if (file.endsWith(".ts"))
      await compile(
        `../utils/matchSheet/${file}`,
        join(destination, file.replace(/\.ts$/, ".js")),
      );
  }
  await compile(
    "../utils/barracksMapVeto.ts",
    join(directory, "barracksMapVeto.js"),
  );
  const companionDirectory = join(directory, "companion");
  await mkdir(companionDirectory);
  for (const file of ["types", "client", "matches", "service"])
    await compile(
      `../utils/companion/${file}.ts`,
      join(companionDirectory, `${file}.js`),
    );
  return {
    parser: await import(pathToFileURL(join(destination, "index.js")).href),
    barracks: await import(
      pathToFileURL(join(directory, "barracksMapVeto.js")).href
    ),
    companion: Object.assign(
      {},
      ...(await Promise.all(
        ["types", "client", "matches", "service"].map(
          (file) =>
            import(pathToFileURL(join(companionDirectory, `${file}.js`)).href),
        ),
      )),
    ),
    cleanup: () => rm(directory, { recursive: true, force: true }),
  };
}
