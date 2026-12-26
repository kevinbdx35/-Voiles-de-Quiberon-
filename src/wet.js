// Toile et vêtements mouillés : la matière fonce, brille, et des gouttes y restent accrochées.
import * as THREE from 'three';

/** @param wet {value: 0..1}, partagé entre les matériaux d'une même partie du bateau */
function soak(material, wet) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = wet;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDrop;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_MAP
          vDrop = vec3(uv * vec2(30.0, 44.0), 0.0); // la toile se déforme : les gouttes suivent son dessin
        #else
          vDrop = position * 26.0;
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDrop;\nuniform float uWet;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec3 bead = vec3(0.0);
        float soaked = 1.0;
        if (uWet > 0.01) {
          // Plaques plus ou moins imbibées, puis gouttes.
          float patches = 0.5 + 0.5 * sin(vDrop.x * 0.37 + sin(vDrop.y * 0.21) * 1.7) * sin(vDrop.y * 0.29 + sin(vDrop.x * 0.17 + vDrop.z * 0.3) * 2.1);
          soaked = 1.0 - uWet * (0.16 + 0.2 * smoothstep(0.35, 0.65, patches));
          roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.34), uWet * 0.8);
          vec3 cell = floor(vDrop);
          vec3 h = fract(sin(vec3(dot(cell, vec3(127.1, 311.7, 74.7)), dot(cell, vec3(269.5, 183.3, 246.1)), dot(cell, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
          vec3 o = fract(vDrop) - 0.5 - (h - 0.5) * 0.5;
          float close = 1.0 - smoothstep(0.25, 0.7, length(fwidth(vDrop)));
          float drop = smoothstep(0.24, 0.14, length(o)) * step(1.0 - uWet * 0.55, h.x) * close;
          bead = o * drop;
          roughnessFactor = mix(roughnessFactor, 0.07, drop);
          soaked *= 1.0 - 0.3 * drop * smoothstep(-0.12, 0.16, o.y); // une goutte est sombre en haut, claire en bas
          diffuseColor.rgb *= soaked;
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= soaked;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + vec3(bead.xy + bead.z, 0.0) * 3.2);');
  };
  material.customProgramCacheKey = () => 'wet';
}

export function soakAll(object, wet) {
  object?.traverse((o) => {
    for (const m of [o.material].flat()) if (m instanceof THREE.MeshStandardMaterial && m.metalness < 0.3) soak(m, wet);
  });
}
