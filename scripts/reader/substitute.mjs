// Restrict replacement to known prose fonts. Leave symbol and math fonts alone.
export function proseStyle(name) {
  return /^(?:[A-Z]{6}\+)?(?:NimbusRomNo9L-|NimbusRoman-|TimesNewRomanPS-|Times-)(Regu|Medi|Regular|Roman|Bold)?(Ital(?:ic)?)?(?:MT)?$/.exec(
    name,
  );
}

export function drawProse(ctx, state, glyphs, family, tracker, opIdx) {
  const style = proseStyle(state.font.name);
  if (
    !style ||
    state.charSpacing ||
    state.wordSpacing ||
    state.fontDirection !== 1
  ) {
    return null;
  }

  // Keep the original explicit gaps. Small adjustments are kerning specific
  // to Nimbus, so fold those into the run width instead of applying them twice.
  const words = [];
  let text = "";
  let width = 0;
  let gaps = 0;
  const unit = state.fontSize / 1000;
  for (const glyph of glyphs) {
    if (typeof glyph === "number") {
      if (Math.abs(glyph) >= 100) {
        const gap = -glyph * unit;
        words.push({ text, gap });
        gaps += gap;
        text = "";
      } else {
        width -= glyph * unit;
      }
    } else {
      if (!glyph.unicode || glyph.unicode.includes("\uFFFD")) return null;
      text += glyph.unicode.replaceAll("ﬁ", "fi").replaceAll("ﬂ", "fl");
      width += glyph.width * state.fontMatrix[0] * state.fontSize;
    }
  }
  words.push({ text, gap: 0 });
  if (width <= 0) return null;

  ctx.save();
  const weight = ["Medi", "Bold"].includes(style[1]) ? 700 : 400;
  const size = state.fontSize / state.fontSizeScale;
  ctx.font = `${style[2] ? "italic" : "normal"} ${weight} ${size}px ${family}`;
  ctx.fontKerning = "none";
  let measured = 0;
  for (const word of words) {
    word.advance = ctx.measureText(word.text).width;
    measured += word.advance;
  }
  if (!measured) {
    ctx.restore();
    return null;
  }
  const ratio = width / measured / state.fontSizeScale;
  ctx.scale(ratio, 1);
  let x = 0;
  for (const word of words) {
    ctx.fillText(word.text, x, 0);
    x += word.advance + word.gap / ratio / state.fontSizeScale;
  }
  tracker?.recordBBox(opIdx, ctx, 0, -size, x, size * 0.35);
  ctx.restore();
  return width + gaps;
}
