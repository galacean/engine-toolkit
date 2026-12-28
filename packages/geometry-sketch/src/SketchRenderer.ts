import {
  BoundingBox,
  Buffer,
  Engine,
  Entity,
  IndexFormat,
  Matrix,
  MeshTopology,
  ModelMesh,
  ShaderProperty,
  SkinnedMeshRenderer,
  Texture2D,
  TextureFilterMode,
  TextureFormat,
  VertexAttribute,
  VertexElement
} from "@galacean/engine";
import { SketchMode } from "./SketchMode";
import { BiTangentMaterial, NormalMaterial, TangentMaterial, WireframeMaterial } from "./material";

/**
 * Sketch Renderer
 */
export class SketchRenderer extends SkinnedMeshRenderer {
  private static readonly _MAX_TEXTURE_ROWS = 512;

  // GeometryTextureVert.glsl reads these fields in order. MeshRenderer derives RENDERER_HAS_* from
  // the empty draw mesh, so the texture layout needs its own macros.
  private static readonly _attributes: [VertexAttribute, number, string?][] = [
    [VertexAttribute.Position, 3],
    [VertexAttribute.Normal, 3, "SKETCH_HAS_NORMAL"],
    [VertexAttribute.Color, 4, "SKETCH_HAS_VERTEXCOLOR"],
    [VertexAttribute.BoneWeight, 4, "SKETCH_HAS_WEIGHT"],
    [VertexAttribute.BoneIndex, 4, "SKETCH_HAS_JOINT"],
    [VertexAttribute.Tangent, 4, "SKETCH_HAS_TANGENT"],
    [VertexAttribute.UV, 2, "SKETCH_HAS_UV"],
    [VertexAttribute.UV1, 2],
    [VertexAttribute.UV2, 2],
    [VertexAttribute.UV3, 2],
    [VertexAttribute.UV4, 2],
    [VertexAttribute.UV5, 2],
    [VertexAttribute.UV6, 2],
    [VertexAttribute.UV7, 2]
  ];

  private static _verticesSamplerProp = ShaderProperty.getByName("u_verticesSampler");
  private static _verticesTextureHeightProp = ShaderProperty.getByName("u_verticesTextureHeight");
  private static _verticesTextureWidthProp = ShaderProperty.getByName("u_verticesTextureWidth");

  private static _indicesSamplerProp = ShaderProperty.getByName("u_indicesSampler");
  private static _indicesTextureHeightProp = ShaderProperty.getByName("u_indicesTextureHeight");
  private static _indicesTextureWidthProp = ShaderProperty.getByName("u_indicesTextureWidth");

  private static _lineScaleProp = ShaderProperty.getByName("u_lineScale");
  private static _worldMatrixProp = ShaderProperty.getByName("u_worldMatrix");
  private static _worldNormalProp = ShaderProperty.getByName("u_worldNormal");

  private _worldNormalMatrix = new Matrix();
  private _worldMatrix: Matrix = null;
  private _targetMesh: ModelMesh = null;
  private _verticesTexture: Texture2D = null;
  private _indicesTexture: Texture2D = null;

  private _showState = [false, false, false, false];
  private readonly _wireframeMaterial: WireframeMaterial;
  private readonly _normalMaterial: NormalMaterial;
  private readonly _tangentMaterial: TangentMaterial;
  private readonly _biTangentMaterial: BiTangentMaterial;

  override get bounds(): BoundingBox {
    const bounds = this._bounds;
    if (!this._targetMesh) {
      this._updateBounds(bounds);
      return bounds;
    }

    // The empty draw mesh has no bounds. The target bounds and external matrix can change in place.
    const local = this.skin?.rootBone ? this.localBounds : this._targetMesh.bounds;
    BoundingBox.transform(local, this._getWorldMatrix(), bounds);

    // TBN.shader extends each direction line in world space.
    if (this._showState.includes(true, SketchMode.Normal)) {
      const length = Math.abs(this.scale);
      const { min, max } = bounds;
      min.set(min.x - length, min.y - length, min.z - length);
      max.set(max.x + length, max.y + length, max.z + length);
    }
    return bounds;
  }

