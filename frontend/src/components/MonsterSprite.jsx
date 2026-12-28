import React, { useState, useEffect } from 'react';

// Memoized on its primitive props. The internal frame timer is unaffected (its
// effect deps are unchanged), so the sprite still animates — this only stops a
// parent re-render (e.g. a gold/xp change) from reconciling the sprite needlessly.
function MonsterSprite({ src, sheetW, sheetH, frameSize = 64, frames = 4, fps = 6, display = 48, filter, offsetY = 0 }) {
  const [frame, setFrame] = useState(0);
  const isStatic = frames <= 1;

  useEffect(() => {
    if (isStatic) return;
    const id = setInterval(() => setFrame(f => (f + 1) % frames), 1000 / fps);
    return () => clearInterval(id);
  }, [frames, fps, isStatic]);

  // Design-unit size scaled by the responsive --sprite-scale variable. The
  // sprite sheet is positioned with percentages so it stays pixel-perfect at
  // any rendered length without JS pixel math.
  const size = `calc(var(--sprite-scale) * ${display}px)`;
  const sheetCols = sheetW / frameSize;
  const sheetRows = sheetH / frameSize;
  const posX = sheetCols > 1 ? (frame / (sheetCols - 1)) * 100 : 0;
  const posY = sheetRows > 1 ? ((offsetY / frameSize) / (sheetRows - 1)) * 100 : 0;

  return (
    <div
      className={isStatic ? 'monster-idle' : undefined}
      style={{
        width: size,
        height: size,
        backgroundImage: `url('${src}')`,
        backgroundSize: `${sheetCols * 100}% ${sheetRows * 100}%`,
        backgroundPosition: `${posX}% ${posY}%`,
        backgroundRepeat: 'no-repeat',
        imageRendering: 'pixelated',
        flexShrink: 0,
        filter,
      }}
    />
  );
}

export default React.memo(MonsterSprite);
