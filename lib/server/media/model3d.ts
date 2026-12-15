import { generateWithMeshy3D } from '@/lib/media/adapters/meshy-3d-adapter';

/**
 * The server's 3D model generator for `visualization3d` widgets, or undefined
 * when none is configured. Configured with `MODEL3D_MESHY_API_KEY` (and
 * optionally `MODEL3D_MESHY_BASE_URL`); the key stays on the server.
 */
export function serverModel3DGenerator(
  signal?: AbortSignal,
): ((prompt: string) => Promise<Uint8Array>) | undefined {
  const apiKey = process.env.MODEL3D_MESHY_API_KEY?.trim();
  if (!apiKey) return undefined;
  const baseUrl = process.env.MODEL3D_MESHY_BASE_URL?.trim();
  return async (prompt) => {
    const { glb } = await generateWithMeshy3D(
      { apiKey, ...(baseUrl ? { baseUrl } : {}) },
      { prompt, ...(signal ? { signal } : {}) },
    );
    return glb;
  };
}

/** Whether outlines may ask for generated 3D models. */
export function model3dGenerationEnabled(): boolean {
  return !!process.env.MODEL3D_MESHY_API_KEY?.trim();
}
