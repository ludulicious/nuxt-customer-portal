function rgb(hex: string) {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
}
function tint(hex: string, fraction: number) {
  return (
    '#' +
    rgb(hex)
      .map((x) =>
        Math.round(x + (255 - x) * fraction)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  )
}
function ink(hex: string) {
  const values = rgb(hex).map((x) => {
    const c = x / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return values[0]! * 0.2126 + values[1]! * 0.7152 + values[2]! * 0.0722 > 0.179 ? '#151118' : '#ffffff'
}

export function letterPalette(accent: string) {
  // Very light portal colours work as button backgrounds and need a darker shade for text on paper.
  const text =
    ink(accent) === '#ffffff'
      ? accent
      : '#' +
        rgb(accent)
          .map((channel) =>
            Math.round(channel * 0.48)
              .toString(16)
              .padStart(2, '0')
          )
          .join('')
  return { accent, pale: tint(accent, 0.93), onAccent: ink(accent), text, edge: tint(accent, 0.65) }
}