  /**
   * Line scale
   */
  get scale(): number {
    return this.shaderData.getFloat(SketchRenderer._lineScaleProp);
  }

  set scale(value: number) {
    this.shaderData.setFloat(SketchRenderer._lineScaleProp, value);
  }

  /**
   * World matrix
   */
  set worldMatrix(value: Matrix) {
    if (value !== this._worldMatrix) {
      this._worldMatrix = value;
      this.shaderData.setMatrix(SketchRenderer._worldMatrixProp, value);
    }
  }

  /**
   * Target mesh
   */
  set targetMesh(value: ModelMesh) {
    if (value === this._targetMesh) return;

    const { vertices, indices } = this._prepareTextures(value);
    const { shaderData, _verticesTexture: oldVertices, _indicesTexture: oldIndices } = this;
    this._addResourceReferCount(value, 1);
    if (this._targetMesh) this._addResourceReferCount(this._targetMesh, -1);
    this._targetMesh = value;

    for (const [attribute, , macro] of SketchRenderer._attributes) {
      if (!macro) continue;
      if (value.getVertexElement(attribute)) shaderData.enableMacro(macro);
      else shaderData.disableMacro(macro);
    }
    shaderData.enableMacro("ELEMENT_COUNT", vertices.texels.toString());
    this._verticesTexture = vertices.texture;
    shaderData.setTexture(SketchRenderer._verticesSamplerProp, vertices.texture);
    shaderData.setFloat(SketchRenderer._verticesTextureWidthProp, vertices.texture.width);
    shaderData.setFloat(SketchRenderer._verticesTextureHeightProp, vertices.texture.height);
    this._indicesTexture = indices.texture;
    shaderData.setTexture(SketchRenderer._indicesSamplerProp, indices.texture);
    shaderData.setFloat(SketchRenderer._indicesTextureWidthProp, indices.texture.width);
    shaderData.setFloat(SketchRenderer._indicesTextureHeightProp, indices.texture.height);
    this._releaseDataTexture(oldVertices);
    this._releaseDataTexture(oldIndices);

    this.mesh.subMeshes[SketchMode.Wireframe].count = indices.indexCount;
    this.mesh.subMeshes[SketchMode.Normal].count = vertices.vertexCount * 2;
    for (let i = 0; i < 4; i++) {
      this.setSketchMode(i, this._showState[i]);
    }
  }

  /**
   * Material for wireframe shading
   */
  get wireframeMaterial(): WireframeMaterial {
    return this._wireframeMaterial;
  }

  /**
   * Material for normal shading
   */
  get normalMaterial(): NormalMaterial {
    return this._normalMaterial;
  }

  /**
   * Material for tangent shading
   */
  get tangentMaterial(): TangentMaterial {
    return this._tangentMaterial;
  }

  /**
   * Material for biTangent shading
   */
  get biTangentMaterial(): BiTangentMaterial {
    return this._biTangentMaterial;
  }

  constructor(entity: Entity) {
    super(entity);
    const engine = this.engine;
    const mesh = new ModelMesh(engine);
    mesh.addSubMesh(0, 0); // wireframe
    const lines = mesh.addSubMesh(0, 0, MeshTopology.Lines); // normal
    mesh.addSubMesh(lines); // tangent
    mesh.addSubMesh(lines); // bi-tangent
    this.mesh = mesh;

    this._wireframeMaterial = new WireframeMaterial(engine);
    this._normalMaterial = new NormalMaterial(engine);
    this._tangentMaterial = new TangentMaterial(engine);
    this._biTangentMaterial = new BiTangentMaterial(engine);
    this._addMaterialReferences(1);

    this.scale = 0.1;
  }

