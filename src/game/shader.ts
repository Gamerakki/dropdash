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

export const windUniforms = { uWindTime: { value: 0 } };

/**
 * Gentle wind flutter for foliage. Chain AFTER applyCurvedWorld so both vertex patches compose.
 */
export function applyWind<T extends THREE.Material>(material: T, amp = 0.08): T {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${prevKey()}_wind`;
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer);
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
transformed.x += sin(uWindTime * 1.7 + position.y * 1.9 + position.z * 1.3) * ${amp.toFixed(3)} * (0.6 + position.y * 0.2);
transformed.z += cos(uWindTime * 1.3 + position.x * 1.7 + position.y * 1.1) * ${(amp * 0.7).toFixed(3)};`
      );
  };
  material.needsUpdate = true;
  return material;
}
