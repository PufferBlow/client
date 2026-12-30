/** The red count Windows puts over the taskbar button, as a PNG. Null where a canvas can't be drawn. */
export function badgePicture(count: number): string | null {
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#e5484d";
  context.beginPath();
  context.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  context.fill();
  const label = count > 9 ? "9+" : String(count);
  context.fillStyle = "#ffffff";
  context.font = `bold ${label.length > 1 ? 18 : 22}px sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(label, size / 2, size / 2 + 1);
  return canvas.toDataURL("image/png");
}
