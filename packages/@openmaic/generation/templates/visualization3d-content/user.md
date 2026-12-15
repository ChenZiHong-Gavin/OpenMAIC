Create a 3D visualization widget for: {{title}}

## Visualization Type

{{visualizationType}}

## Description

{{description}}

## Key Points

{{keyPoints}}

## Objects to Visualize

{{objects}}

## Interactions

{{interactions}}

{{#if additionalRequirements}}## Additional Design Requirements

{{additionalRequirements}}

{{/if}}{{#if hasModel}}## Provided 3D Model

A ready-made, textured 3D model of **{{modelPrompt}}** is embedded in the page for you. Build the scene around it:

- Make this model the centerpiece. Do NOT rebuild it from primitives; add primitives only for supporting elements (labels, pointers, axes, a ground plane).
- Load it exactly like this, inside your module script after the scene, camera and lights exist:

```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const glbBase64 = document.getElementById('openmaic-model-glb')?.textContent.trim();
if (glbBase64) {
  const bytes = Uint8Array.from(atob(glbBase64), (c) => c.charCodeAt(0));
  new GLTFLoader().parse(bytes.buffer, '', (gltf) => {
    const model = gltf.scene;
    // Center the model and scale it to about 4 units across.
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3()).length() || 1;
    model.position.sub(box.getCenter(new THREE.Vector3()));
    const pivot = new THREE.Group();
    pivot.add(model);
    pivot.scale.setScalar(4 / size);
    scene.add(pivot);
    objects.model = pivot;
    onModelReady(pivot); // your function: place labels/hotspots, start animations
  }, (error) => console.error('Model failed to load', error));
}
```

- Do NOT write the `openmaic-model-glb` element yourself; the platform inserts it. Your code must also work (show a clear message) when it is missing.
- The model has its own texture and materials; keep them. Light it with ambient + directional light.
- Teach with it: add labeled hotspots or annotations on its key parts listed in "Objects to Visualize", plus controls such as auto-rotate, an exploded or cut-away view only if you can do it with transforms, and part highlighting by toggling labels.

{{/if}}## Language

{{languageDirective}}

---

Generate a complete, interactive 3D visualization using Three.js with these MANDATORY features:

### Scene Setup
1. **Three.js from CDN** using importmap for ES modules
2. **Proper lighting** (ambient + directional/point lights)
3. **OrbitControls** for camera manipulation
4. **Responsive canvas** that fills the container

### Objects
1. Create 3D objects based on the visualization type
2. Use appropriate materials (Phong, Standard, Emissive)
3. Add meaningful colors and textures
4. Store objects in an `objects` dictionary for widget actions

### Interactions
1. **Sliders** for controlling parameters (speed, scale, etc.)
2. **Buttons** for presets and reset
3. **Info panel** showing current state
4. **Touch-friendly** controls (44px minimum)

### Animation
1. Use `requestAnimationFrame` for smooth animations
2. Support pause/play controls
3. Respect `animationSpeed` variable

### Teacher Actions Support
1. Include the postMessage listener
2. Support SET_WIDGET_STATE for camera and object control
3. Support HIGHLIGHT_ELEMENT for 3D objects
4. Support ANNOTATE_ELEMENT for 3D objects

### Widget Config
Embed a complete widget configuration in the HTML:
```json
{
  "type": "visualization3d",
  "visualizationType": "{{visualizationType}}",
  "description": "...",
  "objects": [...],
  "interactions": [...],
  "presets": [...]
}
```

### Mobile Considerations
1. Touch-enabled OrbitControls
2. Lower polygon count for mobile
3. Control panel at bottom for thumb access
4. Readable text sizes

Return ONLY the HTML document.
