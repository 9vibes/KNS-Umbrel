import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";

function reply(status, data = {}) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}
function valid(p) {
  if (!p || !["base", "shade"].includes(p.type) || !Number.isInteger(p.opacity) ||
      p.opacity < 5 || p.opacity > 100) return false;
  for (const [field, limit] of Object.entries({name:54,url:1600,key:2048,credit:110})) {
    if (typeof p[field] !== "string" || p[field].length > limit || /[\x00-\x1f]/.test(p[field])) return false;
  }
  const url = p.url;
  if (!p.name.trim() || !/^https:\/\/[^/?#]+\//i.test(url) || /[\s\\#]/.test(url) ||
      /[{}]/.test(url.split('/')[2].replace('{s}', '')) || /[{}]/.test(url.replace(/\{(x|y|z|s|key|r)\}/g,'')) ||
      !['{x}','{y}','{z}'].every(t => url.includes(t)) || url.includes('{key}') !== Boolean(p.key)) return false;
  const u = URL.parse(url.replaceAll('{s}', 'a'));
  if (!u || u.username || u.password) return false;
  for (const [k,v] of u.searchParams) {
    if (/^(api[-_]?key|key|token|access_token|auth|signature)$/i.test(k) && !v.includes('{key}')) return false;
  }
  return true;
}

// Browser-scoped keys only. Never fetch a user-supplied URL from the server.
export function tileStore(dir) {
  return async ({ locals, request }) => {
    const user = locals.user;
    if (!user?.actor || !/^[a-zA-Z0-9]{15}$/.test(user.id)) return reply(401);
    if (request.headers.get('x-trailspotr-request') !== '1' ||
        !request.headers.get('content-type')?.startsWith('application/json')) return reply(403);
    if (!request.body || Number(request.headers.get('content-length')) > 32768) return reply(413);
    let body;
    try {
      const chunks = [];
      let size = 0;
      for await (const part of request.body) {
        size += part.length;
        if (size > 32768) return reply(413);
        chunks.push(part);
      }
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch { return reply(400); }
    if (!body || body.actor !== user.actor) return reply(403);
    const path = `${dir}/${user.id}.json`;
    try {
      // Single web process: no await between revision check and atomic rename.
      let items = [];
      try { items = JSON.parse(readFileSync(path, 'utf8')); }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (body.action === 'list') return reply(200, { providers: items });
      const {id, action, item} = body;
      if (typeof id !== 'string' || !/^custom-[a-f0-9]{16}$/.test(id)) return reply(400);
      const old = items.find(p => p.id === id);
      if ((old?.revision ?? null) !== body.revision) return reply(409);
      const next = items.filter(p => p.id !== id);
      let saved = null;
      if (action === 'save') {
        if (!valid(item) || next.length >= 64) return reply(400);
        const {type,name,url,key,opacity,credit} = item;
        saved = {id,type,name,url,key,opacity,credit,revision:randomUUID()};
        next.push(saved);
      } else if (action !== 'remove') return reply(400);
      mkdirSync(dir, {recursive:true,mode:0o700});
      const tmp = path + '.' + randomUUID();
      try {
        writeFileSync(tmp, JSON.stringify(next), {mode:0o600,flag:'wx'});
        renameSync(tmp, path);
      } finally { rmSync(tmp, {force:true}); }
      return reply(200, {saved});
    } catch { return reply(500); }
  };
}
