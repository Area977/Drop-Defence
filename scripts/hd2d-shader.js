/* Drop Defence — PixiJS v8 WebGL HD-2D Atmospheric Post-Processing Filter
 * Uses PixiJS v8 GLSL ES 1.00 filter convention (compatible with WebGL1 & WebGL2):
 * - Warm-cool HD-2D filmic split-tone color grading & subtle S-curve contrast
 * - Subtle edge tilt-shift softness on extreme top sky edge (keeping castle razor sharp)
 * - Real-time radial shockwave refraction ripple on heavy explosions & boss impacts
 * - Dynamic biome ambient tinting + lightning flash + crimson core-danger vignette
 */
(function (global) {
  'use strict';

  const VERTEX_SRC = `
    attribute vec2 aPosition;
    varying vec2 vTextureCoord;

    uniform vec4 uInputSize;
    uniform vec4 uOutputFrame;
    uniform vec4 uOutputTexture;

    vec4 filterVertexPosition(void) {
      vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
      position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
      position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
      return vec4(position, 0.0, 1.0);
    }

    vec2 filterTextureCoord(void) {
      return aPosition * (uOutputFrame.zw * uInputSize.zw);
    }

    void main(void) {
      gl_Position = filterVertexPosition();
      vTextureCoord = filterTextureCoord();
    }
  `;

  const FRAGMENT_SRC = `
    precision highp float;

    varying vec2 vTextureCoord;

    uniform sampler2D uTexture;
    uniform vec4 uInputSize;
    uniform vec4 uOutputFrame;

    uniform float uTime;
    uniform vec4 uShock;     // xy: uv center, z: radius (0..1), w: strength
    uniform vec4 uGrade;     // rgb: biome ambient tint, w: lightning flash (0..1)
    uniform vec4 uDanger;    // x: red vignette (0..1), y: tiltShift strength, z: aspect, w: unused

    vec3 splitTone(vec3 col) {
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 curved = mix(col, col * col * (3.0 - 2.0 * col), 0.16);
      vec3 shadows = vec3(0.93, 0.96, 1.10);
      vec3 highlights = vec3(1.07, 1.03, 0.95);
      vec3 tint = mix(shadows, highlights, smoothstep(0.15, 0.85, lum));
      return curved * tint * uGrade.rgb;
    }

    void main(void) {
      vec2 uv = vTextureCoord;
      vec2 screenUv = uv * (uInputSize.xy / max(uOutputFrame.zw, vec2(1.0)));

      // Radial shockwave refraction ripple on explosions / core hits
      if (uShock.w > 0.001) {
        vec2 delta = screenUv - uShock.xy;
        delta.x *= uDanger.z;
        float dist = length(delta);
        float band = exp(-pow((dist - uShock.z) * 26.0, 2.0));
        vec2 dir = dist > 0.0001 ? normalize(delta) : vec2(0.0);
        dir.x /= max(uDanger.z, 0.25);
        uv += dir * band * uShock.w * 0.014;
      }

      vec4 base = texture2D(uTexture, uv);

      // Subtle chromatic edge split only inside active shockwave ring
      if (uShock.w > 0.05) {
        vec2 delta = screenUv - uShock.xy;
        delta.x *= uDanger.z;
        float dist = length(delta);
        float ring = exp(-pow((dist - uShock.z) * 24.0, 2.0)) * uShock.w;
        if (ring > 0.01) {
          vec2 ca = vec2(ring * 0.003, 0.0);
          base.r = texture2D(uTexture, uv + ca).r;
          base.b = texture2D(uTexture, uv - ca).b;
        }
      }

      // Very gentle tilt-shift depth softness ONLY at far top sky strip
      float topBlur = smoothstep(0.22, 0.0, screenUv.y) * uDanger.y;
      if (topBlur > 0.01) {
        vec2 px = uInputSize.zw * (1.4 * topBlur);
        vec4 b = base * 0.4;
        b += texture2D(uTexture, uv + vec2(px.x, 0.0)) * 0.15;
        b += texture2D(uTexture, uv - vec2(px.x, 0.0)) * 0.15;
        b += texture2D(uTexture, uv + vec2(0.0, px.y)) * 0.15;
        b += texture2D(uTexture, uv - vec2(0.0, px.y)) * 0.15;
        base = mix(base, b, topBlur * 0.65);
      }

      vec3 col = splitTone(base.rgb);

      // Lightning sky flash
      col += vec3(0.72, 0.86, 1.0) * (uGrade.w * 0.35);

      // Soft cinematic optical vignette
      vec2 vPos = screenUv * 2.0 - 1.0;
      float vig = 1.0 - dot(vPos * vec2(0.55, 0.65), vPos * vec2(0.55, 0.65)) * 0.24;
      col *= clamp(vig, 0.74, 1.0);

      // Crimson danger vignette pulse on core hit / low HP
      if (uDanger.x > 0.005) {
        float edge = smoothstep(0.45, 1.25, length(vPos));
        col = mix(col, vec3(0.95, 0.12, 0.22), edge * uDanger.x * 0.62);
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), base.a);
    }
  `;

  function createHD2DFilter(PIXI) {
    if (!PIXI || !PIXI.Filter || !PIXI.GlProgram) return null;
    try {
      const glProgram = PIXI.GlProgram.from({
        vertex: VERTEX_SRC,
        fragment: FRAGMENT_SRC,
      });
      const filter = new PIXI.Filter({
        glProgram,
        resources: {
          hd2dUniforms: {
            uTime: { value: 0, type: 'f32' },
            uShock: { value: new Float32Array([0.5, 0.5, 0, 0]), type: 'vec4<f32>' },
            uGrade: { value: new Float32Array([0.92, 0.96, 1.08, 0]), type: 'vec4<f32>' },
            uDanger: { value: new Float32Array([0, 0.55, 1.0, 0]), type: 'vec4<f32>' },
          },
        },
      });
      filter.padding = 0;
      return filter;
    } catch (err) {
      console.warn('HD2D post-process filter unavailable, continuing without it:', err);
      return null;
    }
  }

  global.DD_HD2D_SHADER = { createHD2DFilter };
})(window);
