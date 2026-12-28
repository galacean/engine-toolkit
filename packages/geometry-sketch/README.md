# Geometry Sketch

The core of the `Geometry sketch toolkit` is to upload the entire `ModelMesh` as a texture to the GPU, thereby converting
the vertex shader into a parallel computing core that processes grid data, thereby achieving a capability similar to
that of a geometry shader. Special shaders for drawing mesh auxiliary views such as **normals, tangents, and wireframes
are provided in the repository**, and other geometry drawing shaders that rely on mesh data can also be easily extended.

Assign an uploaded, indexed triangle mesh to `SketchRenderer.targetMesh`. When the target changes, the renderer
reads the GPU buffers and packs the vertex attributes in shader order. You can release the mesh's CPU data after upload.
If reading the buffers or uploading either texture fails, the previous sketch stays bound. You can correct the
mesh, upload it again and retry the assignment. On engines that report a non-integer or infinite vertex count,
use an explicit position stride and pad the final vertex to the full stride.
Wireframe uses each triangle submesh's `start` and `count` in draw order. The direction lines use all vertices.

For a static mesh, keep `mesh.bounds` large enough to enclose the vertices. The sketch uses its entity's transform
by default. If the target is on another entity, set `sketch.worldMatrix = renderer.entity.transform.worldMatrix`
and repeat this assignment when the target moves to refresh its transform.

For a skinned mesh, set `sketch.skin = renderer.skin`. With a root bone, the sketch follows the root automatically.
Copy `sketch.localBounds = renderer.localBounds` when binding the target or changing its bounds. This box must
cover the pose in root-bone space. Without a root bone, attach the sketch to the renderer's entity.

On engines affected by [stale joint matrices](https://github.com/galacean/engine/pull/3424), use a separate
sketch for each character when switching between skins with the same bone count.

Custom shaders that use the sketch texture should check the `SKETCH_HAS_*` macros in
[GeometryTextureVert.glsl](src/material/GeometryTextureVert.glsl) for optional attributes.

## Features

- NormalMaterial: Draw mesh normal line
- TangentMaterial: Draw mesh tangent line
- BiTangentMaterial: Draw mesh bi-tangent line
- WireframeMaterial: Draw mesh wireframe

You can define your own specific shader by using:
```glsl
${geometryTextureDefine}

void main() {
    int pointIndex = gl_VertexID / 2;
    ${geometryTextureVert}
}
```
Then your own shader can access all model mesh info in the vertex shader include morph and skin.

## npm

The `Geometry Sketch` is published on npm with full typing support. To install, use:

```sh
npm install @galacean/engine-toolkit-geometry-sketch
```

This will allow you to import package entirely using:

```javascript
import * as TOOLKIT from "@galacean/engine-toolkit-geometry-sketch";
```

or individual classes using:

```javascript
import { SketchRenderer } from "@galacean/engine-toolkit-geometry-sketch";
```

## playground

The usage of this toolkit can be found in :

- [geometry-sketch](https://github.com/ant-galaxy/oasis-engine.github.io/blob/main/playground/geometry-sketch.ts)
- [live demo](https://oasisengine.cn/#/examples/latest/geometry-sketch)

## Links

- [Repository](https://github.com/galacean/engine-toolkit)
- [Examples](https://oasisengine.cn/#/examples/latest/skeleton-viewer)
- [Documentation](https://oasisengine.cn/#/docs/latest/cn/install)
- [API References](https://oasisengine.cn/#/api/latest/core)

## License

The engine is released under the [MIT](https://opensource.org/licenses/MIT) license. See LICENSE file.
