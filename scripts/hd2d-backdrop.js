/* Drop Defence — HD-2D Multi-Layer Parallax Diorama & Wave Atmosphere System
 * Renders true Bayer-dithered twilight/storm/blood-moon skies, distant Gothic
 * citadel silhouettes, mid-ground ruined aqueducts & pines, and deep arched
 * fortress stone foundations below groundY (eliminating the empty bottom void).
 */
(function (global) {
  'use strict';

  const BIOMES = [
    {
      id: 'twilight',
      name: '月夜暮色',
      sky: ['#070916', '#0d1229', '#161b3d', '#222652', '#312c5e', '#463466', '#5e3d6b'],
      horizonGlow: 'rgba(130, 96, 178, 0.24)',
      farMountain: '#1a1f40',
      farRim: '#323c6e',
      midRidge: '#11162e',
      midRim: '#252d54',
      mistColor: 0x7b92cc,
      mistAlpha: 0.14,
      ambientTint: [0.92, 0.96, 1.08],
      bloodMoon: false,
      rain: false,
      aurora: false,
      embers: false,
      lightning: false,
    },
    {
      id: 'bloodmoon',
      name: '血月圍城',
      sky: ['#12050c', '#210915', '#360e1f', '#4f152a', '#691d32', '#822839', '#993640'],
      horizonGlow: 'rgba(255, 72, 92, 0.28)',
      farMountain: '#29101d',
      farRim: '#5c2032',
      midRidge: '#1a0a14',
      midRim: '#421626',
      mistColor: 0xd44b62,
      mistAlpha: 0.18,
      ambientTint: [1.12, 0.88, 0.90],
      bloodMoon: true,
      rain: false,
      aurora: false,
      embers: true,
      lightning: false,
    },
    {
      id: 'dusk',
      name: '暮嵐壓境',
      sky: ['#0b0e1e', '#161b36', '#24264a', '#3b3054', '#5c3c56', '#854c54', '#ab6552'],
      horizonGlow: 'rgba(255, 168, 96, 0.28)',
      farMountain: '#21223d',
      farRim: '#4c466b',
      midRidge: '#16182c',
      midRim: '#333252',
      mistColor: 0xc99c7b,
      mistAlpha: 0.15,
      ambientTint: [1.06, 0.98, 0.92],
      bloodMoon: false,
      rain: false,
      aurora: false,
      embers: false,
      lightning: true,
    },
    {
      id: 'tempest',
      name: '雷暴攻城',
      sky: ['#050812', '#0b1224', '#121d38', '#1b2b4d', '#24375e', '#2d426b', '#384e78'],
      horizonGlow: 'rgba(107, 215, 255, 0.22)',
      farMountain: '#101a30',
      farRim: '#294066',
      midRidge: '#0a1122',
      midRim: '#1d2d4a',
      mistColor: 0x7cb7e8,
      mistAlpha: 0.19,
      ambientTint: [0.86, 0.96, 1.12],
      bloodMoon: false,
      rain: true,
      aurora: false,
      embers: false,
      lightning: true,
    },
    {
      id: 'astral',
      name: '星蝕終章',
      sky: ['#06081a', '#0c1130', '#16194a', '#232063', '#302975', '#2b4075', '#2b5e7a'],
      horizonGlow: 'rgba(92, 235, 200, 0.24)',
      farMountain: '#141a3b',
      farRim: '#2d4578',
      midRidge: '#0c1129',
      midRim: '#21335e',
      mistColor: 0x6bf0d8,
      mistAlpha: 0.16,
      ambientTint: [0.92, 1.05, 1.10],
      bloodMoon: false,
      rain: false,
      aurora: true,
      embers: true,
      lightning: false,
    },
  ];

  function getBiomeForWave(wave) {
    const w = Math.max(1, Number(wave) || 1);
    if (w % 15 === 0) return BIOMES[1]; // Final boss blood-moon
    if (w === 5) return BIOMES[1];
    if (w === 10) return BIOMES[3];
    if (w >= 11) return BIOMES[4];
    if (w >= 6) return BIOMES[2];
    return BIOMES[0];
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.floor(w));
    c.height = Math.max(2, Math.floor(h));
    return c;
  }

  // 4x4 Bayer ordered dithering threshold matrix for authentic pixel sky transitions
  const BAYER4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];

  function bakeSkyCanvas(w, h, groundY, biome) {
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;

    const bands = biome.sky;
    const skyH = Math.max(120, groundY + 16);
    const step = 3; // Crisp 3px pixel-art sky blocks
    for (let y = 0; y < skyH; y += step) {
      const t = (y / skyH) * (bands.length - 1);
      const idx = Math.min(bands.length - 2, Math.floor(t));
      const frac = t - idx;
      const colA = bands[idx];
      const colB = bands[idx + 1];
      g.fillStyle = colA;
      g.fillRect(0, y, w, step);
      if (frac > 0.06) {
        g.fillStyle = colB;
        const by = Math.floor(y / step) & 3;
        for (let x = 0; x < w; x += step) {
          const bx = Math.floor(x / step) & 3;
          if (frac * 16 > BAYER4[by][bx]) {
            g.fillRect(x, y, step, step);
          }
        }
      }
    }

    // Horizon atmospheric bloom wash
    const hGrad = g.createLinearGradient(0, groundY * 0.48, 0, groundY + 10);
    hGrad.addColorStop(0, 'rgba(0,0,0,0)');
    hGrad.addColorStop(1, biome.horizonGlow);
    g.fillStyle = hGrad;
    g.fillRect(0, Math.floor(groundY * 0.45), w, Math.ceil(groundY * 0.6));

    // Crisp multi-size constellation stars
    const starCount = biome.rain ? 18 : 68;
    for (let i = 0; i < starCount; i++) {
      const sx = Math.floor((((i * 197 + 43) % 997) / 997) * w);
      const sy = Math.floor((((i * 113 + 29) % 509) / 509) * (groundY * 0.56));
      const big = i % 9 === 0;
      g.fillStyle =
        i % 4 === 0 ? 'rgba(255, 240, 195, 0.85)' :
        i % 3 === 0 ? 'rgba(182, 224, 255, 0.72)' : 'rgba(225, 232, 255, 0.45)';
      if (big) {
        g.fillRect(sx, sy, 2, 2);
        g.fillStyle = 'rgba(255, 255, 255, 0.35)';
        g.fillRect(sx - 2, sy, 6, 2);
        g.fillRect(sx, sy - 2, 2, 6);
      } else {
        g.fillRect(sx, sy, 2, 2);
      }
    }

    // Dark subterranean fill below groundY
    g.fillStyle = '#0a0c17';
    g.fillRect(0, groundY, w, Math.max(2, h - groundY));
    return c;
  }

  function bakeFarLayerCanvas(w, h, groundY, biome) {
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;

    // Stepped pixel mountain silhouette (authentic jagged pixel steps, no smooth vector blobs!)
    const stepX = 6;
    const heights = [];
    for (let x = 0; x <= w + stepX; x += stepX) {
      const n =
        Math.sin(x * 0.0085 + 0.4) * 56 +
        Math.cos(x * 0.019 + 1.2) * 32 +
        Math.sin(x * 0.043) * 14;
      const py = Math.floor((groundY * 0.62 - n) / 4) * 4;
      heights.push([x, Math.max(40, Math.min(groundY - 24, py))]);
    }

    for (let i = 0; i < heights.length - 1; i++) {
      const [x, py] = heights[i];
      g.fillStyle = biome.farMountain;
      g.fillRect(x, py, stepX + 1, groundY - py);
      // Moonlight rim highlight on left-facing slopes
      if (i > 0 && heights[i - 1][1] > py) {
        g.fillStyle = biome.farRim;
        g.fillRect(x, py, stepX, 4);
      }
    }

    // Distant Gothic Cathedral Citadel silhouette perched on mountain ridge
    const castleX = Math.floor(w * 0.72);
    const castleBaseY = Math.floor(groundY * 0.66);
    const drawSpire = (cx, topY, bw) => {
      g.fillStyle = biome.farMountain;
      g.fillRect(cx - bw / 2, topY + 14, bw, groundY - topY);
      // Pointed pixel steeple
      for (let s = 0; s < 14; s += 2) {
        const sw = Math.max(2, Math.floor((s / 14) * bw));
        g.fillRect(cx - sw / 2, topY + s, sw, 2);
      }
      g.fillStyle = biome.farRim;
      g.fillRect(cx - bw / 2, topY + 14, 2, groundY - topY - 14);
      // Tiny warm distant castle windows
      g.fillStyle = 'rgba(255, 206, 112, 0.72)';
      g.fillRect(cx - 1, topY + 24, 2, 4);
      if (bw >= 14) {
        g.fillRect(cx - 4, topY + 34, 2, 4);
        g.fillRect(cx + 2, topY + 34, 2, 4);
      }
    };
    drawSpire(castleX - 24, castleBaseY - 46, 14);
    drawSpire(castleX, castleBaseY - 68, 20);
    drawSpire(castleX + 26, castleBaseY - 40, 14);
    g.fillStyle = biome.farMountain;
    g.fillRect(castleX - 36, castleBaseY - 22, 72, groundY - castleBaseY + 24);

    // Secondary distant keep on left ridge
    const keepX = Math.floor(w * 0.22);
    const keepY = Math.floor(groundY * 0.68);
    drawSpire(keepX, keepY - 44, 16);
    drawSpire(keepX + 18, keepY - 28, 12);
    return c;
  }

  function bakeMidLayerCanvas(w, h, groundY, biome) {
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;

    // Ruined stone aqueduct arches spanning mid-ground
    const aqY = Math.floor(groundY * 0.78);
    g.fillStyle = biome.midRidge;
    g.fillRect(0, aqY, w, 8);
    g.fillStyle = biome.midRim;
    g.fillRect(0, aqY, w, 2);
    for (let x = 16; x < w; x += 54) {
      g.fillStyle = biome.midRidge;
      g.fillRect(x, aqY + 6, 14, groundY - aqY);
      g.fillStyle = biome.midRim;
      g.fillRect(x, aqY + 6, 2, groundY - aqY);
      // Arch spandrel corners
      g.fillStyle = biome.midRidge;
      g.fillRect(x + 14, aqY + 6, 6, 6);
      g.fillRect(x + 48, aqY + 6, 6, 6);
    }

    // Mid-ground stepped ridge + silhouetted pine forest
    const stepX = 4;
    for (let x = 0; x <= w; x += stepX) {
      const peak = Math.cos(x * 0.02 + 0.8) * 20 + Math.sin(x * 0.05) * 9;
      const py = Math.floor((groundY * 0.84 - peak) / 3) * 3;
      g.fillStyle = biome.midRidge;
      g.fillRect(x, py, stepX + 1, groundY - py);
      // Silhouetted pixel pine trees
      if ((x / stepX) % 5 === 0) {
        const th = 14 + ((x * 7) % 14);
        const topY = py - th;
        for (let ty = 0; ty < th; ty += 3) {
          const tw = Math.max(2, Math.floor((ty / th) * 12));
          g.fillRect(x - tw / 2, topY + ty, tw, 3);
        }
      }
    }

    // Flanking fortress sentinel towers with glowing arched windows & banners
    for (const tx of [Math.floor(w * 0.07), Math.floor(w * 0.93)]) {
      const topY = Math.floor(groundY * 0.56);
      g.fillStyle = '#0e1224';
      g.fillRect(tx - 16, topY, 32, groundY - topY);
      g.fillRect(tx - 20, topY - 10, 40, 12);
      // Crenellations
      for (let cx = tx - 20; cx < tx + 20; cx += 10) {
        g.fillRect(cx, topY - 16, 6, 6);
      }
      g.fillStyle = biome.midRim;
      g.fillRect(tx - 16, topY, 3, groundY - topY);
      g.fillRect(tx - 20, topY - 10, 40, 2);
      // Lit Gothic lancet windows
      for (const wy of [topY + 14, topY + 46]) {
        if (wy + 12 >= groundY) continue;
        g.fillStyle = '#181020';
        g.fillRect(tx - 5, wy - 1, 10, 14);
        g.fillStyle = '#f07c2e';
        g.fillRect(tx - 3, wy + 1, 6, 10);
        g.fillStyle = '#ffe885';
        g.fillRect(tx - 2, wy + 3, 4, 6);
      }
    }
    return c;
  }

  function bakeGroundAndArenaCanvas(layout, COLS, ROWS) {
    const { w, h, bx, by, bw, bh, cell } = layout;
    const groundY = by + bh;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;

    // 1. Subtle architectural framing pillars flanking the 20x15 castle zone
    for (const px of [bx - 8, bx + bw]) {
      g.fillStyle = 'rgba(20, 25, 44, 0.72)';
      g.fillRect(px, by, 8, bh);
      g.fillStyle = 'rgba(130, 152, 200, 0.28)';
      g.fillRect(px + (px < bx ? 6 : 0), by, 2, bh);
      // Carved stone band joints
      g.fillStyle = 'rgba(10, 12, 22, 0.55)';
      for (let ry = by; ry < groundY; ry += cell * 2) {
        g.fillRect(px, ry, 8, 2);
      }
    }

    // 2. Ultra-subtle corner architectural tick marks (NO loud graph-paper grid!)
    g.fillStyle = 'rgba(175, 205, 255, 0.14)';
    for (let r = 0; r <= ROWS; r += 2) {
      for (let col = 0; col <= COLS; col += 2) {
        const gx = bx + col * cell;
        const gy = by + r * cell;
        g.fillRect(gx - 1, gy, 3, 1);
        g.fillRect(gx, gy - 1, 1, 3);
      }
    }

    // 3. Deep Layered Medieval Stone Fortress Rampart below groundY
    const depthH = Math.max(80, h - groundY);
    g.fillStyle = '#15192b';
    g.fillRect(0, groundY, w, depthH);

    // Upper stone walkway paving stones & moonlit bevel lip
    g.fillStyle = '#10121e';
    g.fillRect(0, groundY, w, 12);
    g.fillStyle = '#536187';
    g.fillRect(0, groundY + 1, w, 7);
    g.fillStyle = '#99add6';
    g.fillRect(0, groundY + 1, w, 2);
    g.fillStyle = '#dce8ff';
    g.fillRect(0, groundY + 1, w, 1);
    // Cobblestone pavers along top curb
    for (let x = 0; x < w; x += 24) {
      g.fillStyle = '#252c45';
      g.fillRect(x, groundY + 2, 2, 6);
      g.fillStyle = ((x / 24) & 1) ? '#63739c' : '#4a577a';
      g.fillRect(x + 2, groundY + 3, 22, 4);
    }

    // Cast overhang shadow below walkway curb
    g.fillStyle = 'rgba(6, 8, 16, 0.72)';
    g.fillRect(0, groundY + 9, w, 6);

    // Carved stone foundation wall with recessed medieval bridge arches
    const archSpan = Math.max(56, Math.floor(cell * 2.5));
    for (let x = 0; x < w; x += archSpan) {
      // Stone pier pillar
      g.fillStyle = '#272f4a';
      g.fillRect(x, groundY + 13, 14, depthH);
      g.fillStyle = '#47547a';
      g.fillRect(x + 1, groundY + 13, 3, depthH);
      g.fillStyle = '#141829';
      g.fillRect(x + 12, groundY + 13, 2, depthH);

      // Recessed vaulted arch shadow alcove
      const ax = x + 14;
      const aw = archSpan - 14;
      g.fillStyle = '#0d101f';
      g.fillRect(ax + 4, groundY + 24, Math.max(4, aw - 8), depthH);
      // Arch stone voussoirs top curve
      g.fillStyle = '#333d5e';
      g.fillRect(ax, groundY + 13, aw, 10);
      g.fillStyle = '#58678f';
      g.fillRect(ax, groundY + 13, aw, 2);
      g.fillStyle = '#1b2036';
      g.fillRect(ax + 2, groundY + 22, aw - 4, 4);

      // Hanging pixel moss/vines from arch keystone
      if (((x / archSpan) & 1) === 0) {
        g.fillStyle = '#265c3a';
        g.fillRect(ax + 6, groundY + 12, 8, 5);
        g.fillRect(ax + 8, groundY + 17, 4, 6);
        g.fillStyle = '#54b56a';
        g.fillRect(ax + 7, groundY + 12, 6, 2);
      }

      // Warm distant dungeon sconce glint inside alternate arches
      if (((x / archSpan) % 3) === 1) {
        const cx = ax + Math.floor(aw / 2);
        g.fillStyle = 'rgba(255, 166, 72, 0.22)';
        g.fillRect(cx - 8, groundY + 28, 16, 16);
        g.fillStyle = '#f07c2e';
        g.fillRect(cx - 2, groundY + 33, 4, 5);
        g.fillStyle = '#ffe885';
        g.fillRect(cx - 1, groundY + 34, 2, 3);
      }
    }

    // Subtle stone masonry seams across the piers
    g.fillStyle = 'rgba(10, 12, 22, 0.45)';
    for (let y = groundY + 24; y < h; y += 16) {
      g.fillRect(0, y, w, 2);
    }

    return c;
  }

  function bakeBackdropLayers(layout, COLS, ROWS, wave) {
    const biome = getBiomeForWave(wave);
    const { w, h, by, bh } = layout;
    const groundY = by + bh;
    return {
      biome,
      sky: bakeSkyCanvas(w, h, groundY, biome),
      far: bakeFarLayerCanvas(w, h, groundY, biome),
      mid: bakeMidLayerCanvas(w, h, groundY, biome),
      ground: bakeGroundAndArenaCanvas(layout, COLS, ROWS),
    };
  }

  global.DD_HD2D_BACKDROP = {
    BIOMES,
    getBiomeForWave,
    bakeBackdropLayers,
  };
})(window);
