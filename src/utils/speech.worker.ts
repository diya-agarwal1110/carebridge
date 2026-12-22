import * as ort from 'onnxruntime-web/wasm';
import {initialize, setVoice, getPhonemes} from 'espeak-phonemizer';

const base = self.location.origin + '/speech/';
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = {mjs: base + 'ort-wasm-simd-threaded.mjs', wasm: base + 'ort-wasm-simd-threaded.wasm'};
const ready = Promise.all([
  ort.InferenceSession.create(base + 'model_quantized.onnx', {executionProviders:['wasm']}),
  fetch(base + 'hf_alpha.bin').then(r => r.arrayBuffer()).then(b => new Float32Array(b)),
  fetch(base + 'tokenizer.json').then(r => r.json()),
  initialize({wasm:base+'espeak-ng.wasm', manifest:base+'manifest.json', data:base+'data.data'})
]);

async function render(text: string, speed: number, lang: string) {
  const [model, styles, tokenizer] = await ready;
  const vocab = tokenizer.model.vocab;
  const normalized = text.replace(/(\d+):00\s*(AM|PM)/gi, '$1 $2')
    .replace(/\bmg\b/gi, 'milligrams').replace(/\bmcg\b/gi, 'micrograms')
    .replace(/\b(AM|PM)\b/g, m => m.split('').join(' '));
  for (const sentence of normalized.split(/(?<=[।!?])|\.(?=\s|$)|\n/)) {
    if (!sentence.trim()) continue;
    let ipa = '';
    for (const part of sentence.match(/[\u0900-\u097f\s]+|[^\u0900-\u097f]+/g) || []) {
      if (!part.trim()) continue;
      const hindi = /[\u0900-\u097f]/.test(part) || (lang === 'hi' && !/[a-z]/i.test(part));
      await setVoice(hindi ? 'hi' : 'en-us');
      ipa += ' ' + getPhonemes(part).map(p => p.phonemes + p.terminator).join(' ');
    }
    const phones = ipa.trim().replace(/tʃ/g,'ʧ').replace(/dʒ/g,'ʤ').replace(/eɪ/g,'A')
      .replace(/aɪ/g,'I').replace(/oʊ/g,'O').replace(/aʊ/g,'W').replace(/ɔɪ/g,'Y');
    const ids = Array.from(phones + '.', c => vocab[c]).filter(Number.isInteger);
    if (ids.length < 2) continue;
    if (ids.length > 510) throw Error('Sentence too long');
    const offset = (ids.length - 1) * 256;
    const out = await model.run({
      input_ids: new ort.Tensor('int64', BigInt64Array.from([0,...ids,0], BigInt), [1,ids.length+2]),
      style: new ort.Tensor('float32',styles.slice(offset,offset+256),[1,256]),
      speed: new ort.Tensor('float32',Float32Array.of(speed),[1])
    });
    self.postMessage({samples: Object.values(out)[0].data});
  }
  self.postMessage({done:true});
}
self.onmessage = ({data}) => render(data.text,data.speed,data.lang).catch(error => {
  console.error(error);
  self.postMessage({error:true});
});
