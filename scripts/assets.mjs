// Legt Modell und WASM lokal ab, damit die App ohne fremde Downloads startet.
import { cp, mkdir, stat, writeFile } from 'node:fs/promises'
const wasm = 'node_modules/@mediapipe/tasks-vision/wasm'
await mkdir('public/wasm', { recursive: true }); await mkdir('public/models', { recursive: true })
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) await cp(`${wasm}/${f}`, `public/wasm/${f}`)
for (const m of ['lite', 'full']) {
  const out = `public/models/pose_${m}.task`
  if (await stat(out).then((s) => s.size > 1e6, () => false)) continue
  const r = await fetch(`https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${m}/float16/1/pose_landmarker_${m}.task`)
  if (!r.ok) throw new Error(`Modell ${m}: HTTP ${r.status}`)
  await writeFile(out, Buffer.from(await r.arrayBuffer()))
}
