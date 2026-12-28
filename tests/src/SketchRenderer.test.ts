import {
  Buffer,
  BufferBindFlag,
  Camera,
  Matrix,
  ModelMesh,
  PrimitiveMesh,
  Skin,
  Texture2D,
  Vector3,
  Vector4,
  VertexAttribute,
  VertexElement,
  VertexElementFormat,
  WebGLEngine
} from "@galacean/engine";
import { SketchMode, SketchRenderer } from "@galacean/engine-toolkit-geometry-sketch";
import { expect } from "chai";

describe("SketchRenderer", () => {
  let sketch: SketchRenderer;
  let camera: Camera;
  let gl: WebGL2RenderingContext;

  beforeEach(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const engine = await WebGLEngine.create({ canvas });
    const root = engine.sceneManager.activeScene.createRootEntity();
    camera = root.createChild().addComponent(Camera);
    camera.entity.transform.setPosition(0, 0, 6);
    sketch = root.addComponent(SketchRenderer);
    sketch.scale = 0.5;
    gl = canvas.getContext("webgl2");
  });

  afterEach(() => sketch.engine.destroy());

  function expectLine(mode: SketchMode, x = 32, y = 32, size = 64) {
    const materials = [
      sketch.wireframeMaterial,
      sketch.normalMaterial,
      sketch.tangentMaterial,
      sketch.biTangentMaterial
    ];
    sketch.setSketchMode(mode, true);
    expect(sketch.getMaterial(mode)).to.equal(materials[mode]);
    sketch.engine.update();
    const pixels = new Uint8Array(size * size * 4);
    gl.readPixels(x - size / 2, y - size / 2, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    expect(gl.getError()).to.equal(gl.NO_ERROR);
    expect(new Set(new Uint32Array(pixels.buffer)).size, SketchMode[mode]).to.be.greaterThan(1);
    sketch.setSketchMode(mode, false);
  }

  it("can render frames while waiting for a target", () => {
    sketch.setSketchMode(SketchMode.Wireframe, true);
    sketch.engine.update();
    sketch.targetMesh = PrimitiveMesh.createCuboid(sketch.engine, 1, 1, 1);
    expectLine(SketchMode.Wireframe);
  });

  it("keeps the previous sketch when a replacement fails and allows retrying the same mesh", () => {
    const { engine, shaderData } = sketch;
    const first = PrimitiveMesh.createCuboid(engine, 1, 1, 1);
    const next = new ModelMesh(engine);
    next.setPositions([new Vector3(), new Vector3(1, 0, 0), new Vector3(0, 1, 0)]);
    next.addSubMesh(0, 3);
    next.uploadData(false);
    sketch.targetMesh = first;
    const vertices = shaderData.getTexture("u_verticesSampler");
    const textureCount = () => engine.resourceManager.findResourcesByType(Texture2D).length;
    const originalCount = textureCount();

    expect(() => (sketch.targetMesh = null)).to.throw();
    expect(() => (sketch.targetMesh = next)).to.throw();
    next.setIndices(new Uint16Array([0, 1, 2]));
    next.uploadData(true);

    // Fail the index read after the new vertex texture has been prepared.
    const buffer = next._primitive.indexBufferBinding.buffer;
    const read = buffer.getData;
    try {
      buffer.getData = () => {
        throw new Error("index read failed");
      };
      expect(() => (sketch.targetMesh = next)).to.throw("index read failed");
    } finally {
      buffer.getData = read;
    }
    expect(first.refCount).to.equal(1);
    expect(next.refCount).to.equal(0);
    expect(textureCount()).to.equal(originalCount);
    expect(shaderData.getTexture("u_verticesSampler")).to.equal(vertices);
    expectLine(SketchMode.Wireframe);

    sketch.targetMesh = next;
    expect(first.refCount).to.equal(0);
    expect(next.refCount).to.equal(1);
    expect(sketch.mesh.subMeshes.map((range) => range.count)).to.deep.equal([3, 6, 6, 6]);
    expectLine(SketchMode.Wireframe);
    sketch.destroy();
    expect(next.refCount).to.equal(0);
  });

  it("keeps hidden modes usable across GC until the sketch is destroyed", () => {
    const { engine, tangentMaterial } = sketch;
    sketch.targetMesh = PrimitiveMesh.createCuboid(engine, 1, 1, 1);
    sketch.setSketchMode(SketchMode.Tangent, true);
    sketch.clear();
    engine.resourceManager.gc();
    expect(tangentMaterial.baseColor.g).to.equal(1);
    expectLine(SketchMode.Tangent);

    sketch.destroy();
    engine.resourceManager.gc();
    expect(tangentMaterial.destroyed).to.equal(true);
  });

  it("keeps clone draw ranges independent and retires textures after the last release", () => {
    const { engine, shaderData } = sketch;
    const first = PrimitiveMesh.createCuboid(engine, 1, 1, 1);
    const second = PrimitiveMesh.createSphere(engine, 1);
    sketch.targetMesh = first;
    const counts = (renderer: SketchRenderer) => renderer.mesh.subMeshes.map((range) => range.count);
    const initialCounts = counts(sketch);
    const vertices = shaderData.getTexture("u_verticesSampler");
    const indices = shaderData.getTexture("u_indicesSampler");
    const clone = sketch.entity.clone().getComponent(SketchRenderer);

    sketch.targetMesh = second;
    expect(counts(clone)).to.deep.equal(initialCounts);
    expect(sketch.mesh.subMeshes[SketchMode.Normal].count).to.equal(second.vertexCount * 2);
    expect(vertices.destroyed).to.equal(false);
    expect(indices.destroyed).to.equal(false);
    clone.targetMesh = second;
    expect(counts(clone)).to.deep.equal(counts(sketch));
    expect(vertices.destroyed).to.equal(true);
    expect(indices.destroyed).to.equal(true);
    clone.entity.destroy();
    engine.resourceManager.gc();
    expect(first.destroyed).to.equal(true);
  });

  it("reads GPU copies even when the vertex buffer has a CPU cache", () => {
    const mesh = PrimitiveMesh.createCuboid(sketch.engine, 1, 2, 3, { keepMeshData: true });
    const { bindingIndex, offset } = mesh.getVertexElement(VertexAttribute.Position);
    const { buffer, stride } = mesh.vertexBufferBindings[bindingIndex];
    expect(buffer.readable).to.equal(true);
    // Replace only vertex 1's position with vertex 0's, leaving its other attributes intact.
    buffer.copyFromBuffer(buffer, offset, offset + stride, 12);
    sketch.targetMesh = mesh;

    const expected = new Float32Array(12);
    mesh.getPositions()[0].copyToArray(expected);
    mesh.getNormals()[1].copyToArray(expected, 3);
    mesh.getTangents()[1].copyToArray(expected, 6);
    mesh.getUVs()[1].copyToArray(expected, 10);
    const vertex = new Float32Array(12);
    (sketch.shaderData.getTexture("u_verticesSampler") as Texture2D).getPixelBuffer(3, 0, 3, 1, vertex);
    expect(vertex).to.deep.equal(expected);
  });

  it("reads tightly packed normals from a binding with unused trailing bytes", () => {
    const { engine } = sketch;
    const mesh = new ModelMesh(engine);
    mesh.setVertexElements([
      new VertexElement(VertexAttribute.Position, 0, VertexElementFormat.Vector3, 0),
      new VertexElement(VertexAttribute.Normal, 0, VertexElementFormat.NormalizedShort4, 1)
    ]);
    mesh.setVertexBufferBinding(new Buffer(engine, BufferBindFlag.VertexBuffer, 36), 12);
    const normals = new Buffer(engine, BufferBindFlag.VertexBuffer, 25); // Three 8-byte normals and one spare byte.
    normals.setData(new Int16Array([32767, 0, 0, 0, 0, 32767, 0, 0, 0, 0, 32767, 0]));
    mesh.setVertexBufferBinding(normals, 0, 1);
    mesh.setIndices(new Uint16Array([0, 1, 2]));
    mesh.addSubMesh(0, 3);
    mesh.uploadData(true);
    sketch.targetMesh = mesh;

    const vertex = new Float32Array(8);
    (sketch.shaderData.getTexture("u_verticesSampler") as Texture2D).getPixelBuffer(2, 0, 2, 1, vertex);
    expect(Array.from(vertex.slice(3, 6))).to.deep.equal([0, 1, 0]);
  });

  it("refreshes both matrices on manual draws without a frame update", () => {
    const { transform } = sketch.entity;
    sketch.targetMesh = PrimitiveMesh.createCuboid(sketch.engine, 1, 1, 1);
    sketch.setSketchMode(SketchMode.Normal, true);
    camera.render();
    expect(sketch.shaderData.getMatrix("u_worldMatrix")).to.equal(transform.worldMatrix);
    transform.setRotation(0, 0, 90);
    camera.render();
    expect(sketch.shaderData.getMatrix("u_worldNormal").elements[1]).to.be.closeTo(1, 1e-6);
  });

  it("packs disjoint triangles in draw order and renders all modes after CPU data release", () => {
    const mesh = PrimitiveMesh.createCuboid(sketch.engine, 1, 2, 3, { keepMeshData: true });
    const triangles = mesh.getIndices();
    mesh.clearSubMesh();
    mesh.addSubMesh(24, 3);
    mesh.addSubMesh(6, 3);
    mesh.uploadData(true);
    sketch.targetMesh = mesh;

    const indices = new Float32Array(8);
    (sketch.shaderData.getTexture("u_indicesSampler") as Texture2D).getPixelBuffer(0, 0, 2, 1, indices);
    expect(Array.from(indices)).to.deep.equal([...triangles.slice(24, 27), 0, ...triangles.slice(6, 9), 0]);
    expect(sketch.mesh.subMeshes[0].count).to.equal(6);
    expectLine(SketchMode.Wireframe);
    expectLine(SketchMode.Normal);
    expectLine(SketchMode.Tangent);
    expectLine(SketchMode.BiTangent);
  });

  it("keeps partial sketches visible as the target and its external matrix change", () => {
    camera.isOrthographic = true;
    camera.orthographicSize = 1;
    camera.entity.transform.setPosition(2.875, 0, 6);
    const world = new Matrix();
    world.elements[0] = 0.5;
    world.elements[12] = 4;
    sketch.worldMatrix = world;
    sketch.targetMesh = PrimitiveMesh.createCuboid(sketch.engine, 1, 1, 1);
    expectLine(SketchMode.Wireframe);

    // Only the tip of the left-facing normal reaches the right edge of the view (x = 3.875).
    world.elements[12] = 4.5;
    expectLine(SketchMode.Normal);
    expect(sketch.bounds.min.x).to.equal(4.25);
    sketch.targetMesh = PrimitiveMesh.createCuboid(sketch.engine, 4, 1, 1);
    expectLine(SketchMode.Wireframe);
  });

  it("moves the wireframe and rotates the sketch directions with the weighted joint", () => {
    camera.isOrthographic = true;
    camera.orthographicSize = 1;
    const mesh = new ModelMesh(sketch.engine);
    const points = [new Vector3(), new Vector3(0.25, 0, 0), new Vector3(0, 0.25, 0)];
    mesh.setPositions(points);
    mesh.setNormals(points.map(() => new Vector3(0, 0, 1)));
    mesh.setTangents(points.map(() => new Vector4(1, 0, 0, 1)));
    mesh.setBoneIndices(points.map(() => new Vector4(1, 0, 0, 0)));
    mesh.setBoneWeights(points.map(() => new Vector4(0, 1, 0, 0)));
    mesh.setIndices(new Uint16Array([0, 1, 2]));
    mesh.addSubMesh(0, 3);
    mesh.uploadData(true);

    const rootBone = sketch.entity.createChild();
    const bone = rootBone.createChild();
    const skin = new Skin("sketch");
    skin.rootBone = rootBone;
    skin.bones = [bone, rootBone];
    skin.inverseBindMatrices = [new Matrix(), new Matrix()];
    sketch.targetMesh = mesh;
    sketch.skin = skin;

    // Keep the root outside the view and the weighted joint at pixel (48, 32).
    rootBone.transform.setPosition(4, 0, 0);
    camera.entity.transform.setPosition(6, 0, 6);
    sketch.localBounds.min.set(2, 0, -0.25);
    sketch.localBounds.max.set(3, 0.25, 0);
    bone.transform.setPosition(2.5, 0, 0);
    bone.transform.setRotation(0, 0, 90);
    expectLine(SketchMode.Wireframe, 44, 32, 4);
    expectLine(SketchMode.Tangent, 48, 44, 4);
    expectLine(SketchMode.BiTangent, 36, 32, 4);
    bone.transform.setRotation(0, 90, 0);
    expectLine(SketchMode.Normal, 56, 32, 4);
  });
});
