### Generated 3D Models

A 3D model generator is available for `visualization3d` scenes. It turns one English description into one realistic, textured 3D model, which the widget is built around.

- Add `modelPrompt` to a `visualization3d` widgetOutline when the scene is about ONE physical object whose real shape matters: an organ (human heart, brain), an organism (frog, flower), an artifact (bronze ding, Greek amphora), a machine (steam engine, satellite), a landform or fossil
- Do NOT add `modelPrompt` for systems of many separate bodies (solar systems, molecules, atoms), abstract shapes (cubes, graphs, vector fields) or scenes you can build well from simple geometry
- Write the prompt in English, 10-40 words: name the object, its key visible parts, and "realistic, educational model" — no background, no text, no people unless the object is a person
- The `objects` list should name the parts students will explore on the model (they become labeled hotspots)
- Each model takes about a minute; request at most 2 per course

Example:

```json
"widgetOutline": {
  "visualizationType": "anatomy",
  "objects": ["left ventricle", "right atrium", "aorta", "pulmonary artery"],
  "interactions": ["rotate", "part_labels", "auto_rotate"],
  "modelPrompt": "anatomical human heart, realistic educational model with aorta, pulmonary artery, superior vena cava and coronary vessels visible"
}
```
