import type * as THREE from 'three';

export const worldCurveUniforms = {
  uCurveX: { value: 0 },
  uCurveY: { value: -0.00052 },
};

/**
 * Applies the curved horizon displacement BEYOND the foreground shadow zone
 * (depth > 22m) so directional PCFSoftShadowMap angled shadows remain
 * razor-accurate under the courier, vehicles, buildings, and trees while
 * the distant city still curves smoothly toward the horizon.
 */
export function applyCurvedWorld<T extends THREE.Material>(material: T): T {
  material.customProgramCacheKey = () => 'dropdash_curved_world_v2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCurveX = worldCurveUniforms.uCurveX;
    shader.uniforms.uCurveY = worldCurveUniforms.uCurveY;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
uniform float uCurveX;
uniform float uCurveY;`
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
float ddDepth = max( 0.0, -mvPosition.z - 22.0 );
mvPosition.x += ddDepth * ddDepth * uCurveX;
mvPosition.y += ddDepth * ddDepth * uCurveY;
gl_Position = projectionMatrix * mvPosition;`
    );
  };
  material.needsUpdate = true;
  return material;
}
