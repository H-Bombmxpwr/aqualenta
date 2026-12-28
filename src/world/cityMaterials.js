// What the city is painted with: one material for all the house fronts, one for everything plain, and so on, each a
// three.js Lambert with a few lines added to its shader.
//
// All of them share the same light (`daylight`): a wall in the shade gets some of the sun back off the sunlit wall across
// the canal, warmed by its plaster, and corners the sky hardly reaches (under the eaves, at the foot of a wall: color.js
// `nook`) are a little darker. Both cost next to nothing, so every graphics setting has them. What only High and Ultra
// have is on the house fronts: worn plaster, damp by the water, and glass that mirrors the sky.
import * as THREE from 'three';

const replace = (src, at, add) => src.replace(`#include <${at}>`, `#include <${at}>\n${add}`);

/** the light every part of the city shares */
function daylight(sh) {
  sh.fragmentShader = replace(sh.fragmentShader, 'lights_fragment_end', `
    reflectedLight.indirectDiffuse *= vColor.a;
    reflectedLight.directDiffuse *= 0.45 + 0.55 * vColor.a;
    #if NUM_DIR_LIGHTS > 0
      float turned = max(0.0, -dot(normal, directionalLights[0].direction)); // (how far it faces away from the sun)
      reflectedLight.indirectDiffuse += BRDF_Lambert(diffuseColor.rgb) * directionalLights[0].color * vec3(1.0, 0.84, 0.66) * (0.42 * turned * vColor.a);
    #endif`);
}

function lambert(name, o, patch) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
  m.onBeforeCompile = (sh) => { daylight(sh); patch?.(sh); };
  m.customProgramCacheKey = () => `city-${name}`; // (or they'd all be taken for the same one)
  return m;
}

/**
 * @param tex { map, bump, glass, wear } (textures.js)
 * @returns { mats, fine(on): High's extras, night(n): 0..1, sky(sky, fog): the colours in the windows, cloth, afloat: uniforms }
 */
