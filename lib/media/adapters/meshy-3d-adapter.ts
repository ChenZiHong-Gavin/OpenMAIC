/**
 * Meshy 3D Model Generation Adapter
 *
 * Turns one English description into one textured GLB for a `visualization3d`
 * interactive scene.
 *
 * Async task pattern (Meshy API v2):
 * - Submit: POST /openapi/v2/text-to-3d  -> 202 with the task (`id`, older
 *                                           responses name it `result`)
 * - Poll:   GET  /openapi/v2/tasks/{id}  -> status PENDING | IN_PROGRESS |
 *                                           SUCCEEDED | FAILED | CANCELED
 *
 * A finished task links its model in `output.model_urls.glb` (a signed URL
 * that expires), so the GLB is downloaded right away and returned as bytes.
 *
 * Authentication: `Authorization: Bearer <api key>`. The signed download link
 * carries its own authorization, so the key is never sent to it.
 *
 * API docs:
 * https://docs.meshy.ai/api/v2/text-to-3d
 * https://docs.meshy.ai/api/v2/tasks
 */

import type { MediaProviderFetch } from '../types';
import { mediaFetchFor } from '../media-fetch';
import { runPolledTask } from '../polled-task';
import { assertNotRedirected } from '../redirect-guard';

export const DEFAULT_MESHY_3D_BASE_URL = 'https://api.meshy.ai';
export const MESHY_3D_POLL_INTERVAL_MS = 5_000;
const MAX_POLL_ATTEMPTS = 96; // 8 minutes
/** Meshy rejects longer prompts. */
export const MESHY_3D_PROMPT_LIMIT = 600;
/**
 * Faces after remeshing. A classroom model is one object viewed up close in a
 * browser; 10,000 faces keeps the GLB around 3 MB with its texture, small
 * enough to embed in the widget page.
 */
export const MESHY_3D_DEFAULT_POLYCOUNT = 10_000;
/** Meshy requires a texture model whenever it textures the mesh. */
export const MESHY_3D_TEXTURE_MODEL = 'meshy-7';
/** The largest GLB this adapter accepts (it is embedded in widget HTML). */
export const MESHY_3D_MAX_GLB_BYTES = 12 * 1024 * 1024;

export interface Meshy3DConfig {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: MediaProviderFetch;
}

export interface Meshy3DOptions {
  prompt: string;
  polycount?: number;
  signal?: AbortSignal;
}

export interface Meshy3DResult {
  /** The GLB file. */
  glb: Uint8Array;
  taskId: string;
}

interface MeshyTask {
  id?: string;
  result?: string;
  status?: string;
  progress?: number;
  output?: { model_urls?: { glb?: string } } | null;
  model_urls?: { glb?: string } | null;
  task_error?: { message?: string } | null;
}

function apiRoot(config: Meshy3DConfig): string {
  return (config.baseUrl || DEFAULT_MESHY_3D_BASE_URL).replace(/\/+$/, '');
}

async function readError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  try {
    const data = JSON.parse(text) as { message?: string };
    if (data.message) return data.message.slice(0, 300);
  } catch {
    // not JSON
  }
  return text.slice(0, 300) || response.statusText;
}

/** Check that the bytes are a complete glTF 2.0 binary. */
export function isCompleteGlb(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 20) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  return (
    magic === 'glTF' &&
    view.getUint32(4, true) === 2 &&
    view.getUint32(8, true) === bytes.byteLength
  );
}

export async function generateWithMeshy3D(
  config: Meshy3DConfig,
  options: Meshy3DOptions,
): Promise<Meshy3DResult> {
  const prompt = options.prompt.trim().slice(0, MESHY_3D_PROMPT_LIMIT);
  if (!prompt) throw new Error('Meshy 3D generation needs a prompt');
  const root = apiRoot(config);
  const fetchImpl = mediaFetchFor(config);
  const headers = { Authorization: `Bearer ${config.apiKey}` };
  const signalInit = options.signal ? { signal: options.signal } : {};
  let submittedTaskId = '';

  const glbUrl = await runPolledTask<string>({
    label: 'Meshy 3D generation',
    intervalMs: MESHY_3D_POLL_INTERVAL_MS,
    maxAttempts: MAX_POLL_ATTEMPTS,
    ...(options.signal ? { signal: options.signal } : {}),
    control: {
      onSubmitted: (taskId) => {
        submittedTaskId = taskId;
      },
    },
    formatTimeout: ({ taskId, elapsedMs }) =>
      `Meshy 3D task ${taskId} did not finish within ${Math.round(elapsedMs / 60_000)} min`,
    submit: async () => {
      const response = await fetchImpl(`${root}/openapi/v2/text-to-3d`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          ai_model: 'latest',
          should_texture: true,
          texture_model: MESHY_3D_TEXTURE_MODEL,
          should_remesh: true,
          target_polycount: options.polycount ?? MESHY_3D_DEFAULT_POLYCOUNT,
        }),
        redirect: 'manual',
        ...signalInit,
      });
      assertNotRedirected(response, 'Meshy 3D submit');
      if (!response.ok) {
        return {
          status: 'failed',
          message: `Meshy 3D submit failed (${response.status}): ${await readError(response)}`,
        };
      }
      const task = (await response.json()) as MeshyTask;
      const taskId = task.id ?? task.result;
      if (!taskId) return { status: 'failed', message: 'Meshy returned no task id' };
      return { status: 'submitted', taskId };
    },
    poll: async (taskId) => {
      const response = await fetchImpl(`${root}/openapi/v2/tasks/${encodeURIComponent(taskId)}`, {
        headers,
        redirect: 'manual',
        ...signalInit,
      });
      assertNotRedirected(response, 'Meshy 3D poll');
      // A rate limit or a server error while waiting does not end the task.
      if (response.status === 429 || response.status >= 500) {
        return { status: 'pending', detail: `HTTP ${response.status}` };
      }
      if (!response.ok) {
        return {
          status: 'failed',
          message: `Meshy 3D poll failed (${response.status}): ${await readError(response)}`,
        };
      }
      const task = (await response.json()) as MeshyTask;
      if (task.status === 'SUCCEEDED') {
        const url = task.output?.model_urls?.glb ?? task.model_urls?.glb;
        if (!url || !/^https:\/\//i.test(url)) {
          return { status: 'failed', message: `Meshy 3D task ${taskId} returned no GLB link` };
        }
        return { status: 'done', result: url };
      }
      if (task.status === 'FAILED' || task.status === 'CANCELED') {
        return {
          status: 'failed',
          message: `Meshy 3D generation failed: ${task.task_error?.message || task.status}`,
        };
      }
      return { status: 'pending', detail: `${task.status ?? 'PENDING'} ${task.progress ?? 0}%` };
    },
  });

  const download = await fetchImpl(glbUrl, signalInit);
  if (!download.ok) throw new Error(`Meshy GLB download failed (${download.status})`);
  const declared = Number(download.headers.get('content-length'));
  if (declared > MESHY_3D_MAX_GLB_BYTES) {
    throw new Error(`Meshy GLB is larger than ${MESHY_3D_MAX_GLB_BYTES} bytes`);
  }
  const glb = new Uint8Array(await download.arrayBuffer());
  if (glb.byteLength > MESHY_3D_MAX_GLB_BYTES) {
    throw new Error(`Meshy GLB is larger than ${MESHY_3D_MAX_GLB_BYTES} bytes`);
  }
  if (!isCompleteGlb(glb)) throw new Error('Meshy download is not a complete GLB file');

  return { glb, taskId: submittedTaskId };
}
