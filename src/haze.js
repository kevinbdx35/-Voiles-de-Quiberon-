import * as THREE from 'three';
import { CLOUD_GLSL } from './sky.js';

/** Sable et roches près de l'eau. vGround.y est la hauteur au-dessus de la mer, uTide le niveau de la marée. */
const SURFACES = {
  // Bande mouillée, puis va-et-vient de la dernière vague avec son liseré d'écume. Même rythme que le shader de l'eau.
  sand: /* glsl */ `
    float grain = texture2D(uClouds, vGround.xz * 0.11).g;
    // Herbe : sa limite suit un bruit au lieu de se fondre sur toute une maille du relief.
    float ragged = grain * 0.6 + texture2D(uClouds, vGround.xz * 0.37).g * 0.4;
    float sward = smoothstep(0.4, 0.6, vTurf.a * 1.6 - 0.3 + (ragged - 0.5) * 0.6);
    diffuseColor.rgb = mix(diffuseColor.rgb, vTurf.rgb, sward);
    // Rues et parkings du bourg : la carte garde la distance au bord de la chaussée, 0,5 sur le bord. Rien sous la laisse de haute mer.
    vec2 lane = (vGround.xz - uRoadRect.xy) * uRoadRect.zw;
    float kerb = texture2D(uRoads, lane).r;
    float edge = clamp(fwidth(kerb), 0.02, 0.2);
    float tarmac = min(lane.x, lane.y) > 0.0 && max(lane.x, lane.y) < 1.0 ? smoothstep(0.5 - edge, 0.5 + edge, kerb) * smoothstep(2.4, 2.9, vGround.y + uTide) : 0.0;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.2, 0.195) * (0.9 + grain * 0.2), tarmac);
    float level = 0.1 - 0.1 * sin(uTime * 0.8 + vGround.z * 0.07 + vGround.x * 0.05) + (grain - 0.5) * 0.14;
    float soaked = smoothstep(0.62, 0.26, vGround.y + (grain - 0.5) * 0.3);
    float film = smoothstep(level + 0.012, level - 0.02, vGround.y);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.56, 0.52, 0.47), soaked);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.24, 0.21), film * 0.16);
    float fine = texture2D(uClouds, vGround.xz * 0.31).g;
    float lace = smoothstep(0.3, 0.6, fine);
    diffuseColor.rgb *= 1.0 + ((fine - 0.45) * 0.3 + (grain - 0.45) * 0.26) * smoothstep(1.2, 4.0, vGround.y);
    float froth = smoothstep(0.045, 0.0, abs(vGround.y - level)) * (0.35 + 0.65 * lace);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92), froth * 0.85);
    // Estran découvert : grandes plaques restées humides, plus sombres et luisantes, et rides de sable visibles de près.
    // vGround.y + uTide est la hauteur du sol par rapport à la mi-marée : au-dessus de la laisse de haute mer, le sable reste uni.
    float strand = smoothstep(2.2, 1.2, vGround.y + uTide) * (1.0 - sward);
    float damp = strand * smoothstep(0.42, 0.68, texture2D(uClouds, vGround.xz * 0.019).g * 0.7 + fine * 0.3);
    float ripple = sin((vGround.x * 0.82 + vGround.z * 0.57) * 5.2 + grain * 9.0) * smoothstep(70.0, 12.0, vHazeDist);
    diffuseColor.rgb *= 1.0 - damp * 0.2 + strand * ripple * 0.045;
    // Au pied des blocs de granit : sable resté dans l'ombre et l'humidité.
    vec2 foot = (vGround.xz - uContactRect.xy) * uContactRect.zw;
    float contact = min(foot.x, foot.y) > 0.0 && max(foot.x, foot.y) < 1.0 ? texture2D(uContact, foot).r : 0.0;
    diffuseColor.rgb *= 1.0 - contact * (0.34 + 0.12 * fine);
    float gloss = max(max(soaked * 0.45, film * 0.75), damp * 0.4) * (1.0 - froth);`,
  // Étagement de la roche bretonne : goémon, bande noire, granit nu, puis lichen jaune hors d'atteinte des vagues.
  rock: /* glsl */ `
    float grain = texture2D(uClouds, vGround.xz * 0.083 + vGround.y * 0.11).g;
    float speck = texture2D(uClouds, vGround.xz * 0.9 - vGround.y * 0.7).g;
    float band = vGround.y + uTide + (grain - 0.5) * 1.1;
    diffuseColor.rgb *= 0.78 + speck * 0.44;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.29, 0.05), smoothstep(2.3, 3.0, band) * smoothstep(0.52, 0.68, speck) * 0.7);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.037, 0.036), smoothstep(0.7, 1.0, band) * smoothstep(2.0, 1.4, band) * 0.68);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.045, 0.043, 0.014), vec3(0.13, 0.1, 0.025), speck), smoothstep(1.0, 0.55, band) * 0.9);
    float soaked = smoothstep(0.55, 0.1, vGround.y + (grain - 0.5) * 0.4);
    diffuseColor.rgb *= 1.0 - 0.4 * soaked;
    float gloss = soaked * 0.3;`,
};

/** Matériau terrestre avec perspective aérienne accordée au ciel et ombres des nuages. @param surface 'sand', 'rock' ou null @param more uniformes propres à la surface */
export function hazeMaterial(sky, extra = {}, surface = null, more = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.5, ...extra });
  m.onBeforeCompile = (sh) => {
    const { uHorizon, uMist, uClouds, uCloudShift, uCloudShade, uCover, uTime, uTide } = sky.uniforms;
    Object.assign(sh.uniforms, { uHaze: uHorizon, uMist, uClouds, uCloudShift, uCloudShade, uCover, uTime, uTide }, more);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHazeDist;\nvarying vec3 vGround;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vHazeDist = length(mvPosition.xyz);
        vec4 ground = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          ground = instanceMatrix * ground;
        #endif
        vGround = (modelMatrix * ground).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying float vHazeDist;
        varying vec3 vGround;
        uniform vec3 uHaze;
        uniform float uMist;
        uniform float uTime;
        uniform float uTide;
        uniform sampler2D uClouds;
        ${CLOUD_GLSL}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        gl_FragColor.rgb *= cloudShade(vGround.xz);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, 1.0 - exp(-pow(vHazeDist * 0.00036 * uMist, 1.15)));`);
    if (surface === 'sand') {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 turf;\nvarying vec4 vTurf;').replace('#include <project_vertex>', '#include <project_vertex>\nvTurf = turf;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTurf;\nuniform sampler2D uContact;\nuniform vec4 uContactRect;\nuniform sampler2D uRoads;\nuniform vec4 uRoadRect;');
    }
    if (surface) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${SURFACES[surface]}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= 1.0 - gloss;');
    }
  };
  m.customProgramCacheKey = () => `haze-${surface}`;
  return m;
}
