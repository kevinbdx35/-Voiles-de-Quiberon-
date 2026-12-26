import * as THREE from 'three';

/** Matériau terrestre avec perspective aérienne accordée au ciel. */
export function hazeMaterial(sky, extra = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.5, ...extra });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uHaze: sky.uniforms.uHorizon, uMist: sky.uniforms.uMist });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHazeDist;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHazeDist = length(mvPosition.xyz);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHazeDist;\nuniform vec3 uHaze;\nuniform float uMist;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, 1.0 - exp(-pow(vHazeDist * 0.00036 * uMist, 1.15)));');
  };
  m.customProgramCacheKey = () => 'haze';
  return m;
}