export function cityMaterials(tex) {
  const windowU = {
    uGlass: { value: tex.glass }, uWear: { value: tex.wear }, uNight: { value: 0 },
    uSky: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() },
  };
  const clothU = { uTime: { value: 0 }, uWind: { value: 0.3 } }, afloatU = { uTide: { value: 0 } };

  function facade(sh) {
    Object.assign(sh.uniforms, windowU);
    sh.vertexShader = replace(replace(sh.vertexShader, 'common', 'varying float vWY;'), 'begin_vertex', 'vWY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = replace(sh.fragmentShader, 'common', `
      uniform sampler2D uGlass, uWear;
      uniform float uNight;
      uniform vec3 uSky, uHaze;
      varying float vWY;`);
    // The plaster: big soft patches of it lighter and darker, some worn through to the brick, and damp up from the
    // water. Laid by where it is on the wall and by the house's own colour, so no two bays or houses match
    sh.fragmentShader = replace(sh.fragmentShader, 'color_fragment', `
      float pane = texture2D(uGlass, vMapUv).r;
      #ifdef CITY_FINE
        float house = vColor.r * 5.3 + vColor.g * 11.7 + vColor.b * 3.1;
        vec2 w = vec2(vMapUv.x * 0.19 + house, vWY * 0.06 + house * 0.7);
        float broad = texture2D(uWear, w).r, close = texture2D(uWear, w * 4.3).r, wall = smoothstep(0.5, 0.72, sampledDiffuseColor.g); // (the plaster: not the glass, the shutters or a door)
        diffuseColor.rgb *= mix(1.0, 0.74 + 0.52 * broad, wall);
        float bare = smoothstep(0.66, 0.74, broad * 0.72 + close * 0.36) * wall;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.47, 0.2, 0.12) * (0.6 + 0.7 * close), bare * 0.6);
        float damp = (1.0 - smoothstep(0.1, 1.1 + 1.5 * broad, vWY)) * wall;
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.56, 0.46), damp * 0.75);
        diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.5, 0.8, texture2D(uWear, vec2(vMapUv.x * 1.7 + house, vWY * 0.045)).r) * wall; // (rain down it)
      #endif`);
    // After dark a random share of the windows glow warm, more of them as the evening goes on: which ones comes from
    // the bay, the floor and the house's tint, so the pattern holds still and differs house to house
    sh.fragmentShader = replace(sh.fragmentShader, 'emissivemap_fragment', `
      if (pane > 0.1) {
        float bay = floor(vMapUv.x), fl = floor(vWY / 3.3);
        float hs = fract(sin(dot(vec3(bay, fl, floor(vColor.r * 97.0 + vColor.g * 13.0 + vColor.b * 5.0)), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float lit = step(hs, 0.34 * uNight) * step(vMapUv.y, 0.75); // (not row 0: ground-floor doors stay dark)
        vec3 warm = mix(vec3(1.0, 0.5, 0.18), vec3(1.0, 0.7, 0.38), fract(hs * 7.31));
        totalEmissiveRadiance += smoothstep(0.35, 0.8, pane) * lit * warm * 0.85 * smoothstep(0.0, 0.4, uNight);
        #ifdef CITY_FINE
          // the glass: the sky in it, more of it the more aslant you look; curtains drawn behind some
          vec3 toEye = normalize(vViewPosition), up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          float slant = 1.0 - clamp(dot(normalize(vNormal), toEye) * (gl_FrontFacing ? 1.0 : -1.0), 0.0, 1.0);
          float high = dot(reflect(-toEye, normalize(vNormal)), up);
          vec3 seen = mix(uHaze * 0.35, mix(uHaze, uSky, smoothstep(0.1, 0.7, high)), smoothstep(-0.15, 0.2, high));
          float glazed = smoothstep(0.3, 0.7, pane) * step(vMapUv.y, 0.75);
          totalEmissiveRadiance += seen * glazed * (0.07 + 0.8 * pow(slant, 4.0)) * (1.0 - lit);
          diffuseColor.rgb += vec3(0.24, 0.22, 0.18) * glazed * step(0.72, fract(hs * 3.7)) * step(0.17, abs(fract(vMapUv.x) - 0.5) * 2.2);
        #endif
      }`);
  }

  // washing on the lines: each piece swings from the line, the hem most, and harder in the wind (aHang: m below the
  // line, aPh: its own phase)
  function cloth(sh) {
    Object.assign(sh.uniforms, clothU);
    sh.vertexShader = replace(replace(sh.vertexShader, 'common', 'attribute float aHang;\nattribute float aPh;\nuniform float uTime;\nuniform float uWind;'), 'begin_vertex', `
      float sw = sin(uTime * (1.3 + uWind * 1.6) + aPh + position.x * 0.15) * (0.25 + uWind)
               + sin(uTime * 3.1 + aPh * 2.0) * 0.12 * uWind;
      transformed.x += sw * aHang * 0.35;
      transformed.z += sw * aHang * 0.35 * 0.6;
      transformed.y += abs(sw) * aHang * 0.08;`);
  }

  // the docks' pontoons ride on the tide (as the moored boats beside them do): lifted by the water level in the shader,
  // so the cells' geometry stays built once. A vertex held fast (aHeld 1: a gangway's head) stays put
  function afloat(sh) {
    Object.assign(sh.uniforms, afloatU);
    sh.vertexShader = replace(replace(sh.vertexShader, 'common', 'attribute float aHeld;\nuniform float uTide;'), 'begin_vertex', 'transformed.y += uTide * (1.0 - aHeld);');
  }

  const both = { side: THREE.DoubleSide };
  const mats = {
    facade: lambert('facade', { map: tex.map }, facade),
    plain: lambert('plain', both),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.2, 1.8, 1.3) }),
    terrain: lambert('terrain', {}),
    cloth: lambert('cloth', both, cloth),
    afloat: lambert('afloat', both, afloat),
  };

  return {
    mats, cloth: clothU, afloat: afloatU,
    /** High and Ultra: stucco relief and recessed windows by a bump map, worn plaster, damp, and glass with the sky in it */
    fine(on) {
      const m = mats.facade;
      if (!!m.bumpMap === on) return;
      m.bumpMap = on ? tex.bump : null;
      m.bumpScale = 2.2;
      m.defines = on ? { CITY_FINE: '' } : {};
      m.needsUpdate = true;
    },
    night(n) { windowU.uNight.value = n; },
    sky(sky, haze) { windowU.uSky.value.copy(sky); windowU.uHaze.value.copy(haze); },
  };
}
