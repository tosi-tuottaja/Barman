function relativeLuminance(hexColor) {
  const match = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(String(hexColor || ''))
  if (!match) return null

  const hex = match[1].length === 3
    ? match[1].split('').map((digit) => `${digit}${digit}`).join('')
    : match[1]
  const channels = [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
  const linear = channels.map((channel) => (
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  ))
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

export function getContrastTextColor(hexColor) {
  const luminance = relativeLuminance(hexColor)
  if (luminance === null) return '#FFFFFF'

  const darkTextLuminance = relativeLuminance('#111315')
  const darkTextContrast = (luminance + 0.05) / (darkTextLuminance + 0.05)
  const whiteTextContrast = 1.05 / (luminance + 0.05)
  return darkTextContrast >= whiteTextContrast ? '#111315' : '#FFFFFF'
}
