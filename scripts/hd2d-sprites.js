/* Drop Defence — HD-2D Pixel Art Sprite, Masonry & Badge Generator
 * Produces crisp multi-frame pixel-art canvases (nearest-neighbor) for:
 * - 4 soldiers (3 animation frames each x 3 visual upgrade tiers)
 * - 5 enemies incl. 40x40 Siege Troll Boss (4 frames each + hit-flash + shatter)
 * - 2-layer 2x2 Energy Citadel Core (obsidian shrine pedestal + hovering crystal)
 * - 2.5D auto-tiling Gothic castle masonry (16 masks x 4 variants) + 3 crack overlays
 * - Pixel props: cratered moon (twilight & blood), clouds, airship, portals, torches, level badges
 */
(function (global) {
  'use strict';

  // Rich 48-color hue-shifted HD-2D twilight fortress palette
  const PAL = {
    '.': null,
    'k': '#10121e', // deep obsidian outline
    'K': '#232742', // soft slate outline (sel-out)
    'w': '#ffffff', // specular white
    'W': '#e4eeff', // cool moonlight white
    's': '#3c4561', // stone dark
    'S': '#5f6d91', // stone mid
    'H': '#92a4cc', // stone highlight
    'I': '#c7d8f7', // stone rim
    'b': '#4a2e1a', // leather/wood shadow
    'B': '#7d4f2c', // leather/wood mid
    'u': '#b07746', // wood highlight
    'g': '#9e6f28', // brass dark
    'G': '#e8b954', // brass mid
    'Y': '#ffe885', // bright gold highlight
    'c': '#186f94', // cyan shadow
    'C': '#43c8eb', // cyan mid
    'Q': '#a8f9ff', // cyan bright core
    'r': '#7a1928', // crimson shadow
    'R': '#d93248', // crimson mid
    'X': '#ff6b7c', // crimson highlight
    'o': '#a6411c', // ember orange dark
    'O': '#f07c2e', // ember orange mid
    'Z': '#ffc252', // firelight yellow
    'e': '#1c5e3a', // emerald dark
    'E': '#38a866', // emerald mid
    'L': '#7ef0a2', // emerald highlight
    'p': '#492278', // arcane purple dark
    'P': '#8a4ad6', // arcane purple mid
    'V': '#d49eff', // arcane purple highlight
    'f': '#c9936d', // skin shadow
    'F': '#f2c6a0', // skin mid
    'T': '#ffe4c9', // skin highlight
    'm': '#26314a', // iron shadow
    'M': '#56688a', // iron mid
    'N': '#97acc9', // iron bright
    'a': '#2c5426', // goblin/orc dark
    'A': '#559c3e', // goblin/orc mid
    'J': '#95de64', // goblin/orc bright
    'd': '#241a33', // bat/shadow dark
    'D': '#4c366b', // bat/shadow mid
    'v': '#7b5aa3', // bat wing highlight
    'x': '#4c1824', // dark bloodstone
    'n': '#2d6b43', // moss dark
    'q': '#66bd74', // moss bright
  };

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function renderMatrix(matrix, scale = 2, opts = {}) {
    const h = matrix.length;
    const w = matrix[0].length;
    const c = makeCanvas(w * scale, h * scale);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const forceWhite = !!opts.forceWhite;
    const customPal = opts.pal || PAL;

    const isSolid = (yy, xx) =>
      yy >= 0 && yy < h && xx >= 0 && xx < w && !!customPal[matrix[yy][xx]];

    for (let y = 0; y < h; y++) {
      const row = matrix[y];
      for (let x = 0; x < w; x++) {
        const ch = row[x];
        const col = customPal[ch];
        if (!col) continue;
        if (forceWhite) {
          g.fillStyle = '#ffffff';
          g.fillRect(x * scale, y * scale, scale, scale);
          continue;
        }
        // Sel-out softening on top-facing ink pixels
        if (ch === 'k' && !isSolid(y - 1, x) && isSolid(y + 1, x)) {
          g.fillStyle = '#262b4a';
          g.fillRect(x * scale, y * scale, scale, scale);
          continue;
        }
        g.fillStyle = col;
        g.fillRect(x * scale, y * scale, scale, scale);

        // Micro-bevel rim lighting (moonlight top / indigo underside)
        if (scale >= 2 && ch !== 'k' && ch !== 'K' && ch !== 'w' && ch !== 'W') {
          const above = y > 0 ? matrix[y - 1][x] : '.';
          const below = y < h - 1 ? matrix[y + 1][x] : '.';
          if (above === '.' || above === 'k' || above === 'K') {
            g.fillStyle = 'rgba(235, 245, 255, 0.22)';
            g.fillRect(x * scale, y * scale, scale, Math.max(1, Math.floor(scale * 0.45)));
          }
          if (below === '.' || below === 'k' || below === 'K') {
            g.fillStyle = 'rgba(14, 14, 38, 0.28)';
            g.fillRect(x * scale, y * scale + Math.ceil(scale * 0.55), scale, Math.max(1, Math.floor(scale * 0.45)));
          }
        }
      }
    }
    return c;
  }

  function shiftDown(matrix, px = 1) {
    const empty = '.'.repeat(matrix[0].length);
    const out = [];
    for (let i = 0; i < px; i++) out.push(empty);
    for (let i = 0; i < matrix.length - px; i++) out.push(matrix[i]);
    return out;
  }

  function buildDeathFrames(matrix, scale = 2) {
    return [0, 1, 2, 3].map(step => {
      const h = matrix.length;
      const w = matrix[0].length;
      const pad = 6;
      const c = makeCanvas((w + pad * 2) * scale, (h + pad * 2) * scale);
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      const cx = w / 2;
      const cy = h / 2;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const col = PAL[matrix[y][x]];
          if (!col) continue;
          if (((x * 11 + y * 17) & 7) < step * 2) continue;
          const dx = (x - cx) * (step * 0.42);
          const dy = (y - cy) * (step * 0.36) + step * step * 0.55;
          g.fillStyle = step === 0 ? '#ffffff' : col;
          g.fillRect(
            Math.floor((x + pad + dx) * scale),
            Math.floor((y + pad + dy) * scale),
            scale,
            scale
          );
        }
      }
      return c;
    });
  }

  // Apply Lv.2 / Lv.3 visual gear embellishments cleanly onto a rendered soldier sprite
  function applySoldierTier(baseCanvas, tier, unitKey) {
    if (tier <= 1) return baseCanvas;
    const c = makeCanvas(baseCanvas.width, baseCanvas.height);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(baseCanvas, 0, 0);

    const w = c.width;
    const h = c.height;
    const sc = Math.max(1, Math.round(w / 24));

    if (tier === 2) {
      // Gilded brass shoulder pauldrons & crest glint
      g.fillStyle = '#e8b954';
      g.fillRect(6 * sc, 11 * sc, 3 * sc, 2 * sc);
      g.fillRect(13 * sc, 11 * sc, 3 * sc, 2 * sc);
      g.fillStyle = '#ffe885';
      g.fillRect(6 * sc, 11 * sc, 2 * sc, 1 * sc);
      g.fillRect(13 * sc, 11 * sc, 2 * sc, 1 * sc);
      // Small golden helm/hood pin
      g.fillStyle = '#ffe885';
      g.fillRect(10 * sc, 4 * sc, 2 * sc, 2 * sc);
    } else if (tier >= 3) {
      // Royal Crown / Arcane Halo + gilded shoulders + glowing weapon rune
      const accent =
        unitKey === 'archer' ? '#7ef0a2' :
        unitKey === 'gunner' ? '#ffe885' :
        unitKey === 'bomber' ? '#ff9d42' : '#8ef6ff';
      // Floating golden crown above head
      g.fillStyle = '#9e6f28';
      g.fillRect(8 * sc, 1 * sc, 7 * sc, 2 * sc);
      g.fillStyle = '#ffe885';
      g.fillRect(8 * sc, 0, 1 * sc, 2 * sc);
      g.fillRect(11 * sc, 0, 1 * sc, 2 * sc);
      g.fillRect(14 * sc, 0, 1 * sc, 2 * sc);
      g.fillRect(9 * sc, 1 * sc, 5 * sc, 1 * sc);
      // Radiant pauldrons
      g.fillStyle = '#ffe885';
      g.fillRect(5 * sc, 11 * sc, 4 * sc, 2 * sc);
      g.fillRect(13 * sc, 11 * sc, 4 * sc, 2 * sc);
      g.fillStyle = accent;
      g.fillRect(6 * sc, 12 * sc, 2 * sc, 1 * sc);
      g.fillRect(14 * sc, 12 * sc, 2 * sc, 1 * sc);
      // Weapon energy tip sparkle
      g.fillStyle = accent;
      g.fillRect(19 * sc, 9 * sc, 2 * sc, 2 * sc);
      g.fillStyle = '#ffffff';
      g.fillRect(20 * sc, 9 * sc, 1 * sc, 1 * sc);
    }
    return c;
  }

  // =========================================================
  // 24x24 HIGH-DETAIL SOLDIER SPRITE MATRICES (idle0, attack)
  // =========================================================
  const SOLDIER_MATRICES = {
    archer: {
      idle: [
        '........................',
        '........................',
        '........kkkkkk..........',
        '.......keEEEEek.........',
        '......keELLLLeek........',
        '.....keeEEEEEeeek.......',
        '.....kefFTTTFFek..kB....',
        '.....kffkFkfkffk..kBu...',
        '......kfFFFFFfk...kB.k..',
        '.....kbeEEEEeebk..kB.k..',
        '....kbeEGGGGGeeBk.kB..k.',
        '...kbeeEGGGGEEeeBkkB..k.',
        '...kbbeeEEEEeebbBkB...k.',
        '....kbbbeeeebbbk..kB..k.',
        '.....kbbgGGgbbk...kB.k..',
        '......kbbbbbbk....kBu...',
        '......kbbkkbbk....kB....',
        '......kbbkkbbk..........',
        '......kbbkkbbk..........',
        '.....kbbkkkbbk..........',
        '.....kkk...kkk..........',
        '........................',
        '........................',
        '........................',
      ],
      attack: [
        '........................',
        '........................',
        '........kkkkkk..........',
        '.......keEEEEek.........',
        '......keELLLLeek........',
        '.....keeEEEEEeeek.......',
        '.....kefFTTTFFek...kB...',
        '.....kffkFkfkffk....kBu.',
        '......kfFFFFFfk.....kB.k',
        '.....kbeEEEEeebk....kB.k',
        '....kbeEGGGGGeeBkkkkBwwL',
        '...kbeeEGGGGEEeeBwwwLWWQ',
        '...kbbeeEEEEeebbBkkkBwwL',
        '....kbbbeeeebbbk....kB.k',
        '.....kbbgGGgbbk.....kB.k',
        '......kbbbbbbk......kBu.',
        '......kbbkkbbk.....kB...',
        '.....kbbk..kbbk.........',
        '.....kbbk..kbbk.........',
        '....kbbk....kbbk........',
        '....kkk......kkk........',
        '........................',
        '........................',
        '........................',
      ],
    },
    gunner: {
      idle: [
        '........................',
        '........kkkk............',
        '.......kRRRRk...........',
        '......kmmNNNNmk.........',
        '.....kmMMNNNNMMk........',
        '....kmmGGGGGGGGmk.......',
        '.....kefFTTTFFek........',
        '.....kffkFkfkffk........',
        '......kfFFFFFfk.........',
        '.....kmgGGGGGGmk........',
        '....kmGGYYYYGGmmk.kkkkkk',
        '...kmMGGYYYYGGMmkkmNNNNk',
        '...kmMGGGGGGGGMmkkmMMMMk',
        '....kmmgGGGGgmmk..kBBkkk',
        '.....kmmmmmmmmk.........',
        '......kmmkkmmk..........',
        '......kmmkkmmk..........',
        '......kbbkkbbk..........',
        '......kbbkkbbk..........',
        '.....kbbkkkbbk..........',
        '.....kkk...kkk..........',
        '........................',
        '........................',
        '........................',
      ],
      attack: [
        '........................',
        '.......kkkk.............',
        '......kRRRRk............',
        '.....kmmNNNNmk..........',
        '....kmMMNNNNMMk.........',
        '...kmmGGGGGGGGmk........',
        '....kefFTTTFFek.........',
        '....kffkFkfkffk.........',
        '.....kfFFFFFfk..........',
        '....kmgGGGGGGmk.........',
        '...kmGGYYYYGGmmk.kkkkkZO',
        '..kmMGGYYYYGGMmkkmNNNwWY',
        '..kmMGGGGGGGGMmkkmMMMwZO',
        '...kmmgGGGGgmmk..kBBkk..',
        '....kmmmmmmmmk..........',
        '.....kmmk.kmmk..........',
        '.....kmmk.kmmk..........',
        '.....kbbk.kbbk..........',
        '....kbbk...kbbk.........',
        '....kkk.....kkk.........',
        '........................',
        '........................',
        '........................',
        '........................',
      ],
    },
    bomber: {
      idle: [
        '........................',
        '........................',
        '........kkkkkk..........',
        '.......krRRRRrk.........',
        '......krRXXXXRrk........',
        '.....krmmNNNNmmrk.......',
        '.....krkQkkQkrfk...kZ...',
        '......kfFFFFFfk...kOk...',
        '.....kbbOOOObbbk..kGk...',
        '....kbBOOOOOOBbbkkmMMk..',
        '...kbBOOGGGGOOBbkmMNMmk.',
        '...kbBOOOOOOOOBbkmMMMmk.',
        '....kbbbOOOObbbk.kmmmmk.',
        '.....kbbgGGgbbk...kkkk..',
        '......krrrrrrk..........',
        '......krrkkrrk..........',
        '......krrkkrrk..........',
        '......kbbkkbbk..........',
        '......kbbkkbbk..........',
        '.....kbbkkkbbk..........',
        '.....kkk...kkk..........',
        '........................',
        '........................',
        '........................',
      ],
      attack: [
        '.............kZ.........',
        '............kOk.........',
        '........kkkkkGk.........',
        '.......krRRRkmMk........',
        '......krRXXkmNMmk.......',
        '.....krmmNNkmMMmk.......',
        '.....krkQkkQkmmk........',
        '......kfFFFFFfk.........',
        '.....kbbOOOObbbk........',
        '....kbBOOOOOOBbbk.......',
        '...kbBOOGGGGOOBbbk......',
        '...kbBOOOOOOOOBbbk......',
        '....kbbbOOOObbbk........',
        '.....kbbgGGgbbk.........',
        '......krrrrrrk..........',
        '.....krrk..krrk.........',
        '.....krrk..krrk.........',
        '.....kbbk..kbbk.........',
        '....kbbk....kbbk........',
        '....kkk......kkk........',
        '........................',
        '........................',
        '........................',
        '........................',
      ],
    },
    mage: {
      idle: [
        '..........kk............',
        '.........kPPk...........',
        '........kpPPpk..........',
        '.......kpPVVPpk....kk...',
        '......kppPPPPppk..kCQk..',
        '.....kpppGGGGpppk.kQQCk.',
        '....kppppppppppppk.kCk..',
        '......kfFTTTFFk....kBk..',
        '......kfkQkQkfk....kGk..',
        '.....kpPPPPPPPpk...kBk..',
        '....kpPPVVVVVPPpk..kBk..',
        '...kpPPPGQQQGPPPpk.kBk..',
        '...kpppPPGGGPPpppk.kBk..',
        '....kpppPPPPPpppk..kBk..',
        '.....kppPPPPPPpk...kBk..',
        '.....kppPGVGPPpk...kBk..',
        '.....kppPPPPPppk...kBk..',
        '....kpppPPPPPpppk..kBk..',
        '....kppkpppppkppk..kkk..',
        '....kkk.kkkkk.kkk.......',
        '........................',
        '........................',
        '........................',
        '........................',
      ],
      attack: [
        '..........kk......kQk...',
        '.........kPPk....kQWQkk.',
        '........kpPPpk...kCQQCk.',
        '.......kpPVVPpk...kCCk..',
        '......kppPPPPppk...kGk..',
        '.....kpppGGGGpppk..kBk..',
        '....kppppppppppppk.kBk..',
        '......kfFTTTFFk....kBk..',
        '......kfkWkWkfk...kBk...',
        '.....kpPPPPPPPpk..kBk...',
        '....kpPPVVVVVPPpkkBk....',
        '...kpPPPGQQQGPPPpkBk....',
        '...kpppPPGGGPPpppk......',
        '....kpppPPPPPpppk.......',
        '.....kppPPPPPPpk........',
        '.....kppPGVGPPpk........',
        '....kpppPPPPPpppk.......',
        '....kppkpppppkppk.......',
        '....kkk.kkkkk.kkk.......',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
      ],
    },
  };

  // =========================================================
  // ENEMY MATRICES (24x24 & 40x40 Boss)
  // =========================================================
  const ENEMY_MATRICES = {
    goblin: [
      [
        '........................',
        '........................',
        '........................',
        '....kk..........kk......',
        '...kAAk..kkkk..kAAk.....',
        '...kAJAkkAAAAkkAJAk.....',
        '....kAAAAAAAAAAAAk......',
        '.....kAAJAAAAJAAk.......',
        '.....kAYkAAAAkYAk.......',
        '.....kAAkAAAAkAAk.......',
        '......kAAwkkwAAk...kN...',
        '.......kAAAAAAk...kNMk..',
        '......kbbBBBBbbk..kNMk..',
        '.....kAbbBBBBbbAk.kBk...',
        '.....kAAbGGGGbAAkkBk....',
        '......kbbBBBBbbk........',
        '.......kAAkkAAk.........',
        '.......kAAkkAAk.........',
        '......kbbk..kbbk........',
        '......kkk....kkk........',
        '........................',
        '........................',
        '........................',
        '........................',
      ],
      [
        '........................',
        '........................',
        '....kk..........kk......',
        '...kAAk..kkkk..kAAk.....',
        '...kAJAkkAAAAkkAJAk.....',
        '....kAAAAAAAAAAAAk......',
        '.....kAAJAAAAJAAk.......',
        '.....kAYkAAAAkYAk.......',
        '.....kAAkAAAAkAAk.......',
        '......kAAwkkwAAk....kN..',
        '.......kAAAAAAk....kNMk.',
        '......kbbBBBBbbk..kNMk..',
        '.....kAbbBBBBbbAkkBk....',
        '.....kAAbGGGGbAAk.......',
        '......kbbBBBBbbk........',
        '......kAAk..kAAk........',
        '.....kAAk....kAAk.......',
        '.....kbbk....kbbk.......',
        '.....kkk......kkk.......',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
      ],
    ],
    orc: [
      [
        '........................',
        '.....kk........kk.......',
        '....kWWk.kkkk.kWWk......',
        '....kWWkmNNNNmkWWk......',
        '.....kmMMNNNNMMmk.......',
        '.....kmAAAAAAAAmk.......',
        '....kmAAYkkkkYAAmk......',
        '....kAAAAkAAkAAAAk......',
        '....kAAAwAkwAwAAAk..kNk.',
        '.....kAAAAAAAAAAk..kNMNk',
        '...kmmAAbbbbbbAAmmkkNMMk',
        '..kmMMmAbGGGGbAmMMmkNBk.',
        '..kmNNmAbbbbbBAmmMNkBk..',
        '..kmmmmAAAAAAAAmmmmk....',
        '...kmmmAAAAAAAAmmmk.....',
        '....kmmkBBBBBBkmmk......',
        '.....kAAkAAAAkAAk.......',
        '.....kAAk....kAAk.......',
        '....kmmmk....kmmmk......',
        '....kmmmk....kmmmk......',
        '....kkkk......kkkk......',
        '........................',
        '........................',
        '........................',
      ],
      [
        '.....kk........kk.......',
        '....kWWk.kkkk.kWWk......',
        '....kWWkmNNNNmkWWk......',
        '.....kmMMNNNNMMmk.......',
        '.....kmAAAAAAAAmk.......',
        '....kmAAYkkkkYAAmk......',
        '....kAAAAkAAkAAAAk......',
        '....kAAAwAkwAwAAAk...kNk',
        '.....kAAAAAAAAAAk...kNMk',
        '...kmmAAbbbbbbAAmmkkNMMk',
        '..kmMMmAbGGGGbAmMMmkNBk.',
        '..kmNNmAbbbbbBAmmMNkBk..',
        '..kmmmmAAAAAAAAmmmmk....',
        '...kmmmAAAAAAAAmmmk.....',
        '....kmmkBBBBBBkmmk......',
        '....kAAk......kAAk......',
        '...kAAk........kAAk.....',
        '...kmmk........kmmk.....',
        '...kkkk........kkkk.....',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
      ],
    ],
    bat: [
      [
        '........................',
        '..kk................kk..',
        '.kddk..............kddk.',
        '.kdDdk....kkkk....kdDdk.',
        '..kdDvdk.kdDDdk.kdvDdk..',
        '..kddDDdkdDDDDdkdDDddk..',
        '...kddDDdDVkVDdDDddk....',
        '....kdddDDDDDDdddk......',
        '.....kkkddwwddkkk.......',
        '........kddddk..........',
        '.........kkkk...........',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
      ],
      [
        '........................',
        '........................',
        '........................',
        '..........kkkk..........',
        '.........kdDDdk.........',
        '....kkkkkdDDDDdkkkkk....',
        '..kddDDvddVkVddvDDddk...',
        '.kddDDDDDDDDDDDDDDDddk..',
        '.kddDDdkddwwddkdDDddk...',
        '..kkkk..kddddk..kkkk....',
        '.........kkkk...........',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
      ],
      [
        '........................',
        '........................',
        '........................',
        '..........kkkk..........',
        '.........kdDDdk.........',
        '........kdDDDDdk........',
        '......kkdDVkVDdkk.......',
        '....kddDddwwddDddk......',
        '...kddDDdkddkdDDddk.....',
        '..kddDvdk.kk.kdvDddk....',
        '..kddDdk......kdDddk....',
        '...kddk........kddk.....',
        '....kk..........kk......',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
        '........................',
      ],
    ],
    slime: [
      [
        '........................',
        '...........kZ...........',
        '..........kOZk..........',
        '...........kk...........',
        '........kkkkkkkk........',
        '......kkRRRRRRRRkk......',
        '.....kRRXXXXXXXXRRk.....',
        '....kRRXXOOZZOOXXRRk....',
        '....kRRXOZZZZZZOXRRk....',
        '...kRRROZZwZZwZZORRRk...',
        '...kRRRkRROZZORRkRRRk...',
        '...kRRRkRRROORRRkRRRk...',
        '...kRRRRRRRRRRRRRRRRk...',
        '...krrrRRRRRRRRRRrrrk...',
        '....krrrrRRRRRRrrrrk....',
        '.....kkkkkkkkkkkkkk.....',
        '........................',
        '........................',
        '........................',
        '........................',
      ],
      [
        '........................',
        '..........kZk...........',
        '...........kO...........',
        '...........kk...........',
        '........................',
        '.......kkkkkkkkkk.......',
        '.....kkRRRRRRRRRRkk.....',
        '....kRRXXXXXXXXXXRRk....',
        '...kRRXXOOZZZZOOXXRRk...',
        '..kRRROZZZwwwwZZZORRRk..',
        '..kRRRkRROOZZOORRkRRRk..',
        '..kRRRkRRRRRRRRRRkRRRk..',
        '..kRRRRRRRRRRRRRRRRRRk..',
        '..krrrRRRRRRRRRRRRrrrk..',
        '...krrrrrRRRRRRrrrrrk...',
        '....kkkkkkkkkkkkkkkk....',
        '........................',
        '........................',
        '........................',
        '........................',
      ],
    ],
  };

  // Build 40x40 Siege Troll Behemoth Boss procedurally at pixel level (4 frames)
  function buildBossFrames(scale = 2, forceWhite = false) {
    return [0, 1, 2, 3].map(frame => {
      const sz = 40;
      const c = makeCanvas(sz * scale, sz * scale);
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      const bob = frame === 1 || frame === 3 ? -1 : 0;
      const stepL = frame === 1 ? -1 : (frame === 3 ? 1 : 0);
      const stepR = -stepL;
      const armLift = frame === 2 ? -2 : (frame === 1 ? -1 : 0);

      const px = (x, y, w, h, col) => {
        g.fillStyle = forceWhite ? '#ffffff' : col;
        g.fillRect(Math.floor(x) * scale, Math.floor(y) * scale, Math.floor(w) * scale, Math.floor(h) * scale);
      };

      // Shadowed horns (curved ivory)
      px(7, 4 + bob, 4, 3, '#10121e');
      px(8, 5 + bob, 3, 2, '#e4eeff');
      px(9, 7 + bob, 4, 3, '#c7d8f7');
      px(29, 4 + bob, 4, 3, '#10121e');
      px(29, 5 + bob, 3, 2, '#e4eeff');
      px(27, 7 + bob, 4, 3, '#c7d8f7');

      // Armored obsidian head
      px(12, 6 + bob, 16, 11, '#10121e');
      px(13, 7 + bob, 14, 9, '#4c1824');
      px(14, 7 + bob, 12, 3, '#7a1928');
      px(15, 7 + bob, 10, 1, '#d93248');
      // Crown ridge spikes
      px(16, 5 + bob, 2, 2, '#97acc9');
      px(22, 5 + bob, 2, 2, '#97acc9');
      // Glowing molten eyes
      px(15, 11 + bob, 3, 2, '#ffe885');
      px(16, 11 + bob, 1, 1, '#ffffff');
      px(22, 11 + bob, 3, 2, '#ffe885');
      px(23, 11 + bob, 1, 1, '#ffffff');
      // Tusks & jaw
      px(15, 14 + bob, 10, 2, '#241a33');
      px(16, 14 + bob, 2, 2, '#ffffff');
      px(22, 14 + bob, 2, 2, '#ffffff');

      // Massive hunched torso + magma chest core
      px(8, 16 + bob, 24, 15, '#10121e');
      px(9, 17 + bob, 22, 13, '#5c1826');
      px(11, 17 + bob, 18, 4, '#8f2234');
      // Glowing molten chest rune fissure
      px(17, 19 + bob, 6, 7, '#f07c2e');
      px(18, 20 + bob, 4, 5, '#ffc252');
      px(19, 21 + bob, 2, 3, '#ffffff');
      // Iron spiked pauldrons
      px(5, 15 + bob, 7, 7, '#10121e');
      px(6, 16 + bob, 5, 5, '#56688a');
      px(6, 16 + bob, 5, 2, '#97acc9');
      px(7, 14 + bob, 2, 2, '#e4eeff');
      px(28, 15 + bob, 7, 7, '#10121e');
      px(29, 16 + bob, 5, 5, '#56688a');
      px(29, 16 + bob, 5, 2, '#97acc9');
      px(31, 14 + bob, 2, 2, '#e4eeff');

      // Brass war belt
      px(10, 28 + bob, 20, 3, '#9e6f28');
      px(12, 28 + bob, 16, 2, '#e8b954');
      px(18, 28 + bob, 4, 3, '#ffe885');

      // Massive arms + War Maul on right
      px(4, 21 + bob + armLift, 5, 9, '#10121e');
      px(5, 22 + bob + armLift, 3, 7, '#7a1928');
      px(4, 27 + bob + armLift, 5, 4, '#56688a');
      px(31, 21 + bob - armLift, 5, 9, '#10121e');
      px(32, 22 + bob - armLift, 3, 7, '#7a1928');
      px(31, 27 + bob - armLift, 5, 4, '#56688a');
      // Iron war-maul
      px(1, 14 + bob + armLift, 4, 16, '#4a2e1a');
      px(0, 11 + bob + armLift, 7, 6, '#10121e');
      px(1, 12 + bob + armLift, 5, 4, '#56688a');
      px(1, 12 + bob + armLift, 5, 1, '#c7d8f7');
      px(2, 13 + bob + armLift, 3, 2, '#ff6b7c');

      // Armored legs with alternating stomp
      px(11, 31 + stepL, 7, 8, '#10121e');
      px(12, 31 + stepL, 5, 6, '#4c1824');
      px(11, 35 + stepL, 7, 4, '#56688a');
      px(12, 35 + stepL, 5, 1, '#97acc9');

      px(22, 31 + stepR, 7, 8, '#10121e');
      px(23, 31 + stepR, 5, 6, '#4c1824');
      px(22, 35 + stepR, 7, 4, '#56688a');
      px(23, 35 + stepR, 5, 1, '#97acc9');

      return c;
    });
  }

  // =========================================================
  // 2x2 ENERGY CITADEL CORE (64x64 Pedestal + Hovering Crystal)
  // =========================================================
  function buildCoreBaseCanvas() {
    const c = makeCanvas(64, 64);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };

    // Deep obsidian altar base
    px(4, 48, 56, 16, '#10121e');
    px(6, 50, 52, 12, '#2b324d');
    px(6, 50, 52, 3, '#7284ad');
    px(8, 52, 48, 2, '#9eb3db');
    // Stepped brass trim on dais
    px(10, 44, 44, 6, '#10121e');
    px(12, 45, 40, 4, '#9e6f28');
    px(12, 45, 40, 2, '#e8b954');
    px(16, 45, 32, 1, '#ffe885');

    // Left & Right carved Gothic rune pillars
    for (const sx of [6, 48]) {
      px(sx, 14, 10, 36, '#10121e');
      px(sx + 1, 15, 8, 34, '#3c4561');
      px(sx + 1, 15, 3, 34, '#5f6d91');
      px(sx + 1, 15, 8, 2, '#92a4cc');
      // Brass capital & finial
      px(sx - 1, 11, 12, 5, '#10121e');
      px(sx, 12, 10, 3, '#c9963e');
      px(sx + 1, 12, 8, 1, '#ffe885');
      // Glowing cyan rune channel carved down pillar
      px(sx + 4, 20, 2, 22, '#186f94');
      px(sx + 4, 22, 2, 16, '#43c8eb');
      px(sx + 4, 25, 2, 6, '#a8f9ff');
    }

    // Back sanctuary arch behind crystal
    px(16, 8, 32, 6, '#10121e');
    px(18, 9, 28, 4, '#3c4561');
    px(20, 9, 24, 2, '#92a4cc');
    px(28, 6, 8, 6, '#e8b954');
    px(30, 7, 4, 4, '#a8f9ff');

    // Recessed glowing hearth well under crystal
    px(20, 40, 24, 6, '#10121e');
    px(22, 41, 20, 4, '#186f94');
    px(25, 42, 14, 2, '#43c8eb');
    px(28, 42, 8, 1, '#a8f9ff');

    // Center brass emblem on pedestal front
    px(27, 53, 10, 8, '#10121e');
    px(28, 54, 8, 6, '#c9963e');
    px(30, 55, 4, 4, '#43c8eb');
    px(31, 56, 2, 2, '#ffffff');
    return c;
  }

  function buildCoreCrystalCanvas() {
    const c = makeCanvas(36, 44);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };

    // Faceted pixel diamond crystal (crisp edges, never blown out)
    const rows = [
      [17, 2, '#10121e'],
      [16, 4, '#10121e'],
      [15, 6, '#10121e'],
      [14, 8, '#10121e'],
      [12, 12, '#10121e'],
      [10, 16, '#10121e'],
      [9, 18, '#10121e'],
      [8, 20, '#10121e'],
      [8, 20, '#10121e'],
      [9, 18, '#10121e'],
      [10, 16, '#10121e'],
      [11, 14, '#10121e'],
      [12, 12, '#10121e'],
      [14, 8, '#10121e'],
      [15, 6, '#10121e'],
      [16, 4, '#10121e'],
      [17, 2, '#10121e'],
    ];
    rows.forEach(([x, w, col], i) => {
      const y = 5 + i * 2;
      px(x, y, w, 2, col);
      if (w >= 4) {
        px(x + 1, y, w - 2, 2, '#186f94');
        const leftW = Math.max(1, Math.floor((w - 2) * 0.52));
        px(x + 1, y, leftW, 2, '#43c8eb');
        if (w >= 8) {
          px(x + 2, y, Math.max(2, Math.floor((w - 4) * 0.45)), 2, '#a8f9ff');
        }
        if (i >= 5 && i <= 10 && w >= 12) {
          px(x + 4, y, 4, 2, '#ffffff');
        }
      }
    });
    // Orbiting brass crystal cradle prongs
    px(7, 20, 3, 4, '#e8b954');
    px(26, 20, 3, 4, '#e8b954');
    px(8, 20, 1, 2, '#ffe885');
    px(27, 20, 1, 2, '#ffe885');
    return c;
  }

  // =========================================================
  // 2.5D AUTO-TILING GOTHIC CASTLE MASONRY (32x32) + CRACKS
  // =========================================================
  function createWallTileVariant(mask = 0, variant = 0) {
    const hasTop = !!(mask & 1);
    const hasBot = !!(mask & 2);
    const hasLeft = !!(mask & 4);
    const hasRight = !!(mask & 8);
    const c = makeCanvas(32, 32);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;

    // Deep recessed mortar / ink base
    g.fillStyle = '#121526';
    g.fillRect(0, 0, 32, 32);

    const x0 = hasLeft ? 0 : 2;
    const x1 = hasRight ? 32 : 30;
    const y0 = hasTop ? 0 : 5;
    const y1 = hasBot ? 32 : 30;
    const w = x1 - x0;
    const h = y1 - y0;

    // Stone backing body
    g.fillStyle = '#2c334f';
    g.fillRect(x0, y0, w, h);

    // 3 ashlar masonry courses with rich hue-shifted stone variation & beveled faces
    const courses = [
      { y: 5, hh: 8, bricks: [[1, 13], [15, 16]] },
      { y: 14, hh: 8, bricks: [[1, 8], [10, 13], [24, 7]] },
      { y: 23, hh: 7, bricks: [[1, 15], [17, 14]] },
    ];
    courses.forEach((row, ri) => {
      const by = Math.max(y0, row.y);
      const bh = Math.min(y1, row.y + row.hh) - by;
      if (bh <= 0) return;
      row.bricks.forEach(([bx, bw], bi) => {
        const lx = Math.max(x0, bx);
        const rx = Math.min(x1, bx + bw);
        if (rx <= lx) return;
        const tone = (ri * 5 + bi * 3 + variant) % 4;
        g.fillStyle =
          tone === 0 ? '#525f85' :
          tone === 1 ? '#617099' :
          tone === 2 ? '#475375' : '#59678e';
        g.fillRect(lx, by, rx - lx, bh);
        // Moonlight top-left bevel highlight
        g.fillStyle = tone === 1 ? '#9eb2db' : '#8094bd';
        g.fillRect(lx, by, rx - lx, 2);
        g.fillRect(lx, by, 1, Math.max(1, bh - 1));
        // Inner stone pixel speckle
        if (rx - lx >= 6 && bh >= 5) {
          g.fillStyle = 'rgba(20, 24, 45, 0.35)';
          g.fillRect(lx + 2 + ((bi + variant) % 3), by + 3, 2, 1);
        }
        // Bottom-right indigo shadow lip
        g.fillStyle = '#252b44';
        g.fillRect(lx, by + bh - 2, rx - lx, 2);
        g.fillRect(rx - 1, by + 1, 1, bh - 1);
      });
    });

    // 2.5D Parapet Cornice & Crenellations on exposed TOP blocks
    if (!hasTop) {
      g.fillStyle = '#10121e';
      g.fillRect(x0, 0, w, 6);
      // Battlement merlons with stone depth
      g.fillStyle = '#7385ad';
      g.fillRect(x0, 1, w, 5);
      // Bright moonlit top bevel surface (2.5D ledge)
      g.fillStyle = '#c9dbfa';
      g.fillRect(x0, 1, w, 2);
      g.fillStyle = '#eef5ff';
      g.fillRect(x0 + 1, 1, Math.max(1, w - 2), 1);
      // Carved crenellation notches
      g.fillStyle = '#10121e';
      g.fillRect(8, 0, 5, 3);
      g.fillRect(19, 0, 5, 3);
      // Cast shadow right below parapet cornice (2.5D overhang depth!)
      g.fillStyle = 'rgba(10, 12, 24, 0.62)';
      g.fillRect(x0, 6, w, 2);
      // Hanging moss accents on select variants
      if (variant === 1 || variant === 3) {
        g.fillStyle = '#2d6b43';
        g.fillRect(4, 5, 6, 3);
        g.fillRect(6, 8, 3, 2);
        g.fillStyle = '#66bd74';
        g.fillRect(5, 5, 4, 1);
      }
    } else {
      // Subtle top seam highlight when continuing upward
      g.fillStyle = 'rgba(20, 24, 44, 0.25)';
      g.fillRect(x0, 0, w, 1);
    }

    // Exposed outer wall bevels & architectural edge trim
    if (!hasLeft) {
      g.fillStyle = '#10121e';
      g.fillRect(0, y0, 2, h);
      g.fillStyle = '#97acd4';
      g.fillRect(2, y0, 2, h);
    }
    if (!hasRight) {
      g.fillStyle = '#10121e';
      g.fillRect(30, y0, 2, h);
      g.fillStyle = '#20263d';
      g.fillRect(28, y0, 2, h);
    }
    if (!hasBot) {
      // Grounded stone plinth shadow
      g.fillStyle = '#191e33';
      g.fillRect(x0, 28, w, 2);
      g.fillStyle = '#10121e';
      g.fillRect(x0, 30, w, 2);
    }

    // Architectural variants: forged brass rivets, glowing arrow-slit windows, ivy, carved shield
    if (variant === 0 && hasTop) {
      g.fillStyle = '#181c30';
      g.fillRect(20, 16, 2, 3);
      g.fillRect(22, 19, 2, 3);
    } else if (variant === 1 && hasTop) {
      g.fillStyle = '#2d6b43';
      g.fillRect(10, 12, 6, 3);
      g.fillRect(12, 15, 3, 2);
      g.fillStyle = '#66bd74';
      g.fillRect(11, 12, 4, 1);
    } else if (variant === 2) {
      // Forged brass iron brackets
      g.fillStyle = '#181b2e';
      g.fillRect(4, 8, 4, 4);
      g.fillRect(24, 8, 4, 4);
      g.fillStyle = '#c9963e';
      g.fillRect(5, 9, 2, 2);
      g.fillRect(25, 9, 2, 2);
      g.fillStyle = '#ffe885';
      g.fillRect(5, 9, 1, 1);
      g.fillRect(25, 9, 1, 1);
    } else if (variant === 3 && hasTop && hasBot) {
      // Warm glowing fortress arrow-slit embrasure
      g.fillStyle = '#10121e';
      g.fillRect(13, 9, 6, 13);
      g.fillStyle = '#6e3218';
      g.fillRect(14, 10, 4, 11);
      g.fillStyle = '#f07c2e';
      g.fillRect(15, 12, 2, 7);
      g.fillStyle = '#ffe885';
      g.fillRect(15, 14, 2, 3);
    }

    return c;
  }

  // 3 progressive wall damage crack overlays (32x32)
  function buildCrackOverlays() {
    return [1, 2, 3].map(stage => {
      const c = makeCanvas(32, 32);
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      const drawSeg = (pts) => {
        for (let i = 0; i < pts.length; i++) {
          const [x, y] = pts[i];
          g.fillStyle = '#0c0e18';
          g.fillRect(x, y, 2, 2);
          g.fillStyle = 'rgba(180, 200, 235, 0.35)';
          g.fillRect(x + 2, y, 1, 1);
        }
      };
      drawSeg([[9, 7], [11, 9], [13, 11], [12, 13], [14, 15], [15, 17]]);
      if (stage >= 2) {
        drawSeg([[15, 17], [17, 19], [16, 22], [18, 25], [22, 11], [20, 13], [18, 15]]);
      }
      if (stage >= 3) {
        drawSeg([[6, 18], [8, 20], [10, 22], [12, 24], [14, 26], [24, 18], [22, 21], [20, 24]]);
      }
      return c;
    });
  }

  // =========================================================
  // PIXEL PROPS: MOON, CLOUDS, AIRSHIP, PORTALS, TORCHES, BADGES
  // =========================================================
  function buildMoonCanvas(blood = false) {
    const sz = 72;
    const c = makeCanvas(sz, sz);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const cx = 36, cy = 36, r = 24;
    const lit = blood ? '#ff6b6b' : '#f7ecd0';
    const mid = blood ? '#c72c3c' : '#d6c59c';
    const shd = blood ? '#6e1424' : '#8f846e';
    const rim = blood ? '#ffb8b8' : '#ffffff';

    for (let y = 0; y < sz; y += 2) {
      for (let x = 0; x < sz; x += 2) {
        const dx = x + 1 - cx;
        const dy = y + 1 - cy;
        const d = Math.hypot(dx, dy);
        if (d > r) continue;
        // Spherical pixel terminator lighting from upper-left
        const shade = (dx * 0.65 + dy * 0.55) / r;
        let col = lit;
        if (shade > 0.45) col = shd;
        else if (shade > 0.12) col = mid;
        else if (d > r - 3 && dx < 0 && dy < 0) col = rim;
        g.fillStyle = col;
        g.fillRect(x, y, 2, 2);
      }
    }
    // Pixel craters
    const craters = [
      [26, 26, 6], [40, 32, 8], [30, 44, 5], [46, 42, 4], [24, 38, 4],
    ];
    for (const [cx2, cy2, cr] of craters) {
      g.fillStyle = shd;
      g.fillRect(cx2, cy2, cr, cr);
      g.fillStyle = mid;
      g.fillRect(cx2 + 2, cy2 + 2, Math.max(2, cr - 2), Math.max(2, cr - 2));
    }
    return c;
  }

  function buildCloudCanvases() {
    const shapes = [
      [
        '........oooooo............',
        '.....oooOOOOOOooo.........',
        '...ooOOOOOOOOOOOOoo..ooo..',
        '..oOOOOOOOOOOOOOOOOooOOOoo',
        '.sSSSSSSSSOOOOOOOOOOOOOOOO',
        'ssssSSSSSSSSSSSSSSSSSSSSss',
      ],
      [
        '...........oooooo.........',
        '.......ooooOOOOOOooo......',
        '....oooOOOOOOOOOOOOOooo...',
        '..ooOOOOOOOOOOOOOOOOOOOoo.',
        '.sSSSSSSSSSSSSOOOOOOOOOOOs',
        'sssssSSSSSSSSSSSSSSSSSssss',
      ],
      [
        '.....oooo.................',
        '...ooOOOOoo....oooo.......',
        '.ooOOOOOOOOooooOOOOoo.....',
        'sSSSSSSSSOOOOOOOOOOOOs....',
        'sssSSSSSSSSSSSSSSSSsss....',
      ],
    ];
    const cPal = {
      '.': null,
      'o': 'rgba(130, 152, 206, 0.32)',
      'O': 'rgba(104, 124, 178, 0.44)',
      'S': 'rgba(64, 78, 124, 0.52)',
      's': 'rgba(38, 46, 82, 0.45)',
    };
    return shapes.map(m => renderMatrix(m, 4, { pal: cPal }));
  }

  function buildAirshipFrames() {
    return [0, 1].map(frame => {
      const c = makeCanvas(72, 36);
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };

      // Tail fins
      px(4, 6, 10, 6, '#3c2538');
      px(6, 8, 8, 4, '#6e3248');
      px(4, 18, 10, 5, '#2b1c2e');

      // Ribbed dirigible gasbag
      px(12, 4, 46, 20, '#10121e');
      px(14, 6, 42, 16, '#394263');
      px(16, 6, 38, 6, '#566491');
      px(18, 6, 34, 3, '#7b8dbd');
      px(14, 18, 42, 4, '#242a42');
      // Brass vertical ribs
      for (const rx of [22, 34, 46]) {
        px(rx, 6, 2, 16, '#9e6f28');
        px(rx, 7, 2, 4, '#e8b954');
      }
      // Nose brass cap
      px(56, 10, 4, 8, '#c9963e');
      px(58, 11, 2, 4, '#ffe885');

      // Rigging cables
      px(24, 24, 2, 4, '#5f6d91');
      px(44, 24, 2, 4, '#5f6d91');

      // Wooden gondola with glowing warm portholes
      px(20, 26, 28, 9, '#10121e');
      px(22, 27, 24, 7, '#5c3820');
      px(22, 27, 24, 2, '#8f5d34');
      for (const wx of [25, 31, 37, 42]) {
        px(wx, 29, 3, 3, '#ffc252');
        px(wx, 29, 2, 1, '#ffffff');
      }
      // Spinning aft propeller
      px(16, 29, 4, 2, '#97acc9');
      if (frame === 0) {
        px(14, 25, 2, 10, '#c7d8f7');
      } else {
        px(14, 27, 2, 6, '#7b8dbd');
      }
      return c;
    });
  }

  function buildPortalFrames() {
    return [0, 1, 2, 3].map(frame => {
      const c = makeCanvas(40, 68);
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };

      // Carved obsidian archway frame
      px(4, 6, 32, 62, '#10121e');
      px(6, 8, 28, 60, '#2a1d38');
      px(6, 8, 6, 60, '#463259');
      px(28, 8, 6, 60, '#1e1429');
      // Crown pediment + horned finials
      px(2, 2, 36, 8, '#10121e');
      px(4, 4, 32, 5, '#463259');
      px(6, 4, 28, 2, '#7b5aa3');
      px(16, 0, 8, 6, '#ff4558');
      px(18, 2, 4, 2, '#ffe885');

      // Swirling crimson/violet dimensional rift interior
      px(12, 14, 16, 52, '#16081a');
      const shift = frame * 4;
      for (let y = 16; y < 64; y += 4) {
        const wave = Math.round(Math.sin((y + shift) * 0.25) * 2);
        px(14 + wave, y, 12 - Math.abs(wave), 3, '#7a1928');
        px(16 + wave, y, 8 - Math.abs(wave), 2, '#d93248');
        px(18 + wave, y + 1, 4, 1, '#ff99a8');
      }
      // Floating rift sparks
      px(15 + (frame * 3) % 8, 24 + ((frame * 7) % 30), 2, 2, '#ffe885');
      px(22 - (frame * 2) % 7, 18 + ((frame * 11) % 36), 2, 2, '#ffffff');
      return c;
    });
  }

  function buildTorchFrames() {
    return [0, 1, 2, 3].map(frame => {
      const c = makeCanvas(16, 28);
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };

      // Forged iron sconce bracket & bowl
      px(6, 15, 4, 13, '#10121e');
      px(7, 16, 2, 11, '#56688a');
      px(4, 13, 8, 4, '#10121e');
      px(5, 14, 6, 2, '#c9963e');

      // Animated pixel flame tongue
      const sway = frame === 1 ? -1 : (frame === 3 ? 1 : 0);
      const tall = frame % 2 === 0 ? 0 : 1;
      px(5 + sway, 6 - tall, 6, 8 + tall, '#d93248');
      px(6 + sway, 4 - tall, 4, 9 + tall, '#f07c2e');
      px(7 + sway, 7, 3, 6, '#ffc252');
      px(7, 10, 2, 3, '#ffffff');
      // Rising pixel spark
      px(7 - sway * 2, 1 + (frame % 2) * 2, 2, 2, '#ffe885');
      return c;
    });
  }

  // Crisp pre-baked pixel level badges (Lv2..Lv9, MAX)
  function buildLevelBadge(level) {
    const label = level >= 9 ? 'MAX' : `L${level}`;
    const c = makeCanvas(28, 14);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#10121e';
    g.fillRect(0, 0, 28, 14);
    g.fillStyle = level >= 3 ? '#c9963e' : '#323a5c';
    g.fillRect(1, 1, 26, 12);
    g.fillStyle = level >= 3 ? '#ffe885' : '#e8b954';
    g.fillRect(1, 1, 26, 1);
    g.fillStyle = '#141729';
    g.fillRect(2, 2, 24, 10);
    g.font = 'bold 9px ui-monospace, Consolas, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = level >= 3 ? '#ffe885' : '#6bf0ff';
    g.fillText(label, 14, 8);
    return c;
  }

  // Subtle PvP-sent enemy chevron icon (replaces ugly wireframe red rings!)
  function buildPvpTagCanvas() {
    const c = makeCanvas(18, 12);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#10121e';
    g.fillRect(1, 0, 16, 10);
    g.fillStyle = '#c42442';
    g.fillRect(2, 1, 14, 8);
    g.fillStyle = '#ff8599';
    g.fillRect(2, 1, 14, 1);
    g.font = 'bold 7px ui-monospace, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffff';
    g.fillText('PVP', 9, 5.5);
    return c;
  }

  // Build complete sprite pack on demand
  function createSpritePack() {
    const units = {};
    for (const key of ['archer', 'gunner', 'bomber', 'mage']) {
      const idle0 = renderMatrix(SOLDIER_MATRICES[key].idle, 2);
      const idle1 = renderMatrix(shiftDown(SOLDIER_MATRICES[key].idle, 1), 2);
      const attack = renderMatrix(SOLDIER_MATRICES[key].attack, 2);
      units[key] = {
        tier1: { idle: [idle0, idle1], attack },
        tier2: {
          idle: [applySoldierTier(idle0, 2, key), applySoldierTier(idle1, 2, key)],
          attack: applySoldierTier(attack, 2, key),
        },
        tier3: {
          idle: [applySoldierTier(idle0, 3, key), applySoldierTier(idle1, 3, key)],
          attack: applySoldierTier(attack, 3, key),
        },
        icon: idle0,
      };
    }

    const enemies = {};
    const enemiesWhite = {};
    const enemyDeaths = {};
    for (const key of ['goblin', 'orc', 'bat', 'slime']) {
      const mats = ENEMY_MATRICES[key];
      const frames = mats.map(m => renderMatrix(m, 2));
      const white = mats.map(m => renderMatrix(m, 2, { forceWhite: true }));
      // 4-frame smooth cycle for 2-frame walkers, ping-pong for 3-frame bat
      enemies[key] = frames.length === 2 ? [frames[0], frames[1], frames[0], frames[1]] : [frames[0], frames[1], frames[2], frames[1]];
      enemiesWhite[key] = white.length === 2 ? [white[0], white[1], white[0], white[1]] : [white[0], white[1], white[2], white[1]];
      enemyDeaths[key] = buildDeathFrames(mats[0], 2);
    }
    enemies.boss = buildBossFrames(2, false);
    enemiesWhite.boss = buildBossFrames(2, true);
    // Boss shatter frames derived from boss frame 0
    enemyDeaths.boss = [0, 1, 2, 3].map(step => {
      const src = enemies.boss[0];
      const c = makeCanvas(src.width + 24, src.height + 24);
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      const chunks = 8;
      const cw = src.width / chunks;
      const ch = src.height / chunks;
      for (let cy = 0; cy < chunks; cy++) {
        for (let cx = 0; cx < chunks; cx++) {
          if (((cx * 7 + cy * 13) & 7) < step * 2) continue;
          const dx = (cx - chunks / 2) * step * 3.2;
          const dy = (cy - chunks / 2) * step * 2.5 + step * step * 2.2;
          g.drawImage(src, cx * cw, cy * ch, cw, ch, 12 + cx * cw + dx, 12 + cy * ch + dy, cw, ch);
        }
      }
      return c;
    });

    const levelBadges = {};
    for (let lv = 2; lv <= 9; lv++) levelBadges[lv] = buildLevelBadge(lv);

    return {
      PAL,
      units,
      enemies,
      enemiesWhite,
      enemyDeaths,
      coreBase: buildCoreBaseCanvas(),
      coreCrystal: buildCoreCrystalCanvas(),
      cracks: buildCrackOverlays(),
      moonNormal: buildMoonCanvas(false),
      moonBlood: buildMoonCanvas(true),
      clouds: buildCloudCanvases(),
      airship: buildAirshipFrames(),
      portals: buildPortalFrames(),
      torches: buildTorchFrames(),
      levelBadges,
      pvpTag: buildPvpTagCanvas(),
      createWallTileVariant,
    };
  }

  global.DD_HD2D_SPRITES = { createSpritePack, createWallTileVariant };
})(window);
