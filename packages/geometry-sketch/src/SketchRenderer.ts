import {
  Buffer,
  Entity,
  IndexFormat,
  Matrix,
  MeshTopology,
  ModelMesh,
  ShaderProperty,
  SkinnedMeshRenderer,
  SubMesh,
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

  private readonly _triangleSubMesh = new SubMesh();
  private readonly _lineSubMesh = new SubMesh(0, 0, MeshTopology.Lines);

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
    if (value !== this._targetMesh) {
      this._destroy();
      this._targetMesh = value;
      this._uploadVerticesBuffer(value);
      this._uploadIndicesBuffer(value);

      this._updateTriangleSubMesh(value);
      this._updateLineSubMesh(value);
      for (let i = 0; i < 4; i++) {
        this.setSketchMode(i, this._showState[i]);
      }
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
    this.mesh = new ModelMesh(engine);
    this._wireframeMaterial = new WireframeMaterial(engine);
    this._normalMaterial = new NormalMaterial(engine);
    this._tangentMaterial = new TangentMaterial(engine);
    this._biTangentMaterial = new BiTangentMaterial(engine);

    this.mesh.addSubMesh(this._triangleSubMesh); // wireframe
    this.mesh.addSubMesh(this._lineSubMesh); // normal
    this.mesh.addSubMesh(this._lineSubMesh); // tangent
    this.mesh.addSubMesh(this._lineSubMesh); // bi-tangent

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

  override update(deltaTime: number) {
    super.update(deltaTime);
    const worldMatrix = this._worldMatrix;
    if (worldMatrix) {
      const worldNormalMatrix = this._worldNormalMatrix;
      Matrix.invert(worldMatrix, worldNormalMatrix);
      worldNormalMatrix.transpose();
      this.shaderData.setMatrix(SketchRenderer._worldNormalProp, worldNormalMatrix);
    }
  }

  private _readBuffer(buffer: Buffer): ArrayBufferLike {
    if (buffer.readable) return buffer.data.buffer;
    const bytes = new Uint8Array(buffer.byteLength);
    buffer.getData(bytes);
    return bytes.buffer;
  }

  private _createDataTexture(width: number, height: number, pixels: Float32Array): Texture2D {
    const texture = new Texture2D(this.engine, width, height, TextureFormat.R32G32B32A32_SFloat, false, false);
    texture.filterMode = TextureFilterMode.Point;
    texture.setPixelBuffer(pixels);
    return texture;
  }

  private _uploadIndicesBuffer(mesh: ModelMesh) {
    const { buffer, format } = mesh._primitive.indexBufferBinding;
    const IndexArray =
      format === IndexFormat.UInt8 ? Uint8Array : format === IndexFormat.UInt16 ? Uint16Array : Uint32Array;
    const indices = new IndexArray(this._readBuffer(buffer));
    const triangleCount = indices.length / 3;
    const width = Math.min(triangleCount, SketchRenderer._MAX_TEXTURE_ROWS);
    const height = Math.ceil(triangleCount / SketchRenderer._MAX_TEXTURE_ROWS);
    const pixels = new Float32Array(width * height * 4);
    for (let i = 0; i < triangleCount; i++) {
      for (let j = 0; j < 3; j++) {
        pixels[i * 4 + j] = indices[i * 3 + j];
      }
    }

    this._indicesTexture = this._createDataTexture(width, height, pixels);
    this.shaderData.setTexture(SketchRenderer._indicesSamplerProp, this._indicesTexture);
    this.shaderData.setFloat(SketchRenderer._indicesTextureWidthProp, width);
    this.shaderData.setFloat(SketchRenderer._indicesTextureHeightProp, height);
  }

  private _uploadVerticesBuffer(mesh: ModelMesh) {
    const { vertexCount, vertexBufferBindings } = mesh;
    const elements: [VertexElement, number][] = [];
    let componentCount = 0;
    for (const [attribute, components, macro] of SketchRenderer._attributes) {
      const element = mesh.getVertexElement(attribute);
      if (element) {
        if (macro) this.shaderData.enableMacro(macro);
        elements.push([element, components]);
        componentCount += components;
      } else if (macro) {
        this.shaderData.disableMacro(macro);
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
      const count = Math.min(size, components);
      for (let i = 0; i < vertexCount; i++) {
        const src = (offset + i * stride) / data.BYTES_PER_ELEMENT;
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

    this.shaderData.enableMacro("ELEMENT_COUNT", texels.toString());
    this._verticesTexture = this._createDataTexture(width, height, pixels);
    this.shaderData.setTexture(SketchRenderer._verticesSamplerProp, this._verticesTexture);
    this.shaderData.setFloat(SketchRenderer._verticesTextureWidthProp, width);
    this.shaderData.setFloat(SketchRenderer._verticesTextureHeightProp, height);
  }

  private _updateLineSubMesh(mesh: ModelMesh) {
    this._lineSubMesh.count = mesh.vertexCount * 2;
  }

  private _updateTriangleSubMesh(mesh: ModelMesh) {
    let triangleCount = 0;
    const subMeshes = mesh.subMeshes;
    for (let i = 0; i < subMeshes.length; i++) {
      const subMesh = subMeshes[i];
      triangleCount += subMesh.count;
    }
    this._triangleSubMesh.count = triangleCount;
  }

  private _destroy() {
    this._indicesTexture && this._indicesTexture.destroy();
    this._verticesTexture && this._verticesTexture.destroy();
  }
}
