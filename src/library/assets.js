/**
 * assets.js - external model loading with a per-page cache.
 *
 * loadGLB(url) loads a .glb/.gltf once; later calls share the same promise.
 * cloneGLB(url) returns an independent scene graph that shares geometries and
 * materials with the cached original (cheap to instance many times).
 *
 * Third-party models go under assets/<category>/ with their source and licence
 * recorded in assets/CREDITS.md.
 */
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const cache = new Map();
let loader = null;

export function loadGLB(url) {
  if (!cache.has(url)) {
    loader ??= new GLTFLoader();
    const promise = loader.loadAsync(url);
    promise.catch(() => cache.delete(url)); // allow a retry after a failure
    cache.set(url, promise);
  }
  return cache.get(url);
}

export async function cloneGLB(url, { shadows = true } = {}) {
  const gltf = await loadGLB(url);
  const root = gltf.scene.clone(true);
  if (shadows) {
    root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }
  return root;
}

/** Preload several models in parallel (e.g. everything an episode needs). */
export function preloadGLBs(urls) {
  return Promise.all([...new Set(urls)].map((u) => loadGLB(u)));
}
