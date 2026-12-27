import { Camera, PrimitiveMesh, Texture2D, WebGLEngine } from "@galacean/engine";
import { SketchMode, SketchRenderer } from "@galacean/engine-toolkit-geometry-sketch";
import { expect } from "chai";

it("packs split vertex buffers in shader order and renders all sketch modes", async () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const engine = await WebGLEngine.create({ canvas });
  try {
    const root = engine.sceneManager.activeScene.createRootEntity();
    const camera = root.createChild();
    camera.transform.setPosition(0, 0, 6);
    camera.addComponent(Camera);
    const sketch = root.addComponent(SketchRenderer);
    const mesh = PrimitiveMesh.createCuboid(engine, 1, 2, 3, { keepMeshData: true });
    const expected = new Float32Array(12);
    mesh.getPositions()[1].copyToArray(expected);
    mesh.getNormals()[1].copyToArray(expected, 3);
    mesh.getTangents()[1].copyToArray(expected, 6);
    mesh.getUVs()[1].copyToArray(expected, 10);
    const triangle = Array.from(mesh.getIndices().slice(0, 3));
    mesh.uploadData(true);

    sketch.targetMesh = mesh;
    const vertex = new Float32Array(12);
    const indices = new Float32Array(4);
    (sketch.shaderData.getTexture("u_verticesSampler") as Texture2D).getPixelBuffer(3, 0, 3, 1, vertex);
    (sketch.shaderData.getTexture("u_indicesSampler") as Texture2D).getPixelBuffer(0, 0, 1, 1, indices);
    expect(vertex).to.deep.equal(expected);
    expect(Array.from(indices)).to.deep.equal([...triangle, 0]);

    sketch.worldMatrix = root.transform.worldMatrix;
    sketch.scale = 0.5;
    const gl = canvas.getContext("webgl2");
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);
    for (const [mode, material] of [
      [SketchMode.Wireframe, sketch.wireframeMaterial],
      [SketchMode.Normal, sketch.normalMaterial],
      [SketchMode.Tangent, sketch.tangentMaterial],
      [SketchMode.BiTangent, sketch.biTangentMaterial]
    ] as const) {
      sketch.setSketchMode(mode, true);
      expect(sketch.getMaterial(mode)).to.equal(material);
      engine.update();
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      expect(gl.getError()).to.equal(gl.NO_ERROR);
      expect(new Set(new Uint32Array(pixels.buffer)).size, SketchMode[mode]).to.be.greaterThan(1);
      sketch.setSketchMode(mode, false);
    }
  } finally {
    engine.destroy();
  }
});