  /**
   * Set sketch mode
   * @param mode - The sketch mode
   * @param isShow - whether show the sketch
   */
  setSketchMode(mode: SketchMode, isShow: boolean) {
    switch (mode) {
      case SketchMode.Wireframe:
        if (isShow) {
          this._targetMesh && this.setMaterial(0, this._wireframeMaterial);
          this._showState[0] = true;
        } else {
          this.setMaterial(0, null);
          this._showState[0] = false;
        }
        break;
      case SketchMode.Normal:
        if (isShow) {
          this._targetMesh && this.setMaterial(1, this._normalMaterial);
          this._showState[1] = true;
        } else {
          this.setMaterial(1, null);
          this._showState[1] = false;
        }
        break;
      case SketchMode.Tangent:
        if (isShow) {
          this._targetMesh && this.setMaterial(2, this._tangentMaterial);
          this._showState[2] = true;
        } else {
          this.setMaterial(2, null);
          this._showState[2] = false;
        }
        break;
      case SketchMode.BiTangent:
        if (isShow) {
          this._targetMesh && this.setMaterial(3, this._biTangentMaterial);
          this._showState[3] = true;
        } else {
          this.setMaterial(3, null);
          this._showState[3] = false;
        }
        break;
    }
  }

  clear() {
    this.setMaterial(0, null);
    this.setMaterial(1, null);
    this.setMaterial(2, null);
    this.setMaterial(3, null);
  }

  override _onClone(target: SketchRenderer): void {
    // MeshRenderer shares meshes, but each sketch needs draw ranges matching its own textures.
    const mesh = target.mesh;
    super._onClone(target);
    target.mesh = mesh;
    const source = this.mesh.subMeshes;
    mesh.subMeshes[SketchMode.Wireframe].count = source[SketchMode.Wireframe].count;
    mesh.subMeshes[SketchMode.Normal].count = source[SketchMode.Normal].count;
  }

  override _onDestroy(): void {
    super._onDestroy();
    this._addMaterialReferences(-1);
    if (this._targetMesh) this._addResourceReferCount(this._targetMesh, -1);
    this._releaseDataTexture(this._verticesTexture);
    this._releaseDataTexture(this._indicesTexture);
  }

  // The renderer's material slots only retain visible modes.
  private _addMaterialReferences(count: number): void {
    this._addResourceReferCount(this._wireframeMaterial, count);
    this._addResourceReferCount(this._normalMaterial, count);
    this._addResourceReferCount(this._tangentMaterial, count);
    this._addResourceReferCount(this._biTangentMaterial, count);
  }

  protected override _render(context: Engine["_renderContext"]): void {
    // Manual camera draws and camera callbacks can change the transform between frame updates.
    const worldMatrix = this._getWorldMatrix();
    if (!this._worldMatrix) this.shaderData.setMatrix(SketchRenderer._worldMatrixProp, worldMatrix);
    const worldNormalMatrix = this._worldNormalMatrix;
    Matrix.invert(worldMatrix, worldNormalMatrix);
    worldNormalMatrix.transpose();
    this.shaderData.setMatrix(SketchRenderer._worldNormalProp, worldNormalMatrix);
    super._render(context);
  }

  private _getWorldMatrix(): Matrix {
    // Reading the transform refreshes a lazily updated matrix even when we already hold its reference.
    const worldMatrix = (this.skin?.rootBone ?? this.entity).transform.worldMatrix;
    return this._worldMatrix ?? worldMatrix;
  }

  private _readBuffer(buffer: Buffer): ArrayBufferLike {
    // Align the CPU copy for all typed views, but read only the actual GPU allocation.
    const data = new ArrayBuffer(Math.ceil(buffer.byteLength / 4) * 4);
    buffer.getData(new Uint8Array(data, 0, buffer.byteLength));
    return data;
  }

  private _prepareTextures(mesh: ModelMesh) {
    if (!mesh?._primitive.indexBufferBinding || !mesh.getVertexElement(VertexAttribute.Position)) {
      throw new Error("SketchRenderer requires an uploaded, indexed mesh with positions.");
    }
    // Keep the current sketch intact until both GPU readbacks and uploads succeed.
    const vertices = this._createVerticesTexture(mesh);
    try {
      return { vertices, indices: this._createIndicesTexture(mesh) };
    } catch (error) {
      this._releaseDataTexture(vertices.texture);
      throw error;
    }
  }

