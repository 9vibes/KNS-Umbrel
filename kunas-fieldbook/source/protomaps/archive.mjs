import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { pipeline } from 'node:stream/promises';

// Only these two public maps are available. Never resolve request paths on disk.
export async function archive(req, res, regional, fail) {
  const path = regional ? '/data/maps/protomaps.pmtiles' : new URL('./world.pmtiles', import.meta.url);
  let file;
  try {
    file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const {size, mtimeMs} = await file.stat();
    const tag = `"${size}-${mtimeMs}"`;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('ETag', tag);
    if (req.method === 'HEAD') {
      res.writeHead(200, {'Content-Length': size});
      return res.end();
    }
    const match = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range || '');
    const start = Number(match?.[1]), end = Math.min(Number(match?.[2]), size - 1);
    if (!match || start > end || end - start >= 8388608) {
      res.setHeader('Content-Range', `bytes */${size}`);
      return fail(416);
    }
    if (req.headers['if-match'] && req.headers['if-match'] !== tag) return fail(412);
    res.writeHead(206, {'Content-Type': 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end-start+1});
    await pipeline(file.createReadStream({start,end}), res);
  } catch (err) {
    if (res.headersSent) res.destroy();
    else if (regional && err.code === 'ENOENT' && req.method === 'HEAD') {
      res.writeHead(204); res.end();
    } else fail(err.code === 'ENOENT' ? 404 : 500);
  } finally { await file?.close(); }
}
