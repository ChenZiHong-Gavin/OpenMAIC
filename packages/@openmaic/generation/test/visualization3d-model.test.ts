import { describe, expect, test, vi } from 'vitest';

import { embedModelGlb, generateWidgetContent } from '../src/scene-generator';
import type { AICallFn, SceneOutline } from '@openmaic/generation';

const HTML =
  '<!DOCTYPE html><html><head></head><body class="app"><script type="module">let x = 1;</script></body></html>';
const GLB = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]);

function outline(widgetOutline: SceneOutline['widgetOutline']): SceneOutline {
  return {
    id: 'heart',
    type: 'interactive',
    title: 'The Human Heart',
    description: 'Explore the four chambers.',
    keyPoints: ['Four chambers'],
    order: 1,
    widgetType: 'visualization3d',
    widgetOutline,
  };
}

async function run(
  widgetOutline: SceneOutline['widgetOutline'],
  generate3DModel?: (prompt: string) => Promise<Uint8Array>,
) {
  let user = '';
  const aiCall: AICallFn = async (_system, prompt) => {
    user = prompt;
    return HTML;
  };
  const result = await generateWidgetContent(outline(widgetOutline), aiCall, 'Teach in English.', {
    ...(generate3DModel ? { generate3DModel } : {}),
  });
  return { user, html: result?.html ?? '' };
}

describe('visualization3d generated model', () => {
  test('generates the model, tells the prompt about it and embeds it in the page', async () => {
    const generate = vi.fn(async () => GLB);
    const { user, html } = await run(
      { visualizationType: 'anatomy', objects: ['aorta'], modelPrompt: 'anatomical human heart' },
      generate,
    );
    expect(generate).toHaveBeenCalledWith('anatomical human heart');
    expect(user).toContain('## Provided 3D Model');
    expect(user).toContain('**anatomical human heart**');
    expect(html).toContain(
      `<body class="app">\n<script type="application/octet-stream" id="openmaic-model-glb">${Buffer.from(GLB).toString('base64')}</script>`,
    );
  });

  test('without a modelPrompt the generator is not called and nothing is embedded', async () => {
    const generate = vi.fn(async () => GLB);
    const { user, html } = await run({ visualizationType: 'solar', objects: ['sun'] }, generate);
    expect(generate).not.toHaveBeenCalled();
    expect(user).not.toContain('Provided 3D Model');
    expect(html).not.toContain('openmaic-model-glb');
  });

  test('without a generator the modelPrompt is ignored', async () => {
    const { user, html } = await run({ modelPrompt: 'anatomical human heart' });
    expect(user).not.toContain('Provided 3D Model');
    expect(html).not.toContain('openmaic-model-glb');
  });

  test('a failed generation falls back to the procedural widget', async () => {
    const { user, html } = await run({ modelPrompt: 'anatomical human heart' }, async () => {
      throw new Error('402 no credits');
    });
    expect(user).not.toContain('Provided 3D Model');
    expect(html).toContain('<script type="module">');
    expect(html).not.toContain('openmaic-model-glb');
  });

  test('embedModelGlb prepends the tag when the page has no body element', () => {
    expect(embedModelGlb('<div></div>', GLB)).toBe(
      `<script type="application/octet-stream" id="openmaic-model-glb">${Buffer.from(GLB).toString('base64')}</script>\n<div></div>`,
    );
  });
});
