import { describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';
import { TrailCreateSchema, TrailUpdateSchema } from '#lib/models/api/trail_schema.ts';
import { PUT } from './[id]/+server';
import { promoteDrive } from './drives';

const actor = 'actor0000000001';
const trail = 'drive0000000001';
const base = { name: 'Test', author: actor, id: trail, gpx: 'original.gpx', description: 'Recorded GPS', offroad: { surface: 'Mud', difficulty: 3 } };
const changed = { difficulty: 8, segment: 2, clearanceIn: 0, drivetrain: '4x4 Lockers', surface: 'Gravel', accessSource: 'Park', verifiedOn: '2024-02-29' };

function edit(input: Record<string, string>, record = base) {
    const data = new FormData();
    for (const [key, value] of Object.entries({
        author: actor, trail, kind: 'trailEdit', name: base.name, description: base.description,
        baseGpx: base.gpx, baseName: base.name, baseDescription: base.description, ...input,
    })) data.set(key, value);
    const request = new Request('http://localhost/', { method: 'PUT', headers: { 'Idempotency-Key': 'a'.repeat(32) }, body: data });
    const update = vi.fn(async (_id: string, _form: FormData) => record);
    const pb = { collection: () => ({ getOne: async () => record, update }) };
    const event = { request, params: { id: trail }, locals: { user: { actor }, pb } } as unknown as RequestEvent;
    return { response: PUT(event), update };
}

describe('TrailSpotr offroad specs', () => {
    it('keeps the object in both JSON write schemas and validates dates', () => {
        const input = { name: 'GPS', public: false, completed: false, author: actor, offroad: changed };
        expect(TrailCreateSchema.parse(input).offroad).toEqual(changed);
        expect(TrailUpdateSchema.parse(input).offroad).toEqual(changed);
        expect(TrailUpdateSchema.safeParse({ ...input, offroad: { verifiedOn: '2025-02-29' } }).success).toBe(false);
    });
    it('writes a specs-only change but refuses stale or unauthorized edits', async () => {
        const input = { offroad: JSON.stringify(changed), baseOffroad: JSON.stringify({ ...base.offroad, segment: null }) };
        const write = edit(input);
        expect((await write.response).status).toBe(200);
        expect(JSON.parse(String(write.update.mock.calls[0][1].get('offroad')))).toEqual(changed);
        const stale = edit({ ...input, baseOffroad: '{}' });
        expect((await stale.response).status).toBe(409);
        expect(stale.update).not.toHaveBeenCalled();
        expect((await edit(input, { ...base, author: 'other' }).response).status).toBe(404);
        expect((await edit({ ...input, offroad: '{' }).response).status).toBe(400);
    });
    it('replays a completed edit and passes no specs for a legacy note edit', async () => {
        const replay = edit({ offroad: JSON.stringify(base.offroad), baseOffroad: '{}' });
        expect((await replay.response).status).toBe(200);
        expect(replay.update).not.toHaveBeenCalled();
        const legacy = edit({ description: 'Recorded GPS\nnotes' });
        expect((await legacy.response).status).toBe(200);
        expect(legacy.update.mock.calls[0][1].has('offroad')).toBe(false);
    });
    it('finishes a private copy using specs from the original drive', async () => {
        const update = vi.fn();
        const create = vi.fn(async (data: FormData) => ({ id: data.get('id'), gpx: 'copy.gpx' }));
        const pb = { collection: () => ({ create, update, getFullList: async () => [] }), filter: () => '' };
        const event = { request: new Request('http://localhost/'), locals: { pb }, fetch: async () => new Response('track') } as unknown as RequestEvent;
        const id = await promoteDrive(event, { ...base, collectionId: 'trails', collectionName: 'trails' });
        expect(create.mock.calls[0][0].get('public')).toBe('false');
        expect(update).toHaveBeenCalledWith(id, { description: 'From drive', offroad: base.offroad });
    });
});
