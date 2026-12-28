import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {archive} from './archive.mjs';

test('local overview serves a PMTiles v3 header and rejects unbounded reads', async t => {
  const server = createServer((req,res) => archive(req,res,false,code => res.writeHead(code).end()));
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/world.pmtiles`;
  const head = await fetch(url,{method:'HEAD'});
  assert.equal(head.status,200);
  assert.equal(head.headers.get('accept-ranges'),'bytes');
  const result = await fetch(url,{headers:{Range:'bytes=0-126'}});
  assert.equal(result.status,206);
  assert.equal(result.headers.get('content-range'),`bytes 0-126/${head.headers.get('content-length')}`);
  const header = Buffer.from(await result.arrayBuffer());
  assert.equal(header.length,127);
  assert.equal(header.toString('ascii',0,7),'PMTiles');
  assert.equal(header[7],3);
  assert.equal(header[101],6);
  for (const headers of [{},{Range:'bytes=10-2'},{Range:'bytes=0-8388608'}]) {
    assert.equal((await fetch(url,{headers})).status,416);
  }
});
