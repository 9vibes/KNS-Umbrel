import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,statSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {tileStore} from './store.mjs';

test('tile keys persist only for the authenticated owner and reject stale writes', async t => {
  const dir = mkdtempSync(join(tmpdir(),'tile-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const owner = {id:'a'.repeat(15),actor:'b'.repeat(15)};
  const call = (body,user=owner) => tileStore(dir)({locals:{user}, request:new Request('http://localhost/api/v1/garage/layers',{
    method:'POST',headers:{'x-trailspotr-request':'1','content-type':'application/json'},body:JSON.stringify({actor:user?.actor,...body})
  })});
  const id = 'custom-0123456789abcdef';
  const item = {url:'https://example.com/{z}/{x}/{y}?key={key}',key:'browser-test',type:'base',name:'map',credit:'',opacity:40};
  const create = {action:'save',id,item,revision:null};
  const list = {action:'list'};
  assert.equal((await call(list,null)).status,401);
  assert.equal((await call({...list,actor:'other'})).status,403);
  assert.equal((await call({...create,item:{...item,url:'http://example.com/'}})).status,400);
  const {saved} = await (await call(create)).json();
  assert.ok(saved.revision);
  assert.equal(statSync(`${dir}/${owner.id}.json`).mode & 0o777,0o600);
  const fresh = await call(list);
  assert.match(fresh.headers.get('cache-control'),/no-store/);
  assert.deepEqual((await fresh.json()).providers,[{...item,id,revision:saved.revision}]);
  assert.deepEqual((await (await call(list,{id:'c'.repeat(15),actor:'d'.repeat(15)})).json()).providers,[]);
  assert.equal((await call(create)).status,409);
  const edit = await call({...create,item:{...item,key:'replacement'},revision:saved.revision});
  const revision = (await edit.json()).saved.revision;
  assert.equal((await call({action:'remove',id,revision:saved.revision})).status,409);
  assert.equal((await call({action:'remove',id,revision})).status,200);
  assert.deepEqual((await (await call(list)).json()).providers,[]);
});
