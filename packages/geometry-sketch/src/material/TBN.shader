Shader "tbnShader" {
  SubShader "Default" {
    Pass "Forward" {
      VertexShader = vert;
      FragmentShader = frag;

      #include "ShaderLibrary/Common/Common.glsl"
      #include "ShaderLibrary/Common/Transform.glsl"
      #include "ShaderLibrary/Common/Attributes.glsl"
      #include "ShaderLibrary/Skin/Skin.glsl"

      float u_lineScale;
      mat4 u_worldMatrix;
      mat4 u_worldNormal;

      #include "./GeometryTextureDefine.glsl"

      void vert() {
        int pointIndex = gl_VertexID / 2;
        #include "./SketchVertex.glsl"

        if (gl_VertexID % 2 == 1) {
          mat3 normalMatrix = mat3(u_worldNormal);
          #ifdef SKETCH_HAS_SKIN
            normalMatrix *= transpose(inverse(mat3(skinMatrix)));
          #endif
          #if defined(SHOW_NORMAL) && defined(SKETCH_HAS_NORMAL)
            gl_Position.xyz += normalize(normalMatrix * NORMAL) * u_lineScale;
          #elif defined(SHOW_TANGENT) && defined(SKETCH_HAS_TANGENT)
            gl_Position.xyz += normalize(normalMatrix * TANGENT.xyz) * u_lineScale;
          #elif defined(SHOW_BITANGENT) && defined(SKETCH_HAS_TANGENT) && defined(SKETCH_HAS_NORMAL)
            vec3 bitangent = cross(normalMatrix * NORMAL, normalMatrix * TANGENT.xyz) * TANGENT.w;
            gl_Position.xyz += normalize(bitangent) * u_lineScale;
          #endif
        }
        gl_Position = camera_VPMat * gl_Position;
      }

      vec4 material_BaseColor;

      void frag() {
        gl_FragColor = material_BaseColor;
      }
    }
  }
}
