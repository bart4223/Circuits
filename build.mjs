import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";

async function bundle(entry, define = {}) {
  const result = await build({ entryPoints: [entry], bundle: true, format: "iife", target: "es2022", write: false, define });
  return result.outputFiles[0].text;
}

const worker = await bundle("src/worker/worker.ts");
const app = await bundle("src/ui/main.ts", { WORKER_SOURCE: JSON.stringify(worker) });
const page = await readFile("src/ui/page.html", "utf8");

await mkdir("dist", { recursive: true });
await writeFile("dist/Circuits.html", page.replace("/*APP*/", () => app.replaceAll("</script", "<\\/script")));
