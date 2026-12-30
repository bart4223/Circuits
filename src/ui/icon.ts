// The app icon: a glowing LED on a circuit board.

const SIZE = 512;

export function drawIcon(): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d")!;
  g.lineCap = "round";
  g.lineJoin = "round";

  // the board, with the margin that macOS icons have around them
  const tile = g.createLinearGradient(50, 50, 462, 462);
  tile.addColorStop(0, "#12594a");
  tile.addColorStop(1, "#04181a");
  g.fillStyle = tile;
  g.beginPath();
  g.roundRect(50, 50, 412, 412, 94);
  g.fill();
  g.save();
  g.clip();

  // golden traces with their solder pads
  const trace = (points: [number, number][]) => {
    g.strokeStyle = "#c9a13b";
    g.lineWidth = 11;
    g.beginPath();
    for (const [x, y] of points) g.lineTo(x, y);
    g.stroke();
    const [x, y] = points[points.length - 1];
    g.fillStyle = "#f0c95c";
    g.beginPath();
    g.arc(x, y, 17, 0, 2 * Math.PI);
    g.fill();
    g.fillStyle = "#04181a";
    g.beginPath();
    g.arc(x, y, 7, 0, 2 * Math.PI);
    g.fill();
  };
  trace([[50, 150], [104, 150], [140, 114]]);
  trace([[50, 190], [110, 190], [150, 230]]);
  trace([[462, 140], [420, 140], [386, 106]]);
  trace([[462, 186], [404, 186], [370, 220]]);
  trace([[50, 330], [96, 330], [126, 300]]);
  trace([[462, 320], [420, 320], [394, 294]]);

  // the light
  const glow = g.createRadialGradient(256, 212, 30, 256, 212, 215);
  glow.addColorStop(0, "rgb(255 90 50 / .95)");
  glow.addColorStop(0.45, "rgb(255 40 30 / .4)");
  glow.addColorStop(1, "rgb(255 30 20 / 0)");
  g.fillStyle = glow;
  g.fillRect(50, 50, 412, 412);

  // the legs of the LED end in the board
  const silver = g.createLinearGradient(200, 0, 312, 0);
  silver.addColorStop(0, "#eef1f5");
  silver.addColorStop(1, "#9aa2ad");
  g.strokeStyle = silver;
  g.lineWidth = 20;
  for (const points of [[[220, 290], [220, 345], [156, 395]], [[292, 290], [292, 345], [356, 395]]]) {
    g.beginPath();
    for (const [x, y] of points) g.lineTo(x, y);
    g.stroke();
  }
  for (const [x, color] of [[156, "#ff5a4d"], [356, "#3d8bff"]] as const) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, 397, 27, 0, 2 * Math.PI);
    g.fill();
    g.fillStyle = "#04181a";
    g.beginPath();
    g.arc(x, 397, 9, 0, 2 * Math.PI);
    g.fill();
  }

  // the dome and its collar
  const dome = g.createRadialGradient(232, 165, 8, 256, 210, 130);
  dome.addColorStop(0, "#fff3e8");
  dome.addColorStop(0.22, "#ff8a5c");
  dome.addColorStop(0.6, "#f52a1d");
  dome.addColorStop(1, "#9c0c10");
  g.shadowColor = "#ff3b25";
  g.shadowBlur = 45;
  g.fillStyle = dome;
  g.beginPath();
  g.moveTo(178, 280);
  g.lineTo(178, 188);
  g.arc(256, 188, 78, Math.PI, 2 * Math.PI);
  g.lineTo(334, 280);
  g.closePath();
  g.fill();
  g.shadowBlur = 0;
  g.fillStyle = "#c4141a";
  g.beginPath();
  g.roundRect(162, 272, 188, 34, 12);
  g.fill();
  g.strokeStyle = "rgb(255 255 255 / .6)";
  g.lineWidth = 13;
  g.beginPath();
  g.arc(256, 190, 54, Math.PI * 1.06, Math.PI * 1.38);
  g.stroke();

  // rays
  g.strokeStyle = "#ffd36b";
  g.lineWidth = 14;
  for (const angle of [-150, -120, -90, -60, -30]) {
    const a = (angle * Math.PI) / 180;
    g.beginPath();
    g.moveTo(256 + Math.cos(a) * 101, 188 + Math.sin(a) * 101);
    g.lineTo(256 + Math.cos(a) * 126, 188 + Math.sin(a) * 126);
    g.stroke();
  }

  g.restore();
  g.strokeStyle = "rgb(255 255 255 / .16)";
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(50, 50, 412, 412, 94);
  g.stroke();
  return canvas.toDataURL("image/png");
}
