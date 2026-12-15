import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import {
  generateWithMeshy3D,
  isCompleteGlb,
  MESHY_3D_POLL_INTERVAL_MS,
} from '@/lib/media/adapters/meshy-3d-adapter';

const mockFetch = vi.fn() as Mock;
const config = {
  apiKey: 'msy-test-key',
  baseUrl: 'https://api.meshy.example/',
  fetchImpl: mockFetch,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function glb(): Uint8Array {
  const bytes = new Uint8Array(20);
  bytes.set([0x67, 0x6c, 0x54, 0x46]);
  const view = new DataView(bytes.buffer);
  view.setUint32(4, 2, true);
  view.setUint32(8, 20, true);
  return bytes;
}

async function settle<T>(promise: Promise<T>, polls: number): Promise<T> {
  for (let i = 0; i < polls; i++) await vi.advanceTimersByTimeAsync(MESHY_3D_POLL_INTERVAL_MS);
  return promise;
}

describe('meshy-3d-adapter', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('submits a textured text-to-3d task, polls it and downloads the GLB', async () => {
    mockFetch
      .mockResolvedValueOnce(json({ result: 'task-1' }, 202))
      .mockResolvedValueOnce(json({ id: 'task-1', status: 'IN_PROGRESS', progress: 40 }))
      .mockResolvedValueOnce(
        json({
          id: 'task-1',
          status: 'SUCCEEDED',
          output: { model_urls: { glb: 'https://assets.meshy.example/m.glb?sig=1' } },
        }),
      )
      .mockResolvedValueOnce(new Response(new Blob([glb() as BlobPart]), { status: 200 }));

    const result = await settle(generateWithMeshy3D(config, { prompt: ' a heart ' }), 2);

    expect(mockFetch.mock.calls[0][0]).toBe('https://api.meshy.example/openapi/v2/text-to-3d');
    expect(mockFetch.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      redirect: 'manual',
      headers: { Authorization: 'Bearer msy-test-key', 'Content-Type': 'application/json' },
    });
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({
      prompt: 'a heart',
      ai_model: 'latest',
      should_texture: true,
      texture_model: 'meshy-7',
      should_remesh: true,
      target_polycount: 10000,
    });
    expect(mockFetch.mock.calls[1][0]).toBe('https://api.meshy.example/openapi/v2/tasks/task-1');
    // The signed download link is fetched without the API key.
    expect(mockFetch.mock.calls[3][0]).toBe('https://assets.meshy.example/m.glb?sig=1');
    expect(mockFetch.mock.calls[3][1]?.headers).toBeUndefined();
    expect(result.taskId).toBe('task-1');
    expect(isCompleteGlb(result.glb)).toBe(true);
  });

  it('reports a failed task with its reason', async () => {
    mockFetch
      .mockResolvedValueOnce(json({ id: 'task-2' }, 202))
      .mockResolvedValueOnce(
        json({ id: 'task-2', status: 'FAILED', task_error: { message: 'prompt rejected' } }),
      );
    const outcome = expect(generateWithMeshy3D(config, { prompt: 'x' })).rejects.toThrow(
      'Meshy 3D generation failed: prompt rejected',
    );
    await vi.advanceTimersByTimeAsync(MESHY_3D_POLL_INTERVAL_MS);
    await outcome;
  });

  it('keeps waiting through a rate limit while polling', async () => {
    mockFetch
      .mockResolvedValueOnce(json({ id: 'task-3' }, 202))
      .mockResolvedValueOnce(json({ message: 'slow down' }, 429))
      .mockResolvedValueOnce(
        json({ status: 'SUCCEEDED', output: { model_urls: { glb: 'https://a.example/m.glb' } } }),
      )
      .mockResolvedValueOnce(new Response(new Blob([glb() as BlobPart]), { status: 200 }));
    const result = await settle(generateWithMeshy3D(config, { prompt: 'x' }), 2);
    expect(result.glb.byteLength).toBe(20);
  });

  it('rejects a download that is not a complete GLB', async () => {
    mockFetch
      .mockResolvedValueOnce(json({ id: 'task-4' }, 202))
      .mockResolvedValueOnce(
        json({ status: 'SUCCEEDED', output: { model_urls: { glb: 'https://a.example/m.glb' } } }),
      )
      .mockResolvedValueOnce(new Response(new Blob([new Uint8Array([1, 2, 3])]), { status: 200 }));
    const outcome = expect(generateWithMeshy3D(config, { prompt: 'x' })).rejects.toThrow(
      'not a complete GLB',
    );
    await vi.advanceTimersByTimeAsync(MESHY_3D_POLL_INTERVAL_MS);
    await outcome;
  });

  it('refuses an empty prompt without calling Meshy', async () => {
    await expect(generateWithMeshy3D(config, { prompt: '  ' })).rejects.toThrow('needs a prompt');
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
