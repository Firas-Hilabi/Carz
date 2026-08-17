import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ANIMATION_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../src/animations');

const problems = [];
const note = (file, message) => problems.push(`${file}: ${message}`);

function checkAnimatedProperty(file, path, property) {
  if (!property || typeof property !== 'object') {
    note(file, `${path} is missing`);
    return;
  }

  if (property.a !== 1) return;

  if (!Array.isArray(property.k)) {
    note(file, `${path} is marked animated but its keyframes are not an array`);
    return;
  }
  if (property.k.length < 2) {
    note(file, `${path} is animated with fewer than two keyframes`);
    return;
  }

  let previousTime = -Infinity;
  for (const [index, keyframe] of property.k.entries()) {
    if (typeof keyframe.t !== 'number') {
      note(file, `${path}[${index}] has no numeric time`);
      continue;
    }
    if (keyframe.t <= previousTime) {
      note(file, `${path}[${index}] time ${keyframe.t} does not advance past ${previousTime}`);
    }
    previousTime = keyframe.t;

    if (!Array.isArray(keyframe.s)) {
      note(file, `${path}[${index}] has no value array`);
    }
  }
}

function checkShapes(file, layerName, shapes) {
  if (!Array.isArray(shapes)) {
    note(file, `layer "${layerName}" has no shapes array`);
    return;
  }

  for (const shape of shapes) {
    if (shape.ty !== 'gr') continue;
    if (!Array.isArray(shape.it)) {
      note(file, `group "${shape.nm}" in "${layerName}" has no items`);
      continue;
    }

    const last = shape.it[shape.it.length - 1];
    if (!last || last.ty !== 'tr') {
      note(file, `group "${shape.nm}" in "${layerName}" does not end with a transform`);
    }

    const hasGeometry = shape.it.some((item) => ['el', 'rc', 'sh'].includes(item.ty));
    const hasPaint = shape.it.some((item) => ['fl', 'st', 'gf'].includes(item.ty));
    if (!hasGeometry) note(file, `group "${shape.nm}" in "${layerName}" draws no geometry`);
    if (!hasPaint) note(file, `group "${shape.nm}" in "${layerName}" has no fill or stroke`);

    for (const item of shape.it) {
      if (item.ty === 'tm') {
        checkAnimatedProperty(file, `${layerName}/${shape.nm}/trim.e`, item.e);
      }
      if (item.ty === 'sh') {
        const vertices = item.ks?.k?.v;
        if (!Array.isArray(vertices) || vertices.length < 2) {
          note(file, `path in "${layerName}" has fewer than two vertices`);
        } else if (
          !Array.isArray(item.ks.k.i) ||
          item.ks.k.i.length !== vertices.length ||
          item.ks.k.o.length !== vertices.length
        ) {
          note(file, `path in "${layerName}" has tangent arrays that do not match its vertices`);
        }
      }
    }
  }
}

const files = (await readdir(ANIMATION_DIR)).filter((f) => f.endsWith('.json'));
if (files.length === 0) {
  console.error('No animations found in', ANIMATION_DIR);
  process.exit(1);
}

for (const file of files) {
  let animation;
  try {
    animation = JSON.parse(await readFile(join(ANIMATION_DIR, file), 'utf8'));
  } catch (error) {
    note(file, `is not valid JSON: ${error.message}`);
    continue;
  }

  for (const key of ['v', 'fr', 'ip', 'op', 'w', 'h', 'layers']) {
    if (animation[key] === undefined) note(file, `missing top-level "${key}"`);
  }
  if (!Array.isArray(animation.layers) || animation.layers.length === 0) {
    note(file, 'has no layers');
    continue;
  }
  if (animation.op <= animation.ip) note(file, 'composition ends before it starts');

  const seenIndexes = new Set();
  for (const layer of animation.layers) {
    const name = layer.nm ?? `ind ${layer.ind}`;

    if (seenIndexes.has(layer.ind)) note(file, `duplicate layer index ${layer.ind}`);
    seenIndexes.add(layer.ind);

    if (layer.ty !== 4) note(file, `layer "${name}" is not a shape layer`);
    if (layer.ip === undefined || layer.op === undefined) {
      note(file, `layer "${name}" has no in/out point`);
    } else if (layer.op <= layer.ip) {
      note(file, `layer "${name}" ends before it starts`);
    }

    const ks = layer.ks ?? {};
    for (const [property, path] of [
      [ks.o, 'opacity'],
      [ks.p, 'position'],
      [ks.a, 'anchor'],
      [ks.s, 'scale'],
      [ks.r, 'rotation'],
    ]) {
      checkAnimatedProperty(file, `${name}/${path}`, property);
    }

    checkShapes(file, name, layer.shapes);
  }
}

if (problems.length > 0) {
  console.error(`Found ${problems.length} problem(s):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(`All ${files.length} animation(s) are structurally valid: ${files.join(', ')}`);
