import {test} from 'node:test';
import assert from 'node:assert/strict';
import {captions,scorePixels,selectPhotos,slots,cropWindow} from './public/selection.mjs';
import worker from './worker.mjs';
const photo = (id,quality,signature) => ({id,quality,signature});
test('auto selects distinct shots before near duplicates', () => {
  const shots = [photo('best',40,[60,-60]),photo('repeat',39,[55,-55]),photo('soft',20,[0,0]),
    photo('workshop',15,[-30,30]),photo('speaker',10,[-60,60]),photo('group',5,[30,-30])];
  assert.deepEqual(selectPhotos(shots,'auto').map(p => p.id),['best','soft','workshop','speaker','group']);
  assert.equal(selectPhotos(shots,'4').length,4);
  assert.equal(selectPhotos(shots.slice(0,2),'auto').length,2);
});
test('layout and captions handle small albums and keep the source link', () => {
  for (let count = 1; count <= 5; count++) {
    assert.equal(slots(count).length,count);
    assert.equal(Math.round(Math.max(...slots(count).map(([x,,width]) => x + width))),1044);
  }
  const copy = captions({title:'Docker',highlight:'Built a container.',resource:'https://example.org/slides'});
  assert.match(copy.social,/Built a container/);
  assert.match(copy.whatsapp,/https:\/\/example.org\/slides/);
  assert.ok(scorePixels(new Uint8ClampedArray(16),2,2).quality < scorePixels(new Uint8ClampedArray(16).fill(127),2,2).quality);
});
test('shared recap round-trip requires the team code', async () => {
  const data = new Map();
  const env = {TEAM_CODE:'test-secret',RECAPS:{
    async put(key,value,{customMetadata}) { data.set(key,{value,customMetadata}); },
    async list() { return {objects:[...data].map(([key,record]) => ({key,customMetadata:record.customMetadata}))}; },
    async get(key) { return data.has(key) ? {body:data.get(key).value} : null; }
  }};
  const call = (path,options) => worker.fetch(new Request('https://example.org/api/' + path,options),env);
  assert.equal((await call('recaps')).status,401);
  assert.deepEqual(await (await call('status')).json(),{shared:true,ai:false});
  const headers = {'X-Team-Code':'test-secret'};
  const record = {id:crypto.randomUUID(), title:'Docker',date:'2026-11-30',author:'Organizer',
    image:'data:image/jpeg;base64,AA==',social:'Recap',whatsapp:'Thanks',selected:['session.jpg']};
  const response = await call('recaps',{method:'POST',headers,body:JSON.stringify(record)});
  assert.equal(response.status,201);
  const {key} = await response.json();
  const list = await (await call('recaps',{headers})).json();
  assert.equal(list[0].key,key);
  assert.equal(list[0].title,'Docker');
  assert.equal((await call(key)).status,401);
  assert.equal((await (await call(key,{headers})).json()).image,record.image);
});

test('crop reaches both horizontal edges after zooming a portrait photo', () => {
  const fitted = cropWindow(600, 900, 1008, 704, 100, 0, 50);
  assert.equal(fitted.width, 600);
  const left = cropWindow(600, 900, 1008, 704, 115, 0, 50);
  const right = cropWindow(600, 900, 1008, 704, 115, 100, 50);
  assert.equal(left.x, 0);
  assert.ok(right.x > 70);
  assert.equal(right.x + right.width, 600);
  const top = cropWindow(1600, 900, 1008, 704, 115, 50, 0);
  const bottom = cropWindow(1600, 900, 1008, 704, 115, 50, 100);
  assert.equal(top.y, 0);
  assert.equal(bottom.y + bottom.height, 900);
});
