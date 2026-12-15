const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {environment, root} = require('./helpers/dom.cjs');

test('mixer polls a focused slider without erasing uncommitted volume changes', async t => {
  const env = environment({html:fs.readFileSync(path.join(root,'mixer.html'),'utf8')});
  t.after(env.close);
  const {w,flush} = env;
  let sourceVolume = 0.2;
  const writes = [];
  let writeGate;
  w.chrome.runtime.onMessage = {addListener(){}};
  w.chrome.runtime.sendMessage = async ({action,value}) => {
    if (action === 'volume') {
      writes.push(value);
      if (writeGate) await writeGate;
      sourceVolume = value;
      return {status:'ok'};
    }
    assert.ok(action === 'scan' || action === 'poll');
    return {status:'ok',players:[{tabId:1,documentId:'doc',videoId:'video',title:'Fixture',host:'fixture.test',
      status:'ok',media:{paused:false,muted:false,volume:sourceVolume,back:0,forward:0,notice:''}}]};
  };
  env.load(['mixer.js']);
  await flush();
  const slider = w.document.querySelector('.volume');
  const reading = () => w.document.querySelector('.volume-value').textContent;
  const [{fn:poll}] = env.intervals.values();
  slider.focus();
  sourceVolume = 0.55;
  await poll();
  assert.equal(w.document.activeElement,slider);
  assert.equal(slider.value,'55');
  assert.equal(reading(),'55%');
  assert.deepEqual(writes,[]);
  slider.value = '73';
  slider.dispatchEvent(new w.Event('input'));
  await poll();
  assert.equal(slider.value,'73');
  assert.equal(reading(),'73%');
  assert.deepEqual(writes,[]);
  slider.dispatchEvent(new w.Event('change'));
  await flush();
  assert.deepEqual(writes,[0.73]);
  sourceVolume = 0.42;
  await poll();
  assert.equal(slider.value,'42');
  assert.equal(reading(),'42%');
  let finishWrite;
  writeGate = new Promise(resolve => { finishWrite = resolve; });
  slider.value = '47';
  slider.dispatchEvent(new w.Event('input'));
  slider.dispatchEvent(new w.Event('change'));
  slider.value = '79';
  slider.dispatchEvent(new w.Event('input'));
  finishWrite();
  writeGate = null;
  await flush();
  await poll();
  assert.equal(slider.value,'79','an older commit and poll must not erase a new preview');
  slider.dispatchEvent(new w.Event('pointercancel'));
  assert.equal(slider.value,'47','cancel rolls back to the last observed source value');
  assert.deepEqual(writes,[0.73,0.47]);
});
