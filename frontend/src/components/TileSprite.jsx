import React from 'react';

// tile can be a number (tilemap index) or a string (custom icon filename in /sprites/icons/)
// scale=4 → 64px, scale=2 → 32px, scale=1 → 16px
// display overrides the rendered size while keeping pixel-perfect scaling.
// Numeric dimensions are design units multiplied by the viewport-responsive
// --sprite-scale CSS variable, so every sprite grows/shrinks with the real
// viewport (and Mini/Heroic/Epic emphasis) without browser zoom or transforms.
// Memoized: this leaf is rendered dozens-to-hundreds of times per frame (every
// chore/reward tile, header, player card). All props are primitives, so a shallow
// compare lets an unrelated state change skip re-rendering every sprite — a big
// reconciliation saving on low-end / wall-display hardware.
function TileSprite({ tile, scale = 4, display, filter }) {
  const baseSize = 16 * scale;
  const units = display ?? baseSize;
  const size = typeof units === 'number'
    ? `calc(var(--sprite-scale) * ${units}px)`
    : units;

  if (typeof tile === 'string') {
    // Code points above 255 are emoji; ASCII strings are legacy custom-icon filenames.
    if (tile.codePointAt(0) > 255) {
      return (
        <span style={{
          fontSize: `calc(${size} * 0.85)`,
          lineHeight: 1,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: size,
          height: size,
          flexShrink: 0,
        }}>
          {tile}
        </span>
      );
    }
    return (
      <img
        src={`/sprites/icons/${tile}.png`}
        style={{ width: size, height: size, imageRendering: 'pixelated', flexShrink: 0, filter, display: 'block' }}
        alt=""
      />
    );
  }

  const col = tile % 12;
  const row = Math.floor(tile / 12);
  // Tilemap is 12 × 11 cells; percentage background sizing/positioning keeps
  // the exact tile framed at any CSS length (no pixel math required).
  return (
    <div style={{
      width: size,
      height: size,
      backgroundImage: "url('/sprites/tilemap_packed.png')",
      backgroundSize: '1200% 1100%',
      backgroundPosition: `${(col / 11) * 100}% ${(row / 10) * 100}%`,
      backgroundRepeat: 'no-repeat',
      imageRendering: 'pixelated',
      flexShrink: 0,
      filter,
    }} />
  );
}

export default React.memo(TileSprite);
