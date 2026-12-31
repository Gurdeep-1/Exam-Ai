// Loaded only on camera-enabled routes. BlazeFace needs the graph converter
// and browser kernels, but no training layers or dataset loaders.
import { ready } from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import '@tensorflow/tfjs-backend-webgl';
import { load } from '@tensorflow-models/blazeface';

export async function loadFaceModel() {
  await ready();
  return load();
}
