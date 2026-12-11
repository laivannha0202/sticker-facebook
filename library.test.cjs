const test=require('node:test'),assert=require('node:assert/strict');
const lib=require('./library.js');
const png='data:image/png;base64,iVBORw0KGgo=',webp='data:image/webp;base64,UklGRgAAAAA=';
function fake(initial={}){
  const data={...initial};
  return {data,async get(keys){const out={};for(const k of [].concat(keys))if(k in data)out[k]=structuredClone(data[k]);return out;},async set(o){Object.assign(data,structuredClone(o));},async remove(k){for(const x of [].concat(k))delete data[x];}};
}
test('migrates v1 library once and keeps ids',async()=>{
  const area=fake({stickers:[{id:'a',name:'Mèo',data:png},{id:'b',name:'bad',data:'javascript:1'}]});lib.use(area);
  const index=await lib.load();
  assert.deepEqual(index.stickers.map(s=>s.id),['a']);
  assert.equal(index.stickers[0].packId,'default');
  assert.equal('stickers' in area.data,false);
  assert.equal((await lib.getData(['a'])).a,png);
});
test('add, favorite, recent, pack move and delete',async()=>{
  lib.use(fake());
  const pack=await lib.addPack('Vui');
  const s=await lib.add({name:'Cười',dataUrl:webp,animated:true,packId:pack.id});
  assert.equal(s.mime,'image/webp');assert.equal(s.animated,true);
  await lib.toggleFavorite(s.id);await lib.markUsed(s.id);
  const index=await lib.load();
  assert.equal(index.stickers[0].favorite,true);assert.ok(index.stickers[0].lastUsed>0);
  await lib.removePack(pack.id);
  assert.equal((await lib.load()).stickers[0].packId,'default');
  await lib.remove(s.id);assert.equal((await lib.load()).stickers.length,0);
});
test('rejects non-image data and oversized items',async()=>{
  lib.use(fake());
  await assert.rejects(lib.add({name:'x',dataUrl:'data:text/html;base64,AAAA'}));
  await assert.rejects(lib.add({name:'x',dataUrl:'data:image/png;base64,'+'A'.repeat(3_000_000)}),/quá lớn/);
});
test('export then import round-trips and v1 backups still restore',async()=>{
  lib.use(fake());const pack=await lib.addPack('Bộ A');
  await lib.add({name:'1',dataUrl:png,packId:pack.id});
  const backup=await lib.exportAll();
  lib.use(fake());
  assert.equal(await lib.importAll(backup),1);
  const index=await lib.load();
  assert.equal(index.stickers.length,1);assert.equal(index.packs.find(p=>p.id===index.stickers[0].packId).name,'Bộ A');
  lib.use(fake());
  assert.equal(await lib.importAll({version:1,stickers:[{name:'cũ',data:png}]}),1);
});
test('concurrent adds are serialized without losing items',async()=>{
  lib.use(fake());
  await Promise.all([1,2,3,4,5].map(i=>lib.add({name:'s'+i,dataUrl:png})));
  assert.equal((await lib.load()).stickers.length,5);
});