  private _createDataTexture(width: number, height: number, pixels: Float32Array): Texture2D {
    const texture = new Texture2D(this.engine, width, height, TextureFormat.R32G32B32A32_SFloat, false, false);
    try {
      texture.filterMode = TextureFilterMode.Point;
      texture.setPixelBuffer(pixels);
    } catch (error) {
      texture.destroy();
      throw error;
    }
    // Cloning retains the texture field independently of the shader sampler.
    this._addResourceReferCount(texture, 1);
    return texture;
  }

  private _releaseDataTexture(texture: Texture2D): void {
    if (!texture) return;
    this._addResourceReferCount(texture, -1);
    texture.destroy();
  }

  private _createIndicesTexture(mesh: ModelMesh) {
    const { buffer, format } = mesh._primitive.indexBufferBinding;
    const IndexArray =
      format === IndexFormat.UInt8 ? Uint8Array : format === IndexFormat.UInt16 ? Uint16Array : Uint32Array;
    const indices = new IndexArray(this._readBuffer(buffer));
    const ranges = mesh.subMeshes.filter((range) => range.topology === MeshTopology.Triangles);
    const triangleCount = ranges.reduce((sum, range) => sum + Math.floor(range.count / 3), 0);

    const width = Math.max(1, Math.min(triangleCount, SketchRenderer._MAX_TEXTURE_ROWS));
    const height = Math.max(1, Math.ceil(triangleCount / SketchRenderer._MAX_TEXTURE_ROWS));
    const pixels = new Float32Array(width * height * 4);
    let dst = 0;
    for (const { start, count } of ranges) {
      for (let i = start; i + 2 < start + count; i += 3) {
        pixels[dst] = indices[i];
        pixels[dst + 1] = indices[i + 1];
        pixels[dst + 2] = indices[i + 2];
        dst += 4;
      }
    }

    return { texture: this._createDataTexture(width, height, pixels), indexCount: triangleCount * 3 };
  }

  private _createVerticesTexture(mesh: ModelMesh) {
    const { vertexCount, vertexBufferBindings } = mesh;
    if (!Number.isSafeInteger(vertexCount) || vertexCount <= 0) {
      throw new RangeError("SketchRenderer requires a positive integer vertex count.");
    }
    const elements: [VertexElement, number][] = [];
    let componentCount = 0;
    for (const [attribute, components] of SketchRenderer._attributes) {
      const element = mesh.getVertexElement(attribute);
      if (element) {
        if (!vertexBufferBindings[element.bindingIndex]) throw new Error(`Missing vertex buffer for ${attribute}.`);
        elements.push([element, components]);
        componentCount += components;
      }
    }

    const texels = Math.ceil(componentCount / 4);
    const width = Math.min(vertexCount, SketchRenderer._MAX_TEXTURE_ROWS) * texels;
    const height = Math.ceil(vertexCount / SketchRenderer._MAX_TEXTURE_ROWS);
    const pixels = new Float32Array(width * height * 4);
    const buffers: ArrayBufferLike[] = [];
    let dstOffset = 0;
    for (const [element, components] of elements) {
      const { bindingIndex, offset, _formatMetaInfo } = element;
      const { buffer, stride } = vertexBufferBindings[bindingIndex];
      const source = (buffers[bindingIndex] ??= this._readBuffer(buffer));
      const { type, size, normalized, normalizedScaleFactor } = _formatMetaInfo;
      const data = mesh._getVertexTypedArray(source, type);
      // WebGL uses tightly packed source elements when stride is zero.
      const byteStride = stride || size * data.BYTES_PER_ELEMENT;
      const count = Math.min(size, components);
      for (let i = 0; i < vertexCount; i++) {
        const src = (offset + i * byteStride) / data.BYTES_PER_ELEMENT;
        const dst = dstOffset + i * texels * 4;
        for (let j = 0; j < count; j++) {
          const value = data[src + j];
          pixels[dst + j] = normalized ? Math.max(-1, value * normalizedScaleFactor) : value;
        }
        // Match WebGL's default fourth component for a shorter input vector.
        if (components === 4 && size < 4) pixels[dst + 3] = 1;
      }
      dstOffset += components;
    }

    return { texture: this._createDataTexture(width, height, pixels), vertexCount, texels };
  }
}
