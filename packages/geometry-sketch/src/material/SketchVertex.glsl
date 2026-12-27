#include "./GeometryTextureVert.glsl"

vec4 position = vec4(POSITION, 1.0);
#if defined(RENDERER_HAS_SKIN) && defined(SKETCH_HAS_WEIGHT) && defined(SKETCH_HAS_JOINT)
  #define SKETCH_HAS_SKIN
  // The draw mesh has no vertex attributes. Skin the vertex fetched from the texture.
  Attributes attributes;
  attributes.WEIGHTS_0 = WEIGHTS_0;
  attributes.JOINTS_0 = JOINTS_0;
  mat4 skinMatrix = getSkinMatrix(attributes);
  position = skinMatrix * position;
#endif

gl_Position = u_worldMatrix * position;
